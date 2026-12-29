// Regras e dados do módulo de oração, trazidos do Elo.
// "Orado" vale para o ciclo atual; "respondido" encerra o motivo.
export const PRAYER_KEYS = {
  items: 'canvas-biblico-prayer-items-v1',
  categories: 'canvas-biblico-prayer-categories-v1',
  history: 'canvas-biblico-prayer-history-v1',
  session: 'canvas-biblico-prayer-session-v1',
  // Exclusões de itens que também existem no Elo, para a sincronização repeti-las lá.
  removed: 'canvas-biblico-prayer-removed-v1'
};
export const DEFAULT_SESSION_SIZE = 5;
const CATEGORY_COLORS = 8;
const MAX_REMOVED = 500;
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

export function createPrayerStore(storage = localStorage, clock = () => new Date(), onChange = () => {}) {
  const read = (key, valid, fallback) => { try { const value = JSON.parse(storage.getItem(key)); return valid(value) ? value : fallback; } catch { return fallback; } };
  const write = (key, value) => { storage.setItem(key, JSON.stringify(value)); onChange(key); };
  const list = key => read(key, Array.isArray, []).filter(item => isPlain(item) && item.id);
  const items = () => list(PRAYER_KEYS.items);
  // A cor segue a ordem de criação: renomear ou criar outra categoria não muda as anteriores.
  const categories = () => list(PRAYER_KEYS.categories).map((item, index) => ({ ...item, color: index % CATEGORY_COLORS })).sort((a, b) => String(a.name).localeCompare(String(b.name), 'pt-BR'));
  const history = () => read(PRAYER_KEYS.history, isPlain, {});
  const settings = () => read(PRAYER_KEYS.session, isPlain, {});
  const stamp = () => clock().toISOString();
  // Uma edição é sempre mais nova que a anterior, mesmo com o relógio deste aparelho atrasado.
  const stampAfter = item => new Date(Math.max(+clock(), (Date.parse(item?.updatedAt || '') || 0) + 1)).toISOString();
  function recordRemoved(list) {
    const gone = list.filter(item => item?.elo);
    if (!gone.length) return;
    const all = { ...read(PRAYER_KEYS.removed, isPlain, {}), ...Object.fromEntries(gone.map(item => [item.id, stamp()])) };
    write(PRAYER_KEYS.removed, Object.fromEntries(Object.entries(all).sort((a, b) => b[1].localeCompare(a[1])).slice(0, MAX_REMOVED)));
  }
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
    const wanted = new Set(ids), all = items(), at = stamp(), changed = [];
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
      if (!wanted.has(item.id) || !applies(item)) return item;
      changed.push(item);
      return { ...item, ...patch(item), updatedAt: stampAfter(item) };
    });
    if (!changed.length) return 0;
    write(PRAYER_KEYS.items, next);
    if (action !== 'star') log(changed, action, all);
    return changed.length;
  }

  function saveItem(input) {
    const all = items(), existing = all.find(item => item.id === input.id), at = stamp();
    const item = {
      kind: 'reason', categoryId: '', personId: '', notes: '', dueDate: '', starred: false, cycleDone: false, prayedAt: '', resolvedAt: '',
      position: Date.now(), createdAt: at, ...existing, ...input, id: existing?.id || newId(), title: String(input.title ?? existing?.title ?? '').trim().slice(0, 300), updatedAt: stampAfter(existing)
    };
    if (!item.title) throw new Error('Escreva um título.');
    const person = item.kind === 'reason' && all.find(other => other.id === item.personId && other.kind === 'person');
    if (person) item.categoryId = person.categoryId;
    else item.personId = '';
    let next = existing ? all.map(other => other.id === item.id ? item : other) : [...all, item];
    // Os motivos acompanham a pessoa quando ela muda de categoria.
    if (item.kind === 'person') next = next.map(other => other.personId === item.id && other.categoryId !== item.categoryId ? { ...other, categoryId: item.categoryId, updatedAt: stampAfter(other) } : other);
    write(PRAYER_KEYS.items, next);
    return item;
  }

  function removeItem(id) {
    const all = items(), gone = item => item.id === id || item.personId === id;
    recordRemoved(all.filter(gone));
    write(PRAYER_KEYS.items, all.filter(item => !gone(item)));
  }

  function saveCategory({ id, name }) {
    const all = list(PRAYER_KEYS.categories), clean = String(name || '').trim().slice(0, 100), existing = all.find(item => item.id === id);
    if (!clean) throw new Error('Escreva o nome da categoria.');
    const twin = all.find(item => item.id !== id && item.name.toLocaleLowerCase('pt-BR') === clean.toLocaleLowerCase('pt-BR'));
    if (twin) throw new Error('Já existe uma categoria com esse nome.');
    const category = { ...existing, id: id || newId(), name: clean, updatedAt: stampAfter(existing) };
    write(PRAYER_KEYS.categories, id ? all.map(item => item.id === id ? category : item) : [...all, category]);
    return category;
  }

  // Excluir a categoria preserva pessoas e motivos, que ficam sem categoria.
  function removeCategory(id) {
    recordRemoved(list(PRAYER_KEYS.categories).filter(item => item.id === id));
    write(PRAYER_KEYS.items, items().map(item => item.categoryId === id ? { ...item, categoryId: '', updatedAt: stampAfter(item) } : item));
    write(PRAYER_KEYS.categories, list(PRAYER_KEYS.categories).filter(item => item.id !== id));
  }

  const sessionSize = () => Math.min(50, Math.max(1, Number(settings().size) || DEFAULT_SESSION_SIZE));
  function saveSession(ids, size = sessionSize()) { write(PRAYER_KEYS.session, { date: dayKey(clock()), size, ids }); }
  const groups = () => buildGroups(items(), categories());

  /** Sessão de hoje; peek não grava, para a tela inicial poder consultar. */
  function today({ peek = false } = {}) {
    const all = groups(), date = dayKey(clock()), size = sessionSize();
    const stored = settings(), current = stored.date === date ? sessionGroups(all, stored) : [];
    // Vagas abertas por um item novo, importado ou excluído são preenchidas no mesmo dia.
    const missing = size - current.length, taken = new Set(current.map(group => group.id));
    const extra = missing > 0 ? generateSession(all.filter(group => !taken.has(group.id)), { date, size: missing }) : [];
    const result = [...current, ...extra];
    if (extra.length && !peek) saveSession(result.map(group => group.id), size);
    return result;
  }

  function reshuffle(size = sessionSize(), seed = `shuffle-${Date.now()}`) {
    saveSession(generateSession(groups(), { date: dayKey(clock()), size, seed }).map(group => group.id), size);
  }

  function swap(id) {
    const current = today().map(group => group.id);
    const candidates = generateSession(groups().filter(group => !current.includes(group.id)), { date: dayKey(clock()), size: 1, seed: `swap-${Date.now()}` });
    if (!candidates.length) return false;
    saveSession(current.map(other => other === id ? candidates[0].id : other));
    return true;
  }

  function resetCycle() {
    write(PRAYER_KEYS.items, items().map(item => !isResolved(item) && item.cycleDone ? { ...item, cycleDone: false, prayedAt: '', updatedAt: stampAfter(item) } : item));
    reshuffle();
  }

  /** Junta dados importados: acrescenta o que falta e só troca o que é mais antigo aqui. */
  function merge(incoming) {
    const time = item => Date.parse(item.updatedAt || '') || 0;
    const mergeList = (current, next) => {
      const map = new Map(current.map(item => [item.id, item]));
      let added = 0, updated = 0;
      for (const item of next) {
        const existing = map.get(item.id);
        if (!existing) added++;
        else if (time(item) > time(existing)) updated++;
        else continue;
        // Campos que só existem aqui, como o relato da resposta, sobrevivem à importação.
        map.set(item.id, { ...existing, ...item });
      }
      return { list: [...map.values()], added, updated };
    };
    const nextItems = mergeList(items(), incoming.items), nextCategories = mergeList(list(PRAYER_KEYS.categories), incoming.categories), days = { ...history() };
    const identity = event => [event.d, event.a, event.i, event.t].join('|');
    for (const [month, events] of Object.entries(incoming.history || {})) {
      const seen = new Set((days[month] || []).map(identity));
      days[month] = [...(days[month] || []), ...events.filter(event => !seen.has(identity(event)))];
    }
    const before = Object.values(PRAYER_KEYS).map(key => [key, storage.getItem(key)]);
    try {
      write(PRAYER_KEYS.categories, nextCategories.list);
      write(PRAYER_KEYS.items, nextItems.list);
      write(PRAYER_KEYS.history, days);
      if (incoming.sessionSize && !settings().size) saveSession([], incoming.sessionSize);
    } catch {
      for (const [key, value] of before) { if (value === null) storage.removeItem(key); else storage.setItem(key, value); }
      throw new Error('Não há espaço suficiente neste navegador. Nada foi alterado.');
    }
    return { added: nextItems.added, updated: nextItems.updated };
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
    let streak = 0;
    while (days.has(dayKey(day))) { streak++; day.setDate(day.getDate() - 1); }
    return { byItem, streak };
  }

  return { insights, items, categories, history, groups, today, sessionSize, apply, saveItem, removeItem, saveCategory, removeCategory, saveSession, reshuffle, swap, resetCycle, merge };
}
