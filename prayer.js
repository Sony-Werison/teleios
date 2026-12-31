// Regras e dados do módulo de oração.
// "Orado" vale para o ciclo atual; "respondido" encerra o motivo.
import { isSharedId } from './cloud-codec.js';
import { envelopeLook } from './prayer-envelopes.js';

export const PRAYER_KEYS = {
  items: 'canvas-biblico-prayer-items-v1',
  categories: 'canvas-biblico-prayer-categories-v1',
  history: 'canvas-biblico-prayer-history-v1',
  session: 'canvas-biblico-prayer-session-v1'
};
export const DEFAULT_SESSION_SIZE = 5;
/** De onde vêm os pedidos do dia: sorteio geral ou as categorias ou pessoas que o usuário escolhe a cada dia. */
export const SESSION_MODES = ['random', 'categories', 'people'];
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const isPlain = value => Boolean(value) && typeof value === 'object' && !Array.isArray(value);
const byTitle = (a, b) => String(a.title).localeCompare(String(b.title), 'pt-BR') || String(a.id).localeCompare(String(b.id));

export function dayKey(value = new Date()) {
  if (typeof value === 'string' && DATE_RE.test(value)) return value;
  const date = new Date(value);
  if (!Number.isFinite(+date)) return '';
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

export function daysUntil(target, today = dayKey()) {
  if (!DATE_RE.test(target || '')) return null;
  return Math.round((Date.parse(target) - Date.parse(today)) / 86400000);
}

export const isResolved = item => Boolean(item.resolvedAt);
/** Novidades de um motivo, da mais antiga para a mais recente. */
export const updatesOf = item => (Array.isArray(item?.updates) ? item.updates : []).filter(entry => isPlain(entry) && entry.id && entry.text)
  .sort((a, b) => String(a.date).localeCompare(String(b.date)) || String(a.createdAt).localeCompare(String(b.createdAt)));
export const isOverdue = (item, today = dayKey()) => item.kind === 'reason' && !isResolved(item) && daysUntil(item.dueDate, today) < 0;
const isStarred = item => item.kind === 'reason' && Boolean(item.starred);

/** Cada pessoa reúne seus motivos; um motivo sem pessoa forma um grupo sozinho. */
export function buildGroups(items, categories = []) {
  const names = new Map(categories.map(category => [category.id, category.name]));
  const people = new Map(items.filter(item => item.kind === 'person').map(item => [item.id, item]));
  const reasons = items.filter(item => item.kind === 'reason');
  const group = (item, person, motives) => {
    const categoryId = names.has(item.categoryId) ? item.categoryId : '';
    return { id: item.id, title: item.title, categoryId, category: names.get(categoryId) || '', person, motives: motives.sort((a, b) => (a.position || 0) - (b.position || 0) || byTitle(a, b)) };
  };
  return [
    ...[...people.values()].map(person => group(person, person, reasons.filter(reason => reason.personId === person.id))),
    ...reasons.filter(reason => !people.has(reason.personId)).map(reason => group(reason, null, [reason]))
  ].sort(byTitle);
}

// Motivos sem categoria e sem pessoa aguardam organização e ficam fora do sorteio.
export const isInboxGroup = group => !group.person && !group.categoryId;
export const activeMotives = group => group.motives.filter(motive => !isResolved(motive));
export const isMandatory = group => !isInboxGroup(group) && activeMotives(group).some(isStarred);

export function isGroupDone(group) {
  const active = activeMotives(group);
  if (!group.person) return active.every(motive => motive.cycleDone);
  const ordinary = active.filter(motive => !isStarred(motive));
  return ordinary.length ? ordinary.every(motive => motive.cycleDone) : Boolean(group.person.cycleDone);
}

function seededRandom(value) {
  let state = 2166136261;
  for (const letter of String(value)) state = Math.imul(state ^ letter.charCodeAt(0), 16777619) >>> 0;
  return () => { state ^= state << 13; state ^= state >>> 17; state ^= state << 5; return (state >>> 0) / 4294967296; };
}

function shuffle(values, random) {
  const result = [...values];
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}

function spreadCategories(groups, random) {
  const buckets = new Map();
  for (const group of groups) buckets.set(group.categoryId, [...(buckets.get(group.categoryId) || []), group]);
  for (const [key, values] of buckets) buckets.set(key, shuffle(values, random));
  const result = [];
  while ([...buckets.values()].some(values => values.length)) {
    for (const key of shuffle([...buckets.keys()], random)) {
      const next = buckets.get(key).shift();
      if (next) result.push(next);
    }
  }
  return result;
}

/** Destaques entram sempre, depois os prazos mais próximos e um sorteio equilibrado entre categorias. */
export function generateSession(groups, { date = dayKey(), size = DEFAULT_SESSION_SIZE, seed = date } = {}) {
  const eligible = groups.filter(group => !isInboxGroup(group) && prayables(group).length).sort((a, b) => a.id.localeCompare(b.id));
  const mandatory = eligible.filter(isMandatory);
  const available = eligible.filter(group => !isMandatory(group) && !isGroupDone(group));
  const nearest = group => Math.min(...activeMotives(group).map(motive => daysUntil(motive.dueDate, date)).filter(days => days !== null && days >= 0));
  const dated = available.filter(group => Number.isFinite(nearest(group))).sort((a, b) => nearest(a) - nearest(b));
  const rest = spreadCategories(available.filter(group => !Number.isFinite(nearest(group))), seededRandom(seed));
  return [...mandatory, ...[...dated, ...rest].slice(0, Math.max(0, size - mandatory.length))];
}

/** Mantém a seleção do dia depois de orar; novos destaques entram e excluídos saem. */
export function sessionGroups(groups, stored) {
  const index = new Map(groups.filter(group => !isInboxGroup(group)).map(group => [group.id, group]));
  const ids = new Set([...groups.filter(isMandatory).map(group => group.id), ...(stored?.ids || [])]);
  return [...ids].map(id => index.get(id)).filter(group => group && prayables(group).length);
}

/** O que há para orar em um grupo: os motivos abertos ou, sem nenhum, a própria pessoa. */
export function prayables(group) {
  const active = activeMotives(group);
  return active.length || !group.person ? active : [group.person];
}

export function progressOf(groups) {
  const targets = groups.flatMap(prayables);
  return { total: targets.length, done: targets.filter(item => item.cycleDone).length };
}

/** Tempo entre dois dias em palavras: "12 dias", "4 meses", "1 ano e 2 meses". */
export function elapsedText(from, to) {
  const days = daysUntil(to, from);
  if (!DATE_RE.test(from || '') || days === null || days < 0) return '';
  if (!days) return 'no mesmo dia';
  if (days < 60) return `${days} ${days === 1 ? 'dia' : 'dias'}`;
  const [y1, m1, d1] = from.split('-').map(Number), [y2, m2, d2] = to.split('-').map(Number);
  const months = (y2 - y1) * 12 + m2 - m1 - (d2 < d1 ? 1 : 0), years = Math.floor(months / 12), rest = months % 12;
  const count = (value, one, many) => value ? `${value} ${value === 1 ? one : many}` : '';
  return [count(years, 'ano', 'anos'), count(rest, 'mês', 'meses')].filter(Boolean).join(' e ');
}

const MEMORY_MIN_DAYS = 30;
/** Uma resposta antiga para lembrar: sempre no aniversário dela e, nos outros dias, um em cada três. */
export function pickMemory(items, today = dayKey()) {
  const old = items.filter(item => item.kind === 'reason' && isResolved(item) && -daysUntil(dayKey(item.resolvedAt), today) >= MEMORY_MIN_DAYS).sort((a, b) => String(a.id).localeCompare(String(b.id)));
  const birthdays = old.filter(item => dayKey(item.resolvedAt).slice(5) === today.slice(5)), random = seededRandom(`memory-${today}`);
  if (!birthdays.length && random() >= 1 / 3) return null;
  const pool = birthdays.length ? birthdays : old, told = pool.filter(item => item.answer), from = told.length ? told : pool;
  return from[Math.floor(random() * from.length)] || null;
}

export function createPrayerStore(storage = localStorage, clock = () => new Date()) {
  const read = (key, valid, fallback) => { try { const value = JSON.parse(storage.getItem(key)); return valid(value) ? value : fallback; } catch { return fallback; } };
  const write = (key, value) => storage.setItem(key, JSON.stringify(value));
  const list = key => read(key, Array.isArray, []).filter(item => isPlain(item) && item.id);
  // O motivo diário e o que foi escolhido para hoje valem só no dia em que foram orados. Isso é calculado ao ler, sem gravar:
  // a virada do dia não disputa com uma oração marcada em outro aparelho.
  const stored = () => list(PRAYER_KEYS.items);
  const items = () => {
    const today = dayKey(clock()), picked = picks(), daily = item => isStarred(item) || picked.has(item.id) || picked.has(item.personId) || picked.has(item.categoryId);
    return stored().map(item => item.cycleDone && daily(item) && dayKey(item.prayedAt || '') !== today ? { ...item, cycleDone: false } : item);
  };
  // Sem aparência escolhida, ela segue a ordem de criação: criar outra categoria não muda as anteriores.
  const categories = () => [list(PRAYER_KEYS.categories)].flatMap(all => [...all.filter(item => !isSharedId(item.id)), ...all.filter(item => isSharedId(item.id))]).map((item, index) => { const look = envelopeLook(item.look, index, item.name); return { ...item, look, color: look.color }; }).sort((a, b) => String(a.name).localeCompare(String(b.name), 'pt-BR'));
  const history = () => read(PRAYER_KEYS.history, isPlain, {});
  const settings = () => read(PRAYER_KEYS.session, isPlain, {});
  const stamp = () => clock().toISOString();
  const newId = () => globalThis.crypto?.randomUUID?.() || `p-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;

  // Cada evento guarda uma cópia do título: o histórico continua legível se o motivo for excluído.
  function log(targets, action, all = items()) {
    const days = history(), today = dayKey(clock()), month = today.slice(0, 7);
    const people = new Map(all.map(item => [item.id, item.title]));
    let events = [...(days[month] || [])];
    for (const item of targets) {
      const same = kind => event => !(event.i === item.id && event.d === today && event.a === kind);
      if (action === 'unpray') events = events.filter(same('pray'));
      else if (action === 'reopen') events = events.filter(same('resolve'));
      else events.push({ d: today, a: action, i: item.id, t: item.title, ...(people.has(item.personId) ? { p: people.get(item.personId) } : {}) });
    }
    write(PRAYER_KEYS.history, { ...days, [month]: events });
  }

  function apply(ids, action, { answer = '' } = {}) {
    const wanted = new Set(ids), all = stored(), current = new Map(items().map(item => [item.id, item])), at = stamp(), changed = [];
    const applies = {
      pray: item => !isResolved(item) && !item.cycleDone,
      unpray: item => !isResolved(item) && item.cycleDone,
      resolve: item => item.kind === 'reason' && !isResolved(item),
      reopen: item => item.kind === 'reason' && isResolved(item),
      star: item => item.kind === 'reason'
    }[action];
    const patch = {
      pray: () => ({ cycleDone: true, prayedAt: at }),
      unpray: () => ({ cycleDone: false, prayedAt: '' }),
      resolve: () => ({ resolvedAt: at, answer: String(answer).trim().slice(0, 10000) }),
      reopen: () => ({ resolvedAt: '' }),
      star: item => ({ starred: !item.starred })
    }[action];
    const next = all.map(item => {
      if (!wanted.has(item.id) || !applies(current.get(item.id))) return item;
      changed.push(item);
      return { ...item, ...patch(item), updatedAt: at };
    });
    if (!changed.length) return 0;
    write(PRAYER_KEYS.items, next);
    if (action !== 'star') log(changed, action, all);
    return changed.length;
  }

  function saveItem(input) {
    const all = stored(), existing = all.find(item => item.id === input.id), at = stamp();
    // Dentro de uma categoria ou pessoa recebida, o motivo novo já nasce de quem a compartilhou.
    const owner = [input.personId, input.categoryId].find(isSharedId)?.split('~')[1], id = existing?.id || (owner ? `s~${owner}~i:${newId()}` : newId());
    const item = {
      kind: 'reason', categoryId: '', personId: '', notes: '', dueDate: '', starred: false, cycleDone: false, prayedAt: '', resolvedAt: '',
      position: Date.now(), createdAt: at, ...existing, ...input, id, title: String(input.title ?? existing?.title ?? '').trim().slice(0, 300), updatedAt: at
    };
    if (!item.title) throw new Error('Escreva um título.');
    const person = item.kind === 'reason' && all.find(other => other.id === item.personId && other.kind === 'person');
    if (person) item.categoryId = person.categoryId;
    else item.personId = '';
    let next = existing ? all.map(other => other.id === item.id ? item : other) : [...all, item];
    // Os motivos acompanham a pessoa quando ela muda de categoria.
    if (item.kind === 'person') next = next.map(other => other.personId === item.id && other.categoryId !== item.categoryId ? { ...other, categoryId: item.categoryId, updatedAt: at } : other);
    write(PRAYER_KEYS.items, next);
    return item;
  }

  function removeItem(id) { write(PRAYER_KEYS.items, stored().filter(item => item.id !== id && item.personId !== id)); }

  function changeUpdates(itemId, change) {
    const item = stored().find(entry => entry.id === itemId && entry.kind === 'reason');
    if (!item) throw new Error('Este motivo não está mais na sua lista.');
    saveItem({ id: itemId, updates: change(updatesOf(item)) });
  }
  /** Registra uma novidade com data; com id, corrige uma que já existe. */
  function saveUpdate(itemId, { id = '', date, text }) {
    const clean = String(text || '').trim().slice(0, 10000);
    if (!clean) throw new Error('Escreva a novidade.');
    if (!DATE_RE.test(date || '') || daysUntil(date, dayKey(clock())) > 0) throw new Error('Escolha uma data até hoje.');
    changeUpdates(itemId, all => {
      if (!id) return [...all, { id: newId(), date, text: clean, createdAt: stamp() }];
      if (!all.some(entry => entry.id === id)) throw new Error('Esta novidade não está mais na história.');
      return all.map(entry => entry.id === id ? { ...entry, date, text: clean } : entry);
    });
  }
  function removeUpdate(itemId, id) { changeUpdates(itemId, all => all.filter(entry => entry.id !== id)); }

  /** Motivos com o prazo vencido, à espera de uma decisão. */
  const overdue = () => items().filter(item => isOverdue(item, dayKey(clock()))).sort((a, b) => a.dueDate.localeCompare(b.dueDate) || byTitle(a, b));

  function saveCategory({ id, name, look }) {
    const all = list(PRAYER_KEYS.categories), clean = String(name || '').trim().slice(0, 100), at = stamp();
    if (!clean) throw new Error('Escreva o nome da categoria.');
    const twin = all.find(item => item.id !== id && !isSharedId(item.id) && item.name.toLocaleLowerCase('pt-BR') === clean.toLocaleLowerCase('pt-BR'));
    if (twin) throw new Error('Já existe uma categoria com esse nome.');
    const category = { ...all.find(item => item.id === id), id: id || newId(), name: clean, ...(look ? { look } : {}), updatedAt: at };
    write(PRAYER_KEYS.categories, id ? all.map(item => item.id === id ? category : item) : [...all, category]);
    return category;
  }

  // Excluir a categoria preserva pessoas e motivos, que ficam sem categoria.
  function removeCategory(id) {
    const at = stamp();
    write(PRAYER_KEYS.items, stored().map(item => item.categoryId === id ? { ...item, categoryId: '', updatedAt: at } : item));
    write(PRAYER_KEYS.categories, list(PRAYER_KEYS.categories).filter(item => item.id !== id));
  }

  const cleanSize = value => Math.min(50, Math.max(1, Math.round(Number(value)) || DEFAULT_SESSION_SIZE));
  // Categorias e pessoas são escolhidas a cada dia: a escolha de ontem não vale hoje.
  function picks() {
    const { mode, pickedOn, categoryIds, personIds } = settings(), ids = mode === 'categories' ? categoryIds : mode === 'people' ? personIds : [];
    return new Set(pickedOn === dayKey(clock()) && Array.isArray(ids) ? ids : []);
  }
  /** Como o dia é montado; pending pede que o usuário escolha as categorias ou pessoas de hoje. */
  function sessionChoice() {
    const { mode: saved, size, configured } = settings(), mode = SESSION_MODES.includes(saved) ? saved : 'random', picked = picks();
    const known = mode === 'categories' ? list(PRAYER_KEYS.categories) : stored().filter(item => item.kind === 'person'), ids = known.map(item => item.id).filter(id => picked.has(id));
    return { mode, size: cleanSize(size), configured: Boolean(configured), ids, pending: mode !== 'random' && !ids.length };
  }
  /** Categorias (com motivos) ou pessoas que podem ser escolhidas; prayed diz quem já foi orado neste ciclo. */
  function sessionOptions(mode) {
    const all = buildGroups(stored(), categories()), option = (id, name, categoryId, own) => ({ id, name, categoryId, prayed: own.flatMap(prayables).every(item => item.cycleDone) });
    if (mode === 'people') return all.filter(group => group.person).map(group => option(group.id, group.title, group.categoryId, [group]));
    return categories().map(category => [category, all.filter(group => group.categoryId === category.id && prayables(group).length)]).filter(([, own]) => own.length).map(([category, own]) => option(category.id, category.name, category.id, own));
  }
  function saveSession(ids) { write(PRAYER_KEYS.session, { ...settings(), date: dayKey(clock()), size: sessionChoice().size, ids }); }
  /** Guarda a escolha. O sorteio de hoje só é refeito se algo mudou. */
  function saveSessionChoice({ mode, size, ids = [] }) {
    if (mode === 'categories' && !ids.length) throw new Error('Escolha pelo menos uma categoria.');
    if (mode === 'people' && !ids.length) throw new Error('Escolha pelo menos uma pessoa.');
    const before = sessionChoice(), today = dayKey(clock());
    write(PRAYER_KEYS.session, { ...settings(), mode, size: cleanSize(size), configured: true, ...(mode === 'random' ? {} : { pickedOn: today, [mode === 'people' ? 'personIds' : 'categoryIds']: ids }) });
    if (mode === 'random' && (before.mode !== 'random' || before.size !== cleanSize(size))) reshuffle();
  }
  const groups = () => buildGroups(items(), categories());

  // Respondidos hoje guardam a vaga: responder não traz outro motivo para a lista do dia.
  const answeredToday = all => {
    const stored = settings(), ids = new Set(stored.date === dayKey(clock()) ? stored.ids : []);
    return all.filter(group => ids.has(group.id) && !isInboxGroup(group) && !prayables(group).length).map(group => group.id);
  };

  /** Sessão de hoje; peek não grava, para a tela inicial poder consultar. */
  function today({ peek = false } = {}) {
    const all = groups(), date = dayKey(clock()), { mode, size } = sessionChoice();
    if (mode !== 'random') { const picked = picks(); return sessionGroups(all, { ids: all.filter(group => picked.has(mode === 'people' ? group.id : group.categoryId)).map(group => group.id) }); }
    const stored = settings(), current = stored.date === date ? sessionGroups(all, stored) : [];
    // Vagas abertas por um item novo ou excluído são preenchidas no mesmo dia.
    const answered = answeredToday(all), missing = size - current.length - (current.length ? answered.length : 0), taken = new Set(current.map(group => group.id));
    const extra = missing > 0 ? generateSession(all.filter(group => !taken.has(group.id)), { date, size: missing }) : [];
    const result = [...current, ...extra];
    if (extra.length && !peek) saveSession([...result.map(group => group.id), ...answered]);
    return result;
  }

  function reshuffle(seed = `shuffle-${Date.now()}`) {
    saveSession(generateSession(groups(), { date: dayKey(clock()), size: sessionChoice().size, seed }).map(group => group.id));
  }

  function swap(id) {
    const current = today().map(group => group.id);
    const candidates = generateSession(groups().filter(group => !current.includes(group.id)), { date: dayKey(clock()), size: 1, seed: `swap-${Date.now()}` });
    if (!candidates.length) return false;
    saveSession([...current.map(other => other === id ? candidates[0].id : other), ...answeredToday(groups())]);
    return true;
  }

  function resetCycle() {
    const at = stamp();
    write(PRAYER_KEYS.items, stored().map(item => !isResolved(item) && item.cycleDone ? { ...item, cycleDone: false, prayedAt: '', updatedAt: at } : item));
    if (sessionChoice().mode === 'random') reshuffle();
  }

  /** Resumo do histórico: vezes e último dia por motivo, e dias seguidos com oração. */
  function insights() {
    const byItem = new Map(), days = new Set();
    for (const event of Object.values(history()).flat()) {
      if (event?.a !== 'pray' || !event.d) continue;
      days.add(event.d);
      const entry = byItem.get(event.i) || { count: 0, last: '' };
      byItem.set(event.i, { count: entry.count + 1, last: event.d > entry.last ? event.d : entry.last });
    }
    const day = clock();
    day.setHours(12, 0, 0, 0);
    // O dia de hoje ainda pode ser completado, então não quebra a sequência.
    if (!days.has(dayKey(day))) day.setDate(day.getDate() - 1);
    const today = days.has(dayKey(clock()));
    let streak = 0;
    while (days.has(dayKey(day))) { streak++; day.setDate(day.getDate() - 1); }
    return { byItem, streak, today };
  }

  return { insights, items, categories, history, groups, today, sessionChoice, sessionOptions, saveSessionChoice, apply, saveItem, removeItem, saveUpdate, removeUpdate, overdue, saveCategory, removeCategory, reshuffle, swap, resetCycle };
}
