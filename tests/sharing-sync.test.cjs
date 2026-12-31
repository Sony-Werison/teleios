// Compartilhamentos grandes chegam inteiros, mesmo com falhas no caminho. Servidor simulado e nomes fictícios.
const test = require('node:test'), assert = require('node:assert/strict'), path = require('node:path');
const {buildSync} = require('esbuild');
const code = buildSync({stdin: {contents: "export * from './share-sync.js'; export * from './share-model.js'", resolveDir: path.join(__dirname, '..')}, bundle: true, write: false, format: 'cjs', platform: 'neutral'}).outputFiles[0].text;
const tick = ms => new Promise(resolve => setTimeout(resolve, ms));
globalThis.window = {addEventListener() {}, removeEventListener() {}};
globalThis.document = {addEventListener() {}, removeEventListener() {}, visibilityState: 'visible'};
Object.defineProperty(globalThis, 'navigator', {value: {onLine: true}, configurable: true});
const app = (() => { const module = {exports: {}}; new Function('module', 'exports', code)(module, module.exports); return module.exports; })();
const {createSharing, ITEMS, CATEGORIES, LIST_KEYS, localId} = app;
const ANA = 'ana', BETO = 'beto', at = '2026-01-02T00:00:00.000Z';

const memory = (data = {}, limit = Infinity) => {
  const map = new Map(Object.entries(data).map(([key, value]) => [key, JSON.stringify(value)]));
  return {map, getItem: key => map.get(key) ?? null, removeItem: key => map.delete(key), key: index => [...map.keys()][index] ?? null, get length() { return map.size; },
    setItem(key, value) { if (String(value).length > this.limit) throw Object.assign(new Error('quota'), {name: 'QuotaExceededError'}); map.set(key, String(value)); }, limit, json: key => JSON.parse(map.get(key) || '[]')};
};
const covers = (share, kind, record, parents) => share.kind === kind && (!share.item_id || share.item_id === record || parents.includes(share.item_id));
function createServer() {
  const server = {shares: [], rows: new Map(), saves: 0, active: 0, peak: 0, listeners: [], onSave: null, longest: 0};
  const visible = (user, row) => row.owner_id === user || server.shares.some(share => share.owner_id === row.owner_id && share.invitee_id === user && covers(share, row.kind, row.record_id, row.parents));
  server.client = user => ({
    from: table => {
      const filters = []; let range = [0, 999], columns = '';
      const query = {
        select(value) { columns = value; return query; }, order: () => query, limit: () => query, range(a, b) { range = [a, b]; return query; },
        eq(name, value) { filters.push(row => row[name] === value); return query; }, in(name, values) { server.longest = Math.max(server.longest, encodeURIComponent(values.join(',')).length); filters.push(row => values.includes(row[name])); return query; },
        async then(resolve) {
          await tick(1);
          if (table === 'content_shares') return resolve({data: structuredClone(server.shares.filter(share => share.owner_id === user || share.invitee_id === user))});
          const rows = [...server.rows.values()].filter(row => visible(user, row) && filters.every(test => test(row))).sort((a, b) => a.kind.localeCompare(b.kind) || (a.record_id < b.record_id ? -1 : 1)).slice(range[0], range[1] + 1);
          resolve({data: structuredClone(rows)});
        }
      };
      return query;
    },
    async rpc(name, args) {
      server.active++; server.peak = Math.max(server.peak, server.active);
      await tick(2); server.active--;
      const key = `${args.p_owner}|${args.p_kind}|${args.p_record}`, row = server.rows.get(key), failure = server.onSave?.(args);
      if (failure) return {error: failure};
      if (/[\u0000]/.test(JSON.stringify(args.p_value)?.replace(/\\u0000/g, '\u0000') || '')) return {error: {code: '22P05', message: 'unsupported Unicode escape sequence'}};
      if (row && row.rev !== args.p_rev) return {data: {status: 'conflict', ...structuredClone(row)}};
      server.saves++;
      const next = {id: key, owner_id: args.p_owner, kind: args.p_kind, record_id: args.p_record, parents: args.p_parents, value: structuredClone(args.p_value), deleted: args.p_deleted, rev: (row?.rev || 0) + 1, updated_by: user, updated_at: server.now?.() || new Date().toISOString(), client: args.p_client};
      server.rows.set(key, next);
      for (const listen of server.listeners) if (visible(listen.user, next)) listen.run({eventType: 'INSERT', new: structuredClone(next)});
      return {data: {status: 'saved', rev: next.rev}};
    },
    channel: () => { const channel = {on(_, {table}, run) { if (table === 'shared_records') server.listeners.push({user, run}); return channel; }, subscribe: () => channel}; return channel; },
    removeChannel() {}
  });
  return server;
}
const store = () => { const records = new Map(); return {load: async () => [...records.values()], put: async record => records.set(record.key, structuredClone(record)), remove: async key => records.delete(key), clear: async () => records.clear()}; };
const people = [];
function join(server, user, storage, options = {}) { const sharing = createSharing({storage, store: options.store || store(), ...options}); sharing.start(server.client(user), {id: user}); people.push(sharing); return sharing; }
test.afterEach(() => { while (people.length) people.pop().stop(); });
const until = async (check, message, limit = 8000) => { const end = Date.now() + limit; while (!check()) { if (Date.now() > end) assert.fail(message); await tick(10); } };
const give = (item_id = '', kind = 'prayer', role = 'view') => ({id: `${kind}-${item_id}`, owner_id: ANA, owner_name: 'Ana Lima', invitee_id: BETO, invitee_email: 'beto@exemplo.com', kind, item_id, title: '', role, status: 'accepted'});
// Os motivos vêm antes das pessoas na ordem dos identificadores: é o caso que separava uns dos outros.
const prayers = count => ({
  [CATEGORIES]: [{id: 'fam', name: 'Família'}, {id: 'igreja', name: 'Igreja'}],
  [ITEMS]: Array.from({length: count}, (_, index) => index % 4 === 0
    ? {id: `z-pessoa-${index}`, kind: 'person', title: `Pessoa ${index}`, categoryId: index % 8 ? 'fam' : 'igreja', updatedAt: at}
    : {id: `a-motivo-${index}`, kind: 'reason', title: `Motivo ${index}`, categoryId: Math.floor(index / 4) % 2 ? 'fam' : 'igreja', personId: `z-pessoa-${index - index % 4}`, updatedAt: at})
});
const checkWhole = (guest, count) => {
  const items = guest.json(ITEMS), byId = new Map(items.map(item => [item.id, item]));
  assert.equal(items.length, count);
  assert.deepEqual(guest.json(CATEGORIES).map(item => item.name).sort(), ['Família', 'Igreja'], 'sem categoria de sobra');
  for (const item of items.filter(item => item.kind === 'reason')) assert.equal(byId.get(item.personId)?.kind, 'person', `${item.title} ficou sem a pessoa`);
};

test('quem recebe 240 motivos de uma vez vê todos, cada um com a sua pessoa', async () => {
  const server = createServer(), ana = memory(prayers(240)), beto = memory();
  server.shares.push(give());
  join(server, ANA, ana); await until(() => server.rows.size === 242, 'a dona não enviou tudo');
  assert.ok(server.peak > 1, 'envia vários por vez'); assert.ok(server.peak <= 8, 'sem sobrecarregar');
  join(server, BETO, beto); await until(() => beto.json(ITEMS).length === 240, 'não chegou tudo'); await tick(50);
  checkWhole(beto, 240);
});
test('chegando aos poucos, em tempo real, o resultado é o mesmo', async () => {
  const server = createServer(), beto = memory(); server.shares.push(give());
  join(server, BETO, beto); await tick(30);
  join(server, ANA, memory(prayers(120)));
  await until(() => beto.json(ITEMS).length === 120, 'não chegou tudo'); await tick(400);
  checkWhole(beto, 120);
});
test('um motivo recusado pelo servidor não segura os outros, e o app avisa', async () => {
  const server = createServer(), beto = memory(), seen = []; server.shares.push(give());
  server.onSave = args => args.p_record === 'i:a-motivo-1' ? {code: '23514', message: 'recusado'} : null;
  const ana = join(server, ANA, memory(prayers(60)), {onProgress: state => seen.push(state)});
  await until(() => server.rows.size === 61, 'os outros não foram enviados');
  await until(() => ana.progress().failed.length === 1, 'a falha não foi informada');
  assert.equal(ana.progress().failed[0].title, 'Motivo 1');
  assert.ok(seen.some(state => state.total === 62 && state.sent > 0 && state.sent < 62));
  join(server, BETO, beto); await until(() => beto.json(ITEMS).length === 59, 'quem recebe não viu os outros');
});
test('uma queda de conexão no meio é retomada de onde parou', async () => {
  const server = createServer(); server.shares.push(give()); let count = 0;
  server.onSave = () => ++count > 20 && count < 26 ? {message: 'TypeError: Failed to fetch'} : null;
  join(server, ANA, memory(prayers(80)));
  await until(() => server.rows.size === 82, 'não retomou', 12000);
  assert.equal(server.saves, 82, 'o que já tinha ido não vai de novo');
});
test('texto com caracteres que o servidor recusa também é enviado, e uma vez só', async () => {
  const data = prayers(4), server = createServer(); server.shares.push(give());
  data[ITEMS][1].notes = 'antes\u0000depois <script>x</script> fim \ud83d';
  const ana = join(server, ANA, memory(data)); await until(() => server.rows.size === 6, 'faltou o motivo');
  await ana.sync(); await ana.sync(); assert.equal(server.saves, 6);
  assert.match(server.rows.get('ana|prayer|i:a-motivo-1').value.notes, /antesdepois/);
});
test('compartilhar uma categoria leva as pessoas dela com todos os motivos, e só isso', async () => {
  const data = prayers(16), server = createServer(), beto = memory(); server.shares.push(give('c:fam'));
  // Um motivo com a categoria desatualizada aparece na tela sob a pessoa; precisa ir junto.
  data[ITEMS][5].categoryId = 'igreja';
  join(server, ANA, memory(data)); await until(() => server.rows.size === 9, 'faltou conteúdo da categoria');
  join(server, BETO, beto); await until(() => beto.json(ITEMS).length === 8, 'não chegou'); await tick(50);
  assert.deepEqual(beto.json(CATEGORIES).map(item => item.name), ['Família']);
});
test('o que já chegou desligado da pessoa se conserta sozinho', async () => {
  const server = createServer(), beto = memory(), kept = store(); server.shares.push(give());
  join(server, ANA, memory(prayers(8))); await until(() => server.rows.size === 10, 'envio');
  const first = join(server, BETO, beto, {store: kept}); await until(() => beto.json(ITEMS).length === 8, 'recebimento'); await tick(30); first.stop();
  beto.setItem(ITEMS, JSON.stringify(beto.json(ITEMS).map(item => item.kind === 'reason' ? {...item, personId: '', categoryId: localId(ANA, 'c:')} : item)));
  join(server, BETO, beto, {store: kept}); await tick(100); checkWhole(beto, 8);
});
test('sem espaço no aparelho, o app avisa e não devolve a versão antiga ao dono', async () => {
  const server = createServer(), notices = [], beto = memory(), book = {id: 'b', title: 'Curto', updatedAt: at}, ana = memory({[LIST_KEYS.book]: [book]});
  server.shares.push(give('', 'book', 'edit'));
  const owner = join(server, ANA, ana), guest = join(server, BETO, beto, {onBlocked: text => notices.push(text)});
  await guest.sync(); await until(() => beto.json(LIST_KEYS.book).length === 1, 'recebimento');
  beto.limit = 200; ana.setItem(LIST_KEYS.book, JSON.stringify([{...book, title: 'x'.repeat(500)}])); await owner.sync();
  await until(() => notices.length, 'sem aviso'); await guest.sync(); await tick(50);
  assert.match(notices[0], /espaço/); assert.equal(server.rows.get('ana|book|b').value.title.length, 500);
});
test('o segundo aparelho do dono não apaga o que ele ainda não recebeu', async () => {
  const server = createServer(), tablet = memory(prayers(4)), computer = memory(prayers(8)); server.shares.push(give());
  const second = join(server, ANA, tablet); await until(() => server.rows.size === 6, 'envio');
  join(server, ANA, computer); await until(() => server.rows.size === 10, 'envio do segundo'); await tick(500); await second.sync();
  assert.equal([...server.rows.values()].filter(row => row.deleted).length, 0);
  tablet.setItem(ITEMS, computer.getItem(ITEMS)); await second.sync();
  tablet.setItem(ITEMS, JSON.stringify(tablet.json(ITEMS).slice(0, 7))); await second.sync();
  assert.equal([...server.rows.values()].filter(row => row.deleted).length, 1, 'uma exclusão de verdade continua valendo');
});
test('muitos cadernos com nomes longos cabem nos pedidos ao servidor', async () => {
  const server = createServer(), beto = memory(), name = 'Caderno de estudos sobre a história da redenção '.repeat(3);
  server.shares.push(give('', 'notebook'));
  const cache = Object.fromEntries(Array.from({length: 150}, (_, index) => [`offline:acf:sl:${index + 1}`, {studyNotebooks: [{id: `n${index}`, name, content: {breaks: [], marks: {}, notes: {}, chapterNote: `Nota ${index}`}}]}]));
  join(server, ANA, memory({[app.NOTES]: cache})); await until(() => server.rows.size === 150, 'envio');
  join(server, BETO, beto); await until(() => Object.keys(beto.json(app.NOTES)).length === 150, 'não chegou tudo');
  assert.ok(server.longest <= 6500, `pedido com ${server.longest} caracteres`);
});
