// Tabelas em markdown e texto justificado nos editores, no computador e no celular.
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
const at = '2026-01-02T00:00:00.000Z', NOTES = 'canvas-biblico-scripture-notes-v1', BOOKS = 'canvas-biblico-bookshelf-v1', LIBRARY = 'canvas-biblico-sermon-library-v1', JOURNAL = 'canvas-biblico-prayer-journal-v1';
const content = {breaks: [], marks: {}, chapterNote: 'Primeira linha\n\n2 * 3 * 4 e nome_de_arquivo', notes: {5: [{start: 0, end: 5, text: 'Água lembra **Ezequiel 36**'}]}};
const notes = {'offline:nvi:jo:3': {...content, selected: [], studyNotebooks: [{id: 'n1', name: 'Evangelho de João', content}], activeStudyNotebookId: 'n1'}};
const books = [{id: 'b1', title: 'O peregrino', author: 'John Bunyan', status: 'reading', typedNotes: 'Texto antigo', createdAt: at, updatedAt: at}];
const sermon = {id: 's1', title: 'A esperança viva', createdAt: at, updatedAt: at, data: {lastWorkspaceTab: 'esboco', sermonOutlineText: 'Começo', sermonOutlineHtml: '<p>Começo</p>'}};
const verses = Array.from({length: 21}, (_, index) => ({number: index + 1, text: `Texto do versículo ${index + 1} para o teste.`}));
const bible = {id: 'nvi', name: 'NVI', abbreviation: 'NVI', books: [{id: 'jo', name: 'João', chapters: Array.from({length: 21}, (_, index) => ({number: index + 1, verses}))}]};
(async () => {
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const base = 'http://127.0.0.1:' + server.address().port;
  const browser = await chromium.launch(process.env.CHROME_PATH ? {executablePath: process.env.CHROME_PATH} : {});
  try {
    await Promise.all([['computador', {width: 1280, height: 800}, 'light'], ['celular', {width: 390, height: 844}, 'dark']].map(async ([device, viewport, theme]) => {
      const mobile = device === 'celular', context = await browser.newContext({serviceWorkers: 'block', locale: 'pt-BR', viewport, deviceScaleFactor: shots ? 2 : 1, hasTouch: mobile, isMobile: mobile});
      let rows = [[BOOKS, books], [NOTES, notes], [LIBRARY, [sermon]]].map(([storage_key, value]) => ({storage_key, value: JSON.stringify(value)})).concat({storage_key: 'canvas-biblico-theme', value: theme});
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
      const page = await context.newPage(), errors = []; page.setDefaultTimeout(10000); page.on('pageerror', error => errors.push(error.message));
      const shot = async name => shots ? (await page.waitForTimeout(400), await page.screenshot({path: path.join(shots, `${device}-${name}.png`)})) : null;
      const stored = key => page.evaluate(name => JSON.parse(localStorage.getItem(name)), key);
      const until = async (read, wanted) => { let value; for (let i = 0; i < 40; i++) { value = await read(); if (value === wanted) return; await page.waitForTimeout(100); } assert.equal(value, wanted); };
      const keys = async (...list) => { for (const item of list) if (item.startsWith('!')) await page.keyboard.press(item.slice(1)); else await page.keyboard.type(item); };
      // Teclado de celular: as letras chegam por composição e o texto só é confirmado no fim.
      const session = await context.newCDPSession(page), compose = async text => { for (let end = 1; end <= text.length; end++) await session.send('Input.imeSetComposition', {text: text.slice(0, end), selectionStart: end, selectionEnd: end}); await session.send('Input.insertText', {text}); await page.waitForTimeout(60); };
      const go = target => page.evaluate(name => document.querySelector(`.brand-nav-wrap [data-nav-target="${name}"]`).click(), target);
      const search = async text => { await page.evaluate(() => document.querySelector('[data-quick-search-open]').click()); await page.locator('#quick-search-dialog input').fill(text); };
      await page.goto(base + '/'); await page.locator('#home-screen').waitFor({state: 'visible'});
      await page.evaluate(bible => new Promise((resolve, reject) => { const open = indexedDB.open('teleios-offline-bibles-v1', 1); open.onupgradeneeded = () => open.result.createObjectStore('bibles', {keyPath: 'id'}); open.onerror = () => reject(open.error); open.onsuccess = () => { const tx = open.result.transaction('bibles', 'readwrite'); tx.objectStore('bibles').put(bible); tx.oncomplete = () => { open.result.close(); resolve(); }; }; }), bible);
      await page.reload(); await page.locator('#home-screen').waitFor({state: 'visible'}); await page.locator('#app-splash').waitFor({state: 'hidden'});

      // Estante: a tabela digitada em markdown aparece montada e volta a ser markdown ao guardar.
      const tools = page.locator('.table-tools'), tap = target => mobile ? target.tap() : target.click();
      await go('books'); await page.locator('[data-bs-open-book="b1"]').first().click(); await page.locator('[data-bs-tab="notes"]').click();
      const typed = () => stored(BOOKS).then(list => list[0].typedNotes), sheet = page.locator('[data-bs-note-general] + .md-surface');
      await sheet.press('Control+End'); await keys('!Enter', '| Texto | Tema |', '!Enter', '| --- | --: |', '!Enter');
      await until(typed, 'Texto antigo\n| Texto | Tema |\n| --- | ---: |\n|  |  |\n');
      await keys('Jo 3', '!Tab', '**novo** nascimento', '!Tab', 'a|b', '!Shift+Tab', '!End', '!Backspace');
      await until(typed, 'Texto antigo\n| Texto | Tema |\n| --- | ---: |\n| Jo 3 | **novo** nasciment |\n| a\\|b |  |\n');
      assert.equal(await sheet.locator('td').nth(1).evaluate(node => getComputedStyle(node).textAlign), 'right');
      await keys('# '); assert.equal(await sheet.locator('h1').count(), 0); await keys('!Backspace', '!Backspace', 'o');
      await tools.waitFor(); await tap(tools.locator('[data-table-tool="column"]')); await keys('x');
      await until(typed, 'Texto antigo\n| Texto | Tema |  |\n| --- | ---: | --- |\n| Jo 3 | **novo** nascimento | x |\n| a\\|b |  |  |\n'); await shot('tabela-estante');
      await tap(tools.locator('[data-table-tool="no-column"]')); await tap(tools.locator('[data-table-tool="no-row"]')); await until(typed, 'Texto antigo\n| Texto | Tema |\n| --- | ---: |\n| a\\|b |  |\n');
      await keys('!Control+z'); await until(typed, 'Texto antigo\n| Texto | Tema |\n| --- | ---: |\n| Jo 3 | **novo** nascimento |\n| a\\|b |  |\n');
      // Enter desce, cria uma linha no fim e, com ela vazia, sai da tabela.
      await sheet.locator('td').nth(2).click(); await keys('!Enter', 'fim', '!Enter', '!Enter', 'depois');
      await until(typed, 'Texto antigo\n| Texto | Tema |\n| --- | ---: |\n| Jo 3 | **novo** nascimento |\n| a\\|b |  |\n| fim |  |\ndepois');
      await keys('!Home', '!Backspace', 'z'); await until(async () => (await typed()).split('\n').slice(-2).join('/'), '| fim | z |/depois');
      // Reabrir mostra a mesma tabela, e escrever nela mantém o cursor na célula.
      const box = page.locator('[data-bs-field-box="general"]'); await box.locator('[data-bs-field-mode="handwriting"]').click(); await box.locator('[data-bs-field-mode="text"]').click();
      assert.equal(await sheet.locator('tr').count(), 4); assert.equal(await tools.isVisible(), false);
      const field = page.locator('[data-bs-note-general]'), where = async part => { const at = (await typed()).indexOf(part) + part.length; await field.evaluate((node, at) => { node.focus(); node.setSelectionRange(at, at); }, at); return [await field.evaluate(node => node.selectionStart), at]; };
      for (const part of ['Texto', 'Tema', 'nasc', 'fim', 'depo']) { const [now, wanted] = await where(part); assert.equal(now, wanted, part); }
      // Barra de ferramentas e planilha.
      await keys('!Control+a', '!Delete', 'antes'); if (mobile) await box.locator('.mobile-cat-trigger', {hasText: 'Blocos'}).tap(); await tap(box.locator('button[aria-label="Inserir tabela"]')); await keys('A', '!Tab', 'B');
      await until(typed, 'antes\n| A | B |  |\n| --- | --- | --- |\n|  |  |  |\n|  |  |  |\n');
      await tap(tools.locator('[data-table-tool="remove"]')); await until(async () => (await typed()).trim(), 'antes');
      await keys('!Control+a', '!Delete'); await sheet.evaluate(node => { const data = new DataTransfer(); data.setData('text/plain', 'Livro\tCapítulos\r\nJoão\t21\r\n'); data.setData('text/html', '<table><tr><td>Livro</td></tr></table>'); node.dispatchEvent(new ClipboardEvent('paste', {clipboardData: data, bubbles: true, cancelable: true})); });
      await until(async () => (await typed()).trim(), '| Livro | Capítulos |\n| --- | --- |\n| João | 21 |');

      // Justificar vale para todos os campos digitados, sem mudar o texto guardado, e continua ligado ao reabrir.
      const before = await typed(), aligned = target => target.evaluate(node => getComputedStyle(node).textAlign);
      assert.notEqual(await aligned(sheet), 'justify'); await tap(page.locator('.bs-notes > .text-size-bar [data-text-justify]')); assert.equal(await aligned(sheet), 'justify'); assert.equal(await typed(), before); await shot('justificado-estante');
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));

      // Anotação do capítulo: a tabela não atrapalha as referências nem as outras linhas.
      await search('primeira linha'); await page.locator('.quick-search-option').first().click();
      const editor = page.locator('.chapter-annotation-sidebar:visible [data-chapter-note-editor]'); await editor.waitFor(); assert.equal(await aligned(editor), 'justify');
      const chapter = () => stored(NOTES).then(all => all['offline:nvi:jo:3'].chapterNote);
      await editor.click(); await editor.press('Control+End'); await page.keyboard.press('Enter');
      if (mobile) { await compose('| Texto | Tema |'); await page.keyboard.press('Enter'); await compose('| --- | --- |'); await page.keyboard.press('Enter'); await compose('Ez 36:25'); await page.keyboard.press('Tab'); await compose('água'); } else await keys('| Texto | Tema |', '!Enter', '| --- | --- |', '!Enter', 'Ez 36:25 ', '!Tab', 'água');
      await until(async () => (await chapter()).trimEnd(), 'Primeira linha\n\n2 * 3 * 4 e nome_de_arquivo\n| Texto | Tema |\n| --- | --- |\n| Ez 36:25 | água |'); await shot('tabela-biblia');
      await page.locator('.chapter-annotation-sidebar:visible [data-note-close]').click();

      // Esboço: tabela e parágrafo justificado ficam guardados e aparecem no modo púlpito.
      await go('sermons'); await page.locator('[data-open-sermon="s1"]:visible').first().click();
      const outline = page.locator('#pulpit-reading'), bar = page.locator('.sermon-stage .pulpit-editor-toolbar, .dock-pane-bar .pulpit-editor-toolbar').first(), html = () => stored(LIBRARY).then(list => list[0].data.sermonOutlineHtml); await outline.waitFor({state: 'visible'});
      const press = async (group, name) => { if (mobile) await bar.locator('.mobile-cat-trigger', {hasText: group}).tap(); await tap(bar.locator(`button[aria-label="${name}"]`)); };
      await outline.click(); await outline.press('Control+End'); await press('Alinhar', 'Justificar'); await until(html, '<p style="text-align: justify;">Começo</p>');
      await press('Alinhar', 'Justificar'); await until(async () => /justify/.test(await html()), false);
      await press('Blocos', 'Inserir tabela'); await keys('Ponto', '!Tab', 'Texto', '!Enter', 'Jo 3'); await shot('tabela-esboco');
      await until(async () => (await html()).replace(/ style="[^"]*"/g, '').match(/<table>.*<\/table>/)?.[0], '<table><tbody><tr><th>Ponto</th><th>Texto</th><th><br></th></tr><tr><td><br></td><td>Jo 3</td><td><br></td></tr><tr><td><br></td><td><br></td><td><br></td></tr></tbody></table>');
      await page.locator('[data-workspace-tab="pulpito"]:visible, [role="tab"]:visible:has-text("Púlpito"), button:visible:text-is("Púlpito")').first().click(); await page.locator('.sermon-viewer-content table').waitFor(); assert.equal(await page.locator('.sermon-viewer-content th').first().innerText(), 'Ponto'); await shot('tabela-pulpito');

      // Nota do caderno: a folha guarda a tabela, e a pauta continua certa.
      await go('notebooks'); await page.locator('[data-nb-open]').first().click(); await page.locator('[data-nb-act="new-note"]').first().click();
      const note = page.locator('[data-nb-note-text]'), noteBar = page.locator('.nb-note-body .pulpit-editor-toolbar'); await note.click(); await keys('Antes', '!Enter', '| Dia | Leitura |', '!Enter', '|-|-|', '!Enter', 'seg', '!Tab', 'Jo 1'); await shot('tabela-caderno');
      assert.equal(await note.locator('td').first().innerText(), 'seg'); assert.equal(await note.evaluate(node => node.querySelector('tr').getBoundingClientRect().height / node.currentCSSZoom), 32);
      assert.ok(await noteBar.evaluate(node => node.scrollWidth <= node.clientWidth), 'a barra da nota cabe sem rolar');
      await note.locator('p').first().click(); if (mobile) await noteBar.locator('.mobile-cat-trigger', {hasText: 'Alinhar'}).tap(); await tap(noteBar.locator('button[aria-label="Justificar"]'));
      await until(() => page.evaluate(() => Object.values(localStorage).some(value => value.includes('Leitura') && value.includes('<table>') && value.includes('text-align: justify'))), true);
      assert.deepEqual(errors, []); await context.close(); console.log(`PASS (${device}): tabelas e texto justificado`);
    }));
  } finally { await browser.close(); server.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; server.close(); });
