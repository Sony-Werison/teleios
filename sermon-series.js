// Séries e aulas da biblioteca. Aulas e sermões ficam na mesma lista: a aula
// tem kind 'lesson'; sem esse campo o registro é um sermão. A série é uma pasta:
// guarda o nome e a pasta onde está (parentId), e a ordem entre pastas é a da
// lista. Cada registro guarda a própria posição na pasta (seriesOrder).
export const LESSON_KIND = 'lesson';
export const LESSON_PROFILE_ID = 'aula';

// A aula não tem etapas de preparação: só Bíblia, Diagrama, Esboço e Apresentação.
export const lessonOutline = { schemaVersion: 2, meta: { title: 'Aula' }, parts: [], genres: {}, genreQuestions: {}, glossary: {}, stages: [] };

export const isLesson = record => record?.kind === LESSON_KIND;
export const kindOf = record => (isLesson(record) ? LESSON_KIND : '');

const SERMON_WORDS = { noun: 'sermão', Noun: 'Sermão', the: 'o sermão', of: 'do sermão', this: 'este sermão', new: 'Novo sermão', untitled: 'Sermão sem título', where: 'Local de pregação', when: 'Data de pregação', wherePlaceholder: 'Onde será pregado?' };
const LESSON_WORDS = { noun: 'aula', Noun: 'Aula', the: 'a aula', of: 'da aula', this: 'esta aula', new: 'Nova aula', untitled: 'Aula sem título', where: 'Local da aula', when: 'Data da aula', wherePlaceholder: 'Onde será a aula?' };
export const kindWords = record => (isLesson(record) ? LESSON_WORDS : SERMON_WORDS);

const plural = (count, one, many) => `${count} ${count === 1 ? one : many}`;
export function countLabel(records) {
  const lessons = records.filter(isLesson).length, sermons = records.length - lessons;
  const parts = [];
  if (sermons || !lessons) parts.push(plural(sermons, 'sermão', 'sermões'));
  if (lessons) parts.push(plural(lessons, 'aula', 'aulas'));
  return parts.join(' · ');
}

export function normalizeSeries(value) {
  const seen = new Set();
  const list = (Array.isArray(value) ? value : []).filter(item => {
    if (!item || typeof item.id !== 'string' || !item.id || seen.has(item.id)) return false;
    seen.add(item.id);
    return true;
  }).map(item => ({ ...item, name: String(item.name || '').trim().slice(0, 80) || 'Série sem nome' }));
  // Pasta que sumiu ou que ficou dentro de si mesma (dois aparelhos ao mesmo tempo) volta para o início.
  const byId = new Map(list.map(item => [item.id, item]));
  for (const item of list) if (!byId.has(item.parentId)) delete item.parentId;
  for (const item of list) {
    const above = new Set();
    let at = byId.get(item.parentId);
    while (at && at !== item && !above.has(at)) { above.add(at); at = byId.get(at.parentId); }
    if (at === item) delete item.parentId;
  }
  return list;
}

export const seriesChildren = (list, parentId = '') => list.filter(item => (item.parentId || '') === parentId);
// Da pasta de fora até a própria.
export function seriesPath(list, series) {
  const path = [];
  for (let at = series; at && !path.includes(at); at = list.find(item => item.id === at.parentId)) path.unshift(at);
  return path;
}
// A pasta e tudo o que há dentro dela, na ordem da tela.
export const seriesTree = (list, series) => [series, ...seriesChildren(list, series.id).flatMap(child => seriesTree(list, child))];
export function moveSeriesTo(list, series, parentId) {
  const target = list.find(item => item.id === parentId);
  if ((parentId && !target) || (target && seriesTree(list, series).includes(target))) return false;
  if (target) series.parentId = parentId; else delete series.parentId;
  list.push(...list.splice(list.indexOf(series), 1));
  return true;
}
// Reordena só as pastas de ids; as demais ficam onde estão.
export function setSeriesOrder(list, ids) {
  const slots = list.flatMap((item, index) => (ids.includes(item.id) ? [index] : []));
  const sorted = ids.map(id => list.find(item => item.id === id)).filter(Boolean);
  slots.forEach((slot, index) => { list[slot] = sorted[index]; });
}

const position = record => (Number.isFinite(record?.seriesOrder) ? record.seriesOrder : Infinity);
export function seriesItems(library, seriesId) {
  return library.filter(item => item.seriesId === seriesId)
    .sort((a, b) => (position(a) === position(b) ? 0 : position(a) - position(b)));
}
const renumber = items => items.forEach((item, index) => { item.seriesOrder = index + 1; });

// A série aparece na aba do que há nela e nas subpastas; vazia, na aba em que foi criada.
export function seriesFitsKind(library, series, kind, list = []) {
  const items = seriesItems(library, series.id), children = seriesChildren(list, series.id);
  if (items.length || children.length) return items.some(item => kindOf(item) === kind) || children.some(child => seriesFitsKind(library, child, kind, list));
  return series.kind === undefined || series.kind === kind;
}
// Quem não está em ids (chegou de outro aparelho) fica no fim.
export function setSeriesSequence(library, seriesId, ids) {
  const rank = item => (ids.includes(item.id) ? ids.indexOf(item.id) : ids.length);
  renumber(seriesItems(library, seriesId).sort((a, b) => rank(a) - rank(b)));
}

export function removeFromSeries(record) {
  delete record.seriesId;
  delete record.seriesOrder;
}
// Quem entra vai para o fim; quem já está na série mantém a posição.
export function addToSeries(library, records, seriesId) {
  const items = seriesItems(library, seriesId);
  for (const record of records) {
    if (record.seriesId === seriesId) continue;
    record.seriesId = seriesId;
    items.push(record);
  }
  renumber(items);
}
export function moveInSeries(library, record, delta) {
  const items = seriesItems(library, record.seriesId), from = items.indexOf(record), to = from + delta;
  if (from < 0 || to < 0 || to >= items.length) return false;
  items.splice(to, 0, ...items.splice(from, 1));
  renumber(items);
  return true;
}
// Sem data vai para o fim, na ordem em que já estava.
export function sortByDate(items, dateOf) {
  const key = item => dateOf(item) || '9999';
  return [...items].sort((a, b) => key(a).localeCompare(key(b)));
}
