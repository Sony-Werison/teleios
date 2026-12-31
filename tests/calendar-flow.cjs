// Calendário unificado em Chromium, com conta e nuvem simuladas e o relógio em 11 de março de 2026. Dados fictícios.
const {chromium} = require('./support/browser.cjs');
const assert = require('node:assert/strict'), fs = require('node:fs/promises'), http = require('node:http'), path = require('node:path');
const root = path.resolve(__dirname, '..'), shots = process.env.SHOTS;
const mime = {'.js': 'text/javascript', '.css': 'text/css', '.html': 'text/html', '.png': 'image/png', '.jpg': 'image/jpeg', '.woff2': 'font/woff2', '.svg': 'image/svg+xml'};
const server = http.createServer(async (req, res) => { try { const name = decodeURIComponent(new URL(req.url, 'http://local.test').pathname), file = path.resolve(root, '.' + (name === '/' ? '/index.html' : name)); if (!file.startsWith(root + path.sep)) throw new Error(); const body = await fs.readFile(file); res.setHeader('Content-Type', mime[path.extname(file)] || 'application/octet-stream'); res.end(body); } catch { res.writeHead(404); res.end(); } });
const at = '2026-01-01T12:00:00.000Z', KEY = 'canvas-biblico-calendar-v1';
const sermon = (id, title, date, place, extra = {}) => ({id, title, updatedAt: at, ...extra, data: {sermonTitle: title, form_dataPregacao: date, form_locais: place}});
const reason = (id, title, extra) => ({id, kind: 'reason', title, categoryId: 'c1', personId: '', createdAt: at, updatedAt: at, ...extra});
const seed = {
  'canvas-biblico-sermon-library-v1': [
    sermon('s1', 'O bom pastor', '2026-03-15', 'Igreja Exemplo'), sermon('s2', 'A esperança viva', '2026-03-01', 'Congregação Exemplo'), sermon('s3', 'Graça suficiente', '2026-03-29', 'Igreja Exemplo'),
    sermon('a1', 'Introdução a Romanos', '2026-03-18', 'Classe de adultos', {kind: 'lesson'}), sermon('a2', 'Justificados pela fé', '2026-03-25', 'Classe de adultos', {kind: 'lesson'}), sermon('s4', 'Páscoa', '2026-04-05', 'Igreja Exemplo')],
  'canvas-biblico-reading-plans-v1': [{id: 'p1', name: 'Evangelhos', range: 'Mt 1-Jo 21', completed: ['mt-1'], deadline: '2026-03-31', createdAt: at}, {id: 'p2', name: 'Salmos em família', range: 'Sl 1-150', completed: [], deadline: '2026-03-05', createdAt: at}],
  'canvas-biblico-bookshelf-v1': [
    {id: 'b1', title: 'O peregrino', author: 'John Bunyan', status: 'reading', pages: 300, readPages: '1-120', readingGoal: {scope: 'book', unit: 'pages', deadline: '2026-03-15'}, updatedAt: at},
    {id: 'b2', title: 'Confissões', author: 'Agostinho', status: 'read', finishedAt: '2026-03-07', updatedAt: at}, {id: 'b3', title: 'Pensamentos', author: 'Blaise Pascal', status: 'read', finishedAt: '2026-03', updatedAt: at}],
  'canvas-biblico-prayer-session-v1': {configured: true},
  'canvas-biblico-prayer-categories-v1': [{id: 'c1', name: 'Família', updatedAt: at}],
  'canvas-biblico-prayer-items-v1': [reason('m1', 'Cirurgia da Marina', {dueDate: '2026-03-15'}), reason('m2', 'Novo emprego do Otávio', {resolvedAt: '2026-03-10T15:00:00.000Z', answer: 'Contratado'}), reason('m3', 'Viagem missionária', {dueDate: '2026-03-15'})],
  'canvas-biblico-prayer-history-v1': {'2026-03': [{d: '2026-03-09', a: 'pray', i: 'm1', t: 'Cirurgia da Marina'}, {d: '2026-03-10', a: 'pray', i: 'm1', t: 'Cirurgia da Marina'}]},
  'canvas-biblico-prayer-journal-v1': [{id: 'j1', date: '2026-03-11', title: 'Gratidão pela semana', text: 'Obrigado.', strokes: 0, inkAt: '', createdAt: at, updatedAt: at}]
};

(async () => {
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const base = 'http://127.0.0.1:' + server.address().port, errors = [];
  const browser = await chromium.launch(process.env.CHROME_PATH ? {executablePath: process.env.CHROME_PATH} : {});
  try {
    let rows = Object.entries(seed).map(([storage_key, value]) => ({storage_key, value: JSON.stringify(value)}));
    const enter = async (name, options, dark = false) => {
      const context = await browser.newContext({serviceWorkers: 'block', locale: 'pt-BR', timezoneId: 'America/Sao_Paulo', ...options, ...(shots ? {deviceScaleFactor: 2} : {})});
      await context.clock.install({time: new Date('2026-03-11T13:00:00Z')});
      await context.route('**/*', route => {
        const request = route.request(), url = request.url(); if (url.startsWith(base)) return route.continue();
        if (url.includes('/rest/v1/')) { if (request.method() === 'GET') return route.fulfill({json: rows}); for (const row of [].concat(request.postDataJSON() || [])) if (row.storage_key) rows = [...rows.filter(item => item.storage_key !== row.storage_key), row]; return route.fulfill({json: []}); }
        if (url.includes('/auth/v1/user')) return route.fulfill({json: {id: 'test-user', email: 'test@example.invalid'}});
        return route.abort();
      });
      await context.addInitScript(dark => { if (sessionStorage.seeded) return; sessionStorage.seeded = '1'; if (dark) localStorage.setItem('canvas-biblico-theme', 'dark'); const token = btoa('{"alg":"none"}') + '.' + btoa(JSON.stringify({sub: 'test-user', exp: 4102444800})) + '.test'; localStorage.setItem('sb-jddepijzyaiufsaaazxn-auth-token', JSON.stringify({access_token: token, refresh_token: 'test', expires_at: 4102444800, expires_in: 3600, token_type: 'bearer', user: {id: 'test-user', email: 'test@example.invalid'}})); }, dark);
      const page = await context.newPage(); page.setDefaultTimeout(8000); page.on('pageerror', error => errors.push(`${name}: ${error.stack}`));
      await page.goto(base + '/'); await page.locator('#home-screen').waitFor({state: 'visible'}); await page.waitForFunction(() => localStorage.getItem('canvas-biblico-bookshelf-v1')); await page.waitForFunction(() => !document.querySelector('#app-splash'));
      return page;
    };
    const shot = async (page, name) => { if (shots) { await page.mouse.move(0, 0); await page.waitForTimeout(500); await page.screenshot({path: path.join(shots, name + '.png')}); } };
    const openCalendar = async page => { await page.locator('#home-screen .home-date').click(); await page.locator('#calendar-screen').waitFor({state: 'visible'}); };
    const key = (page, name) => page.locator(`#calendar-screen [data-cal-key="${name}"]`), side = page => page.locator('.cal-side section').first();
    const fits = async page => assert.ok(await page.evaluate(() => { const box = document.querySelector('#calendar-screen'); return [box.scrollWidth <= box.clientWidth + 1, ...[...box.querySelectorAll('*')].filter(node => !node.closest('.brand-nav-wrap') && node.getBoundingClientRect().right > innerWidth + 1).map(node => node.className)].join(' '); }) === 'true', 'sem rolagem lateral');
    const saved = page => page.evaluate(key => JSON.parse(localStorage.getItem(key)), KEY);

    const page = await enter('computador', {viewport: {width: 1280, height: 860}});
    assert.match(await page.locator('#home-screen .home-date').getAttribute('aria-label'), /11 de março\. Abrir o calendário — Próxima: 15 mar/);
    assert.equal(await page.locator('.home-dock-item').count(), 7, 'o calendário não é um módulo'); assert.equal(await page.locator('[data-nav-target="calendar"]').count(), 0, 'nem entra no menu do logo'); await shot(page, 'computador-inicio');
    await openCalendar(page); await fits(page); await shot(page, 'computador-mes');

    // Pelo ícone do topo, em qualquer tela
    const top = page.locator('#calendar-screen .header-calendar-button'), other = page.locator('.reading-plans-screen .header-calendar-button').first(); assert.equal(await page.locator('.new-window-button').count(), 0); assert.equal(await top.getAttribute('aria-current'), 'page');
    await page.evaluate(() => document.querySelector('[data-nav-target="plans"]').click()); await page.waitForFunction(() => document.body.classList.contains('reading-plans-open')); assert.equal(await other.getAttribute('aria-current'), null);
    await other.click(); await page.locator('#calendar-screen').waitFor({state: 'visible'}); await page.waitForFunction(() => !document.body.classList.contains('reading-plans-open'));

    // 1. O dia escolhido e as próximas datas
    assert.match(await side(page).innerText(), /Hoje, quarta-feira, 11 de março[\s\S]*Gratidão pela semana/i);
    assert.match(await page.locator('.cal-side section').last().innerText(), /A seguir[\s\S]*O bom pastor/);
    await key(page, 'day-2026-03-15').click(); assert.equal(await side(page).locator('.cal-row').count(), 4); await shot(page, 'computador-dia');
    assert.match(await page.locator('.cal-loose').innerText(), /sem dia certo[\s\S]*Pensamentos/);
    await key(page, 'day-2026-03-05').click(); assert.match(await side(page).innerText(), /Atrasado[\s\S]*Salmos em família/);
    await page.keyboard.press('ArrowRight'); assert.equal(await page.evaluate(() => document.activeElement.dataset.id), '2026-03-06');

    // 2. Filtros: um ou mais tipos ao mesmo tempo, sem mudar a escolha guardada
    assert.ok(await key(page, 'filter-sermon').isHidden(), 'a lista de filtros começa fechada');
    await key(page, 'filters').click(); await shot(page, 'computador-filtros-abertos'); await key(page, 'filter-sermon').click(); assert.equal(await key(page, 'filters').innerText(), 'Pregações'); assert.deepEqual(await page.locator('.cal-day:not(.is-outside) .cal-chip').allInnerTexts(), ['A esperança viva', 'O bom pastor', 'Graça suficiente']);
    await key(page, 'filter-lesson').click(); assert.equal(await page.locator('.cal-day:not(.is-outside) .cal-chip').count(), 5); assert.equal(await key(page, 'filters').innerText(), '2 filtros'); await key(page, 'filters').click(); assert.ok(await key(page, 'filter-sermon').isHidden(), 'o botão também fecha a lista'); await shot(page, 'computador-filtro');
    assert.equal(await saved(page), null); await key(page, 'filters').click(); await key(page, 'filter-').click(); await page.keyboard.press('Escape'); await page.waitForFunction(() => document.activeElement.dataset.calKey === 'filters');

    // 3. A escolha do que aparece fica guardada
    assert.equal(await key(page, 'filter-prayed').count(), 0, 'os dias de oração começam desligados');
    await key(page, 'filters').click(); await key(page, 'choose').click(); const chooser = page.locator('.cal-chooser'); await shot(page, 'computador-escolha');
    await chooser.locator('label', {hasText: 'Dias de oração'}).click(); await chooser.locator('label', {hasText: 'Pregações'}).click(); await chooser.getByRole('button', {name: 'Concluir'}).click();
    assert.deepEqual((await saved(page)).types, {prayed: true, sermon: false}); assert.equal(await key(page, 'filter-prayed').count(), 1); assert.equal(await key(page, 'filter-sermon').count(), 0);
    assert.equal(await page.locator('.cal-chip', {hasText: 'O bom pastor'}).count(), 0);

    // 4. Lista, troca de mês e mês vazio
    await key(page, 'view-list').click(); assert.match(await page.locator('.cal-list').innerText(), /Hoje[\s\S]*Gratidão/); await fits(page); await shot(page, 'computador-lista');
    await key(page, 'month-next').click(); await key(page, 'month-next').click(); assert.match(await page.locator('.cal-empty').innerText(), /Nada em maio de 2026[\s\S]*Ir para março de 2026/);
    await key(page, 'today').click(); await key(page, 'view-month').click();

    // 5. Abrir cada tipo e voltar ao mesmo dia
    const back = async () => { await page.evaluate(() => document.querySelectorAll('dialog[open]').forEach(dialog => dialog.close())); await page.evaluate(() => history.back()); await page.locator('#calendar-screen').waitFor({state: 'visible'}); };
    const chip = text => page.locator('.cal-chip', {hasText: text}).first();
    await key(page, 'day-2026-03-18').click(); await chip('Introdução a Romanos').click(); await page.waitForFunction(() => document.body.classList.contains('sermon-editor-mode') && document.querySelector('#calendar-screen').hidden);
    await back(); assert.equal(await key(page, 'day-2026-03-18').getAttribute('aria-pressed'), 'true');
    await chip('Evangelhos').click(); await page.locator('.reading-plans-screen, #reading-plans-screen').getByRole('heading', {name: 'Evangelhos'}).waitFor(); assert.ok(await page.locator('#calendar-screen').isHidden()); await back();
    await chip('Confissões').click(); await page.locator('#bookshelf-screen').getByText('Confissões').first().waitFor(); await back();
    await chip('Gratidão pela semana').click(); await page.locator('#prayer-screen .pj-book, #prayer-screen [data-pj-slot]').first().waitFor(); await back();
    await chip('1 motivo orado').click(); await page.locator('#prayer-screen .pr-day-list').getByText('Cirurgia da Marina').waitFor(); await back();

    // 6. A escolha chega a outro aparelho; tema escuro, celular e tablet
    await page.waitForFunction(() => document.querySelector('[data-sync-chip]')?.dataset.state === 'synced' && !localStorage.getItem('teleios-pending-edits-v1'));
    const phone = await enter('celular', {viewport: {width: 390, height: 844}, isMobile: true, hasTouch: true}); await shot(phone, 'celular-inicio');
    await openCalendar(phone); await phone.waitForFunction(key => JSON.parse(localStorage.getItem(key))?.types.sermon === false, KEY);
    await key(phone, 'filters').click(); await shot(phone, 'celular-filtros'); await fits(phone); await key(phone, 'choose').click(); await shot(phone, 'celular-escolha'); await phone.locator('.cal-chooser label', {hasText: 'Pregações'}).click(); await phone.getByRole('button', {name: 'Concluir'}).click();
    await key(phone, 'day-2026-03-15').click(); assert.equal(await side(phone).locator('.cal-row').count(), 4); await fits(phone); await shot(phone, 'celular-mes');
    await key(phone, 'view-list').click(); await fits(phone); await shot(phone, 'celular-lista'); await key(phone, 'view-month').click();
    await phone.locator('#calendar-screen .brand-nav-trigger').click(); await phone.waitForTimeout(700); await shot(phone, 'celular-menu');
    const gaps = await phone.locator('#calendar-screen .brand-nav-arc-menu [data-arc-index] .brand-nav-item-icon').evaluateAll(nodes => nodes.map(node => { const box = node.getBoundingClientRect(); return [box.x + box.width / 2, box.y + box.height / 2, box.width]; }));
    assert.equal(gaps.length, 7); for (let i = 1; i < 7; i++) assert.ok(Math.hypot(gaps[i][0] - gaps[i - 1][0], gaps[i][1] - gaps[i - 1][1]) >= gaps[i][2], 'os ícones do menu não se encostam');
    const tablet = await enter('tablet', {viewport: {width: 820, height: 1180}, hasTouch: true}, true); await shot(tablet, 'tablet-inicio'); await openCalendar(tablet); await key(tablet, 'day-2026-03-15').click(); await fits(tablet); await shot(tablet, 'tablet-escuro');
    await tablet.setViewportSize({width: 340, height: 700}); await fits(tablet);
    assert.deepEqual(errors, []);
    console.log('OK: calendário reúne, filtra, guarda a escolha e abre os itens');
  } finally { await browser.close(); server.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; server.close(); });
