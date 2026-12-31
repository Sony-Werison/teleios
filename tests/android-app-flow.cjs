// Apps Android e Windows simulados: login pelo navegador, resumo dos widgets, lembretes, toque no widget e S Pen.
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
const at = '2026-01-02T00:00:00.000Z', day = offset => { const d = new Date(Date.now() + offset * 864e5); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const seed = {
  'canvas-biblico-reading-plans-v1': [{id: 'p1', name: 'Evangelhos', range: 'Mt 1-3', completed: ['Mt:1'], createdAt: at}],
  'canvas-biblico-prayer-categories-v1': [{id: 'c1', name: 'Família'}],
  'canvas-biblico-prayer-items-v1': [{id: 'i1', kind: 'person', title: 'Ana', categoryId: 'c1', createdAt: at, updatedAt: at}],
  'canvas-biblico-bookshelf-v1': [{id: 'b1', title: 'O peregrino', author: 'John Bunyan', status: 'reading', summary: {theme: '', thesis: '', chapters: []}, createdAt: at, updatedAt: at}],
  'canvas-biblico-sermon-library-v1': [{id: 's1', title: 'A graça que ensina', data: {sermonTitle: 'A graça que ensina', form_dataPregacao: day(1)}, createdAt: at, updatedAt: at}]
};
const fakeBridge = () => {
  window.sent = [];
  window.TeleiosAndroid = {postMessage: text => window.sent.push(JSON.parse(text)), onmessage: null};
  window.fromApp = message => window.TeleiosAndroid.onmessage({data: JSON.stringify(message)});
};

(async () => {
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const base = 'http://127.0.0.1:' + server.address().port;
  const browser = await chromium.launch(process.env.CHROME_PATH ? {executablePath: process.env.CHROME_PATH} : {});
  try {
    const session = () => {
      const part = value => Buffer.from(JSON.stringify(value)).toString('base64url'), token = `${part({alg: 'none'})}.${part({sub: 'test-user', exp: 4102444800})}.test`;
      return {access_token: token, refresh_token: 'test', expires_at: 4102444800, expires_in: 3600, token_type: 'bearer', user: {id: 'test-user', email: 'test@example.invalid'}};
    };
    let rows = Object.entries(seed).map(([storage_key, value]) => ({storage_key, value: JSON.stringify(value)})), exchanged = null;
    const routes = context => context.route('**/*', route => {
      const request = route.request(), url = request.url(); if (url.startsWith(base)) return route.continue();
      if (url.includes('/rest/v1/')) { if (request.method() === 'GET') return route.fulfill({json: rows}); for (const row of [].concat(request.postDataJSON() || [])) rows = [...rows.filter(item => item.storage_key !== row.storage_key), row]; return route.fulfill({json: []}); }
      if (url.includes('/auth/v1/token')) { exchanged = request.postDataJSON(); return route.fulfill({json: session()}); }
      if (url.includes('/auth/v1/user')) return route.fulfill({json: session().user});
      return route.abort();
    });

    // Login: o app recebe o endereço, o navegador devolve o código e a página troca pela sessão.
    const context = await browser.newContext({serviceWorkers: 'block', locale: 'pt-BR', viewport: {width: 800, height: 1280}, deviceScaleFactor: shots ? 2 : 1});
    await routes(context); await context.addInitScript(fakeBridge);
    const page = await context.newPage(), errors = []; page.setDefaultTimeout(8000); page.on('pageerror', error => errors.push(error.message));
    const sent = type => page.evaluate(type => window.sent.filter(item => item.type === type), type);
    const until = (type, count = 1) => page.waitForFunction(([type, count]) => window.sent.filter(item => item.type === type).length >= count, [type, count]);
    await page.goto(base + '/'); await until('auth-ready');
    await page.locator('#auth-gate [data-auth-provider="google"]').click(); await until('auth');
    const authUrl = new URL((await sent('auth'))[0].url);
    assert.equal(authUrl.searchParams.get('redirect_to').split('?')[0], base + '/', 'volta para o endereço já liberado no Supabase');
    assert.ok(authUrl.searchParams.get('code_challenge'), 'login com verificador');
    assert.equal(page.url(), base + '/', 'a página do app não sai do lugar');
    await page.evaluate(() => window.fromApp({type: 'auth', search: '?code=abc123'}));
    await page.locator('#home-screen').waitFor({state: 'visible'});
    assert.equal(exchanged.auth_code, 'abc123'); assert.ok(exchanged.code_verifier);

    // Resumo do dia para os widgets.
    await until('ready'); await until('snapshot');
    const last = (await sent('snapshot')).at(-1).snapshot;
    assert.equal(last.date, day(0));
    assert.deepEqual([last.plan.next, last.plan.read, last.plan.total], ['Mateus 2', 1, 3]);
    assert.deepEqual(last.prayer, {done: 0, total: 1, names: ['Ana']});
    assert.deepEqual(last.sermons.map(item => [item.id, item.title, item.date]), [['s1', 'A graça que ensina', day(1)]]);
    assert.equal(await page.evaluate(() => Object.keys(localStorage).filter(key => key.startsWith('teleios-android-oauth')).length), 0, 'sem sessão duplicada');

    // Toque no widget e lembretes.
    await page.evaluate(() => window.fromApp({type: 'open', target: 'prayer'}));
    await page.waitForFunction(() => document.body.classList.contains('prayer-open')); await until('opened');
    await page.evaluate(() => window.fromApp({type: 'open', target: 'sermon', id: 's1'}));
    await page.waitForFunction(() => document.body.classList.contains('sermon-editor-mode'));
    await page.evaluate(() => window.fromApp({type: 'open', target: 'home'})); await page.locator('#home-screen').waitFor({state: 'visible'});
    await page.evaluate(() => window.fromApp({type: 'state', notifications: false, reminders: [{id: 'prayer', on: true, time: '20:15'}]}));
    await page.evaluate(() => { const dialog = document.querySelector('.teleios-android-reminders').closest('dialog'); if (!dialog.open) dialog.showModal(); });
    const row = id => page.locator(`[data-reminder="${id}"]`);
    await row('prayer').scrollIntoViewIfNeeded();
    assert.equal(await row('prayer').locator('[type="time"]').inputValue(), '20:15');
    assert.ok(await page.locator('[data-reminder-blocked]').isVisible(), 'avisa que as notificações estão desligadas');
    await row('reading').locator('.teleios-switch').click();
    await row('reading').locator('[type="time"]').fill('06:30'); await until('reminders', 2);
    assert.deepEqual((await sent('reminders')).at(-1).reminders, [{id: 'reading', on: true, time: '06:30'}, {id: 'prayer', on: true, time: '20:15'}, {id: 'sermon', on: false, time: '18:00'}]);
    if (shots) for (const theme of ['claro', 'escuro']) { await page.evaluate(dark => document.body.classList.toggle('dark-theme', dark), theme === 'escuro'); await page.locator('.teleios-android-reminders').screenshot({path: path.join(shots, `lembretes-${theme}.png`)}); }
    await page.evaluate(() => { document.body.classList.remove('dark-theme'); document.querySelector('.teleios-android-reminders').closest('dialog').close(); });

    // S Pen: o aviso do sistema vira borracha, mesmo quando o toque chega sem o botão.
    await page.evaluate(() => window.fromApp({type: 'open', target: 'home'}));
    await page.locator('#home-screen [data-home-card="books"], #home-screen .home-dock-item', {hasText: /Estante|Livros/}).first().click();
    await page.locator('[data-bs-open-book="b1"]').first().click();
    await page.locator('[data-field-key="theme"][data-bs-field-mode="handwriting"]').click();
    const canvas = page.locator('[data-bs-inline-hw="theme"] canvas'); await canvas.waitFor();
    const strokes = () => page.evaluate(() => JSON.parse(localStorage.getItem('canvas-biblico-bookshelf-v1'))[0].summary.themeHandwriting?.strokes.length || 0);
    const swipe = (from, to, y, eraseAfter = -1) => canvas.evaluate((node, [from, to, y, eraseAfter]) => {
      const box = node.getBoundingClientRect(), send = (type, x) => node.dispatchEvent(new PointerEvent(type, {bubbles: true, cancelable: true, pointerId: 7, pointerType: 'pen', isPrimary: true, clientX: box.left + x, clientY: box.top + y, button: type === 'pointermove' ? -1 : 0, buttons: type === 'pointerup' ? 0 : 1, pressure: type === 'pointerup' ? 0 : 0.5}));
      if (eraseAfter === 0) window.fromApp({type: 'pen', erase: true});
      send('pointerdown', from); let step = 0;
      for (let x = from + 5; x <= to; x += 5) { if (++step === eraseAfter) window.fromApp({type: 'pen', erase: true}); send('pointermove', x); }
      send('pointerup', to);
    }, [from, to, y, eraseAfter]);
    await swipe(40, 180, 40); await page.waitForTimeout(330); assert.equal(await strokes(), 1);
    const ink = await sent('ink');
    assert.deepEqual(ink.map(item => item.on), [true, false], 'a prévia começa e termina com o traço');
    assert.equal(ink[0].rect.length, 4); assert.match(ink[0].color, /^#/);
    await swipe(60, 160, 40, 0); await page.waitForTimeout(330); assert.equal(await strokes(), 0, 'apaga com o botão');
    await swipe(40, 180, 40); await swipe(60, 160, 40, 2); await page.waitForTimeout(330); assert.equal(await strokes(), 0, 'o aviso pode chegar logo depois do toque');
    await swipe(40, 180, 40); await page.waitForTimeout(330); assert.equal(await strokes(), 1, 'soltar a caneta volta a escrever');

    await page.evaluate(() => window.dispatchEvent(new Event('pagehide')));
    assert.deepEqual(errors, []);
    await context.close();

    // Navegador do aparelho no fim do login: entrega o código ao app e não tenta usá-lo.
    const phone = await browser.newContext({serviceWorkers: 'block', userAgent: 'Mozilla/5.0 (Linux; Android 16) Chrome/143.0 Mobile'});
    await routes(phone); const tab = await phone.newPage();
    await tab.goto(base + '/?code=xyz&extra=1', {waitUntil: 'commit', timeout: 8000}); await tab.locator('#open-app').waitFor();
    assert.equal(await tab.locator('#open-app').getAttribute('href'), 'teleios://auth?code=xyz');
    // Em tablets, o navegador abre em "versão para computador" e não se identifica como Android.
    const tablet = await browser.newContext({serviceWorkers: 'block', userAgent: 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36'});
    await routes(tablet); const wide = await tablet.newPage();
    await wide.goto(base + '/?code=xyz', {waitUntil: 'commit', timeout: 8000}); await wide.locator('#open-app').waitFor({timeout: 8000});
    assert.equal(await wide.locator('#open-app').getAttribute('href'), 'teleios://auth?code=xyz');
    // No Windows quem recebe o código é o app Windows, pelo mesmo endereço teleios://.
    const windows = await browser.newContext({serviceWorkers: 'block', userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36'});
    await routes(windows); const pc = await windows.newPage();
    await pc.goto(base + '/?code=xyz', {waitUntil: 'commit', timeout: 8000}); await pc.locator('#open-app').waitFor({timeout: 8000});
    assert.equal(await pc.locator('#open-app').getAttribute('href'), 'teleios://auth?code=xyz');
    // Dentro do app Windows: o login sai para o navegador, o código volta e nada do Android aparece.
    const desktop = await browser.newContext({serviceWorkers: 'block'}); exchanged = null;
    await routes(desktop); await desktop.addInitScript(() => {
      window.sent = []; window.TeleiosWindows = {postMessage: text => window.sent.push(JSON.parse(text)), onmessage: null};
    });
    const win = await desktop.newPage(); await win.goto(base + '/');
    await win.waitForFunction(() => window.sent.some(item => item.type === 'auth-ready'));
    await win.locator('#auth-gate [data-auth-provider="google"]').click();
    await win.waitForFunction(() => window.sent.some(item => item.type === 'auth' && item.url.includes('code_challenge=')));
    await win.evaluate(() => window.TeleiosWindows.onmessage({data: JSON.stringify({type: 'auth', search: '?code=win1'})}));
    await win.locator('#home-screen').waitFor({state: 'visible'});
    assert.equal(exchanged.auth_code, 'win1'); assert.ok(exchanged.code_verifier);
    assert.equal(await win.locator('.teleios-android-reminders').count(), 0);
    assert.ok(await win.evaluate(() => document.documentElement.classList.contains('windows-app') && !document.documentElement.classList.contains('android-app')));
    await tab.goto(base + '/'); await tab.locator('#auth-gate').waitFor();
    assert.equal(await tab.locator('.teleios-android-reminders').count(), 0, 'nada do app no navegador');
    console.log('android-app-flow: ok');
  } finally { await browser.close(); server.close(); }
})().catch(error => { console.error(error); process.exit(1); });
