// Diário de oração: painel dividido, texto e manuscrito, caderno por data e busca, em dois aparelhos. Dados fictícios.
const {chromium} = require('./support/browser.cjs');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises'), http = require('node:http'), path = require('node:path');
const {startDatabase} = require('./support/sharing-db.cjs'), {createBackend} = require('./support/fake-supabase.cjs');
const root = path.resolve(__dirname, '..'), shots = process.env.SHOTS;
const mime = {'.js': 'text/javascript', '.css': 'text/css', '.html': 'text/html', '.png': 'image/png', '.jpg': 'image/jpeg', '.woff2': 'font/woff2', '.svg': 'image/svg+xml'};
const server = http.createServer(async (req, res) => { try { const name = decodeURIComponent(new URL(req.url, 'http://local.test').pathname), file = path.resolve(root, '.' + (name === '/' ? '/index.html' : name)); if (!file.startsWith(root + path.sep)) throw new Error(); const body = await fs.readFile(file); res.setHeader('Content-Type', mime[path.extname(file)] || 'application/octet-stream'); res.end(body); } catch { res.writeHead(404); res.end(); } });

const ANA = {id: '00000000-0000-4000-8000-00000000000a', email: 'ana@exemplo.com', name: 'Ana Lima'};
const JOURNAL = 'canvas-biblico-prayer-journal-v1', INK = 'canvas-biblico-prayer-ink-v1:';
const pad = value => String(value).padStart(2, '0');
const day = offset => { const date = new Date(); date.setHours(12, 0, 0, 0); date.setDate(date.getDate() + offset); return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`; };
const at = `${day(-40)}T12:00:00.000Z`;
const reason = (id, title, categoryId, extra = {}) => ({id, kind: 'reason', title, categoryId, personId: '', notes: '', dueDate: '', starred: false, cycleDone: false, prayedAt: '', resolvedAt: '', createdAt: at, updatedAt: at, ...extra});
const entry = (id, offset, title, text) => ({id, date: day(offset), title, text, strokes: 0, inkAt: '', createdAt: `${day(offset)}T09:00:00.000Z`, updatedAt: at});
const seed = {
  'canvas-biblico-prayer-session-v1': {configured: true},
  'canvas-biblico-prayer-categories-v1': [{id: 'fam', name: 'Família', updatedAt: at}, {id: 'igr', name: 'Igreja', updatedAt: at}],
  'canvas-biblico-prayer-items-v1': [{id: 'p1', kind: 'person', title: 'Marina Exemplo', categoryId: 'fam', createdAt: at, updatedAt: at}, reason('r1', 'Recuperação da cirurgia', 'fam', {personId: 'p1', notes: 'O médico pediu novos exames.'}), reason('r2', 'Paciência com os filhos', 'fam', {personId: 'p1'}), reason('r3', 'Novo emprego do Otávio', 'igr'), reason('r4', 'Reforma do templo', 'igr'), reason('r5', 'Viagem missionária', 'igr', {notes: 'Falta o visto de duas pessoas.'})],
  [JOURNAL]: [entry('e1', -1, 'Gratidão pela família', 'Pai, obrigado por mais um dia ao lado dos meus.\nGuarda cada um deles.'), entry('e2', -3, '', 'Senhor, dá-me sabedoria para a conversa de amanhã.'), entry('e3', -36, 'Direção para o ano novo', 'Mostra-me por onde andar.')]
};
// Uma linha de letras fictícias, como a caneta mandaria.
const scribble = (x, y, words) => Array.from({length: words}, (_, word) => Array.from({length: 26}, (_, step) => [x + word * 78 + step * 2.4, y + Math.sin(step * 1.15) * 8 + Math.sin(step * .37) * 3]));

(async () => {
  const db = startDatabase();
  if (!db) { console.log('PULADO: PostgreSQL não está instalado'); return; }
  let browser;
  try {
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    const base = 'http://127.0.0.1:' + server.address().port, backend = createBackend(db, base), errors = [];
    db.addUser(ANA.id, ANA.email, ANA.name);
    for (const [key, value] of Object.entries(seed)) backend.seed(ANA, key, value);
    browser = await chromium.launch(process.env.CHROME_PATH ? {executablePath: process.env.CHROME_PATH} : {});
    const enter = async (name, options) => {
      const context = await browser.newContext({locale: 'pt-BR', serviceWorkers: 'block', deviceScaleFactor: shots ? 2 : 1, ...options});
      await backend.connect(context, ANA);
      const page = await context.newPage();
      page.setDefaultTimeout(10000);
      page.on('pageerror', error => errors.push(`${name}: ${error.stack}`));
      await page.goto(base + '/');
      await page.locator('#home-screen').waitFor({state: 'visible'});
      await page.waitForFunction(() => document.querySelector('[data-sync-chip]')?.dataset.state === 'synced' && localStorage.getItem('teleios-offline-owner-v1'));
      await page.locator('[data-home-target="prayer"]').click();
      await page.locator('#prayer-screen').waitFor({state: 'visible'});
      return page;
    };
    const tablet = await enter('tablet', {viewport: {width: 1280, height: 800}}), phone = await enter('celular', {viewport: {width: 390, height: 844}, hasTouch: true, isMobile: true});
    const shot = async (page, name) => { if (shots) { await page.waitForTimeout(500); await page.screenshot({path: path.join(shots, name + '.png')}); } };
    const entries = page => page.evaluate(key => JSON.parse(localStorage.getItem(key)), JOURNAL), panel = page => page.locator('#prayer-journal-panel'), key = (page, name) => page.locator(`#prayer-screen [data-pr-key="${name}"]`), book = page => page.locator('.pj-book');
    const synced = page => page.waitForFunction(() => !localStorage.getItem('teleios-pending-edits-v1') && document.querySelector('[data-sync-chip]').dataset.state === 'synced');
    const ink = page => page.evaluate(() => new Promise((resolve, reject) => { const open = indexedDB.open('teleios-prayer-ink-v1', 1); open.onerror = reject; open.onsuccess = () => { const all = open.result.transaction('ink').objectStore('ink').getAll(); all.onsuccess = () => { open.result.close(); resolve(all.result); }; }; }));
    const inkSynced = async (page, id, strokes) => { for (let i = 0; i < 80; i++) { const record = (await ink(page)).find(item => item.id === id); if (record && !record.pending && record.data?.strokes.length === strokes) return record; await page.waitForTimeout(150); } assert.fail(`manuscrito com ${strokes} traços não chegou: ${JSON.stringify((await ink(page)).map(item => [item.id, item.pending, item.data?.strokes.length]))}`); };
    const write = async (page, lines) => { await page.evaluate(lines => { const canvas = [...document.querySelectorAll('.pj-ink canvas')].find(item => item.offsetParent), box = canvas.getBoundingClientRect(), scale = box.width / 680; const send = (type, [x, y], pressure) => canvas.dispatchEvent(new PointerEvent(type, {bubbles: true, cancelable: true, pointerId: 7, pointerType: 'pen', isPrimary: true, button: type === 'pointermove' ? -1 : 0, buttons: type === 'pointerup' ? 0 : 1, pressure, clientX: box.left + x * scale, clientY: box.top + y * scale})); for (const line of lines) { send('pointerdown', line[0], .4); line.slice(1).forEach((point, index) => send('pointermove', point, .35 + .3 * Math.abs(Math.sin(index / 4)))); send('pointerup', line.at(-1), 0); } }, lines); };
    const fits = async page => assert.ok(await page.evaluate(() => [document.querySelector('#prayer-screen'), document.querySelector('.pj-panel:not([hidden]) .pj-panel-body')].filter(Boolean).every(box => box.scrollWidth <= box.clientWidth + 1)), 'sem rolagem lateral');
    const cut = route => route.abort('internetdisconnected'), network = async (page, on) => { if (on) await page.context().unroute(/supabase\.co/, cut); else await page.context().route(/supabase\.co/, cut); await page.context().setOffline(!on); };

    // 1. O painel divide a tela e nada é gravado antes de escrever
    const sides = page => page.locator('.panel-side-dialog'), saved = page => page.evaluate(() => JSON.parse(localStorage.getItem('canvas-biblico-prayer-journal-side-v1'))), boxes = page => page.evaluate(() => Object.fromEntries(Object.entries({bar: '.library-header', guide: '.pr-guide-top', main: '.prayer-main', scroll: '.pr-guide-scroll', panel: '.pj-panel'}).map(([name, selector]) => [name, document.querySelector('#prayer-screen ' + selector)?.getBoundingClientRect().toJSON()])));
    await key(tablet, 'journal').click(); await sides(tablet).waitFor(); await shot(tablet, '00-pergunta-tablet'); await sides(tablet).locator('[data-side="left"]').click(); await panel(tablet).waitFor(); await fits(tablet);
    let at = await boxes(tablet); assert.ok(at.bar.width === 1280 && at.panel.top >= at.bar.bottom && at.panel.bottom <= 800, 'a barra do topo fica inteira e o diário abaixo dela'); assert.ok(at.panel.right <= at.main.left, 'à esquerda'); await shot(tablet, '00-tablet-esquerda');
    await panel(tablet).locator('[data-pj="side"]').click(); assert.deepEqual(await saved(tablet), {side: 'right', portraitSide: 'bottom', asked: {landscape: true, portrait: false}});
    await panel(tablet).locator('[data-pj="close"]').click(); await key(tablet, 'journal').click(); assert.equal(await sides(tablet).count(), 0, 'pergunta uma vez só');
    const head = await panel(tablet).evaluate(node => [node.querySelector('.pj-date'), node.querySelector('.pj-modes'), node.querySelector('.pj-title')].map(item => item.getBoundingClientRect().toJSON())); assert.ok(head[1].left > head[0].right - 1 && head[1].bottom <= head[2].top + 1, 'Digitar e Manuscrito à direita da data, acima do título');
    const split = await tablet.evaluate(() => [document.querySelector('.prayer-main').getBoundingClientRect().right, document.querySelector('.pj-panel').getBoundingClientRect().left]);
    assert.ok(split[0] <= split[1] + 1, 'a tela e o diário ficam lado a lado'); assert.equal((await entries(tablet)).length, 3);
    await panel(tablet).locator('.pj-title').fill('Pela saúde da Marina'); await panel(tablet).locator('.pj-text + .md-surface').fill('Senhor, cuida da Marina nesta recuperação.\nDá paciência à família e sabedoria aos médicos.');
    await panel(tablet).getByText('Salvo', {exact: true}).waitFor(); await shot(tablet, '01-tablet-digitado');
    const [first] = (await entries(tablet)).filter(item => item.date === day(0)); assert.equal(first.title, 'Pela saúde da Marina');
    await synced(tablet); await phone.waitForFunction(([key, id]) => localStorage.getItem(key).includes(id), [JOURNAL, first.id]);

    // 2. Manuscrito: os traços ficam fora do localStorage e chegam ao outro aparelho na mesma folha
    await panel(tablet).locator('[data-pj-mode="ink"]').click(); await panel(tablet).locator('canvas').waitFor(); await tablet.waitForTimeout(200);
    await write(tablet, [...scribble(40, 54, 6), ...scribble(40, 118, 5), ...scribble(40, 182, 6)]); await inkSynced(tablet, first.id, 17); await synced(tablet); await shot(tablet, '02-tablet-manuscrito');
    assert.ok(!(await tablet.evaluate(() => Object.keys(localStorage).join())).includes(INK)); assert.ok((await tablet.evaluate(key => localStorage.getItem(key).length, JOURNAL)) < 3000, 'o localStorage não guarda os traços');
    const there = await inkSynced(phone, first.id, 17), here = (await ink(tablet)).find(item => item.id === first.id); assert.deepEqual(there.data, here.data);
    await key(phone, 'journal').click(); await sides(phone).waitFor(); await shot(phone, '02-pergunta-celular'); await sides(phone).locator('[data-side="bottom"]').click(); await panel(phone).waitFor(); await fits(phone); assert.equal(await panel(phone).locator('.pj-title').inputValue(), 'Pela saúde da Marina'); await shot(phone, '03-celular-painel');
    await panel(phone).locator('[data-pj-mode="ink"]').click(); await panel(phone).locator('canvas').waitFor(); await phone.waitForTimeout(200);
    assert.ok(await phone.evaluate(() => { const box = document.querySelector('.pj-ink canvas').getBoundingClientRect(); return box.right <= innerWidth && box.width < 400; }), 'a folha inteira cabe no celular'); await shot(phone, '04-celular-manuscrito');

    // 3. Os dois escrevem na mesma folha e no mesmo texto; o celular está sem internet
    await network(phone, false); await phone.waitForFunction(() => document.querySelector('[data-sync-chip]').textContent.includes('salvo neste aparelho'));
    await write(phone, scribble(40, 246, 2)); await phone.waitForTimeout(700); await panel(phone).locator('[data-pj-mode="text"]').click(); await panel(phone).locator('.pj-text + .md-surface').press('Control+End'); await panel(phone).locator('.pj-text + .md-surface').pressSequentially('\nAmém.'); await panel(phone).getByText('Salvo', {exact: true}).waitFor();
    await write(tablet, scribble(40, 310, 3)); await inkSynced(tablet, first.id, 20); await panel(tablet).locator('.pj-title').fill('Pela saúde da Marina Exemplo'); await panel(tablet).getByText('Salvo', {exact: true}).waitFor(); await synced(tablet);
    await network(phone, true); await synced(phone); await inkSynced(phone, first.id, 22); await inkSynced(tablet, first.id, 22);
    for (const page of [phone, tablet]) { await page.waitForFunction(([key, id]) => { const item = JSON.parse(localStorage.getItem(key)).find(entry => entry.id === id); return item.text.endsWith('Amém.') && item.title.endsWith('Exemplo') && item.strokes === 22; }, [JOURNAL, first.id]); }
    assert.equal((await entries(tablet)).length, 4, 'o dia continua com uma entrada só'); assert.equal(await panel(phone).locator('.pj-title').inputValue(), 'Pela saúde da Marina Exemplo');
    // Apagar um traço não o traz de volta
    await panel(tablet).locator('[data-hw-undo]').click(); await inkSynced(tablet, first.id, 21); await inkSynced(phone, first.id, 21);

    // 4. Motivos e Orar agora também dividem a tela; em pé, o diário fica embaixo
    await key(tablet, 'tab-list').click(); assert.ok(await panel(tablet).isVisible()); await fits(tablet); await shot(tablet, '05-tablet-motivos');
    await key(tablet, 'tab-today').click(); await shot(tablet, '05-tablet-hoje'); await key(tablet, 'focus').click(); assert.ok(await panel(tablet).isVisible()); const step = await tablet.locator('.pr-step-count').innerText();
    await panel(tablet).locator('[data-pj-mode="text"]').click(); await panel(tablet).locator('.pj-text + .md-surface').press('ArrowRight'); assert.equal(await tablet.locator('.pr-step-count').innerText(), step, 'escrever não troca o motivo'); await shot(tablet, '06-tablet-orar-agora');
    at = await boxes(tablet); assert.ok(at.guide.width === 1280 && at.panel.top >= at.guide.bottom && at.panel.bottom < 800 && at.scroll.right <= at.panel.left + 1, 'o andamento fica inteiro no alto'); await panel(tablet).locator('[data-pj="side"]').click(); at = await boxes(tablet); assert.ok(at.panel.right <= at.scroll.left + 1); await shot(tablet, '06-tablet-orar-agora-esquerda'); await panel(tablet).locator('[data-pj="side"]').click();
    await tablet.setViewportSize({width: 800, height: 1280}); await tablet.waitForTimeout(200); await shot(tablet, '07-tablet-em-pe-orar-agora'); await tablet.locator('.pr-guide-top [data-pr="focus"]').click(); await fits(tablet); await shot(tablet, '08-tablet-em-pe'); at = await boxes(tablet); assert.ok(Math.abs(at.panel.bottom - 1280) < 1.5 && at.panel.top > at.bar.bottom);
    await panel(tablet).locator('[data-pj="side"]').click(); at = await boxes(tablet); assert.ok(Math.abs(at.panel.top - at.bar.bottom) < 1.5 && at.main.top >= at.panel.bottom - 1); await shot(tablet, '08-tablet-em-pe-em-cima'); await key(tablet, 'focus').click(); await shot(tablet, '08-tablet-em-pe-em-cima-orar'); at = await boxes(tablet); assert.ok(at.panel.top >= at.guide.bottom - 1 && at.scroll.top >= at.panel.bottom - 1); await tablet.locator('.pr-guide-top [data-pr="focus"]').click(); await panel(tablet).locator('[data-pj="expand"]').click(); await shot(tablet, '08-ampliado'); at = await boxes(tablet); assert.ok(Math.abs(at.panel.top - at.bar.bottom) < 1.5 && at.panel.width === 800); await panel(tablet).locator('[data-pj="expand"]').click(); await panel(tablet).locator('[data-pj="side"]').click();
    await tablet.setViewportSize({width: 1280, height: 800});

    // 5. Outra oração no mesmo dia e o caderno
    await panel(tablet).locator('[data-pj="new"]').click(); assert.equal(await panel(tablet).locator('.pj-title').inputValue(), ''); await panel(tablet).locator('.pj-text + .md-surface').fill('Obrigado pela notícia de hoje à tarde.'); await panel(tablet).getByText('Salvo', {exact: true}).waitFor(); assert.equal((await entries(tablet)).length, 5);
    await panel(tablet).locator('[data-pj="book"]').click(); await book(tablet).waitFor(); assert.equal(await panel(tablet).isVisible(), false); await fits(tablet);
    assert.equal(await book(tablet).locator('.pj-item').count(), 5); assert.equal(await book(tablet).locator('.pj-place').innerText(), '5 de 5');
    await book(tablet).locator('[data-pj="older"]').click(); assert.equal(await book(tablet).locator('.pj-title').inputValue(), 'Pela saúde da Marina Exemplo'); await shot(tablet, '09-tablet-caderno');
    await book(tablet).locator('[data-pj-mode="ink"]').click(); await book(tablet).locator('canvas').waitFor(); await shot(tablet, '10-tablet-caderno-manuscrito');
    // Por data
    if (day(-1).slice(0, 7) !== day(0).slice(0, 7)) await book(tablet).locator('[data-pj="month"][data-id="-1"]').click();
    await book(tablet).locator(`[data-pj="day"][data-id="${day(-1)}"]`).click(); assert.equal(await book(tablet).locator('.pj-title').inputValue(), 'Gratidão pela família');
    // Um dia sem registro abre uma folha em branco, que só é guardada se a pessoa escrever
    if (day(-2).slice(0, 7) !== day(-1).slice(0, 7)) await book(tablet).locator('[data-pj="month"][data-id="-1"]').click();
    await book(tablet).locator(`[data-pj="day"][data-id="${day(-2)}"]`).click(); assert.equal(await book(tablet).locator('.pj-place').innerText(), 'Nova oração'); assert.equal((await entries(tablet)).length, 5);
    await book(tablet).locator('[data-pj="older"]').click(); assert.match(await book(tablet).locator('.pj-text').inputValue(), /sabedoria para a conversa/);
    // Por título, sem acento; o texto também vale
    await book(tablet).locator('[data-pj-search]').fill('direcao'); assert.equal(await book(tablet).locator('.pj-item').count(), 1); await book(tablet).locator('.pj-item').click(); assert.equal(await book(tablet).locator('.pj-text').inputValue(), 'Mostra-me por onde andar.'); await shot(tablet, '11-tablet-busca');
    await book(tablet).locator('[data-pj-search]').fill('sabedoria'); assert.equal(await book(tablet).locator('.pj-item').count(), 2); await book(tablet).locator('[data-pj-search]').fill('');
    await tablet.keyboard.press('Control+k'); await tablet.locator('.quick-search-dialog input').fill('gratidao familia'); await tablet.locator('.quick-search-dialog').getByText('Gratidão pela família').first().click(); await tablet.waitForFunction(() => document.querySelector('.pj-book .pj-title')?.value === 'Gratidão pela família');

    // 6. No celular, uma coisa por vez, e o Voltar retorna à lista
    await synced(tablet); await phone.waitForFunction(key => JSON.parse(localStorage.getItem(key)).length === 5, JOURNAL);
    await key(phone, 'tab-journal').click(); await book(phone).locator('.pj-side').waitFor(); await fits(phone); await shot(phone, '12-celular-caderno'); assert.equal(await book(phone).locator('.pj-page').isVisible(), false);
    await book(phone).locator('.pj-item').nth(1).click(); await book(phone).locator('.pj-page').waitFor(); await fits(phone); await shot(phone, '13-celular-pagina'); await phone.waitForFunction(() => history.state?.teleios?.item === 'page');
    await phone.goBack(); await book(phone).locator('.pj-side').waitFor(); assert.ok(await phone.locator('#prayer-screen').isVisible());

    // 7. Excluir leva junto a folha manuscrita, nos dois aparelhos e na conta
    await book(tablet).locator(`.pj-item[data-id="${first.id}"]`).click(); await book(tablet).locator('[data-pj="delete"]').click(); await tablet.locator('#app-confirm-dialog [value="confirm"]').click(); await synced(tablet);
    await phone.waitForFunction(([key, id]) => !localStorage.getItem(key).includes(id), [JOURNAL, first.id]);
    for (let i = 0; i < 60 && (Number(db.psql(`select count(*) from public.user_app_state where storage_key like '${INK}%'`)) || (await ink(phone)).length); i++) await phone.waitForTimeout(150);
    assert.equal(Number(db.psql(`select count(*) from public.user_app_state where storage_key like '${INK}%'`)), 0); assert.equal((await ink(phone)).length, 0);

    // 8. A escolha de dividir a tela vale na próxima abertura; tema escuro
    await tablet.reload(); await tablet.locator('#home-screen').waitFor({state: 'visible'}); await tablet.locator('[data-home-target="prayer"]').click(); await panel(tablet).waitFor(); assert.match(await panel(tablet).locator('.pj-text').inputValue(), /notícia de hoje/);
    await tablet.evaluate(() => document.body.classList.add('dark-theme')); await shot(tablet, '14-escuro-painel'); await key(tablet, 'tab-journal').click(); await shot(tablet, '15-escuro-caderno');
    // Com o diário ao lado, os botões do cabeçalho não cobrem o título
    await key(tablet, 'tab-today').click();
    for (const width of [870, 1000, 1180, 1280]) { await tablet.setViewportSize({width, height: 800}); assert.ok(await tablet.evaluate(() => { const range = document.createRange(); range.selectNodeContents(document.querySelector('#prayer-title')); return range.getBoundingClientRect().right <= document.querySelector('#prayer-screen .rp-head-actions').getBoundingClientRect().left; }), 'título livre em ' + width); }
    await panel(tablet).locator('[data-pj="close"]').click(); assert.equal(await panel(tablet).isVisible(), false); await fits(tablet);
    assert.deepEqual(errors, []);
    console.log('PASS: diário de oração, manuscrito e caderno');
  } finally { await browser?.close(); db.stop?.(); server.closeAllConnections(); server.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; server.close(); });
