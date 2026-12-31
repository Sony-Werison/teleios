// Caderno aberto em páginas, pastas e subpastas, e cadernos fora do seletor da Bíblia. Nomes fictícios.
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
const {installBible} = require('./support/install-bible.cjs');
const at = '2026-01-02T00:00:00.000Z', FOLDERS = 'canvas-biblico-notebook-folders-v1';
const profile = (id, name, chapterNote) => ({id, name, content: {breaks: [], marks: {}, notes: {}, chapterNote, updatedAt: at}});
const chapterOf = one => ({...one.content, selected: [], studyNotebooks: [one], activeStudyNotebookId: one.id});
const notes = {'offline:acf:jo:3': chapterOf(profile('d', 'Devocional', 'Novo nascimento'))};
for (const [book, count] of [['gn', 50], ['ex', 40], ['sl', 60]]) for (let chapter = 1; chapter <= count; chapter++) notes[`offline:acf:${book}:${chapter}`] = chapterOf(profile('d', 'Devocional', 'Anotação'));
const pages = Array.from({length: 13}, (_, index) => ({id: `n${index}`, kind: 'note', notebook: 'Ideias', title: `Ideia ${index}`, text: 'Texto da nota. '.repeat(index + 1), createdAt: at, updatedAt: at}));
async function run(browser, base, device, viewport, theme, reducedMotion) {
  const mobile = device !== 'computador', context = await browser.newContext({serviceWorkers: 'block', locale: 'pt-BR', viewport, deviceScaleFactor: shots ? 2 : 1, hasTouch: mobile, isMobile: mobile, reducedMotion});
  let rows = Object.entries({'canvas-biblico-scripture-notes-v1': notes, 'canvas-biblico-notebook-pages-v1': pages, 'canvas-biblico-notebook-catalog-v1': ['Devocional', 'Ideias', 'Romanos', 'Salmos']}).map(([storage_key, value]) => ({storage_key, value: JSON.stringify(value)})).concat({storage_key: 'canvas-biblico-theme', value: theme});
  await context.route('**/*', route => {
    const request = route.request(), url = request.url();
    if (url.endsWith('/instalar-biblia.html')) return route.fulfill({contentType: 'text/html', body: '<p>'});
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
  const shot = async name => shots ? (await page.waitForTimeout(400), await page.screenshot({path: path.join(shots, `${device}-${name}.png`)})) : null;
  const stored = () => page.evaluate(key => JSON.parse(localStorage.getItem(key) || '[]'), FOLDERS), small = page.locator('.nb-small-dialog');
  const names = () => page.evaluate(() => [...document.querySelectorAll('[data-nb-stage] [data-nb-open]')].map(node => node.dataset.nbOpen).sort());
  const folder = name => page.locator('.nb-folder[data-nb-folder]', {hasText: name});
  const menu = async (name, action) => { await page.locator(`[data-nb-menu="${name}"]`).click(); await page.locator(`.nb-menu [data-nb-act="${action}"]`).click(); };
  const open = () => page.evaluate(() => document.querySelector('[data-nav-target="notebooks"], [data-home-target="notebooks"]').click());
  const newFolder = async name => { await page.locator('.nb-new-folder').click(); await small.locator('[name=folder]').fill(name); await small.locator('[type=submit]').click(); await folder(name).waitFor(); };
  const spread = () => page.evaluate(() => { const screen = document.querySelector('.notebook-library-screen'); return {scroll: screen.scrollHeight - screen.clientHeight, cut: [...document.querySelectorAll('.nb-spread > .nb-page')].some(node => node.scrollHeight > node.clientHeight + 1), lines: [...document.querySelectorAll('.nb-spread > .nb-page .nb-line-title')].map(node => node.textContent.trim())}; });
  await page.goto(base + '/instalar-biblia.html'); await installBible(page); await page.goto(base + '/'); await page.locator('#home-screen').waitFor({state: 'visible'}); await open(); await page.locator('.nb-desk').waitFor();

  // O caderno longo cabe na tela, e as páginas trazem todos os capítulos em ordem
  for (const [name, total] of [['Devocional', 151], ['Ideias', 13]]) {
    await page.locator(`[data-nb-open="${name}"]`).click(); await page.locator('.nb-spread .nb-line').first().waitFor(); await page.waitForTimeout(reducedMotion === 'reduce' ? 50 : 900); if (name === 'Devocional') await shot('1-caderno');
    const seen = [], next = page.locator('[data-nb-leaf="1"]');
    for (let count = 0; count < 60; count++) {
      const now = await spread(); assert.ok(now.scroll <= 1, `${device}: ${name} rola ${now.scroll}px`); assert.equal(now.cut, false, `${device}: linha cortada`); seen.push(...now.lines);
      if (!await next.isVisible() || await next.isDisabled()) break; await next.click();
    }
    assert.equal(seen.length, total, `${device}: ${name}`); assert.equal(new Set(seen).size, total);
    if (name === 'Devocional') {
      const select = page.locator('[data-nb-leaf-select]'), last = await select.inputValue(); assert.ok(Number(last) > 1);
      await page.locator('.nb-hero h1').click(); await page.keyboard.press('ArrowLeft'); assert.equal(await select.inputValue(), String(last - 1)); await shot('2-outra-pagina');
      await page.setViewportSize({...viewport, height: viewport.height - 120}); await page.waitForTimeout(300); assert.ok((await spread()).scroll <= 1, 'refaz as páginas quando a tela muda'); await page.setViewportSize(viewport); await page.waitForTimeout(300);
      await page.locator('[data-nb-inner-search]').fill('Êxodo 4'); await page.waitForFunction(() => document.querySelector('.nb-spread .nb-line-title')?.textContent.includes('Êxodo 4')); assert.equal(await page.locator('[data-nb-leafs]').isVisible(), false);
    }
    await page.locator('[data-nb-back]').click(); await page.locator('.nb-desk').waitFor();
  }

  // Ordem das notas: escolhida na lista, pelo menu, pelo teclado e arrastando
  const titles = () => page.locator('.nb-row .nb-line-title').allTextContents(), order = async () => (await stored()).find(item => item.notebook === 'Ideias'), grip = title => page.locator('.nb-row', {has: page.locator('.nb-line-title', {hasText: new RegExp(`^${title}$`)})}).locator('.nb-grip');
  const first = async list => { await page.waitForFunction(want => JSON.stringify([...document.querySelectorAll('.nb-spread .nb-row .nb-line-title')].slice(0, want.length).map(node => node.textContent)) === JSON.stringify(want), list).catch(async () => assert.deepEqual((await titles()).slice(0, list.length), list, device)); };
  await page.locator('[data-nb-open="Ideias"]').click(); await page.locator('.nb-row').first().waitFor(); await page.waitForTimeout(reducedMotion === 'reduce' ? 50 : 900);
  await page.locator('[data-nb-note-sort]').selectOption('title'); await first(['Ideia 0', 'Ideia 1', 'Ideia 2']); assert.equal((await order()).notesSort, 'title');
  await grip('Ideia 1').click(); await page.locator('.nb-menu [data-nb-note-move="start"]').click(); await first(['Ideia 1', 'Ideia 0', 'Ideia 2']); assert.equal(await page.locator('[data-nb-note-sort]').inputValue(), 'manual'); assert.equal((await order()).notesOrder.length, 13);
  await page.keyboard.press('ArrowDown'); await first(['Ideia 0', 'Ideia 1', 'Ideia 2']); assert.equal(await page.evaluate(() => document.activeElement.dataset.nbGrip), 'n1', 'o foco acompanha a nota');
  const drag = async (from, x, y, wait) => { const box = await from.boundingBox(); await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2); await page.mouse.down(); await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2 + 12, {steps: 3}); await page.mouse.move(x, y, {steps: 10}); if (wait) await page.locator(wait).waitFor(); await page.mouse.up(); await page.waitForFunction(() => !document.documentElement.classList.contains('is-drag-sorting')); };
  let row = await page.locator('.nb-row').nth(1).boundingBox(); await drag(grip('Ideia 0'), row.x + row.width - 20, row.y + row.height * 0.95); await first(['Ideia 1', 'Ideia 0', 'Ideia 2']); assert.equal(await page.locator('.nb-menu').count(), 0, 'soltar não abre o menu'); await shot('7-ordem');
  const arrow = await page.locator('[data-nb-leaf="1"]').boundingBox(); await drag(grip('Ideia 1'), arrow.x + arrow.width / 2, arrow.y + arrow.height / 2, '[data-nb-leaf].is-drop-into');
  await page.waitForFunction(() => document.querySelector('[data-nb-leaf-select]').value === '1'); assert.ok((await titles()).includes('Ideia 1'), 'a nota foi para a página seguinte');
  await page.locator('[data-nb-back]').click(); await page.locator('.nb-desk').waitFor(); await page.locator('[data-nb-open="Ideias"]').click(); await first(['Ideia 0', 'Ideia 2']); await page.locator('[data-nb-note-sort]').selectOption('recent'); assert.equal(await page.locator('[data-nb-note-sort]').inputValue(), 'recent'); await page.locator('[data-nb-back]').click(); await page.locator('.nb-desk').waitFor();

  // Pastas e subpastas
  await newFolder('Estudos'); await menu('Romanos', 'move'); await small.locator('label', {hasText: 'Estudos'}).click(); await small.locator('[type=submit]').click(); await page.waitForFunction(() => !document.querySelector('[data-nb-open="Romanos"]')); await shot('3-mesa-com-pasta');
  await page.locator('[data-nb-folder-menu]').click(); await page.locator('.nb-menu [data-nb-folder-act="rename"]').click();
  for (const label of ['Couro', 'Roxo', 'Cruz']) await small.locator(`input[aria-label="${label}"]`).check(); await small.locator('.nb-folder-art.is-couro .nb-folder-symbol').waitFor(); await shot('8-personalizar'); await small.locator('[type=submit]').click(); await page.locator('.nb-folder-item .nb-folder-art.is-couro .nb-folder-symbol').waitFor();
  { const {name, style, color, symbol} = (await stored()).find(item => item.kind === 'folder'); assert.deepEqual({name, style, color, symbol}, {name: 'Estudos', style: 'couro', color: 'roxo', symbol: 'cruz'}); }
  await folder('Estudos').click(); await page.locator('.nb-crumbs strong', {hasText: 'Estudos'}).waitFor(); assert.deepEqual(await names(), ['Romanos']);
  await newFolder('Antigo Testamento'); await page.locator('[data-notebook-manage="create"]').last().click(); await page.locator('.nb-dialog [name=name]').fill('Profetas'); await page.locator('.nb-dialog [name=bible]').uncheck(); await page.locator('.nb-dialog [type=submit]').click(); await page.locator('[data-nb-open="Profetas"]').waitFor(); await page.waitForTimeout(reducedMotion === 'reduce' ? 50 : 1000);
  assert.deepEqual(await names(), ['Profetas', 'Romanos'], 'o caderno novo nasce na pasta aberta');
  if (mobile) { await menu('Profetas', 'move'); await small.locator('label', {hasText: 'Antigo Testamento'}).click(); await small.locator('[type=submit]').click(); }
  else { const from = await page.locator('[data-nb-open="Profetas"]').boundingBox(), to = await folder('Antigo Testamento').boundingBox(); await page.mouse.move(from.x + 60, from.y + 60); await page.mouse.down(); await page.mouse.move(from.x + 40, from.y + 70, {steps: 4}); await page.mouse.move(to.x + 60, to.y + 90, {steps: 12}); await page.locator('.nb-folder-item.is-drop-into').waitFor(); await page.mouse.up(); }
  await page.waitForFunction(() => !document.querySelector('[data-nb-open="Profetas"]')); await shot('4-pasta');
  await folder('Antigo Testamento').click(); await page.locator('[data-nb-open="Profetas"]').waitFor(); assert.equal(await page.locator('.nb-crumbs button[data-nb-folder]').count(), 2);
  // O Voltar do navegador sobe do caderno para a subpasta, a pasta e a mesa
  await page.locator('[data-nb-open="Profetas"]').click(); await page.locator('.nb-spread').waitFor(); assert.equal(await page.locator('[data-notebook-manage="new-chapter"]').count(), 0, 'caderno só de notas não oferece capítulo');
  await page.goBack(); await page.locator('.nb-crumbs strong', {hasText: 'Antigo Testamento'}).waitFor(); await page.goBack(); await page.locator('.nb-crumbs strong', {hasText: 'Estudos'}).waitFor(); await page.goBack(); await page.waitForFunction(() => !document.querySelector('.nb-crumbs') && document.querySelector('.nb-desk'));
  // A busca encontra o que está nas pastas; Lista e Tabela respeitam a pasta aberta
  await page.locator('[data-notebook-search]').fill('profetas'); await page.locator('[data-nb-open="Profetas"]').waitFor(); await page.locator('[data-notebook-search]').fill('');
  await page.locator('[data-nb-view="cards"]').click(); await folder('Estudos').click(); assert.deepEqual(await names(), ['Romanos']); await shot('5-lista'); await page.locator('[data-nb-view="table"]').click(); assert.deepEqual(await page.locator('[data-notebook-library-select] option').allTextContents(), ['Todos', 'Profetas', 'Romanos']); await page.locator('[data-nb-view="desk"]').click();
  // Excluir a pasta devolve os cadernos, e a organização vai para a conta
  await page.locator('.nb-crumb-more').click(); await page.locator('.nb-menu [data-nb-folder-act="delete"]').click(); await page.locator('#app-confirm-dialog button[value="confirm"]').click(); await page.locator('.nb-crumbs').waitFor({state: 'detached'}); await page.locator('[data-nb-open="Romanos"]').waitFor(); assert.equal((await stored()).filter(item => item.kind === 'folder').length, 1); await folder('Antigo Testamento').waitFor();
  await page.waitForTimeout(1500); assert.ok(rows.find(row => row.storage_key === FOLDERS)?.value.includes('Antigo Testamento'));

  // Seletor da Bíblia: some quem foi tirado, menos no capítulo em que já tem anotação
  await menu('Salmos', 'bible'); assert.equal((await stored()).find(item => item.notebook === 'Salmos').bible, false);
  const offered = () => page.locator('#stage-bible-pane [data-reader-notebook-select] option').allTextContents(), chosen = text => page.waitForFunction(value => document.querySelector('#stage-bible-pane [data-reader-notebook-select]')?.selectedOptions[0]?.textContent === value, text);
  const chapter = async () => { await open(); await page.locator('[data-nb-open="Devocional"]').click(); await page.locator('[data-nb-inner-search]').fill('João 3'); await page.locator('.nb-spread .nb-line', {hasText: 'João 3'}).click(); await chosen('Devocional'); };
  await chapter(); assert.deepEqual((await offered()).sort(), ['Devocional', 'Gerenciar cadernos…', 'Ideias', 'Romanos']); await shot('6-seletor');
  await open(); await page.evaluate(() => { while (document.querySelector('.notebook-library-screen [data-nb-back]')) document.querySelector('.notebook-library-screen [data-nb-back]').click(); }); await menu('Devocional', 'bible'); await chapter();
  assert.ok((await offered()).includes('Devocional'), 'a anotação deste capítulo continua à vista');
  await page.locator('#stage-bible-pane #chapter-prev').evaluate(button => button.click()); await page.waitForFunction(() => document.querySelector('#passage-title').textContent.includes('2')); await page.waitForTimeout(300);
  assert.ok(!(await offered()).some(name => ['Devocional', 'Salmos', 'Profetas'].includes(name)), `${device}: ${await offered()}`);
  assert.deepEqual(errors, []); await context.close();
}
(async () => {
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const base = 'http://127.0.0.1:' + server.address().port;
  const browser = await chromium.launch(process.env.CHROME_PATH ? {executablePath: process.env.CHROME_PATH} : {});
  try {
    const all = await Promise.allSettled([
      run(browser, base, 'computador', {width: 1280, height: 900}, 'light', 'no-preference'),
      run(browser, base, 'tablet', {width: 800, height: 1280}, 'light', 'no-preference'),
      run(browser, base, 'celular', {width: 390, height: 844}, 'dark', 'reduce')
    ]);
    for (const result of all) if (result.status === 'rejected') throw result.reason;
    console.log('PASS: páginas do caderno, pastas, subpastas e seletor da Bíblia no computador, no tablet e no celular');
  } finally { await browser.close(); server.closeAllConnections(); server.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
