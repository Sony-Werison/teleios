// Nota de caderno: cor da folha, barra de ferramentas do esboço, referências bíblicas e versões anteriores. Nomes fictícios.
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
const at = '2026-01-02T00:00:00.000Z', PAGES = 'canvas-biblico-notebook-pages-v1';
const OLD = {id: 'antiga', kind: 'note', notebook: 'Estudos', title: 'Nota antiga', text: 'Linha <um> de João 3:16\nLinha dois', createdAt: at, updatedAt: at};
const verses = Array.from({length: 21}, (_, index) => ({number: index + 1, text: `Texto do versículo ${index + 1} para o teste.`}));
const bible = {id: 'nvi', name: 'NVI', abbreviation: 'NVI', books: [{id: 'jo', name: 'João', chapters: Array.from({length: 21}, (_, index) => ({number: index + 1, verses}))}]};
async function run(browser, base, device, viewport, theme, reducedMotion) {
  const mobile = device !== 'computador', context = await browser.newContext({serviceWorkers: 'block', locale: 'pt-BR', viewport, deviceScaleFactor: shots ? 2 : 1, hasTouch: mobile, isMobile: mobile, reducedMotion});
  let rows = [{storage_key: PAGES, value: JSON.stringify([OLD])}, {storage_key: 'canvas-biblico-theme', value: theme}];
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
  const stored = title => page.evaluate(([key, wanted]) => JSON.parse(localStorage.getItem(key) || '[]').find(item => item.title === wanted || item.kind === wanted), [PAGES, title]);
  const until = (title, check, arg) => page.waitForFunction(([key, wanted, source, value]) => { const item = JSON.parse(localStorage.getItem(key) || '[]').find(entry => entry.title === wanted || entry.kind === wanted); return item && new Function('item', 'value', `return ${source}`)(item, value); }, [PAGES, title, check, arg]);
  const text = page.locator('[data-nb-note-text]'), bar = page.locator('.nb-note-body .pulpit-editor-toolbar'), phone = device === 'celular';
  const tool = async (group, selector) => { if (phone) await bar.locator('.mobile-cat-trigger', {hasText: group}).tap(); await bar.locator(selector).click(); if (phone) await page.waitForTimeout(80); };
  const selectWord = word => page.evaluate(wanted => { const walker = document.createTreeWalker(document.querySelector('[data-nb-note-text]'), NodeFilter.SHOW_TEXT); let node; while (node = walker.nextNode()) { const from = node.data.indexOf(wanted); if (from >= 0) { document.querySelector('[data-nb-note-text]').focus(); document.getSelection().setBaseAndExtent(node, from, node, from + wanted.length); return; } } throw new Error('não achei ' + wanted); }, word);
  const paper = () => page.locator('.nb-sheet').evaluate(node => getComputedStyle(node).backgroundColor);
  const fits = async where => assert.ok(await page.evaluate(() => { const main = document.querySelector('.notebook-library-screen'); return main.scrollWidth <= main.clientWidth + 1; }), `${device}: sem rolagem lateral em ${where}`);
  await page.goto(base + '/'); await page.locator('#home-screen').waitFor({state: 'visible'});
  await page.evaluate(bible => new Promise((resolve, reject) => { const open = indexedDB.open('teleios-offline-bibles-v1', 1); open.onupgradeneeded = () => open.result.createObjectStore('bibles', {keyPath: 'id'}); open.onerror = () => reject(open.error); open.onsuccess = () => { const tx = open.result.transaction('bibles', 'readwrite'); tx.objectStore('bibles').put(bible); tx.oncomplete = () => { open.result.close(); resolve(); }; }; }), bible); await page.reload(); await page.locator('#home-screen').waitFor({state: 'visible'});
  await page.evaluate(() => document.querySelector('[data-nav-target="notebooks"], [data-home-target="notebooks"]').click());
  await page.locator('[data-nb-open="Estudos"]').first().click();

  // Uma nota escrita antes da barra abre com o mesmo texto e não muda só por ser aberta
  await page.locator('[data-nb-note="antiga"]').click(); await text.waitFor();
  assert.deepEqual(await text.locator('p').allTextContents(), ['Linha <um> de João 3:16', 'Linha dois']); await text.locator('a', {hasText: 'João 3:16'}).waitFor();
  await page.locator('[data-nb-back]').click(); assert.equal((await stored('Nota antiga')).html, undefined);

  // Barra de ferramentas
  await page.locator('[data-nb-act="new-note"]').first().click(); await page.locator('[data-nb-note-title]').fill('Graça'); await text.click();
  await page.keyboard.type('Favor imerecido, veja Jo 3.16 e v. 4 hoje'); await page.keyboard.press('Enter'); await page.keyboard.type('Primeiro ponto');
  assert.equal(await text.locator('a.pulpit-bible-reference').count(), 1, 'só a referência com o nome do livro'); assert.equal(await text.locator('a').textContent(), 'Jo 3.16');
  await tool('Blocos', '[data-command="insertUnorderedList"]'); await text.locator('ul li').waitFor();
  await selectWord('imerecido'); await tool('Texto', '[data-command="bold"]');
  await selectWord('Favor'); await tool('Cor', '[data-rich="highlight"]'); await page.locator('.app-color-palette [data-color="#e9c547"]').click();
  await until('Graça', "/<b>|<strong>|font-weight/.test(item.html) && /<li>/.test(item.html) && /background-color/.test(item.html)");
  let note = await stored('Graça'); assert.ok(!/<a\b/.test(note.html), 'os links não ficam guardados'); assert.equal(note.text, 'Favor imerecido, veja Jo 3.16 e v. 4 hoje\nPrimeiro ponto');
  await fits('nota com barra'); await shot('1-barra');

  // A referência abre o texto bíblico, que pode ser inserido
  await text.locator('a').click(); const panel = page.locator('.notebook-library-screen > .pulpit-bible-reference-sidebar'); await panel.locator('.pulpit-reference-preview', {hasText: 'versículo 16'}).waitFor(); 
  if (!phone) {
    const line = await bar.evaluate(node => { const tops = [...node.querySelectorAll('button')].filter(item => item.offsetWidth).map(item => Math.round(item.getBoundingClientRect().top)); node.scrollLeft = 9999; const end = node.querySelector('.outline-print-button').getBoundingClientRect().right <= node.getBoundingClientRect().right + 1; const scrolls = node.scrollWidth > node.clientWidth; node.scrollLeft = 0; return {spread: Math.max(...tops) - Math.min(...tops), end, scrolls}; });
    assert.ok(line.spread < 6 && line.end && line.scrolls, 'sem espaço, a barra rola em uma linha só: ' + JSON.stringify(line));
  }
  await shot('2-referencia');
  await panel.locator('button', {hasText: 'Inserir na nota'}).click(); await until('Graça', "item.text.includes('Texto do versículo 16')"); assert.equal(await panel.isVisible(), false);
  await text.locator('a').first().click(); await panel.locator('.pulpit-reference-preview', {hasText: 'versículo 16'}).waitFor(); await page.mouse.move(2, 400); await page.waitForTimeout(500); await page.keyboard.press('Escape'); assert.equal(await panel.isVisible(), false); assert.equal(await text.count(), 1, 'Esc fecha só o painel');

  // Largura padrão ou a da tela, lembrada neste aparelho
  const wide = page.locator('[data-nb-width]'), width = () => page.locator('.nb-sheet').evaluate(node => Math.round(node.getBoundingClientRect().width));
  if (phone) assert.equal(await wide.isVisible(), false);
  else {
    assert.equal(await width(), 860); await wide.click(); assert.ok(await width() >= 1190, 'ocupa a tela: ' + await width()); await fits('nota larga'); 
    const gaps = await bar.evaluate(node => { const box = node.getBoundingClientRect(), items = [...node.querySelectorAll('button')].filter(item => item.offsetWidth).map(item => item.getBoundingClientRect()); return [items[0].left - box.left, box.right - items.at(-1).right]; }); assert.ok(gaps[0] > 60 && Math.abs(gaps[0] - gaps[1]) < 3, 'botões no centro da barra: ' + gaps);
    await shot('8-larga');
    await text.locator('a').first().click(); await panel.locator('.pulpit-reference-preview', {hasText: 'versículo 16'}).waitFor(); await shot('9-larga-com-referencia');
    const box = await page.locator('.nb-sheet').boundingBox(), side = await panel.boundingBox(); assert.ok(box.x + box.width <= side.x, 'o texto bíblico não cobre a nota'); await panel.locator('[data-bible-reference-close]').click();
    await page.locator('[data-nb-back]').click(); await page.locator('.nb-line', {hasText: 'Graça'}).click(); assert.ok(await width() >= 1190); await wide.click(); assert.equal(await width(), 860);
  }

  // Cor da folha: a da nota, a do caderno e a automática
  const auto = await paper(), toggle = page.locator('[data-nb-paper-toggle]'), pick = async label => { if (!await page.locator('.nb-paper-panel').isVisible()) await toggle.click(); await page.locator(`.nb-paper-panel [aria-label="${label}"]`).check({force: true}); };
  await pick('Azul'); assert.equal(await paper(), 'rgb(217, 232, 247)'); await until('Graça', "item.paperColor === '#d9e8f7'"); await shot('3-folha');
  await page.locator('[data-nb-paper-all]').click(); await until('cover', "item.paperColor === '#d9e8f7'"); await until('Graça', '!item.paperColor'); assert.equal(await paper(), 'rgb(217, 232, 247)');
  await pick('Verde-lousa'); await until('Graça', "item.paperColor === '#23392f'"); assert.equal(await page.locator('.nb-sheet').getAttribute('data-paper'), 'dark'); await page.keyboard.press('Escape'); assert.equal(await page.locator('.nb-paper-panel').isVisible(), false, 'Esc fecha as cores'); await shot('4-folha-escura');
  await page.locator('[data-nb-mode="handwriting"]').click(); await page.locator('.nb-pad .hw-sheet').waitFor();
  // O manuscrito é a própria folha: sem caixa, título ou rodapé, até as bordas, com a barra no mesmo lugar da de Digitar
  const pad = await page.evaluate(() => {
    const box = selector => document.querySelector(selector).getBoundingClientRect(), look = selector => getComputedStyle(document.querySelector(selector));
    const sheet = box('.nb-sheet'), area = box('.nb-pad .hw-sheet'), rail = document.querySelector('.nb-pad .hw-rail'), tops = [...rail.querySelectorAll('button')].map(item => { const own = item.getBoundingClientRect(); return own.top + own.height / 2; });
    const clear = ['.nb-pad .hw-sheet', '.nb-pad .hw-canvas-scroll', '.nb-pad > .hw-embedded'].every(selector => look(selector).backgroundColor === 'rgba(0, 0, 0, 0)');
    return {clear, edges: [area.left - sheet.left, sheet.right - area.right, sheet.bottom - area.bottom].map(Math.round), header: look('.nb-pad .hw-header').display, footer: look('.nb-pad .hw-footer').display, spread: Math.max(...tops) - Math.min(...tops)};
  });
  assert.ok(pad.clear, 'a cor é a da folha'); assert.ok(pad.edges.every(gap => Math.abs(gap) <= 1), 'escreve até a borda: ' + pad.edges); assert.deepEqual([pad.header, pad.footer], ['none', 'none']); assert.ok(pad.spread < 2, 'ferramentas em uma linha só: ' + pad.spread);
  const palm = page.locator('.nb-pad .hw-rail [data-hw-pen-only]'), palmOn = await palm.getAttribute('aria-pressed'); await palm.click(); assert.notEqual(await palm.getAttribute('aria-pressed'), palmOn); await page.locator('.nb-pad .hw-footer').waitFor({state: 'visible'}); await palm.click(); await page.locator('.nb-pad .hw-footer').waitFor({state: 'hidden'});
  await page.locator('.nb-pad [data-hw-popover="template"]').click(); await page.locator('.nb-pad .hw-popover').waitFor(); await fits('manuscrito'); await shot('5b-papel'); await page.locator('.nb-pad [data-hw-popover="template"]').click();
  // Rolando a folha, a barra continua à vista e as opções abrem logo abaixo dela
  const paperButton = page.locator('.nb-pad [data-hw-popover="template"]'); assert.ok(!await paperButton.evaluate(node => node.classList.contains('is-popover-open')));
  await paperButton.click(); for (let i = 0; i < 2; i += 1) { await page.locator('.nb-pad .hw-popover button', {hasText: 'Mais espaço'}).click(); if (!await page.locator('.nb-pad .hw-popover').isVisible()) await paperButton.click(); } await paperButton.click();
  await page.locator('.hw-canvas').evaluate(node => { let up = node; while (up && !(up.scrollHeight > up.clientHeight + 100 && /auto|scroll/.test(getComputedStyle(up).overflowY))) up = up.parentElement; (up || document.scrollingElement).scrollTop = 350; });
  await paperButton.click(); const drop = await page.evaluate(() => { const rail = document.querySelector('.nb-pad .hw-rail').getBoundingClientRect(), panel = document.querySelector('.nb-pad .hw-popover').getBoundingClientRect(); return {rail: rail.top, gap: panel.top - rail.bottom}; });
  assert.ok(drop.rail >= 0 && drop.rail < 140 && Math.abs(drop.gap - 6) < 2, 'opções junto da barra: ' + JSON.stringify(drop)); await shot('5c-rolada'); await paperButton.click(); await page.locator('[data-nb-note-title]').scrollIntoViewIfNeeded();
  await shot('5-manuscrito'); await page.locator('[data-nb-mode="text"]').click();
  await page.locator('[data-nb-back]').click(); assert.equal(await page.locator('.nb-spread').evaluate(node => getComputedStyle(node).getPropertyValue('--paper').trim()), '#d9e8f7'); assert.equal(await page.locator('.nb-line-paper').count(), 1); await shot('6-caderno');
  await page.locator('[data-nb-note="antiga"]').click(); assert.equal(await paper(), 'rgb(217, 232, 247)', 'as outras notas seguem o caderno'); assert.notEqual(auto, await paper());
  await page.locator('[data-nb-back]').click();
  await page.locator('[data-nb-act="edit"]').first().click(); await shot('7-dialogo'); await page.locator('.nb-dialog [name="paperColor"][value=""]').check({force: true}); await page.locator('.nb-dialog [type=submit]').click(); await until('cover', '!item.paperColor');

  // Versões anteriores: apagar muito texto guarda o que havia
  await page.locator('.nb-line', {hasText: 'Graça'}).click(); await text.click(); await page.keyboard.press('Control+A'); await page.keyboard.type('Recomeço'); await until('Graça', "item.text === 'Recomeço'");
  await tool('Mais', '[data-outline-versions]'); const versions = page.locator('#outline-versions-dialog'); await versions.locator('.outline-versions-list button').first().waitFor();
  await versions.locator('.outline-versions-list button').first().click(); await versions.getByText('A nota atual também fica guardada').waitFor(); await versions.locator('[data-version-restore]').click(); await until('Graça', "item.text.includes('Favor imerecido')");
  await page.waitForTimeout(1500); assert.ok(rows.some(row => row.value?.includes('background-color')), 'a formatação vai para a conta'); assert.deepEqual(errors, []);
  await context.close();
}
(async () => {
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const base = 'http://127.0.0.1:' + server.address().port;
  const browser = await chromium.launch(process.env.CHROME_PATH ? {executablePath: process.env.CHROME_PATH} : {});
  try {
    const all = await Promise.allSettled([
      run(browser, base, 'computador', {width: 1280, height: 900}, 'light', 'no-preference'),
      run(browser, base, 'celular', {width: 390, height: 844}, 'dark', 'reduce')
    ]);
    for (const result of all) if (result.status === 'rejected') throw result.reason;
    console.log('PASS: cor da folha, barra, referências e versões das notas no computador e no celular');
  } finally { await browser.close(); server.closeAllConnections(); server.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
