// Busca de livros: funções da Vercel, falha dos catálogos e capa.
const test = require('node:test'), assert = require('node:assert/strict'), http = require('node:http');

const realFetch = globalThis.fetch;
const json = (body, status = 200) => new Response(JSON.stringify(body), {status, headers: {'content-type': 'application/json'}});
const openLibrary = {docs: [{key: '/works/1', title: 'Introdução ao Novo Testamento', author_name: ['D. A. Carson'], first_publish_year: 1997, cover_i: 7}]};

async function call(route, upstream) {
  const {default: handler} = await import(`../api/${route.split('?')[0]}.mjs`);
  const server = http.createServer(handler);
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  globalThis.fetch = async url => upstream(new URL(url));
  try { return await realFetch(`http://127.0.0.1:${server.address().port}/api/${route}`); }
  finally { globalThis.fetch = realFetch; server.close(); }
}
const q = 'book-search?q=' + encodeURIComponent('introdução ao novo testamento');

test('um catálogo basta quando os outros recusam a consulta', async () => {
  const res = await call(q, url => url.hostname === 'openlibrary.org' ? json(openLibrary) : json({}, 429));
  assert.equal(res.status, 200);
  const {results} = await res.json();
  assert.deepEqual(results.map(item => [item.title, item.author, item.year]), [['Introdução ao Novo Testamento', 'D. A. Carson', 1997]]);
});

test('nenhum catálogo responde: erro, e não "nenhum resultado"', async t => {
  t.mock.method(console, 'error', () => {});
  assert.equal((await call(q, () => json({}, 429))).status, 502);
});

test('catálogos respondem sem achar nada: lista vazia', async () => {
  const res = await call(q, () => json({}));
  assert.equal(res.status, 200); assert.deepEqual((await res.json()).results, []);
});

test('busca curta e capa de site desconhecido são recusadas', async () => {
  const never = () => { throw new Error('não deveria consultar'); };
  assert.equal((await call('book-search?q=a', never)).status, 400);
  assert.equal((await call('book-cover?url=https://example.com/a.jpg', never)).status, 400);
});

test('capa permitida é repassada como imagem', async () => {
  const res = await call('book-cover?url=' + encodeURIComponent('https://covers.openlibrary.org/b/id/7-L.jpg'), () => new Response('img', {headers: {'content-type': 'image/jpeg'}}));
  assert.equal(res.headers.get('content-type'), 'image/jpeg'); assert.equal(await res.text(), 'img');
});
