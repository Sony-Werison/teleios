// Exigência de uma versão da Bíblia antes do seletor de passagem, com progresso, falha e falta de internet. Dados fictícios.
const {chromium} = require('./support/browser.cjs');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises'), http = require('node:http'), path = require('node:path');
const root = path.resolve(__dirname, '..'), shots = process.env.SHOTS;
const mime = {'.js': 'text/javascript', '.css': 'text/css', '.html': 'text/html', '.png': 'image/png', '.jpg': 'image/jpeg', '.woff2': 'font/woff2'};
const server = http.createServer(async (req, res) => {
  try {
    const name = decodeURIComponent(new URL(req.url, 'http://local.test').pathname), file = path.resolve(root, '.' + (name === '/' ? '/index.html' : name));
    if (!file.startsWith(root + path.sep)) throw new Error();
    const body = await fs.readFile(file);
    res.writeHead(200, {'content-type': mime[path.extname(file)] || 'application/octet-stream'}); res.end(body);
  } catch { res.writeHead(404); res.end(); }
});
const names = {GEN: 'Gênesis', JHN: 'João', ROM: 'Romanos'};
(async () => {
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const base = 'http://127.0.0.1:' + server.address().port;
  const browser = await chromium.launch(process.env.CHROME_PATH ? {executablePath: process.env.CHROME_PATH} : {});
  const errors = [];
  // `catalog` controla o servidor de Bíblias: quantos livros entregar antes de segurar e o que falha.
  const open = async (options, seed = {}) => {
    const context = await browser.newContext({locale: 'pt-BR', serviceWorkers: 'block', deviceScaleFactor: shots ? 2 : 1, ...options});
    const catalog = {limit: Infinity, fail: '', served: 0, waiting: [], release() { this.limit = Infinity; this.waiting.splice(0).forEach(go => go()); }};
    await context.route('**/*', async route => {
      const url = route.request().url();
      if (url.startsWith(base)) return route.continue();
      const book = url.match(/canonical\/(\w+)\/(\w+)\.json$/);
      if (book) {
        if (catalog.fail === book[1]) return route.abort('internetdisconnected');
        if (++catalog.served > catalog.limit) await new Promise(resolve => catalog.waiting.push(resolve));
        return route.fulfill({json: {code: book[2], name: names[book[2]] || book[2], chapters: [1, 2, 3].map(number => ({number, verses: [1, 2, 3].map(verse => ({number: verse, text: `Texto de exemplo do versículo ${verse}.`}))}))}}).catch(() => {});
      }
      if (url.includes('/auth/v1/user')) return route.fulfill({json: {id: 'test-user', email: 'teste@example.invalid', app_metadata: {}, user_metadata: {}}});
      if (url.includes('/rest/v1/')) return route.fulfill({json: route.request().method() === 'GET' && url.includes('user_app_state') ? Object.entries(seed).map(([storage_key, value]) => ({storage_key, value, updated_at: '2026-01-01T00:00:00Z'})) : []});
      return route.abort();
    });
    await context.addInitScript(entries => {
      if (sessionStorage.seeded) return; sessionStorage.seeded = '1';
      const token = btoa('{"alg":"none"}') + '.' + btoa(JSON.stringify({sub: 'test-user', exp: 4102444800})) + '.test';
      localStorage.setItem('sb-jddepijzyaiufsaaazxn-auth-token', JSON.stringify({access_token: token, refresh_token: 'test', expires_at: 4102444800, expires_in: 3600, token_type: 'bearer', user: {id: 'test-user', email: 'teste@example.invalid', app_metadata: {}, user_metadata: {}}}));
      for (const [key, value] of Object.entries(entries)) localStorage.setItem(key, value);
    }, seed);
    const page = await context.newPage(); page.setDefaultTimeout(8000);
    page.on('pageerror', error => errors.push(error.stack));
    await page.goto(base + '/'); await page.locator('#home-screen').waitFor({state: 'visible'}); await page.waitForFunction(() => history.state?.teleios?.screen === 'home');
    const gate = page.locator('#bible-repository-picker'), picker = page.locator('#passage-picker-dialog'), favorite = page.locator('#fav-version-dialog');
    return {context, catalog, page, gate, picker, favorite,
      bible: () => page.evaluate(() => document.querySelector('.brand-nav-wrap [data-nav-target="bible"]').click()),
      choose: code => gate.locator(`[data-repository-edition="${code}"] label`).click(),
      download: gate.locator('[data-repository-download]'), leave: gate.locator('[data-repository-cancel]'), status: gate.locator('[data-repository-status]'), bar: gate.locator('progress'),
      preferred: () => page.evaluate(() => localStorage.getItem('canvas-biblico-preferred-bible-version-v1')),
      shot: async name => { if (shots) { await page.waitForTimeout(400); await page.screenshot({path: path.join(shots, name + '.png')}); } }};
  };
  const locked = async (view, dialog) => {
    for (let i = 0; i < 3; i++) await view.page.keyboard.press('Escape');
    await view.page.evaluate(() => history.back()); await view.page.waitForTimeout(150);
    assert.ok(await dialog.isVisible(), 'a janela não pode fechar');
    await dialog.evaluate(element => element.close()); await view.page.waitForTimeout(80);
    assert.ok(await dialog.isVisible(), 'o gesto de voltar do Android não pode fechar a janela');
  };
  try {
    // Uma versão: baixa com progresso, vira favorita e segue para o seletor.
    const phone = await open({viewport: {width: 390, height: 844}, hasTouch: true, isMobile: true});
    await phone.bible(); await phone.gate.waitFor();
    assert.ok(!await phone.picker.isVisible()); assert.ok(await phone.download.isDisabled()); assert.ok(!await phone.leave.isVisible());
    await locked(phone, phone.gate); await phone.shot('celular-1-escolha');
    phone.catalog.limit = 30; await phone.choose('NVI'); await phone.download.click();
    await phone.page.waitForFunction(() => document.querySelector('#bible-repository-picker progress').value === 45);
    assert.match(await phone.gate.locator('[data-progress-detail]').textContent(), /30 de 66 livros/);
    assert.ok(!await phone.gate.locator('[data-repository-close]').isVisible()); assert.ok(!await phone.leave.isVisible());
    await locked(phone, phone.gate); await phone.shot('celular-2-progresso');
    phone.catalog.release(); await phone.picker.waitFor(); assert.ok(!await phone.gate.isVisible());
    assert.equal(await phone.preferred(), 'offline:nvi'); await phone.shot('celular-3-seletor');
    await phone.page.locator('#passage-picker-search').fill('Jo 3'); await phone.page.locator('#picker-search-submit').click();
    await phone.page.getByText('Texto de exemplo do versículo 1.').first().waitFor();
    await phone.context.close();

    // Várias versões: a pessoa escolhe a favorita, sem poder pular.
    const desk = await open({viewport: {width: 1280, height: 800}});
    await desk.bible(); await desk.gate.waitFor(); await desk.shot('computador-1-escolha');
    await desk.choose('NVI'); await desk.choose('ARA'); assert.equal(await desk.download.textContent(), 'Baixar 2 versões');
    desk.catalog.limit = 99; await desk.download.click();
    await desk.page.waitForFunction(() => document.querySelector('#bible-repository-picker progress').value === 75);
    assert.match(await desk.gate.locator('[data-progress-detail]').textContent(), /Versão 2 de 2 · 33 de 66 livros/); await desk.shot('computador-2-progresso');
    desk.catalog.release(); await desk.favorite.waitFor(); await locked(desk, desk.favorite); await desk.shot('computador-3-favorita');
    await desk.favorite.locator('[data-fav-version="offline:ara"]').click(); await desk.picker.waitFor(); assert.equal(await desk.preferred(), 'offline:ara');
    // Já instaladas, mas sem favorita: o seletor volta a pedir.
    await desk.page.keyboard.press('Escape'); await desk.picker.waitFor({state: 'hidden'});
    await desk.page.evaluate(() => { localStorage.removeItem('canvas-biblico-preferred-bible-version-v1'); document.querySelector('#add-passage-tab').click(); });
    await desk.favorite.waitFor(); assert.ok(!await desk.picker.isVisible());
    await desk.favorite.locator('[data-fav-version="offline:nvi"]').click(); await desk.picker.waitFor();
    // Nas configurações a janela fecha normalmente.
    await desk.page.keyboard.press('Escape'); await desk.page.evaluate(() => { const select = document.querySelector('#setting-favorite-version'); select.append(new Option('Baixar', '__download__')); select.value = '__download__'; select.dispatchEvent(new Event('change')); });
    await desk.gate.waitFor(); assert.ok(await desk.leave.isVisible()); await desk.page.keyboard.press('Escape'); await desk.gate.waitFor({state: 'hidden'});
    await desk.context.close();

    // Falha, falta de internet e nova tentativa: sempre há saída.
    const weak = await open({viewport: {width: 390, height: 844}, hasTouch: true, isMobile: true});
    await weak.bible(); await weak.gate.waitFor(); weak.catalog.fail = 'NVI'; await weak.choose('NVI'); await weak.download.click();
    await weak.page.waitForFunction(() => /Não foi possível baixar a NVI/.test(document.querySelector('[data-repository-status]').textContent));
    assert.equal(await weak.leave.textContent(), 'Voltar'); assert.ok(await weak.download.isEnabled(), 'a escolha continua marcada'); await weak.shot('celular-4-falha');
    await weak.leave.click(); await weak.gate.waitFor({state: 'hidden'}); assert.ok(!await weak.picker.isVisible());
    await weak.context.setOffline(true); await weak.page.evaluate(() => document.querySelector('#add-passage-tab').click()); await weak.gate.waitFor();
    assert.match(await weak.status.textContent(), /sem internet/); assert.ok(await weak.leave.isVisible()); await weak.shot('celular-5-sem-internet');
    await weak.context.setOffline(false); await weak.page.waitForFunction(() => !document.querySelector('[data-repository-status]').textContent); assert.ok(!await weak.leave.isVisible());
    // A conexão cai no meio do download.
    weak.catalog.fail = ''; weak.catalog.served = 0; weak.catalog.limit = 10; assert.ok(await weak.gate.locator('input[value="NVI"]').isChecked(), 'a escolha anterior continua marcada'); await weak.download.click();
    await weak.page.waitForFunction(() => document.querySelector('#bible-repository-picker progress').value === 15); await weak.context.setOffline(true);
    await weak.page.waitForFunction(() => /A conexão caiu/.test(document.querySelector('[data-repository-status]').textContent)); assert.ok(await weak.leave.isVisible());
    await weak.context.setOffline(false); weak.catalog.release(); await weak.download.click(); await weak.picker.waitFor();
    await weak.context.close();

    // Conexão parada: depois de 20 segundos dá para cancelar.
    const slow = await open({viewport: {width: 1280, height: 800}});
    await slow.bible(); await slow.gate.waitFor(); await slow.choose('ACF'); await slow.page.clock.install(); slow.catalog.limit = 5; await slow.download.click();
    await slow.page.waitForFunction(() => document.querySelector('#bible-repository-picker progress').value === 7); assert.ok(!await slow.leave.isVisible());
    await slow.page.clock.runFor(21000); assert.equal(await slow.leave.textContent(), 'Cancelar download'); await slow.leave.click();
    await slow.page.waitForFunction(() => /foi cancelado/.test(document.querySelector('[data-repository-status]').textContent)); assert.equal(await slow.leave.textContent(), 'Voltar');
    await slow.context.close();

    // Aparelho novo: a versão da conta já está sendo baixada e a janela mostra esse download.
    const fresh = await open({viewport: {width: 1280, height: 800}}, {'canvas-biblico-offline-bible-editions-v1': '["NVI"]', 'canvas-biblico-preferred-bible-version-v1': 'offline:nvi'});
    fresh.catalog.limit = 20; await fresh.bible(); await fresh.page.waitForFunction(() => document.querySelector('#bible-repository-picker[open] progress')?.value === 30);
    fresh.catalog.release(); await fresh.picker.waitFor(); assert.equal(await fresh.preferred(), 'offline:nvi');
    await fresh.context.close();
    assert.deepEqual(errors, []);
    console.log('OK: download de Bíblias');
  } finally { await browser.close(); server.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; server.close(); });
