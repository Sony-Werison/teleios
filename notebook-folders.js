// Organização pessoal dos cadernos: pastas, subpastas e a opção de usar ou não cada caderno na Bíblia.
// Vale também para cadernos recebidos: cada pessoa arruma os seus sem mudar nada para quem compartilhou.
import { notebookKey } from './share-model.js';
import { seriesChildren, seriesPath, seriesTree } from './sermon-series.js';

export const FOLDERS = 'canvas-biblico-notebook-folders-v1';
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
    inBible: name => records.get(recordId(name))?.bible !== false
  };
}
export const usedInBible = (name, storage = localStorage) => loadOrganizer(storage).inBible(name);

/** `patch`: {folder} e/ou {bible}. Só existe registro para o que foge do padrão. */
export function setNotebook(name, patch, storage = localStorage) {
  const state = read(storage), id = recordId(name), old = state.notebooks.find(item => item.id === id);
  const next = { ...old, ...patch, id, kind: 'notebook', notebook: name, updatedAt: stamp() };
  if (!next.folder) delete next.folder;
  if (next.bible !== false) delete next.bible;
  const rest = state.notebooks.filter(item => item.id !== id), needed = next.folder || next.bible === false;
  if (!old && !needed) return;
  write({ ...state, notebooks: needed ? [...rest, next] : rest }, storage);
}
export function createFolder(name, parentId = '', storage = localStorage) {
  const state = read(storage), now = stamp(), id = `pasta:${globalThis.crypto?.randomUUID?.() || `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`}`;
  state.folders.push({ id, kind: 'folder', name, ...(parentId ? { parentId } : {}), createdAt: now, updatedAt: now });
  write(state, storage);
  return id;
}
export function renameFolder(id, name, storage = localStorage) {
  const state = read(storage), folder = state.folders.find(item => item.id === id);
  if (!folder) return;
  Object.assign(folder, { name, updatedAt: stamp() });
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
  state.notebooks = state.notebooks.filter(item => item.folder || item.bible === false);
  write(state, storage);
}
/** Acompanha renomear, duplicar e excluir um caderno. */
export function carryNotebook(action, name, nextName = '', storage = localStorage) {
  const state = read(storage), old = state.notebooks.find(item => item.id === recordId(name));
  if (!old || !['rename', 'duplicate', 'delete'].includes(action)) return;
  const rest = action === 'duplicate' ? state.notebooks : state.notebooks.filter(item => item !== old);
  if (action !== 'delete') rest.push({ ...old, id: recordId(nextName), notebook: nextName, updatedAt: stamp() });
  write({ ...state, notebooks: [...new Map(rest.map(item => [item.id, item])).values()] }, storage);
}
