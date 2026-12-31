// Histórico de alterações: o que o banco registra, quem pode ler e como vira texto. Nomes fictícios.
const test = require('node:test'), assert = require('node:assert/strict'), path = require('node:path'), fs = require('node:fs');
const {buildSync} = require('esbuild');
const {startDatabase} = require('./support/sharing-db.cjs');
const load = file => { const module = {exports: {}}; new Function('module', 'exports', 'require', buildSync({entryPoints: [path.join(__dirname, '..', file)], bundle: true, write: false, format: 'cjs', platform: 'neutral'}).outputFiles[0].text)(module, module.exports, require); return module.exports; };
const {describeChanges, changedRows} = load('share-history.js');

const ANA = '00000000-0000-4000-8000-00000000000a', BETO = '00000000-0000-4000-8000-00000000000b', CAIO = '00000000-0000-4000-8000-00000000000c';
const db = startDatabase(), skip = db ? false : 'PostgreSQL não está instalado';
if (db) { db.addUser(ANA, 'ana@exemplo.com', 'Ana Lima'); db.addUser(BETO, 'beto@exemplo.com', 'Beto Reis'); db.addUser(CAIO, 'caio@exemplo.com', 'Caio'); test.after(() => db.stop()); }
const revs = new Map();
const save = (user, kind, record, value, parents = [], deleted = false) => {
  const result = db.rpc(user, 'save_shared_record', {p_owner: ANA, p_kind: kind, p_record: record, p_parents: parents, p_value: value, p_rev: revs.get(kind + record) || 0, p_deleted: deleted, p_client: 't'});
  assert.equal(result.status, 'saved'); revs.set(kind + record, result.rev);
};
const share = (user, email, kind, item, role = 'edit') => { const row = db.rpc(ANA, 'share_content', {p_kind: kind, p_item: item, p_title: item, p_email: email, p_role: role}); assert.equal(db.rpc(user, 'accept_share', {p_id: row.id}), true); return row; };
const read = (user, args = {}) => db.rpc(user, 'read_shared_history', {p_owner: null, p_kind: null, p_record: null, p_before: null, p_before_id: null, p_limit: 30, ...args});
const entries = (user, kind, record) => read(user, {p_owner: ANA, p_kind: kind, p_record: record});
const age = minutes => db.psql(`update public.shared_history set updated_at = updated_at - interval '${minutes} minutes', started_at = started_at - interval '${minutes} minutes'; update public.content_shares set created_at = created_at - interval '${minutes} minutes'`);
const brief = list => list.map(entry => `${entry.actor_name}:${entry.action}`);
const now = () => new Date().toISOString();

test('cada mudança fica com o nome da conta que gravou', {skip}, () => {
  share(BETO, 'beto@exemplo.com', 'prayer', 'c:fam');
  save(ANA, 'prayer', 'i:1', {title: 'Saúde', notes: 'Exame', categoryId: 'fam', updatedAt: now()}, ['c:fam']);
  save(BETO, 'prayer', 'i:1', {title: 'Saúde da mãe', notes: 'Exame', categoryId: 'fam', updatedAt: now()}, ['c:fam']);
  save(BETO, 'prayer', 'i:2', {title: 'Viagem', categoryId: 'fam'}, ['c:fam']);
  const list = entries(BETO, 'prayer', 'i:1');
  assert.deepEqual(brief(list), ['Beto Reis:edited', 'Ana Lima:shared']);
  assert.deepEqual(list[0].changes, [{p: ['title'], o: 'Saúde', n: 'Saúde da mãe'}]);
  assert.equal(list[0].made_at, null);
  assert.deepEqual(brief(entries(ANA, 'prayer', 'i:2')), ['Beto Reis:created']);
  assert.equal(entries(ANA, 'prayer', 'c:fam').length, 3, 'a categoria reúne o que há dentro dela');
  assert.deepEqual(read(CAIO), [], 'quem não participa não vê nada');
  assert.throws(() => db.as(BETO, 'select * from public.shared_history'), /permission denied/);
  assert.throws(() => db.rpc('', 'read_shared_history', {p_limit: 5}), /permission denied/);
  assert.throws(() => db.as(BETO, "select public.history_changes('{}', '{}')"), /permission denied/);
});

test('edições seguidas viram uma entrada, e desfazer some com ela', {skip}, () => {
  save(BETO, 'prayer', 'i:1', {title: 'Saúde da mamãe', notes: 'Exame', categoryId: 'fam'}, ['c:fam']);
  let list = entries(ANA, 'prayer', 'i:1');
  assert.equal(list.length, 2);
  assert.deepEqual(list[0].changes, [{p: ['title'], o: 'Saúde', n: 'Saúde da mamãe'}]);
  save(BETO, 'prayer', 'i:1', {title: 'Saúde', notes: 'Exame', categoryId: 'fam'}, ['c:fam']);
  assert.deepEqual(brief(entries(ANA, 'prayer', 'i:1')), ['Ana Lima:shared']);
  age(20);
  save(BETO, 'prayer', 'i:1', {title: 'Saúde', notes: 'Exame dia 3', categoryId: 'fam'}, ['c:fam']); age(20);
  save(BETO, 'prayer', 'i:1', {title: 'Saúde', notes: 'Exame dia 4', categoryId: 'fam'}, ['c:fam']);
  assert.equal(entries(ANA, 'prayer', 'i:1').length, 3, 'depois de um intervalo, outra entrada');
});

test('duas pessoas ao mesmo tempo: uma entrada para cada, e o campo dos dois é avisado', {skip}, () => {
  share(BETO, 'beto@exemplo.com', 'book', '');
  const book = {title: 'O peregrino', summary: {theme: '', thesis: '', chapters: [{id: 'c1', title: 'A cidade', argument: ''}]}};
  save(ANA, 'book', 'b1', book);
  const step = (user, change) => { change(book.summary); save(user, 'book', 'b1', book); };
  for (const word of ['um', 'dois', 'três']) { step(ANA, s => { s.theme += ` ana-${word}`; }); step(BETO, s => { s.chapters[0].argument += ` beto-${word}`; }); }
  let list = entries(ANA, 'book', 'b1');
  assert.deepEqual(brief(list), ['Beto Reis:edited', 'Ana Lima:edited', 'Ana Lima:shared']);
  assert.deepEqual(list[0].changes, [{p: ['summary', 'chapters', '#c1', 'argument'], in: 'A cidade', o: null, n: ' beto-um beto-dois beto-três'}]);
  assert.deepEqual(list[1].changes, [{p: ['summary', 'theme'], o: null, n: ' ana-um ana-dois ana-três'}]);
  step(BETO, s => { s.theme += ' beto'; }); step(ANA, s => { s.theme += ' ana'; });
  list = entries(ANA, 'book', 'b1');
  assert.equal(list.find(entry => entry.actor_id === ANA).changes[0].mixed, true);
  // Um capítulo criado agora e escrito em seguida aparece inteiro, com o texto final.
  step(BETO, s => { s.chapters.push({id: 'c2', title: 'O castelo', argument: ''}); }); step(BETO, s => { s.chapters[1].argument = 'Dúvida'; });
  const added = entries(ANA, 'book', 'b1').find(entry => entry.actor_id === BETO).changes.at(-1);
  assert.deepEqual([added.p, added.o, added.n], [['summary', 'chapters', '#c2'], null, {id: 'c2', title: 'O castelo', argument: 'Dúvida'}]);
  step(BETO, s => { s.chapters.pop(); });
  assert.ok(!JSON.stringify(entries(ANA, 'book', 'b1')).includes('castelo'), 'criado e retirado em seguida não deixa rastro');
});

test('edição feita sem internet guarda também o horário em que foi feita', {skip}, () => {
  share(BETO, 'beto@exemplo.com', 'plan', '');
  save(ANA, 'plan', 'p1', {name: 'Rute', completed: [], updatedAt: '2026-01-01T00:00:00.000Z'});
  save(BETO, 'plan', 'p1', {name: 'Rute', completed: ['rt:1'], updatedAt: '2026-01-02T10:00:00.000Z'});
  assert.equal(new Date(entries(ANA, 'plan', 'p1')[0].made_at).toISOString(), '2026-01-02T10:00:00.000Z');
  save(BETO, 'plan', 'p1', {name: 'Rute', completed: ['rt:1', 'rt:2'], updatedAt: '2026-99-99 não é data'});
  assert.equal(entries(ANA, 'plan', 'p1')[0].made_at, null, 'uma data inválida não impede o registro');
  assert.equal(entries(ANA, 'plan', 'p1')[0].actor_name, 'Beto Reis');
});

test('quem entra depois não vê o que veio antes, nem o que está fora do convite', {skip}, () => {
  save(ANA, 'prayer', 'i:3', {title: 'Assunto reservado', categoryId: 'fam'}, ['c:fam']);
  save(ANA, 'prayer', 'i:3', {title: 'Assunto', categoryId: 'fam'}, ['c:fam']); age(20);
  const row = share(CAIO, 'caio@exemplo.com', 'prayer', 'i:3', 'view');
  assert.deepEqual(entries(CAIO, 'prayer', 'i:3'), []);
  save(ANA, 'prayer', 'i:3', {title: 'Assunto da família', categoryId: 'fam'}, ['c:fam']);
  assert.deepEqual(entries(CAIO, 'prayer', 'i:3').map(entry => entry.changes[0].o), ['Assunto']);
  assert.ok(read(CAIO).every(entry => entry.record_id === 'i:3'));
  // Um motivo que chega de outra categoria não traz o passado dela.
  share(CAIO, 'caio@exemplo.com', 'prayer', 'c:trab', 'view');
  save(ANA, 'prayer', 'i:2', {title: 'Viagem curta', categoryId: 'trab'}, ['c:trab']);
  assert.ok(!entries(CAIO, 'prayer', 'i:2').length, 'a mudança de categoria fica entre os que viam os dois lados');
  assert.equal(entries(ANA, 'prayer', 'i:2')[0].changes.length, 2);
  db.rpc(ANA, 'remove_share', {p_id: row.id});
  assert.deepEqual(entries(CAIO, 'prayer', 'i:3'), [], 'sem acesso, sem histórico');
});

test('a primeira nota de um capítulo diz em que versículo foi feita', {skip}, () => {
  share(BETO, 'beto@exemplo.com', 'notebook', 'joao');
  const note = (notes, marks) => ({name: 'João', content: {notes, marks, chapterNote: ''}});
  save(ANA, 'notebook', 'joao|acf:jo:3', note({}, {}), ['joao']);
  save(BETO, 'notebook', 'joao|acf:jo:3', note({16: [{text: 'O amor de Deus'}]}, {3: [{color: '#ff0'}]}), ['joao']);
  const [entry] = entries(ANA, 'notebook', 'joao');
  assert.deepEqual(entry.changes.map(change => change.p.join('/')).sort(), ['content/marks/3', 'content/notes/16']);
  assert.deepEqual(describeChanges(entry).map(line => line.label || line.note), ['Nota no versículo 16', 'Mudou os realces do versículo 3']);
});

test('o que o app ajusta sozinho ao abrir um sermão não vira alteração', {skip}, () => {
  share(BETO, 'beto@exemplo.com', 'sermon', 's5');
  save(ANA, 'sermon', 's5', {title: 'T', data: {form_tema: 'Graça'}});
  save(BETO, 'sermon', 's5', {title: 'T', data: {form_tema: 'Graça', 'form_tema::jo:3': 'Graça', 'fieldContext_tema': 'jo:3', 'form_genre::jo:3': 'ev', passages: {version: 1, tabs: [], activeId: ''}}});
  assert.equal(entries(ANA, 'sermon', 's5').length, 1);
  save(BETO, 'sermon', 's5', {title: 'T', data: {form_tema: 'Graça', 'form_tema::jo:3': 'Graça e verdade', 'form_genre::jo:3': 'ev', passages: {version: 1, tabs: [{id: 't', book: 'jo', chapter: 3, version: 'offline:acf'}]}}});
  assert.deepEqual(describeChanges(entries(ANA, 'sermon', 's5')[0], {fieldLabel: () => 'Tema', chapterName: (book, chapter) => `João ${chapter}`}).map(line => `${line.label}|${line.after || ''}`).sort(), ['Nova passagem|João 3', 'Tema|Graça e verdade']);
});

test('exclusão, limite de tamanho, paginação e retorno ao dono depois de revogar', {skip}, () => {
  save(ANA, 'plan', 'p1', null, [], true);
  assert.equal(read(ANA)[0].action, 'deleted');
  assert.equal(read(ANA)[0].title, 'Rute');
  share(BETO, 'beto@exemplo.com', 'sermon', 's1');
  save(ANA, 'sermon', 's1', {title: 'Um', data: {sermonTitle: 'Um', diagram: {items: []}}});
  save(BETO, 'sermon', 's1', {title: 'Um', data: {sermonTitle: 'Um', sermonOutlineHtml: 'x'.repeat(50000), sermonOutlineText: 'x', diagram: {items: [1]}, structureSnapshot: {a: 1}}});
  assert.deepEqual(entries(ANA, 'sermon', 's1')[0].changes.map(change => [change.p[1], change.big]).sort(), [['diagram', true], ['sermonOutlineHtml', true]]);
  const [first, ...rest] = read(ANA), page = read(ANA, {p_before: first.updated_at, p_before_id: first.id, p_limit: 2});
  assert.deepEqual(page.map(entry => entry.id), rest.slice(0, 2).map(entry => entry.id));
  for (let index = 0; index < 120; index++) { db.psql(`update public.shared_history set updated_at = updated_at - interval '1 hour' where kind = 'sermon'`); save(BETO, 'sermon', 's1', {title: `Um ${index}`, data: {}}); }
  assert.equal(db.psql("select count(*) from public.shared_history where record_id = 's1'"), '100');
  const [invite] = db.as(ANA, "select id from public.content_shares where kind = 'sermon'");
  db.rpc(ANA, 'remove_share', {p_id: invite.id});
  assert.equal(entries(BETO, 'sermon', 's1').length, 0);
  assert.ok(entries(ANA, 'sermon', 's1').length > 0, 'o dono continua sabendo quem mudou');
  db.psql(fs.readFileSync(path.join(__dirname, '../supabase/migrations/20261231000000_shared_history.sql'), 'utf8'));
});

test('as mudanças viram frases com os nomes das telas', () => {
  const lines = (kind, changes, options) => describeChanges({kind, action: 'edited', changes}, options);
  assert.deepEqual(lines('prayer', [{p: ['resolvedAt'], o: null, n: '2026-01-01T00:00:00Z'}]), [{note: 'Marcou como respondido'}]);
  assert.deepEqual(lines('prayer', [{p: ['categoryId'], o: 'fam', n: 'x'}], {nameOf: (prefix, id) => id === 'fam' ? 'Família' : ''}), [{label: 'Categoria', swap: ['Família', 'outra categoria']}]);
  assert.equal(lines('prayer', [{p: ['updates', '#u1'], o: null, n: {id: 'u1', date: '2026-01-05', text: 'Alta médica'}}])[0].label, 'Nova novidade');
  assert.deepEqual(lines('plan', [{p: ['completed'], o: ['rt:1'], n: ['rt:1', 'rt:2']}], {chapterName: (book, chapter) => `Rute ${chapter}`}), [{label: 'Marcou como lido', text: 'Rute 2', mixed: false}]);
  assert.deepEqual(lines('book', [{p: ['status'], o: 'want', n: 'reading'}]), [{label: 'Status', swap: ['Quero ler', 'Lendo']}]);
  assert.equal(lines('book', [{p: ['summary', 'chapters', '#c1', 'argument'], in: 'A cidade', o: null, n: 'x'}])[0].label, 'Argumento de “A cidade”');
  assert.deepEqual(lines('notebook', [{p: ['content', 'marks', '3'], o: null, n: [1]}, {p: ['content', 'marks', '1'], o: null, n: [1]}]), [{note: 'Mudou os realces dos versículos 1, 3'}]);
  assert.deepEqual(lines('sermon', [{p: ['data', 'algoNovo'], o: 1, n: 2}]), [{note: 'Mudou outros detalhes'}]);
  assert.deepEqual(lines('sermon', [{p: ['title'], o: 'Um', n: 'Dois'}, {p: ['data', 'sermonTitle'], o: 'Um', n: 'Dois'}]).length, 1);
  assert.deepEqual(changedRows('Um\nDois três quatro', 'Um\nDois três cinco').map(parts => parts.map(part => part.type)), [['same', 'old', 'new']]);
  assert.deepEqual(changedRows('Saúde', 'Saúde da mãe'), [[{type: 'same', text: 'Saúde'}, {type: 'new', text: ' da mãe'}]]);
});
