// Organização pessoal dos cadernos: pastas (com o visual delas), subpastas, ordem das notas e a opção de usar ou não cada caderno na Bíblia.
// Vale também para cadernos recebidos: cada pessoa arruma os seus sem mudar nada para quem compartilhou.
import { COVER_SYMBOLS, notebookKey, notebookSeed } from './notebook-pages.js';
import { seriesChildren, seriesPath, seriesTree } from './sermon-series.js';

export const FOLDERS = 'canvas-biblico-notebook-folders-v1';
export const FOLDER_STYLES = [
  { id: 'elastico', label: 'Com elástico' },
  { id: 'aba', label: 'Com aba' },
  { id: 'plastica', label: 'Plástica' },
  { id: 'couro', label: 'Couro' }
];
// `strip` é a tarja da etiqueta; `ink`, o nome gravado direto no couro.
const color = (id, label, bg, dark, band, strip = '#a83a32', ink = '#f3dfb4', inner = '#c9b48f') => ({ id, label, bg, dark, band, strip, ink, inner });
export const FOLDER_COLORS = [
  color('azul', 'Azul', '#2f5f9a', '#1d3f6b', '#16263c'),
  color('vermelho', 'Vermelho', '#b23a35', '#7c2320', '#4a1210', '#2f5f9a'),
  color('verde', 'Verde', '#35764f', '#1f4d32', '#10291b'),
  color('kraft', 'Kraft', '#c39a68', '#93693c', '#2c2119', '#a83a32', '#38230c', '#a67f50'),
  color('amarelo', 'Amarelo', '#dcae3c', '#a87c1c', '#5b3f0a', '#a83a32', '#3b2806'),
  color('preto', 'Preto', '#3a3d42', '#1f2124', '#b3322d', '#2f5f9a'),
  color('laranja', 'Laranja', '#d2722f', '#9a4a17', '#4d2208', '#2f5f9a', '#fff0d6'),
  color('rosa', 'Rosa', '#d58a9c', '#a25a6d', '#5c2735', '#2f5f9a', '#42131f'),
  color('roxo', 'Roxo', '#6b4d8c', '#44305e', '#251736'),
  color('turquesa', 'Turquesa', '#2b8a8c', '#175a5c', '#0c3334'),
  color('cinza', 'Cinza', '#8b9096', '#5f646a', '#2a2d31', '#2f5f9a', '#1d1f22'),
  color('branco', 'Branco', '#e9e6de', '#bdb8ac', '#4a4d52', '#2f5f9a', '#3a352a')
];
const AUTO_COLORS = 6; // sem cor escolhida, a pasta recebe uma das primeiras, sempre a mesma
/** Estilo, cor e símbolo de uma pasta. O que não foi escolhido, ou não existe mais, volta para o padrão. */
export function folderLook(item) {
  const known = (list, id) => list.some(entry => entry.id === id) ? id : '';
  return { style: known(FOLDER_STYLES, item?.style) || FOLDER_STYLES[0].id, color: known(FOLDER_COLORS, item?.color) || FOLDER_COLORS[notebookSeed(item?.id || '') % AUTO_COLORS].id, symbol: known(COVER_SYMBOLS, item?.symbol) };
}

export const NOTE_SORTS = [['recent', 'Mais recentes'], ['created', 'Data de criação'], ['title', 'Título (A–Z)'], ['manual', 'Minha ordem']];
/** `titleOf` dá o título à vista. Na ordem própria, uma nota que ainda não foi colocada fica no começo. */
export function orderNotes(notes, { sort, order }, titleOf) {
  if (sort === 'title') return [...notes].sort((a, b) => titleOf(a).localeCompare(titleOf(b), 'pt-BR', { numeric: true }));
  if (sort === 'created') return [...notes].sort((a, b) => String(a.createdAt || a.updatedAt || '').localeCompare(String(b.createdAt || b.updatedAt || '')));
  if (sort !== 'manual') return notes;
  const place = new Map(order.map((id, index) => [id, index]));
  return [...notes].sort((a, b) => (place.get(a.id) ?? -1) - (place.get(b.id) ?? -1));
}

const byName = (a, b) => a.name.localeCompare(b.name, 'pt-BR', { numeric: true });
const recordId = name => `caderno:${notebookKey(name)}`;
const stamp = () => new Date().toISOString();

function read(storage) {
  let value;
  try { value = JSON.parse(storage.getItem(FOLDERS)); } catch { /* recomeça vazio */ }
  const list = [...new Map((Array.isArray(value) ? value : []).filter(item => item && typeof item.id === 'string').map(item => [item.id, { ...item }])).values()];
  const folders = list.filter(item => item.kind === 'folder'), known = new Set(folders.map(item => item.id));
  for (const folder of folders) {
    folder.name = String(folder.name || '').trim().slice(0, 60) || 'Pasta sem nome';
    if (!known.has(folder.parentId)) delete folder.parentId;
  }
  // Dois aparelhos podem guardar uma pasta dentro da outra ao mesmo tempo: a que fechou o círculo volta para o início.
  for (const folder of folders) {
    const seen = new Set();
    let at = folder;
    while (at && !seen.has(at)) { seen.add(at); at = folders.find(item => item.id === at.parentId); }
    if (at === folder) delete folder.parentId;
  }
  return { folders, notebooks: list.filter(item => item.kind === 'notebook') };
}
const write = ({ folders, notebooks }, storage) => storage.setItem(FOLDERS, JSON.stringify([...folders, ...notebooks]));

/** Leitura única para desenhar uma tela inteira. */
export function loadOrganizer(storage = localStorage) {
  const { folders, notebooks } = read(storage), records = new Map(notebooks.map(item => [item.id, item])), known = new Set(folders.map(item => item.id));
  return {
    folders,
    folder: id => folders.find(item => item.id === id) || null,
    children: (id = '') => seriesChildren(folders, id).sort(byName),
    path: id => seriesPath(folders, folders.find(item => item.id === id)),
    tree: id => { const folder = folders.find(item => item.id === id); return folder ? seriesTree(folders, folder).map(item => item.id) : []; },
    folderOf: name => { const id = records.get(recordId(name))?.folder; return known.has(id) ? id : ''; },
    noteOrder: name => { const item = records.get(recordId(name)); return { sort: NOTE_SORTS.some(([id]) => id === item?.notesSort) ? item.notesSort : 'recent', order: Array.isArray(item?.notesOrder) ? item.notesOrder : [] }; },
    inBible: name => records.get(recordId(name))?.bible !== false
  };
}
export const usedInBible = (name, storage = localStorage) => loadOrganizer(storage).inBible(name);

const needed = item => Boolean(item.folder || item.bible === false || item.notesSort);
/** `patch`: {folder}, {bible} e/ou {notesSort, notesOrder}. Só existe registro para o que foge do padrão. */
export function setNotebook(name, patch, storage = localStorage) {
  const state = read(storage), id = recordId(name), old = state.notebooks.find(item => item.id === id);
  const next = { ...old, ...patch, id, kind: 'notebook', notebook: name, updatedAt: stamp() };
  if (!next.folder) delete next.folder;
  if (next.bible !== false) delete next.bible;
  if (!next.notesSort || next.notesSort === 'recent') delete next.notesSort;
  if (!next.notesSort || !next.notesOrder?.length) delete next.notesOrder;
  const rest = state.notebooks.filter(item => item.id !== id);
  if (!old && !needed(next)) return;
  write({ ...state, notebooks: needed(next) ? [...rest, next] : rest }, storage);
}
export function createFolder(name, parentId = '', storage = localStorage) {
  const state = read(storage), now = stamp(), id = `pasta:${globalThis.crypto?.randomUUID?.() || `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`}`;
  state.folders.push({ id, kind: 'folder', name, ...(parentId ? { parentId } : {}), createdAt: now, updatedAt: now });
  write(state, storage);
  return id;
}
/** `patch`: {name} e/ou {style, color, symbol}. */
export function changeFolder(id, patch, storage = localStorage) {
  const state = read(storage), folder = state.folders.find(item => item.id === id);
  if (!folder) return;
  Object.assign(folder, patch, { updatedAt: stamp() });
  if (!folder.symbol) delete folder.symbol;
  write(state, storage);
}
export function moveFolder(id, parentId, storage = localStorage) {
  const state = read(storage), folder = state.folders.find(item => item.id === id), target = state.folders.find(item => item.id === parentId);
  if (!folder || (parentId && !target) || (target && seriesTree(state.folders, folder).includes(target))) return false;
  if (target) folder.parentId = parentId; else delete folder.parentId;
  folder.updatedAt = stamp();
  write(state, storage);
  return true;
}
/** Excluir uma pasta não exclui cadernos: o que está nela sobe um nível. */
export function deleteFolder(id, storage = localStorage) {
  const state = read(storage), folder = state.folders.find(item => item.id === id), parent = folder?.parentId || '';
  if (!folder) return;
  for (const child of state.folders) if (child.parentId === id) { if (parent) child.parentId = parent; else delete child.parentId; child.updatedAt = stamp(); }
  for (const item of state.notebooks) if (item.folder === id) { if (parent) item.folder = parent; else delete item.folder; item.updatedAt = stamp(); }
  state.folders = state.folders.filter(item => item.id !== id);
  state.notebooks = state.notebooks.filter(needed);
  write(state, storage);
}
/** Acompanha renomear, duplicar e excluir um caderno. `copies`: identificador novo de cada nota copiada. */
export function carryNotebook(action, name, nextName = '', storage = localStorage, copies = new Map()) {
  const state = read(storage), old = state.notebooks.find(item => item.id === recordId(name));
  if (!old || !['rename', 'duplicate', 'delete'].includes(action)) return;
  const rest = action === 'duplicate' ? state.notebooks : state.notebooks.filter(item => item !== old);
  if (action !== 'delete') rest.push({ ...old, ...(old.notesOrder ? { notesOrder: old.notesOrder.map(id => copies.get(id) || id) } : {}), id: recordId(nextName), notebook: nextName, updatedAt: stamp() });
  write({ ...state, notebooks: [...new Map(rest.map(item => [item.id, item])).values()] }, storage);
}
