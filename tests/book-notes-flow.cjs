// Estante, aba Anotações: campo geral e seções, digitados ou à mão, com ordem, busca e mudanças de outro aparelho.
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
const KEY = 'canvas-biblico-bookshelf-v1', at = '2026-01-02T00:00:00.000Z';
const ink = {template: 'lined', strokes: [{id: 'st-1', tool: 'pen', nib: 'fountain', color: 'ink-auto', width: 2.5, opacity: 1, points: [[20, 40, 0.5], [90, 30, 0.7], [160, 60, 0.5], [240, 44, 0.6]]}]};
const books = [
  {id: 'b1', title: 'O peregrino', author: 'John Bunyan', pages: 400, status: 'reading', summary: {theme: '', thesis: '', chapters: [{id: 'c1', title: 'A cidade da destruição', argument: 'Fuga', sections: []}, {id: 'c2', title: 'A porta estreita', argument: '', sections: []}]}, createdAt: at, updatedAt: at},
  {id: 'b2', title: 'Confissões', author: 'Agostinho', status: 'read', typedNotes: 'Nota antiga', handwriting: ink, createdAt: at, updatedAt: at}
];
(async () => {
  const esbuild = require('esbuild'), built = await esbuild.build({stdin: {contents: "export * from './book-notes.js';", resolveDir: root}, bundle: true, format: 'cjs', write: false, logLevel: 'error'});
  const module_ = {exports: {}}; new Function('module', 'exports', built.outputFiles[0].text)(module_, module_.exports);
  const {nextChapterTitle, applyNoteOrder} = module_.exports;
  assert.equal(nextChapterTitle({}), 'Capítulo 1');
  assert.equal(nextChapterTitle({summary: {chapters: [{title: 'Início'}, {title: 'Fim'}]}, noteSections: [{title: 'Início'}, {title: 'Fim'}]}), 'Capítulo 3');
  assert.equal(nextChapterTitle({noteSections: [{title: 'capitulo 3: a queda'}, {title: 'Hoje'}]}), 'Capítulo 4');
  assert.equal(nextChapterTitle({...books[0], noteSections: [{title: ' a Cidade da destruição '}]}), 'A porta estreita');
  assert.deepEqual(applyNoteOrder([{id: 'a'}, {id: 'novo'}, {id: 'b'}], ['b', 'a', 'sumiu']).map(item => item.id), ['b', 'a', 'novo']);

  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const base = 'http://127.0.0.1:' + server.address().port;
  const browser = await chromium.launch(process.env.CHROME_PATH ? {executablePath: process.env.CHROME_PATH} : {});
  try {
    for (const [device, viewport, theme] of [['computador', {width: 1280, height: 800}, 'light'], ['celular', {width: 390, height: 844}, 'light'], ['tablet', {width: 800, height: 1280}, 'dark']]) {
      if (process.env.DEVICE && process.env.DEVICE !== device) continue;
      const context = await browser.newContext({serviceWorkers: 'block', locale: 'pt-BR', viewport, deviceScaleFactor: shots ? 2 : 1, hasTouch: device !== 'computador', isMobile: device !== 'computador'});
      let rows = [{storage_key: KEY, value: JSON.stringify(books)}, {storage_key: 'canvas-biblico-theme', value: theme}];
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
      const shot = name => shots ? page.waitForTimeout(500).then(() => page.screenshot({path: path.join(shots, `${device}-${name}.png`)})) : null;
      const stored = id => page.evaluate(([key, id]) => JSON.parse(localStorage.getItem(key)).find(book => book.id === id), [KEY, id]);
      const sections = async () => (await stored('b1')).noteSections || [];
      const openBook = async id => {
        await page.goto(base + '/'); await page.locator('#home-screen').waitFor({state: 'visible'});
        await page.locator('#home-screen [data-home-card="books"], #home-screen .home-dock-item', {hasText: /Estante|Livros/}).first().click();
        await page.locator(`[data-bs-open-book="${id}"]`).first().click(); await page.locator('[data-bs-tab="notes"]').click();
      };
      const draw = async host => {
        await host.scrollIntoViewIfNeeded(); const box = await host.locator('canvas').boundingBox();
        await page.mouse.move(box.x + 30, box.y + 50); await page.mouse.down();
        for (let step = 1; step <= 40; step++) await page.mouse.move(box.x + 30 + step * 5, box.y + 50 + Math.sin(step / 2.2) * 16);
        await page.mouse.up(); await page.waitForTimeout(400);
      };
      const cards = page.locator('[data-note-card]'), add = kind => page.locator(`[data-bs-add-note="${kind}"]`).click();

      // Campo geral: pronto para escrever, sem criar nada antes.
      await openBook('b1');
      await shot('vazio');
      await page.locator('[data-bs-note-general] + .md-surface').fill('Bunyan escreveu na prisão.');
      // Capítulo sugere os do resumo, na ordem; Hoje não repete a seção do dia.
      await add('chapter'); await page.keyboard.type('O fardo nas costas. Ver Rm 7:24.');
      await add('chapter'); await add('today'); await page.keyboard.type('Reli o trecho do Castelo da Dúvida.');
      assert.equal(await cards.count(), 3);
      await add('today'); assert.equal(await cards.count(), 3);
      await page.waitForTimeout(400);
      assert.deepEqual((await sections()).map(item => item.title).slice(0, 2), ['A cidade da destruição', 'A porta estreita']);
      assert.match((await sections())[2].title, /^\d+ de \S+ de \d{4}$/); assert.equal((await sections())[2].text, 'Reli o trecho do Castelo da Dúvida.');
      assert.equal((await stored('b1')).typedNotes, 'Bunyan escreveu na prisão.');
      assert.equal('noteSections' in await stored('b2'), false, 'livro sem seções não muda');

      // À mão em uma seção; a próxima seção já nasce à mão neste aparelho.
      const second = cards.nth(1);
      await second.locator('[data-bs-field-mode="handwriting"]').click(); await draw(second.locator('[data-bs-inline-hw]')); await shot('manuscrito');
      assert.equal((await sections())[1].handwriting.strokes.length, 1);
      await add('blank'); assert.equal(await cards.nth(3).locator('canvas').count(), 1);
      assert.equal(await page.evaluate(() => document.activeElement.matches('[data-bs-note-title]')), true); await page.keyboard.type('Personagens');
      await cards.nth(3).locator('[data-bs-field-mode="text"]').click(); await cards.nth(3).locator('.md-surface').fill('Fiel, Esperançoso, Apoliom');

      // Recolher mostra o título e o começo do texto.
      for (const index of [0, 1, 3]) await cards.nth(index).locator('.bs-note-collapse').click();
      assert.equal(await cards.nth(0).locator('.bs-note-summary > span').textContent(), 'O fardo nas costas. Ver Rm 7:24.');
      assert.equal(await cards.nth(1).locator('.bs-note-summary > span').textContent(), 'Manuscrito');
      await page.locator('.bs-chapters-head').scrollIntoViewIfNeeded(); await shot('secoes');

      // Ordem: pelo teclado e arrastando.
      await cards.nth(3).locator('[data-bs-grip]').focus(); await page.keyboard.press('ArrowUp');
      assert.equal((await sections())[2].title, 'Personagens');
      if (device === 'computador') {
        await cards.nth(2).locator('[data-bs-grip]').scrollIntoViewIfNeeded();
        const from = await cards.nth(2).locator('[data-bs-grip]').boundingBox(), to = await cards.nth(0).boundingBox();
        await page.mouse.move(from.x + 8, from.y + 8); await page.mouse.down(); await page.mouse.move(from.x + 12, from.y, {steps: 3}); await page.mouse.move(from.x + 12, to.y - 4, {steps: 8}); await page.mouse.up(); await page.waitForTimeout(400);
        assert.equal((await sections())[0].title, 'Personagens');
      }

      // Outro aparelho muda uma seção recolhida e uma aberta enquanto esta página escreve.
      const remote = change => page.evaluate(([key, code]) => { const list = JSON.parse(localStorage.getItem(key)); new Function('book', code)(list[0]); localStorage.setItem(key, JSON.stringify(list)); window.dispatchEvent(new CustomEvent('teleios:cloud-update', {detail: {key}})); }, [KEY, change]);
      const opened = page.locator('[data-bs-note-text]').first(); await page.locator('[data-bs-note-text] + .md-surface').first().focus();
      await remote("const day = book.noteSections.find(item => /^Reli/.test(item.text)); day.text += ' De outro aparelho.'; book.noteSections.push({id: 'fora', title: 'Do celular', text: 'Oi'});");
      await page.locator('[data-note-card="fora"]').waitFor(); await page.waitForTimeout(200);
      assert.match(await opened.inputValue(), /De outro aparelho\.$/); assert.equal(await page.evaluate(() => document.activeElement.matches('[data-bs-note-text] + .md-surface')), true);
      await page.keyboard.type('!'); await page.waitForTimeout(400); assert.equal((await sections()).length, 5);

      // Excluir: pergunta quando há conteúdo.
      await page.locator('[data-note-card="fora"] [data-bs-note-toggle]').click(); await page.locator('[data-bs-del-note="fora"]').click();
      await page.getByRole('button', {name: 'Excluir seção', exact: true}).last().click(); await page.waitForTimeout(300);
      assert.equal((await sections()).length, 4);
      await add('blank'); await cards.nth(4).locator('[data-bs-del-note]').click(); assert.equal((await sections()).length, 4);

      // Só duas abas; o que foi escrito continua ao ir e voltar.
      assert.deepEqual(await page.locator('[data-bs-tab]').allTextContents(), ['Fluxo de resumo', 'Anotações']);
      await page.locator('[data-bs-tab="flow"]').click(); await page.locator('[data-bs-flow-theme] + .md-surface').waitFor(); await page.locator('[data-bs-tab="notes"]').click();
      assert.equal(await cards.count(), 4); assert.equal(await page.locator('[data-bs-note-general]').inputValue(), 'Bunyan escreveu na prisão.');

      // Busca rápida abre na seção.
      await page.waitForTimeout(300); await page.locator('[data-bs-back]').click(); await page.locator('.bs-hero').waitFor({state: 'detached'});
      await page.keyboard.press('Control+k'); await page.keyboard.type('apoliom'); await page.waitForTimeout(500); await page.keyboard.press('Enter');
      await page.locator('.is-search-hit .md-surface').waitFor(); assert.equal(await page.locator('.is-search-hit textarea').inputValue(), 'Fiel, Esperançoso, Apoliom');

      // Anotações antigas voltam a ser editáveis, e tudo continua depois de recarregar.
      await page.waitForTimeout(1500); await openBook('b1'); assert.equal(await cards.count(), 4); assert.equal(await page.locator('[data-bs-note-general]').inputValue(), 'Bunyan escreveu na prisão.');
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      await openBook('b2'); assert.equal(await page.locator('[data-bs-note-general]').inputValue(), 'Nota antiga');
      await page.locator('[data-bs-field-mode="handwriting"]').click(); await draw(page.locator('[data-bs-inline-hw="general"]'));
      assert.equal((await stored('b2')).handwriting.strokes.length, 2); await shot('geral-manuscrito');
      assert.deepEqual(errors, []);
      await context.close();
    }
    console.log('Anotações dos livros: digitadas, à mão, em seções e na busca, tudo certo.');
  } finally { await browser.close(); server.close(); }
})().catch(error => { console.error(error); process.exit(1); });
