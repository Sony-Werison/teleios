// Lombada personalizada: escolher a faixa da capa, salvar, voltar ao padrão, e o contraste do texto em qualquer arte.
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
const svg = body => `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="600" viewBox="0 0 400 600">${body}</svg>`;
const checker = Array.from({length: 150}, (_, i) => `<rect x="${i % 10 * 40}" y="${Math.floor(i / 10) * 40}" width="40" height="40" fill="${(i + Math.floor(i / 10)) % 2 ? '#fff' : '#000'}"/>`).join('');
const covers = {
  // Três faixas de cores bem diferentes: dá para saber de onde veio o recorte.
  faixas: svg('<rect width="134" height="600" fill="#c81e1e"/><rect x="134" width="133" height="600" fill="#f5e6a8"/><rect x="267" width="133" height="600" fill="#123a8c"/><circle cx="200" cy="200" r="60" fill="#0b7a3b"/>'),
  xadrez: svg(checker),
  poente: svg('<defs><linearGradient id="g" x2="0" y2="1"><stop stop-color="#1b1f4b"/><stop offset=".5" stop-color="#e2673a"/><stop offset="1" stop-color="#ffe9a8"/></linearGradient></defs><rect width="400" height="600" fill="url(#g)"/><circle cx="200" cy="330" r="70" fill="#fff6d8"/><path d="M0 470 120 380 220 460 320 360 400 440V600H0Z" fill="#231942"/>'),
  medio: svg('<rect width="400" height="600" fill="#777777"/>'),
  bloqueada: svg(checker)
};
const url = name => `https://capas.exemplo.test/${name}.svg`;
const books = [['faixas', 'O peregrino', 'John Bunyan'], ['xadrez', 'Confissões', 'Agostinho'], ['poente', 'As institutas', 'João Calvino'], ['medio', 'Teologia sistemática', 'Louis Berkhof'], ['bloqueada', 'Cristianismo puro', 'C. S. Lewis'], ['', 'Livro sem capa', 'Autor']]
  .map(([id, title, author]) => ({id: id || 'sem', title, author, coverUrl: id ? url(id) : '', status: 'read', finishedAt: '2025-08', pages: 500, createdAt: at, updatedAt: at}));

(async () => {
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const base = 'http://127.0.0.1:' + server.address().port;
  const browser = await chromium.launch(process.env.CHROME_PATH ? {executablePath: process.env.CHROME_PATH} : {});
  try {
    for (const [device, viewport, theme] of [['computador', {width: 1280, height: 800}, 'light'], ['celular', {width: 390, height: 844}, 'dark']]) {
      const touch = device === 'celular';
      const context = await browser.newContext({serviceWorkers: 'block', locale: 'pt-BR', viewport, deviceScaleFactor: shots ? 2 : 1, hasTouch: touch, isMobile: touch});
      let rows = [{storage_key: KEY, value: JSON.stringify(books)}, {storage_key: 'canvas-biblico-theme', value: theme}];
      await context.route('**/*', route => {
        const request = route.request(), target = request.url();
        if (target.startsWith(base)) return route.continue();
        const cover = target.match(/^https:\/\/capas\.exemplo\.test\/(\w+)\.svg$/)?.[1];
        if (cover) return route.fulfill({contentType: 'image/svg+xml', body: covers[cover], headers: cover === 'bloqueada' ? {} : {'access-control-allow-origin': '*'}});
        if (target.includes('/rest/v1/')) {
          if (request.method() === 'GET') return route.fulfill({json: rows});
          for (const row of [].concat(request.postDataJSON() || [])) rows = [...rows.filter(item => item.storage_key !== row.storage_key), row];
          return route.fulfill({json: []});
        }
        if (target.includes('/auth/v1/user')) return route.fulfill({json: {id: 'test-user', email: 'test@example.invalid'}});
        return route.abort();
      });
      await context.addInitScript(() => {
        const token = btoa('{"alg":"none"}') + '.' + btoa(JSON.stringify({sub: 'test-user', exp: 4102444800})) + '.test';
        localStorage.setItem('sb-jddepijzyaiufsaaazxn-auth-token', JSON.stringify({access_token: token, refresh_token: 'test', expires_at: 4102444800, expires_in: 3600, token_type: 'bearer', user: {id: 'test-user', email: 'test@example.invalid'}}));
      });
      const page = await context.newPage(), errors = [];
      page.setDefaultTimeout(8000); page.on('pageerror', error => errors.push(error.message));
      const shot = name => shots ? page.screenshot({path: path.join(shots, `${device}-${name}.png`)}) : null;
      const stored = id => page.evaluate(([key, id]) => JSON.parse(localStorage.getItem(key)).find(book => book.id === id), [KEY, id]);
      const openShelf = async () => {
        await page.goto(base + '/'); await page.locator('#home-screen').waitFor({state: 'visible'});
        await page.locator('#home-screen [data-home-card="books"], #home-screen .home-dock-item', {hasText: /Estante|Livros/}).first().click();
        await page.locator('.bs-bookcase').first().waitFor();
      };
      const dialog = page.locator('.bs-spine-dialog'), frame = dialog.locator('[data-spine-frame]'), stage = dialog.locator('[data-spine-stage]');
      const openEditor = async id => {
        await page.locator(`[data-bs-shelf-menu="${id}"]`).click();
        await page.locator(`.bs-floating-menu [data-bs-edit-spine="${id}"]`).click();
        await frame.waitFor();
      };
      const save = async () => { await dialog.locator('[data-spine-save]').click(); await dialog.waitFor({state: 'detached'}); };
      // Pior contraste entre o texto e o que está pintado atrás dele, medido na tela (com brilho e sombra da lombada).
      const worstContrast = async (host, label) => {
        const inks = await host.evaluate(el => ['.bs-spine-title', '.bs-spine-author'].map(name => {
          const node = el.querySelector(name), box = node.getBoundingClientRect(), own = el.getBoundingClientRect();
          return {color: getComputedStyle(node).color.match(/[\d.]+/g).map(Number), x: box.x - own.x, y: box.y - own.y, w: box.width, h: box.height, W: own.width};
        }));
        await host.evaluate(el => { el.querySelector('.bs-spine-label').style.opacity = 0; });
        const png = (await host.screenshot({animations: 'disabled'})).toString('base64');
        await host.evaluate(el => { el.querySelector('.bs-spine-label').style.opacity = ''; });
        const worst = await page.evaluate(async ([png, inks]) => {
          const img = new Image(); img.src = 'data:image/png;base64,' + png; await img.decode();
          const canvas = document.createElement('canvas'); canvas.width = img.width; canvas.height = img.height;
          const ctx = canvas.getContext('2d'); ctx.drawImage(img, 0, 0);
          const lum = rgb => { const [r, g, b] = rgb.map(v => (v /= 255) <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
          return inks.map(({color, x, y, w, h, W}) => {
            const k = img.width / W, data = ctx.getImageData(x * k, y * k, Math.max(1, w * k), Math.max(1, h * k)).data, ink = lum(color.slice(0, 3));
            let min = 21;
            for (let i = 0; i < data.length; i += 4) { const back = lum([data[i], data[i + 1], data[i + 2]]); min = Math.min(min, (Math.max(ink, back) + 0.05) / (Math.min(ink, back) + 0.05)); }
            return min;
          });
        }, [png, inks]);
        for (const value of worst) assert.ok(value >= 4.5, `${label}: contraste ${value.toFixed(2)}`);
        return worst;
      };
      const spine = id => page.locator(`.bs-spine-btn[data-bs-open-book="${id}"]`);

      await openShelf();
      await page.locator('[data-bs-view="covers"]').click();
      // Sem capa não há o que recortar.
      await page.locator('[data-bs-shelf-menu="sem"]').click();
      assert.equal(await page.locator('.bs-floating-menu [data-bs-edit-spine]').count(), 0);
      await page.keyboard.press('Escape'); await page.locator('#bookshelf-title, h1').first().click({force: true}).catch(() => {});

      // Arrastar a faixa para a direita: a arte passa a vir da parte azul da capa.
      await openEditor('faixas');
      await dialog.locator('[data-spine-zoom]').fill('60');
      const box = await stage.boundingBox(), grip = await frame.boundingBox();
      assert.ok(grip.width / grip.height < 0.4, 'a faixa é vertical');
      await page.mouse.move(grip.x + grip.width / 2, grip.y + grip.height / 2); await page.mouse.down();
      await page.mouse.move(box.x + box.width + 40, grip.y + grip.height / 2, {steps: 6}); await page.mouse.up();
      await page.waitForTimeout(100);
      const moved = await frame.boundingBox();
      assert.ok(Math.abs(moved.x + moved.width - box.x - box.width) < 1.5, 'a faixa para na borda da capa');
      await shot('editor');
      await worstContrast(dialog.locator('[data-spine-preview]'), 'prévia');
      await save();
      const crop = (await stored('faixas')).spineCrop;
      assert.ok(crop.x > 0.8 && crop.size < 0.7, JSON.stringify(crop));

      // Teclado, e cancelar não salva.
      await openEditor('poente');
      const before = await frame.boundingBox(); await frame.press('ArrowRight'); const after = await frame.boundingBox();
      assert.ok(after.x > before.x);
      if (shots) await shot('editor-poente');
      await dialog.locator('.app-modal-actions [data-spine-cancel]').click(); await dialog.waitFor({state: 'detached'});
      assert.equal((await stored('poente')).spineCrop, undefined);

      // Contraste em todas as lombadas, primeiro no padrão e depois personalizadas.
      const spines = async () => { await page.locator('[data-bs-view="spines"]').click(); await page.waitForTimeout(500); await page.mouse.move(2, 2); };
      await spines(); await shot('lombadas-antes');
      const report = {};
      for (const book of books) report[book.id] = await worstContrast(spine(book.id), `${book.id} (antes)`);
      await page.locator('[data-bs-view="covers"]').click();
      for (const id of ['xadrez', 'poente', 'medio', 'bloqueada']) { await openEditor(id); await save(); }
      await spines(); await page.waitForTimeout(3000); await shot('lombadas-depois');
      for (const book of books) report[`${book.id}*`] = await worstContrast(spine(book.id), `${book.id} (personalizada)`);
      if (shots) console.log(device, JSON.stringify(report, (key, value) => typeof value === 'number' ? +value.toFixed(1) : value));
      const blue = await spine('faixas').locator('canvas').evaluate(canvas => [...canvas.getContext('2d').getImageData(canvas.width / 2, canvas.height / 2, 1, 1).data]);
      assert.ok(blue[2] > blue[0] * 2, `arte azul, veio ${blue}`);

      // Títulos longos cabem inteiros, logo ao abrir a estante e depois de editar o livro.
      // As reticências aparecem por fração de pixel, que scrollHeight arredonda: compara com a altura sem limite.
      const cut = () => page.locator('.bs-spine-label').evaluateAll(labels => labels.flatMap(label => {
        const box = label.getBoundingClientRect(), wrapped = label.classList.contains('is-wrapped');
        return [...label.children].filter(el => {
          const own = el.getBoundingClientRect();
          el.style.maxHeight = 'none'; const natural = el.getBoundingClientRect().height; el.style.maxHeight = '';
          return (wrapped ? el.scrollHeight > el.clientHeight : natural > own.height + 0.01) || el.scrollWidth > el.clientWidth + 2 || own.left < box.left - 0.5 || own.right > box.right + 0.5;
        }).map(el => el.textContent);
      }));
      await page.evaluate(([key, long]) => {
        const list = JSON.parse(localStorage.getItem(key));
        for (const [id, title, author, pages] of long) Object.assign(list.find(book => book.id === id), {title, author, pages});
        localStorage.setItem(key, JSON.stringify(list));
      }, [KEY, [['faixas', 'Introdução ao Novo Testamento', 'D. A. Carson & Douglas J. Moo', 1024], ['xadrez', 'Introdução ao Novo Testamento D. A. Carson Douglas Moo', 'D. A. Carson & Douglas J. Moo', 1024], ['poente', 'Introdução ao Novo Testamento', 'Carson', 90], ['medio', 'Teologia bíblica do Antigo e do Novo Testamento', 'Geerhardus Vos', 480]]]);
      await page.waitForTimeout(1500); await openShelf();
      await spine('faixas').waitFor(); await page.waitForTimeout(400); await shot('titulos-longos');
      assert.deepEqual(await cut(), [], 'textos cortados ao abrir');
      await page.locator('[data-bs-view="cards"]').click();
      await page.locator('[data-bs-card-menu="faixas"]').click();
      await page.locator('[data-bs-card-menu-panel="faixas"] [data-bs-edit-book]').click();
      await page.locator('.bs-modal-dialog [name="title"]').fill('Introdução à teologia do Novo Testamento');
      await page.locator('.bs-modal-dialog [type="submit"]').click(); await page.locator('.bs-modal-dialog').waitFor({state: 'detached'});
      await spines();
      assert.equal(await spine('faixas').locator('.bs-spine-title').textContent(), 'Introdução à teologia do Novo Testamento');
      assert.deepEqual(await cut(), [], 'textos cortados depois de editar');

      // Continua depois de recarregar.
      await page.waitForTimeout(1500); await openShelf(); await page.waitForTimeout(500);
      assert.ok(await spine('faixas').getAttribute('data-bs-spine-crop'));
      await worstContrast(spine('faixas'), 'faixas (recarregada)');

      // Trocar a capa abandona o recorte antigo; voltar ao padrão apaga o recorte.
      await page.locator('[data-bs-view="cards"]').click();
      await page.locator('[data-bs-card-menu="faixas"]').click();
      await page.locator('[data-bs-card-menu-panel="faixas"] [data-bs-edit-spine]').click();
      await dialog.locator('[data-spine-reset]').click(); await dialog.waitFor({state: 'detached'});
      assert.equal((await stored('faixas')).spineCrop, undefined);
      await page.locator('[data-bs-card-menu="poente"]').click();
      await page.locator('[data-bs-card-menu-panel="poente"] [data-bs-edit-book]').click();
      const form = page.locator('.bs-modal-dialog');
      await form.locator('[name="coverUrl"]').evaluate((input, value) => { input.value = value; }, url('medio'));
      await form.locator('[type="submit"]').click(); await form.waitFor({state: 'detached'});
      await spines();
      assert.equal(await spine('poente').getAttribute('data-bs-spine-crop'), null);

      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      assert.deepEqual(errors, []);
      await context.close();
    }
    console.log('Lombada personalizada: tudo certo.');
  } finally { await browser.close(); server.close(); }
})().catch(error => { console.error(error); process.exit(1); });
