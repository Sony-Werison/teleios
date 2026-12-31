// Página usada pelos testes do app no emulador: o próprio repositório, com uma conta de mentira e sem a nuvem.
const fs = require('node:fs/promises'), http = require('node:http'), path = require('node:path');
const root = path.resolve(__dirname, '..');
const mime = {'.js': 'text/javascript', '.css': 'text/css', '.html': 'text/html', '.png': 'image/png', '.jpg': 'image/jpeg', '.woff2': 'font/woff2', '.svg': 'image/svg+xml', '.mp3': 'audio/mpeg', '.webmanifest': 'application/manifest+json'};

function fake() {
  const at = '2026-01-02T00:00:00.000Z', day = offset => { const d = new Date(Date.now() + offset * 864e5); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
  const person = (id, title) => ({id, kind: 'person', title, categoryId: 'c1', createdAt: at, updatedAt: at});
  const seed = {
    'canvas-biblico-reading-plans-v1': [{id: 'p1', name: 'Evangelhos', range: 'Mt 1-Jo 21', completed: Array.from({length: 12}, (_, i) => `Mt:${i + 1}`), createdAt: at}],
    'canvas-biblico-prayer-categories-v1': [{id: 'c1', name: 'Família'}],
    'canvas-biblico-prayer-items-v1': [person('i1', 'Ana'), person('i2', 'Bruno'), person('i3', 'Clara'), person('i4', 'Davi')],
    'canvas-biblico-bookshelf-v1': [{id: 'b1', title: 'O peregrino', author: 'John Bunyan', status: 'reading', summary: {theme: '', thesis: '', chapters: []}, createdAt: at, updatedAt: at}],
    'canvas-biblico-sermon-library-v1': [{id: 's1', title: 'A graça que ensina', data: {sermonTitle: 'A graça que ensina', form_dataPregacao: day(1), form_locais: 'Igreja Exemplo'}, createdAt: at, updatedAt: at}]
  };
  const part = value => btoa(JSON.stringify(value)).replace(/=/g, '').replace(/\+/g, '-').replace(/\//g, '_');
  const user = {id: 'test-user', email: 'test@example.invalid', user_metadata: {}};
  const session = {access_token: `${part({alg: 'none'})}.${part({sub: 'test-user', exp: 4102444800})}.test`, refresh_token: 'test', expires_at: 4102444800, expires_in: 3600, token_type: 'bearer', user};
  localStorage.setItem('sb-jddepijzyaiufsaaazxn-auth-token', JSON.stringify(session));
  localStorage.setItem('teleios-module-intros', 'off');
  const rows = new Map(Object.entries(JSON.parse(localStorage.getItem('fake-rows') || 'null') || Object.fromEntries(Object.entries(seed).map(([key, value]) => [key, JSON.stringify(value)]))));
  const json = value => new Response(JSON.stringify(value), {headers: {'content-type': 'application/json'}});
  const real = window.fetch;
  window.fetch = async (input, init) => {
    const request = new Request(input, init);
    if (new URL(request.url).origin === location.origin || !/^http/.test(request.url)) return real(input, init);
    if (request.url.includes('/auth/v1/user')) return json(user);
    if (request.url.includes('/auth/v1/')) return json(session);
    if (request.url.includes('/rest/v1/user_app_state')) {
      if (request.method === 'GET') return json([...rows].map(([storage_key, value]) => ({storage_key, value, updated_at: at})));
      for (const row of [].concat(await request.json().catch(() => []))) if (row.storage_key) rows.set(row.storage_key, row.value);
      localStorage.setItem('fake-rows', JSON.stringify(Object.fromEntries(rows)));
      return json([]);
    }
    if (request.url.includes('/rest/v1/')) return json([]);
    throw new TypeError('Failed to fetch');
  };
}

http.createServer(async (req, res) => {
  try {
    const name = decodeURIComponent(new URL(req.url, 'http://local.test').pathname), file = path.resolve(root, '.' + (name === '/' ? '/index.html' : name));
    if (!file.startsWith(root + path.sep) || name === '/sw.js') throw new Error();
    let body = await fs.readFile(file);
    if (file.endsWith('index.html')) body = String(body).replace('<head>', `<head><script>(${fake})()</script>`);
    res.writeHead(200, {'content-type': mime[path.extname(file)] || 'application/octet-stream'}); res.end(body);
  } catch { res.writeHead(404); res.end(); }
}).listen(3000, () => console.log('http://localhost:3000'));
