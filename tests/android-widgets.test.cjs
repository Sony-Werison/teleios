// Resumo dos widgets do Android e o que foi marcado neles com o app fechado.
const test = require('node:test'), assert = require('node:assert/strict'), path = require('node:path');
const { buildSync } = require('esbuild');
const bundle = name => {
  const { outputFiles } = buildSync({ entryPoints: [path.join(__dirname, '..', name)], bundle: true, format: 'cjs', platform: 'node', write: false });
  const module = { exports: {} };
  new Function('module', 'exports', outputFiles[0].text)(module, module.exports);
  return module.exports;
};
const load = () => [bundle('android-widgets.js'), bundle('prayer.js')];
const memory = (seed = {}) => {
  const map = new Map(Object.entries(seed).map(([key, value]) => [key, JSON.stringify(value)]));
  return { getItem: key => map.get(key) ?? null, setItem: (key, value) => map.set(key, String(value)), removeItem: key => map.delete(key) };
};
const at = '2026-01-02T00:00:00.000Z';
const people = ['Ana', 'Bruno', 'Clara', 'Davi', 'Eva', 'Félix', 'Gabi', 'Hugo'].map((title, index) => ({ id: `i${index}`, kind: 'person', title, categoryId: 'c1', createdAt: at, updatedAt: at }));
const seed = () => memory({ 'canvas-biblico-prayer-categories-v1': [{ id: 'c1', name: 'Família' }], 'canvas-biblico-prayer-items-v1': [...people, { id: 'r1', kind: 'reason', title: 'Saúde', personId: 'i0', categoryId: 'c1', createdAt: at, updatedAt: at }] });
const ago = days => { const date = new Date(); date.setDate(date.getDate() - days); return date; };

test('planos e metas de livros entram na mesma lista, na ordem de uso', async () => {
  const [{ widgetReadings }] = await load();
  const chapter = number => ({ key: `Mt:${number}`, bookName: 'Mateus', chapter: number });
  const plan = (id, more = {}) => ({ id, title: id, read: 1, total: 3, pace: '', canEdit: true, done: false, next: [chapter(2), chapter(3)], ...more });
  const goal = (id, more = {}) => ({ id, title: id, canEdit: true, notStarted: false, next: ['Introdução', '1'], goal: { state: 'open', done: 0, total: 9, pace: 'um capítulo por dia', time: '' }, ...more });
  const list = widgetReadings([plan('a'), plan('b'), plan('pronto', { done: true })], [goal('livro'), goal('fechado', { goal: { state: 'done' } }), goal('de-outro', { canEdit: false })], ['b', 'livro']);
  assert.deepEqual(list.map(item => item.id), ['b', 'livro', 'a', 'de-outro']);
  assert.deepEqual(list[0].next[0], { key: 'Mt:2', label: 'Mateus 2' });
  assert.deepEqual(list[1].next.map(item => item.label), ['Introdução', 'Capítulo 1']);
  assert.equal(list[3].canMark, false);
});

test('a lista dos próximos dias é a mesma que o app monta ao abrir', async () => {
  const [{ widgetPrayer, addDays }, { createPrayerStore, dayKey }] = await load();
  const storage = seed(), { days } = widgetPrayer(storage), tomorrow = addDays(new Date(), 1);
  assert.equal(Object.keys(days).length, 7);
  assert.equal(storage.getItem('canvas-biblico-prayer-session-v1'), null, 'consultar não grava');
  assert.deepEqual(days[dayKey(tomorrow)].map(item => item.title), createPrayerStore(storage, () => tomorrow).today().map(group => group.title));
  const ana = Object.values(days).flat().find(item => item.title === 'Ana');
  assert.deepEqual([ana.ids, ana.detail], [['r1'], 'Saúde']);
});

test('as marcas valem no dia em que foram feitas e repetir não muda nada', async () => {
  const [{ applyWidgetMarks, widgetPrayer }, { createPrayerStore, dayKey }] = await load();
  const storage = seed(), read = [], options = { storage, markPlan: (...value) => read.push(value), markBook: (...value) => read.push(value) };
  const marks = [
    { uid: 'b', type: 'pray', ids: ['i2'], on: true, at: +ago(0) - 1000 },
    { uid: 'a', type: 'pray', ids: ['i1'], on: true, at: +ago(1) },
    { uid: 'c', type: 'read', kind: 'plan', id: 'p1', key: 'Mt:2', at: +ago(0) },
    { uid: 'd', type: 'read', kind: 'book', id: 'b1', key: '3', at: +ago(0) }, { lixo: true }
  ];
  assert.deepEqual(applyWidgetMarks(marks, options).sort(), ['a', 'b', 'c', 'd']);
  assert.deepEqual(read, [['p1', 'Mt:2'], ['b1', '3']]);
  const items = () => new Map(createPrayerStore(storage).items().map(item => [item.id, item]));
  assert.equal(dayKey(items().get('i1').prayedAt), dayKey(ago(1)));
  assert.deepEqual([widgetPrayer(storage).streak, widgetPrayer(storage).last], [2, dayKey()]);
  const before = storage.getItem('canvas-biblico-prayer-items-v1');
  applyWidgetMarks(marks, options);
  assert.equal(storage.getItem('canvas-biblico-prayer-items-v1'), before);
  applyWidgetMarks([{ uid: 'e', type: 'pray', ids: ['i2'], on: false, at: Date.now() }], options);
  assert.equal(items().get('i2').cycleDone, false);
  assert.equal(applyWidgetMarks(null, options).length, 0);
});

test('o calendário leva os pontos do mês, as próximas datas e os prazos vencidos', () => {
  const [{ widgetCalendar }] = load(), event = (id, type, date, state = '') => ({ id, type, date, title: id, detail: '', state, ref: id });
  const { on, events } = widgetCalendar([
    event('antigo', 'sermon', '2026-01-10'), event('vencido', 'due', '2026-01-20', 'late'), event('diario-1', 'journal', '2026-03-02'), event('diario-2', 'journal', '2026-03-02'),
    event('mes-incerto', 'finished', '2026-03'), event('hoje', 'plan', '2026-03-11', 'done'), event('culto', 'sermon', '2026-03-15')
  ], ['sermon'], new Date(2026, 2, 11, 9));
  assert.equal(on, true);
  assert.deepEqual(events.map(item => item.id), ['vencido', 'diario-1', 'hoje', 'culto'], 'do que passou, um ponto por cor em cada dia');
  assert.deepEqual(events.map(item => [item.group, item.planned, item.deadline, item.done]), [['prayer', true, true, false], ['prayer', false, false, false], ['plans', true, true, true], ['sermons', true, false, false]]);
  assert.equal(widgetCalendar([], []).on, false);
});
