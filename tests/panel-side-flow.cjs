// Manuscrito da Bíblia: a pergunta do lado do painel, feita uma vez.
const {chromium} = require('./support/browser.cjs');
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
const verses = (count, text) => Array.from({length: count}, (_, index) => ({number: index + 1, text: `${text} ${index + 1}, com palavras suficientes para ocupar a linha do leitor.`}));
const bible = {id: 'nvi', abbreviation: 'NVI', name: 'Teste', format: 'teleios-bible', version: 1, books: [
  {id: 'jo', name: 'João', chapters: [1, 2, 3, 4].map(number => ({number, verses: verses(36, 'Texto de teste')}))},
  {id: 'rm', name: 'Romanos', chapters: [1, 2, 3, 4, 5].map(number => ({number, verses: verses(21, 'Outro texto')}))}
]};
(async () => {
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const base = 'http://127.0.0.1:' + server.address().port;
  const browser = await chromium.launch(process.env.CHROME_PATH ? {executablePath: process.env.CHROME_PATH} : {});
  try {
    for (const [device, viewport, options, theme] of [['tablet', {width: 1280, height: 800}, ['left', 'right'], 'light'], ['tablet-em-pe', {width: 800, height: 1280}, ['top', 'bottom'], 'light'], ['celular', {width: 390, height: 844}, ['top', 'bottom'], 'dark']]) {
      const phone = device === 'celular';
      const context = await browser.newContext({serviceWorkers: 'block', locale: 'pt-BR', viewport, deviceScaleFactor: shots ? 2 : 1, hasTouch: phone, isMobile: phone});
      let rows = [{storage_key: 'canvas-biblico-theme', value: theme}];
      await context.route('**/*', route => {
        const request = route.request(), url = request.url(); if (url.startsWith(base)) return route.continue();
        if (url.includes('/rest/v1/user_app_state')) { if (request.method() === 'GET') return route.fulfill({json: rows}); for (const row of [].concat(request.postDataJSON() || [])) rows = [...rows.filter(item => item.storage_key !== row.storage_key), row]; return route.fulfill({json: []}); }
        if (url.includes('/rest/v1/')) return route.fulfill({json: []});
        if (url.includes('/auth/v1/user')) return route.fulfill({json: {id: 'test-user', email: 'test@example.invalid'}});
        return route.abort();
      });
      await context.addInitScript(entries => {
        if (sessionStorage.seeded) return; sessionStorage.seeded = '1';
        const token = btoa('{"alg":"none"}') + '.' + btoa(JSON.stringify({sub: 'test-user', exp: 4102444800})) + '.test';
        localStorage.setItem('sb-jddepijzyaiufsaaazxn-auth-token', JSON.stringify({access_token: token, refresh_token: 'test', expires_at: 4102444800, expires_in: 3600, token_type: 'bearer', user: {id: 'test-user', email: 'test@example.invalid'}}));
        for (const [key, value] of Object.entries(entries)) localStorage.setItem(key, JSON.stringify(value));
      }, {});
      const page = await context.newPage(), errors = []; page.setDefaultTimeout(8000); page.on('pageerror', error => errors.push(error.message));
      const shot = async name => { if (shots) { await page.waitForTimeout(400); await page.screenshot({path: path.join(shots, `${device}-${name}.png`)}); } };
      const home = page.locator('#home-screen');
      await page.goto(base + '/'); await home.waitFor({state: 'visible'});
      await page.evaluate(bible => new Promise((resolve, reject) => { const open = indexedDB.open('teleios-offline-bibles-v1', 1); open.onupgradeneeded = () => open.result.createObjectStore('bibles', {keyPath: 'id'}); open.onerror = () => reject(open.error); open.onsuccess = () => { const tx = open.result.transaction('bibles', 'readwrite'); tx.objectStore('bibles').put(bible); tx.oncomplete = () => { open.result.close(); resolve(); }; }; }), bible);
      await page.reload(); await home.waitFor({state: 'visible'});
      const goTo = async reference => { await page.keyboard.press('Control+k'); await page.keyboard.type(reference); await page.keyboard.press('Enter'); };
      const pane = page.locator('#stage-bible-pane'), pad = page.locator('.handwriting-sidebar:not(.hw-embedded)').first(), ask = page.locator('.panel-side-dialog'), KEY = 'canvas-biblico-handwriting-prefs-v1';
      const prefs = () => page.evaluate(key => JSON.parse(localStorage.getItem(key)), KEY), side = () => pad.getAttribute('data-dock-side'), toggle = () => pane.locator('[data-reader-handwriting]').evaluate(node => node.click());
      const [other, start] = [options.find(name => !['left', 'bottom'].includes(name)), options.find(name => ['left', 'bottom'].includes(name))];
      await goTo('Jo 3'); await page.waitForFunction(() => document.querySelector('#passage-title')?.textContent === 'João 3');

      // Na primeira vez, o painel abre e pergunta o lado; a escolha o move na hora.
      await toggle(); await ask.waitFor(); assert.deepEqual(await ask.locator('[data-side]').evaluateAll(list => list.map(node => node.dataset.side)), options); assert.equal(await side(), start); await shot('pergunta');
      await ask.locator(`[data-side="${other}"]`).click(); await ask.waitFor({state: 'detached'}); assert.equal(await side(), other); await shot('escolhido');
      const box = await pad.boundingBox(); assert.ok(box.x >= 0 && box.x + box.width <= viewport.width + 1);
      // Outra preferência gravada não desfaz a escolha, e a pergunta não volta.
      await pad.locator('[data-hw-tool="pencil"]').click(); await toggle(); await pad.waitFor({state: 'hidden'}); await toggle(); await pad.waitFor(); await page.waitForTimeout(200); assert.equal(await ask.count(), 0);
      await page.reload(); await home.waitFor({state: 'visible'}); await goTo('Jo 3'); await toggle(); await pad.waitFor(); await page.waitForTimeout(200); assert.equal(await ask.count(), 0); assert.equal(await side(), other); assert.equal((await prefs()).tool, 'pencil');
      await pad.locator('[data-hw-side]').click(); assert.equal(await side(), start);
      // Quem fecha sem escolher fica com o lado padrão. Quem já tinha trocado de lado não é perguntado.
      await toggle(); await page.evaluate(key => localStorage.removeItem(key), KEY); await toggle(); await ask.waitFor(); await page.keyboard.press('Escape'); await ask.waitFor({state: 'detached'}); assert.equal(await side(), start); assert.ok(await pad.isVisible());
      await toggle(); await page.evaluate(([key, value]) => localStorage.setItem(key, JSON.stringify(value)), [KEY, {prefsVersion: 2, side: 'right', portraitSide: 'top'}]); await toggle(); await pad.waitFor(); await page.waitForTimeout(200); assert.equal(await ask.count(), 0); assert.equal(await side(), other);
      assert.deepEqual(errors, []);
      await context.close(); console.log('ok', device);
    }
  } finally { await browser.close(); server.close(); }
})().catch(error => { console.error(error); process.exit(1); });
