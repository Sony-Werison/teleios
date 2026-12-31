// Lista de realces: o nome de cada realce aparece com a própria formatação, sem amostra ao lado.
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
const verses = [{number: 1, text: 'O amor e a graça do Senhor.'}, {number: 2, text: 'A paz esteja convosco.'}];
const bibles = [['nbv', 'Nova Bíblia Viva', 'NBV'], ['ntlh', 'Nova Tradução na Linguagem de Hoje', 'NTLH'], ['nvi', 'Nova Versão Internacional', 'NVI']].map(([id, name, abbreviation]) => ({id, name, abbreviation, books: [{id: 'jo', name: 'João', chapters: [{number: 1, verses}]}]}));
async function check(browser, base, device, viewport, theme) {
  const mobile = viewport.width < 900, context = await browser.newContext({serviceWorkers: 'block', locale: 'pt-BR', viewport, deviceScaleFactor: shots ? 2 : 1, hasTouch: mobile, isMobile: mobile});
  await context.route('**/*', route => {
    const request = route.request(), url = request.url();
    if (url.startsWith(base)) return route.continue();
    if (url.includes('/rest/v1/')) return route.fulfill({json: request.method() === 'GET' ? [{storage_key: 'canvas-biblico-theme', value: theme}] : []});
    if (url.includes('/auth/v1/user')) return route.fulfill({json: {id: 'test-user', email: 'test@example.invalid'}});
    return route.abort();
  });
  await context.addInitScript(() => {
    const token = btoa('{"alg":"none"}') + '.' + btoa(JSON.stringify({sub: 'test-user', exp: 4102444800})) + '.test';
    localStorage.setItem('sb-jddepijzyaiufsaaazxn-auth-token', JSON.stringify({access_token: token, refresh_token: 'test', expires_at: 4102444800, expires_in: 3600, token_type: 'bearer', user: {id: 'test-user', email: 'test@example.invalid'}}));
  });
  const page = await context.newPage(), errors = []; page.setDefaultTimeout(8000); page.on('pageerror', error => errors.push(error.message));
  const shot = async name => shots ? (await page.waitForTimeout(250), await page.screenshot({path: path.join(shots, `${device}-${name}.png`)})) : null;
  await page.goto(base + '/'); await page.locator('#home-screen').waitFor({state: 'visible'});
  await page.evaluate(bibles => new Promise((resolve, reject) => { const open = indexedDB.open('teleios-offline-bibles-v1', 1); open.onupgradeneeded = () => open.result.createObjectStore('bibles', {keyPath: 'id'}); open.onerror = () => reject(open.error); open.onsuccess = () => { const tx = open.result.transaction('bibles', 'readwrite'); for (const bible of bibles) tx.objectStore('bibles').put(bible); tx.oncomplete = () => { open.result.close(); resolve(); }; }; }), bibles);
  await page.reload(); await page.locator('#home-screen').waitFor({state: 'visible'}); await page.locator('#app-splash').waitFor({state: 'hidden'});

  await page.evaluate(() => document.querySelector('[data-nav-target="search"]').click());
  const library = page.locator('#bible-search-library-dialog'); await library.waitFor();
  await library.locator('[data-bs-query]').fill('amor'); await library.locator('[data-bs-query]').press('Enter');
  await library.locator('.bible-search-card').first().click(); await page.locator('#stage-bible-pane').waitFor();
  await page.evaluate(() => document.querySelector('#stage-bible-pane [data-open-highlight-presets]').click());
  const list = page.locator('.shared-highlight-preset-list'); await list.waitFor(); await shot('lista');
  const label = name => list.locator('.shared-preset-name > span').getByText(name, {exact: true}), css = (item, property) => item.evaluate((el, key) => getComputedStyle(el)[key], property);
  assert.equal(await list.locator('.shared-preset-swatch').count(), 0, 'sem o Aa ao lado');
  assert.match(await css(label('Doutrina'), 'backgroundImage'), /linear-gradient/);
  assert.equal(await css(label('Aditivo'), 'color'), 'rgb(90, 155, 229)');
  assert.equal(await css(label('Contraste'), 'textDecorationStyle'), 'wavy');
  assert.equal(await css(label('Mandamento'), 'borderLeftWidth'), '3px');
  const cut = await list.locator('.shared-preset-name > span').evaluateAll(spans => spans.filter(el => { const button = el.closest('button').getBoundingClientRect(); return [...el.getClientRects()].some(box => box.left < button.left - 1 || box.right > button.right + 1 || box.top < button.top - 1 || box.bottom > button.bottom + 1); }).map(el => el.textContent));
  assert.deepEqual(cut, [], 'os nomes aparecem inteiros');
  await label('Atributo e ações de Deus').scrollIntoViewIfNeeded(); await shot('lectio');
  assert.deepEqual(errors, []); await context.close();
}
(async () => {
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const base = 'http://127.0.0.1:' + server.address().port;
  const browser = await chromium.launch(process.env.CHROME_PATH ? {executablePath: process.env.CHROME_PATH} : {});
  try {
    await Promise.all([['computador', {width: 1280, height: 800}, 'light'], ['tablet', {width: 820, height: 1180}, 'dark'], ['celular', {width: 390, height: 844}, 'dark']].map(args => check(browser, base, ...args)));
    console.log('Lista de realces: ok');
  } finally { await browser.close(); server.close(); }
})().catch(error => { console.error(error); process.exit(1); });
