// Duas pessoas, cada uma no próprio navegador, sobre a migração real em um PostgreSQL temporário. Nomes fictícios.
const {chromium}=require('./support/browser.cjs');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises'), http = require('node:http'), path = require('node:path');
const {startDatabase} = require('./support/sharing-db.cjs'), {createBackend} = require('./support/fake-supabase.cjs');
const root = path.resolve(__dirname, '..'), shots = process.env.SHOTS;
const mime = {'.js': 'text/javascript', '.css': 'text/css', '.html': 'text/html', '.png': 'image/png', '.jpg': 'image/jpeg', '.woff2': 'font/woff2', '.svg': 'image/svg+xml'};
const server = http.createServer(async (req, res) => { try { const name = decodeURIComponent(new URL(req.url, 'http://local.test').pathname), file = path.resolve(root, '.' + (name === '/' ? '/index.html' : name)); if (!file.startsWith(root + path.sep)) throw new Error(); const body = await fs.readFile(file); res.setHeader('Content-Type', mime[path.extname(file)] || 'application/octet-stream'); res.end(body); } catch { res.writeHead(404); res.end(); } });

const ANA = {id: '00000000-0000-4000-8000-00000000000a', email: 'ana@exemplo.com', name: 'Ana Lima'}, BETO = {id: '00000000-0000-4000-8000-00000000000b', email: 'beto@exemplo.com', name: 'Beto Reis'};
const K = {sermon: 'canvas-biblico-sermon-library-v1', plan: 'canvas-biblico-reading-plans-v1', book: 'canvas-biblico-bookshelf-v1', items: 'canvas-biblico-prayer-items-v1', categories: 'canvas-biblico-prayer-categories-v1', notes: 'canvas-biblico-scripture-notes-v1'};
const at = '2026-01-02T00:00:00.000Z', shared = id => `s~${ANA.id}~${id}`;
const content = note => ({breaks: [], marks: {}, notes: {}, chapterNote: note, updatedAt: at});
const seed = {
  [K.sermon]: [{id: 's1', title: 'A esperança viva', updatedAt: at, data: {sermonTitle: 'A esperança viva', sermonOutlineHtml: '<p>Primeira parte</p><p>Segunda parte</p>'}}, {id: 's2', title: 'O bom pastor', updatedAt: at, data: {sermonTitle: 'O bom pastor'}}],
  [K.plan]: [{id: 'p1', name: 'Cartas de João', range: '1Jo 1-5', completed: [], createdAt: at, updatedAt: at}, {id: 'p2', name: 'Rute em família', range: 'Rt 1-4', completed: [], createdAt: at, updatedAt: at}],
  [K.book]: [{id: 'b1', title: 'O peregrino', author: 'John Bunyan', status: 'reading', createdAt: at, updatedAt: at, typedNotes: 'Nota geral da Ana', noteSections: [{id: 'n1', title: 'Dia 1', text: 'O fardo'}, {id: 'n2', title: 'À mão', text: '', handwriting: {template: 'lined', strokes: [{id: 'st-1', tool: 'pen', nib: 'fountain', color: 'ink-auto', width: 2.5, opacity: 1, points: [[20, 40, 0.5], [160, 60, 0.5]]}]}}], summary: {theme: 'Uma viagem', thesis: '', chapters: [{id: 'c1', title: 'A cidade', argument: '', sections: []}]}}, {id: 'b2', title: 'Livro reservado', status: 'read', createdAt: at, updatedAt: at}],
  [K.categories]: [{id: 'fam', name: 'Família', updatedAt: at}, {id: 'trab', name: 'Trabalho', updatedAt: at}],
  [K.items]: [{id: 'mae', kind: 'person', title: 'Mãe', categoryId: 'fam', createdAt: at, updatedAt: at}, {id: 'saude', kind: 'reason', title: 'Saúde', categoryId: 'fam', personId: 'mae', createdAt: at, updatedAt: at}, {id: 'chefe', kind: 'reason', title: 'Motivo reservado', categoryId: 'trab', createdAt: at, updatedAt: at}],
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
    backend.seed(BETO, K.plan, [{id: 'pb', name: 'Plano do Beto', range: 'Sl 1-10', completed: [], createdAt: at, updatedAt: at}]);
    browser = await chromium.launch(process.env.CHROME_PATH ? {executablePath: process.env.CHROME_PATH} : {});
    const enter = async (user, options = {}) => {
      const context = await browser.newContext({serviceWorkers: 'block', locale: 'pt-BR', viewport: {width: 1280, height: 800}, deviceScaleFactor: shots ? 2 : 1, ...options});
      await backend.connect(context, user);
      const page = await context.newPage();
      page.setDefaultTimeout(10000);
      page.on('pageerror', error => errors.push(`${user.name}: ${error.stack}`));
      // Uma Bíblia mínima já instalada, para abrir o capítulo de verdade
      await page.route('**/instalar-biblia.html', route => route.fulfill({contentType: 'text/html', body: '<p>'}));
      await page.goto(base + '/instalar-biblia.html');
      await page.evaluate(() => new Promise((resolve, reject) => {
        const request = indexedDB.open('teleios-offline-bibles-v1', 1);
        request.onupgradeneeded = () => request.result.createObjectStore('bibles', {keyPath: 'id'});
        request.onerror = reject;
        request.onsuccess = () => {
          const tx = request.result.transaction('bibles', 'readwrite'), verses = [1, 2, 3, 4].map(number => ({number, text: `Texto de exemplo do versículo ${number}.`}));
          tx.objectStore('bibles').put({id: 'acf', abbreviation: 'ACF', name: 'Almeida Corrigida e Fiel', books: [{id: 'jo', name: 'João', chapters: [1, 2, 3].map(number => ({number, verses}))}]});
          tx.oncomplete = () => { request.result.close(); resolve(); };
        };
      }));
      await page.goto(base + '/');
      await page.locator('#home-screen').waitFor({state: 'visible'});
      return page;
    };
    const ana = await enter(ANA), beto = await enter(BETO);
    const shot = async (page, name) => { if (shots) { await page.waitForTimeout(600); await page.screenshot({path: path.join(shots, name + '.png')}); } };
    const stored = (page, key) => page.evaluate(name => JSON.parse(localStorage.getItem(name) || 'null'), key);
    const until = (page, key, test, arg) => page.waitForFunction(({key, source, arg}) => { try { return new Function('value', 'arg', `return (${source})(value, arg)`)(JSON.parse(localStorage.getItem(key) || 'null'), arg); } catch { return false; } }, {key, source: test.toString(), arg});
    const go = async (page, target) => { await page.evaluate(() => document.querySelectorAll('dialog[open]').forEach(dialog => dialog.close())); await page.evaluate(name => document.querySelector(`[data-home-target="${name}"], [data-nav-target="${name}"]`).click(), target); };
    const invite = async (page, email, role, done = true) => {
      const dialog = page.locator('.share-dialog');
      await dialog.locator('[name=email]').fill(email); await dialog.locator('[name=role]').selectOption(role);
      await dialog.locator('[type=submit]').click(); await dialog.getByText('Convite criado').waitFor();
      if (done) await dialog.locator('[data-share-action=close]').click();
    };
    const acceptAll = async page => {
      await page.evaluate(() => document.querySelector('[data-share-center]').click());
      while (await page.locator('[data-share-action=accept]').count()) { const before = await page.locator('[data-share-action=accept]').count(); await page.locator('[data-share-action=accept]').first().click(); await page.waitForFunction(count => document.querySelectorAll('[data-share-action=accept]').length < count, before); }
      await page.locator('.share-dialog [data-share-action=close]').click();
    };

    // 1. Um sermão, para visualizar: o convite chega sem recarregar a página
    await go(ana, 'sermons');
    await ana.locator('[data-sermon-row]', {hasText: 'A esperança viva'}).locator('.library-delete').click();
    await ana.locator('.library-row-menu:popover-open [data-share-kind]').click();
    await invite(ana, 'Beto@exemplo.com', 'view', false); await shot(ana, '01-compartilhar');
    await ana.locator('.share-dialog [data-share-action=close]').click();
    await beto.locator('#share-invites').getByText('Ana Lima').waitFor(); await shot(beto, '02-convite');
    assert.equal((await stored(beto, K.sermon) || []).length, 0, 'nada aparece antes do aceite');
    await acceptAll(beto);
    await until(beto, K.sermon, (list, id) => list.length === 1 && list[0].id === id, shared('s1'));
    await go(beto, 'sermons'); await beto.locator('[data-sermon-row]', {hasText: 'De Ana · só leitura'}).waitFor(); await shot(beto, '03-biblioteca-de-quem-recebeu');
    const outline = async page => { await page.locator('[data-sermon-row] [data-open-sermon]', {hasText: 'A esperança viva'}).click(); await page.locator('[data-stage="esboco"]').first().click(); const editor = page.locator('.pulpit-reading').first(); await editor.waitFor(); return editor; };
    const betoEditor = await outline(beto);
    assert.equal(await betoEditor.getAttribute('contenteditable'), 'false', 'quem só vê não digita');
    assert.match(await betoEditor.textContent(), /Primeira parte/);
    const anaEditor = await outline(ana);
    await anaEditor.getByText('Primeira parte').click(); await ana.keyboard.press('End'); await ana.keyboard.type(' da Ana');
    await beto.waitForFunction(() => document.querySelector('.pulpit-reading')?.textContent.includes('Primeira parte da Ana'));
    await shot(beto, '04-so-leitura');
    await beto.locator('[data-workspace-tab="diagram"]').first().click(); await beto.locator('#diagram-insert-menu').waitFor({state: 'hidden'}); await beto.locator('#diagram-mindmap-open').waitFor({state: 'hidden'});
    await beto.locator('[data-stage="esboco"]').first().click();

    // 2. Vira colaborador na hora; os dois digitam ao mesmo tempo e nada se perde
    await ana.evaluate(() => document.querySelector('[data-share-sermon]').click());
    await ana.locator('[data-share-role]').selectOption('edit'); await ana.getByText('Permissão atualizada.').waitFor(); await ana.locator('.share-dialog [data-share-action=close]').click();
    await beto.waitForFunction(() => document.querySelector('.pulpit-reading')?.contentEditable === 'true');
    await anaEditor.getByText('Primeira parte da Ana').click(); await ana.keyboard.press('End');
    await betoEditor.getByText('Segunda parte').click(); await beto.keyboard.press('End');
    await Promise.all([ana.keyboard.type(' que escreve sem parar', {delay: 45}), beto.keyboard.type(' com o Beto escrevendo junto', {delay: 45})]);
    const both = () => { const text = document.querySelector('.pulpit-reading').textContent; return text.includes('Primeira parte da Ana que escreve sem parar') && text.includes('Segunda parte com o Beto escrevendo junto'); };
    await Promise.all([ana.waitForFunction(both), beto.waitForFunction(both)]);
    await shot(ana, '05-colaboracao');
    await until(ana, K.sermon, list => list.find(item => item.id === 's1').data.sermonOutlineHtml.includes('com o Beto escrevendo junto'));

    // 3. Sem internet: cada um muda um trecho e a junção acontece na volta
    backend.setOffline(BETO, true);
    await beto.keyboard.type(' offline');
    await ana.keyboard.type(' e continua'); await ana.waitForTimeout(1500);
    backend.setOffline(BETO, false);
    await beto.evaluate(() => window.dispatchEvent(new Event('online')));
    const merged = () => { const text = document.querySelector('.pulpit-reading').textContent; return text.includes('sem parar e continua') && text.includes('junto offline'); };
    await Promise.all([ana.waitForFunction(merged), beto.waitForFunction(merged)]);

    // 3b. O sermão vira aula com o Beto dentro dele: as abas mudam e o esboço continua sincronizando
    const convert = async name => { await go(ana, 'sermons'); await ana.locator('[data-sermon-row]', {hasText: 'A esperança viva'}).locator('.library-delete').click(); await ana.locator('.library-row-menu:popover-open').getByText(name, {exact: true}).click(); };
    await convert('Converter em aula');
    await beto.waitForFunction(() => document.body.classList.contains('lesson-mode')); assert.equal(await beto.locator('[data-workspace-tab="flow"]:visible').count(), 0, 'aula não tem fluxo'); assert.equal(await beto.locator('[data-workspace-tab="diagram"]:visible').count(), 1, 'aula tem diagrama');
    await ana.locator('[data-sermon-row] [data-open-sermon]', {hasText: 'A esperança viva'}).click();
    for (const page of [ana, beto]) await page.locator('.sermon-step[data-stage="esboco"]').first().click();
    await ana.locator('.pulpit-reading').press('Control+End'); await ana.keyboard.type(' Na aula.');
    await beto.waitForFunction(() => document.querySelector('.pulpit-reading')?.textContent.includes('Na aula.')); await shot(beto, '05b-aula');
    await ana.evaluate(() => document.querySelector('[data-share-sermon]').click());
    await ana.locator('[data-share-role]').selectOption('view'); await ana.getByText('Permissão atualizada.').waitFor(); await ana.locator('.share-dialog [data-share-action=close]').click();
    await beto.waitForFunction(() => document.querySelector('.pulpit-reading')?.contentEditable === 'false');
    await go(beto, 'sermons'); await beto.locator('[data-sermon-row]', {hasText: 'A esperança viva'}).locator('.library-delete').click();
    assert.deepEqual(await beto.locator('.library-row-menu:popover-open button').allTextContents().then(list => list.filter(text => /Converter|Renomear|série/.test(text))), ['Adicionar à série']); await beto.keyboard.press('Escape');
    await convert('Converter em sermão');

    // 4. Estante inteira, para colaborar: inclui o que já existe e o que for criado depois
    await go(ana, 'books'); await ana.locator('#bookshelf-screen [data-share-module], .bookshelf-main [data-share-module]').first().click();
    assert.equal(await ana.locator('[name=scope]:checked').inputValue(), 'all');
    await shot(ana, '06-compartilhar-modulo'); await invite(ana, BETO.email, 'edit');
    await acceptAll(beto); await until(beto, K.book, list => list.length === 2);
    const openBook = async page => { await go(page, 'books'); await page.locator('.bookshelf-main', {hasText: 'O peregrino'}).waitFor(); await page.locator('[data-bs-open-book="b1"], [data-bs-open-book$="~b1"]').first().click(); await page.locator('[data-bs-flow-thesis] + .md-surface').waitFor(); };
    await openBook(ana); await openBook(beto);
    await ana.locator('[data-bs-flow-thesis] + .md-surface').click(); await beto.locator('[data-bs-ch-arg] + .md-surface').click();
    await Promise.all([ana.keyboard.type('A graça conduz o caminho', {delay: 40}), beto.keyboard.type('A cidade não satisfaz', {delay: 40})]);
    const fields = () => document.querySelector('[data-bs-flow-thesis]').value === 'A graça conduz o caminho' && document.querySelector('[data-bs-ch-arg]').value === 'A cidade não satisfaz';
    await Promise.all([ana.waitForFunction(fields), beto.waitForFunction(fields)]); await shot(beto, '07-livro');
    // O mesmo campo, por duas pessoas
    await ana.locator('[data-bs-flow-theme] + .md-surface').click(); await ana.keyboard.press('Home'); await beto.locator('[data-bs-flow-theme] + .md-surface').click(); await beto.keyboard.press('End');
    await ana.keyboard.type('Ana: '); await beto.keyboard.type(' longa');
    const theme = () => document.querySelector('[data-bs-flow-theme]').value === 'Ana: Uma viagem longa';
    await Promise.all([ana.waitForFunction(theme), beto.waitForFunction(theme)]);
    assert.equal(await beto.locator('[data-bs-delete-book]').count(), 0, 'só o dono exclui');
    // Só para ver: as anotações aparecem inteiras, digitadas e à mão, sem poder mudar.
    const [bookShare] = db.as(ANA.id, "select id from public.content_shares where kind = 'book'"), bookRole = async role => {
      await go(ana, 'books'); if (await ana.locator('[data-bs-back]').count()) await ana.locator('[data-bs-back]').click(); await ana.locator('#bookshelf-screen [data-share-module], .bookshelf-main [data-share-module]').first().click();
      await ana.locator(`[data-share-role="${bookShare.id}"]`).selectOption(role); await ana.getByText('Permissão atualizada.').waitFor(); await ana.locator('.share-dialog [data-share-action=close]').click();
      await beto.waitForFunction(([id, role]) => JSON.parse(localStorage['teleios-shares-v1']).find(share => share.id === id).role === role, [bookShare.id, role]);
    };
    await bookRole('view'); await beto.locator('[data-bs-back]').click(); await openBook(beto); await beto.locator('[data-bs-tab="notes"]').click();
    assert.equal(await beto.locator('[data-bs-note-general]').inputValue(), 'Nota geral da Ana'); assert.equal(await beto.locator('[data-bs-note-general]').evaluate(node => node.readOnly), true);
    await beto.locator('[data-bs-note-toggle="n1"]').click(); assert.equal(await beto.locator('[data-bs-note-text="n1"]').inputValue(), 'O fardo'); assert.equal(await beto.locator('[data-bs-note-text="n1"]').evaluate(node => node.readOnly), true);
    assert.equal(await beto.locator('[data-note-card="n2"] canvas').count(), 1); assert.equal(await beto.locator('[data-bs-inline-hw="note:n2"]').evaluate(node => node.inert), true);
    assert.equal(await beto.locator('[data-bs-add-note], [data-bs-del-note], .bs-notes [data-bs-grip]').count(), 0); await shot(beto, '07-livro-so-leitura');
    await bookRole('edit');

    // 5. Um plano, só para ver, ao lado do plano da própria pessoa
    await go(ana, 'plans'); await ana.locator('[data-rp-card-menu="p2"], [data-rp-card-menu-toggle="p2"], [aria-controls][data-rp-menu="p2"]').first().click().catch(async () => { await ana.locator('.rp-plan-card, article', {hasText: 'Rute em família'}).locator('[title="Mais opções"]').first().click(); });
    await ana.locator('[data-rp-card-menu-panel="p2"] [data-share-kind]').click(); await invite(ana, BETO.email, 'view');
    await acceptAll(beto); await go(beto, 'plans'); await beto.locator('.reading-plans-main').getByText('Rute em família').first().waitFor(); await shot(beto, '08-planos');
    assert.equal(await beto.locator('.reading-plans-main').getByText('Cartas de João').count(), 0, 'o outro plano continua só da Ana');
    await until(beto, K.plan, list => list.length === 2);

    // 6. Oração: uma categoria para colaborar
    await go(ana, 'prayer'); await ana.locator('[data-pr="tab"][data-id="list"]').click();
    await ana.locator('[data-pr-key="menu-category-fam"]').click(); await ana.locator('.pr-menu [data-pr="share-category"]').click(); await invite(ana, BETO.email, 'edit');
    // O filtro separa o que está compartilhado do que não está, nas pastas e dentro delas
    const folderNames = page => page.locator('.pr-folder-open strong').allInnerTexts(), only = (page, id) => page.locator(`[data-pr-key="share-filter-${id}"]`).click();
    await only(ana, 'shared'); assert.deepEqual(await folderNames(ana), ['Família']); await shot(ana, '09-filtro'); await only(ana, 'private'); assert.deepEqual(await folderNames(ana), ['Trabalho']);
    await ana.locator('.pr-folder-open', {hasText: 'Trabalho'}).click(); await ana.locator('.pr-list').getByText('Motivo reservado').waitFor(); await only(ana, 'shared'); await ana.getByText('Nenhum motivo compartilhado neste envelope.').waitFor(); await ana.locator('.pr-list [data-pr="share-filter"]').click(); await ana.locator('.pr-list').getByText('Motivo reservado').waitFor();
    await ana.locator('[data-pr-key="folder-back"]').click(); assert.deepEqual(await folderNames(ana), ['Família', 'Trabalho']);
    await ana.locator('.pr-folder-open', {hasText: 'Família'}).click(); await acceptAll(beto); await go(beto, 'prayer'); await beto.locator('[data-pr="tab"][data-id="list"]').click(); await only(beto, 'shared'); assert.deepEqual(await folderNames(beto), ['Família'], 'o que veio de outra pessoa também é compartilhado'); await beto.locator('.pr-folder-open', {hasText: 'Família'}).click();
    await beto.locator('.pr-list').getByText('Saúde').waitFor();
    assert.equal(await beto.getByText('Motivo reservado').count(), 0);
    await beto.locator('[aria-label="Adicionar motivo para: Mãe"]').click(); await beto.locator('.pr-inline-add input').fill('Consulta de março'); await beto.keyboard.press('Enter');
    await ana.locator('.pr-list').getByText('Consulta de março').waitFor(); await shot(ana, '09-oracao'); await shot(beto, '10-oracao-de-quem-recebeu');
    // Marcar como orado é de cada um
    await beto.locator('.pr-reason', {hasText: 'Saúde'}).locator('[data-pr="menu"]').click(); await beto.locator('.pr-menu [data-pr="pray"]').click(); await beto.waitForTimeout(1200);
    assert.equal(Boolean((await stored(ana, K.items)).find(item => item.id === 'saude').cycleDone), false);
    assert.equal((await stored(beto, K.items)).find(item => item.id === shared('i:saude')).cycleDone, true);
    // Respondida aparece para os dois
    await beto.locator('.pr-reason', {hasText: 'Saúde'}).locator('[data-pr="menu"]').click(); await beto.locator('.pr-menu [data-pr="resolve"]').click(); await beto.locator('.pr-dialog .md-surface').fill('Exame bom'); await beto.locator('.pr-dialog [type=submit]').click();
    await until(ana, K.items, list => list.find(item => item.id === 'saude').answer === 'Exame bom');

    // 7. Um caderno
    await go(ana, 'notebooks');
    await ana.locator('[data-nb-open="Estudo de João"]').first().click(); await ana.locator('.nb-hero-actions [data-nb-act="new-note"]').click(); await ana.locator('[data-nb-note-title]').fill('Nota livre'); await ana.locator('[data-nb-note-text]').fill('Escrita pela Ana'); await ana.locator('[data-nb-back]').click();
    await ana.locator('[data-nb-act="share"]').first().click(); await invite(ana, BETO.email, 'edit');
    await acceptAll(beto);
    await until(beto, K.notes, value => value['offline:acf:jo:3'].studyNotebooks.some(item => item.content.chapterNote === 'Nascer de novo'));
    assert.ok(!JSON.stringify(await stored(beto, K.notes)).includes('Anotação reservada'), 'o outro caderno não vai junto');
    // As notas livres vão junto, e os dois escrevem nelas
    const PAGES = 'canvas-biblico-notebook-pages-v1';
    await until(beto, PAGES, list => list.some(item => item.text === 'Escrita pela Ana'));
    await go(beto, 'notebooks'); await beto.locator('[data-nb-open*="Estudo de João"]').first().click(); await beto.locator('[data-nb-note]').first().click(); await beto.locator('[data-nb-note-text]').click(); await beto.keyboard.press('Control+End'); await beto.keyboard.type(' e pelo Beto');
    await until(ana, PAGES, list => list.some(item => item.text === 'Escrita pela Ana e pelo Beto')); await beto.locator('[data-nb-back]').click(); await beto.locator('[data-nb-back]').click();
    await beto.locator('[data-nb-view="table"]').click(); await beto.locator('.study-notebook-library-list').getByText('João 3').first().waitFor(); await shot(beto, '11-cadernos');

    // Os dois na mesma nota do capítulo, ao mesmo tempo
    const openNote = async page => { await go(page, 'notebooks'); await page.evaluate(() => { while (document.querySelector('.notebook-library-screen [data-nb-back]')) document.querySelector('.notebook-library-screen [data-nb-back]').click(); }); await page.locator('[data-nb-view="table"]').click(); await page.locator('.study-notebook-library-list tbody tr', {hasText: 'Estudo de João'}).locator('button', {hasText: 'João 3'}).first().click(); await page.locator('[data-reader-chapter-note]').first().click(); await page.locator('.chapter-annotation-tab[data-tab="chapter"]').first().click(); const editor = page.locator('[data-chapter-note-editor]').first(); await editor.click(); await page.keyboard.press('Control+End'); return editor; };
    await openNote(ana); await openNote(beto); await beto.keyboard.press('Enter');
    await Promise.all([ana.keyboard.type(' pela água e pelo Espírito', {delay: 45}), beto.keyboard.type('Comparar com Ezequiel', {delay: 45})]);
    const note = () => document.querySelector('[data-chapter-note-editor]').innerText.trim() === 'Nascer de novo pela água e pelo Espírito\nComparar com Ezequiel';
    await Promise.all([ana.waitForFunction(note), beto.waitForFunction(note)]); await shot(beto, '13-nota-de-capitulo');
    // Passa a só ver: o que ele digitar não fica
    const [notebookShare] = db.as(ANA.id, "select id from public.content_shares where kind = 'notebook'");
    await ana.evaluate(() => document.querySelector('[data-share-center]').click()); await ana.locator('.share-row', {hasText: 'Estudo de João'}).locator('[data-share-action=manage]').click();
    await ana.locator(`[data-share-role="${notebookShare.id}"]`).selectOption('view'); await ana.getByText('Permissão atualizada.').waitFor(); await ana.locator('.share-dialog [data-share-action=close]').click();
    await beto.waitForFunction(id => JSON.parse(localStorage['teleios-shares-v1']).find(share => share.id === id).role === 'view', notebookShare.id);
    await beto.locator('[data-chapter-note-editor]').first().click(); await beto.keyboard.type('x'); await beto.getByText('Você pode ver este conteúdo, mas não editar.').waitFor(); await beto.waitForFunction(note);

    // 8. A conta de quem recebeu guarda só o que é dela, e tudo continua lá depois de recarregar
    await beto.waitForTimeout(2500);
    assert.ok(!db.psql(`select coalesce(string_agg(value, ''), '') from public.user_app_state where user_id = '${BETO.id}'`).match(/"id\\*":\\*"s~/), 'nada recebido entra na conta');
    await beto.reload(); await beto.locator('#home-screen').waitFor({state: 'visible'}); await beto.waitForTimeout(1500);
    assert.equal((await stored(beto, K.book)).length, 2); assert.equal((await stored(beto, K.plan)).length, 2); assert.equal((await stored(beto, K.sermon)).length, 1);
    assert.equal((await stored(beto, K.items)).find(item => item.id === shared('i:saude')).answer, 'Exame bom');
    assert.equal((await stored(ana, K.sermon)).length, 2); assert.equal((await stored(ana, K.book)).length, 2);

    // 9. Um segundo aparelho do Beto recebe tudo de novo
    const phone = await enter(BETO, {viewport: {width: 390, height: 844}, hasTouch: true, isMobile: true});
    await until(phone, K.book, list => list.length === 2);
    await phone.evaluate(() => document.querySelector('[data-share-center]').click()); await phone.locator('.share-open').first().waitFor(); await shot(phone, '12-celular'); await phone.locator('.share-dialog [data-share-action=close]').click(); await go(phone, 'sermons'); await shot(phone, '14-celular-sermoes'); await go(phone, 'prayer'); await shot(phone, '15-celular-oracao'); if (shots) { await phone.evaluate(() => document.body.classList.add('dark-theme')); await phone.locator('[data-pr-key="menu-head-"]').click(); await phone.locator('.pr-menu [data-pr="share-all"]').click(); await shot(phone, '16-celular-escuro'); await phone.locator('.share-dialog [data-share-action=close]').click(); } await phone.evaluate(() => document.querySelector('[data-share-center]').click());
    assert.ok(await phone.evaluate(() => { const card = document.querySelector('.share-card'); return card.scrollWidth <= card.clientWidth; }), 'sem rolagem lateral');
    await phone.context().close();

    // 10. A dona exclui um livro e revoga a estante: some de quem recebeu, e a dona não perde nada
    await go(ana, 'books'); await ana.evaluate(key => localStorage.setItem(key, JSON.stringify(JSON.parse(localStorage.getItem(key)).filter(item => item.id !== 'b2'))), K.book);
    await until(beto, K.book, list => list.length === 1);
    await ana.locator('.bookshelf-main [data-share-module], .rp-detail-nav').first().waitFor();
    await ana.evaluate(() => document.querySelector('[data-share-center]').click()); await ana.locator('.share-row', {hasText: 'Toda a estante'}).locator('[data-share-action=manage]').click();
    await ana.locator('[data-share-action=revoke]').click(); await ana.locator('#app-confirm-dialog button[value="confirm"]').click(); await ana.getByText('Acesso removido.').waitFor();
    await until(beto, K.book, list => !list || list.length === 0);
    assert.equal((await stored(ana, K.book)).length, 1);
    assert.deepEqual(errors, []);
    console.log('PASS: convites, permissões, colaboração simultânea, offline, conta e revogação');
  } finally {
    await browser?.close(); server.close(); db.stop();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
