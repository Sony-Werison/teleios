// Fechar um painel não pede confirmação: ele fecha na hora, com um aviso que desfaz ou pode ser fechado. Dados fictícios.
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
const bible = {id: 'nvi', abbreviation: 'NVI', name: 'Teste', format: 'teleios-bible', version: 1, books: [{id: 'jo', name: 'João', chapters: [1, 2, 3].map(number => ({number, verses: Array.from({length: 60}, (_, index) => ({number: index + 1, text: `Texto de teste ${index + 1}, com palavras suficientes para ocupar a linha do leitor.`}))}))}]};
const tab = {id: 'offline:nvi:jo:3', version: 'offline:nvi', book: 'jo', chapter: 3, label: 'Jo 3', range: null};
const record = (id, title) => ({id, title, updatedAt: '2026-01-01T00:00:00Z', data: {sermonTitle: title, structureProfileId: 'none', lastWorkspaceTab: 'bible', sermonOutlineHtml: Array.from({length: 60}, (_, index) => `<p>Linha ${index + 1} do esboço</p>`).join(''), passages: {version: 1, tabs: [tab], activeId: tab.id}}});
const data = {'canvas-biblico-sermon-library-v1': [record('s1', 'Primeiro sermão'), record('s2', 'Segundo sermão')]};
(async () => {
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const base = 'http://127.0.0.1:' + server.address().port;
  const browser = await chromium.launch(process.env.CHROME_PATH ? {executablePath: process.env.CHROME_PATH} : {});
  try {
    for (const [device, viewport, theme] of [['computador', {width: 1280, height: 800}, 'dark'], ['celular', {width: 390, height: 844}, 'light']]) {
      const phone = device === 'celular';
      const context = await browser.newContext({serviceWorkers: 'block', locale: 'pt-BR', viewport, deviceScaleFactor: shots ? 2 : 1, hasTouch: phone, isMobile: phone});
      let rows = [...Object.entries(data).map(([storage_key, value]) => ({storage_key, value: JSON.stringify(value)})), {storage_key: 'canvas-biblico-theme', value: theme}];
      await context.route('**/*', route => {
        const request = route.request(), url = request.url(); if (url.startsWith(base)) return route.continue();
        if (url.includes('/rest/v1/user_app_state')) { if (request.method() === 'GET') return route.fulfill({json: rows}); for (const row of [].concat(request.postDataJSON() || [])) rows = [...rows.filter(item => item.storage_key !== row.storage_key), row]; return route.fulfill({json: []}); }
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
      const shot = async name => { if (shots) { await page.waitForTimeout(400); await page.screenshot({path: path.join(shots, `${device}-${name}.png`)}); } };
      const home = page.locator('#home-screen');
      await page.goto(base + '/'); await home.waitFor({state: 'visible'});
      await page.evaluate(bible => new Promise((resolve, reject) => { const open = indexedDB.open('teleios-offline-bibles-v1', 1); open.onupgradeneeded = () => open.result.createObjectStore('bibles', {keyPath: 'id'}); open.onerror = () => reject(open.error); open.onsuccess = () => { const tx = open.result.transaction('bibles', 'readwrite'); tx.objectStore('bibles').put(bible); tx.oncomplete = () => { open.result.close(); resolve(); }; }; }), bible);
      await page.reload(); await home.waitFor({state: 'visible'});
      const goTo = async text => { await page.keyboard.press('Control+k'); await page.keyboard.type(text); await page.keyboard.press('Enter'); };
      const toast = page.locator('#app-toast.is-visible'), undo = toast.locator('.app-toast-action'), dismiss = toast.getByRole('button', {name: 'Dispensar aviso'});
      const message = text => page.waitForFunction(text => { const toast = document.querySelector('#app-toast'); return toast?.classList.contains('is-visible') && toast.querySelector('.app-toast-message').textContent === text; }, text);
      const panes = () => page.locator('.dock-pane-tab').allTextContents();
      const close = index => page.locator('.dock-pane-close').nth(index).evaluate(button => button.click());
      const noDialog = async () => assert.equal(await page.locator('dialog[open]').count(), 0, 'nada pede confirmação');

      await goTo('Primeiro sermão'); await page.waitForFunction(() => document.body.classList.contains('sermon-editor-mode'));
      await page.locator('#passage-text .verse-text').first().waitFor();

      // Bíblia: volta na mesma rolagem.
      const scroller = () => page.evaluate(() => { let node = document.querySelector('#passage-text .verse-text[data-verse="40"]'); while (node && !(node.scrollHeight > node.clientHeight + 100 && /auto|scroll/.test(getComputedStyle(node).overflowY))) node = node.parentElement; window.testScroller = node; return Boolean(node); });
      assert.ok(await scroller()); await page.evaluate(() => { window.testScroller.scrollTop = 500; });
      if (phone) await close(0); else await page.locator('#stage-bible-pane .passage-panel-close').click();
      await message('Painel “Bíblia” fechado.'); await noDialog(); assert.deepEqual(await panes(), []); await shot('aviso');
      const box = await toast.boundingBox(); assert.ok(box.x >= 0 && box.x + box.width <= viewport.width, 'o aviso cabe na tela');
      await undo.click(); await toast.waitFor({state: 'detached'}); assert.deepEqual(await panes(), ['Bíblia']);
      await page.waitForFunction(() => window.testScroller.scrollTop === 500); assert.ok(await page.locator('#passage-text .verse-text').first().isVisible() || phone);

      // Esboço à esquerda da Bíblia: volta no lugar, com o que acabou de ser digitado.
      await page.evaluate(() => { window.openWorkspacePane('esboco', false); });
      const editor = page.locator('.dock-pane [contenteditable="true"]').first(); await editor.waitFor();
      await page.evaluate(() => { const layout = document.querySelector('#workflow-layout'), items = layout.querySelectorAll('.dock-pane'); layout.insertBefore(items[1], items[0]); });
      assert.deepEqual(await panes(), ['Esboço', 'Bíblia']);
      await editor.evaluate(node => { node.focus(); getSelection().selectAllChildren(node); getSelection().collapseToEnd(); }); await page.keyboard.type(' Recém-digitado');
      await close(0); await message('Painel “Esboço” fechado.'); assert.deepEqual(await panes(), ['Bíblia']);
      await undo.click(); assert.deepEqual(await panes(), ['Esboço', 'Bíblia']); assert.match(await editor.textContent(), /Recém-digitado/);
      await editor.evaluate(node => { getSelection().selectAllChildren(node); getSelection().collapseToEnd(); node.focus(); }); await page.keyboard.type(' e continua');
      await page.waitForFunction(() => /Recém-digitado e continua/.test(JSON.parse(localStorage.getItem('canvas-biblico-sermon-library-v1')).find(item => item.id === 's1').data.sermonOutlineHtml));

      // O x fecha só o aviso; o painel continua fechado.
      await close(0); await message('Painel “Esboço” fechado.'); await dismiss.click(); await toast.waitFor({state: 'detached'}); assert.deepEqual(await panes(), ['Bíblia']);

      // Diagrama e fluxo também voltam.
      for (const [key, label] of [['diagram', 'Diagrama'], ['flow', 'Fluxo']]) {
        await page.evaluate(key => { window.openWorkspacePane(key, false); }, key); await close(1); await message(`Painel “${label}” fechado.`);
        await undo.click(); assert.deepEqual(await panes(), ['Bíblia', label]); if (key === 'diagram') assert.ok(await page.locator('#production-workspace').isVisible());
        await close(1); await message(`Painel “${label}” fechado.`);
      }
      // Reaberto pela barra antes do Desfazer: não duplica.
      await page.evaluate(() => { window.openWorkspacePane('flow', false); }); await undo.click(); assert.deepEqual(await panes(), ['Bíblia', 'Fluxo']); await close(1);

      // Segunda Bíblia: fechar a única passagem dela fecha o painel, com Desfazer.
      if (!phone) {
        await page.locator('#passage-tabs .passage-tab-split').first().click(); const second = page.locator('.independent-reader-pane'); await second.locator('.verse-text').first().waitFor();
        await second.locator('.remove-passage-tab').click(); await message('Painel “Jo 3” fechado.'); assert.equal(await second.count(), 0);
        await undo.click(); await second.locator('.verse-text').first().waitFor(); assert.equal(await second.locator('.passage-tab').count(), 1);
        await second.locator('.passage-panel-close').click(); await message('Painel “Jo 3” fechado.');
      }

      // Trocar de sermão leva o aviso embora: o painel era do outro.
      await page.evaluate(() => { window.openWorkspacePane('esboco', false); }); await close(1); await message('Painel “Esboço” fechado.');
      await goTo('Segundo sermão'); await toast.waitFor({state: 'detached'});

      // Ícone do modo foco: some na hora e volta com Desfazer.
      const focus = page.locator('#focus-pomodoro-root'); await page.locator('#focus-pomodoro-fab').click(); await page.locator('[data-fp-hide-icon]').first().click();
      await message('Ícone do modo foco ocultado. Reative em Configurações.'); await noDialog(); assert.match(await focus.getAttribute('class'), /is-hidden/); await shot('modo-foco');
      const wide = await toast.boundingBox(); assert.ok(wide.x >= 0 && wide.x + wide.width <= viewport.width);
      await undo.click(); assert.doesNotMatch(await focus.getAttribute('class') || '', /is-hidden/);
      assert.deepEqual(errors, []); await context.close(); console.log('ok', device);
    }
  } finally { await browser.close(); server.close(); }
})().catch(error => { console.error(error); process.exit(1); });
