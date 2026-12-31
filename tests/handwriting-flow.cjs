// Manuscrito: botão da S Pen, cursor de hover, altura do campo e limpeza dos traços.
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
const KEY = 'canvas-biblico-bookshelf-v1', at = '2026-01-02T00:00:00.000Z';
const books = [{id: 'b1', title: 'O peregrino', author: 'John Bunyan', status: 'reading', summary: {theme: '', thesis: '', chapters: [{id: 'c1', title: 'A cidade', argument: '', sections: []}]}, createdAt: at, updatedAt: at}];

(async () => {
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const base = 'http://127.0.0.1:' + server.address().port;
  const browser = await chromium.launch(process.env.CHROME_PATH ? {executablePath: process.env.CHROME_PATH} : {});
  try {
    for (const [device, viewport] of [['tablet', {width: 1280, height: 800}], ['tablet-em-pe', {width: 800, height: 1280}], ['celular-deitado', {width: 760, height: 360}]]) {
      const context = await browser.newContext({serviceWorkers: 'block', locale: 'pt-BR', viewport, deviceScaleFactor: shots ? 2 : 1});
      let rows = [{storage_key: KEY, value: JSON.stringify(books)}];
      await context.route('**/*', route => {
        const request = route.request(), url = request.url(); if (url.startsWith(base)) return route.continue();
        if (url.includes('/rest/v1/')) { if (request.method() === 'GET') return route.fulfill({json: rows}); for (const row of [].concat(request.postDataJSON() || [])) rows = [...rows.filter(item => item.storage_key !== row.storage_key), row]; return route.fulfill({json: []}); }
        if (url.includes('/auth/v1/user')) return route.fulfill({json: {id: 'test-user', email: 'test@example.invalid'}});
        return route.abort();
      });
      await context.addInitScript(() => {
        const token = btoa('{"alg":"none"}') + '.' + btoa(JSON.stringify({sub: 'test-user', exp: 4102444800})) + '.test';
        localStorage.setItem('sb-jddepijzyaiufsaaazxn-auth-token', JSON.stringify({access_token: token, refresh_token: 'test', expires_at: 4102444800, expires_in: 3600, token_type: 'bearer', user: {id: 'test-user', email: 'test@example.invalid'}}));
      });
      const page = await context.newPage(), errors = []; page.setDefaultTimeout(8000); page.on('pageerror', error => errors.push(error.message));
      await page.goto(base + '/'); await page.locator('#home-screen').waitFor({state: 'visible'});
      await page.locator('#home-screen [data-home-card="books"], #home-screen .home-dock-item', {hasText: /Estante|Livros/}).first().click();
      await page.locator('[data-bs-open-book="b1"]').first().click();

      const themeMode = mode => page.locator(`[data-field-key="theme"][data-bs-field-mode="${mode}"]`).click();
      const theme = page.locator('[data-bs-inline-hw="theme"]'), canvas = theme.locator('canvas'), ring = theme.locator('[data-hw-cursor-ring]');
      const stored = () => page.evaluate(key => JSON.parse(localStorage.getItem(key))[0].summary.themeHandwriting?.strokes.length || 0, KEY);
      const height = () => canvas.evaluate(node => node.offsetHeight);
      const saved = () => page.waitForTimeout(330);
      const pen = (type, x, y, extra = {}) => canvas.evaluate((node, [type, x, y, extra]) => {
        const box = node.getBoundingClientRect();
        node.dispatchEvent(new PointerEvent(type, {bubbles: true, cancelable: true, pointerId: 7, pointerType: 'pen', isPrimary: true, clientX: box.left + x, clientY: box.top + y, button: type === 'pointermove' ? -1 : 0, buttons: type === 'pointerup' ? 0 : 1, pressure: type === 'pointerup' ? 0 : 0.48271, ...extra}));
      }, [type, x, y, extra]);
      // O traço inteiro vai em uma chamada só: uma ida ao navegador por ponto deixaria o teste lento.
      const draw = (y, from = 40, to = 180) => canvas.evaluate((node, [y, from, to]) => {
        const box = node.getBoundingClientRect(), send = (type, x, dy, pressure) => node.dispatchEvent(new PointerEvent(type, {bubbles: true, cancelable: true, pointerId: 7, pointerType: 'pen', isPrimary: true, clientX: box.left + x, clientY: box.top + y + dy, button: type === 'pointermove' ? -1 : 0, buttons: type === 'pointerup' ? 0 : 1, pressure}));
        send('pointerdown', from, 0, 0.48271); for (let x = from + 10; x <= to; x += 10) send('pointermove', x, x % 20 ? 4 : 0, 0.3 + x / 1000); send('pointerup', to, 0, 0);
      }, [y, from, to]);
      const hover = (x, y, buttons = 0) => pen('pointermove', x, y, {buttons, pressure: 0});
      const clear = async () => { await theme.locator('[data-hw-clear]').click(); await page.getByRole('button', {name: 'Limpar', exact: true}).click(); await saved(); };

      await themeMode('handwriting'); await canvas.waitFor();
      const empty = await height();
      assert.doesNotMatch(await theme.innerText(), /traços? *$|\d+ traço|Vazio/m, 'sem contador');

      // Limpar logo depois de escrever, sair do campo e voltar: nada reaparece.
      await draw(40); await draw(80); await saved(); assert.equal(await stored(), 2);
      await clear(); assert.equal(await stored(), 0, 'a lixeira apaga o que acabou de ser escrito');
      await themeMode('text'); await themeMode('handwriting'); await canvas.waitFor();
      assert.equal(await stored(), 0); assert.equal(await theme.locator('[data-hw-empty]').isVisible(), true);

      // A pergunta aberta sobrevive a uma atualização vinda de outro aparelho.
      await draw(40); await saved();
      await theme.locator('[data-hw-clear]').click();
      await page.evaluate(key => {
        const list = JSON.parse(localStorage.getItem(key)); list[0].summary.themeHandwriting.strokes.push({id: 'outro', tool: 'pen', nib: 'fountain', color: 'ink-auto', width: 2, opacity: 1, points: [[20, 90, 0.5], [60, 90, 0.5]]});
        localStorage.setItem(key, JSON.stringify(list)); window.dispatchEvent(new CustomEvent('teleios:cloud-update', {detail: {key}}));
      }, KEY);
      await page.waitForTimeout(300);
      await page.getByRole('button', {name: 'Limpar', exact: true}).click(); await saved();
      assert.equal(await stored(), 0); assert.equal(await theme.locator('[data-hw-empty]').isVisible(), true, 'o quadro mostra o que está salvo');

      // A altura fica parada ao escrever, apagar e sincronizar; só cresce, em poucos saltos, quando falta espaço.
      const whole = () => theme.evaluate(node => node.offsetHeight), start = await whole();
      assert.equal(empty, 128, 'começa baixo');
      await draw(30); await draw(75); assert.equal(await whole(), start, 'fora do último quarto, a altura não muda');
      // Entrou no último quarto: cresce ainda durante o traço, sem cortar nem encolher ao levantar a caneta.
      await pen('pointerdown', 60, 60); await pen('pointermove', 70, 110); await page.waitForTimeout(50);
      const live = await height(); assert.ok(live > empty, 'cresce durante o traço');
      await pen('pointermove', 80, 150); await pen('pointerup', 80, 150); assert.ok(await height() >= live);
      await clear(); assert.equal(await height(), empty); await draw(30);
      const heights = [await height()];
      for (let y = 62; y < 620; y += 32) { await draw(y); heights.push(await height()); assert.ok(heights.at(-1) >= y + 32, 'há espaço para a próxima linha'); }
      assert.deepEqual(heights, [...heights].sort((a, b) => a - b), 'nunca encolhe ao escrever');
      assert.ok(new Set(heights).size <= 9, `poucos saltos: ${[...new Set(heights)]}`);
      const tall = await height(); assert.ok(tall > 460, `cresceu para ${tall}`);
      // Apagar ou desfazer o que fez a folha crescer desce os mesmos degraus; o resto não mexe na altura.
      const undo = theme.locator('[data-hw-undo]'), redo = theme.locator('[data-hw-redo]');
      const erase = async (from, to) => { await hover(100, from, 1); await page.waitForTimeout(150); await hover(100, from, 1); await hover(100, to, 1); await hover(100, to, 0); };
      await erase(120, 200); assert.equal(await height(), tall, 'apagar no meio não muda a altura');
      await undo.click(); assert.equal(await height(), tall);
      await erase(400, 625); const less = await height(); assert.ok(less < tall && less >= 380, `apagar o fim diminui: ${less}`);
      await undo.click(); assert.equal(await height(), tall, 'desfazer a borracha devolve a altura');
      for (let step = heights.length - 2; step >= heights.length - 8; step--) { await undo.click(); assert.equal(await height(), heights[step], 'desfazer percorre as mesmas alturas'); }
      for (let step = heights.length - 7; step < heights.length; step++) { await redo.click(); assert.equal(await height(), heights[step], 'refazer também'); }
      await saved();
      await page.evaluate(key => {
        const list = JSON.parse(localStorage.getItem(key)); list[0].summary.chapters.push({id: 'c9', title: 'Novo', argument: '', sections: []});
        localStorage.setItem(key, JSON.stringify(list)); window.dispatchEvent(new CustomEvent('teleios:cloud-update', {detail: {key}}));
      }, KEY);
      await page.locator('[data-bs-ch-title="c9"]').waitFor(); await page.waitForTimeout(100);
      assert.equal(await height(), tall, 'uma atualização recebida não muda a altura');
      const inner = await theme.locator('[data-hw-scroll]').evaluate(node => [node.scrollHeight, node.clientHeight]); assert.ok(inner[0] - inner[1] <= 1, 'sem rolagem interna');
      assert.ok(await theme.evaluate(node => node.offsetHeight) >= tall, 'o campo mostra a folha inteira');
      await saved(); if (shots) await theme.screenshot({path: path.join(shots, `${device}-campo.png`)});
      await themeMode('text'); await themeMode('handwriting'); await canvas.waitFor(); assert.equal(await height(), tall, 'a altura volta igual ao reabrir');
      // Ao reabrir o livro, a folha volta ao tamanho do que está escrito.
      await page.locator('[data-bs-back]').first().click(); await page.locator('[data-bs-open-book="b1"]').first().click(); await canvas.waitFor();
      assert.equal(await height(), tall); await clear(); assert.equal(await height(), empty); await draw(120); for (const y of [200, 290, 380]) await draw(Math.min(y, await height() - 20));
      // O dedo sobre a folha rola a página.
      const scroller = () => page.locator('[data-bs-inline-hw="theme"]').evaluate(node => { let top = 0; for (let item = node; item; item = item.parentElement) top += item.scrollTop; return top; });
      const top = await scroller(), finger = {pointerId: 9, pointerType: 'touch'};
      await pen('pointerdown', 100, 300, finger);
      await canvas.evaluate(node => { const box = node.getBoundingClientRect(); node.dispatchEvent(new PointerEvent('pointermove', {bubbles: true, pointerId: 9, pointerType: 'touch', clientX: box.left + 100, clientY: box.top + 220, buttons: 1})); });
      await pen('pointerup', 100, 220, finger);
      assert.ok(await scroller() > top, 'a página rola com o dedo');
      // As opções abrem inteiras mesmo em um campo baixo.
      await clear(); await saved(); assert.equal(await height(), empty);

      // Durante o traço só ele é redesenhado; a imagem tem de ser a mesma do desenho completo.
      await draw(40); await draw(70);
      const image = () => canvas.evaluate(node => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(() => done(node.toDataURL())))));
      await pen('pointerdown', 60, 30); await pen('pointermove', 90, 60); await pen('pointermove', 120, 40); await pen('pointermove', 150, 75); await pen('pointermove', 170, 115); // passa pelo crescimento da folha
      const during = await image(); await pen('pointerup', 170, 115); assert.equal(during === await image(), true, 'traço em andamento igual ao desenho completo');
      await clear();

      // Cursor: some quando a caneta para de mandar sinal, inclusive depois de escrever.
      await page.mouse.move(0, 0); await page.waitForTimeout(60); // o mouse do teste não pode sair da folha no meio da conferência
      await hover(60, 60); assert.equal(await ring.isVisible(), true);
      // Escrevendo, só a tinta aparece; ao levantar a caneta, o anel volta.
      await pen('pointerdown', 60, 60); assert.equal(await ring.isVisible(), false, 'sem anel no contato');
      await pen('pointermove', 90, 70); assert.equal(await ring.isVisible(), false, 'sem anel durante o traço');
      await pen('pointerup', 90, 70); await hover(95, 70); assert.equal(await ring.isVisible(), true);
      // No Android o sistema já desenha o anel da caneta: o do app aparece só para a borracha.
      await page.evaluate(() => Object.defineProperty(navigator, 'userAgent', {configurable: true, value: 'Mozilla/5.0 (Linux; Android 16)'}));
      await hover(96, 70); assert.equal(await ring.isVisible(), false, 'um anel só no Android');
      await hover(96, 72, 2); assert.equal(await ring.isVisible(), true, 'a borracha mostra a área');
      if (shots) await page.screenshot({path: path.join(shots, `${device}-borracha.png`)});
      await hover(96, 74); assert.equal(await ring.isVisible(), false, 'soltar o botão tira a borracha na hora');
      await page.evaluate(() => { delete navigator.userAgent; }); await clear(); await hover(60, 60);
      await page.waitForTimeout(500); assert.equal(await ring.isVisible(), false, 'sem sinal da caneta o cursor some');
      await draw(60); await page.waitForTimeout(500); assert.equal(await ring.isVisible(), false);
      await saved(); assert.equal(await stored(), 1);

      // Botão da S Pen no Android: no ar chega como botão principal com pressão zero.
      await hover(100, 20, 0); await hover(100, 25, 1); await page.waitForTimeout(150);
      await hover(100, 30, 1); assert.match(await ring.getAttribute('class'), /is-eraser/);
      await hover(100, 110, 1); await hover(100, 112, 0); await saved(); assert.equal(await stored(), 0, 'apaga com o botão, sem pointerdown');
      await theme.locator('[data-hw-undo]').click(); await saved(); assert.equal(await stored(), 1, 'desfazer devolve');
      // Toque que perde a informação do botão: hover com botão, saída do hover e contato comum.
      await hover(20, 20, 1); await pen('pointerout', 20, 20, {buttons: 0}); await pen('pointerleave', 20, 20, {buttons: 0});
      await pen('pointerdown', 100, 20); await pen('pointermove', 100, 110); await pen('pointerup', 100, 110);
      await saved(); assert.equal(await stored(), 0, 'apaga no contato');
      // Sem o botão, continua escrevendo.
      await hover(40, 40); await draw(50); await saved(); assert.equal(await stored(), 1);

      await theme.locator('[data-hw-popover="style"]').click();
      const panel = theme.locator('[data-hw-popover-panel]'); await panel.waitFor();
      const seen = await panel.evaluate(node => { node.scrollIntoView({block: 'center'}); const box = node.getBoundingClientRect(), at = document.elementFromPoint(box.left + box.width / 2, Math.min(innerHeight - 4, box.bottom - 6)); return node.scrollHeight <= node.clientHeight + 1 && node.contains(at); });
      assert.equal(seen, true, 'opções da caneta visíveis');
      if (shots) await page.screenshot({path: path.join(shots, `${device}-opcoes.png`)});
      // Digitar no mesmo campo não apaga o que foi escrito à mão.
      await themeMode('text'); await page.locator('[data-bs-flow-theme] + .md-surface').fill('A jornada da fé'); await saved();
      assert.equal(await stored(), 1, 'o manuscrito continua salvo');
      assert.deepEqual(errors, []);
      await context.close();
    }
    console.log('Manuscrito: ok');
  } finally { await browser.close(); server.close(); }
})().catch(error => { console.error(error); server.close(); process.exitCode = 1; });
