// Letra do app e tamanho do texto de apoio: painéis laterais, perguntas do sermão e campos de anotação. Dados fictícios.
const {chromium}=require('./support/browser.cjs');
const {installBible}=require('./support/install-bible.cjs');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises'), http = require('node:http'), path = require('node:path');
const root = path.resolve(__dirname, '..');
const mime = {'.js': 'text/javascript', '.css': 'text/css', '.html': 'text/html', '.png': 'image/png', '.jpg': 'image/jpeg', '.woff2': 'font/woff2', '.svg': 'image/svg+xml'};
const server = http.createServer(async (req, res) => {
  try {
    const name = decodeURIComponent(new URL(req.url, 'http://local.test').pathname), file = path.resolve(root, '.' + (name === '/' ? '/index.html' : name));
    if (!file.startsWith(root + path.sep)) throw new Error();
    const body = await fs.readFile(file);
    res.writeHead(200, {'content-type': mime[path.extname(file)] || 'application/octet-stream'}); res.end(body);
  } catch { res.writeHead(404); res.end(); }
});
const outline = require('../sermon-outline-profiles.json').profiles.find(item => item.name.startsWith('Básico'));
const content = {breaks: [], marks: {}, chapterNote: 'O termo ἄνωθεν (ánōthen) e a רוּחַ (rûaḥ).', notes: {}};
const data = {
  'canvas-biblico-sermon-library-v1': [{id: 's1', title: 'Nascer de novo', updatedAt: '2026-01-02T00:00:00Z', data: {sermonTitle: 'Nascer de novo', structureProfileId: outline.id}}],
  'canvas-biblico-sermon-structure-profiles-v1': {activeId: outline.id, profiles: [outline]},
  'canvas-biblico-scripture-notes-v1': {'offline:acf:jo:3': {...content, studyNotebooks: [{id: 'n1', name: 'Caderno principal', content}], activeStudyNotebookId: 'n1'}}
};
(async () => {
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const base = 'http://127.0.0.1:' + server.address().port;
  const browser = await chromium.launch(process.env.CHROME_PATH ? {executablePath: process.env.CHROME_PATH} : {});
  try {
    for (const [device, viewport] of [['computador', {width: 1280, height: 800}], ['celular', {width: 390, height: 844}]]) {
      const phone = device === 'celular', context = await browser.newContext({serviceWorkers: 'block', locale: 'pt-BR', viewport, hasTouch: phone, isMobile: phone});
      let rows = Object.entries(data).map(([storage_key, value]) => ({storage_key, value: JSON.stringify(value)}));
      await context.route('**/*', route => {
        const request = route.request(), url = request.url(); if (url.startsWith(base)) return route.continue();
        if (url.includes('/rest/v1/user_app_state')) { if (request.method() === 'GET') return route.fulfill({json: rows}); for (const row of [].concat(request.postDataJSON() || [])) rows = [...rows.filter(item => item.storage_key !== row.storage_key), row]; return route.fulfill({json: []}); }
        if (url.includes('/rest/v1/')) return route.fulfill({json: []});
        if (url.includes('/auth/v1/user')) return route.fulfill({json: {id: 'test-user', email: 'test@example.invalid'}});
        return route.abort();
      });
      await context.addInitScript(() => {
        const token = btoa('{"alg":"none"}') + '.' + btoa(JSON.stringify({sub: 'test-user', exp: 4102444800})) + '.test';
        localStorage.setItem('sb-jddepijzyaiufsaaazxn-auth-token', JSON.stringify({access_token: token, refresh_token: 'test', expires_at: 4102444800, expires_in: 3600, token_type: 'bearer', user: {id: 'test-user', email: 'test@example.invalid'}}));
      });
      const page = await context.newPage(), errors = []; page.setDefaultTimeout(8000); page.on('pageerror', error => errors.push(error.message));
      const start = async () => { await page.reload(); await page.locator('#home-screen').waitFor({state: 'visible'}); await page.locator('#app-splash').waitFor({state: 'hidden'}); };
      const goTo = async text => { await page.keyboard.press('Control+k'); await page.keyboard.type(text); await page.keyboard.press('Enter'); };
      const scale = selector => page.locator(selector).first().evaluate(node => Math.round(node.currentCSSZoom * 100) / 100);
      const fits = () => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth);
      await page.goto(base + '/'); await page.locator('#home-screen').waitFor({state: 'visible'}); await installBible(page); await start();

      // Cada escrita com a sua letra, sempre da pasta do app.
      const loaded = await page.evaluate(async () => {
        const load = async (font, text) => (await document.fonts.load(`${font}`, text)).length;
        return [await load('16px "Atkinson Hyperlegible Next"', 'ação'), await load('16px "Atkinson Hyperlegible Next"', 'ō'), await load('16px "Noto Sans Complemento"', 'ḥ'), await load('16px "Gentium Plus"', 'ἄλογος'), await load('16px "Noto Serif Hebrew"', 'רוּחַ')];
      });
      assert.ok(loaded.every(Boolean), `fontes que não carregaram: ${loaded}`);
      assert.match(await page.evaluate(() => getComputedStyle(document.body).fontFamily), /^"Atkinson Hyperlegible Next"/);

      await goTo('Jo 3'); await page.waitForFunction(() => document.querySelector('#passage-title')?.textContent === 'João 3');
      assert.match(await page.locator('#passage-text .bible-paragraph').first().evaluate(node => getComputedStyle(node).fontFamily), /^"Atkinson Hyperlegible Next"/);
      const bibleSize = () => page.locator('#passage-text .bible-paragraph').first().evaluate(node => node.getBoundingClientRect().height);
      await page.evaluate(() => document.querySelector('#chapter-annotation-button').click());
      const panel = page.locator('.chapter-annotation-sidebar'); await panel.waitFor({state: 'visible'}); await panel.locator('[data-tab="chapter"]').click();
      const bible = await bibleSize(), bar = await panel.locator('.text-size-bar').boundingBox();
      const bigger = panel.locator('[data-text-size-step="10"]'), smaller = panel.locator('[data-text-size-step="-10"]');
      for (let step = 0; step < 4; step++) await bigger.click();
      assert.equal(await scale('.chapter-note-editor'), 1.4);
      assert.equal(await bibleSize(), bible, 'o texto da Bíblia não muda');
      assert.deepEqual(await panel.locator('.text-size-bar').boundingBox(), bar, 'a barra não sai do lugar');
      assert.equal(await panel.locator('[data-text-size-value]').textContent(), '140%'); assert.ok(await fits());
      // Os limites desligam o botão, e o texto continua dentro da tela.
      for (let step = 0; step < 6; step++) await bigger.click();
      assert.equal(await bigger.isDisabled(), true); assert.equal(await scale('.chapter-note-editor'), 2); assert.ok(await fits());
      const editor = await panel.locator('.chapter-note-editor').boundingBox(); assert.ok(editor.x >= 0 && editor.x + editor.width <= viewport.width);
      // O valor volta a 100% com um toque; o controle deslizante só aparece no computador, como na Bíblia.
      await panel.locator('[data-text-size-value]').click(); assert.equal(await scale('.chapter-note-editor'), 1);
      await smaller.click(); assert.equal(await scale('.chapter-note-editor'), .9);
      const slider = panel.locator('[data-text-size-range]'); assert.equal(await slider.isVisible(), !phone);
      if (!phone) { await slider.fill('150'); await slider.press('ArrowRight'); assert.equal(await scale('.chapter-note-editor'), 1.55); await slider.press('ArrowLeft'); }
      else for (let step = 0; step < 6; step++) await bigger.click();
      assert.equal(await scale('.chapter-note-editor'), 1.5);
      await panel.locator('[data-note-close]').click();

      // Os outros painéis já abrem no tamanho escolhido, com a mesma barra no rodapé.
      for (const [open, selector, close] of [['[data-reader-study-notebooks]', '.study-notebook-sidebar', '[data-study-notebook-close]'], ['[data-reader-bible-search]', '.bible-search-sidebar', '[data-bible-search-close]'], ['[data-open-highlight-presets]', '.shared-highlight-preset-sidebar', '[data-preset-close]']]) {
        await page.evaluate(open => document.querySelector('#stage-bible-pane ' + open).click(), open);
        await page.locator(selector).waitFor({state: 'visible'}); assert.equal(await page.locator(`${selector} > .text-size-bar:visible [data-text-size-step]`).count(), 2, selector);
        assert.equal(await scale(`${selector} > :not(header,.text-size-bar)`), 1.5, selector); assert.ok(await fits(), selector);
        await page.locator(`${selector} ${close}`).click();
      }

      // A escolha fica no aparelho, vale para as perguntas do sermão e não vai para a conta.
      await start(); await goTo('nascer de novo');
      const step = page.locator('.sermon-steps [data-stage="ouvintes-esboco"]'); await step.waitFor({state: 'visible'}); await step.click();
      await page.locator('.sermon-stage .form-question').first().waitFor({state: 'visible'});
      assert.equal(await scale('.sermon-stage .form-question'), 1.5); assert.equal(await page.locator('.sermon-stage > .text-size-bar').first().locator('[data-text-size-step]').count(), 2); assert.ok(await fits());
      assert.equal(rows.some(row => /text-size/.test(row.storage_key)), false);

      // No caderno, as linhas da folha acompanham a letra e a altura é refeita na hora.
      await start(); await page.evaluate(() => document.querySelector('[data-home-target="notebooks"]').click());
      await page.locator('[data-nb-open="Caderno principal"]').first().click(); await page.locator('[data-nb-act="new-note"]').first().click();
      const text = page.locator('[data-nb-note-text]'); await text.fill('Uma linha de anotação.\n'.repeat(30));
      const height = async () => (await text.boundingBox()).height, before = await height();
      await page.locator('.bookshelf-main > .text-size-bar [data-text-size-step="10"]').click();
      assert.equal(await scale('[data-nb-note-text]'), 1.6); assert.ok(await height() > before);
      assert.ok(await text.evaluate(node => node.scrollHeight <= node.clientHeight + 1), 'nada fica cortado na folha');

      // Configurações mostra o mesmo valor.
      assert.equal(await page.locator('#teleios-text-size-settings output').textContent(), '160%');
      assert.deepEqual(errors, []); await context.close(); console.log('ok', device);
    }
  } finally { await browser.close(); server.closeAllConnections(); server.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; server.close(); });
