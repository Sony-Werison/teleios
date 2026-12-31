// Estante: renomear, juntar e excluir tags em todos os livros, com desfazer e livros recebidos só para leitura.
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
const book = (id, title, tags) => ({id, title, author: 'Autor', status: 'read', tags, createdAt: at, updatedAt: at});
const books = [book('b1', 'O peregrino', ['Teologia', 'clássicos']), book('b2', 'Confissões', ['teologia', 'Doutrina']), book('b3', 'As institutas', ['Doutrina', 'para reler']), book('b4', 'Sem tags', [])];
(async () => {
  const esbuild = require('esbuild'), built = await esbuild.build({stdin: {contents: "export * from './book-tags.js';", resolveDir: root}, bundle: true, format: 'cjs', write: false, logLevel: 'error'});
  const module_ = {exports: {}}; new Function('module', 'exports', built.outputFiles[0].text)(module_, module_.exports);
  const {listTags, replaceTag, restoreTags} = module_.exports, editable = item => item.id !== 'b2';
  assert.deepEqual(listTags(books, editable).map(tag => [tag.name, tag.count, tag.locked]), [['clássicos', 1, 0], ['Doutrina', 2, 1], ['para reler', 1, 0], ['Teologia', 2, 1]]);
  const merged = replaceTag(books, 'teologia', 'Doutrina');
  assert.deepEqual(merged.books.map(item => item.tags), [['Doutrina', 'clássicos'], ['Doutrina'], ['Doutrina', 'para reler'], []]);
  assert.equal(merged.changes.length, 2); assert.equal(merged.books[0].updatedAt, at, 'a ordem da estante não muda');
  assert.deepEqual(restoreTags(merged.books, merged.changes), books);
  const later = merged.books.map(item => item.id === 'b1' ? {...item, tags: ['nova']} : item);
  assert.deepEqual(restoreTags(later, merged.changes)[0].tags, ['nova'], 'desfazer não passa por cima de uma edição posterior');
  assert.deepEqual(replaceTag(books, 'teologia', '', editable).books.map(item => item.tags), [['clássicos'], ['teologia', 'Doutrina'], ['Doutrina', 'para reler'], []], 'livro só para leitura fica como está');
  assert.deepEqual(replaceTag(books, 'teologia', 'fé, graça').books[0].tags, ['fé graça', 'clássicos']);

  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const base = 'http://127.0.0.1:' + server.address().port;
  const browser = await chromium.launch(process.env.CHROME_PATH ? {executablePath: process.env.CHROME_PATH} : {});
  try {
    for (const [device, viewport, theme] of [['computador', {width: 1280, height: 800}, 'light'], ['celular', {width: 390, height: 844}, 'dark'], ['deitado', {width: 844, height: 390}, 'light']]) {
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
        localStorage.setItem('canvas-biblico-bookshelf-group-v1', 'tags');
      });
      const page = await context.newPage(), errors = []; page.setDefaultTimeout(8000); page.on('pageerror', error => errors.push(error.message));
      const shot = name => shots ? page.waitForTimeout(400).then(() => page.screenshot({path: path.join(shots, `${device}-${name}.png`)})) : null;
      const tagsOf = () => page.evaluate(key => JSON.parse(localStorage.getItem(key)).map(item => item.tags), KEY);
      await page.goto(base + '/'); await page.locator('#home-screen').waitFor({state: 'visible'}); await page.locator('#home-screen [data-home-card="books"], #home-screen .home-dock-item', {hasText: /Estante|Livros/}).first().click(); await page.locator('#bookshelf-title').waitFor();
      await page.locator('[data-bs-group]').selectOption('tags');
      const open = page.locator('[data-bs-manage-tags]'), box = await open.boundingBox(); assert.ok(box.x + box.width <= viewport.width, 'o botão cabe na tela');
      await shot('estante'); await open.click();
      const dialog = page.locator('.bs-tag-manager'), row = name => dialog.locator('[data-tag-row]').filter({hasText: name}), input = dialog.locator('input'), toast = page.locator('#app-toast');
      assert.deepEqual(await dialog.locator('.bs-tag-manager-name').allTextContents(), ['# clássicos', '# Doutrina', '# para reler', '# Teologia']);
      assert.equal(await row('Teologia').locator('.bs-tag-manager-count').textContent(), '2 livros');
      await shot('lista');

      // Esc cancela só a edição; um nome vazio não é aceito.
      await row('clássicos').locator('[data-tag-rename]').click(); await input.fill('  '); assert.equal(await dialog.locator('[type="submit"]').isDisabled(), true);
      await input.press('Escape'); assert.equal(await dialog.isVisible(), true); assert.equal(await input.count(), 0);
      // Renomear vale para todos os livros e aparece na estante atrás da janela.
      await row('Teologia').locator('[data-tag-rename]').click(); await input.fill('Teologia sistemática'); await input.press('Enter');
      assert.deepEqual(await tagsOf(), [['Teologia sistemática', 'clássicos'], ['Teologia sistemática', 'Doutrina'], ['Doutrina', 'para reler'], []]);
      assert.equal(await page.locator('.bs-shelf-group .bs-group-title', {hasText: 'Teologia sistemática'}).count(), 1);
      // Nome de outra tag: avisa, junta e desfaz.
      await row('Teologia').locator('[data-tag-rename]').click(); await input.fill('doutrina');
      assert.match(await dialog.locator('#bs-tag-manager-hint').textContent(), /Já existe a tag “Doutrina”/); await shot('juntar');
      await dialog.locator('[type="submit"]').click();
      assert.deepEqual((await tagsOf()).slice(0, 2), [['Doutrina', 'clássicos'], ['Doutrina']]);
      await toast.locator('.app-toast-action').click();
      assert.deepEqual((await tagsOf()).slice(0, 2), [['Teologia sistemática', 'clássicos'], ['Teologia sistemática', 'Doutrina']]);
      // Excluir pede confirmação e não apaga livros.
      await row('Doutrina').locator('[data-tag-delete]').click(); const confirm = page.locator('#app-confirm-dialog');
      assert.match(await confirm.textContent(), /Ela sai de 2 livros\. Nenhum livro é apagado/); await shot('excluir');
      await confirm.locator('[value="cancel"]').click(); assert.equal((await tagsOf())[2].length, 2);
      await row('Doutrina').locator('[data-tag-delete]').click(); await confirm.locator('[value="confirm"]').click();
      await row('Doutrina').waitFor({state: 'detached'});
      assert.deepEqual(await tagsOf(), [['Teologia sistemática', 'clássicos'], ['Teologia sistemática'], ['para reler'], []]);
      await shot('excluida');
      // O aviso continua depois de fechar a janela, e desfazer atualiza a estante.
      await page.keyboard.press('Escape'); await dialog.waitFor({state: 'detached'});
      assert.equal(await page.evaluate(() => document.activeElement.matches('[data-bs-manage-tags]')), true, 'o foco volta para o botão');
      await toast.locator('.app-toast-action').click();
      assert.equal(await page.locator('.bs-shelf-group .bs-group-title', {hasText: 'Doutrina'}).count(), 1);
      // Sem nenhuma tag, a janela explica como criar e o botão sai da estante.
      await open.click();
      for (let left = 4; left; left--) { await dialog.locator('[data-tag-delete]').first().click(); await confirm.locator('[value="confirm"]').click(); await page.waitForFunction(count => document.querySelectorAll('.bs-tag-manager [data-tag-row]').length === count, left - 1); }
      assert.match(await dialog.textContent(), /Nenhum livro tem tags/); await dialog.locator('[data-tag-close]').click();
      await open.waitFor({state: 'detached'}); assert.equal((await tagsOf()).length, 4);
      assert.deepEqual(errors, []); await context.close();
    }
    console.log('Tags dos livros: renomear, juntar, excluir e desfazer.');
  } finally { await browser.close(); server.close(); }
})().catch(error => { console.error(error); process.exit(1); });
