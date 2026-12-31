// Escolher tudo ou uma parte em cada módulo, com uma lista de oração grande. Duas contas, nomes fictícios.
const {chromium} = require('./support/browser.cjs');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises'), http = require('node:http'), path = require('node:path');
const {startDatabase} = require('./support/sharing-db.cjs'), {createBackend} = require('./support/fake-supabase.cjs');
const root = path.resolve(__dirname, '..'), shots = process.env.SHOTS;
const mime = {'.js': 'text/javascript', '.css': 'text/css', '.html': 'text/html', '.png': 'image/png', '.jpg': 'image/jpeg', '.woff2': 'font/woff2', '.svg': 'image/svg+xml'};
const server = http.createServer(async (req, res) => { try { const name = decodeURIComponent(new URL(req.url, 'http://local.test').pathname), file = path.resolve(root, '.' + (name === '/' ? '/index.html' : name)); if (!file.startsWith(root + path.sep)) throw new Error(); const body = await fs.readFile(file); res.setHeader('Content-Type', mime[path.extname(file)] || 'application/octet-stream'); res.end(body); } catch { res.writeHead(404); res.end(); } });
const ANA = {id: '00000000-0000-4000-8000-00000000000a', email: 'ana@exemplo.com', name: 'Ana Lima'}, BETO = {id: '00000000-0000-4000-8000-00000000000b', email: 'beto@exemplo.com', name: 'Beto Reis'};
const K = {sermon: 'canvas-biblico-sermon-library-v1', series: 'canvas-biblico-sermon-series-v1', plan: 'canvas-biblico-reading-plans-v1', book: 'canvas-biblico-bookshelf-v1', items: 'canvas-biblico-prayer-items-v1', categories: 'canvas-biblico-prayer-categories-v1', notes: 'canvas-biblico-scripture-notes-v1'};
const at = '2026-01-02T00:00:00.000Z';
const categories = ['Família', 'Igreja', 'Missões', 'Trabalho'], names = ['Marta', 'Davi', 'Lídia', 'Tomé', 'Rute', 'Silas', 'Priscila', 'Natã'], themes = ['Saúde', 'Direção nos estudos', 'Gratidão', 'Emprego'];
const items = categories.flatMap((_, c) => [...names.slice(0, 6).flatMap((name, n) => [
  {id: `z${c}${n}`, kind: 'person', title: `${name} ${'ABCD'[c]}.`, categoryId: `c${c}`, createdAt: at, updatedAt: at},
  ...themes.map((theme, t) => ({id: `a${c}${n}${t}`, kind: 'reason', title: theme, categoryId: `c${c}`, personId: `z${c}${n}`, createdAt: at, updatedAt: at}))]),
  {id: `solto${c}`, kind: 'reason', title: `Projeto de ${categories[c].toLowerCase()}`, categoryId: `c${c}`, createdAt: at, updatedAt: at}]);
const content = note => ({breaks: [], marks: {}, notes: {}, chapterNote: note, updatedAt: at});
const seed = {
  [K.series]: [{id: 'se1', name: 'Carta aos Efésios'}],
  [K.sermon]: [...[1, 2, 3].map(n => ({id: `s${n}`, title: `Efésios ${n}`, seriesId: 'se1', seriesOrder: n, updatedAt: at, data: {sermonTitle: `Efésios ${n}`}})), {id: 's9', title: 'O bom pastor', updatedAt: at, data: {sermonTitle: 'O bom pastor'}}],
  [K.plan]: [['p1', 'Cartas de João', '1Jo 1-5'], ['p2', 'Rute em família', 'Rt 1-4'], ['p3', 'Salmos do mês', 'Sl 1-30']].map(([id, name, range]) => ({id, name, range, completed: [], createdAt: at, updatedAt: at})),
  [K.book]: [['b1', 'O peregrino', 'John Bunyan'], ['b2', 'Livro reservado', 'Autor']].map(([id, title, author]) => ({id, title, author, status: 'read', createdAt: at, updatedAt: at})),
  [K.categories]: categories.map((name, c) => ({id: `c${c}`, name, updatedAt: at})), [K.items]: items,
  [K.notes]: {'offline:acf:jo:3': {breaks: [], marks: {}, notes: {}, selected: [], chapterNote: 'Nascer de novo', activeStudyNotebookId: 'n1', studyNotebooks: [{id: 'n1', name: 'Estudo de João', updatedAt: at, content: content('Nascer de novo')}, {id: 'n2', name: 'Diário', updatedAt: at, content: content('Anotação reservada')}]}}
};

(async () => {
  const db = startDatabase();
  if (!db) { console.log('PULADO: PostgreSQL não está instalado'); return; }
  let browser;
  try {
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    const base = 'http://127.0.0.1:' + server.address().port, backend = createBackend(db, base), errors = [];
    for (const user of [ANA, BETO]) db.addUser(user.id, user.email, user.name);
    for (const [key, value] of Object.entries(seed)) backend.seed(ANA, key, value);
    browser = await chromium.launch(process.env.CHROME_PATH ? {executablePath: process.env.CHROME_PATH} : {});
    const enter = async (user, options = {}) => {
      const context = await browser.newContext({serviceWorkers: 'block', locale: 'pt-BR', viewport: {width: 1280, height: 800}, deviceScaleFactor: shots ? 2 : 1, ...options});
      await backend.connect(context, user);
      const page = await context.newPage(); page.setDefaultTimeout(15000);
      page.on('pageerror', error => errors.push(`${user.name}: ${error.stack}`));
      await page.goto(base + '/'); await page.locator('#home-screen').waitFor({state: 'visible'}); return page;
    };
    const ana = await enter(ANA), beto = await enter(BETO), dialog = ana.locator('.share-dialog');
    const shot = async (page, name) => { if (shots) { await page.waitForTimeout(600); await page.screenshot({path: path.join(shots, name + '.png')}); } };
    const stored = (page, key) => page.evaluate(name => JSON.parse(localStorage.getItem(name) || '[]'), key);
    const count = (page, key, total) => page.waitForFunction(([key, total]) => JSON.parse(localStorage.getItem(key) || '[]').length === total, [key, total], {timeout: 60000});
    const go = async (page, target) => { await page.evaluate(() => document.querySelectorAll('dialog[open]').forEach(item => item.close())); await page.evaluate(name => document.querySelector(`[data-home-target="${name}"], [data-nav-target="${name}"]`).click(), target); };
    const openShare = async (page, screen, kind) => { await go(page, screen); if (kind === 'prayer' && page.viewportSize().width <= 480) { await page.locator('[data-pr-key="menu-head-"]').click(); await page.locator('.pr-menu [data-pr="share-all"]').click(); return; } await page.locator(`[data-share-module][data-share-kind="${kind}"]:visible`).first().click(); };
    const node = title => dialog.locator('.share-node-row label', {has: ana.getByText(title, {exact: true})}).locator('input');
    const send = async (email = BETO.email) => { await dialog.locator('[name=email]').fill(email); await dialog.locator('[type=submit]').click(); await dialog.getByText('Convite criado').waitFor(); };
    const acceptAll = async () => {
      await beto.evaluate(() => document.querySelector('[data-share-center]').click());
      await beto.locator('[data-share-action=accept]').first().waitFor();
      while (await beto.locator('[data-share-action=accept]').count()) { const before = await beto.locator('[data-share-action=accept]').count(); await beto.waitForFunction(() => !document.querySelector('.share-dialog[aria-busy]')); await beto.locator('[data-share-action=accept]').first().click(); await beto.waitForFunction(total => document.querySelectorAll('[data-share-action=accept]').length < total, before); }
      await beto.locator('.share-dialog [data-share-action=close]').click();
    };

    // 1. Oração: duas categorias e uma pessoa de outra
    await openShare(ana, 'prayer', 'prayer');
    assert.equal(await dialog.locator('[name=scope]:checked').inputValue(), 'all'); await shot(ana, '01-tudo');
    await dialog.locator('[name=scope][value=some]').check();
    await dialog.locator('[name=email]').fill(BETO.email); await dialog.locator('[type=submit]').click(); await dialog.getByText('Escolha o que compartilhar.').waitFor();
    await node('Família').check(); await node('Igreja').check();
    await dialog.locator('[aria-label="Mostrar o que há em Missões"]').click();
    await node('Marta C.').check();
    assert.equal(await node('Missões').evaluate(input => input.indeterminate), true, 'categoria com só uma parte');
    assert.equal(await dialog.locator('[data-share-picked]').textContent(), '3 selecionados'); await shot(ana, '02-parte-da-oracao');
    await dialog.locator('[data-share-search]').fill('missoes'); assert.equal(await dialog.locator('.share-tree > .share-node:visible').count(), 1, 'a busca ignora acentos');
    await dialog.locator('[data-share-search]').fill('');
    await send(); await ana.locator('#share-sending').waitFor(); await shot(ana, '03-enviando');
    await beto.locator('#share-invites').getByText('3 itens de Oração').waitFor(); await shot(beto, '04-convite');
    await acceptAll();
    const whole = 2 * (6 * 5 + 1) + 5;
    await count(beto, K.items, whole); await ana.locator('#share-sending').waitFor({state: 'detached', timeout: 60000}); await beto.waitForTimeout(500);
    const got = await stored(beto, K.items), ids = new Set(got.map(item => item.id));
    assert.ok(got.filter(item => /~i:a/.test(item.id)).every(item => ids.has(item.personId)), 'todo motivo com a sua pessoa');
    assert.deepEqual((await stored(beto, K.categories)).map(item => item.name).sort(), ['De Ana', 'Família', 'Igreja']);
    await go(beto, 'prayer'); await beto.locator('[data-pr="tab"][data-id="list"]').click(); await shot(beto, '05-recebido');

    // 2. Alterar: sai uma categoria, entra outra. O que já foi aceito continua sem novo convite
    await dialog.locator('[data-share-action=change]').click(); assert.equal(await node('Família').isChecked(), true); await shot(ana, '06-alterar');
    await node('Igreja').uncheck(); await node('Trabalho').check(); await dialog.locator('[type=submit]').click(); await dialog.getByText('precisa aceitar o que é novo').waitFor();
    await count(beto, K.items, 31 + 5); await acceptAll(); await count(beto, K.items, 31 * 2 + 5);

    // 3. Planos, cadernos, livros e uma série inteira de sermões
    await openShare(ana, 'plans', 'plan'); await dialog.locator('[name=scope][value=some]').check(); await node('Rute em família').check(); await node('Salmos do mês').check(); await send(); await shot(ana, '07-planos');
    await openShare(ana, 'notebooks', 'notebook'); await dialog.locator('[name=scope][value=some]').check(); await node('Estudo de João').check(); await send(); await shot(ana, '08-cadernos');
    await openShare(ana, 'sermons', 'sermon'); await dialog.locator('[name=scope][value=some]').check(); await node('Carta aos Efésios').check(); assert.equal(await dialog.locator('[data-share-picked]').textContent(), '3 selecionados'); await send(); await shot(ana, '09-serie');
    await openShare(ana, 'books', 'book'); await dialog.locator('[name=scope][value=some]').check(); await node('O peregrino').check(); await send();
    await acceptAll();
    await count(beto, K.plan, 2); await count(beto, K.sermon, 3); await count(beto, K.book, 1);
    await beto.waitForFunction(key => (localStorage.getItem(key) || '').includes('Nascer de novo'), K.notes);
    assert.ok(!JSON.stringify(await stored(beto, K.notes)).includes('Anotação reservada'));

    // 4. De uma vez, vários módulos, pela central
    await ana.evaluate(() => document.querySelectorAll('dialog[open]').forEach(item => item.close())); await ana.evaluate(() => document.querySelector('[data-share-center]').click()); await dialog.getByText('Compartilhados por você').waitFor(); await shot(ana, '10-central');
    await dialog.locator('[data-share-action=all]').click();
    await dialog.locator('[data-share-action=kind][data-kind=plan]').click(); await dialog.locator('[name=scope][value=some]').check(); await node('Cartas de João').check();
    await dialog.locator('[data-share-action=kind][data-kind=book]').click(); await dialog.locator('[name=scope][value=all]').check(); await shot(ana, '11-varios-modulos');
    await send('caio@exemplo.com');
    assert.deepEqual(db.as(ANA.id, "select kind, item_id from public.content_shares where invitee_email = 'caio@exemplo.com' order by 1").map(row => `${row.kind}:${row.item_id}`), ['book:', 'plan:p1']);

    // 5. Celular e tema escuro
    const phone = await enter(ANA, {viewport: {width: 390, height: 844}, hasTouch: true, isMobile: true});
    for (const [screen, kind] of [['prayer', 'prayer'], ['notebooks', 'notebook'], ['plans', 'plan'], ['books', 'book'], ['sermons', 'sermon']]) {
      await openShare(phone, screen, kind); await phone.locator('[name=scope][value=some]').check();
      assert.ok(await phone.evaluate(() => { const card = document.querySelector('.share-card'); return card.scrollWidth <= card.clientWidth; }), `sem rolagem lateral: ${kind}`);
      await shot(phone, `12-celular-${kind}`); await phone.locator('.share-dialog [data-share-action=close]').click(); await shot(phone, `13-celular-tela-${kind}`);
      assert.ok(await phone.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `tela sem rolagem lateral: ${kind}`);
    }
    await phone.evaluate(() => document.body.classList.add('dark-theme')); await openShare(phone, 'prayer', 'prayer'); await phone.locator('[name=scope][value=some]').check(); await phone.locator('.share-node-toggle').first().click(); await shot(phone, '14-celular-escuro');
    assert.deepEqual(errors, []);
    console.log('PASS: partes de cada módulo, alteração, lista grande e celular');
  } finally { await browser?.close(); server.close(); db.stop(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
