// Seleção do texto bíblico com o dedo e com a caneta no tablet: por palavra, sem menu, sem trocar de capítulo.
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
const lines = ['Porque Deus amou o mundo de tal maneira que deu o seu Filho unigênito, para que todo aquele que nele crê não pereça, mas tenha a vida eterna.', 'O vento sopra onde quer, e ouves a sua voz; mas não sabes donde vem, nem para onde vai.', 'Quem crê nele não é condenado; mas quem não crê já está condenado.'];
const verses = Array.from({length: 40}, (_, index) => ({number: index + 1, text: lines[index % 3]}));
const bible = {id: 'nvi', name: 'NVI', abbreviation: 'NVI', books: [{id: 'jo', name: 'João', chapters: Array.from({length: 21}, (_, index) => ({number: index + 1, verses}))}]};
const notes = {'offline:nvi:jo:3': {breaks: [], marks: {}, notes: {}, chapterNote: '', selected: []}};
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
(async () => {
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const base = 'http://127.0.0.1:' + server.address().port;
  const browser = await chromium.launch(process.env.CHROME_PATH ? {executablePath: process.env.CHROME_PATH} : {});
  try {
    for (const [device, viewport, theme] of [['tablet', {width: 1280, height: 800}, 'light'], ['tablet-em-pe', {width: 800, height: 1280}, 'dark'], ['celular', {width: 390, height: 844}, 'light']]) {
      const context = await browser.newContext({serviceWorkers: 'block', locale: 'pt-BR', viewport, deviceScaleFactor: shots ? 2 : 1, hasTouch: true, isMobile: true});
      let rows = [{storage_key: 'canvas-biblico-scripture-notes-v1', value: JSON.stringify(notes)}, {storage_key: 'canvas-biblico-theme', value: theme}];
      await context.route('**/*', route => {
        const request = route.request(), url = request.url();
        if (url.startsWith(base)) return route.continue();
        if (url.includes('/rest/v1/')) { if (request.method() === 'GET') return route.fulfill({json: rows}); for (const row of [].concat(request.postDataJSON() || [])) rows = [...rows.filter(item => item.storage_key !== row.storage_key), row]; return route.fulfill({json: []}); }
        if (url.includes('/auth/v1/user')) return route.fulfill({json: {id: 'test-user', email: 'test@example.invalid'}});
        return route.abort();
      });
      await context.addInitScript(() => {
        const token = btoa('{"alg":"none"}') + '.' + btoa(JSON.stringify({sub: 'test-user', exp: 4102444800})) + '.test';
        localStorage.setItem('sb-jddepijzyaiufsaaazxn-auth-token', JSON.stringify({access_token: token, refresh_token: 'test', expires_at: 4102444800, expires_in: 3600, token_type: 'bearer', user: {id: 'test-user', email: 'test@example.invalid'}}));
      });
      const page = await context.newPage(), errors = []; page.setDefaultTimeout(8000); page.on('pageerror', error => errors.push(error.message));
      const shot = async name => shots ? (await wait(250), await page.screenshot({path: path.join(shots, `${device}-${name}.png`)})) : null;
      await page.goto(base + '/'); await page.locator('#home-screen').waitFor({state: 'visible'});
      await page.evaluate(bible => new Promise((resolve, reject) => { const open = indexedDB.open('teleios-offline-bibles-v1', 1); open.onupgradeneeded = () => open.result.createObjectStore('bibles', {keyPath: 'id'}); open.onerror = () => reject(open.error); open.onsuccess = () => { const tx = open.result.transaction('bibles', 'readwrite'); tx.objectStore('bibles').put(bible); tx.oncomplete = () => { open.result.close(); resolve(); }; }; }), bible);
      await page.reload(); await page.locator('#home-screen').waitFor({state: 'visible'}); await page.locator('#app-splash').waitFor({state: 'hidden'});
      await page.evaluate(() => document.querySelector('[data-quick-search-open]').click());
      await page.locator('#quick-search-dialog input').fill('João 3');
      await page.locator('.quick-search-option').filter({hasText: 'João 3'}).first().click();
      const text = page.locator('.passage-text:visible').first(); await text.locator('.verse-text').nth(5).waitFor(); await wait(400);

      const cdp = await context.newCDPSession(page);
      const at = (verse, word) => text.evaluate((node, [verse, word]) => {
        const span = node.querySelector(`.verse-text[data-verse="${verse}"]`), walker = document.createTreeWalker(span, NodeFilter.SHOW_TEXT, {acceptNode: item => item.parentElement.closest('.verse-number') ? 2 : 1});
        while (walker.nextNode()) { const index = walker.currentNode.nodeValue.indexOf(word); if (index < 0) continue; const range = document.createRange(); range.setStart(walker.currentNode, index); range.setEnd(walker.currentNode, index + word.length); const box = range.getBoundingClientRect(); return {x: box.left + box.width / 2, y: box.top + box.height / 2}; }
      }, [verse, word]);
      const touch = (type, point) => cdp.send('Input.dispatchTouchEvent', {type, touchPoints: point ? [{x: point.x, y: point.y}] : []});
      const glide = async (from, to, steps = 8) => { for (let step = 1; step <= steps; step++) { await touch('touchMove', {x: from.x + (to.x - from.x) * step / steps, y: from.y + (to.y - from.y) * step / steps}); await wait(12); } };
      const picked = () => text.evaluate(node => [...node.querySelectorAll('.verse-multi-selected')].map(item => item.textContent).join(' | '));
      const menu = page.locator('.scripture-context-menu:visible'), more = page.locator('.touch-selection-more:visible'), handles = text.locator('.touch-selection-handle');
      const title = await page.locator('.passage-heading h1:visible').first().innerText();

      // Dedo: segurar e arrastar pega só o trecho, sem menu e sem mudar de capítulo.
      let from = await at(1, 'Deus'), to = await at(1, 'mundo');
      await touch('touchStart', from); await wait(450); await glide(from, to);
      assert.equal(await text.evaluate(node => node.style.transform), ''); assert.ok(await text.locator('.touch-selection-paint i').count());
      await shot('arrastando'); await touch('touchEnd'); await wait(80);
      assert.equal(await picked(), 'Deus amou o mundo'); assert.equal(await menu.count(), 0); assert.equal(await handles.count(), 2); assert.equal(await more.count(), 1);
      assert.equal(await page.evaluate(() => String(document.getSelection())), '');
      await shot('selecionado');

      // A alça ajusta a ponta sem mexer no começo.
      const grip = await handles.nth(1).boundingBox(); from = {x: grip.x + grip.width / 2, y: grip.y + grip.height - 10}; to = await at(1, 'seu');
      const line = await at(1, 'mundo'); to = {x: to.x, y: to.y + from.y - line.y};
      await touch('touchStart', from); await glide(from, to); await touch('touchEnd'); await wait(80);
      assert.match(await picked(), /^Deus amou .* deu o seu$/);

      // Parado entre duas linhas, o trecho não oscila nem cresce sozinho.
      from = await at(2, 'vento'); to = {x: from.x + 60, y: from.y + 14};
      await touch('touchStart', from); await wait(450); await glide(from, to);
      const seen = new Set(); for (let step = 0; step < 10; step++) { await touch('touchMove', {x: to.x, y: to.y + (step % 2)}); await wait(10); seen.add(await text.locator('.touch-selection-paint').innerHTML()); }
      await touch('touchEnd'); await wait(80); assert.equal(seen.size, 1); assert.ok((await picked()).length < 120);

      // As ações abrem só pelo botão; o toque no texto desfaz a seleção e leva junto as alças.
      await more.click(); await menu.waitFor(); await shot('opcoes'); await page.keyboard.press('Escape'); await menu.waitFor({state: 'hidden'}).catch(() => {});
      const clear = await at(3, 'condenado'); await page.touchscreen.tap(clear.x, clear.y); await wait(80);
      assert.equal(await picked(), ''); assert.equal(await handles.count(), 0); assert.equal(await more.count(), 0);

      // Passar o dedo rápido continua rolando na vertical e trocando de capítulo na horizontal.
      from = await at(3, 'nele'); await touch('touchStart', from); await glide(from, {x: from.x, y: from.y - 60}); await touch('touchEnd'); await wait(100);
      assert.equal(await picked(), '');
      await text.evaluate(node => { node.scrollTop = 0; });
      from = {x: viewport.width * .5, y: (await at(2, 'vento')).y};
      await touch('touchStart', from); await glide(from, {x: from.x - 110, y: from.y}, 5); await touch('touchEnd'); await wait(500);
      assert.notEqual(await page.locator('.passage-heading h1:visible').first().innerText(), title);

      // Caneta: arrastar de lado seleciona na hora. O Playwright não toca com caneta, então os eventos são montados aqui.
      await text.locator('.verse-text').nth(5).waitFor(); await wait(300);
      from = await at(1, 'Deus'); to = await at(1, 'mundo');
      const pen = async (from, to) => { await page.evaluate(async ({from, to}) => {
        const target = document.elementFromPoint(from.x, from.y), fire = (type, point) => { const item = new Touch({identifier: 7, target, clientX: point.x, clientY: point.y}); return target.dispatchEvent(new TouchEvent(type, {bubbles: true, cancelable: true, touches: type === 'touchend' ? [] : [item], changedTouches: [item]})); };
        target.dispatchEvent(new PointerEvent('pointerdown', {bubbles: true, pointerType: 'pen', pointerId: 7, clientX: from.x, clientY: from.y}));
        fire('touchstart', from); for (let step = 1; step <= 6; step++) fire('touchmove', {x: from.x + (to.x - from.x) * step / 6, y: from.y + (to.y - from.y) * step / 6}); fire('touchend', to);
        target.dispatchEvent(new PointerEvent('pointerup', {bubbles: true, pointerType: 'pen', pointerId: 7}));
      }, {from, to}); await wait(80); };
      await pen(from, to); assert.equal(await picked(), 'Deus amou o mundo');

      // A formatação da barra vale para o trecho escolhido, também no segundo leitor da tela dividida.
      if (device !== 'celular') {
        const bold = pane => pane.locator('.scripture-quick-tools button[aria-label="Negrito"]:visible').first();
        const main = page.locator('.stage-bible-pane').filter({has: text}).first();
        await bold(main).click(); await wait(150);
        assert.equal(await text.locator('.verse-mark').first().innerText(), 'Deus amou o mundo'); assert.equal(await handles.count(), 0); assert.equal(await more.count(), 0);
        await page.locator('.passage-tab-split:visible').first().click();
        const second = page.locator('.stage-bible-pane[data-independent-reader="true"]:visible').first(), other = second.locator('.passage-text');
        await other.locator('.verse-text').nth(5).waitFor(); await wait(400);
        const spot = word => other.evaluate((node, word) => { const walker = document.createTreeWalker(node.querySelector('.verse-text[data-verse="3"]'), NodeFilter.SHOW_TEXT); while (walker.nextNode()) { const index = walker.currentNode.nodeValue.indexOf(word); if (index < 0) continue; const range = document.createRange(); range.setStart(walker.currentNode, index); range.setEnd(walker.currentNode, index + word.length); const box = range.getBoundingClientRect(); return {x: box.left + box.width / 2, y: box.top + box.height / 2}; } }, word);
        from = await spot('crê'); to = await spot('nele');
        await touch('touchStart', from); await wait(450); await glide(from, to); await touch('touchEnd'); await wait(100);
        assert.equal(await other.locator('.verse-multi-selected').innerText(), 'crê nele'); assert.equal(await menu.count(), 0); await shot('tela-dividida');
        await more.click(); await menu.waitFor();
        await bold(second).click(); await wait(150);
        assert.equal(await other.locator('.verse-mark').last().innerText(), 'crê nele'); assert.equal(await other.locator('.touch-selection-handle').count(), 0);
      }
      assert.deepEqual(errors, []); await context.close(); console.log(`${device}: ok`);
    }

    // Espessura da caneta: quem nunca mexeu recebe a fina; a escolhida à mão continua.
    const page = await browser.newPage(); await page.route('**/vazia', route => route.fulfill({contentType: 'text/html', body: ''})); await page.goto(base + '/vazia');
    const load = saved => page.evaluate(async saved => { saved ? localStorage.setItem(saved.key, JSON.stringify(saved.value)) : localStorage.clear(); const {loadHandwritingPrefs} = await import('/handwriting-notes.js'); const {penWidth, quickPens, penOnly} = loadHandwritingPrefs(); return {penWidth, pens: quickPens.map(pen => pen.width), penOnly}; }, saved);
    const key = (await fs.readFile(path.join(root, 'handwriting-notes.js'), 'utf8')).match(/PREFS_KEY = '([^']+)'/)[1];
    const pens = widths => widths.map(width => ({color: '#1d5ec4', width, nib: 'fountain'}));
    assert.deepEqual(await load(null), {penWidth: 1.6, pens: [1.6, 1.6, 1.6], penOnly: true});
    assert.deepEqual(await load({key, value: {prefsVersion: 2, penOnly: false, penWidth: 2.6, activeQuickPen: 0, quickPens: pens([2.6, 2.4, 5])}}), {penWidth: 1.6, pens: [1.6, 1.6, 5], penOnly: false});
    assert.deepEqual(await load({key, value: {prefsVersion: 3, penOnly: true, penWidth: 2.6, activeQuickPen: 0, quickPens: pens([2.6, 2.4, 5])}}), {penWidth: 2.6, pens: [2.6, 2.4, 5], penOnly: true});
    console.log('caneta: ok');
  } finally { await browser.close(); server.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
