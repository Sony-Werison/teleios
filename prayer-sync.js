// Sincronização das orações com o Elo, nos dois sentidos.
// Cada aparelho guarda a última versão em que os dois lados concordaram ("base").
// Com ela dá para saber qual lado mudou cada campo e juntar as mudanças sem perder nenhuma.
import { createClient } from '@supabase/supabase-js';
import { PRAYER_KEYS, DEFAULT_SESSION_SIZE, dayKey, isResolved } from './prayer.js';
import { convertEloData } from './prayer-elo.js';

// Endereço e chave pública do Elo, os mesmos que o site dele entrega ao navegador.
// Sem o login do dono da conta, essa chave não lê nenhum dado.
const ELO_URL = 'https://jzvzngexvgfxgrlbmdht.supabase.co';
const ELO_PUBLIC_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Imp6dnpuZ2V4dmdmeGdybGJtZGh0Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTQyODE1NDMsImV4cCI6MjEwOTg1NzU0M30.g3YH46X1rWrBMLKlH4BcNzOfPdD-igOgnUOEsh0XDK8';
// Fora do prefixo canvas-biblico-: a ligação e o login do Elo não vão para a nuvem nem para o backup.
const LINK_KEY = 'teleios-elo-sync-v1';
const AUTH_KEY = 'teleios-elo-auth';
const PAGE = 1000;
const OVERLAP = 5 * 60000;
const UUID_RE = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const fold = value => String(value || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toLowerCase();
const time = value => Date.parse(value || '') || 0;
const later = (a, b) => time(a) >= time(b) ? a : b;

function readStored(storage, key, fallback) {
  try {
    const value = JSON.parse(storage.getItem(key));
    return value && typeof value === 'object' && Array.isArray(value) === Array.isArray(fallback) ? value : fallback;
  } catch { return fallback; }
}
const writeStored = (storage, key, value) => {
  const next = JSON.stringify(value);
  if (storage.getItem(key) === next) return false;
  storage.setItem(key, next);
  return true;
};

// ---------------------------------------------------------------- comparação

const FIELDS = ['title', 'notes', 'place', 'dueDate', 'starred', 'emoji', 'resolved', 'cycleDone'];

/** Só o que os dois aplicativos têm em comum, na mesma forma, para poder comparar. */
function shared(item, people, categories) {
  const reason = item.kind === 'reason', person = reason && people.has(item.personId) ? item.personId : '', resolved = reason && isResolved(item);
  return {
    title: item.title, notes: item.notes || '', place: person ? `p:${person}` : categories.has(item.categoryId) ? `c:${item.categoryId}` : '',
    dueDate: reason ? item.dueDate || '' : '', starred: reason && Boolean(item.starred), emoji: item.emoji || '',
    // "Orado" não significa nada em um motivo já respondido, e cada aplicativo o guarda de um jeito.
    resolved, cycleDone: resolved ? null : Boolean(item.cycleDone)
  };
}

// Textos longos ficam na base como resumo, para não guardar as anotações duas vezes.
function mark(value) {
  const text = JSON.stringify(value);
  if (text.length <= 40) return text;
  let a = 0xdeadbeef, b = 0x41c6ce57;
  for (let i = 0; i < text.length; i++) { const code = text.charCodeAt(i); a = Math.imul(a ^ code, 2654435761); b = Math.imul(b ^ code, 1597334677); }
  return `${text.length}:${(a >>> 0).toString(36)}${(b >>> 0).toString(36)}`;
}

function mergeFields(local, remote, base, localAt, remoteAt, fields = FIELDS) {
  // Um retrato antigo da nuvem pode voltar para este aparelho; ele não vale como edição.
  const stale = base && time(localAt) < time(base.l), newer = time(localAt) > time(remoteAt) ? local : remote, older = newer === local ? remote : local, result = {};
  fields.forEach((field, index) => {
    const here = mark(local[field]), there = mark(remote[field]), before = base?.s[index];
    if (here === there) result[field] = local[field];
    else if (stale) result[field] = remote[field];
    // No primeiro encontro, uma anotação só de um lado não é apagada pelo outro.
    else if (!base) result[field] = newer[field] || (['notes', 'dueDate', 'emoji'].includes(field) ? older[field] : newer[field]);
    else if (there === before) result[field] = local[field];
    else if (here === before) result[field] = remote[field];
    else result[field] = newer[field];
  });
  if (result.resolved) result.cycleDone = null;
  else if ('cycleDone' in result && result.cycleDone === null) result.cycleDone = local.cycleDone ?? remote.cycleDone ?? false;
  return result;
}
const same = (a, b, fields = FIELDS) => fields.every(field => a[field] === b[field]);
const entry = (localAt, remoteAt, value, fields = FIELDS) => ({ l: localAt, r: remoteAt, s: fields.map(field => mark(value[field])) });

/** Une o que foi criado nos dois lados com o mesmo nome e dá um id válido no Elo ao que só existe aqui. */
function matchIds(local, remote, uid, newId) {
  const ids = new Map(), to = id => ids.get(id) || id, taken = new Set([...local.items, ...local.categories].map(item => item.id));
  const pair = (list, others, key, otherKey) => {
    const known = new Set(others.map(item => item.id)), free = new Map();
    for (const other of others) if (!taken.has(other.id) && !free.has(otherKey(other))) free.set(otherKey(other), other.id);
    for (const item of list) {
      if (item.elo === uid || known.has(item.id)) continue;
      const twin = free.get(key(item));
      if (twin) { ids.set(item.id, twin); free.delete(key(item)); taken.add(twin); } else if (item.elo || !UUID_RE.test(item.id)) ids.set(item.id, newId());
    }
  };
  const place = item => item.personId ? `p:${item.personId}` : `c:${item.categoryId}`, localPlace = item => item.personId ? `p:${to(item.personId)}` : `c:${to(item.categoryId)}`;
  const kind = (list, name) => list.filter(item => item.kind === name);
  pair(local.categories, remote.categories, item => fold(item.name), item => fold(item.name));
  pair(kind(local.items, 'person'), kind(remote.items, 'person'), item => fold(item.title), item => fold(item.title));
  pair(kind(local.items, 'reason'), kind(remote.items, 'reason'), item => `${fold(item.title)}|${localPlace(item)}`, item => `${fold(item.title)}|${place(item)}`);
  return ids;
}

/** Compara os dois lados e devolve como fica o Téleios e o que falta fazer no Elo. Não grava nada. */
export function planSync({ local, remote, base = {}, uid, gone = 'ask', newId = () => crypto.randomUUID() }) {
  const ids = matchIds(local, remote, uid, newId), to = id => ids.get(id) || id;
  const removed = local.removed, counts = { newHere: 0, newThere: 0, changedHere: 0, changedThere: 0, goneHere: 0, goneThere: 0 };
  const plan = { ids, counts, categories: [], items: [], saveCategories: [], saveItems: [], dropItems: [], dropCategories: [], restored: [], base: { categories: {}, items: {} } };

  /** Destino de um registro que só existe em um dos lados. */
  const alone = (here, there, before, content) => {
    const id = (here || there).id;
    if (here) {
      // Voltou de um backup, nunca esteve no Elo ou mudou depois da exclusão feita lá: recria no Elo.
      if (here.elo !== uid || removed[id] || gone === 'keep' || (before && time(here.updatedAt) > time(before.l) && content(here, before))) return 'send';
      return 'drop-here';
    }
    if (removed[id] && (before?.r === there.updatedAt || time(there.updatedAt) <= time(removed[id]))) return 'drop-there';
    return 'take';
  };
  const both = (list, others) => {
    const map = new Map(others.map(item => [item.id, item]));
    return [...list.map(item => { const there = map.get(item.id); map.delete(item.id); return [item, there]; }), ...[...map.values()].map(item => [null, item])];
  };

  const NAME = ['name'], categories = new Map();
  for (const [here, there] of both(local.categories.map(item => ids.has(item.id) ? { ...item, id: to(item.id) } : item), remote.categories)) {
    const id = (here || there).id, before = base.categories?.[id];
    let result = here || there, action = here && there ? 'merge' : alone(here, there, before, (item, old) => mark(item.name) !== old.s[0]);
    if (action === 'drop-here') { counts.goneHere++; continue; }
    if (action === 'drop-there') { counts.goneThere++; plan.dropCategories.push(id); continue; }
    if (action === 'merge') {
      const { name } = mergeFields(here, there, before, [...ids.values()].includes(id) ? '' : here.updatedAt, there.updatedAt, NAME);
      if (name !== here.name) { counts.changedHere++; result = { ...here, name, updatedAt: later(here.updatedAt, there.updatedAt) }; }
      if (name !== there.name) { counts.changedThere++; plan.saveCategories.push({ id, name, isNew: false }); }
    } else if (action === 'take') counts.newHere++;
    else { counts.newThere++; plan.saveCategories.push({ id, name: here.name, isNew: true }); }
    if (removed[id]) plan.restored.push(id);
    result = { ...result, ...(there ? { elo: uid } : {}) };
    categories.set(id, result);
    plan.base.categories[id] = entry(result.updatedAt || '', there?.updatedAt || '', result, NAME);
  }

  const remap = item => ({ ...item, id: to(item.id), categoryId: to(item.categoryId), personId: to(item.personId) });
  const mine = local.items.map(item => ids.has(item.id) || ids.has(item.categoryId) || ids.has(item.personId) ? remap(item) : item);
  const herePeople = new Map(mine.filter(item => item.kind === 'person').map(item => [item.id, item])), therePeople = new Map(remote.items.filter(item => item.kind === 'person').map(item => [item.id, item]));
  const hereCategories = new Set(local.categories.map(item => to(item.id))), thereCategories = new Set(remote.categories.map(item => item.id));
  const people = new Map(), pairs = both(mine, remote.items);
  // As pessoas primeiro: o lugar de cada motivo depende de quem ficou.
  for (const [here, there] of [...pairs.filter(pair => (pair[0] || pair[1]).kind === 'person'), ...pairs.filter(pair => (pair[0] || pair[1]).kind !== 'person')]) {
    const id = (here || there).id, before = base.items?.[id], a = here && shared(here, herePeople, hereCategories), b = there && shared(there, therePeople, thereCategories);
    const action = here && there ? 'merge' : alone(here, there, before, (item, old) => ['title', 'notes', 'dueDate'].some(field => mark(a[field]) !== old.s[FIELDS.indexOf(field)]));
    if (action === 'drop-here') { counts.goneHere++; continue; }
    if (action === 'drop-there') { counts.goneThere++; plan.dropItems.push(there); continue; }
    const value = action === 'merge' ? mergeFields(a, b, before, here.updatedAt, there.updatedAt) : { ...(a || b) };
    // Se a pessoa ou a categoria foi excluída, o motivo que restou fica no lugar mais próximo.
    let personId = value.place.startsWith('p:') ? value.place.slice(2) : '', categoryId = value.place.startsWith('c:') ? value.place.slice(2) : '';
    if (personId && !people.has(personId)) { categoryId = (herePeople.get(personId) || therePeople.get(personId))?.categoryId || ''; personId = ''; }
    if (!categories.has(categoryId)) categoryId = '';
    value.place = personId ? `p:${personId}` : categoryId ? `c:${categoryId}` : '';
    if (personId) categoryId = people.get(personId).categoryId;

    let item = here || there;
    if (!here) counts.newHere++;
    if (!there) counts.newThere++;
    const changedHere = here && !same(a, value), changedThere = there && !same(b, value);
    if (changedHere) {
      if (there) counts.changedHere++;
      item = { ...here, title: value.title, notes: value.notes, dueDate: value.dueDate, starred: value.starred, emoji: value.emoji };
      if (value.resolved !== a.resolved) item.resolvedAt = value.resolved ? there.resolvedAt : '';
      if (!value.resolved && value.cycleDone !== Boolean(here.cycleDone)) Object.assign(item, { cycleDone: value.cycleDone, prayedAt: value.cycleDone ? there?.prayedAt || '' : '' });
      item.updatedAt = later(here.updatedAt, there?.updatedAt);
    }
    item = { ...item, personId, categoryId, ...(there ? { elo: uid } : {}) };
    if (item.kind === 'person') people.set(id, item);
    if (changedThere) counts.changedThere++;
    if (!there || changedThere) plan.saveItems.push({ item, value, from: b, there });
    if (removed[id]) plan.restored.push(id);
    plan.items.push(item);
    plan.base.items[id] = { ...entry(item.updatedAt || '', there?.updatedAt || '', value), v: value };
  }
  plan.categories = [...categories.values()];
  // Mantém a ordem local, que define as cores das categorias e a posição dos itens novos no fim.
  const order = new Map(mine.map((item, index) => [item.id, index]));
  plan.items.sort((a, b) => (order.get(a.id) ?? Infinity) - (order.get(b.id) ?? Infinity) || 0);
  const known = [...local.items, ...local.categories].filter(item => item.elo === uid).length;
  // Muita coisa sumiu do Elo de uma vez: pode ser engano, então a pessoa decide.
  plan.held = gone === 'ask' && counts.goneHere > 0 && ((counts.goneHere > 5 && counts.goneHere * 2 > known) || !(remote.items.length + remote.categories.length));
  return plan;
}

// ---------------------------------------------------------------- Elo

const must = ({ data, error }) => { if (error) throw error; return data; };
async function readAll(query) {
  const rows = [];
  for (let from = 0; ; from += PAGE) {
    const data = must(await query().range(from, from + PAGE - 1));
    rows.push(...data);
    if (data.length < PAGE) return rows;
  }
}

/** As operações do Elo usam as mesmas funções do banco que o próprio Elo usa, para o histórico dele ficar igual. */
export function createEloRemote(client, uid) {
  const own = (table, id) => query => query.eq('user_id', uid).eq('id', id);
  const updateItem = async (id, patch) => { must(await own('items', id)(client.from('items').update(patch))); };
  return {
    async read(day) {
      const [collections, items, sessions, settings] = await Promise.all([
        readAll(() => client.from('collections').select('id,name,kind,is_inbox,updated_at').eq('user_id', uid).eq('kind', 'prayer').order('id')),
        readAll(() => client.from('items').select('id,kind,title,notes,collection_id,parent_id,due_date,starred,priority,emoji,completed,cycle_done,prayed_at,resolved_at,position,created_at,updated_at').eq('user_id', uid).in('kind', ['person', 'reason']).order('id')),
        client.from('prayer_sessions').select('group_ids').eq('user_id', uid).eq('session_date', day).then(must),
        client.from('settings').select('prayer_session_size').eq('user_id', uid).then(must)
      ]);
      const { categories, items: list } = convertEloData({ collections, items });
      return { categories, items: list, inbox: collections.find(row => row.is_inbox)?.id || '', session: sessions[0]?.group_ids || null, size: Number(settings[0]?.prayer_session_size) || 0 };
    },
    readHistory: since => readAll(() => {
      const query = client.from('prayer_history').select('*').eq('user_id', uid);
      return (since ? query.gte('created_at', since) : query).order('created_at').order('id');
    }),
    async createInbox() { return must(await client.from('collections').insert({ name: 'Inbox', kind: 'prayer', color: '#087859', is_inbox: true }).select('id').single()).id; },
    async saveCategory({ id, name, isNew }) {
      must(isNew ? await client.from('collections').insert({ id, name, kind: 'prayer' }) : await own('collections', id)(client.from('collections').update({ name })));
    },
    async insertItem(row) { must(await client.from('items').insert(row)); },
    updateItem,
    async moveItem(id, collection, parent) { must(await client.rpc('move_prayer_item', { p_item_id: id, p_collection_id: collection, p_parent_id: parent || null })); },
    async apply(id, action, day) { must(await client.rpc('prayer_apply', { p_item_id: id, p_action: action, p_date: day })); },
    async resetCycle(ids) { must(await client.from('items').update({ cycle_done: false, prayed_at: null }).eq('user_id', uid).in('id', ids)); },
    async deleteItem(id) { must(await own('items', id)(client.from('items').delete())); },
    /** Excluir uma lista apaga o que há nela, então só sai a que já está vazia. */
    async deleteCategory(id) {
      if (must(await client.from('items').select('id').eq('collection_id', id).limit(1)).length) return;
      must(await own('collections', id)(client.from('collections').delete()));
    },
    async saveSession(day, ids, size) { must(await client.from('prayer_sessions').upsert({ session_date: day, group_ids: ids, size }, { onConflict: 'user_id,session_date' })); },
    async saveSize(size) { must(await client.from('settings').update({ prayer_session_size: size }).eq('user_id', uid)); }
  };
}

async function push(plan, remote, inbox, prayedOn, today) {
  let inboxId = inbox;
  const categoryOf = async item => item.categoryId || (inboxId ||= await remote.createInbox()), resets = [];
  let count = 0;
  const run = async action => { await action; count++; };
  for (const category of plan.saveCategories) await run(remote.saveCategory(category));
  for (const { item, value, from, there } of plan.saveItems) {
    const collection = await categoryOf(item);
    if (!from) {
      await run(remote.insertItem({
        id: item.id, kind: item.kind, title: value.title, notes: value.notes, collection_id: collection, parent_id: item.personId || null, inbox: collection === inboxId,
        due_date: value.dueDate || null, starred: value.starred, emoji: value.emoji || null, position: Number(item.position) || Date.now(), ...(item.createdAt ? { created_at: item.createdAt } : {})
      }));
    } else {
      const patch = {};
      if (from.title !== value.title) patch.title = value.title;
      if (from.notes !== value.notes) patch.notes = value.notes;
      if (from.dueDate !== value.dueDate) patch.due_date = value.dueDate || null;
      if (from.emoji !== value.emoji) patch.emoji = value.emoji || null;
      if (from.starred !== value.starred) Object.assign(patch, { starred: value.starred }, value.starred ? {} : { priority: 0 });
      if (Object.keys(patch).length) await run(remote.updateItem(item.id, patch));
      if (from.place !== value.place) await run(remote.moveItem(item.id, collection, item.personId));
    }
    const was = from || { resolved: false, cycleDone: false };
    if (value.resolved && !was.resolved) {
      await run(remote.apply(item.id, 'resolve', dayKey(item.resolvedAt) || today));
      await run(remote.updateItem(item.id, { resolved_at: item.resolvedAt }));
    } else if (!value.resolved) {
      if (was.resolved) await run(remote.apply(item.id, 'reopen', dayKey(there.resolvedAt) || today));
      // Um motivo reaberto continua "orado" no Elo; aqui vale o que está no Téleios.
      const done = was.resolved ? true : was.cycleDone;
      if (value.cycleDone && !done) await run(remote.apply(item.id, 'pray', dayKey(item.prayedAt) || today));
      else if (!value.cycleDone && done) {
        const day = dayKey(there?.prayedAt) || today;
        // A oração continua no histórico: começou um ciclo novo. Sem ela, a marcação foi desfeita.
        if (was.resolved || prayedOn(item.id, day)) resets.push(item.id); else await run(remote.apply(item.id, 'unpray', day));
      }
    }
  }
  if (resets.length) await run(remote.resetCycle(resets));
  for (const item of plan.dropItems.sort((a, b) => (a.kind === 'person') - (b.kind === 'person'))) await run(remote.deleteItem(item.id));
  for (const id of plan.dropCategories) await run(remote.deleteCategory(id));
  return count;
}

/** Acrescenta ao histórico daqui o que foi registrado no Elo desde a última vez. */
function pullHistory(storage, rows, before) {
  const days = { ...readStored(storage, PRAYER_KEYS.history, {}) }, seen = new Set(before?.seen || []);
  const alike = event => other => other.d === event.d && other.a === event.a && (event.i && other.i ? other.i === event.i : other.t === event.t);
  const add = event => {
    const month = event.d.slice(0, 7);
    if (!(days[month] || []).some(alike(event))) days[month] = [...(days[month] || []), event];
  };
  if (!before) for (const event of Object.values(convertEloData({ collections: [], items: [], prayer_history: rows }).history).flat()) add(event);
  else {
    const undo = { unpray: 'pray', reopen: 'resolve' };
    for (const row of rows) {
      if (seen.has(row.id)) continue;
      const d = dayKey(row.prayed_on), i = String(row.item_id || ''), month = d.slice(0, 7);
      if (undo[row.action]) { if (days[month]) days[month] = days[month].filter(event => !(event.i === i && event.d === d && event.a === undo[row.action])); }
      else if (['pray', 'resolve'].includes(row.action) && row.title_snapshot) add({ d, a: row.action, i, t: row.title_snapshot, ...(row.person_snapshot ? { p: row.person_snapshot } : {}) });
    }
  }
  const at = rows.reduce((latest, row) => later(latest, row.created_at), before?.at || '');
  return { changed: writeStored(storage, PRAYER_KEYS.history, days), base: { at, seen: rows.filter(row => time(row.created_at) >= time(at) - OVERLAP).map(row => row.id) } };
}

function applyIds(storage, ids) {
  if (!ids.size) return;
  const to = id => ids.get(id) || id, session = readStored(storage, PRAYER_KEYS.session, {}), days = readStored(storage, PRAYER_KEYS.history, {});
  if (Array.isArray(session.ids)) writeStored(storage, PRAYER_KEYS.session, { ...session, ids: session.ids.map(to) });
  writeStored(storage, PRAYER_KEYS.history, Object.fromEntries(Object.entries(days).map(([month, events]) => [month, events.map(event => ids.has(event.i) ? { ...event, i: to(event.i) } : event)])));
}

/** Uma sincronização completa. Com dry, só conta o que aconteceria. */
export async function runSync({ storage, remote, uid, base = {}, clock = () => new Date(), gone = 'ask', dry = false }) {
  const today = dayKey(clock()), there = await remote.read(today);
  // Daqui até o fim da gravação local nada é assíncrono: uma edição feita agora não se perde.
  const valid = item => item && typeof item === 'object' && item.id;
  const local = { items: readStored(storage, PRAYER_KEYS.items, []).filter(valid), categories: readStored(storage, PRAYER_KEYS.categories, []).filter(valid), removed: readStored(storage, PRAYER_KEYS.removed, {}) };
  const plan = planSync({ local, remote: there, base, uid, gone });
  if (dry || plan.held) return { counts: plan.counts, held: plan.held, changed: false, base };
  const before = [PRAYER_KEYS.items, PRAYER_KEYS.categories, PRAYER_KEYS.removed, PRAYER_KEYS.session, PRAYER_KEYS.history].map(key => [key, storage.getItem(key)]);
  let changed = false;
  const settings = () => readStored(storage, PRAYER_KEYS.session, {});
  const nextBase = { items: {}, categories: {}, history: base.history, session: base.session, size: base.size };
  let sessionPush = null, sizePush = 0;
  try {
    applyIds(storage, plan.ids);
    changed = [writeStored(storage, PRAYER_KEYS.categories, plan.categories), writeStored(storage, PRAYER_KEYS.items, plan.items)].some(Boolean);
    if (plan.restored.length) writeStored(storage, PRAYER_KEYS.removed, Object.fromEntries(Object.entries(local.removed).filter(([id]) => !plan.restored.includes(id))));

    const hereSize = Number(settings().size) || 0, size = there.size && (there.size !== base.size || !hereSize) ? there.size : hereSize || there.size || DEFAULT_SESSION_SIZE;
    if (hereSize !== size) changed = writeStored(storage, PRAYER_KEYS.session, { date: '', ids: [], ...settings(), size }) || changed;
    if (there.size && there.size !== size) sizePush = size;
    nextBase.size = size;

    // Sorteio de hoje: vale o que mudou por último; na dúvida, o do Elo.
    const join = ids => (ids || []).join(), hereIds = settings().date === today ? settings().ids || [] : null, old = base.session?.date === today ? base.session.ids : null;
    let ids = hereIds;
    if (there.session && (old === null || join(there.session) !== old || !hereIds)) ids = there.session;
    if (ids) {
      if (join(ids) !== join(hereIds)) changed = writeStored(storage, PRAYER_KEYS.session, { ...settings(), date: today, size, ids }) || changed;
      const sendable = ids.filter(id => UUID_RE.test(id));
      if (join(sendable) !== join(there.session)) sessionPush = sendable;
      nextBase.session = { date: today, ids: join(ids) };
    }
  } catch (error) {
    for (const [key, value] of before) { if (value === null) storage.removeItem(key); else storage.setItem(key, value); }
    throw error;
  }

  const prayedOn = (id, day) => (readStored(storage, PRAYER_KEYS.history, {})[day.slice(0, 7)] || []).some(event => event.i === id && event.d === day && event.a === 'pray');
  let after = there;
  if (await push(plan, remote, there.inbox, prayedOn, today)) after = await remote.read(today);
  if (sessionPush) await remote.saveSession(today, sessionPush, nextBase.size);
  if (sizePush) await remote.saveSize(sizePush);

  // Daqui em diante os dois lados concordam: marca o que existe no Elo e guarda a nova base.
  const afterItems = new Map(after.items.map(item => [item.id, item])), afterCategories = new Map(after.categories.map(item => [item.id, item]));
  const people = new Set(after.items.filter(item => item.kind === 'person').map(item => item.id)), cats = new Set(afterCategories.keys());
  for (const [id, { v, ...value }] of Object.entries(plan.base.items)) {
    const row = afterItems.get(id);
    if (row) nextBase.items[id] = { ...value, r: same(shared(row, people, cats), v) ? row.updatedAt : '' };
  }
  for (const [id, value] of Object.entries(plan.base.categories)) if (afterCategories.has(id)) nextBase.categories[id] = { ...value, r: afterCategories.get(id).updatedAt };
  const markElo = (key, known) => {
    const list = readStored(storage, key, []);
    if (list.some(item => item.elo !== uid && known.has(item.id))) writeStored(storage, key, list.map(item => item.elo !== uid && known.has(item.id) ? { ...item, elo: uid } : item));
  };
  markElo(PRAYER_KEYS.items, afterItems);
  markElo(PRAYER_KEYS.categories, afterCategories);
  const since = base.history?.at ? new Date(time(base.history.at) - OVERLAP).toISOString() : '';
  const history = pullHistory(storage, await remote.readHistory(since), base.history?.at ? base.history : null);
  nextBase.history = history.base;
  return { counts: plan.counts, held: false, changed: changed || history.changed, base: nextBase };
}

// ---------------------------------------------------------------- ligação neste aparelho

const LOGIN_ERROR = 'Não foi possível entrar no Elo. Verifique a conexão e tente de novo.';

/** Mantém este aparelho ligado à conta do Elo. A senha nunca é guardada, só a sessão que o Elo devolve. */
export function createEloSync({ accountId, isReady, onUpdate = () => {}, storage = localStorage }) {
  let client = null, timer = 0, running = null, again = false, status = 'idle', failures = 0;
  const link = () => { const value = readStored(storage, LINK_KEY, {}); return value.uid ? value : null; };
  const saveLink = value => storage.setItem(LINK_KEY, JSON.stringify(value));
  const getClient = () => client ||= createClient(ELO_URL, ELO_PUBLIC_KEY, { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false, storageKey: AUTH_KEY } });
  const set = (next, changed = false) => { const differs = next !== status; status = next; if (differs || changed) onUpdate({ changed }); };
  const state = () => { const value = link(); return { linked: Boolean(value), status, at: value?.at || '', email: value?.email || '', gone: value?.held || 0 }; };

  async function forget() {
    clearTimeout(timer);
    storage.removeItem(LINK_KEY);
    try { await getClient().auth.signOut({ scope: 'local' }); } catch { /* A sessão local é apagada mesmo sem conexão. */ }
    for (const key of Object.keys(storage)) if (key.startsWith(AUTH_KEY)) storage.removeItem(key);
  }

  /** Entra no Elo e devolve o que a primeira sincronização faria. Nada muda até confirm(). */
  async function connect(email, password) {
    const login = await getClient().auth.signInWithPassword({ email, password }).catch(error => ({ error }));
    if (login.error) throw new Error(login.error.code === 'invalid_credentials' || login.error.status === 400 ? 'E-mail ou senha do Elo incorretos.' : LOGIN_ERROR);
    const uid = login.data.user.id, current = link();
    // Só renovou o acesso da mesma conta: continua de onde parou.
    if (current?.uid === uid && current.account === accountId()) { status = 'idle'; return { renewed: true, confirm: () => sync() }; }
    try {
      const { counts } = await runSync({ storage, remote: createEloRemote(getClient(), uid), uid, gone: 'keep', dry: true });
      return {
        renewed: false, counts,
        cancel: () => current ? undefined : forget(),
        confirm: () => { saveLink({ account: accountId(), uid, email: login.data.user.email || email, at: '', base: {} }); status = 'idle'; return sync({ gone: 'keep' }); }
      };
    } catch { if (!current) await forget(); throw new Error('O Elo não respondeu como esperado. Tente de novo em instantes.'); }
  }

  async function once(options) {
    const current = link();
    if (!current || !isReady()) return false;
    if (current.account !== accountId()) { await forget(); set('idle', true); return false; }
    const { data, error } = await getClient().auth.getSession();
    if (error && error.name === 'AuthRetryableFetchError') throw error;
    if (data?.session?.user?.id !== current.uid) { set('expired'); return false; }
    set('syncing');
    const result = await runSync({ storage, remote: createEloRemote(getClient(), current.uid), uid: current.uid, base: current.base, ...options });
    // A pessoa pode ter desconectado durante a sincronização.
    if (link()?.uid !== current.uid) return false;
    if (result.held) { saveLink({ ...current, held: result.counts.goneHere }); set('held'); return false; }
    saveLink({ ...current, held: 0, base: result.base, at: new Date().toISOString() });
    failures = 0;
    set('synced', result.changed);
    return true;
  }

  function sync(options = {}) {
    clearTimeout(timer);
    if (running) { again = true; return running; }
    const locked = () => navigator.locks ? navigator.locks.request('teleios-elo-sync', { ifAvailable: true }, lock => lock ? once(options) : schedule(5000)) : once(options);
    running = Promise.resolve().then(locked).catch(error => {
      failures++;
      console.warn('Sincronização com o Elo:', error?.message || error);
      set(error?.status === 401 || error?.code === 'PGRST301' ? 'expired' : 'error');
      if (failures < 5) schedule(Math.min(300000, 10000 * 2 ** failures));
      return false;
    }).finally(() => { running = null; if (again) { again = false; schedule(500); } });
    return running;
  }

  function schedule(delay = 2500) {
    if (!link()) return false;
    clearTimeout(timer);
    timer = setTimeout(() => { if (navigator.onLine !== false) void sync(); }, delay);
    return false;
  }
  // Atualiza sem insistir: ao abrir a tela, ao voltar para o app e de tempos em tempos.
  const refresh = (maxAge = 15000) => { const value = link(); if (value && !running && !['expired', 'held'].includes(status) && Date.now() - time(value.at) > maxAge) void sync(); };

  async function unlink() { await forget(); set('idle', true); status = 'idle'; }

  if (link()) schedule(4000);
  window.addEventListener('online', () => schedule(1500));
  return { state, connect, sync, schedule, refresh, unlink };
}
