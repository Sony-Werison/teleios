// Livro parcialmente lido: marcar na ficha, enumerar os capítulos, filtrar, agrupar e editar.
const {chromium} = require('playwright');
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
const chapter = (id, title) => ({id, title, argument: '', sections: []});
const books = [
  {id: 'b1', title: 'O peregrino', author: 'John Bunyan', status: 'reading', summary: {theme: '', thesis: '', chapters: [chapter('c1', 'A cidade'), chapter('c2', 'A porta estreita')]}, createdAt: at, updatedAt: at},
  {id: 'b2', title: 'Confissões', author: 'Agostinho', status: 'read', finishedAt: '2025-08', rating: 5, createdAt: at, updatedAt: at},
  {id: 'b3', title: 'As institutas', author: 'João Calvino', status: 'want', createdAt: at, updatedAt: at}
];
(async () => {
  // Organização da lista de capítulos
  const esbuild = require('esbuild'), built = await esbuild.build({entryPoints: [path.join(root, 'bookshelf.js')], bundle: true, format: 'cjs', write: false, logLevel: 'error'});
  const module_ = {exports: {}}; new Function('module', 'exports', built.outputFiles[0].text)(module_, module_.exports);
  const {formatReadChapters} = module_.exports;
  for (const [typed, wanted] of [
    ['3, 1 a 2, 7, Conclusão', '1–3, 7, Conclusão'], ['1-4,7', '1–4, 7'], ['1 2 3 9', '1–3, 9'], ['5 e 6', '5, 6'], ['10; 2', '2, 10'], ['4-1, 2', '1–4'],
    ['Introdução, 1, 1, introdução, Apêndice 2', 'Introdução, 1, Apêndice 2'], ['1–4, 7', '1–4, 7'], ['12', '12'], [' , ', ''], [undefined, '']
  ]) assert.equal(formatReadChapters(typed), wanted, String(typed));

  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const base = 'http://127.0.0.1:' + server.address().port;
  const browser = await chromium.launch(process.env.CHROME_PATH ? {executablePath: process.env.CHROME_PATH} : {});
  try {
    for (const [device, viewport, theme] of [['computador', {width: 1280, height: 800}, 'light'], ['celular', {width: 390, height: 844}, 'dark']]) {
      const context = await browser.newContext({serviceWorkers: 'block', locale: 'pt-BR', viewport, deviceScaleFactor: shots ? 2 : 1, hasTouch: device === 'celular', isMobile: device === 'celular'});
      let rows = [{storage_key: KEY, value: JSON.stringify(books)}, {storage_key: 'canvas-biblico-theme', value: theme}];
      let api = ''; // '' = hospedagem sem servidor (404)
      await context.route('**/*', route => {
        const request = route.request(), url = request.url(); if (url.startsWith(base + '/api/book-search') && api) return api === 'fora' ? route.fulfill({status: 502, json: {error: 'x'}}) : route.fulfill({json: {results: [{title: 'Pela função', author: 'Servidor', source: 'x'}]}});
        if (url.startsWith(base)) return route.continue();
        if (url.startsWith('https://openlibrary.org/') && api !== 'fora') return route.fulfill({headers: {'access-control-allow-origin': '*'}, json: {docs: [{key: '/works/1', title: 'Introdução ao Novo Testamento', author_name: ['D. A. Carson'], first_publish_year: 1997}]}});
        if (url.includes('/rest/v1/')) { if (request.method() === 'GET') return route.fulfill({json: rows}); for (const row of [].concat(request.postDataJSON() || [])) rows = [...rows.filter(item => item.storage_key !== row.storage_key), row]; return route.fulfill({json: []}); }
        if (url.includes('/auth/v1/user')) return route.fulfill({json: {id: 'test-user', email: 'test@example.invalid'}});
        return route.abort();
      });
      await context.addInitScript(() => {
        const token = btoa('{"alg":"none"}') + '.' + btoa(JSON.stringify({sub: 'test-user', exp: 4102444800})) + '.test';
        localStorage.setItem('sb-jddepijzyaiufsaaazxn-auth-token', JSON.stringify({access_token: token, refresh_token: 'test', expires_at: 4102444800, expires_in: 3600, token_type: 'bearer', user: {id: 'test-user', email: 'test@example.invalid'}}));
      });
      const page = await context.newPage(), errors = []; page.setDefaultTimeout(8000); page.on('pageerror', error => errors.push(error.message));
      const shot = name => shots ? page.screenshot({path: path.join(shots, `${device}-${name}.png`)}) : null;
      const stored = id => page.evaluate(([key, id]) => JSON.parse(localStorage.getItem(key)).find(book => book.id === id), [KEY, id]);
      const openShelf = async () => { await page.goto(base + '/'); await page.locator('#home-screen').waitFor({state: 'visible'}); await page.locator('#home-screen [data-home-card="books"], #home-screen .home-dock-item', {hasText: /Estante|Livros/}).first().click(); await page.locator('#bookshelf-title').waitFor(); };
      await openShelf();
      const field = page.locator('[data-bs-read-chapters]');

      // As capas de frente têm proporção de livro em qualquer tela.
      const covers = await page.locator('.bs-front-cover').evaluateAll(items => items.map(item => item.offsetWidth / item.offsetHeight));
      assert.equal(covers.length, 3); for (const ratio of covers) assert.ok(ratio > 0.64 && ratio < 0.76, `capa com proporção ${ratio}`);
      await shot('capas');

      // Na ficha, o campo de capítulos só existe para o livro parcialmente lido.
      await page.locator('[data-bs-open-book="b1"]').first().click();
      assert.equal(await field.isVisible(), false);
      await page.locator('[data-bs-quick-status]').selectOption('partial');
      assert.ok(await field.evaluate(input => input === document.activeElement));
      await field.fill('3, 1-2, 7, Conclusão');
      await page.waitForTimeout(400);
      assert.equal((await stored('b1')).readChapters, '3, 1-2, 7, Conclusão');
      await field.press('Enter');
      assert.equal(await field.inputValue(), '1–3, 7, Conclusão');
      const saved = await stored('b1');
      assert.equal(saved.status, 'partial'); assert.equal(saved.readChapters, '1–3, 7, Conclusão'); assert.equal(saved.summary.chapters.length, 2);
      await page.waitForTimeout(3500); await shot('ficha');

      // Outro status esconde o campo sem perder os capítulos.
      await page.locator('[data-bs-quick-status]').selectOption('reading');
      assert.equal(await field.isVisible(), false);
      assert.equal((await stored('b1')).readChapters, '1–3, 7, Conclusão');
      await page.locator('[data-bs-quick-status]').selectOption('partial');

      // Na estante: nem em Lendo, nem em Lidos.
      await page.locator('[data-bs-back]').click();
      await page.locator('[data-bs-view="cards"]').click();
      const titles = () => page.locator('.bs-card-title').allTextContents();
      await page.waitForTimeout(2500); await shot('lista');
      await page.locator('[data-bs-filter="reading"]').click(); assert.deepEqual(await titles(), []);
      await page.locator('[data-bs-filter="read"]').click(); assert.deepEqual(await titles(), ['Confissões']);
      await page.locator('[data-bs-filter="partial"]').click(); assert.deepEqual(await titles(), ['O peregrino']);
      assert.equal(await page.locator('.bs-card-date').textContent(), 'Capítulos lidos: 1–3, 7, Conclusão');
      await page.locator('[data-bs-filter="all"]').click();
      await page.locator('[data-bs-group]').selectOption('status');
      assert.deepEqual(await page.locator('[data-bs-group-section]').evaluateAll(items => items.map(item => item.dataset.bsGroupSection)), ['status:partial', 'status:read', 'status:want']);

      // Pela janela de edição, em outro livro.
      await page.locator('[data-bs-card-menu="b3"]').click(); await page.locator('[data-bs-card-menu-panel="b3"] [data-bs-edit-book]').click();
      const dialog = page.locator('.bs-modal-dialog'), input = dialog.locator('[name="readChapters"]');
      assert.equal(await input.isVisible(), false);
      await dialog.locator('[name="status"]').selectOption('partial'); await input.fill('1 a 5'); await shot('edicao');
      await dialog.locator('[type="submit"]').click(); await dialog.waitFor({state: 'detached'});
      assert.equal((await stored('b3')).readChapters, '1–5'); assert.equal((await stored('b3')).status, 'partial');

      // Busca: sem servidor consulta os catálogos direto; com servidor usa a função; sem nenhum, explica.
      await page.locator('[data-bs-add]').first().click();
      const results = dialog.locator('[data-bs-lookup-results]'), search = () => dialog.locator('[data-bs-lookup-btn]').click();
      await dialog.locator('[data-bs-lookup-query]').fill('introdução ao novo testamento');
      api = 'fora'; await search(); await results.getByText('Os catálogos de livros não responderam agora').waitFor();
      api = 'ok'; await search(); await results.getByText('Pela função').waitFor();
      api = ''; await search(); await results.getByText('D. A. Carson').waitFor(); await shot('busca');
      await results.locator('[data-bs-pick-result]').first().click();
      assert.equal(await dialog.locator('[name="title"]').inputValue(), 'Introdução ao Novo Testamento');
      assert.equal(await dialog.locator('[name="year"]').inputValue(), '1997');
      // Cancelar e Adicionar ficam encostados à direita.
      const gap = await dialog.locator('.app-modal-actions').evaluate(row => row.getBoundingClientRect().right - row.lastElementChild.getBoundingClientRect().right);
      assert.ok(Math.abs(gap) < 1, `botões a ${gap}px da direita`);
      await dialog.locator('.app-modal-actions').scrollIntoViewIfNeeded(); await shot('botoes');
      await dialog.locator('.app-modal-actions [data-bs-modal-cancel]').click(); await dialog.waitFor({state: 'detached'});

      // Continua depois de recarregar.
      await page.waitForTimeout(1500); await openShelf();
      await page.locator('[data-bs-open-book="b1"]').first().click();
      assert.equal(await field.inputValue(), '1–3, 7, Conclusão');
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      assert.deepEqual(errors, []);
      await context.close();
    }
    console.log('Estante: livro parcialmente lido, tudo certo.');
  } finally { await browser.close(); server.close(); }
})().catch(error => { console.error(error); process.exit(1); });
