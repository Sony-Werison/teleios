// Histórico de alterações nas telas: duas contas mudam os mesmos itens e veem quem mudou o quê. Nomes fictícios.
const {chromium} = require('./support/browser.cjs');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises'), http = require('node:http'), path = require('node:path');
const {startDatabase} = require('./support/sharing-db.cjs'), {createBackend} = require('./support/fake-supabase.cjs');
const root = path.resolve(__dirname, '..'), shots = process.env.SHOTS;
const mime = {'.js': 'text/javascript', '.css': 'text/css', '.html': 'text/html', '.png': 'image/png', '.jpg': 'image/jpeg', '.woff2': 'font/woff2', '.svg': 'image/svg+xml'};
const server = http.createServer(async (req, res) => { try { const name = decodeURIComponent(new URL(req.url, 'http://local.test').pathname), file = path.resolve(root, '.' + (name === '/' ? '/index.html' : name)); if (!file.startsWith(root + path.sep)) throw new Error(); const body = await fs.readFile(file); res.setHeader('Content-Type', mime[path.extname(file)] || 'application/octet-stream'); res.end(body); } catch { res.writeHead(404); res.end(); } });
const ANA = {id: '00000000-0000-4000-8000-00000000000a', email: 'ana@exemplo.com', name: 'Ana Lima'}, BETO = {id: '00000000-0000-4000-8000-00000000000b', email: 'beto@exemplo.com', name: 'Beto Reis'};
const K = {sermon: 'canvas-biblico-sermon-library-v1', plan: 'canvas-biblico-reading-plans-v1', book: 'canvas-biblico-bookshelf-v1', items: 'canvas-biblico-prayer-items-v1', categories: 'canvas-biblico-prayer-categories-v1', notes: 'canvas-biblico-scripture-notes-v1'};
const at = '2026-01-02T00:00:00.000Z', shared = id => `s~${ANA.id}~${id}`;
const seed = {
  [K.sermon]: [{id: 's1', title: 'A esperança viva', updatedAt: at, data: {sermonTitle: 'A esperança viva', sermonOutlineHtml: '<h2>Introdução</h2><p>A ressurreição de Cristo é a base da nossa esperança.</p><p>Segunda parte</p>'}}],
  [K.plan]: [{id: 'p1', name: 'Rute em família', range: 'Rt 1-4', completed: [], createdAt: at, updatedAt: at}],
  [K.book]: [{id: 'b1', title: 'O peregrino', author: 'John Bunyan', status: 'want', createdAt: at, updatedAt: at, summary: {theme: 'Uma viagem', thesis: '', chapters: [{id: 'c1', title: 'A cidade', argument: '', sections: []}]}}],
  [K.categories]: [{id: 'fam', name: 'Família', updatedAt: at}],
  [K.items]: [{id: 'mae', kind: 'person', title: 'Mãe', categoryId: 'fam', createdAt: at, updatedAt: at}, {id: 'saude', kind: 'reason', title: 'Saúde', notes: 'Exames marcados para fevereiro.', categoryId: 'fam', personId: 'mae', createdAt: at, updatedAt: at}],
  [K.notes]: {'offline:acf:jo:3': {breaks: [], marks: {}, notes: {}, selected: [], chapterNote: 'Nascer de novo', activeStudyNotebookId: 'n1', studyNotebooks: [{id: 'n1', name: 'Estudo de João', updatedAt: at, content: {breaks: [], marks: {}, notes: {}, chapterNote: 'Nascer de novo', updatedAt: at}}]}}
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
    for (const kind of ['sermon', 'plan', 'book', 'prayer', 'notebook']) {
      const row = db.rpc(ANA.id, 'share_content', {p_kind: kind, p_item: '', p_title: '', p_email: BETO.email, p_role: 'edit'});
      db.rpc(BETO.id, 'accept_share', {p_id: row.id});
    }
    browser = await chromium.launch(process.env.CHROME_PATH ? {executablePath: process.env.CHROME_PATH} : {});
    const enter = async (user, options = {}) => {
      const context = await browser.newContext({serviceWorkers: 'block', locale: 'pt-BR', viewport: {width: 1280, height: 800}, deviceScaleFactor: shots ? 2 : 1, ...options});
      await backend.connect(context, user);
      const page = await context.newPage(); page.setDefaultTimeout(10000);
      page.on('pageerror', error => errors.push(`${user.name}: ${error.stack}`));
      await page.goto(base + '/'); await page.locator('#home-screen').waitFor({state: 'visible'}); return page;
    };
    const ana = await enter(ANA);
    await ana.waitForFunction(() => true); await ana.waitForTimeout(2500);
    const beto = await enter(BETO);
    const shot = async (page, name) => { if (shots) { await page.waitForTimeout(500); await page.screenshot({path: path.join(shots, name + '.png')}); } };
    await beto.waitForFunction(key => JSON.parse(localStorage.getItem(key) || '[]').length === 2, K.items);
    const go = async (page, target) => { await page.evaluate(() => document.querySelectorAll('dialog[open]').forEach(dialog => dialog.close())); await page.evaluate(name => document.querySelector(`[data-home-target="${name}"], [data-nav-target="${name}"]`).click(), target); };
    const history = page => page.locator('.history-dialog');
    const close = async page => { await history(page).locator('[data-history=close]').click(); await history(page).waitFor({state: 'detached'}); };
    const logged = text => { const limit = Date.now() + 8000; return (async () => { while (Date.now() < limit) { if (db.psql('select changes::text from public.shared_history').includes(text)) return; await new Promise(done => setTimeout(done, 150)); } throw new Error('Não registrado: ' + text); })(); };

    // 1. Oração: o Beto muda um motivo da Ana; os dois veem quem foi
    const edit = async (page, key, change) => { await page.evaluate(([key, source]) => { const value = JSON.parse(localStorage.getItem(key)); new Function('value', source)(value); localStorage.setItem(key, JSON.stringify(value)); window.dispatchEvent(new CustomEvent('teleios:cloud-update', {detail: {key}})); }, [key, change]); };
    await go(beto, 'prayer'); await beto.locator('[data-pr="tab"][data-id="list"]').click(); await beto.locator('.pr-folder-open', {hasText: 'Família'}).click();
    await beto.locator('.pr-reason', {hasText: 'Saúde'}).locator('.pr-reason-body').click();
    await beto.locator('.pr-dialog [name=title]').fill('Saúde e recuperação'); await beto.locator('.pr-dialog [name=notes] + .md-surface').fill('Exames marcados para o dia 12 de março.'); await beto.locator('.pr-dialog [type=submit]').click();
    await logged('Saúde e recuperação');
    await go(ana, 'prayer'); await ana.locator('[data-pr="tab"][data-id="list"]').click(); await ana.locator('.pr-folder-open', {hasText: 'Família'}).click();
    await ana.locator('.pr-reason', {hasText: 'Saúde e recuperação'}).locator('[data-pr="menu"]').click(); await shot(ana, '1-menu');
    await ana.locator('.pr-menu [data-pr="log"]').click();
    const first = history(ana).locator('.history-entry').first();
    await first.getByText('Beto Reis').waitFor(); assert.match(await first.textContent(), /Título.*e recuperação.*Anotações.*fevereiro.*março/s);
    assert.match(await history(ana).locator('.history-entry').last().textContent(), /Você compartilhou/);
    await shot(ana, '2-oracao'); await close(ana);
    // Categoria reúne o que há dentro dela, e o nome do motivo aparece
    await ana.locator('[data-pr-key="menu-category-fam"]:visible').first().click(); await ana.locator('.pr-menu [data-pr="log-category"]').click();
    await history(ana).getByText('alterou “Saúde e recuperação”').waitFor(); await close(ana);

    // 2. Sermão, livro, plano e caderno
    await go(beto, 'sermons'); await beto.locator('[data-sermon-row] [data-open-sermon]').first().click(); await beto.locator('[data-stage="esboco"]').first().click();
    await beto.locator('.pulpit-reading').first().getByText('Segunda parte').click(); await beto.keyboard.press('End'); await beto.keyboard.type(': a herança que não se corrompe');
    await logged('a herança que não se corrompe'); await beto.waitForTimeout(700);
    await go(ana, 'sermons'); await ana.locator('[data-sermon-row] .library-delete').first().click(); await ana.locator('.library-row-menu:popover-open [data-share-history]').click();
    await history(ana).getByText('Esboço').waitFor(); assert.equal(await history(ana).locator('.history-entry').first().locator('ins').textContent(), ': a herança que não se corrompe'); await shot(ana, '3-sermao'); await close(ana);

    // Abrir o sermão não conta como alteração de quem só abriu
    await ana.locator('[data-sermon-row] [data-open-sermon]').first().click(); await ana.waitForTimeout(2000);
    assert.equal(db.psql("select count(*) from public.shared_history where kind = 'sermon' and action = 'edited' and actor_name = 'Ana Lima'"), '0');
    await go(beto, 'plans');
    await edit(beto, K.plan, "value[0].completed=['rt:1','rt:2'];value[0].updatedAt=new Date().toISOString()"); await logged('rt:2');
    await go(ana, 'plans'); await ana.locator('[data-rp-card-menu="p1"]').first().click(); await ana.locator('[data-rp-card-menu-panel="p1"] [data-share-history]').click();
    await history(ana).getByText('Rute 1, Rute 2').waitFor(); await close(ana);

    await edit(beto, K.book, "value[0].status='reading';value[0].summary.chapters[0].argument='A cidade não satisfaz o coração.'"); await logged('não satisfaz');
    await go(ana, 'books'); await ana.locator('[data-bs-open-book="b1"]').first().click(); await ana.locator('[data-share-kind="book"]:visible').first().click();
    await ana.locator('.share-dialog [data-share-history]').click(); await history(ana).getByText('Argumento de “A cidade”').waitFor(); assert.match(await history(ana).textContent(), /Quero ler.*Lendo/s); await shot(ana, '4-livro'); await close(ana);

    await edit(beto, K.notes, "const data=value['offline:acf:jo:3'],entry=data.studyNotebooks[0];entry.content.chapterNote='Nascer de novo, da água e do Espírito';entry.content.marks={3:[{start:0,end:4,backgroundColor:'#ffee88'}]};data.chapterNote=entry.content.chapterNote;data.marks=entry.content.marks"); await logged('da água e do');
    const notebookLog = async () => { await go(ana, 'notebooks'); await ana.locator('[data-nb-menu="Estudo de João"]:visible').first().click(); await ana.locator('.nb-menu [data-nb-act="history"]').click(); };
    await notebookLog();
    await history(ana).getByText('Nota do capítulo').waitFor(); assert.match(await history(ana).textContent(), /João 3.*realces do versículo 3/s); await close(ana);
    // Nota livre e capa fazem parte do caderno
    const page = (part, extra) => ({id: shared('estudo de joao|' + part), notebook: 'Estudo de João', createdAt: at, updatedAt: at, ...extra}), pages = 'canvas-biblico-notebook-pages-v1';
    const put = items => beto.evaluate(([key, value]) => { localStorage.setItem(key, value); window.dispatchEvent(new CustomEvent('teleios:cloud-update', {detail: {key}})); }, [pages, JSON.stringify(items)]);
    const cover = {kind: 'cover', style: 'couro', color: 'verde', symbol: '', image: ''}, note = {kind: 'note', title: 'Ideias', text: 'Primeira linha'};
    await put([page('nota:n9', note), page('capa', cover)]);
    for (let i = 0; i < 50 && db.psql("select count(*) from public.shared_history where record_id like '%|nota:n9' or record_id like '%|capa'") !== '2'; i++) await beto.waitForTimeout(150);
    await put([page('nota:n9', {...note, text: 'Segunda linha'}), page('capa', {...cover, color: 'vinho'})]); await logged('Segunda linha'); await logged('vinho');
    await notebookLog(); await history(ana).getByText('Mudou a capa').waitFor(); assert.match(await history(ana).textContent(), /Ideias · nota livre/); assert.match(await history(ana).textContent(), /Estudo de João · capa/); await shot(ana, '4b-caderno'); await close(ana);

    // 3. Atividade recente, no celular de quem recebeu
    const phone = await enter(BETO, {viewport: {width: 390, height: 844}, hasTouch: true, isMobile: true});
    await phone.waitForFunction(key => JSON.parse(localStorage.getItem(key) || '[]').length === 1, K.book);
    await phone.evaluate(() => document.querySelector('[data-share-center]').click()); await shot(phone, '5-compartilhamentos'); await phone.locator('.share-dialog [data-share-history]').click();
    await history(phone).locator('.history-entry').nth(3).waitFor(); assert.match(await history(phone).textContent(), /Você alterou “Saúde e recuperação”/);
    assert.equal(await history(phone).getByText('compartilhou').count(), 0);
    assert.ok(await phone.evaluate(() => document.querySelector('.history-dialog .share-card').scrollWidth <= document.querySelector('.history-dialog .share-card').clientWidth), 'sem rolagem lateral');
    await shot(phone, '6-celular'); await phone.evaluate(() => document.body.classList.add('dark-theme')); await shot(phone, '7-escuro'); await close(phone);

    // 4. Servidor ainda sem a migração: avisa e o resto continua
    db.psql('drop function public.read_shared_history(uuid, text, text, timestamptz, bigint, int)');
    await phone.context().route('**/rpc/read_shared_history', route => route.fulfill({status: 404, headers: {'access-control-allow-origin': '*'}, json: {code: 'PGRST202', message: 'não existe'}}));
    await phone.locator('.share-dialog [data-share-history]').click(); await history(phone).getByText('ainda não foi ativado').waitFor(); await close(phone);
    assert.equal(await phone.locator('.share-dialog').getByText('não foi ativado').count(), 0);
    assert.deepEqual(errors, []);
    console.log('sharing-history-flow: ok');
  } finally { await browser?.close(); server.close(); db.stop(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
