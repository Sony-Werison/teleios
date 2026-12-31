// Pastas de cadernos, opção de uso na Bíblia e divisão do caderno em páginas. Nomes fictícios.
const test = require('node:test'), assert = require('node:assert/strict'), path = require('node:path');
const {buildSync} = require('esbuild');
const load = file => { const module = {exports: {}}; new Function('module', 'exports', 'require', buildSync({entryPoints: [path.join(__dirname, '..', file)], bundle: true, write: false, format: 'cjs', platform: 'neutral'}).outputFiles[0].text)(module, module.exports, require); return module.exports; };
const f = load('notebook-folders.js'), {fillPages, layoutPages, openingOf} = load('notebook-pagination.js'), offline = load('offline-store.js'), backup = load('backup.js');
const memory = value => { const map = new Map(value ? [[f.FOLDERS, JSON.stringify(value)]] : []); return {getItem: key => map.get(key) ?? null, setItem: (key, text) => map.set(key, text), key: index => [...map.keys()][index] ?? null, get length() { return map.size; }, json: () => JSON.parse(map.get(f.FOLDERS) || '[]')}; };

test('pastas, subpastas e cadernos: criar, mover, renomear e excluir sem perder nada', () => {
  const store = memory(), a = f.createFolder('Estudos', '', store), b = f.createFolder('Antigo Testamento', a, store), c = f.createFolder('Igreja', '', store);
  f.setNotebook('Salmos', {folder: b}, store); f.setNotebook('Romanos', {folder: a}, store);
  let now = f.loadOrganizer(store);
  assert.deepEqual(now.children('').map(item => item.name), ['Estudos', 'Igreja']); assert.deepEqual(now.path(b).map(item => item.name), ['Estudos', 'Antigo Testamento']); assert.deepEqual(now.tree(a), [a, b]);
  assert.equal(now.folderOf(' SALMOS '), b); assert.equal(now.folderOf('Outro'), '');
  assert.equal(f.moveFolder(a, b, store), false, 'uma pasta não entra na própria subpasta'); assert.equal(f.moveFolder(b, c, store), true); f.moveFolder(b, a, store);
  f.renameFolder(a, 'Bíblia', store); f.deleteFolder(b, store); now = f.loadOrganizer(store);
  assert.equal(now.folder(a).name, 'Bíblia'); assert.equal(now.folderOf('Salmos'), a, 'o caderno sobe um nível');
  f.deleteFolder(a, store); now = f.loadOrganizer(store); assert.equal(now.folderOf('Salmos'), ''); assert.deepEqual(store.json().map(item => item.id), [c], 'não sobra registro vazio');
});
test('uso na Bíblia é ligado por padrão, e a opção acompanha o caderno', () => {
  const store = memory(), folder = f.createFolder('Pasta', '', store);
  assert.equal(f.usedInBible('Ideias', store), true); f.setNotebook('Ideias', {bible: false}, store); f.setNotebook('Ideias', {folder}, store); assert.equal(f.usedInBible('ideias', store), false);
  f.carryNotebook('rename', 'Ideias', 'Rascunhos', store); assert.equal(f.usedInBible('Rascunhos', store), false); assert.equal(f.usedInBible('Ideias', store), true); assert.equal(f.loadOrganizer(store).folderOf('Rascunhos'), folder);
  f.carryNotebook('duplicate', 'Rascunhos', 'Cópia', store); assert.equal(f.loadOrganizer(store).folderOf('Cópia'), folder);
  f.carryNotebook('delete', 'Rascunhos', '', store); assert.equal(f.usedInBible('Rascunhos', store), true);
  f.setNotebook('Cópia', {folder: '', bible: true}, store); assert.deepEqual(store.json().map(item => item.kind), ['folder']);
});
test('dois aparelhos: mudanças se somam, e pastas trocadas uma dentro da outra não somem', () => {
  const base = [{id: 'a', kind: 'folder', name: 'A'}, {id: 'b', kind: 'folder', name: 'B'}];
  const mine = [{...base[0], parentId: 'b'}, base[1], {id: 'caderno:x', kind: 'notebook', notebook: 'X', folder: 'a'}], theirs = [base[0], {...base[1], parentId: 'a'}, {id: 'c', kind: 'folder', name: 'C'}];
  const merged = JSON.parse(offline.mergeCloudValue(f.FOLDERS, ...[base, mine, theirs].map(value => JSON.stringify(value)))), now = f.loadOrganizer(memory(merged));
  const reach = id => now.children(id).flatMap(item => [item.id, ...reach(item.id)]);
  assert.deepEqual(reach('').sort(), ['a', 'b', 'c']); assert.equal(now.folderOf('X'), 'a');
  assert.equal(f.loadOrganizer(memory([{id: 'x', kind: 'folder', name: 'X', parentId: 'sumiu'}])).children('').length, 1);
});
test('o backup leva as pastas', () => {
  const store = memory(); f.createFolder('Estudos', '', store);
  const saved = backup.readBackup(JSON.stringify(backup.createBackup(store))); assert.equal(JSON.parse(backup.planRestore(memory(), saved.entries).get(f.FOLDERS))[0].name, 'Estudos');
});
test('páginas: nenhuma linha se perde nem passa da altura', () => {
  const heights = Array.from({length: 156}, (_, index) => 50 + index % 3 * 15);
  assert.deepEqual(fillPages([60, 60, 60, 60], 130), [[0, 1], [2, 3]]); assert.deepEqual(fillPages([500, 40], 100), [[0], [1]], 'uma linha maior que a página ainda aparece');
  for (const columns of [1, 2]) {
    const pages = layoutPages([{id: 'notes', head: 40, extra: 44, heights: [70, 70, 70]}, {id: 'entries', head: 40, heights}], 500, columns);
    for (const id of ['notes', 'entries']) assert.deepEqual(pages.flat().filter(part => part.id === id).flatMap(part => part.lines), Array.from({length: id === 'notes' ? 3 : 156}, (_, index) => index));
    for (const page of pages) assert.ok(page.reduce((sum, part) => sum + 40 + (part.first && part.id === 'notes' ? 44 : 0) + part.lines.reduce((total, line) => total + (part.id === 'notes' ? 70 : heights[line]), 0), 0) <= 500);
    if (columns === 2) assert.equal(pages.length % 2, 0);
    const opening = openingOf(pages, columns, {id: 'entries', line: 100}); assert.ok(pages.slice(opening * columns, opening * columns + columns).flat().some(part => part.lines.includes(100)));
  }
  assert.deepEqual(layoutPages([{id: 'notes', head: 40, extra: 44, lead: 50, heights: []}, {id: 'entries', head: 40, lead: 50, heights: []}], 500, 1).length, 1);
});
