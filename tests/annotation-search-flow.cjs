// Busca rápida dentro das anotações de cadernos e livros: acha, mostra o trecho e abre na anotação.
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
const at = '2026-01-02T00:00:00.000Z', NOTES = 'canvas-biblico-scripture-notes-v1', PANE = 'canvas-biblico-independent-reader-v1:p2:x';
const profile = (id, name, content) => ({id, name, content: {breaks: [], marks: {}, notes: {}, chapterNote: '', ...content}});
const chapterOf = (...studyNotebooks) => ({...studyNotebooks[0].content, selected: [], studyNotebooks, activeStudyNotebookId: studyNotebooks[0].id});
const notes = {
  'offline:nvi:jo:3': chapterOf(
    profile('n1', 'Devocional', {chapterNote: 'Nicodemos veio de noite'}),
    profile('n2', 'Evangelho de João', {chapterNote: 'O novo nascimento é obra do Espírito', notes: {5: [{start: 0, end: 5, text: 'Água lembra Ezequiel 36'}, {start: 6, end: 9, text: 'Ver a regeneração em Tito'}]}})
  )
};
const pane = {tabs: [], activeId: '', cache: {'offline:nvi:jo:4': chapterOf(profile('n3', 'Evangelho de João', {chapterNote: 'A samaritana e a sede'}))}};
const book = (id, title, more) => ({id, title, author: 'Autor', status: 'read', createdAt: at, updatedAt: at, ...more});
const chapters = Array.from({length: 8}, (_, index) => ({id: `c${index}`, title: `Capítulo ${index + 1}`, argument: `Argumento ${index + 1}. ${'Texto do resumo. '.repeat(12)}`, sections: []}));
chapters[6].sections.push({id: 's1', name: 'Vale da humilhação', argument: 'Aqui Cristão enfrenta Apoliom com a couraça da justiça.'});
const books = [
  book('b1', 'O peregrino', {notes: 'Comprei no sebo', summary: {theme: 'A jornada da alma', thesis: '', chapters}}),
  ...Array.from({length: 8}, (_, index) => book(`m${index}`, `Livro ${index}`, {summary: {theme: 'Sobre santificação', thesis: '', chapters: []}}))
];
const verses = Array.from({length: 21}, (_, index) => ({number: index + 1, text: `Texto do versículo ${index + 1} para o teste.`}));
const bible = {id: 'nvi', name: 'NVI', abbreviation: 'NVI', books: [{id: 'jo', name: 'João', chapters: Array.from({length: 21}, (_, index) => ({number: index + 1, verses}))}]};
(async () => {
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const base = 'http://127.0.0.1:' + server.address().port;
  const browser = await chromium.launch(process.env.CHROME_PATH ? {executablePath: process.env.CHROME_PATH} : {});
  try {
    for (const [device, viewport, theme] of [['computador', {width: 1280, height: 800}, 'light'], ['celular', {width: 390, height: 844}, 'dark']]) {
      const mobile = device === 'celular', context = await browser.newContext({serviceWorkers: 'block', locale: 'pt-BR', viewport, deviceScaleFactor: shots ? 2 : 1, hasTouch: mobile, isMobile: mobile});
      let rows = [['canvas-biblico-bookshelf-v1', books], [NOTES, notes], [PANE, pane]].map(([storage_key, value]) => ({storage_key, value: JSON.stringify(value)})).concat({storage_key: 'canvas-biblico-theme', value: theme});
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
      const shot = async name => shots ? (await page.waitForTimeout(250), await page.screenshot({path: path.join(shots, `${device}-${name}.png`)})) : null;
      const search = async text => {
        await page.evaluate(() => document.querySelector('[data-quick-search-open]').click());
        await page.locator('#quick-search-dialog input').fill(text);
      };
      const options = page.locator('.quick-search-option'), close = () => page.keyboard.press('Escape');
      await page.goto(base + '/'); await page.locator('#home-screen').waitFor({state: 'visible'});
      await page.evaluate(bible => new Promise((resolve, reject) => { const open = indexedDB.open('teleios-offline-bibles-v1', 1); open.onupgradeneeded = () => open.result.createObjectStore('bibles', {keyPath: 'id'}); open.onerror = () => reject(open.error); open.onsuccess = () => { const tx = open.result.transaction('bibles', 'readwrite'); tx.objectStore('bibles').put(bible); tx.oncomplete = () => { open.result.close(); resolve(); }; }; }), bible);
      await page.reload(); await page.locator('#home-screen').waitFor({state: 'visible'}); await page.locator('#app-splash').waitFor({state: 'hidden'});

      await search('couraca justica');
      const row = options.filter({hasText: 'O peregrino'});
      assert.match(await row.innerText(), /Vale da humilhação.*couraça da justiça/s);
      assert.deepEqual(await row.locator('mark').allInnerTexts(), ['couraça', 'justiça']);
      await shot('busca-livro');
      await row.click();
      const field = page.locator('[data-bs-field-box="sec:c6:s1"]'); await field.waitFor();
      await page.waitForFunction(() => { const box = document.querySelector('[data-bs-field-box="sec:c6:s1"]').getBoundingClientRect(); return box.top >= 0 && box.bottom <= innerHeight; });
      await page.locator('.is-search-hit').waitFor(); await shot('livro-aberto');

      await search('sebo'); assert.match(await options.first().innerText(), /Observações.*Comprei no sebo/s); await close();
      await search('santificacao');
      const count = () => options.filter({hasText: 'Livro '}).count();
      assert.equal(await count(), 6); await options.filter({hasText: 'Mostrar mais 2'}).click();
      assert.equal(await count(), 8); assert.equal(await options.filter({hasText: 'Mostrar mais'}).count(), 0); await close();

      const sidebar = page.locator('.chapter-annotation-sidebar:visible');
      await search('regeneração');
      const note = options.filter({hasText: 'Evangelho de João'}); assert.match(await note.innerText(), /João 3.*v\. 5.*regeneração/s); await shot('busca-caderno');
      await note.click();
      const hit = sidebar.locator('.verse-annotation-item.is-highlighted'); await hit.waitFor();
      assert.match(await hit.innerText(), /Ver a regeneração em Tito/); assert.equal(await sidebar.locator('.verse-annotation-item').count(), 2); await shot('caderno-versiculo');

      // Com o painel já aberto, a nota do capítulo e a de outro caderno abrem do mesmo jeito.
      await search('de noite'); await options.filter({hasText: 'Devocional'}).click();
      await page.waitForFunction(() => /de noite/.test(document.querySelector('.chapter-annotation-sidebar:not([hidden]) [data-chapter-note-editor]')?.innerText));
      await search('obra do espirito'); await options.filter({hasText: 'Evangelho de João'}).click();
      await page.waitForFunction(() => /obra do Espírito/.test(document.querySelector('.chapter-annotation-sidebar:not([hidden]) [data-chapter-note-editor]')?.innerText)); await shot('caderno-capitulo');

      await search('samaritana'); await options.filter({hasText: 'João 4'}).click();
      await page.getByText('Esta anotação foi feita em outro painel de leitura.').waitFor();
      assert.deepEqual(errors, []); await context.close(); console.log(`PASS (${device}): busca nas anotações`);
    }
  } finally { await browser.close(); server.closeAllConnections(); server.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; server.close(); });
