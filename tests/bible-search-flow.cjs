// Pesquisar na Bíblia: versões numa lista recolhida e letra igual em todos os controles.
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

  const versionsWork = async root => {
    const menu = root.locator('[data-bs-versions-menu]'), summary = menu.locator('summary'), panel = menu.locator('.bible-search-versions-panel'), boxes = menu.locator('input');
    assert.equal(await panel.isVisible(), false);
    assert.equal(await menu.locator('input:checked').count(), 1);
    await summary.click(); await panel.waitFor();
    assert.equal(await boxes.count(), 4);
    assert.match(await menu.locator('label').filter({hasText: 'NTLH'}).locator('small').innerText(), /^Nova Tradução/);
    const inside = await panel.evaluate(el => { const box = el.getBoundingClientRect(); return box.left >= 0 && box.right <= innerWidth && el.contains(document.elementFromPoint(box.left + 20, box.bottom - 12)); });
    assert.ok(inside, 'a lista abre inteira e por cima do resto');
    await menu.locator('[data-bs-toggle-all]').click();
    assert.equal(await summary.innerText(), 'Todas as versões');
    await boxes.nth(0).uncheck(); assert.equal(await summary.innerText(), '3 versões');
    await boxes.nth(3).uncheck(); assert.equal(await summary.innerText(), 'NTLH, NVI');
    await page.keyboard.press('Escape');
    assert.equal(await panel.isVisible(), false); assert.equal(await root.isVisible(), true);
    await summary.click(); await panel.waitFor(); await shot(root === library ? 'versoes' : 'versoes-leitor');
    await root.locator('.bible-search-status, .bible-search-sidebar > header strong').last().click({force: true, position: {x: 2, y: 2}});
    assert.equal(await panel.isVisible(), false, 'tocar fora fecha a lista');
    const sizes = await root.evaluate(el => [...el.querySelectorAll('[data-bs-query], .bible-search-input-row button, .bible-search-form select, .bible-search-options-collapse > summary, .bible-search-filters > summary')].map(item => getComputedStyle(item).fontSize));
    assert.deepEqual([...new Set(sizes)], ['14px'], 'mesma letra em todos os controles');
    await root.locator('[data-bs-query]').fill('amor'); await root.locator('[data-bs-query]').press('Enter');
    await root.locator('.bible-search-card').nth(1).waitFor();
    assert.deepEqual((await root.locator('.bible-search-version-badge').allInnerTexts()).sort(), ['NTLH', 'NVI']);
  };
  const library = page.locator('#bible-search-library-dialog');
  await page.evaluate(() => document.querySelector('[data-nav-target="search"]').click()); await library.waitFor(); await shot('pesquisa');
  await versionsWork(library); await shot('resultado');
  await library.locator('.bible-search-card').first().click(); await library.waitFor({state: 'hidden'});
  await page.locator('#stage-bible-pane').waitFor();
  await page.locator('#passage-text .verse-text[data-verse="1"].is-arrival').waitFor(); assert.equal(await page.locator('#passage-text .is-arrival').count(), 1, 'só o versículo encontrado fica realçado');
  await page.evaluate(() => document.querySelector('#stage-bible-pane [data-reader-bible-search]').click());
  const sidebar = page.locator('.bible-search-sidebar:visible'); await sidebar.waitFor(); await shot('leitor');
  await versionsWork(sidebar);
  assert.deepEqual(errors, []); await context.close();
}
(async () => {
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const base = 'http://127.0.0.1:' + server.address().port;
  const browser = await chromium.launch(process.env.CHROME_PATH ? {executablePath: process.env.CHROME_PATH} : {});
  try {
    await Promise.all([['computador', {width: 1280, height: 800}, 'light'], ['tablet', {width: 820, height: 1180}, 'dark'], ['celular', {width: 390, height: 844}, 'dark']].map(args => check(browser, base, ...args)));
    console.log('Busca na Bíblia: ok');
  } finally { await browser.close(); server.close(); }
})().catch(error => { console.error(error); process.exit(1); });
