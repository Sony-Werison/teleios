// Junção de edições e conversão entre os módulos e os registros compartilhados. Nomes fictícios.
const test = require('node:test'), assert = require('node:assert/strict'), path = require('node:path');
const {buildSync} = require('esbuild');
const load = file => { const module = {exports: {}}; new Function('module', 'exports', 'require', buildSync({entryPoints: [path.join(__dirname, '..', file)], bundle: true, write: false, format: 'cjs', platform: 'neutral'}).outputFiles[0].text)(module, module.exports, require); return module.exports; };
const {mergeText, merge3, cleanRecord, assignDeep, shiftCaret} = load('share-merge.js');
const model = load('share-model.js'), codec = load('cloud-codec.js');
const memory = (data = {}) => { const map = new Map(Object.entries(data).map(([key, value]) => [key, JSON.stringify(value)])); return {getItem: key => map.get(key) ?? null, setItem: (key, value) => map.set(key, String(value)), removeItem: key => map.delete(key), key: index => [...map.keys()][index] ?? null, get length() { return map.size; }, json: key => JSON.parse(map.get(key) || 'null')}; };
const OWNER = '00000000-0000-4000-8000-00000000000a', id = record => model.localId(OWNER, record);

test('textos editados em lugares diferentes ficam com as duas mudanças', () => {
  assert.equal(mergeText('<p>Um</p><p>Dois</p>', '<p>Um A</p><p>Dois</p>', '<p>Um</p><p>Dois B</p>'), '<p>Um A</p><p>Dois B</p>');
  assert.equal(mergeText('Uma viagem', 'Ana: Uma viagem', 'Uma viagem longa'), 'Ana: Uma viagem longa');
  assert.equal(mergeText('fim', 'fim\nNota do Beto', 'fim e mais'), 'fim e mais\nNota do Beto');
  assert.equal(mergeText('esp', 'esp\nNota', 'espirito'), 'espirito\nNota');
  assert.equal(mergeText('', 'Beto', 'Ana'), 'AnaBeto');
  assert.equal(mergeText('um dois três', 'um três', 'um dois três quatro'), 'um três quatro');
});
test('digitação alternada converge sem perder letras', () => {
  let server = 'Linha', a = server, b = server;
  const textA = ' escrita por Ana', textB = '\nOutra escrita por Beto';
  let baseA = server, baseB = server, inA = 0, inB = 0;
  for (let step = 0; step < 60; step++) {
    if (step % 2 && inA < textA.length) { const at = a.indexOf('\n') < 0 ? a.length : a.indexOf('\n'); a = a.slice(0, at) + textA[inA++] + a.slice(at); }
    if (!(step % 2) && inB < textB.length) b += textB[inB++];
    if (step % 5 === 0) { a = mergeText(baseA, a, server); server = baseA = a; }
    if (step % 7 === 0) { b = mergeText(baseB, b, server); server = baseB = b; }
  }
  a = mergeText(baseA, a, server); server = a; b = mergeText(baseB, b, server);
  assert.equal(b, 'Linha escrita por Ana\nOutra escrita por Beto');
});
test('listas e campos: acrescenta dos dois lados, exclusão não apaga edição', () => {
  const base = {title: 'x', tags: ['a'], list: [{id: 1, t: 'um'}, {id: 2, t: 'dois'}, {id: 3, t: 'três'}]};
  const mine = {title: 'x', tags: ['a', 'b'], list: [{id: 2, t: 'dois'}, {id: 3, t: 'três'}, {id: 4, t: 'meu'}]};
  const theirs = {title: 'novo', tags: ['a', 'c'], list: [{id: 1, t: 'um'}, {id: 2, t: 'dois!'}, {id: 5, t: 'dele'}]};
  const out = merge3(base, mine, theirs);
  assert.equal(out.title, 'novo'); assert.deepEqual([...out.tags].sort(), ['a', 'b', 'c']);
  assert.deepEqual(out.list.map(item => item.t).sort(), ['dele', 'dois!', 'meu']);
});
test('conteúdo recebido não traz código nem quebra atributos', () => {
  const clean = cleanRecord({id: 'x"><img>', name: '<img src=x onerror=alert(1)>Oi', ['a"b']: 1});
  assert.ok(!/[<>"]/.test(clean.id)); assert.ok(!clean.name.includes('<')); assert.ok(!('a"b' in clean));
});
test('cópia no lugar mantém os objetos abertos', () => {
  const target = {notes: {1: [{id: 'n', text: 'a'}]}, old: 1}, note = target.notes[1][0];
  assignDeep(target, {notes: {1: [{id: 'm', text: 'b'}, {id: 'n', text: 'c'}]}});
  assert.equal(target.notes[1][1], note); assert.equal(note.text, 'c'); assert.ok(!('old' in target));
  assert.equal(shiftCaret('abc', 'xabc', 2), 3);
});
test('sermão recebido: estado da tela e série são de cada um', () => {
  const owner = memory({[model.LIST_KEYS.sermon]: [{id: 's1', title: 'T', kind: 'lesson', seriesId: 'se', seriesOrder: 2, data: {a: 1, lastWorkspaceTab: 'flow'}}]});
  const [entry] = model.collect(owner, 'sermon', false);
  assert.deepEqual(entry.value, {title: 'T', kind: 'lesson', data: {a: 1}});
  const guest = memory();
  model.apply(guest, 'sermon', [{owner: OWNER, recordId: 's1', value: entry.value}]);
  assert.equal(guest.json(model.LIST_KEYS.sermon)[0].id, id('s1'));
  model.apply(owner, 'sermon', [{owner: '', recordId: 's1', value: {...entry.value, title: 'N'}}]);
  const [back] = owner.json(model.LIST_KEYS.sermon);
  assert.equal(back.title, 'N'); assert.equal(back.seriesId, 'se'); assert.equal(back.data.lastWorkspaceTab, 'flow');
});
test('oração: ida e volta mantém categoria e pessoa, e a marca de orado é pessoal', () => {
  const owner = memory({[model.CATEGORIES]: [{id: 'fam', name: 'Família'}], [model.ITEMS]: [{id: 'mae', kind: 'person', title: 'Mãe', categoryId: 'fam', source: 'elo'}, {id: 'r', kind: 'reason', title: 'Saúde', categoryId: 'fam', personId: 'mae', cycleDone: true}]});
  const entries = model.collect(owner, 'prayer', false), guest = memory();
  model.apply(guest, 'prayer', entries.map(entry => ({owner: OWNER, recordId: entry.recordId, value: entry.value})), () => 'Ana');
  const reason = guest.json(model.ITEMS).find(item => item.title === 'Saúde');
  assert.equal(reason.personId, id('i:mae')); assert.equal(reason.categoryId, id('c:fam')); assert.equal(reason.cycleDone, false);
  assert.deepEqual(model.collect(guest, 'prayer', true).find(entry => entry.recordId === 'i:r').value, entries.find(entry => entry.recordId === 'i:r').value);
  model.apply(owner, 'prayer', [{owner: '', recordId: 'i:mae', value: {...entries.find(entry => entry.recordId === 'i:mae').value, title: 'Mamãe'}}]);
  assert.equal(owner.json(model.ITEMS)[0].source, 'elo');
  // Só o motivo, sem a categoria: aparece sob o nome de quem compartilhou
  const single = memory();
  model.apply(single, 'prayer', [{owner: OWNER, recordId: 'i:r', value: entries.find(entry => entry.recordId === 'i:r').value}], () => 'Ana');
  assert.equal(single.json(model.CATEGORIES)[0].name, 'De Ana'); assert.equal(single.json(model.ITEMS)[0].personId, '');
});
test('motivo criado dentro de uma categoria recebida passa para o dono só com permissão', () => {
  const make = () => memory({[model.CATEGORIES]: [{id: id('c:fam'), name: 'Família'}], [model.ITEMS]: [{id: 'novo', kind: 'reason', title: 'X', categoryId: id('c:fam')}]});
  const editor = make(), viewer = make();
  model.settlePrayer(editor, () => true); model.settlePrayer(viewer, () => false);
  assert.equal(editor.json(model.ITEMS)[0].id, id('i:novo'));
  assert.deepEqual([viewer.json(model.ITEMS)[0].id, viewer.json(model.ITEMS)[0].categoryId], ['novo', '']);
});
test('quem só vê não altera nem apaga; quem edita altera, mas não apaga', () => {
  const before = JSON.stringify([{id: id('b1'), title: 'Dela'}, {id: 'meu', title: 'Meu'}]), key = model.LIST_KEYS.book;
  const edit = JSON.stringify([{id: id('b1'), title: 'Mudado'}, {id: 'meu', title: 'Mudado'}]);
  assert.deepEqual(JSON.parse(model.protect(key, before, edit, () => true).raw).map(item => item.title), ['Dela', 'Mudado']);
  assert.equal(model.protect(key, before, edit, () => false).raw, edit);
  assert.equal(JSON.parse(model.protect(key, before, '[]', () => false).raw).length, 1);
});
test('a conta guarda só o que é da pessoa, e o recebido volta na restauração', () => {
  const key = model.LIST_KEYS.book, mixed = JSON.stringify([{id: 'meu'}, {id: id('b1')}]);
  assert.deepEqual(JSON.parse(codec.stripShared(key, mixed)), [{id: 'meu'}]);
  assert.deepEqual(JSON.parse(codec.graftShared(key, '[{"id":"meu"},{"id":"outro"}]', mixed)).map(item => item.id).sort(), ['meu', 'outro', id('b1')].sort());
  assert.ok(![...codec.encodeCloudValue(key, mixed).values()].join('').includes('s~'));
});

test('aula compartilhada chega como aula, e a série é de cada pessoa', () => {
  const owner = memory({[model.LIST_KEYS.sermon]: [{id: 'a1', title: 'Aula 1', kind: 'lesson', seriesId: 'dono', seriesOrder: 4, data: {form_aula_objetivo: 'Situar'}}]});
  const [entry] = model.collect(owner, 'sermon', false);
  assert.equal(entry.value.kind, 'lesson'); assert.equal('seriesId' in entry.value, false);
  const change = [{owner: OWNER, recordId: 'a1', value: entry.value}], beto = memory();
  model.apply(beto, 'sermon', change);
  const [received] = beto.json(model.LIST_KEYS.sermon);
  assert.equal(received.kind, 'lesson'); assert.equal(received.seriesId, undefined);
  beto.setItem(model.LIST_KEYS.sermon, JSON.stringify([{...received, seriesId: 'beto', seriesOrder: 2}])); model.settleSeries(beto);
  const device = memory({[model.SERIES_STATE]: beto.json(model.SERIES_STATE)});
  model.settleSeries(device); model.apply(device, 'sermon', change);
  assert.equal(device.json(model.LIST_KEYS.sermon)[0].seriesId, 'beto'); assert.equal(device.json(model.LIST_KEYS.sermon)[0].seriesOrder, 2);
  device.setItem(model.SERIES_STATE, '{}'); model.applySeries(device);
  assert.equal(device.json(model.LIST_KEYS.sermon)[0].seriesId, undefined);
});
