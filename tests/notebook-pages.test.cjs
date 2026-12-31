// Notas livres e capas dos cadernos: dados, sincronização por item, compartilhamento e backup. Nomes fictícios.
const test = require('node:test'), assert = require('node:assert/strict'), path = require('node:path');
const {buildSync} = require('esbuild');
const load = file => { const module = {exports: {}}; new Function('module', 'exports', 'require', buildSync({entryPoints: [path.join(__dirname, '..', file)], bundle: true, write: false, format: 'cjs', platform: 'neutral'}).outputFiles[0].text)(module, module.exports, require); return module.exports; };
const pages = load('notebook-pages.js'), model = load('share-model.js'), codec = load('cloud-codec.js'), backup = load('backup.js'), offline = load('offline-store.js');
const memory = (data = {}) => { const map = new Map(Object.entries(data).map(([key, value]) => [key, JSON.stringify(value)])); return {getItem: key => map.get(key) ?? null, setItem: (key, value) => map.set(key, String(value)), removeItem: key => map.delete(key), key: index => [...map.keys()][index] ?? null, get length() { return map.size; }, json: key => JSON.parse(map.get(key) || 'null')}; };
const OWNER = '00000000-0000-4000-8000-00000000000a', KEY = pages.PAGES, id = record => model.localId(OWNER, record);
const note = (key, notebook, more) => ({id: key, kind: 'note', notebook, title: '', text: '', createdAt: '2026-01-01', updatedAt: '2026-01-01', ...more});
const cover = (notebook, more) => ({id: `capa:${pages.notebookKey(notebook)}`, kind: 'cover', notebook, style: 'couro', color: 'vinho', symbol: 'cruz', image: '', ...more});

test('capa inicial é estável, e a capa recebida só aceita valores conhecidos', () => {
  assert.deepEqual(pages.defaultCover('Devocional'), pages.defaultCover('  devocional '));
  assert.ok(new Set(['Ana', 'Beto', 'Cadu', 'Dora', 'Eva', 'Fábio'].map(name => JSON.stringify(pages.defaultCover(name)))).size > 3);
  const bad = pages.normalizeCover({style: 'x" onload', color: '#fff', symbol: '<svg>', image: 'https://exemplo.invalid/a.png'}, 'Ana');
  assert.deepEqual(bad, pages.defaultCover('Ana'));
  assert.equal(pages.normalizeCover({image: 'data:image/svg+xml;base64,AAAA'}, 'Ana').image, '');
  assert.equal(pages.normalizeCover({image: 'data:image/jpeg;base64,AAAA'}, 'Ana').image, 'data:image/jpeg;base64,AAAA');
});
test('título da nota vem do texto quando falta', () => {
  assert.equal(pages.noteTitle({title: ' Oração ', text: 'x'}), 'Oração');
  assert.equal(pages.noteTitle({text: '\n  Primeira linha\nSegunda'}), 'Primeira linha');
  assert.equal(pages.noteTitle({}), 'Nota sem título'); assert.equal(pages.hasNoteContent({text: ' \n'}), false);
});
test('renomear, duplicar e excluir levam as notas e a capa', () => {
  const storage = memory({[KEY]: [note('a', 'Ana', {text: 'um'}), note('b', 'Outro', {text: 'dois'}), cover('Ana')]});
  pages.changeNotebook('rename', 'Ana', 'Estudos', storage);
  let all = pages.loadPages(storage);
  assert.deepEqual(pages.notesOf(all, 'Estudos').map(item => item.id), ['a']); assert.equal(pages.coverOf(all, 'Estudos').symbol, 'cruz');
  assert.ok(!all.some(item => item.notebook === 'Ana'));
  pages.changeNotebook('duplicate', 'Estudos', 'Cópia', storage); all = pages.loadPages(storage);
  assert.equal(pages.notesOf(all, 'Cópia')[0].text, 'um'); assert.notEqual(pages.notesOf(all, 'Cópia')[0].id, 'a'); assert.equal(pages.coverOf(all, 'Cópia').color, 'vinho');
  pages.changeNotebook('delete', 'Estudos', '', storage); all = pages.loadPages(storage);
  assert.equal(pages.notesOf(all, 'Estudos').length, 0); assert.equal(pages.notesOf(all, 'Outro').length, 1); assert.equal(pages.notesOf(all, 'Cópia').length, 1);
});
test('renomear um caderno sem capa escolhida mantém a aparência dele', () => {
  const storage = memory({[KEY]: []}), before = pages.defaultCover('Ana');
  pages.changeNotebook('rename', 'Ana', 'Um nome bem diferente', storage);
  assert.deepEqual(pages.coverOf(pages.loadPages(storage), 'Um nome bem diferente'), before);
});
test('excluir o meu caderno não apaga as notas recebidas de outra pessoa', () => {
  const storage = memory({[KEY]: [note('a', 'Ana'), note(id('ana|nota:z'), 'Ana')]});
  pages.changeNotebook('delete', 'Ana', '', storage);
  assert.deepEqual(pages.loadPages(storage).map(item => item.id), [id('ana|nota:z')]);
});
test('cada nota é um registro próprio na conta, e o recebido fica de fora', () => {
  const value = JSON.stringify([note('a', 'Ana', {text: 'um'}), cover('Ana'), note(id('x|nota:z'), 'Dela', {text: 'segredo'})]);
  const wire = codec.encodeCloudValue(KEY, value);
  assert.equal(wire.size, 3, 'a lista e dois registros'); assert.ok(![...wire.values()].join('').includes('segredo'));
  const back = JSON.parse(codec.decodeCloudRows(wire).get(KEY)); assert.deepEqual(back.map(item => item.id), ['a', 'capa:ana']);
});
test('dois aparelhos: notas criadas nos dois ficam, e o mesmo texto é juntado', () => {
  const base = [note('a', 'Ana', {text: 'Primeira linha\nSegunda linha'})];
  const mine = [{...base[0], text: 'Primeira linha do celular\nSegunda linha'}, note('b', 'Ana', {text: 'do celular'})];
  const theirs = [{...base[0], text: 'Primeira linha\nSegunda linha do computador'}, note('c', 'Ana', {text: 'do computador'})];
  const out = JSON.parse(offline.mergeCloudValue(KEY, ...[base, mine, theirs].map(value => JSON.stringify(value))));
  assert.deepEqual(out.map(item => item.id).sort(), ['a', 'b', 'c']);
  assert.equal(out.find(item => item.id === 'a').text, 'Primeira linha do celular\nSegunda linha do computador');
});
test('compartilhar o caderno leva notas e capa; a edição volta para quem é dono', () => {
  const ana = memory({[KEY]: [note('a', 'Estudo de João', {text: 'um'}), cover('Estudo de João'), note('b', 'Reservado', {text: 'não vai'})]}), beto = memory();
  const records = model.collect(ana, 'notebook', false).filter(item => item.parents.includes('estudo de joao'));
  assert.deepEqual(records.map(item => item.recordId).sort(), ['estudo de joao|capa', 'estudo de joao|nota:a']);
  model.apply(beto, 'notebook', records.map(item => ({owner: OWNER, recordId: item.recordId, value: item.value})), (_owner, name) => `${name} (Ana)`);
  const received = pages.loadPages(beto);
  assert.equal(pages.notesOf(received, 'Estudo de João (Ana)')[0].text, 'um'); assert.equal(pages.coverOf(received, 'Estudo de João (Ana)').symbol, 'cruz');
  const born = pages.newNote('Estudo de João (Ana)', {owner: OWNER, parent: 'estudo de joao'}); pages.putNote({...born, text: 'do Beto'}, beto);
  const back = model.collect(beto, 'notebook', true).find(item => item.value.text === 'do Beto');
  assert.equal(back.owner, OWNER); assert.match(back.recordId, /^estudo de joao\|nota:/);
  model.apply(ana, 'notebook', [{owner: '', recordId: back.recordId, value: {...back.value, name: 'Estudo de João'}}]);
  assert.deepEqual(pages.notesOf(pages.loadPages(ana), 'Estudo de João').map(item => item.text).sort(), ['do Beto', 'um']);
});
test('quem só vê não altera a nota nem a capa', () => {
  const before = JSON.stringify([note(id('x|nota:a'), 'Dela', {text: 'um'}), note('meu', 'Meu')]), after = before.replace('"um"', '"mudado"');
  assert.equal(JSON.parse(model.protect(KEY, before, after, () => true).raw)[0].text, 'um');
  assert.equal(JSON.parse(model.protect(KEY, before, after, () => false).raw)[0].text, 'mudado');
  assert.equal(JSON.parse(model.protect(KEY, before, '[]', () => false).raw).length, 1);
});
test('backup inclui as notas livres e restaura sem apagar as novas', () => {
  const saved = backup.readBackup(JSON.stringify(backup.createBackup(memory({[KEY]: [note('a', 'Ana', {text: 'um'})]}))));
  const next = backup.planRestore(memory({[KEY]: [note('b', 'Ana', {text: 'dois'})]}), saved.entries);
  assert.deepEqual(JSON.parse(next.get(KEY)).map(item => item.id).sort(), ['a', 'b']);
});
test('cor da folha: a da nota vale mais que a do caderno, e só entra cor de verdade', () => {
  assert.equal(pages.paperOf({paperColor: '#FFF2B3'}, {paperColor: '#d9e8f7'}), '#fff2b3'); assert.equal(pages.paperOf({}, {paperColor: '#d9e8f7'}), '#d9e8f7');
  assert.equal(pages.paperOf({paperColor: 'red;background:url(x)'}, {}), ''); assert.equal(pages.paperLook(''), null);
  assert.equal(pages.paperLook('#ffffff').tone, 'light'); assert.equal(pages.paperLook('#1b1b1d').tone, 'dark');
  assert.equal(pages.normalizeCover({paperColor: '#d9e8f7'}, 'Ana').paperColor, '#d9e8f7'); assert.equal(pages.normalizeCover({paperColor: 'x'}, 'Ana').paperColor, '');
});
