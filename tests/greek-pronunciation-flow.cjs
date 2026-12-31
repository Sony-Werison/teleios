// Pronúncia do grego no painel do original, na pesquisa e nas configurações. Conta, nuvem e léxico simulados.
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
const KEY = 'canvas-biblico-greek-pronunciation-v1';
const greek = [['Βίβλος', 'βίβλος'], ['γενέσεως', 'γένεσις'], ['Ἰησοῦ', 'Ἰησοῦς'], ['χριστοῦ', 'Χριστός'], ['υἱοῦ', 'υἱός'], ['Δαυὶδ', 'Δαυίδ'], ['υἱοῦ', 'υἱός'], ['Ἀβραάμ', 'Ἀβραάμ']]
  .map(([word, lemma]) => `010101 N- ----GSM- ${word} ${word} ${word} ${lemma}`).join('\n');
const lexicon = {
  G976: {l: 'βίβλος', x: 'bíblos', d: 'livro'}, G1078: {l: 'γένεσις', x: 'génesis', d: 'origem'}, G2424: {l: 'Ἰησοῦς', x: 'Iēsoûs', d: 'Jesus'}, G5547: {l: 'Χριστός', x: 'Christós', d: 'Cristo'},
  G5207: {l: 'υἱός', x: 'huiós', d: 'filho'}, G1138: {l: 'Δαυίδ', x: 'Dauíd', d: 'Davi'}, G11: {l: 'Ἀβραάμ', x: 'Abraám', d: 'Abraão'}, G26: {l: 'ἀγάπη', x: 'agápē', d: 'amor'}, H7225: {l: 'רֵאשִׁית', x: 'rêʼshîyth', d: 'princípio'}
};
const hebrew = '<osis><verse osisID="Gen.1.1"><w lemma="7225" morph="HNcfsa">רֵאשִׁית</w></verse></osis>';
const text = 'Livro da origem de Jesus Cristo, filho de Davi, filho de Abraão.';
const bible = {id: 'nvi', abbreviation: 'NVI', name: 'Teste', format: 'teleios-bible', version: 1, books: [
  {id: 'gn', name: 'Gênesis', chapters: [{number: 1, verses: [{number: 1, text: 'No princípio.'}]}]}, {id: 'mt', name: 'Mateus', chapters: [{number: 1, verses: [{number: 1, text}]}]}
]};
(async () => {
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const base = 'http://127.0.0.1:' + server.address().port;
  const browser = await chromium.launch(process.env.CHROME_PATH ? {executablePath: process.env.CHROME_PATH} : {});
  try {
    for (const [device, viewport, theme] of [['computador', {width: 1280, height: 800}, 'light'], ['celular', {width: 390, height: 844}, 'dark']]) {
      const context = await browser.newContext({serviceWorkers: 'block', locale: 'pt-BR', viewport, deviceScaleFactor: shots ? 2 : 1, hasTouch: device === 'celular', isMobile: device === 'celular'});
      let rows = [{storage_key: 'canvas-biblico-theme', value: theme}];
      await context.route('**/*', route => {
        const request = route.request(), url = request.url(); if (url.startsWith(base)) return route.continue();
        if (url.includes('/rest/v1/')) { if (request.method() === 'GET') return route.fulfill({json: rows}); for (const row of [].concat(request.postDataJSON() || [])) rows = [...rows.filter(item => item.storage_key !== row.storage_key), row]; return route.fulfill({json: []}); }
        if (url.includes('/auth/v1/user')) return route.fulfill({json: {id: 'test-user', email: 'test@example.invalid'}});
        const headers = {'access-control-allow-origin': '*'};
        if (url.endsWith('/strong.json')) return route.fulfill({headers, json: lexicon});
        if (url.endsWith('/61-Mt-morphgnt.txt')) return route.fulfill({headers, body: greek, contentType: 'text/plain; charset=utf-8'});
        if (url.endsWith('/Gen.xml')) return route.fulfill({headers, body: hebrew, contentType: 'text/plain; charset=utf-8'});
        return route.abort();
      });
      await context.addInitScript(() => {
        const token = btoa('{"alg":"none"}') + '.' + btoa(JSON.stringify({sub: 'test-user', exp: 4102444800})) + '.test';
        localStorage.setItem('sb-jddepijzyaiufsaaazxn-auth-token', JSON.stringify({access_token: token, refresh_token: 'test', expires_at: 4102444800, expires_in: 3600, token_type: 'bearer', user: {id: 'test-user', email: 'test@example.invalid'}}));
      });
      const page = await context.newPage(), errors = []; page.setDefaultTimeout(8000); page.on('pageerror', error => errors.push(error.message));
      const shot = name => shots ? page.screenshot({path: path.join(shots, `${device}-${name}.png`)}) : null;
      const home = page.locator('#home-screen');
      await page.goto(base + '/'); await home.waitFor({state: 'visible'});
      await page.evaluate(bible => new Promise((resolve, reject) => { const open = indexedDB.open('teleios-offline-bibles-v1', 1); open.onupgradeneeded = () => open.result.createObjectStore('bibles', {keyPath: 'id'}); open.onerror = () => reject(open.error); open.onsuccess = () => { const tx = open.result.transaction('bibles', 'readwrite'); tx.objectStore('bibles').put(bible); tx.oncomplete = () => { open.result.close(); resolve(); }; }; }), bible);
      await page.reload(); await home.waitFor({state: 'visible'});
      await page.keyboard.press('Control+k'); await page.keyboard.type('Mateus 1'); await page.keyboard.press('Enter');
      await page.waitForFunction(() => document.body.classList.contains('standalone-bible-mode'));
      await page.waitForTimeout(500);
      const openOriginal = (book, verse) => page.evaluate(([book, text]) => window.openOriginalForSelection({version: 'offline:nvi', book, chapter: 1, verses: [{number: 1, text}], onlyVerseNumbers: [1]}), [book, verse]);
      const panel = page.locator('#original-panel'), cards = panel.locator('.original-word-translit'), cells = panel.locator('button .original-rev-cell.is-tr');
      // A escolha fica só nas configurações; o painel acompanha a mudança mesmo aberto.
      const select = page.locator('#setting-greek-pronunciation'), choose = mode => page.evaluate(mode => { const el = document.querySelector('#setting-greek-pronunciation'); el.value = mode; el.dispatchEvent(new Event('change', {bubbles: true})); }, mode);
      assert.deepEqual(await page.locator('#teleios-favorite-version-settings').evaluate(el => el.nextElementSibling.id), 'teleios-greek-pronunciation-settings');

      // O padrão continua sendo a erasmiana, na forma do léxico.
      await openOriginal('mt', text); await cards.first().waitFor();
      const lexical = ['bíblos', 'génesis', 'Iēsoûs', 'Christós', 'huiós', 'Dauíd', 'huiós', 'Abraám'], spoken = ['Vívlos', 'yenéseos', 'Iisú', 'christú', 'iú', 'Davíd', 'iú', 'Avraám'];
      assert.deepEqual(await cards.allTextContents(), lexical);
      assert.equal(await panel.getByText('Iotacista').count(), 0);
      await panel.locator('.original-word-card').nth(2).click();
      assert.equal(await panel.locator('.original-detail-translit').textContent(), 'Iēsoûs');

      // A troca atualiza os cartões e o verbete já abertos.
      await choose('iotacist');
      assert.deepEqual(await cards.allTextContents(), spoken);
      assert.equal(await panel.locator('.original-detail-translit').textContent(), 'Iisú');
      assert.equal(await page.evaluate(key => localStorage.getItem(key), KEY), 'iotacist');
      await shot('original');

      // No reverso, muda só a leitura: os pares continuam iguais.
      await panel.locator('[data-original-view="reverse"]').click();
      const pairs = () => panel.locator('[data-rev-orig-idx][data-rev-pt-idx]').evaluateAll(items => items.map(item => item.dataset.revPtIdx + '>' + item.dataset.revOrigIdx));
      const before = await pairs();
      assert.ok((await cells.allTextContents()).includes('Iisú')); await shot('reverso');
      await choose('erasmian');
      assert.ok((await cells.allTextContents()).includes('Iēsoûs')); assert.deepEqual(await pairs(), before);
      await choose('iotacist');

      // O hebraico não muda.
      await panel.locator('[data-original-view="interlinear"]').click();
      await openOriginal('gn', 'No princípio.'); await page.waitForFunction(() => document.querySelector('#original-panel .original-word-translit')?.textContent.startsWith('rê'));

      // As configurações mostram a mesma escolha, que continua depois de recarregar.
      await page.waitForTimeout(1500); await page.reload(); await page.waitForTimeout(500);
      assert.equal(await select.inputValue(), 'iotacist');
      await page.evaluate(() => document.querySelector('#setting-greek-pronunciation').closest('dialog').showModal());
      await select.scrollIntoViewIfNeeded(); await shot('configuracoes');
      await select.selectOption('erasmian');
      assert.equal(await page.evaluate(key => localStorage.getItem(key), KEY), 'erasmian');
      assert.deepEqual(errors, []);
      await context.close();
    }
    console.log('PASS: pronúncia do grego no original, no reverso e nas configurações');
  } finally { await browser.close(); server.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; server.close(); });
