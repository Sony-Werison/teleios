// Estante: adicionar por uma prateleira, com o espaço apertado no canto quando ela está cheia.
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
const TITLES = ['Confissões', 'O peregrino', 'As institutas', 'Teologia sistemática', 'O Deus presente', 'Cristianismo puro e simples', 'A cruz de Cristo', 'Ortodoxia', 'O conhecimento de Deus', 'Discipulado', 'Vida em comunhão', 'Religiosos no tempo da graça'];
const make = (count, extra) => Array.from({length: count}, (_, i) => ({id: `${extra.tags[0]}-${i}`, title: TITLES[i % TITLES.length], pages: 150 + (i * 97) % 500, status: 'read', createdAt: at, updatedAt: at, ...extra}));
const tag = '[data-bs-group-section="tag:cheia"]';

(async () => {
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const base = 'http://127.0.0.1:' + server.address().port;
  const browser = await chromium.launch(process.env.CHROME_PATH ? {executablePath: process.env.CHROME_PATH} : {});
  try {
    for (const [device, viewport, theme] of [['computador', {width: 1280, height: 800}, 'light'], ['celular', {width: 390, height: 844}, 'dark'], ['celular-estreito', {width: 360, height: 740}, 'light'], ['tablet', {width: 800, height: 1280}, 'light']]) {
      const phone = device !== 'computador';
      const context = await browser.newContext({serviceWorkers: 'block', locale: 'pt-BR', viewport, deviceScaleFactor: shots ? 2 : 1, hasTouch: phone, isMobile: phone});
      let books = [], rows = [], asked = [];
      await context.route('**/*', route => {
        const request = route.request(), url = request.url();
        if (url.startsWith(base)) return route.continue();
        if (url.startsWith('https://teleios-bible.vercel.app/api/book-search')) { asked.push(url); return route.fulfill({headers: {'access-control-allow-origin': '*'}, json: {results: [{title: 'Introdução ao Novo Testamento', author: 'D.A. Carson', year: null, pages: 1024, publisher: '', source: 'x'}]}}); }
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
      const open = async list => {
        // Sai da página antes de trocar os dados: o último salvamento dela não pode cair sobre a estante nova.
        await page.goto(base + '/style.css'); await page.waitForTimeout(300); await page.evaluate(() => localStorage.clear());
        books = list; rows = [{storage_key: KEY, value: JSON.stringify(books)}, {storage_key: 'canvas-biblico-theme', value: theme}];
        await page.goto(base + '/'); await page.locator('#home-screen').waitFor({state: 'visible'});
        await page.locator('#home-screen [data-home-card="books"], #home-screen .home-dock-item', {hasText: /Estante|Livros/}).first().click(); await page.locator('#bookshelf-title').waitFor();
      };
      const group = value => page.locator('[data-bs-group]').selectOption(value), view = value => page.locator(`[data-bs-view="${value}"]`).click();
      const dialog = page.locator('.bs-modal-dialog'), field = name => dialog.locator(`[name="${name}"]`).inputValue();
      const stored = title => page.evaluate(([key, title]) => JSON.parse(localStorage.getItem(key)).find(book => book.title === title), [KEY, title]);

      // Qualquer quantidade de livros: o espaço nunca abre prateleira só para ele, não vaza e não encosta nos vizinhos.
      const measure = selector => page.evaluate(selector => [...document.querySelectorAll(selector)].map(section => {
        const rows = [...section.querySelectorAll('.bs-shelf-row')], slot = section.querySelector('.bs-add-slot'), box = slot.getBoundingClientRect(), before = slot.previousElementSibling?.getBoundingClientRect(), stage = slot.closest('.bs-shelf-stage').getBoundingClientRect();
        return {slots: section.querySelectorAll('.bs-add-slot').length, alone: !before, tight: slot.classList.contains('is-tight'), width: box.width, near: before ? box.left - before.right : 0, right: stage.right - box.right, plant: slot.closest('.bs-shelf-stage').querySelector('.bs-shelf-decor')?.getBoundingClientRect().left - box.right, rows: rows.length};
      }), selector);
      await open(make(1, {tags: ['Cheia']})); await group('tags');
      const seen = {full: 0, tight: 0};
      for (const mode of ['covers', 'spines']) {
        await view(mode);
        for (let count = 1; count <= 26; count++) {
          await page.evaluate(([key, value]) => localStorage.setItem(key, value), [KEY, JSON.stringify(make(count, {tags: ['Cheia']}))]);
          for (const grouping of ['none', 'tags']) {
            await group(grouping);
            const [state] = await measure(grouping === 'none' ? '.bs-bookcase' : tag), label = `${device} ${mode} ${grouping} ${count}: ${JSON.stringify(state)}`;
            assert.equal(state.slots, 1, label); assert.ok(!state.alone, label); assert.ok(state.near >= 2.5, label); assert.ok(state.right >= 3, label); assert.ok(state.width >= 25.5, label);
            if (Number.isFinite(state.plant)) assert.ok(state.plant >= 0, label);
            seen[state.tight ? 'tight' : 'full']++;
          }
        }
      }
      assert.ok(seen.full && seen.tight, JSON.stringify(seen));

      // Uma prateleira cheia, uma com folga e livros sem tag.
      const perRow = device === 'computador' ? 6 : device === 'tablet' ? 5 : 3;
      await open([...make(perRow * 2, {tags: ['Cheia'], author: 'D. A. Carson & Douglas J. Moo'}), ...make(phone ? 2 : 17, {tags: ['Folga'], status: 'want', author: 'Agostinho'})]);
      await group('tags'); await view('covers'); await page.waitForTimeout(900); await page.locator('.bs-bookcase').evaluate(node => node.scrollIntoView()); await shot('capas');
      await view('spines'); await page.waitForTimeout(600); await page.locator('.bs-bookcase').evaluate(node => node.scrollIntoView()); await shot('lombadas'); await view('covers');
      await page.locator(`${tag} .bs-add-slot`).click(); await dialog.waitFor(); await page.waitForTimeout(300); await shot('janela');
      assert.deepEqual(await dialog.locator('.bs-tag-pill-text').allTextContents(), ['# Cheia']);
      assert.equal(await dialog.locator('.bs-shelf-origin').textContent(), 'Na prateleira Cheia');
      await dialog.locator('[name="title"]').fill('Novo na cheia'); await dialog.locator('[type="submit"]').click(); await dialog.waitFor({state: 'detached'});
      assert.deepEqual((await stored('Novo na cheia')).tags, ['Cheia']);
      assert.equal(await page.locator(`${tag} .is-just-added`).count(), 1);

      // Cada agrupamento preenche o que lhe cabe; o que a busca não souber não apaga, e a grafia da prateleira fica.
      await group('author'); await page.locator('[data-bs-group-section^="author:d. a."] .bs-add-slot').click();
      assert.equal(await field('author'), 'D. A. Carson & Douglas J. Moo');
      await dialog.locator('[data-bs-lookup-query]').fill('introdução'); await dialog.locator('[data-bs-lookup-btn]').click(); await dialog.locator('[data-bs-pick-result]').click();
      assert.ok(asked.length, 'sem servidor próprio, a busca usa o da Vercel');
      assert.equal(await field('pages'), '1024'); assert.equal(await field('author'), 'D. A. Carson & Douglas J. Moo');
      await dialog.locator('[data-bs-modal-cancel]').first().click();
      await group('status'); await page.locator('[data-bs-group-section="status:want"] .bs-add-slot').click(); assert.equal(await field('status'), 'want'); await dialog.locator('[data-bs-modal-cancel]').first().click();

      const year = new Date().getFullYear();
      await open([{...make(1, {tags: ['x']})[0], rating: 4, year: 1997, publisher: 'Vida Nova', finishedAt: '2020-03-04'}, {...make(1, {tags: ['y']})[0], finishedAt: `${year}-01`}]);
      for (const [by, section, name, value] of [['rating', 'rating:4', 'rating', '4'], ['rating', 'rating:0', 'rating', '0'], ['publisher', 'pub:vida nova', 'publisher', 'Vida Nova'], ['publishYear', 'pubyr:1997', 'year', '1997'], ['finishedYear', 'fin:2020', 'finishedAt', '2020-12'], ['finishedYear', `fin:${year}`, 'finishedAt', `${year}-${String(new Date().getMonth() + 1).padStart(2, '0')}`]]) {
        await group(by); await page.locator(`[data-bs-group-section="${section}"] .bs-add-slot`).click();
        assert.equal(await field(name), value, section); if (by === 'finishedYear') assert.equal(await field('status'), 'read');
        await dialog.locator('[data-bs-modal-cancel]').first().click();
      }
      // O botão do topo continua sem suposições.
      await page.locator('.rp-head-actions [data-bs-add]').click(); assert.equal(await field('finishedAt'), ''); assert.equal(await dialog.locator('.bs-shelf-origin').count(), 0);
      assert.deepEqual(errors, []);
      await context.close();
    }
    console.log('Estante: adicionar pela prateleira, tudo certo.');
  } finally { await browser.close(); server.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
