// O que pode ser escolhido em cada módulo ao compartilhar só uma parte.
// Um nó com id é um item de convite; sem id, é só um agrupador (série, "Sem categoria").
import { isSharedId } from './cloud-codec.js';
import { LIST_KEYS, ITEMS, CATEGORIES, collect, isPageRecord, notebookKey } from './share-model.js';

const SERIES = 'canvas-biblico-sermon-series-v1', NOTEBOOK_CATALOG = 'canvas-biblico-notebook-catalog-v1';
const count = (total, one, many) => `${total} ${total === 1 ? one : many}`;
const byTitle = (a, b) => a.title.localeCompare(b.title, 'pt-BR', { numeric: true });
const joined = (...parts) => parts.filter(Boolean).join(' · ');

function prayer(own) {
  const items = own(ITEMS), people = new Set(items.filter(item => item.kind === 'person').map(item => item.id));
  const reason = item => ({ id: `i:${item.id}`, title: item.title || 'Sem título', detail: item.resolvedAt ? 'respondido' : '' });
  const inside = categoryId => {
    const has = item => (item.categoryId || '') === categoryId;
    const persons = items.filter(item => item.kind === 'person' && has(item)).map(person => {
      const reasons = items.filter(item => item.kind !== 'person' && item.personId === person.id).map(reason).sort(byTitle);
      return { id: `i:${person.id}`, title: person.title || 'Sem nome', detail: reasons.length ? count(reasons.length, 'motivo', 'motivos') : '', total: reasons.length, children: reasons };
    }).sort(byTitle);
    const loose = items.filter(item => item.kind !== 'person' && !people.has(item.personId) && has(item)).map(reason).sort(byTitle);
    const reasons = loose.length + persons.reduce((sum, person) => sum + person.total, 0);
    return { detail: joined(persons.length && count(persons.length, 'pessoa', 'pessoas'), reasons && count(reasons, 'motivo', 'motivos')) || 'vazia', children: [...persons, ...loose] };
  };
  const categories = own(CATEGORIES), known = new Set(categories.map(category => category.id));
  // Categoria excluída ou de outra pessoa: aqui o item não tem categoria.
  for (const item of items) if (item.categoryId && !known.has(item.categoryId)) item.categoryId = '';
  const rest = inside('');
  return [...categories.map(category => ({ id: `c:${category.id}`, title: category.name || 'Sem nome', ...inside(category.id) })).sort(byTitle), ...(rest.children.length ? [{ title: 'Sem categoria', ...rest }] : [])];
}

function sermons(own, series) {
  const items = own(LIST_KEYS.sermon), known = new Set(series.map(entry => entry.id));
  const node = item => ({ id: item.id, title: item.title || (item.kind === 'lesson' ? 'Aula sem título' : 'Sermão sem título'), detail: item.kind === 'lesson' ? 'aula' : '' });
  const folder = (entry, above) => {
    if (above.includes(entry.id)) return null;
    const inside = items.filter(item => item.seriesId === entry.id).sort((a, b) => (a.seriesOrder || 0) - (b.seriesOrder || 0)).map(node);
    const children = [...series.filter(other => other.parentId === entry.id).map(other => folder(other, [...above, entry.id])).filter(Boolean), ...inside];
    return children.length ? { title: entry.name || 'Série sem nome', detail: 'série', children } : null;
  };
  const folders = series.filter(entry => !known.has(entry.parentId)).map(entry => folder(entry, [])).filter(Boolean);
  return [...folders, ...items.filter(item => !known.has(item.seriesId)).map(node).sort(byTitle)];
}

export function shareCatalog(kind, storage = localStorage) {
  const read = key => { try { const value = JSON.parse(storage.getItem(key) || '[]'); return Array.isArray(value) ? value : []; } catch { return []; } };
  const own = key => read(key).filter(item => typeof item?.id === 'string' && !isSharedId(item.id)).map(item => ({ ...item }));
  if (kind === 'prayer') return prayer(own);
  if (kind === 'sermon') return sermons(own, own(SERIES));
  if (kind === 'plan') return own(LIST_KEYS.plan).map(plan => ({ id: plan.id, title: plan.name || 'Plano sem nome', detail: String(plan.range || '') })).sort(byTitle);
  if (kind === 'book') return own(LIST_KEYS.book).map(book => ({ id: book.id, title: book.title || 'Livro sem título', detail: String(book.author || '') })).sort(byTitle);
  const notebooks = new Map();
  for (const name of read(NOTEBOOK_CATALOG)) if (typeof name === 'string' && notebookKey(name)) notebooks.set(notebookKey(name), { title: name, chapters: 0, notes: 0 });
  for (const { recordId, parents: [id], value } of collect(storage, 'notebook', false)) {
    const entry = notebooks.get(id) || { title: value.name, chapters: 0, notes: 0 };
    if (!isPageRecord(recordId)) entry.chapters++; else if (value.kind !== 'cover') entry.notes++;
    notebooks.set(id, entry);
  }
  return [...notebooks].map(([id, { title, chapters, notes }]) => ({ id, title, detail: joined(chapters && count(chapters, 'capítulo', 'capítulos'), notes && count(notes, 'nota livre', 'notas livres')) || 'vazio' })).sort(byTitle);
}

/** Todos os itens de convite da árvore. */
export const flatten = nodes => nodes.flatMap(node => [...(node.id ? [{ id: node.id, title: node.title }] : []), ...flatten(node.children || [])]);

/** Estado de cada nó: marcado, coberto por um de cima, ou com parte marcada dentro. */
export function nodeState(node, picked, covered = false) {
  const own = covered || Boolean(node.id && picked.has(node.id)), children = (node.children || []).map(child => nodeState(child, picked, own));
  if (own) return { checked: true, partial: false, covered };
  const checked = !node.id && children.length > 0 && children.every(child => child.checked);
  return { checked, partial: !checked && children.some(child => child.checked || child.partial), covered };
}

/** Marca ou desmarca um nó. Marcar um grupo dispensa os itens de dentro. */
export function toggleNode(node, picked, on) {
  for (const { id } of flatten(node.children || [])) picked.delete(id);
  if (node.id) { if (on) picked.add(node.id); else picked.delete(node.id); return; }
  if (on) for (const child of node.children || []) toggleNode(child, picked, true);
}
