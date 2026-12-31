// Markdown ao digitar: esboço, notas da Bíblia, Estante e oração. O texto guardado continua sendo texto simples com as marcas.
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
const books = [{id: 'b1', title: 'O peregrino', author: 'John Bunyan', status: 'reading', typedNotes: 'Texto antigo\n- um item', createdAt: at, updatedAt: at}];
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

      // Estante: abrir não muda nada; digitar formata e guarda o markdown.
      await go('books'); await page.locator('[data-bs-open-book="b1"]').first().click(); await page.locator('[data-bs-tab="notes"]').click();
      const typed = () => stored(BOOKS).then(list => list[0].typedNotes), sheet = page.locator('[data-bs-note-general] + .md-surface');
      assert.equal(await sheet.locator('li').innerText(), 'um item'); assert.equal(await typed(), 'Texto antigo\n- um item');
      await sheet.press('Control+End');
      await keys('!Enter', 'dentro', '!Tab', '!Enter', 'mais', '!Enter', '!Enter', '!Enter', '## Graça', '!Enter', 'Um **peso** e um *fardo* ==leve==', '!Enter', '> Vinde a mim');
      await until(typed, 'Texto antigo\n- um item\n  - dentro\n  - mais\n## Graça\nUm **peso** e um *fardo* ==leve==\n> Vinde a mim');
      assert.deepEqual(await sheet.evaluate(node => ['h2', 'strong', 'em', '[style*="255, 231, 147"]', 'blockquote', 'ul ul'].map(tag => node.querySelectorAll(tag).length)), [1, 1, 1, 1, 1, 1]);
      await shot('estante');
      await keys('!Enter', '!Enter', '**ops**', '!Control+z', ' fica'); await until(async () => (await typed()).split('\n').at(-1), '\\*\\*ops\\*\\* fica');
      await search('vinde'); assert.match(await page.locator('.quick-search-option').first().innerText(), /Um peso e um fardo leve Vinde a mim/); await page.keyboard.press('Escape');

      // Barra de ferramentas: os mesmos botões do esboço, menos os que o markdown não guarda.
      await page.keyboard.press('Control+a'); await page.keyboard.press('Delete');
      const bar = page.locator('[data-bs-field-box="general"] .pulpit-editor-toolbar'), pressed = name => bar.locator(`button[aria-label="${name}"]`).getAttribute('aria-pressed');
      const tool = async (group, name) => { if (mobile) await bar.locator('.mobile-cat-trigger', {hasText: group}).tap(); const button = bar.locator(`button[aria-label="${name}"]`); await (mobile ? button.tap() : button.click()); await page.waitForTimeout(80); };
      assert.equal(await bar.locator('[data-command="underline"], [data-command^="justify"], input[type="color"], [data-outline-versions]').count(), 0);
      await sheet.click(); await keys('Título'); await tool('Blocos', 'Aplicar título'); await until(typed, '# Título'); assert.equal(await pressed('Aplicar título'), 'true');
      await keys('!Enter', 'graça e paz'); await tool('Blocos', 'Lista com marcadores'); await keys('!Enter', 'dentro'); await tool('Blocos', 'Aumentar recuo'); await until(typed, '# Título\n- graça e paz\n  - dentro');
      await tool('Blocos', 'Formatar como citação'); await until(typed, '# Título\n- graça e paz\n> dentro'); await tool('Blocos', 'Formatar como citação'); await until(typed, '# Título\n- graça e paz\ndentro');
      await keys('!Home', '!Shift+End'); await tool('Texto', 'Negrito'); await tool('Texto', 'Realçar'); await until(typed, '# Título\n- graça e paz\n**==dentro==**'); await shot('estante-barra');
      await tool('Texto', 'Realçar'); await until(typed, '# Título\n- graça e paz\n**dentro**'); await tool('Mais', 'Desfazer'); await until(typed, '# Título\n- graça e paz\n**==dentro==**');
      // Fechar e abrir mostra o realce guardado, que também sai pela barra.
      await page.locator('[data-bs-field-box="general"] [data-bs-field-mode="handwriting"]').click(); assert.equal(await bar.count(), 0); await page.locator('[data-bs-field-box="general"] [data-bs-field-mode="text"]').click(); await bar.waitFor();
      await sheet.locator('[style*="255, 231, 147"]').click(); await until(() => pressed('Realçar'), 'true'); await tool('Texto', 'Realçar'); await until(typed, '# Título\n- graça e paz\n**dentro**');
      await keys('!Control+a'); await tool('Mais', 'Limpar formatação'); await shot('estante-barra-limpa'); await until(typed, 'Título\ngraça e paz\ndentro');
      // Em uma anotação longa a barra continua à vista, abaixo do cabeçalho.
      await sheet.press('Control+End'); for (let line = 0; line < 40; line++) await keys('!Enter', 'linha'); await page.waitForTimeout(200); await shot('estante-longa');
      const inSight = async () => { const spot = await bar.evaluate(node => { const box = node.getBoundingClientRect(), button = [...node.querySelectorAll('button')].find(item => item.offsetWidth).getBoundingClientRect(), hit = document.elementFromPoint(button.x + button.width / 2, button.y + button.height / 2); return {top: box.top, bottom: box.bottom, free: node.contains(hit)}; });
      assert.ok(spot.free && spot.top >= 0 && spot.bottom < viewport.height, JSON.stringify(spot)); };
      await inSight(); await page.evaluate(() => document.querySelector('.bookshelf-screen').scrollBy(0, -120)); await page.waitForTimeout(400); await inSight(); await shot('estante-longa-sobe');
      await page.keyboard.press('Control+a'); await page.keyboard.press('Delete'); await keys('primeira'); await page.locator('[data-bs-add-note="blank"]').click();
      const part = page.locator('.bs-note-card.is-open').last(); await part.locator('.md-surface').click(); await keys('seção'); await part.locator('.pulpit-editor-toolbar').waitFor();
      await until(async () => (await stored(BOOKS))[0].noteSections.at(-1).text, 'seção'); await until(typed, 'primeira');

      // Anotações da Bíblia: referências continuam virando links, e o texto comum com asteriscos não muda.
      await search('primeira linha'); await page.locator('.quick-search-option').first().click();
      const editor = page.locator('.chapter-annotation-sidebar:visible [data-chapter-note-editor]'); await editor.waitFor();
      const chapter = () => stored(NOTES).then(all => all['offline:nvi:jo:3'].chapterNote);
      assert.equal(await editor.locator('em').count(), 0);
      await editor.click(); await editor.press('Control+End'); await page.keyboard.press('Enter');
      if (mobile) { await compose('# '); await compose('Novo'); await page.keyboard.press('Enter'); await compose('**água**'); } else await keys('# Novo', '!Enter', '**água**');
      await keys(' e Ez 36:25 ');
      await until(async () => (await chapter()).trimEnd(), 'Primeira linha\n\n2 * 3 * 4 e nome_de_arquivo\n# Novo\n**água** e Ez 36:25');
      assert.equal(await editor.locator('h1').innerText(), 'Novo'); assert.equal(await editor.locator('a.pulpit-bible-reference').innerText(), 'Ez 36:25');
      // No meio do texto, com espaço dentro do negrito.
      await editor.press('Control+Home'); await keys('**bem cedo** ');
      await until(async () => (await chapter()).split('\n')[0], '**bem cedo** Primeira linha'); assert.equal(await editor.locator('strong').first().innerText(), 'bem cedo');
      await shot('biblia-capitulo');
      await page.locator('.chapter-annotation-tab[data-tab="verses"]:visible').click();
      const item = page.locator('.verse-annotation-item:visible').first(); assert.equal(await item.locator('.verse-annotation-note strong').innerText(), 'Ezequiel 36');
      await item.locator('[data-action="edit"]').click(); await item.locator('.md-surface').press('Control+End'); await keys('!Enter', '- lavar'); await shot('biblia-versiculo'); await item.locator('.verse-annotation-save').click();
      assert.equal(await item.locator('.verse-annotation-note li').innerText(), 'lavar');
      await until(async () => (await stored(NOTES))['offline:nvi:jo:3'].notes[5][0].text, 'Água lembra **Ezequiel 36**\n- lavar');

      // Diário de oração.
      await page.locator('.chapter-annotation-sidebar:visible [data-note-close]').click();
      await go('prayer'); await page.locator('[data-pr="tab"][data-id="journal"]').click(); await page.locator('.pj-book [data-pj="write"]').click();
      const prayer = page.locator('.pj-book .pj-text + .md-surface'); await prayer.waitFor(); await prayer.click();
      await keys('# Obrigado', '!Enter', '1. pela *vida*', '!Enter', 'pelo pão', '!Enter', '!Enter', 'Amém');
      await until(async () => (await stored(JOURNAL))?.[0]?.text, '# Obrigado\n1. pela *vida*\n2. pelo pão\nAmém'); await shot('diario');

      // Esboço: o negrito dentro do título mantém o tamanho do título.
      await go('sermons'); await page.locator('[data-open-sermon="s1"]:visible').first().click();
      const outline = page.locator('#pulpit-reading'); await outline.waitFor({state: 'visible'}); await outline.click(); await outline.press('Control+End');
      await keys('!Enter', '## A **esperança** viva', '!Enter', '- um', '!Enter', 'dois', '!Tab', '!Enter', '!Enter', '!Enter', '~~fim~~ ');
      assert.equal(await outline.evaluate(node => getComputedStyle(node.querySelector('h2 strong')).fontSize === getComputedStyle(node.querySelector('h2')).fontSize), true);
      assert.deepEqual(await outline.evaluate(node => ['h2', 'ul ul', 's'].map(tag => node.querySelectorAll(tag).length)), [1, 1, 1]); await shot('esboco');
      assert.deepEqual(errors, []); await context.close(); console.log(`PASS (${device}): markdown ao digitar`);
    }));
  } finally { await browser.close(); server.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; server.close(); });
