// Histórico de pregações. A pregação principal (a próxima marcada ou a última feita)
// continua em form_dataPregacao e form_locais, como sempre foi; as demais ficam em
// data.preachings. Assim nada precisa ser convertido e as outras telas seguem lendo o mesmo lugar.
export const PREACHING_FIELDS = ['form_dataPregacao', 'form_locais', 'preachingId', 'preachingNotes', 'preachings'];

const text = value => (typeof value === 'string' ? value.trim() : '');
export function isoDate(value) {
  const raw = text(value), br = raw.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  const match = br ? [raw, br[3], br[2], br[1]] : raw.match(/^(\d{4})-(\d{2})-(\d{2})(?:[T\s].*)?$/);
  if (!match) return '';
  const [, year, month, day] = match, check = new Date(Date.UTC(+year, month - 1, +day));
  return check.getUTCFullYear() === +year && check.getUTCMonth() === month - 1 && check.getUTCDate() === +day ? `${year}-${month}-${day}` : '';
}
// "Igreja  Batista Central." e "igreja batista central" são o mesmo lugar.
export const placeKey = value => text(value).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

// Sem id gravado (registros antigos), o id sai da data e do lugar: dois aparelhos chegam ao mesmo.
function mainOf(data) {
  const date = isoDate(data?.form_dataPregacao), place = text(data?.form_locais);
  return { id: text(data?.preachingId) || `p-${date}-${placeKey(place).replace(/[^a-z0-9]+/g, '-').slice(0, 40)}`, date, place, notes: text(data?.preachingNotes) };
}

/** Todas as pregações com data, da mais recente para a mais antiga. */
export function preachingsOf(data) {
  const main = mainOf(data), seen = new Set();
  return [...(main.date ? [main] : []), ...(Array.isArray(data?.preachings) ? data.preachings : []).map(item => ({ id: text(item?.id), date: isoDate(item?.date), place: text(item?.place), notes: text(item?.notes) }))]
    .filter(item => item.id && item.date && !seen.has(item.id) && seen.add(item.id))
    .sort((a, b) => b.date.localeCompare(a.date));
}
/** A próxima marcada; sem nenhuma, a última feita; sem data, só o local previsto. */
export function currentPreaching(data, today) {
  const all = preachingsOf(data);
  return all.filter(item => item.date >= today).at(-1) || all[0] || mainOf(data);
}
/** Outras pregações deste sermão no mesmo lugar. */
export function repeatsAt(data, { id = '', place = '' }) {
  const key = placeKey(place);
  return key ? preachingsOf(data).filter(item => item.id !== id && placeKey(item.place) === key) : [];
}

const newId = () => globalThis.crypto?.randomUUID?.() || `p${Date.now()}${Math.random().toString(36).slice(2, 8)}`;
const stored = ({ id, date, place, notes }) => ({ id, date, place, ...(notes ? { notes } : {}) });
function write(data, entries, today) {
  const next = { ...data }, main = mainOf(data);
  delete next.preachings;
  let rest = entries;
  // Local previsto ainda sem data (ou com data escrita de outro jeito) não é apagado por outra pregação.
  if (main.date || (!main.place && !text(data?.form_dataPregacao)) || entries.some(item => placeKey(item.place) === placeKey(main.place))) {
    const sorted = [...entries].sort((a, b) => b.date.localeCompare(a.date)), current = sorted.filter(item => item.date >= today).at(-1) || sorted[0];
    rest = entries.filter(item => item !== current);
    delete next.preachingId;
    delete next.preachingNotes;
    next.form_dataPregacao = current?.date || '';
    next.form_locais = current?.place || '';
    if (current) next.preachingId = current.id;
    if (current?.notes) next.preachingNotes = current.notes;
  }
  if (rest.length) next.preachings = rest.map(stored);
  return next;
}
const fieldsOf = data => JSON.stringify(PREACHING_FIELDS.map(name => data?.[name] ?? null));
/** Junta as pregações registradas em dois aparelhos: a lista inteira, não campo a campo, para a data de uma não ficar com o local de outra. */
export function mergePreachings(base, mine, theirs, merged, merge, today) {
  const was = fieldsOf(base), ours = fieldsOf(mine), other = fieldsOf(theirs);
  if (ours === other || ours === was || other === was) return merged;
  const main = mainOf(base);
  // Registro antigo, ainda sem id, corrigido direto nos campos: continua sendo a mesma pregação.
  const listOf = data => {
    const list = preachingsOf(data), own = mainOf(data);
    return main.date && own.date && !text(data?.preachingId) && !list.some(item => item.id === main.id) ? list.map(item => (item.id === own.id ? { ...item, id: main.id } : item)) : list;
  };
  const before = preachingsOf(base), known = new Set(before.map(item => item.id)), entries = [];
  for (const item of merge(before, listOf(mine), listOf(theirs))) {
    // A mesma pregação registrada nos dois aparelhos fica uma vez só.
    const twin = known.has(item.id) ? null : entries.find(entry => !known.has(entry.id) && entry.date === item.date && placeKey(entry.place) === placeKey(item.place) && (!entry.notes || !item.notes || entry.notes === item.notes));
    if (twin) Object.assign(twin, { id: twin.id < item.id ? twin.id : item.id, notes: twin.notes || item.notes });
    else entries.push({ ...item });
  }
  if (!entries.length && !before.length) return merged;
  const planned = data => !mainOf(data).date && Boolean(mainOf(data).place || text(data?.form_dataPregacao));
  const frame = planned(theirs) && !planned(mine) && !planned(base) ? theirs : mine, next = { ...merged };
  for (const name of PREACHING_FIELDS) if (frame?.[name] === undefined) delete next[name]; else next[name] = frame[name];
  return write(next, entries, today);
}
/** Quando a principal já passou e há outra marcada, a próxima assume o lugar dela. */
export function settlePreachings(data, today) {
  return mainOf(data).date && currentPreaching(data, today).id !== mainOf(data).id ? write(data, preachingsOf(data), today) : data;
}
/** Acrescenta (sem id) ou altera uma pregação. */
export function savePreaching(data, { id = '', date, place = '', notes = '' }, today) {
  const entry = { id: id || newId(), date: isoDate(date), place: text(place), notes: text(notes) };
  if (!entry.date) return data;
  return write(data, [...preachingsOf(data).filter(item => item.id !== id), entry], today);
}
export function removePreaching(data, id, today) {
  return write(data, preachingsOf(data).filter(item => item.id !== id), today);
}
/** Guarda no histórico a pregação que estava em `before` quando a data principal passou a ser outra. */
export function archivePreaching(before, after) {
  const main = mainOf(before), next = { ...after };
  if (!main.date || main.date === isoDate(after.form_dataPregacao)) return after;
  next.preachings = [...(Array.isArray(after.preachings) ? after.preachings : []), stored(main)];
  next.preachingId = newId();
  delete next.preachingNotes;
  return next;
}
/** Trocar a data de uma pregação já feita: 'next' é outra pregação, 'ask' pode ser só correção. */
export function dateChangeKind(before, after, today) {
  const was = isoDate(before?.form_dataPregacao), now = isoDate(after?.form_dataPregacao);
  if (!was || !now || was === now || was > today) return '';
  return now >= today && now > was ? 'next' : 'ask';
}
/** Locais já usados, dos mais frequentes para os menos. */
export function knownPlaces(records) {
  const found = new Map();
  for (const { data } of records) for (const place of [...new Set([mainOf(data).place, ...preachingsOf(data).map(item => item.place)])]) {
    const key = placeKey(place), entry = found.get(key);
    if (key && entry) entry.count++;
    else if (key) found.set(key, { place, count: 1 });
  }
  return [...found.values()].sort((a, b) => b.count - a.count || a.place.localeCompare(b.place, 'pt-BR')).map(item => item.place);
}
/** O lugar como já foi escrito antes, para o mesmo local não aparecer com dois nomes. */
export const sameSpelling = (records, place) => knownPlaces(records).find(known => placeKey(known) === placeKey(place)) || text(place);

const br = iso => iso.split('-').reverse().join('/');
const joined = list => (list.length > 1 ? `${list.slice(0, -1).join(', ')} e ${list.at(-1)}` : list[0]);
/** Aviso de repetição, ou vazio. */
export function repeatWarning(data, { id = '', place = '' }, today, lesson = false) {
  const repeats = repeatsAt(data, { id, place }), subject = lesson ? 'Esta aula' : 'Este sermão';
  const say = (items, lead) => (items.length ? `${lead} em ${items[0].place}: ${joined(items.slice(0, 3).map(item => br(item.date)))}${items.length > 3 ? ` e mais ${items.length - 3}` : ''}.` : '');
  return [say(repeats.filter(item => item.date <= today), `${subject} já foi ${lesson ? 'dada' : 'pregado'}`), say(repeats.filter(item => item.date > today).reverse(), `${subject} já está ${lesson ? 'marcada' : 'marcado'}`)].filter(Boolean).join(' ');
}
export function preachingSummary(data, today, lesson = false) {
  const done = preachingsOf(data).filter(item => item.date <= today), places = new Set(done.map(item => placeKey(item.place)).filter(Boolean)).size;
  if (!done.length) return '';
  const verb = lesson ? 'Dada' : 'Pregado';
  return `${verb} ${done.length} ${done.length === 1 ? 'vez' : 'vezes'}${places > 1 ? ` em ${places} lugares` : ''}`;
}
