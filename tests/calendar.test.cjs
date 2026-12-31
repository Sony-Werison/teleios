// Reunião das datas do app no calendário. Dados fictícios.
const test = require('node:test'), assert = require('node:assert/strict'), path = require('node:path');
const {build} = require('esbuild');
let lib;
test.before(async () => {
  const result = await build({entryPoints: [path.resolve(__dirname, '../calendar-events.js')], bundle: true, write: false, format: 'cjs', platform: 'node'});
  const module = {exports: {}}; new Function('module', 'exports', 'require', result.outputFiles[0].text)(module, module.exports, require); lib = module.exports;
});
const memory = () => { const data = new Map(); return {getItem: key => data.get(key) ?? null, setItem: (key, value) => data.set(key, value)}; };
const today = '2026-03-11';
const brief = list => list.map(event => [event.type, event.date, event.title, event.detail, event.state].join('|'));

test('cada fonte vira eventos com data, estado e o item que abrem', () => {
  const events = lib.collectCalendarEvents({
    today,
    sermons: [
      {id: 's1', title: 'O bom pastor', data: {form_dataPregacao: '2026-03-15', form_locais: 'Igreja Exemplo', preachings: [{id: 'p0', date: '2025-08-03', place: 'Outra'}]}},
      {id: 's2', kind: 'lesson', title: '', data: {form_dataPregacao: '18/03/2026'}},
      {id: 's3', title: 'Sem data', data: {}}],
    plans: [{id: 'a', title: 'Salmos', deadline: '2026-03-01', completed: 3, total: 10}, {id: 'b', title: 'João', deadline: '2026-02-01', completed: 21, total: 21, done: true}, {id: 'c', title: 'Livre', deadline: ''}],
    books: [
      {id: 'l1', title: 'Confissões', status: 'reading', pages: 100, readPages: '1-20', readingGoal: {scope: 'book', unit: 'pages', deadline: '2026-03-31'}},
      {id: 'l2', title: 'O peregrino', status: 'read', finishedAt: '2026-02'},
      {id: 'l3', title: 'Largado', status: 'abandoned', finishedAt: '2026-02-10'}],
    prayerItems: [
      {id: 'g', kind: 'person', title: 'Marina'},
      {id: 'm1', kind: 'reason', title: 'Emprego', personId: 'g', dueDate: '2026-03-02', updates: [{id: 'u', date: '2026-03-01', text: 'Fez\na entrevista'}]},
      {id: 'm2', kind: 'reason', title: 'Viagem', dueDate: '2026-03-20', resolvedAt: '2026-03-05T12:00:00.000Z'}],
    prayerHistory: {'2026-03': [{d: '2026-03-10', a: 'pray', i: 'm1'}, {d: '2026-03-10', a: 'pray', i: 'm1'}, {d: '2026-03-10', a: 'pray', i: 'm2'}, {d: '2026-03-05', a: 'resolve', i: 'm2'}]},
    journal: [{id: 'j', date: '2026-03-09', title: '', text: 'Gratidão pelo dia\nmais'}],
    studyLog: {s1: {sessionLogs: [{date: '2026-03-08', focusSeconds: 1500}, {date: '2026-03-08', focusSeconds: 2400}, {date: '2026-03-07', focusSeconds: 5}]}, excluido: {sessionLogs: [{date: '2026-03-08', focusSeconds: 900}]}},
    notes: [{id: 'n', title: 'Ideias', notebook: 'Romanos', createdAt: '2026-03-04T12:00:00.000Z'}]
  });
  assert.deepEqual(brief(events), [
    'sermon|2025-08-03|O bom pastor|Outra|', 'finished|2026-02|O peregrino||', 'plan|2026-02-01|João|21 de 21 capítulos|done',
    'plan|2026-03-01|Salmos|3 de 10 capítulos|late', 'update|2026-03-01|Emprego|Fez a entrevista|', 'due|2026-03-02|Emprego|Marina|late',
    'note|2026-03-04|Ideias|Romanos|', 'answered|2026-03-05|Viagem||', 'study|2026-03-08|O bom pastor|1 h 5 min|', 'journal|2026-03-09|Gratidão pelo dia||',
    'prayed|2026-03-10|2 motivos orados||', 'sermon|2026-03-15|O bom pastor|Igreja Exemplo|', 'lesson|2026-03-18|Aula sem título||', 'goal|2026-03-31|Confissões|Livro todo · 20 de 100 páginas|']);
  assert.equal(new Set(events.map(event => event.id)).size, events.length);
  assert.deepEqual(events.find(event => event.type === 'update').ref, 'm1');
  assert.deepEqual(brief(lib.collectCalendarEvents({today, plans: [{id: 'a', title: 'Salmos', deadline: today}]}, ['sermon'])), []);
  assert.deepEqual(lib.collectCalendarEvents({}), [], 'sem dados');
});

test('a escolha guarda só o que mudou e respeita o padrão do resto', () => {
  const storage = memory(), on = () => lib.enabledTypes(lib.readCalendarSettings(storage));
  assert.ok(on().includes('sermon') && !on().includes('prayed'));
  lib.saveCalendarSettings({types: {prayed: true}}, storage); lib.saveCalendarSettings({types: {sermon: false}}, storage); lib.saveCalendarSettings({view: 'list'}, storage);
  assert.ok(!on().includes('sermon') && on().includes('prayed'));
  assert.deepEqual(JSON.parse(storage.getItem(lib.CALENDAR_KEY)), {version: 1, view: 'list', types: {prayed: true, sermon: false}});
  storage.setItem(lib.CALENDAR_KEY, 'quebrado'); assert.equal(lib.readCalendarSettings(storage).view, 'month');
});

test('mês em semanas inteiras e troca de mês', () => {
  const days = lib.monthDays('2026-03');
  assert.deepEqual([days.length, days[0], days.at(-1)], [35, '2026-03-01', '2026-04-04']);
  assert.equal(lib.monthDays('2026-02').length, 28); assert.equal(lib.monthDays('2026-08').length, 42);
  assert.equal(lib.shiftMonth('2026-01-31', 1), '2026-02-28'); assert.equal(lib.shiftMonth('2026-01-15', -1), '2025-12-15'); assert.equal(lib.shiftDay('2026-02-28', 1), '2026-03-01');
});
