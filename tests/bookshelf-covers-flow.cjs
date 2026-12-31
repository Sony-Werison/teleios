// Capas da estante: nunca aparece uma capa provisória antes da verdadeira.
const {chromium}=require('./support/browser.cjs');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises'), http = require('node:http'), path = require('node:path');
const root = path.resolve(__dirname, '..'), shots = process.env.SHOTS;
const mime = {'.js': 'text/javascript', '.css': 'text/css', '.html': 'text/html', '.png': 'image/png', '.jpg': 'image/jpeg', '.woff2': 'font/woff2', '.svg': 'image/svg+xml'};
const server = http.createServer(async (req, res) => {
  try {
    const name = decodeURIComponent(new URL(req.url, 'http://local.test').pathname), file = path.resolve(root, '.' + (name === '/' ? '/index.html' : name));
    if (!file.startsWith(root + path.sep)) throw new Error();
    const body = await fs.readFile(file);
    res.writeHead(200, {'content-type': mime[path.extname(file)] || 'application/octet-stream'}); res.end(body);
  } catch { res.writeHead(404); res.end(); }
});
const KEY = 'canvas-biblico-bookshelf-v1', at = '2026-01-02T00:00:00.000Z';
const cover = id => `https://covers.openlibrary.org/b/id/${id}-L.jpg`;
const books = [
  ...[1, 2, 3, 4].map(id => ({id: `b${id}`, title: `Livro ${id}`, author: 'Autor', status: 'read', coverUrl: cover(id), createdAt: at, updatedAt: at})),
  {id: 'quebrada', title: 'Capa quebrada', author: 'Autor', status: 'read', coverUrl: cover(404), createdAt: at, updatedAt: at},
  {id: 'sem', title: 'Sem capa', author: 'Autor', status: 'read', createdAt: at, updatedAt: at}
];
const real = ['b1', 'b2', 'b3', 'b4'];
(async () => {
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const base = 'http://127.0.0.1:' + server.address().port;
  const browser = await chromium.launch(process.env.CHROME_PATH ? {executablePath: process.env.CHROME_PATH} : {});
  const image = await fs.readFile(path.join(root, 'diagram-paper.jpg'));
  try {
    for (const [device, viewport, theme] of [['computador', {width: 1280, height: 800}, 'light'], ['celular', {width: 390, height: 844}, 'dark']]) {
      for (const network of ['baixadas na tela inicial', 'lentas']) {
        const context = await browser.newContext({serviceWorkers: 'block', locale: 'pt-BR', viewport, hasTouch: device === 'celular', isMobile: device === 'celular'});
        const rows = [{storage_key: KEY, value: JSON.stringify(books)}, {storage_key: 'canvas-biblico-theme', value: theme}];
        let release; const held = new Promise(resolve => { release = resolve; });
        await context.route('**/*', async route => {
          const request = route.request(), url = request.url();
          if (url.startsWith(base)) return route.continue();
          if (url.startsWith('https://covers.openlibrary.org/')) {
            if (network === 'lentas') await held;
            return (url === cover(404) ? route.fulfill({status: 404}) : route.fulfill({contentType: 'image/jpeg', headers: {'cache-control': 'no-store'}, body: image})).catch(() => {});
          }
          if (url.includes('/rest/v1/')) return route.fulfill({json: request.method() === 'GET' ? rows : []});
          if (url.includes('/auth/v1/user')) return route.fulfill({json: {id: 'test-user', email: 'test@example.invalid'}});
          return route.abort();
        });
        await context.addInitScript(() => {
          const token = btoa('{"alg":"none"}') + '.' + btoa(JSON.stringify({sub: 'test-user', exp: 4102444800})) + '.test';
          localStorage.setItem('sb-jddepijzyaiufsaaazxn-auth-token', JSON.stringify({access_token: token, refresh_token: 'test', expires_at: 4102444800, expires_in: 3600, token_type: 'bearer', user: {id: 'test-user', email: 'test@example.invalid'}}));
          // O que cada quadro mostra: a capa verdadeira, um lugar vazio ou uma capa genérica.
          window.shelfFrames = [];
          window.shelfState = () => Object.fromEntries([...document.querySelectorAll('.bs-front-cover')].map(box => {
            const img = box.querySelector('img'), generic = getComputedStyle(box).backgroundImage !== 'none' || getComputedStyle(box.querySelector('.bs-cloth-face')).display !== 'none';
            const shown = img && img.complete && img.naturalWidth > 0 && getComputedStyle(img).opacity === '1';
            return [box.closest('[data-bs-open-book]').dataset.bsOpenBook, shown ? 'capa' : generic ? 'genérica' : 'vazio'];
          }));
          const sample = () => { const state = window.shelfState(); if (Object.keys(state).length) window.shelfFrames.push(state); requestAnimationFrame(sample); };
          requestAnimationFrame(sample);
        });
        const page = await context.newPage(), errors = []; page.setDefaultTimeout(8000); page.on('pageerror', error => errors.push(error.message));
        const frames = () => page.evaluate(() => window.shelfFrames.splice(0));
        const settled = () => page.waitForFunction(ids => { const state = window.shelfState(); return ids.every(id => state[id] === 'capa') && state.quebrada === 'genérica' && state.sem === 'genérica'; }, real);
        const label = `${device}, capas ${network}`;
        await page.goto(base + '/'); await page.locator('#home-screen').waitFor({state: 'visible'});
        if (network !== 'lentas') await page.waitForTimeout(1500);
        await page.locator('#home-screen [data-home-card="books"], #home-screen .home-dock-item', {hasText: /Estante|Livros/}).first().click();
        await page.locator('#bookshelf-title').waitFor();
        if (network === 'lentas') {
          await page.waitForTimeout(500);
          if (shots) await page.screenshot({path: path.join(shots, `${device}-esperando.png`)});
          release();
        }
        await settled();
        const opening = await frames();
        assert.ok(opening.length > 0);
        for (const state of opening) for (const id of real) assert.notEqual(state[id], 'genérica', `${label}: capa genérica em ${id}`);
        if (network !== 'lentas') for (const id of real) assert.equal(opening[0][id], 'capa', `${label}: ${id} não estava pronta no primeiro quadro`);
        if (shots) await page.screenshot({path: path.join(shots, `${device}-pronta.png`)});

        // Redesenhar a estante não faz as capas piscarem.
        await page.locator('[data-bs-filter="read"]').click(); await settled(); await page.waitForTimeout(200);
        for (const state of await frames()) for (const id of real) assert.equal(state[id], 'capa', `${label}: ${id} piscou ao filtrar`);

        // No celular, a prateleira acompanha as capas, com ou sem grupos.
        if (device === 'celular') for (const group of ['none', 'tags']) {
          await page.locator('[data-bs-group]').selectOption(group); await settled();
          const gaps = await page.evaluate(() => [...document.querySelectorAll('.bs-shelf-stage')].map(stage => Math.min(...[...stage.querySelectorAll('.bs-front-cover, .bs-add-slot')].map(box => box.getBoundingClientRect().top)) - stage.getBoundingClientRect().top));
          assert.ok(gaps.length && gaps.every(gap => gap >= 8 && gap <= 30), `${label}: espaço vazio acima das capas (${group}): ${gaps}`);
        }

        // Na lista, a capa que falhou mostra as iniciais e as outras aparecem.
        await page.locator('[data-bs-view="cards"]').click();
        await page.waitForFunction(() => document.querySelectorAll('.bs-cover.is-fallback').length === 2 && !document.querySelector('.bs-cover.is-loading'));
        assert.deepEqual(errors, [], label);
        await context.close();
      }
    }
    console.log('Estante: capas sem versão provisória, tudo certo.');
  } finally { await browser.close(); server.close(); }
})().catch(error => { console.error(error); process.exit(1); });
