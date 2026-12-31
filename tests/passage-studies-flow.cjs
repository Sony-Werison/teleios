// "O que já tenho sobre este texto" no leitor, com conta, nuvem e Bíblia simuladas. Dados fictícios.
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
const verses = (count, text) => Array.from({length: count}, (_, index) => ({number: index + 1, text: `${text} ${index + 1}, com palavras suficientes para ocupar a linha do leitor.`}));
const bible = {id: 'nvi', abbreviation: 'NVI', name: 'Teste', format: 'teleios-bible', version: 1, books: [
  {id: 'jo', name: 'João', chapters: [1, 2, 3, 4].map(number => ({number, verses: verses(36, 'Texto de teste')}))},
  {id: 'rm', name: 'Romanos', chapters: [1, 2, 3, 4, 5].map(number => ({number, verses: verses(21, 'Outro texto')}))}
]};
const tab = (chapter, start, end) => ({id: `offline:nvi:jo:${chapter}`, version: 'offline:nvi', book: 'jo', chapter, label: `Jo ${chapter}`, range: start ? {book: 'jo', chapter, start, end, endChapter: chapter} : null});
const record = (id, title, data, extra = {}) => ({id, title, updatedAt: '2026-01-01T00:00:00Z', ...extra, data: {sermonTitle: title, structureProfileId: 'none', lastWorkspaceTab: 'bible', ...data}});
const notebook = (id, name, content) => ({id, name, content: {breaks: [], marks: {}, notes: {}, chapterNote: '', ...content}});
const mainNote = {chapterNote: 'Nicodemos procura Jesus de noite: medo e curiosidade.', notes: {16: [{start: 0, end: 14, text: 'O amor de Deus se mede pelo que ele entrega.'}]}};
const data = {
  'canvas-biblico-sermon-library-v1': [
    record('s1', 'O amor que entrega', {h_texto: 'Jo 3:16-18', passages: {version: 1, tabs: [tab(3, 16, 18)], activeId: tab(3).id}, form_dataPregacao: '2026-02-08', form_locais: 'Igreja Central'}),
    record('s2', 'Paz com Deus', {h_texto: 'Rm 5:1-11', sermonOutlineHtml: '<p>Deus prova o seu amor na cruz, como em <b>Jo 3:16</b>, e por isso temos paz.</p>', form_dataPregacao: '2025-10-12'}),
    record('a1', 'Nascer de novo', {h_texto: 'João 3'}, {kind: 'lesson'}), record('s3', 'Sem relação', {h_texto: 'Rm 1'})
  ],
  'canvas-biblico-scripture-notes-v1': {
    'offline:nvi:jo:3': {breaks: [], marks: {}, ...mainNote, studyNotebooks: [notebook('n1', 'Caderno principal', mainNote), notebook('n2', 'Exegese', {notes: {30: [{start: 0, end: 5, text: 'Convém que ele cresça.'}]}})], activeStudyNotebookId: 'n1'},
    'offline:nvi:rm:5': {breaks: [], marks: {}, notes: {8: [{start: 0, end: 5, text: 'Comparar com Jo 3:16.'}]}, chapterNote: '', studyNotebooks: [notebook('n3', 'Caderno principal', {notes: {8: [{start: 0, end: 5, text: 'Comparar com Jo 3:16.'}]}})], activeStudyNotebookId: 'n3'}
  },
  'canvas-biblico-bookshelf-v1': [{id: 'l1', title: 'A cruz', author: 'Autor de teste', status: 'reading', summary: {theme: 'O centro é João 3:16', chapters: []}}]
};
(async () => {
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const base = 'http://127.0.0.1:' + server.address().port;
  const browser = await chromium.launch(process.env.CHROME_PATH ? {executablePath: process.env.CHROME_PATH} : {});
  try {
    for (const [device, viewport, theme] of [['computador', {width: 1280, height: 800}, 'light'], ['tablet', {width: 1180, height: 820}, 'dark'], ['celular', {width: 390, height: 844}, 'dark']]) {
      const phone = device === 'celular';
      const context = await browser.newContext({serviceWorkers: 'block', locale: 'pt-BR', viewport, deviceScaleFactor: shots ? 2 : 1, hasTouch: device !== 'computador', isMobile: device !== 'computador'});
      let rows = [...Object.entries(data).map(([storage_key, value]) => ({storage_key, value: JSON.stringify(value)})), {storage_key: 'canvas-biblico-theme', value: theme}];
      await context.route('**/*', route => {
        const request = route.request(), url = request.url(); if (url.startsWith(base)) return route.continue();
        if (url.includes('/rest/v1/user_app_state')) { if (request.method() === 'GET') return route.fulfill({json: rows}); for (const row of [].concat(request.postDataJSON() || [])) rows = [...rows.filter(item => item.storage_key !== row.storage_key), row]; return route.fulfill({json: []}); }
        if (url.endsWith('/bible-art/catalog.json')) return route.fulfill({json: {source: 'Teste', chapters: {jo: {3: [['cena.svg', 1, 36, 'Nicodemos']]}}}, headers: {'access-control-allow-origin': '*'}});
        if (url.endsWith('/bible-art/images/cena.svg')) return route.fulfill({contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="1600" height="900"><linearGradient id="g"><stop stop-color="#345"/><stop offset="1" stop-color="#a63"/></linearGradient><rect width="1600" height="900" fill="url(#g)"/></svg>'});
        if (url.includes('/rest/v1/')) return route.fulfill({json: []});
        if (url.includes('/auth/v1/user')) return route.fulfill({json: {id: 'test-user', email: 'test@example.invalid'}});
        return route.abort();
      });
      await context.addInitScript(entries => {
        if (sessionStorage.seeded) return; sessionStorage.seeded = '1';
        const token = btoa('{"alg":"none"}') + '.' + btoa(JSON.stringify({sub: 'test-user', exp: 4102444800})) + '.test';
        localStorage.setItem('sb-jddepijzyaiufsaaazxn-auth-token', JSON.stringify({access_token: token, refresh_token: 'test', expires_at: 4102444800, expires_in: 3600, token_type: 'bearer', user: {id: 'test-user', email: 'test@example.invalid'}}));
        for (const [key, value] of Object.entries(entries)) localStorage.setItem(key, JSON.stringify(value));
      }, data);
      const page = await context.newPage(), errors = []; page.setDefaultTimeout(8000); page.on('pageerror', error => errors.push(error.message));
      const shot = async name => { if (shots) { await page.waitForTimeout(name === 'com-arte' || name === 'aviso' ? 3500 : 400); await page.screenshot({path: path.join(shots, `${device}-${name}.png`)}); } };
      const home = page.locator('#home-screen');
      await page.goto(base + '/'); await home.waitFor({state: 'visible'});
      await page.evaluate(bible => new Promise((resolve, reject) => { const open = indexedDB.open('teleios-offline-bibles-v1', 1); open.onupgradeneeded = () => open.result.createObjectStore('bibles', {keyPath: 'id'}); open.onerror = () => reject(open.error); open.onsuccess = () => { const tx = open.result.transaction('bibles', 'readwrite'); tx.objectStore('bibles').put(bible); tx.oncomplete = () => { open.result.close(); resolve(); }; }; }), bible);
      await page.reload(); await home.waitFor({state: 'visible'});
      const goTo = async reference => { await page.keyboard.press('Control+k'); await page.keyboard.type(reference); await page.keyboard.press('Enter'); };
      const chip = page.locator('#stage-bible-pane [data-passage-studies]'), panel = page.locator('.passage-studies-sidebar');
      const titles = name => panel.locator(`section[aria-label="${name}"] li strong`).allTextContents();
      const heading = text => page.waitForFunction(text => document.querySelector('#passage-title')?.textContent === text, text);

      const shows = text => page.waitForFunction(text => { const chip = document.querySelector('#stage-bible-pane [data-passage-studies]'); return !chip.hidden && chip.title === `Você já tem ${text} sobre este texto`; }, text);
      const inHeading = async () => {
        const [chipBox, heading, title, text] = await Promise.all(['#stage-bible-pane [data-passage-studies]', '#stage-bible-pane .passage-heading', '#passage-title-trigger', '#passage-text'].map(selector => page.locator(selector).boundingBox()));
        assert.ok(chipBox.x >= heading.x && chipBox.x + chipBox.width <= heading.x + heading.width + 1, 'o botão fica dentro do cabeçalho');
        assert.ok(Math.abs(chipBox.y + chipBox.height / 2 - title.y - title.height / 2) < 4, 'na mesma linha da referência');
        const overlap = await page.locator('#stage-bible-pane .passage-heading-reference > *').evaluateAll(items => { const boxes = items.map(item => item.getBoundingClientRect()).filter(box => box.width).sort((a, b) => a.left - b.left); return boxes.some((box, index) => index && box.left < boxes[index - 1].right - 6); });
        assert.equal(overlap, false, 'nada se sobrepõe no cabeçalho'); return text.y - heading.y - heading.height;
      };

      // Ao abrir a passagem, o botão mostra o que já existe além do caderno aberto.
      await goTo('Jo 3'); await shows('2 sermões, 1 aula, 2 anotações e 1 livro'); assert.equal((await chip.textContent()).trim(), '6');
      // Com a arte de fundo, cabeçalho e texto continuam emendados.
      const art = (reader, on) => page.waitForFunction(([reader, on]) => { const pane = document.querySelector(reader), toggle = pane.querySelector('[data-bible-art-toggle]'); return pane.querySelector('.passage-reader').classList.contains('has-bible-art') === on && toggle.disabled !== on && toggle.getAttribute('aria-pressed') === String(on); }, [reader, on]);
      if (!phone) { await art('#stage-bible-pane', true); assert.ok(await inHeading() < 1, 'sem faixa vazia'); await shot('com-arte'); } else await inHeading();
      await shot('aviso');
      await chip.click(); await panel.waitFor({state: 'visible'});
      assert.deepEqual(await titles('Sermões'), ['O amor que entrega', 'Paz com Deus']);
      assert.deepEqual(await titles('Aulas'), ['Nascer de novo']);
      assert.deepEqual(await titles('Anotações'), ['Versículo 30', 'Romanos 5:8']);
      assert.deepEqual(await titles('Livros'), ['A cruz']);
      assert.match(await panel.locator('section[aria-label="Sermões"] li').nth(1).textContent(), /Cita João 3:16.*como em Jo 3:16, e por isso/);
      const box = await panel.boundingBox(); assert.ok(box.x >= 0 && box.x + box.width <= viewport.width + 1 && box.y + box.height <= viewport.height + 1, 'o painel cabe na tela');
      await shot('painel');

      // Esc fecha, e outro painel lateral toma o lugar.
      await page.keyboard.press('Escape'); await panel.waitFor({state: 'hidden'});
      await chip.click(); await panel.waitFor({state: 'visible'});
      if (!phone) {
        await page.locator('#chapter-annotation-button').click(); await panel.waitFor({state: 'hidden'});
        await chip.click(); await panel.waitFor({state: 'visible'}); assert.equal(await page.locator('.chapter-annotation-sidebar').isVisible(), false);
        // Aberto, o painel acompanha a troca de capítulo.
        await page.locator('#chapter-next').click(); await panel.getByText('Nada sobre João 4 fora do caderno aberto.').waitFor(); assert.equal(await chip.isVisible(), false);
        await page.locator('#chapter-prev').click(); await chip.waitFor({state: 'visible'});
      }

      // A anotação de outro caderno do mesmo capítulo abre no lugar.
      await panel.getByRole('button', {name: 'Versículo 30'}).click();
      await page.waitForFunction(() => document.querySelector('[data-reader-notebook-select]').selectedOptions[0].textContent === 'Exegese');
      await page.waitForFunction(() => { const box = document.querySelector('#passage-text .verse-text[data-verse="30"]').getBoundingClientRect(); return box.top > 0 && box.bottom < innerHeight; });
      assert.equal(await panel.isVisible(), !phone);
      if (phone) { await chip.click(); await panel.waitFor({state: 'visible'}); }
      await shows('2 sermões, 1 aula, 3 anotações e 1 livro');
      assert.deepEqual(await titles('Anotações'), ['Capítulo', 'Versículo 16', 'Romanos 5:8'], 'trocar de caderno troca o que está à vista');
      // A de outro capítulo leva até ele.
      await panel.getByRole('button', {name: 'Romanos 5:8'}).click(); await heading('Romanos 5'); await panel.waitFor({state: 'hidden'});
      await shows('1 sermão');

      // Com versículos abertos, o que toca neles vem primeiro.
      await goTo('Jo 3:16'); await heading('João 3'); await chip.click();
      await page.waitForFunction(() => document.querySelector('.passage-studies-sidebar section[aria-label="Anotações"] strong')?.textContent === 'Versículo 16');

      // Dentro do sermão, ele mesmo não aparece na lista.
      await panel.getByRole('button', {name: 'O amor que entrega'}).click(); await page.waitForFunction(() => document.body.classList.contains('sermon-editor-mode'));
      await heading('João 3'); await page.waitForFunction(() => /1 sermão, 1 aula/.test(document.querySelector('#stage-bible-pane [data-passage-studies]').title));
      await chip.click(); assert.deepEqual(await titles('Sermões'), ['Paz com Deus']);
      await shot('no-sermao');

      if (!phone) {
        // O leitor em tela dividida tem o próprio aviso.
        await panel.locator('[data-studies-close]').click();
        await page.locator('#passage-tabs .passage-tab-split').first().click();
        const second = page.locator('.independent-reader-pane'), button = second.locator('[data-passage-studies]'); await button.waitFor({state: 'visible'});
        const pane = await second.boundingBox(), place = await button.boundingBox(); assert.ok(place.x + place.width <= pane.x + pane.width, 'o botão aparece também no painel estreito');
        await second.locator('[data-passage-studies]').click();
        await page.waitForFunction(() => document.querySelectorAll('.passage-studies-sidebar:not([hidden]) section').length >= 3);
        // Com duas Bíblias abertas a arte se desliga nas duas, sem mudar a preferência.
        await art('#stage-bible-pane', false); await art('.independent-reader-pane', false);
        assert.match(await second.locator('[data-bible-art-toggle]').getAttribute('title'), /uma só Bíblia/);
        assert.notEqual(await page.evaluate(() => localStorage.getItem('canvas-biblico-bible-art-v1')), '0');
        await shot('dividida');
        const close = async pane => { await pane.locator('.passage-panel-close').click(); await page.locator('#dock-close-confirm-dialog button[value="confirm"]').click(); };
        // Fechar qualquer uma delas traz a arte de volta para a que ficou.
        await close(second); await art('#stage-bible-pane', true); await shot('de-volta');
        await page.locator('#passage-tabs .passage-tab-split').first().click(); await second.waitFor(); await art('#stage-bible-pane', false);
        await close(page.locator('#stage-bible-pane')); await art('.independent-reader-pane', true);
        // Uma Bíblia ao lado do esboço continua com a arte.
        await page.evaluate(() => { window.openWorkspacePane('esboco', false); }); await art('.independent-reader-pane', true);
      } else await panel.locator('[data-studies-close]').click();
      assert.deepEqual(errors, []);
      await context.close(); console.log('ok', device);
    }
  } finally { await browser.close(); server.close(); }
})().catch(error => { console.error(error); process.exit(1); });
