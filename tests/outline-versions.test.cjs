// Quando guardar uma versão do esboço, quais ficam e como a comparação é montada. Textos fictícios.
const test = require('node:test'), assert = require('node:assert/strict'), path = require('node:path');
const {buildSync} = require('esbuild');
// O envio automático fica desligado: cada teste chama flush.
const load = file => { const module = {exports: {}}; new Function('module', 'exports', 'require', 'setTimeout', buildSync({entryPoints: [path.join(__dirname, '..', file)], bundle: true, write: false, format: 'cjs', platform: 'neutral'}).outputFiles[0].text)(module, module.exports, require, () => 0); return module.exports; };
const {createOutlineVersions, expiredVersions, compareOutlines} = load('outline-versions.js'), codec = load('cloud-codec.js');

const MINUTE = 60000, at = time => new Date(time).toISOString(), start = Date.parse('2026-12-10T12:00:00Z');
function setup() {
  const rows = new Map(), saved = new Map();
  let owner, online = true, time = start;
  const guard = action => async (...args) => { if (!online) throw new Error('sem conexão'); return action(...args); };
  const starting = prefix => [...rows.keys()].filter(key => key.startsWith(prefix));
  const cloud = {list: guard(starting), read: guard(keys => keys.map(key => [key, rows.get(key)])), write: guard(entries => { for (const [key, value] of entries) rows.set(key, value); }), remove: guard(keys => keys.forEach(key => rows.delete(key))), removePrefix: guard(prefix => starting(prefix).forEach(key => rows.delete(key)))};
  const store = {
    owner: async () => owner, setOwner: async value => { owner = value; }, pending: async () => [...saved.values()].filter(item => item.pending),
    list: async prefix => [...saved.values()].filter(item => item.key.startsWith(prefix)), put: async items => { for (const item of items) saved.set(item.key, item); },
    remove: async keys => keys.forEach(key => saved.delete(key)), removeAll: async prefix => { for (const key of [...saved.keys()]) if (key.startsWith(prefix)) saved.delete(key); }, clear: async () => { saved.clear(); owner = undefined; }
  };
  return {rows, saved, versions: createOutlineVersions({cloud: () => cloud, store, now: () => time}), set: value => { time = value; }, online: value => { online = value; }};
}
const text = async (versions, id = 's1') => (await versions.list(id)).versions.map(item => item.html);

test('guarda o texto de antes: ao voltar depois de uma pausa, a cada dez minutos e antes de um corte grande', async () => {
  const {versions, set} = setup(), long = `<p>${'palavra '.repeat(40)}</p>`;
  assert.equal(versions.capture('s1', {html: '', at: at(start)}, '<p>a</p>'), false, 'esboço vazio não vira versão');
  set(start + MINUTE);
  assert.equal(versions.capture('s1', {html: '<p>ontem</p>', at: at(start - 864e5)}, '<p>hoje</p>'), true);
  assert.equal(versions.capture('s1', {html: '<p>hoje</p>', at: at(start + MINUTE)}, '<p>hoje 1</p>'), true);
  assert.equal(versions.capture('s1', {html: '<p>hoje 1</p>', at: at(start + MINUTE + 300)}, '<p>hoje 2</p>'), false, 'digitação seguida não gera uma versão por letra');
  assert.equal(versions.capture('s1', {html: long, at: at(start + MINUTE + 600)}, '<p>x</p>'), true, 'apagar muito de uma vez guarda antes');
  set(start + 13 * MINUTE);
  assert.equal(versions.capture('s1', {html: '<p>doze</p>', at: at(start + 12 * MINUTE)}, '<p>treze</p>'), true);
  set(start + 30 * MINUTE);
  assert.equal(versions.capture('s1', {html: '<p>fim</p>', at: at(start + 14 * MINUTE)}, '<p>volta</p>'), true, 'o fim da rodada anterior fica guardado');
  assert.deepEqual(await text(versions), ['<p>fim</p>', '<p>doze</p>', long, '<p>hoje</p>', '<p>ontem</p>']);
});

test('sem conexão a versão espera no aparelho e sobe depois', async () => {
  const {versions, rows, online} = setup();
  online(false);
  versions.capture('s1', {html: '<p>um</p>', at: at(start)}, '<p>dois</p>');
  assert.equal(await versions.flush(), false);
  assert.equal((await versions.list('s1')).complete, false);
  assert.deepEqual(await text(versions), ['<p>um</p>']);
  online(true);
  assert.equal(await versions.flush(), true);
  assert.equal(rows.size, 1);
  assert.ok([...rows.keys()].every(key => key.startsWith('canvas-biblico-') && !codec.isCloudKey(key)), 'fica fora da sincronização geral');
  assert.equal((await versions.list('s1')).complete, true);
});

test('exclusão definitiva apaga as versões só daquele sermão, e outra conta não herda nada', async () => {
  const {versions, rows, saved, online} = setup();
  await versions.start('ana');
  for (const id of ['s1', 's10']) versions.capture(id, {html: `<p>${id}</p>`, at: at(start)}, '<p>x</p>');
  await versions.flush();
  online(false); versions.forget(['s1']); await versions.flush(); online(true); await versions.flush();
  assert.deepEqual([...rows.keys()].map(key => key.includes('s10')), [true]);
  versions.capture('s10', {html: '<p>pendente</p>', at: at(start + 5)}, '<p>y</p>', {force: true});
  await versions.start('beto');
  assert.equal(saved.size, 0); assert.equal(rows.size, 1);
});

test('versões antigas ficam em uma por dia, com limite', () => {
  const now = new Date(2026, 11, 30, 12).getTime(), local = (day, hour) => new Date(2026, 11, day, hour).toISOString();
  const times = [local(30, 9), local(30, 10), local(29, 8), local(20, 8), local(20, 18), local(19, 7)];
  assert.deepEqual(expiredVersions(times, now), [local(20, 8)]);
  const many = Array.from({length: 90}, (_, index) => new Date(now - (index + 3) * 864e5).toISOString());
  assert.deepEqual(expiredVersions(many, now), many.slice(60));
});

test('a comparação marca só o que mudou', () => {
  const p = text => ({tag: 'p', depth: 0, text});
  const rows = compareOutlines([{tag: 'h1', depth: 0, text: 'Título'}, p('Deus é fiel em todo tempo'), p('Parágrafo perdido')], [{tag: 'h1', depth: 0, text: 'Título'}, p('Deus é bom em todo tempo'), p('Coisa inteiramente nova')]);
  assert.deepEqual(rows.map(row => row.parts.map(part => `${part.type}:${part.text}`)), [
    ['same:Título'], ['same:Deus é ', 'old:fiel', 'new:bom', 'same: em todo tempo'], ['old:Parágrafo perdido'], ['new:Coisa inteiramente nova']]);
});
