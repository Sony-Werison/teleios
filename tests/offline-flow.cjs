// Um celular e um computador da mesma conta: o celular edita sem internet, fecha, abre e junta tudo na volta. Dados fictícios.
const {chromium}=require('./support/browser.cjs');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises'), http = require('node:http'), path = require('node:path');
const {startDatabase} = require('./support/sharing-db.cjs'), {createBackend} = require('./support/fake-supabase.cjs');
const root = path.resolve(__dirname, '..'), shots = process.env.SHOTS;
const mime = {'.js': 'text/javascript', '.css': 'text/css', '.html': 'text/html', '.png': 'image/png', '.jpg': 'image/jpeg', '.woff2': 'font/woff2', '.svg': 'image/svg+xml'};
const server = http.createServer(async (req, res) => { try { const name = decodeURIComponent(new URL(req.url, 'http://local.test').pathname), file = path.resolve(root, '.' + (name === '/' ? '/index.html' : name)); if (!file.startsWith(root + path.sep)) throw new Error(); const body = await fs.readFile(file); res.setHeader('Content-Type', mime[path.extname(file)] || 'application/octet-stream'); res.end(body); } catch { res.writeHead(404); res.end(); } });

const ANA = {id: '00000000-0000-4000-8000-00000000000a', email: 'ana@exemplo.com', name: 'Ana Lima'};
const K = {sermon: 'canvas-biblico-sermon-library-v1', items: 'canvas-biblico-prayer-items-v1', categories: 'canvas-biblico-prayer-categories-v1', notes: 'canvas-biblico-scripture-notes-v1'};
const at = '2026-01-02T00:00:00.000Z';
const seed = {
  [K.sermon]: [{id: 's1', title: 'A esperança viva', updatedAt: at, data: {sermonTitle: 'A esperança viva', sermonOutlineHtml: '<p>Primeira parte</p><p>Segunda parte</p>'}}, {id: 's2', title: 'O bom pastor', updatedAt: at, data: {sermonTitle: 'O bom pastor'}}],
  [K.categories]: [{id: 'fam', name: 'Família', updatedAt: at}],
  [K.items]: [{id: 'mae', kind: 'person', title: 'Mãe', categoryId: 'fam', createdAt: at, updatedAt: at}],
  [K.notes]: {'offline:acf:jo:3': {breaks: [], marks: {}, notes: {}, selected: [], chapterNote: 'Nascer de novo', activeStudyNotebookId: 'n1', studyNotebooks: [{id: 'n1', name: 'Estudo de João', updatedAt: at, content: {breaks: [], marks: {}, notes: {}, chapterNote: 'Nascer de novo', updatedAt: at}}]}}
};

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
      const context = await browser.newContext({locale: 'pt-BR', deviceScaleFactor: shots ? 2 : 1, ...options});
      await backend.connect(context, ANA);
      const page = await context.newPage();
      page.setDefaultTimeout(15000);
      page.on('pageerror', error => errors.push(`${name}: ${error.stack}`));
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
      await page.waitForFunction(() => document.querySelector('[data-sync-chip]')?.dataset.state === 'synced' && localStorage.getItem('teleios-offline-owner-v1'));
      return page;
    };
    const desk = await enter('computador', {viewport: {width: 1280, height: 800}, serviceWorkers: 'block'});
    const phone = await enter('celular', {viewport: {width: 390, height: 844}, hasTouch: true, isMobile: true});
    // O app precisa estar guardado no celular para abrir sem internet
    await phone.evaluate(async () => { await navigator.serviceWorker.ready; for (let i = 0; i < 100 && !await caches.match('./app.bundle.js', {ignoreSearch: true}); i++) await new Promise(resolve => setTimeout(resolve, 50)); });
    const shot = async (page, name) => { if (shots) { await page.waitForTimeout(500); await page.screenshot({path: path.join(shots, name + '.png')}); } };
    const stored = (page, key) => page.evaluate(name => JSON.parse(localStorage.getItem(name) || 'null'), key);
    const go = (page, target) => page.evaluate(name => { document.querySelectorAll('dialog[open]').forEach(dialog => dialog.close()); document.querySelector(`[data-home-target="${name}"], [data-nav-target="${name}"]`).click(); }, target);
    const outline = async (page, title = 'A esperança viva') => { await go(page, 'sermons'); await page.locator('[data-sermon-row] [data-open-sermon]', {hasText: title}).click(); await page.locator('.sermon-step[data-stage="esboco"], [data-stage="esboco"]').first().click(); const editor = page.locator('.pulpit-reading').first(); await editor.waitFor(); return editor; };
    const type = async (page, editor, after, text) => { await editor.getByText(after).click(); await page.keyboard.press('End'); await page.keyboard.type(text); };
    const cut = route => route.abort('internetdisconnected'), network = async (page, on) => { if (on) await page.context().unroute(/supabase\.co/, cut); else await page.context().route(/supabase\.co/, cut); await page.context().setOffline(!on); };
    const synced = page => page.waitForFunction(() => !localStorage.getItem('teleios-pending-edits-v1') && document.querySelector('[data-sync-chip]').dataset.state === 'synced');

    // 1. Sem internet, com o app aberto: dá para continuar escrevendo
    let editor = await outline(phone);
    await network(phone, false);
    await phone.waitForFunction(() => document.querySelector('[data-sync-chip]').textContent.includes('salvo neste aparelho'));
    assert.equal(await phone.evaluate(() => document.body.classList.contains('offline-readonly')), false);
    await type(phone, editor, 'Primeira parte', ' escrita no avião'); await shot(phone, '01-esboco-sem-internet');

    // 2. O computador, conectado, mexe no mesmo sermão e cria outro
    await phone.waitForFunction(() => localStorage.getItem('teleios-pending-edits-v1')?.includes('sermon-library'));
    const deskEditor = await outline(desk);
    await type(desk, deskEditor, 'Segunda parte', ' escrita em casa');
    await desk.waitForFunction(() => localStorage.getItem('canvas-biblico-sermon-library-v1').includes('escrita em casa')); await synced(desk);

    // 3. Fecha e abre o app ainda sem internet: tudo continua lá e editável
    await phone.waitForTimeout(400); await phone.reload(); await phone.locator('#home-screen').waitFor({state: 'visible'}); await phone.locator('#auth-gate').waitFor({state: 'hidden'});
    await phone.waitForFunction(() => document.querySelector('[data-sync-chip]').textContent.includes('salvo neste aparelho')); await shot(phone, '02-inicio-sem-internet');
    editor = await outline(phone); assert.match(await editor.textContent(), /Primeira parte escrita no avião/);
    assert.equal(await editor.getAttribute('contenteditable'), 'true');
    await type(phone, editor, 'Primeira parte escrita no avião', ' e no aeroporto');
    // Oração
    await go(phone, 'prayer'); await phone.locator('[data-pr="tab"][data-id="list"]').click(); await phone.locator('.pr-folder-open', {hasText: 'Família'}).click();
    await phone.locator('[aria-label="Adicionar motivo para: Mãe"]').click(); await phone.locator('.pr-inline-add input').fill('Consulta de março'); await phone.keyboard.press('Enter'); await phone.locator('.pr-list').getByText('Consulta de março').waitFor(); await shot(phone, '03-oracao-sem-internet');
    // Anotação de capítulo
    await go(phone, 'notebooks'); await phone.locator('[data-nb-view="table"]').click(); await phone.locator('.study-notebook-library-list button', {hasText: 'João 3'}).first().click(); await phone.locator('[data-reader-chapter-note]').first().evaluate(button => button.click()); await phone.locator('.chapter-annotation-tab[data-tab="chapter"]').first().click();
    await phone.locator('[data-chapter-note-editor]').first().click(); await phone.keyboard.press('Control+End'); await phone.keyboard.type(' pela água');
    await phone.waitForFunction(key => localStorage.getItem(key).includes('Nascer de novo pela água'), K.notes); await phone.reload(); await phone.locator('#home-screen').waitFor({state: 'visible'});
    // Um sermão novo
    await go(phone, 'sermons'); assert.equal(await phone.locator('#create-sermon').isDisabled(), false); await phone.locator('#create-sermon').click(); await phone.waitForFunction(() => { const input = document.querySelector('#app-prompt-input'); return document.activeElement === input && input.selectionEnd > input.selectionStart; }); await phone.keyboard.type('Escrito na viagem'); await phone.keyboard.press('Enter'); await phone.waitForFunction(key => localStorage.getItem(key).includes('Escrito na viagem'), K.sermon);
    const created = await phone.evaluate(key => JSON.parse(localStorage.getItem(key)).find(item => !['s1', 's2'].includes(item.id))?.id, K.sermon); assert.ok(created, 'cria sermão sem internet');
    assert.deepEqual(db.as(ANA.id, "select value from public.user_app_state where value like '%aeroporto%'"), []);
    const versions = () => db.as(ANA.id, "select value from public.user_app_state where storage_key like 'canvas-biblico-outline-version-v1:%'").map(row => row.value).join('');
    assert.equal(versions().includes('Primeira parte</p>'), true, 'a mudança do computador guardou a versão anterior'); const before = versions().length;

    // 4. A internet volta: sincroniza sem recarregar nem tirar a pessoa da tela
    editor = await outline(phone); await phone.evaluate(() => { window.sameLoad = true; });
    await network(phone, true); await synced(phone);
    const both = () => { const text = document.querySelector('.pulpit-reading').textContent; return text.includes('Primeira parte escrita no avião e no aeroporto') && text.includes('Segunda parte escrita em casa'); };
    await Promise.all([phone.waitForFunction(both), desk.waitForFunction(both)]); await shot(phone, '04-de-volta'); await shot(desk, '05-computador');
    assert.equal(await phone.evaluate(() => window.sameLoad), true, 'não recarrega');
    assert.equal(await phone.locator('#auth-gate').isVisible(), false);
    await desk.waitForFunction(({key, id}) => JSON.parse(localStorage.getItem(key)).some(item => item.id === id), {key: K.sermon, id: created});
    assert.ok((await stored(desk, K.items)).some(item => item.title === 'Consulta de março'));
    assert.match(JSON.stringify(await stored(desk, K.notes)), /Nascer de novo pela água/);
    for (let i = 0; i < 100 && versions().length === before; i++) await phone.waitForTimeout(100);
    assert.ok(versions().length > before, 'as versões do esboço guardadas sem internet também sobem');

    // 5. Rede que cai sem o navegador perceber: guarda e envia sozinho quando ela volta
    backend.setOffline(ANA, true);
    await type(phone, editor, 'Primeira parte escrita no avião e no aeroporto', ' no túnel');
    await phone.waitForFunction(() => document.querySelector('[data-sync-chip]').dataset.state === 'offline');
    assert.equal(await phone.evaluate(() => document.body.classList.contains('offline-readonly')), false);
    backend.setOffline(ANA, false); await synced(phone);
    await desk.waitForFunction(() => document.querySelector('.pulpit-reading').textContent.includes('aeroporto no túnel'));

    // 6. Abre sem internet com a sessão vencida: continua na conta; sair pede conexão
    await phone.evaluate(() => { const key = Object.keys(localStorage).find(key => key.endsWith('-auth-token')), token = JSON.parse(localStorage.getItem(key)); token.expires_at = 1000; localStorage.setItem(key, JSON.stringify(token)); });
    await network(phone, false); await phone.reload(); await phone.locator('#home-screen').waitFor({state: 'visible'}); await phone.locator('#auth-gate').waitFor({state: 'hidden'});
    await phone.waitForFunction(() => document.querySelector('[data-sync-chip]').textContent.includes('salvo neste aparelho')); await phone.waitForTimeout(1500);
    assert.equal(await phone.locator('#auth-gate').isVisible(), false);
    editor = await outline(phone); await type(phone, editor, 'Segunda parte escrita em casa', ' e na estrada'); await phone.waitForTimeout(400);
    assert.match(JSON.stringify(await stored(phone, K.sermon)), /na estrada/);
    assert.deepEqual(errors, []);
    console.log('PASS: editar sem internet — esboço, oração, anotação e sermão novo, fechar e abrir, junção na volta e rede instável');
  } finally {
    await browser?.close(); server.close(); db.stop();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
