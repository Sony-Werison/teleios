// Meta de leitura: livro todo ou partes, com prazo; o andamento vem do que está marcado em "O que já li".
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
const TODAY = '2026-03-10';
const cover = 'https://capas.exemplo.test/capa.svg';
const books = [
  {id: 'b1', title: 'O peregrino', tags: ['Clássicos', 'Alegoria', 'Vida cristã'], author: 'John Bunyan', pages: 400, status: 'reading', readChapters: '1–4', chapterTotal: 16, coverUrl: cover, summary: {theme: '', thesis: '', chapters: []}, createdAt: at, updatedAt: at},
  {id: 'b2', title: 'Confissões', author: 'Agostinho', status: 'read', createdAt: at, updatedAt: at},
  {id: 'b3', title: 'As institutas', author: 'João Calvino', status: 'want', createdAt: at, updatedAt: at},
  {id: 'b4', title: 'Cristianismo puro e simples', author: 'C. S. Lewis', pages: 300, status: 'partial', readPages: '1–90', readingGoal: {scope: 'parts', unit: 'pages', ranges: '1–150', deadline: '2026-03-07'}, createdAt: at, updatedAt: at}
];
(async () => {
  const esbuild = require('esbuild'), built = await esbuild.build({stdin: {contents: "export * from './reading-goals.js'; export * from './reading-ranges.js';", resolveDir: root}, bundle: true, format: 'cjs', write: false, logLevel: 'error'});
  const module_ = {exports: {}}; new Function('module', 'exports', built.outputFiles[0].text)(module_, module_.exports);
  const {countSelection, addToDate, readingGoalStatus, describeGoal} = module_.exports;
  assert.equal(countSelection('1–5, 9, Conclusão'), 7);
  assert.equal(countSelection('1–5, 9, Conclusão', '4–9, conclusão, Introdução'), 4);
  assert.equal(countSelection('1–5', ''), 0); assert.equal(countSelection('1–5', undefined), 5);
  assert.equal(addToDate('2026-01-31', {months: 1}), '2026-02-28'); assert.equal(addToDate('2026-12-30', {days: 7}), '2027-01-06'); assert.equal(addToDate('2026-12-15', {months: 1}), '2027-01-15');
  const status = (goal, book = {}) => readingGoalStatus({status: 'reading', ...book, readingGoal: {scope: 'book', unit: 'chapters', ranges: '', deadline: '2026-03-19', ...goal}}, TODAY);
  for (const [goal, book, wanted] of [
    [{}, {chapterTotal: 20}, {state: 'open', done: 0, percent: 0, time: 'faltam 9 dias', pace: '2 capítulos por dia'}],
    [{}, {chapterTotal: 5}, {pace: 'um capítulo a cada 2 dias'}],
    [{}, {chapterTotal: 8}, {pace: 'cerca de 1 capítulo por dia'}],
    [{}, {}, {needsTotal: 'capítulos', progress: '', pace: '', state: 'open'}],
    [{unit: 'pages'}, {pages: 100, readPages: '1–5'}, {done: 5, pace: 'cerca de 10 páginas por dia'}],
    [{deadline: TODAY}, {chapterTotal: 2}, {time: 'termina hoje', pace: '', state: 'open'}],
    [{deadline: '2026-03-11'}, {chapterTotal: 2}, {time: 'termina amanhã', pace: '1 capítulo por dia'}],
    [{deadline: '2026-03-09'}, {chapterTotal: 2}, {time: 'o prazo terminou há 1 dia', state: 'late'}],
    [{deadline: '2026-03-09'}, {chapterTotal: 2, readChapters: '1, 2'}, {state: 'done', percent: 100}],
    [{}, {status: 'read'}, {state: 'done', percent: 100}],
    [{scope: 'parts', ranges: 'Introdução, 1–3, 7'}, {readChapters: '2–9, Introdução', chapterTotal: 30}, {scope: 'Introdução, Capítulos 1–3, 7', total: 5, done: 4}],
    [{}, {chapterTotal: 1000, readChapters: '1-299'}, {percent: 30}]
  ]) { const got = status(goal, book); for (const key of Object.keys(wanted)) assert.equal(got[key], wanted[key], `${JSON.stringify([goal, book])} ${key}`); }
  assert.equal(readingGoalStatus({}), null); assert.equal(status({deadline: 'amanhã'}), null); assert.equal(status({scope: 'parts', ranges: ''}), null);
  assert.equal(describeGoal({status: 'read', readingGoal: {scope: 'book', deadline: '2026-03-19'}}, TODAY), '');

  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const base = 'http://127.0.0.1:' + server.address().port;
  const browser = await chromium.launch(process.env.CHROME_PATH ? {executablePath: process.env.CHROME_PATH} : {});
  try {
    for (const [device, viewport, theme] of [['computador', {width: 1280, height: 800}, 'light'], ['celular', {width: 390, height: 844}, 'dark'], ['tablet', {width: 800, height: 1280}, 'dark']].filter(([name]) => !process.env.DEVICE || process.env.DEVICE === name)) {
      const context = await browser.newContext({serviceWorkers: 'block', locale: 'pt-BR', viewport, deviceScaleFactor: shots ? 2 : 1, hasTouch: device !== 'computador', isMobile: device !== 'computador'});
      let rows = [{storage_key: KEY, value: JSON.stringify(books)}, {storage_key: 'canvas-biblico-theme', value: theme}];
      let api = ''; // '' = hospedagem sem servidor (404)
      await context.route('**/*', route => {
        const request = route.request(), url = request.url(); if (url.startsWith(base + '/api/book-search') && api) return api === 'fora' ? route.fulfill({status: 502, json: {error: 'x'}}) : route.fulfill({json: {results: [{title: 'Pela função', author: 'Servidor', source: 'x'}]}});
        if (url === cover) return route.fulfill({contentType: 'image/svg+xml', headers: {'access-control-allow-origin': '*'}, body: '<svg xmlns="http://www.w3.org/2000/svg" width="400" height="600"><rect width="400" height="600" fill="#274b63"/><circle cx="200" cy="230" r="110" fill="#e7c879"/></svg>'}); if (url.startsWith(base)) return route.continue();
        if (url.startsWith('https://openlibrary.org/') && api !== 'fora') return route.fulfill({headers: {'access-control-allow-origin': '*'}, json: {docs: [{key: '/works/1', title: 'Introdução ao Novo Testamento', author_name: ['D. A. Carson'], first_publish_year: 1997}]}});
        if (url.includes('/rest/v1/')) { if (request.method() === 'GET') return route.fulfill({json: rows}); for (const row of [].concat(request.postDataJSON() || [])) rows = [...rows.filter(item => item.storage_key !== row.storage_key), row]; return route.fulfill({json: []}); }
        if (url.includes('/auth/v1/user')) return route.fulfill({json: {id: 'test-user', email: 'test@example.invalid'}});
        return route.abort();
      });
      await context.addInitScript(() => {
        window.tones = 0; const start = OscillatorNode.prototype.start; OscillatorNode.prototype.start = function (...args) { window.tones++; return start.apply(this, args); };
        const token = btoa('{"alg":"none"}') + '.' + btoa(JSON.stringify({sub: 'test-user', exp: 4102444800})) + '.test';
        localStorage.setItem('sb-jddepijzyaiufsaaazxn-auth-token', JSON.stringify({access_token: token, refresh_token: 'test', expires_at: 4102444800, expires_in: 3600, token_type: 'bearer', user: {id: 'test-user', email: 'test@example.invalid'}}));
      });
      const page = await context.newPage(), errors = []; page.setDefaultTimeout(8000); page.on('pageerror', error => errors.push(error.message));
      await page.clock.setFixedTime(new Date(`${TODAY}T12:00:00`));
      const shot = async name => { if (shots) { await page.waitForTimeout(3200); await page.screenshot({path: path.join(shots, `${device}-${name}.png`)}); } };
      const stored = id => page.evaluate(([key, id]) => JSON.parse(localStorage.getItem(key)).find(book => book.id === id), [KEY, id]);
      await page.goto(base + '/'); await page.locator('#home-screen').waitFor({state: 'visible'}); await page.locator('#home-screen [data-home-card="books"], #home-screen .home-dock-item', {hasText: /Estante|Livros/}).first().click(); await page.locator('#bookshelf-title').waitFor();
      const dialog = page.locator('.bs-goal-dialog'), goal = page.locator('[data-bs-goal-host]'), details = goal.locator('.bs-goal-details'), preview = dialog.locator('[data-goal-preview]'), error = dialog.locator('[data-goal-error]');
      const save = async () => { await dialog.locator('[type="submit"]').click(); await dialog.waitFor({state: 'detached'}); };

      // Livro todo: prazo pelos atalhos, prévia do ritmo e andamento pelo que já foi lido.
      await page.locator('[data-bs-open-book="b1"]').first().click(); await page.locator('[data-bs-hero-toggle]').click();
      const tagsBox = await page.locator('.bs-hero-field.is-tags').boundingBox(), goalBox = await goal.boundingBox();
      assert.ok(goalBox.x >= tagsBox.x + tagsBox.width && goalBox.y < tagsBox.y + tagsBox.height && goalBox.x + goalBox.width <= viewport.width, 'sem meta, o botão fica à direita das tags');
      await page.mouse.move(2, 2); await shot('ficha-sem-meta');
      await goal.getByRole('button', {name: 'Definir meta'}).click();
      assert.equal(await dialog.locator('[data-goal-total]').inputValue(), '16');
      await dialog.locator('[type="submit"]').click(); assert.match(await error.textContent(), /prazo/);
      await dialog.locator('#bs-goal-deadline').fill('2026-03-01'); await dialog.locator('[type="submit"]').click(); assert.match(await error.textContent(), /hoje ou uma data futura/);
      await dialog.locator('[data-goal-preset]', {hasText: '1 mês'}).click();
      assert.equal(await dialog.locator('#bs-goal-deadline').inputValue(), '2026-04-10');
      assert.equal(await preview.textContent(), 'Faltam 12 capítulos em 32 dias: um capítulo a cada 2 dias.');
      await dialog.locator('[data-goal-total]').fill('20'); assert.match(await preview.textContent(), /^Faltam 16 capítulos/);
      await shot('janela-livro-todo'); await save();
      assert.deepEqual((await stored('b1')).readingGoal, {scope: 'book', unit: 'chapters', ranges: '', deadline: '2026-04-10'}); assert.equal((await stored('b1')).chapterTotal, 20);
      assert.match(await details.textContent(), /4 de 20 capítulos · 20%/); assert.equal(await page.locator('[data-reading-tile]').count(), 20);
      await page.locator('[data-reading-tile="5"]').click(); assert.match(await details.textContent(), /5 de 20 capítulos · 25%/);
      // O "plim" toca ao marcar capítulos ou páginas; desmarcar e marcar de novo o que já estava lido são silenciosos.
      const CHIME = 4, tones = () => page.evaluate(() => window.tones), tile = number => page.locator(`[data-bs-reading-host] [data-reading-tile="${number}"]`);
      const add = async (from, to) => { await page.locator('[data-reading-from]').fill(from); await page.locator('[data-reading-to]').fill(to); await page.locator('[data-reading-add]').click(); };
      await page.waitForFunction(wanted => window.tones === wanted, CHIME);
      await tile(5).click(); await add('1', '3'); await page.waitForTimeout(200); assert.equal(await tones(), CHIME); await page.locator('[data-reading-unit="pages"]').click(); await add('1', '10'); await page.locator('[data-reading-remove]').click(); await page.locator('[data-reading-unit="chapters"]').click();
      await page.waitForTimeout(200); assert.equal(await tones(), 2 * CHIME); assert.equal((await stored('b1')).readChapters, '1–4');
      await tile(5).click(); await page.waitForFunction(wanted => window.tones === wanted, 3 * CHIME);
      await page.mouse.move(2, 2); await shot('ficha');

      // Partes: escolhe os capítulos do mesmo jeito que marca os lidos, e a leitura não muda.
      await goal.getByRole('button', {name: 'Editar meta'}).click();
      await dialog.locator('[data-goal-scope="parts"]').click();
      await dialog.locator('[type="submit"]').click(); assert.match(await error.textContent(), /capítulos da meta/);
      await dialog.locator('[data-reading-tile="6"]').click(); await dialog.locator('[data-reading-name="Conclusão"]').click();
      await dialog.locator('[data-reading-from]').fill('1'); await dialog.locator('[data-reading-to]').fill('4'); await dialog.locator('[data-reading-add]').click();
      assert.equal(await preview.textContent(), 'Faltam 2 capítulos em 32 dias: um capítulo a cada 16 dias.');
      await shot('janela-partes'); await save(); assert.equal(await tones(), 3 * CHIME, 'escolher as partes da meta é silencioso');
      assert.equal((await stored('b1')).readingGoal.ranges, '1–4, 6, Conclusão'); assert.equal((await stored('b1')).readChapters, '1–5');
      assert.match(await goal.textContent(), /Capítulos 1–4, 6, Conclusão/); assert.match(await details.textContent(), /4 de 6 capítulos · 67%/);
      await page.locator('[data-bs-reading-host] [data-reading-tile="6"]').click(); await page.locator('[data-bs-reading-host] [data-reading-name="Conclusão"]').click();
      assert.equal(await goal.locator('.bs-goal-state').textContent(), 'Concluída'); await page.mouse.move(2, 2); await shot('concluida');
      // "Editar dados" preserva a meta.
      await page.locator('.rp-detail-nav [data-bs-edit-book]').click(); await page.locator('.bs-modal-dialog [name="title"]').fill('O peregrino'); await page.locator('.bs-modal-dialog [type="submit"]').click();
      assert.equal((await stored('b1')).readingGoal.ranges, '1–4, 6, Conclusão');
      await goal.getByRole('button', {name: 'Editar meta'}).click(); await dialog.locator('[data-goal-scope="book"]').click(); await dialog.locator('[data-goal-unit="pages"]').click();
      assert.equal(await preview.textContent(), 'Faltam 400 páginas em 32 dias: cerca de 13 páginas por dia.'); await dialog.locator('[data-goal-cancel]').first().click();
      assert.equal((await stored('b1')).readingGoal.unit, 'chapters');
      await page.locator('[data-bs-back]').click();

      // Pela estante, em um livro que ainda vai ler; meta atrasada aparece como atrasada.
      await page.locator('[data-bs-shelf-menu="b2"]').click({force: true}); assert.equal(await page.locator('.bs-floating-menu [data-bs-goal]').count(), 0);
      await page.keyboard.press('Escape');
      await page.locator('[data-bs-shelf-menu="b3"]').click({force: true}); await page.locator('.bs-floating-menu [data-bs-goal]').click();
      await dialog.locator('[data-goal-preset="1"]').click(); assert.match(await preview.textContent(), /Informe o total de páginas/); await save();
      const badge = id => page.locator('.bs-shelf-cover-wrap', {has: page.locator(`[data-bs-open-book="${id}"]`)}).locator('.bs-goal-badge');
      assert.equal(await badge('b3').textContent(), 'até 24 mar'); assert.equal(await badge('b4').textContent(), 'Atrasada'); assert.equal(await badge('b1').count(), 0);
      assert.ok(await badge('b3').locator('span').evaluate(node => node.scrollWidth <= node.clientWidth), 'o prazo cabe na capa');
      await page.mouse.move(2, 2); await shot('estante');
      await page.locator('[data-bs-view="cards"]').click(); await page.mouse.move(2, 2); await shot('lista');
      assert.deepEqual((await page.locator('.bs-goal-line').allTextContents()).sort(), ['Meta concluída: Capítulos 1–4, 6, Conclusão', 'Meta: Livro todo até 24 de mar', 'Meta: Páginas 1–150 até 7 de mar · 60% · atrasada']);

      // Atrasada na ficha, e remover.
      await page.locator('[data-bs-open-book="b4"]').first().click(); await page.locator('[data-bs-hero-toggle]').click(); assert.match(await details.textContent(), /90 de 150 páginas · 60%.*O prazo terminou há 3 dias/); await page.mouse.move(2, 2); await shot('atrasada');
      await goal.getByRole('button', {name: 'Editar meta'}).click(); await shot('janela-paginas'); await dialog.locator('[data-goal-remove]').click(); await dialog.waitFor({state: 'detached'});
      assert.equal((await stored('b4')).readingGoal, undefined); assert.ok(await goal.getByRole('button', {name: 'Definir meta'}).isVisible());
      await page.locator('[data-bs-quick-status]').selectOption('read'); assert.equal(await goal.isVisible(), false);
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'sem rolagem lateral');
      assert.deepEqual(errors, []); await context.close(); console.log(`Metas de leitura: ${device} ok`);
    }
  } finally { await browser.close(); server.close(); }
})().catch(error => { console.error(error); process.exit(1); });
