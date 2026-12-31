// As metas de livros da Estante aparecem sozinhas na tela Planos, na contagem e no atalho da tela inicial.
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
const KEY = 'canvas-biblico-bookshelf-v1', at = '2026-01-02T00:00:00.000Z', TODAY = '2026-03-10';
const cover = 'https://capas.exemplo.test/capa.svg';
const goal = (unit, deadline, ranges = '') => ({scope: ranges ? 'parts' : 'book', unit, ranges, deadline});
const book = (id, title, author, rest) => ({id, title, author, createdAt: at, updatedAt: at, ...rest});
const books = [
  book('b1', 'O peregrino', 'John Bunyan', {status: 'reading', readChapters: '1–4', chapterTotal: 6, coverUrl: cover, readingGoal: goal('chapters', '2026-04-10')}),
  book('b2', 'Confissões', 'Agostinho', {status: 'read', chapterTotal: 13, readingGoal: goal('chapters', '2026-02-10')}),
  book('b3', 'As institutas', 'João Calvino', {status: 'want', pages: 800, readingGoal: goal('pages', '2026-06-10')}),
  book('b4', 'Cristianismo puro e simples', 'C. S. Lewis', {status: 'partial', pages: 300, readPages: '1–90', readingGoal: goal('pages', '2026-03-07', '1–150')}),
  book('b5', 'Livro sem meta', 'Autor', {status: 'reading'}),
  book('b6', 'Sem total', 'Autor', {status: 'reading', readingGoal: goal('chapters', '2026-04-10')})
];
const plans = [{id: 'p1', name: 'Romanos', range: 'Rm 1-16', completed: ['Rm:1'], deadline: '2026-04-01', createdAt: at, updatedAt: '2026-03-01T00:00:00.000Z'}];
(async () => {
  const esbuild = require('esbuild'), built = await esbuild.build({entryPoints: [path.join(root, 'reading-goals.js')], bundle: true, format: 'cjs', write: false, logLevel: 'error'});
  const module_ = {exports: {}}; new Function('module', 'exports', built.outputFiles[0].text)(module_, module_.exports);
  const {nextGoalChapter, addReadChapter} = module_.exports;
  const next = (readChapters, ranges, rest = {}) => nextGoalChapter({status: 'reading', chapterTotal: 5, readChapters, readingGoal: goal('chapters', '2099-01-01', ranges), ...rest});
  assert.equal(next('1–2, 4'), '3'); assert.equal(next(''), '1'); assert.equal(next('1–5'), ''); assert.equal(next('', '', {chapterTotal: 0}), '');
  assert.equal(next('1', 'Introdução, 3–4, Conclusão'), 'Introdução'); assert.equal(next('Introdução, 3', 'Introdução, 3–4, Conclusão'), '4'); assert.equal(next('Introdução, 3–4', 'Introdução, 3–4, Conclusão'), 'Conclusão');
  assert.equal(addReadChapter('1–4', '5'), '1–5'); assert.equal(addReadChapter('1–2', 'Introdução'), 'Introdução, 1, 2'); assert.equal(addReadChapter('', '1'), '1'); assert.equal(addReadChapter(undefined, 'Conclusão'), 'Conclusão');

  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const base = 'http://127.0.0.1:' + server.address().port;
  const browser = await chromium.launch(process.env.CHROME_PATH ? {executablePath: process.env.CHROME_PATH} : {});
  try {
    for (const [device, viewport, theme] of [['computador', {width: 1280, height: 800}, 'light'], ['celular', {width: 390, height: 844}, 'dark'], ['tablet', {width: 800, height: 1280}, 'dark']].filter(([name]) => !process.env.DEVICE || process.env.DEVICE === name)) {
      const context = await browser.newContext({serviceWorkers: 'block', locale: 'pt-BR', viewport, deviceScaleFactor: shots ? 2 : 1, hasTouch: device !== 'computador', isMobile: device !== 'computador'});
      let rows = [{storage_key: KEY, value: JSON.stringify(books)}, {storage_key: 'canvas-biblico-reading-plans-v1', value: JSON.stringify(plans)}, {storage_key: 'canvas-biblico-home-shortcuts-v1', value: JSON.stringify({version: 1, items: [{kind: 'auto', auto: 'active-plans'}]})}, {storage_key: 'canvas-biblico-theme', value: theme}];
      await context.route('**/*', route => {
        const request = route.request(), url = request.url();
        if (url === cover) return route.fulfill({contentType: 'image/svg+xml', headers: {'access-control-allow-origin': '*'}, body: '<svg xmlns="http://www.w3.org/2000/svg" width="400" height="600"><rect width="400" height="600" fill="#274b63"/><circle cx="200" cy="230" r="110" fill="#e7c879"/></svg>'}); if (url.startsWith(base)) return route.continue();
        if (url.includes('/rest/v1/')) { if (request.method() === 'GET') return route.fulfill({json: rows}); for (const row of [].concat(request.postDataJSON() || [])) rows = [...rows.filter(item => item.storage_key !== row.storage_key), row]; return route.fulfill({json: []}); }
        if (url.includes('/auth/v1/user')) return route.fulfill({json: {id: 'test-user', email: 'test@example.invalid'}});
        return route.abort();
      });
      await context.addInitScript(() => {
        const token = btoa('{"alg":"none"}') + '.' + btoa(JSON.stringify({sub: 'test-user', exp: 4102444800})) + '.test';
        localStorage.setItem('sb-jddepijzyaiufsaaazxn-auth-token', JSON.stringify({access_token: token, refresh_token: 'test', expires_at: 4102444800, expires_in: 3600, token_type: 'bearer', user: {id: 'test-user', email: 'test@example.invalid'}}));
      });
      await context.addInitScript(() => { window.tones = 0; const start = OscillatorNode.prototype.start; OscillatorNode.prototype.start = function (...args) { window.tones++; return start.apply(this, args); }; });
      const page = await context.newPage(), errors = []; page.setDefaultTimeout(8000); page.on('pageerror', error => errors.push(error.message));
      await page.clock.setFixedTime(new Date(`${TODAY}T12:00:00`));
      const shot = async name => { if (shots) { await page.waitForTimeout(3200); await page.screenshot({path: path.join(shots, `${device}-${name}.png`)}); } };
      const stored = id => page.evaluate(([key, id]) => JSON.parse(localStorage.getItem(key)).find(book => book.id === id), [KEY, id]);
      await page.goto(base + '/'); await page.locator('#home-screen').waitFor({state: 'visible'});
      const dock = page.locator('#home-screen [data-home-target="plans"]').first(), card = id => page.locator(`[data-rp-goal="${id}"]`), count = filter => page.locator(`[data-rp-list-filter="${filter}"] span`).first().textContent();
      assert.equal(await dock.locator('.home-dock-meta').textContent(), '6 planos (5 ativos)');
      await page.locator('[data-shortcut-more]').click();
      assert.deepEqual((await page.locator('.home-resume-panel .home-resume-title').allTextContents()).sort(), ['As institutas', 'Cristianismo puro e simples', 'O peregrino', 'Romanos', 'Sem total']);
      await shot('inicio'); await page.locator('[data-shortcut-collapse]').click();
      await dock.click(); await card('b1').waitFor();
      assert.deepEqual([await count('all'), await count('active'), await count('done')], ['6', '5', '1']);
      assert.deepEqual((await page.locator('[data-rp-list-filter]').allTextContents()).map(text => text.trim().split(/\s/)[0]), ['Ativos', 'Concluídos', 'Todos']);
      assert.equal(await page.locator('[data-rp-list-filter="active"]').getAttribute('aria-selected'), 'true'); assert.equal(await card('b2').count(), 0, 'abre só com os ativos');
      assert.equal(await card('b5').count(), 0, 'livro sem meta fica fora');
      assert.match(await card('b1').textContent(), /O peregrino[\s\S]*Livro todo[\s\S]*67%[\s\S]*4 de 6 capítulos/);
      assert.match(await card('b4').textContent(), /Atrasada[\s\S]*Páginas 1–150[\s\S]*60%/);
      assert.match(await card('b6').textContent(), /Informe o total de capítulos/);
      await page.mouse.move(2, 2); await shot('planos');
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth && [...document.querySelectorAll('.rp-plan-card')].every(node => node.scrollWidth <= node.clientWidth + 1)), 'nada corta nem rola para o lado');

      // Marcar pelo cartão grava no livro e toca o plim; a meta cumprida vai para Concluídos.
      const mark = card('b1').locator('[data-rp-goal-action="mark"]');
      assert.equal(await mark.textContent(), 'Marcar cap. 5'); await mark.click();
      assert.equal((await stored('b1')).readChapters, '1–5'); await page.waitForFunction(() => window.tones > 0);
      await mark.click(); assert.equal((await stored('b1')).readChapters, '1–6'); assert.equal(await card('b1').count(), 0, 'concluída sai dos ativos');
      const tones = await page.evaluate(() => window.tones); await page.locator('[data-rp-mark-next="p1"]').click(); await page.waitForFunction(before => window.tones > before, tones);
      assert.equal(await count('done'), '2'); await page.locator('[data-rp-list-filter="done"]').click();
      assert.equal(await card('b1').count(), 1); assert.equal(await card('b4').count(), 0); await page.locator('[data-rp-list-filter="all"]').click();
      assert.equal((await page.evaluate(() => JSON.parse(localStorage.getItem('canvas-biblico-reading-plans-v1')))).length, 1, 'nada é copiado para os planos');

      // Informar o total e remover a meta sem sair da tela.
      const dialog = page.locator('.bs-goal-dialog');
      await card('b6').getByRole('button', {name: 'Informar total'}).click(); await dialog.locator('[data-goal-total]').fill('10'); await dialog.locator('[type="submit"]').click(); await dialog.waitFor({state: 'detached'});
      assert.match(await card('b6').textContent(), /0 de 10 capítulos/);
      // Total de páginas em meta por capítulos: o ritmo passa a ser em páginas.
      await card('b6').getByRole('button', {name: 'Editar meta de'}).click(); await dialog.locator('[data-goal-scope="parts"]').click(); assert.ok(await dialog.locator('[data-goal-pages]').isVisible());
      await dialog.locator('[data-reading-from]').fill('1'); await dialog.locator('[data-reading-to]').fill('7'); await dialog.locator('[data-reading-add]').click();
      await dialog.locator('[data-goal-pages]').fill('140'); assert.equal(await dialog.locator('[data-goal-preview]').textContent(), 'Faltam 7 capítulos (140 páginas) em 32 dias: cerca de 5 páginas por dia.');
      await shot('janela-paginas'); await dialog.locator('[type="submit"]').click(); await dialog.waitFor({state: 'detached'});
      assert.equal((await stored('b6')).readingGoal.pageTotal, 140); assert.match(await card('b6').textContent(), /0 de 7 capítulos · 140 páginas[\s\S]*Cerca de 5 páginas por dia/);
      await page.mouse.move(2, 2); await shot('planos-paginas');
      await card('b6').locator('[data-rp-goal-action="mark"]').click();
      await card('b6').getByRole('button', {name: 'Editar meta de'}).click(); assert.equal(await dialog.locator('[data-goal-pages]').inputValue(), '140'); assert.match(await dialog.locator('[data-goal-preview]').textContent(), /^Faltam 6 capítulos \(cerca de 120 páginas\)/);
      await dialog.locator('[data-goal-unit="pages"], [data-reading-unit="pages"]').last().click(); assert.ok(await dialog.locator('[data-goal-pages]').isHidden(), 'meta por páginas não pede o total de novo'); await dialog.locator('[data-goal-cancel]').first().click();
      await card('b6').getByRole('button', {name: 'Editar meta de'}).click(); await dialog.locator('[data-goal-remove]').click(); await card('b6').waitFor({state: 'detached'});

      // Por página, o cartão leva à ficha; "Começar a ler" muda o status. Voltar retorna aos planos.
      await card('b4').getByRole('button', {name: 'Registrar páginas'}).click(); await page.locator('[data-bs-goal-host]').waitFor();
      assert.ok(await page.locator('#reading-plans-screen').isHidden()); assert.match(await page.locator('.bs-hero-info h1').textContent(), /Cristianismo/);
      await page.waitForTimeout(300); await page.goBack(); await card('b3').waitFor();
      await card('b3').getByRole('button', {name: 'Começar a ler'}).click(); await page.locator('[data-bs-reading-host]').waitFor(); assert.equal((await stored('b3')).status, 'reading');
      assert.deepEqual(errors, []); await context.close(); console.log(`Metas de livros nos planos: ${device} ok`);
    }
  } finally { await browser.close(); server.close(); }
})().catch(error => { console.error(error); process.exit(1); });
