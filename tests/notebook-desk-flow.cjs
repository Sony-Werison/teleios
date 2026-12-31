// Biblioteca de cadernos: mesa com capas, notas livres, lista, tabela, histórico, busca e celular. Nomes fictícios.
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
const at = '2026-01-02T00:00:00.000Z', NOTES = 'canvas-biblico-scripture-notes-v1', PAGES = 'canvas-biblico-notebook-pages-v1';
const profile = (id, name, content) => ({id, name, content: {breaks: [], marks: {}, notes: {}, chapterNote: '', updatedAt: at, ...content}});
const chapterOf = (...studyNotebooks) => ({...studyNotebooks[0].content, selected: [], studyNotebooks, activeStudyNotebookId: studyNotebooks[0].id});
const notes = {'offline:nvi:jo:3': chapterOf(profile('n1', 'Devocional', {chapterNote: 'Nicodemos veio de noite'}), profile('n2', 'Evangelho de João', {chapterNote: 'O novo nascimento'}))};
const verses = Array.from({length: 21}, (_, index) => ({number: index + 1, text: `Texto do versículo ${index + 1} para o teste.`}));
const bible = {id: 'nvi', name: 'NVI', abbreviation: 'NVI', books: [{id: 'jo', name: 'João', chapters: Array.from({length: 21}, (_, index) => ({number: index + 1, verses}))}]};
const PHOTO = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
async function run(browser, base, device, viewport, theme, reducedMotion) {
  const mobile = device !== 'computador', context = await browser.newContext({serviceWorkers: 'block', locale: 'pt-BR', viewport, deviceScaleFactor: shots ? 2 : 1, hasTouch: mobile, isMobile: mobile, reducedMotion});
  let rows = [{storage_key: NOTES, value: JSON.stringify(notes)}, {storage_key: 'canvas-biblico-theme', value: theme}];
  await context.route('**/*', route => {
    const request = route.request(), url = request.url();
    if (url.startsWith(base)) return url.includes('/bibles/') ? route.fulfill({json: bible}) : route.continue();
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
  const stored = () => page.evaluate(key => JSON.parse(localStorage.getItem(key) || '[]'), PAGES);
  const books = page.locator('.notebook-library-screen [data-nb-open]'), dialog = page.locator('.nb-dialog');
  const menu = async (name, action) => { await page.locator(`[data-nb-menu="${name}"]`).click(); await page.locator(`.nb-menu [data-nb-act="${action}"]`).click(); };
  const confirm = () => page.locator('#app-confirm-dialog button[value="confirm"]').click();
  const fits = async where => assert.ok(await page.evaluate(() => { const main = document.querySelector('.notebook-library-screen'); return main.scrollWidth <= main.clientWidth + 1; }), `${device}: sem rolagem lateral em ${where}`);
  const open = () => page.evaluate(() => document.querySelector('[data-nav-target="notebooks"], [data-home-target="notebooks"]').click());
  await page.goto(base + '/'); await page.locator('#home-screen').waitFor({state: 'visible'}); await open();

  // A mesa é a tela inicial, com um caderno por capa
  await page.locator('.nb-desk').waitFor(); assert.equal(await page.locator('[data-nb-view="desk"]').getAttribute('aria-pressed'), 'true');
  assert.deepEqual((await books.evaluateAll(list => list.map(node => node.dataset.nbOpen))).sort(), ['Devocional', 'Evangelho de João']); await fits('mesa'); await shot('1-mesa');

  // Criar com capa: nome repetido é recusado, foto entra e sai
  await page.locator('[data-notebook-manage="create"]').first().click(); const field = dialog.locator('[name=name]');
  await field.fill('devocional'); await dialog.locator('[type=submit]').click(); await dialog.locator('[data-nb-error]').waitFor({state: 'visible'});
  await field.fill('Caderno de campo'); await dialog.locator('[name=style][value=espiral]').check({force: true}); await dialog.locator('[name=color][value=terracota]').check({force: true}); await dialog.locator('[name=symbol][value=folha]').check({force: true});
  await dialog.locator('[data-nb-photo]').setInputFiles({name: 'capa.png', mimeType: 'image/png', buffer: PHOTO}); await dialog.locator('[data-nb-photo-remove]').waitFor({state: 'visible'}); await dialog.locator('[data-nb-photo-remove]').click();
  await shot('2-criar'); await dialog.locator('[type=submit]').click(); await dialog.waitFor({state: 'hidden'});
  await page.locator('[data-nb-open="Caderno de campo"]').first().waitFor();
  const made = (await stored()).find(item => item.kind === 'cover'); assert.deepEqual([made.notebook, made.style, made.color, made.symbol, made.image], ['Caderno de campo', 'espiral', 'terracota', 'folha', '']);

  // Abrir, escrever uma nota livre e voltar
  await page.locator('[data-nb-open="Caderno de campo"]').first().click(); await page.locator('.nb-spread').waitFor();
  await page.locator('[data-nb-act="new-note"]').first().click(); await page.locator('[data-nb-note-title]').fill('Visita à família'); await page.locator('[data-nb-note-text]').fill('Ouvir antes de falar.\nLevar o hinário.');
  await page.waitForFunction(key => localStorage.getItem(key).includes('Levar o hinário'), PAGES); await shot('3-nota'); await fits('nota');
  await page.locator('[data-nb-back]').click(); await page.locator('.nb-spread [data-nb-note]').waitFor(); assert.equal(await page.locator('.nb-spread [data-nb-note]').count(), 1); await shot('4-caderno'); await fits('caderno');
  // Uma nota aberta e deixada vazia não fica
  await page.locator('[data-nb-act="new-note"]').first().click(); await page.locator('[data-nb-note-title]').waitFor(); await page.locator('[data-nb-back]').click(); await page.locator('.nb-spread').waitFor(); assert.equal((await stored()).filter(item => item.kind === 'note').length, 1);
  // Manuscrito
  await page.locator('[data-nb-act="new-note"]').first().click(); await page.locator('[data-nb-note-title]').fill('Desenho'); await page.locator('[data-nb-mode="handwriting"]').click();
  await page.locator('.notebook-library-screen canvas').first().evaluate(node => { const box = node.getBoundingClientRect(), fire = (type, x) => node.dispatchEvent(new PointerEvent(type, {bubbles: true, cancelable: true, pointerId: 4, pointerType: 'pen', pressure: 0.5, button: 0, buttons: type === 'pointerup' ? 0 : 1, clientX: box.left + x, clientY: box.top + 60})); fire('pointerdown', 40); for (let x = 50; x < 160; x += 10) fire('pointermove', x); fire('pointerup', 160); });
  await page.waitForFunction(key => JSON.parse(localStorage.getItem(key)).some(item => item.title === 'Desenho' && item.handwriting), PAGES); await shot('5-manuscrito');
  await page.locator('[data-nb-mode="text"]').click(); await page.locator('[data-nb-note-text]').waitFor(); await page.locator('[data-nb-back]').click(); await page.locator('.nb-spread').waitFor();
  assert.ok((await stored()).find(item => item.title === 'Desenho').handwriting, 'trocar para texto não apaga o desenho');

  // Capítulos continuam no caderno, e o histórico volta passo a passo
  await page.locator('[data-nb-back]').click(); await page.locator('.nb-desk').waitFor();
  await page.locator('[data-nb-open="Devocional"]').first().click(); await page.locator('.nb-spread [data-notebook-library-entry]', {hasText: 'João 3'}).waitFor();
  await page.goBack(); await page.locator('.nb-desk').waitFor(); await page.goForward(); await page.locator('.nb-spread').waitFor(); await page.goBack(); await page.locator('.nb-desk').waitFor();

  // Renomear leva as notas; duplicar copia; excluir pede confirmação
  await menu('Caderno de campo', 'edit'); await field.fill('Visitas'); await dialog.locator('[type=submit]').click(); await dialog.waitFor({state: 'hidden'}); await page.locator('[data-nb-open="Visitas"]').first().waitFor();
  assert.ok((await stored()).filter(item => item.kind === 'note').every(item => item.notebook === 'Visitas')); assert.equal((await stored()).find(item => item.kind === 'cover').color, 'terracota');
  await menu('Visitas', 'duplicate'); assert.equal(await field.inputValue(), 'Visitas (cópia)'); await dialog.locator('[type=submit]').click(); await page.locator('[data-nb-open="Visitas (cópia)"]').first().waitFor(); assert.equal((await stored()).filter(item => item.kind === 'note').length, 4);
  await menu('Visitas (cópia)', 'delete'); await confirm(); await page.locator('[data-nb-open="Visitas (cópia)"]').first().waitFor({state: 'detached'}); assert.equal((await stored()).filter(item => item.kind === 'note').length, 2);

  // Lista, tabela e busca
  await page.locator('[data-nb-view="cards"]').click(); assert.equal(await page.locator('.bs-grid [data-nb-open="Visitas"]').count() > 0, true); await fits('lista'); await shot('6-lista');
  await page.locator('[data-nb-view="table"]').click(); await page.locator('.study-notebook-library-list button', {hasText: 'João 3'}).first().waitFor(); await page.locator('.study-notebook-library-list button', {hasText: 'Visita à família'}).waitFor(); await fits('tabela'); await shot('7-tabela');
  await page.locator('[data-notebook-library-select]').selectOption({label: 'Devocional'}); assert.equal(await page.locator('.study-notebook-library-list button', {hasText: 'Visita à família'}).count(), 0);
  await page.locator('[data-nb-view="desk"]').click(); await page.locator('[data-notebook-search]').fill('hinário'); await page.waitForFunction(() => { const list = [...document.querySelectorAll('.notebook-library-screen [data-nb-open]')].map(node => node.dataset.nbOpen); return list.length && list.every(name => name === 'Visitas'); });

  // A busca rápida abre a nota, e o modo escolhido e as notas ficam depois de recarregar
  await page.evaluate(() => document.querySelector('[data-quick-search-open]').click()); await page.locator('#quick-search-dialog input').fill('levar o hinario'); await page.locator('.quick-search-option', {hasText: 'Visita à família'}).first().click();
  await page.waitForFunction(() => document.querySelector('[data-nb-note-text]')?.textContent.includes('Levar o hinário'));
  await page.locator('[data-nb-act="delete-note"]').click(); await confirm(); await page.locator('.nb-spread').waitFor(); assert.ok(!(await stored()).some(item => item.title === 'Visita à família'));
  await page.evaluate(() => document.querySelector('[data-nb-back]').click()); await page.locator('[data-nb-view="cards"]').click(); await page.waitForTimeout(1500);
  assert.ok(rows.some(row => row.value?.includes('Desenho')), 'a nota vai para a conta');
  await page.reload(); await page.locator('#home-screen, .notebook-library-screen').first().waitFor(); await open(); await page.locator('.notebook-library-screen .bs-grid').waitFor();
  assert.ok((await stored()).some(item => item.title === 'Desenho')); assert.deepEqual(errors, []);
  await context.close();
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
    console.log('PASS: mesa, capas, notas livres, lista, tabela, histórico e busca no computador, no tablet e no celular');
  } finally { await browser.close(); server.closeAllConnections(); server.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
