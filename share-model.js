// Como cada módulo vira registros compartilháveis e volta para o armazenamento local.
import { isSharedId, openProfile } from './cloud-codec.js';
import { same } from './share-merge.js';

export const KINDS = ['sermon', 'notebook', 'plan', 'book', 'prayer'];
export const KIND_LABELS = { sermon: 'Sermões e aulas', notebook: 'Cadernos', plan: 'Planos de leitura', book: 'Estante', prayer: 'Oração' };
export const LIST_KEYS = {
  sermon: 'canvas-biblico-sermon-library-v1',
  plan: 'canvas-biblico-reading-plans-v1',
  book: 'canvas-biblico-bookshelf-v1'
};
export const ITEMS = 'canvas-biblico-prayer-items-v1';
export const CATEGORIES = 'canvas-biblico-prayer-categories-v1';
export const PERSONAL = 'canvas-biblico-shared-prayer-state-v1';
export const SERIES_STATE = 'canvas-biblico-shared-series-v1';
export const NOTES = 'canvas-biblico-scripture-notes-v1';
export const PAGES = 'canvas-biblico-notebook-pages-v1'; // notas avulsas e capas dos cadernos
export const READER = 'canvas-biblico-independent-reader-v1:';
const DEFAULT_NOTEBOOK = 'Caderno principal';
const isPlain = value => Boolean(value) && typeof value === 'object' && !Array.isArray(value);

export const localId = (owner, recordId) => `s~${owner}~${recordId}`;
export function parseLocalId(id) {
  if (!isSharedId(id)) return null;
  const at = id.indexOf('~', 2);
  return at < 0 ? null : { owner: id.slice(2, at), recordId: id.slice(at + 1) };
}
export const notebookKey = name => String(name || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim().slice(0, 200);
export const kindOfKey = key => key === NOTES || key === PAGES || key.startsWith(READER) ? 'notebook' : key === ITEMS || key === CATEGORIES || key === PERSONAL ? 'prayer' : Object.keys(LIST_KEYS).find(kind => LIST_KEYS[kind] === key) || '';
export const covers = (share, kind, recordId, parents = []) => share.kind === kind && (share.item_id === '' || share.item_id === recordId || parents.includes(share.item_id));
export const recordKey = (owner, kind, recordId) => `${owner}|${kind}|${recordId}`;

const read = (storage, key, fallback) => { try { const value = JSON.parse(storage.getItem(key)); return value ?? fallback; } catch { return fallback; } };
const list = (storage, key) => { const value = read(storage, key, []); return Array.isArray(value) ? value.filter(item => isPlain(item) && typeof item.id === 'string') : []; };
const write = (storage, key, value) => { const raw = JSON.stringify(value); if (raw === storage.getItem(key)) return false; storage.setItem(key, raw); return true; };
const omit = (value, names) => Object.fromEntries(Object.entries(value).filter(([name, item]) => !names.includes(name) && item !== undefined));

// O que é de cada um e não passa para o outro: aba aberta, orações marcadas, destaques.
const SERIES = ['seriesId', 'seriesOrder']; // a organização em séries é de cada um
const PRAYER_PERSONAL = ['cycleDone', 'prayedAt', 'starred'];
function toShared(kind, item) {
  const value = omit(item, ['id']);
  if (kind === 'sermon' && isPlain(value.data)) {
    value.data = omit(value.data, ['lastWorkspaceTab']);
    if (isPlain(value.data.passages)) value.data.passages = omit(value.data.passages, ['activeId']);
  }
  return kind === 'prayer' ? omit(value, [...PRAYER_PERSONAL, 'source', 'color']) : kind === 'sermon' ? omit(value, SERIES) : value;
}
function fromShared(kind, value, current) {
  const item = { ...value };
  if (kind === 'sermon') {
    for (const name of SERIES) if (current && name in current) item[name] = current[name];
    item.data = { ...(value.data || {}) };
    const tab = current?.data?.lastWorkspaceTab, active = current?.data?.passages?.activeId;
    if (tab) item.data.lastWorkspaceTab = tab;
    if (isPlain(item.data.passages)) item.data.passages = { ...item.data.passages, activeId: active ?? item.data.passages.tabs?.[0]?.id ?? '' };
  }
  return item;
}

/* Cadernos: um registro por capítulo de cada caderno, reunindo as notas do leitor principal e das abas. */
function chapterCaches(storage) {
  const caches = [{ key: NOTES, cache: read(storage, NOTES, {}) }];
  for (let index = 0; index < storage.length; index++) {
    const key = storage.key(index);
    if (!key?.startsWith(READER)) continue;
    const state = read(storage, key, null);
    if (isPlain(state?.cache)) caches.push({ key, state, cache: state.cache });
  }
  return caches.filter(({ cache }) => isPlain(cache));
}
const contentOf = source => ({
  breaks: source?.breaks || [], marks: source?.marks || {}, notes: source?.notes || {}, chapterNote: source?.chapterNote || '',
  ...(source?.handwriting?.strokes?.length ? { handwriting: source.handwriting } : {}), ...(source?.updatedAt ? { updatedAt: source.updatedAt } : {})
});
const isEmptyContent = content => !content.breaks.length && !Object.keys(content.marks).length && !Object.keys(content.notes).length && !String(content.chapterNote).trim() && !content.handwriting;
function profilesOf(data) {
  if (Array.isArray(data?.studyNotebooks) && data.studyNotebooks.length) return data.studyNotebooks.filter(profile => typeof profile?.name === 'string').map(profile => ({ id: profile.id, name: profile.name, content: contentOf(profile.content || (profile.id === data.activeStudyNotebookId ? data : null)) }));
  return isPlain(data) ? [{ id: 'study-default', name: DEFAULT_NOTEBOOK, content: contentOf(data) }] : [];
}
function collectNotebooks(storage, shared) {
  const found = new Map();
  for (const { cache } of chapterCaches(storage)) for (const [passageId, data] of Object.entries(cache)) for (const profile of profilesOf(data)) {
    const remote = parseLocalId(profile.id);
    if (Boolean(remote) !== shared || (!shared && isEmptyContent(profile.content))) continue;
    const parent = notebookKey(profile.name), recordId = remote?.recordId || `${parent}|${passageId}`, id = remote ? profile.id : recordId;
    const existing = found.get(id);
    if (existing && String(existing.value.content.updatedAt || '') >= String(profile.content.updatedAt || '')) continue;
    found.set(id, { owner: remote?.owner || '', recordId, parents: [remote ? recordId.slice(0, recordId.lastIndexOf('|')) : parent], value: { passageId, name: profile.name, content: profile.content } });
  }
  return [...found.values(), ...collectPages(storage, shared)];
}
function applyNotebooks(storage, all, nameFor) {
  const touched = applyPages(storage, all.filter(isPageChange), nameFor), changes = all.filter(change => !isPageChange(change));
  if (!changes.length) return touched;
  for (const entry of chapterCaches(storage)) {
    let dirty = false;
    for (const { owner, recordId, value, passageId } of changes) {
      const at = value?.passageId || passageId;
      if (!at) continue;
      let data = entry.cache[at];
      const id = owner ? localId(owner, recordId) : '', name = value && (owner ? nameFor(owner, value.name) : value.name);
      const matches = profile => owner ? profile.id === id : !isSharedId(profile.id) && notebookKey(profile.name) === recordId.slice(0, recordId.lastIndexOf('|'));
      const listed = Array.isArray(data?.studyNotebooks) && data.studyNotebooks.length ? data.studyNotebooks : data ? profilesOf(data).filter(profile => !isEmptyContent(profile.content)) : [];
      const existing = listed.find(matches);
      if (!existing && (!value || entry.key !== NOTES)) continue;
      const profile = value && { ...(existing || { id: id || `study-${Math.random().toString(36).slice(2, 10)}` }), name, content: value.content, ...(value.content.updatedAt ? { updatedAt: value.content.updatedAt } : {}) };
      const profiles = existing ? listed.map(item => matches(item) ? profile : item).filter(Boolean) : [...listed, profile];
      if (!profiles.length) { delete entry.cache[at]; dirty = true; continue; }
      data = { ...(data || { selected: [] }), studyNotebooks: profiles };
      const active = profiles.find(item => item.id === data.activeStudyNotebookId);
      // Se é o caderno aberto, o que está na tela também muda.
      if (!active || active === profile) data = openProfile(data, active || profiles[0]);
      entry.cache[at] = data; dirty = true;
    }
    if (dirty && write(storage, entry.key, entry.state ? { ...entry.state, cache: entry.cache } : entry.cache)) touched.push(entry.key);
  }
  return touched;
}

/* Notas avulsas e capa: registros do mesmo caderno, com finais "nota:<id>" e "capa" no lugar da passagem. */
const lastPart = recordId => recordId.slice(recordId.lastIndexOf('|') + 1), notebookPart = recordId => recordId.slice(0, recordId.lastIndexOf('|'));
const isPageChange = ({ recordId }) => /^(capa$|nota:)/.test(lastPart(recordId));
export const isPageRecord = recordId => isPageChange({ recordId });
function collectPages(storage, shared) {
  return list(storage, PAGES).filter(item => isSharedId(item.id) === shared).map(item => {
    const remote = parseLocalId(item.id), parent = remote ? notebookPart(remote.recordId) : notebookKey(item.notebook);
    const recordId = remote?.recordId || `${parent}|${item.kind === 'cover' ? 'capa' : `nota:${item.id}`}`;
    return { owner: remote?.owner || '', recordId, parents: [parent], value: { ...omit(item, ['id', 'notebook']), name: String(item.notebook || '') } };
  });
}
function applyPages(storage, changes, nameFor) {
  if (!changes.length) return [];
  const items = list(storage, PAGES);
  for (const { owner, recordId, value } of changes) {
    const part = lastPart(recordId), id = owner ? localId(owner, recordId) : part === 'capa' ? `capa:${notebookPart(recordId)}` : part.slice(5);
    const at = items.findIndex(item => item.id === id);
    if (!value) { if (at >= 0) items.splice(at, 1); continue; }
    const entry = { ...omit(value, ['name']), id, notebook: owner ? nameFor(owner, value.name) : value.name };
    if (at < 0) items.push(entry); else items[at] = entry;
  }
  return write(storage, PAGES, items) ? [PAGES] : [];
}

/* Oração: categorias e itens são registros do mesmo tipo, com prefixos c: e i:. */
const prayerParents = item => [item.categoryId && `c:${item.categoryId}`, item.personId && `i:${item.personId}`].filter(Boolean);
export const orphanCategory = owner => localId(owner, 'c:');
const originalId = (id, owner, prefix) => { const remote = parseLocalId(id); return remote?.owner === owner && remote.recordId.startsWith(prefix) ? remote.recordId.slice(2) : ''; };
function collectPrayer(storage, shared) {
  const out = [];
  for (const category of list(storage, CATEGORIES)) {
    const remote = parseLocalId(category.id);
    if (Boolean(remote) !== shared || category.id === orphanCategory(remote?.owner)) continue;
    out.push({ owner: remote?.owner || '', recordId: remote?.recordId || `c:${category.id}`, parents: [], value: toShared('prayer', category) });
  }
  const items = list(storage, ITEMS), people = new Map(items.filter(item => item.kind === 'person').map(item => [item.id, item]));
  for (const item of items) {
    const remote = parseLocalId(item.id);
    if (Boolean(remote) !== shared) continue;
    const value = toShared('prayer', item), person = !remote && item.kind !== 'person' && people.get(item.personId);
    // Nas telas, o motivo aparece onde a pessoa dele está: a categoria dela é a que vale.
    if (person && person.categoryId !== item.categoryId) value.categoryId = isSharedId(person.categoryId) ? '' : person.categoryId || '';
    if (remote) {
      value.categoryId = originalId(item.categoryId, remote.owner, 'c:');
      value.personId = originalId(item.personId, remote.owner, 'i:');
    }
    out.push({ owner: remote?.owner || '', recordId: remote?.recordId || `i:${item.id}`, parents: prayerParents(value), value, orphan: Boolean(remote) && item.categoryId === orphanCategory(remote.owner) });
  }
  return out;
}
function applyPrayer(storage, changes, nameFor) {
  const categories = list(storage, CATEGORIES), items = list(storage, ITEMS), personal = read(storage, PERSONAL, {});
  const put = (target, entry) => { const at = target.findIndex(item => item.id === entry.id); if (at < 0) target.push(entry); else target[at] = entry; };
  const drop = (target, id) => { const at = target.findIndex(item => item.id === id); if (at >= 0) target.splice(at, 1); };
  for (const { owner, recordId, value } of [...changes].sort((a, b) => a.recordId.localeCompare(b.recordId))) {
    const target = recordId.startsWith('c:') ? categories : items, id = owner ? localId(owner, recordId) : recordId.slice(2);
    if (!value) { drop(target, id); continue; }
    if (target === categories) { put(categories, { ...value, id }); continue; }
    const current = items.find(item => item.id === id), entry = { ...value, id };
    if (owner) {
      Object.assign(entry, { cycleDone: false, prayedAt: '', starred: false }, personal[id]);
      if (value.categoryId) entry.categoryId = localId(owner, `c:${value.categoryId}`);
      if (value.personId) entry.personId = localId(owner, `i:${value.personId}`);
    } else for (const name of [...PRAYER_PERSONAL, 'source']) if (current && name in current) entry[name] = current[name];
    put(items, entry);
  }
  return writePrayer(storage, categories, items, nameFor);
}
/** Refaz os vínculos que faltavam quando o motivo chegou antes da pessoa ou da categoria dele. */
export function relinkPrayer(storage, originalOf, nameFor) {
  const categories = list(storage, CATEGORIES), items = list(storage, ITEMS), ids = new Set([...categories, ...items].map(item => item.id));
  let changed = false;
  for (const item of items) {
    const owner = parseLocalId(item.id)?.owner, value = owner && originalOf(item.id);
    if (!value) continue;
    const person = value.personId && localId(owner, `i:${value.personId}`), category = value.categoryId && localId(owner, `c:${value.categoryId}`);
    if (!item.personId && ids.has(person)) { item.personId = person; changed = true; }
    if (item.categoryId === orphanCategory(owner) && ids.has(category)) { item.categoryId = category; changed = true; }
  }
  return changed ? writePrayer(storage, categories, items, nameFor) : [];
}
function writePrayer(storage, categories, items, nameFor) {
  const put = (target, entry) => { const at = target.findIndex(item => item.id === entry.id); if (at < 0) target.push(entry); else target[at] = entry; };
  // Pessoa ou categoria que não foi compartilhada: o motivo aparece sob o nome de quem compartilhou.
  const known = new Set(categories.map(item => item.id)), people = new Set(items.map(item => item.id));
  const orphans = new Set();
  for (const item of items) {
    const owner = parseLocalId(item.id)?.owner;
    if (!owner) continue;
    if (item.personId && !people.has(item.personId)) item.personId = '';
    if (!known.has(item.categoryId) || item.categoryId === orphanCategory(owner)) { item.categoryId = orphanCategory(owner); orphans.add(owner); }
  }
  const kept = categories.filter(item => { const remote = parseLocalId(item.id); return !remote || remote.recordId !== 'c:' || orphans.has(remote.owner); });
  for (const owner of orphans) put(kept, { id: orphanCategory(owner), name: `De ${nameFor(owner)}` });
  return [[CATEGORIES, kept], [ITEMS, items]].filter(([key, value]) => write(storage, key, value)).map(([key]) => key);
}

/** Lê o que é meu (shared=false) ou o que recebi (shared=true) de um módulo. */
export function collect(storage, kind, shared) {
  if (kind === 'notebook') return collectNotebooks(storage, shared);
  if (kind === 'prayer') return collectPrayer(storage, shared);
  return list(storage, LIST_KEYS[kind]).filter(item => isSharedId(item.id) === shared).map(item => {
    const remote = parseLocalId(item.id);
    return { owner: remote?.owner || '', recordId: remote?.recordId || item.id, parents: [], value: toShared(kind, item) };
  });
}

/** Grava mudanças recebidas. owner vazio é conteúdo meu; value nulo remove. Devolve as chaves alteradas. */
export function apply(storage, kind, changes, nameFor = (owner, name) => name || '') {
  if (!changes.length) return [];
  if (kind === 'notebook') return applyNotebooks(storage, changes, nameFor);
  if (kind === 'prayer') return applyPrayer(storage, changes, nameFor);
  const items = list(storage, LIST_KEYS[kind]), series = kind === 'sermon' ? read(storage, SERIES_STATE, {}) : {};
  for (const { owner, recordId, value } of changes) {
    const id = owner ? localId(owner, recordId) : recordId, at = items.findIndex(item => item.id === id);
    if (!value) { if (at >= 0) items.splice(at, 1); continue; }
    const entry = { ...fromShared(kind, value, items[at] || series[id]), id };
    if (at < 0) items.push(entry); else items[at] = entry;
  }
  return write(storage, LIST_KEYS[kind], items) ? [LIST_KEYS[kind]] : [];
}

/**
 * Passa para o dono os motivos criados dentro de uma categoria ou pessoa recebida,
 * e guarda as orações marcadas de quem recebeu, que são só dele.
 */
export function settlePrayer(storage, canEdit) {
  const items = list(storage, ITEMS), personal = read(storage, PERSONAL, {}), present = new Set(items.map(item => item.id)), renamed = new Map();
  for (const item of items) {
    if (isSharedId(item.id)) continue;
    const remote = parseLocalId(item.personId) || parseLocalId(item.categoryId);
    if (!remote) continue;
    const parents = [parseLocalId(item.categoryId)?.recordId, parseLocalId(item.personId)?.recordId].filter(id => id && id !== 'c:');
    if (parents.length && canEdit(remote.owner, parents)) renamed.set(item.id, localId(remote.owner, `i:${item.id}`));
    else { item.categoryId = isSharedId(item.categoryId) ? '' : item.categoryId; item.personId = isSharedId(item.personId) ? '' : item.personId; }
  }
  // O que ainda não chegou a este aparelho mantém o estado salvo.
  const nextPersonal = Object.fromEntries(Object.entries(personal).filter(([id]) => !present.has(id)));
  for (const item of items) {
    if (renamed.has(item.id)) item.id = renamed.get(item.id);
    if (renamed.has(item.personId)) item.personId = renamed.get(item.personId);
    if (isSharedId(item.id) && (item.cycleDone || item.starred)) nextPersonal[item.id] = { cycleDone: Boolean(item.cycleDone), prayedAt: item.prayedAt || '', starred: Boolean(item.starred) };
  }
  write(storage, ITEMS, items);
  if (!same(personal, nextPersonal)) write(storage, PERSONAL, nextPersonal);
}

/** Guarda em que série quem recebeu colocou cada sermão ou aula, para valer nos outros aparelhos. */
export function settleSeries(storage) {
  const items = list(storage, LIST_KEYS.sermon).filter(item => isSharedId(item.id)), saved = read(storage, SERIES_STATE, {}), present = new Set(items.map(item => item.id));
  const next = Object.fromEntries(Object.entries(saved).filter(([id]) => !present.has(id)));
  for (const { id, seriesId, seriesOrder } of items) if (seriesId) next[id] = { seriesId, seriesOrder };
  if (!same(saved, next)) write(storage, SERIES_STATE, next);
}
export function applySeries(storage) {
  const saved = read(storage, SERIES_STATE, {});
  return write(storage, LIST_KEYS.sermon, list(storage, LIST_KEYS.sermon).map(item => isSharedId(item.id) ? { ...omit(item, SERIES), ...saved[item.id] } : item));
}

/** Traz para os itens as orações marcadas em outro aparelho da mesma pessoa. */
export function applyPersonal(storage) {
  const personal = read(storage, PERSONAL, {});
  return write(storage, ITEMS, list(storage, ITEMS).map(item => isSharedId(item.id) ? { ...item, cycleDone: false, prayedAt: '', starred: false, ...personal[item.id] } : item));
}

/**
 * Impede que uma gravação apague ou altere o que a pessoa só pode ver.
 * Devolve o texto a gravar e se algo precisou ser desfeito.
 */
export function protect(key, previousRaw, nextRaw, isLocked) {
  const kind = kindOfKey(key);
  let previous, next;
  try { previous = JSON.parse(previousRaw); next = JSON.parse(nextRaw); } catch { return { raw: nextRaw, blocked: false }; }
  let blocked = false, changed = false;
  if (kind === 'notebook' && key !== PAGES) {
    const before = key === NOTES ? previous : previous?.cache, after = key === NOTES ? next : next?.cache;
    if (!isPlain(before) || !isPlain(after)) return { raw: nextRaw, blocked: false };
    for (const [passageId, data] of Object.entries(before)) for (const profile of data?.studyNotebooks || []) {
      if (!isSharedId(profile.id)) continue;
      const target = after[passageId] ||= { breaks: [], marks: {}, notes: {}, chapterNote: '', selected: [], studyNotebooks: [] }, profiles = target.studyNotebooks ||= [];
      const at = profiles.findIndex(item => item.id === profile.id);
      if (at < 0) { profiles.push(profile); changed = true; continue; }
      const mirror = target.activeStudyNotebookId === profile.id;
      if (!isLocked(profile.id, []) || (same(contentOf(profiles[at].content), contentOf(profile.content)) && (!mirror || same(contentOf(target), contentOf(profile.content))))) continue;
      profiles[at] = profile; changed = blocked = true;
      if (mirror) after[passageId] = openProfile(target, profile);
    }
  } else {
    if (!Array.isArray(previous) || !Array.isArray(next)) return { raw: nextRaw, blocked: false };
    for (const item of previous) {
      if (!isSharedId(item?.id)) continue;
      const at = next.findIndex(other => other?.id === item.id);
      if (at < 0) { next.push(item); changed = true; continue; }
      const parents = [item.categoryId, item.personId].map(id => parseLocalId(id)?.recordId).filter(Boolean);
      if (!isLocked(item.id, parents) || same(toShared(kind, item), toShared(kind, next[at]))) continue;
      const mine = kind === 'prayer' ? Object.fromEntries(PRAYER_PERSONAL.filter(name => name in next[at]).map(name => [name, next[at][name]])) : {};
      if (kind === 'sermon') for (const name of SERIES) if (name in next[at]) mine[name] = next[at][name];
      next[at] = { ...item, ...mine }; changed = blocked = true;
    }
  }
  return { raw: changed ? JSON.stringify(next) : nextRaw, blocked };
}

/** Nome de um registro nas telas de compartilhamento. */
export function titleOf(kind, value) { return String(kind === 'notebook' ? value?.name : value?.title || value?.name || '').slice(0, 300); }
