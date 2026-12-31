// Estante: registrar o que foi lido, filtrar, agrupar, editar, adicionar sem sair da estante e reordenar arrastando.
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
const chapter = (id, title, ...sections) => ({id, title, argument: `Argumento de ${title}`, sections: sections.map(name => ({id: name, name, argument: `Sobre ${name}`}))});
const books = [
  {id: 'b1', title: 'O peregrino', author: 'John Bunyan', pages: 400, isbn: '9788573256789', year: 1678, publisher: 'Mundo Cristão', status: 'reading', startedAt: '2025-12-01', summary: {theme: '', thesis: '', chapters: [chapter('c1', 'A cidade', 's1', 's2'), chapter('c2', 'A porta estreita', 's3'), chapter('c3', 'O vale')]}, createdAt: at, updatedAt: at},
  {id: 'b2', title: 'Confissões', author: 'Agostinho', status: 'read', finishedAt: '2025-08', rating: 5, summary: {theme: '', thesis: '', chapters: [{id: 'v1', title: 'Capítulo 1', argument: '', sections: [{id: 'v2', name: '', argument: ''}]}]}, createdAt: at, updatedAt: at},
  {id: 'b3', title: 'As institutas', author: 'João Calvino', status: 'want', createdAt: at, updatedAt: at}
];
books[0].summary.chapters[0].sections[1].argumentHandwriting = {template: 'lined', strokes: [{id: 'st-1', tool: 'pen', nib: 'fountain', color: 'ink-auto', width: 2.5, opacity: 1, points: [[10, 20, 0.5], [600.5, 60, 0.5]]}]};
(async () => {
  // Organização da lista de capítulos
  const esbuild = require('esbuild'), built = await esbuild.build({stdin: {contents: "export * from './bookshelf.js'; export * from './reading-ranges.js';", resolveDir: root}, bundle: true, format: 'cjs', write: false, logLevel: 'error'});
  const module_ = {exports: {}}; new Function('module', 'exports', built.outputFiles[0].text)(module_, module_.exports);
  const {formatReadRanges, applyOutlineOrder} = module_.exports;
  for (const [typed, wanted] of [
    ['3, 1 a 2, 7, Conclusão', '1–3, 7, Conclusão'], ['1-4,7', '1–4, 7'], ['1 2 3 9', '1–3, 9'], ['5 e 6', '5, 6'], ['10; 2', '2, 10'], ['4-1, 2', '1–4'],
    ['Introdução, 1, 1, introdução, Apêndice 2', 'Introdução, 1, Apêndice 2'], ['1–4, 7', '1–4, 7'], ['12', '12'], [' , ', ''], [undefined, '']
  ]) assert.equal(formatReadRanges(typed), wanted, String(typed));

  // Ordem dos capítulos: seção que chegou por outro lado durante o arraste não some.
  const outline = {theme: 't', chapters: [{id: 'a', sections: [{id: 'a1'}, {id: 'novo'}]}, {id: 'b', sections: []}, {id: 'c', sections: []}]};
  assert.deepEqual(applyOutlineOrder(outline, [{id: 'b', sections: ['a1']}, {id: 'a', sections: []}]), {theme: 't', chapters: [{id: 'b', sections: [{id: 'a1'}]}, {id: 'a', sections: [{id: 'novo'}]}, {id: 'c', sections: []}]});

  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const base = 'http://127.0.0.1:' + server.address().port;
  const browser = await chromium.launch(process.env.CHROME_PATH ? {executablePath: process.env.CHROME_PATH} : {});
  try {
    for (const [device, viewport, theme] of [['computador', {width: 1280, height: 800}, 'light'], ['celular', {width: 390, height: 844}, 'dark'], ['tablet', {width: 800, height: 1280}, 'dark']]) {
      const context = await browser.newContext({serviceWorkers: 'block', locale: 'pt-BR', viewport, deviceScaleFactor: shots ? 2 : 1, hasTouch: device !== 'computador', isMobile: device !== 'computador'});
      let rows = [{storage_key: KEY, value: JSON.stringify(books)}, {storage_key: 'canvas-biblico-theme', value: theme}];
      let api = ''; // '' = hospedagem sem servidor (404)
      await context.route('**/*', route => {
        const request = route.request(), url = request.url(); if (url.startsWith(base + '/api/book-search') && api) return api === 'fora' ? route.fulfill({status: 502, json: {error: 'x'}}) : route.fulfill({json: {results: [{title: 'Pela função', author: 'Servidor', source: 'x'}]}});
        if (url.startsWith(base)) return route.continue();
        if (url.startsWith('https://openlibrary.org/') && api !== 'fora') return route.fulfill({headers: {'access-control-allow-origin': '*'}, json: {docs: [{key: '/works/1', title: 'Introdução ao Novo Testamento', author_name: ['D. A. Carson'], first_publish_year: 1997}]}});
        if (url.includes('/rest/v1/')) { if (request.method() === 'GET') return route.fulfill({json: rows}); for (const row of [].concat(request.postDataJSON() || [])) rows = [...rows.filter(item => item.storage_key !== row.storage_key), row]; return route.fulfill({json: []}); }
        if (url.includes('/auth/v1/user')) return route.fulfill({json: {id: 'test-user', email: 'test@example.invalid'}});
        return route.abort();
      });
      await context.addInitScript(() => {
        const token = btoa('{"alg":"none"}') + '.' + btoa(JSON.stringify({sub: 'test-user', exp: 4102444800})) + '.test';
        localStorage.setItem('sb-jddepijzyaiufsaaazxn-auth-token', JSON.stringify({access_token: token, refresh_token: 'test', expires_at: 4102444800, expires_in: 3600, token_type: 'bearer', user: {id: 'test-user', email: 'test@example.invalid'}}));
      });
      const page = await context.newPage(), errors = []; page.setDefaultTimeout(8000); page.on('pageerror', error => errors.push(error.message));
      const shot = name => shots ? page.screenshot({path: path.join(shots, `${device}-${name}.png`)}) : null;
      const stored = id => page.evaluate(([key, id]) => JSON.parse(localStorage.getItem(key)).find(book => book.id === id), [KEY, id]);
      const openShelf = async () => { await page.goto(base + '/'); await page.locator('#home-screen').waitFor({state: 'visible'}); await page.locator('#home-screen [data-home-card="books"], #home-screen .home-dock-item', {hasText: /Estante|Livros/}).first().click(); await page.locator('#bookshelf-title').waitFor(); };
      await openShelf();
      const panel = page.locator('[data-bs-reading-host]'), tile = number => panel.locator(`[data-reading-tile="${number}"]`), summary = {textContent: () => panel.locator('.bs-reading-summary').evaluate(node => [...node.children].map(item => item.value ?? item.textContent.trim()).join(' '))};
      const touch = device === 'computador' ? null : await context.newCDPSession(page);
      // Arraste de verdade: mouse no computador, dedo ou caneta (toque) no celular e no tablet.
      const drag = async (from, points, during) => {
        const box = await from.boundingBox(), start = [box.x + box.width / 2, box.y + box.height / 2];
        const send = (type, at) => touch ? touch.send('Input.dispatchTouchEvent', {type, touchPoints: at ? [{x: at[0], y: at[1]}] : []}) : type === 'touchStart' ? page.mouse.move(...at).then(() => page.mouse.down()) : at ? page.mouse.move(...at) : page.mouse.up();
        await send('touchStart', start);
        let last = [start[0] + 6, start[1]]; // o primeiro movimento encolhe os blocos; os destinos são medidos depois
        await send('touchMove', last); await page.waitForTimeout(60);
        for (const point of points) { const to = typeof point === 'function' ? await point() : point; for (let step = 1; step <= 6; step++) { await send('touchMove', [last[0] + (to[0] - last[0]) * step / 6, last[1] + (to[1] - last[1]) * step / 6]); await page.waitForTimeout(16); } last = to; }
        await during?.(); await send('touchEnd');
      };
      const center = async locator => { const box = await locator.boundingBox(); return [box.x + box.width / 2, box.y + box.height / 2]; };

      // As capas de frente têm proporção de livro em qualquer tela.
      const covers = await page.locator('.bs-front-cover').evaluateAll(items => items.map(item => item.offsetWidth / item.offsetHeight));
      assert.equal(covers.length, 3); for (const ratio of covers) assert.ok(ratio > 0.64 && ratio < 0.76, `capa com proporção ${ratio}`);
      await shot('capas');

      // Na ficha, marca capítulos tocando, arrastando e por "De … até …".
      await page.locator('[data-bs-open-book="b1"]').first().click(); // A ficha abre recolhida, com um resumo no botão, e continua aberta quando a tela é redesenhada.
      const heroToggle = page.locator('[data-bs-hero-toggle]'); assert.equal(await page.locator('[data-bs-rating-group]').isVisible(), false); assert.equal(await panel.isVisible(), false);
      const line = await page.locator('.bs-hero-author').boundingBox(), pick = await page.locator('[data-bs-quick-status]').boundingBox(); assert.ok(pick.x >= line.x + line.width && pick.y < line.y + line.height && pick.x + pick.width <= viewport.width, 'o status fica na linha do autor, mesmo com a ficha recolhida');
      assert.equal(await heroToggle.getAttribute('aria-expanded'), 'false'); await shot('ficha-recolhida');
      await heroToggle.click(); await page.locator('[data-bs-tab="notes"]').click(); assert.equal(await page.locator('[data-bs-rating-group]').isVisible(), true); await page.locator('[data-bs-tab="flow"]').click(); await shot('ficha-aberta');
      await page.locator('[data-bs-quick-status]').selectOption('want'); assert.equal(await panel.isVisible(), false);
      await page.locator('[data-bs-quick-status]').selectOption('partial'); assert.equal(await panel.isVisible(), true);
      // Voltar e as ações ficam em uma linha; no celular, sem cobrir a conta, até em telas estreitas.
      for (const width of device === 'celular' ? [360, 390] : [viewport.width]) {
        await page.setViewportSize({...viewport, width});
        const boxes = await page.locator('.rp-detail-nav button').evaluateAll(items => items.map(item => item.getBoundingClientRect().toJSON()));
        assert.ok(Math.max(...boxes.map(box => box.top)) - Math.min(...boxes.map(box => box.top)) < 6, 'cabeçalho em uma linha');
        if (device === 'celular') assert.ok(Math.max(...boxes.map(box => box.right)) <= width - 44, `ações até ${Math.max(...boxes.map(box => box.right))} de ${width}`);
      }
      // Páginas é a opção inicial, e o bloco inteiro cabe em duas linhas no computador.
      assert.equal(await panel.locator('[data-reading-unit="pages"]').getAttribute('aria-pressed'), 'true');
      const height = await panel.locator('.bs-reading').evaluate(node => node.offsetHeight), most = device === 'celular' ? 150 : 90; assert.ok(height <= most, `bloco com ${height}px`);
      await shot('vazio');
      await panel.locator('[data-reading-unit="chapters"]').click();
      await panel.scrollIntoViewIfNeeded();
      await drag(tile(1), [await center(tile(3))]);
      assert.equal((await stored('b1')).readChapters, '1–3');
      await tile(7).click(); await tile(9).click(); await tile(9).click(); await panel.locator('[data-reading-name="Conclusão"]').click();
      assert.equal((await stored('b1')).readChapters, '1–3, 7, Conclusão');
      await panel.locator('[data-reading-total]').fill('16'); await panel.locator('[data-reading-total]').press('Enter');
      assert.equal(await panel.locator('[data-reading-tile]').count(), 16); assert.equal(await summary.textContent(), '4 de 16 capítulos · 25%');

      const boxes = await page.locator('.bs-hero-fields :is(.bs-rating-control, .bs-date-mode-switch, .bs-hero-tag-add-btn)').evaluateAll(items => items.map(item => item.getBoundingClientRect().toJSON()));
      if (device === 'computador') assert.ok(boxes[1].right < boxes[2].left && Math.abs(boxes[0].top - boxes[2].top) < 12, 'Encerramento e Tags lado a lado, sem se sobrepor');
      // Tags: abrir o campo, adicionar várias e fechar não muda a altura da ficha nem cria outra linha.
      {
        const fields = page.locator('.bs-hero-fields'), before = await fields.evaluate(node => node.offsetHeight), input = page.locator('[data-bs-hero-tag-input]'), row = page.locator('[data-bs-hero-tag-row]');
        const oneLine = async step => {
          assert.equal(await fields.evaluate(node => node.offsetHeight), before, `a ficha não cresce: ${step}`);
          const place = await page.locator('.bs-hero-tags').evaluate(node => ({inside: [...node.children].every(item => item.getBoundingClientRect().right <= innerWidth && item.getBoundingClientRect().right <= node.getBoundingClientRect().right + 1), centers: [...node.children].map(item => { const box = item.getBoundingClientRect(); return box.top + box.height / 2; })}));
          assert.ok(place.inside, `cabe na linha: ${step}`); assert.ok(Math.max(...place.centers) - Math.min(...place.centers) < 2, `mesma linha: ${step}`);
        };
        await page.locator('[data-bs-hero-tag-toggle]').click(); await oneLine('campo aberto');
        await input.fill('seminário'); await input.press('Enter'); await oneLine('uma tag'); await shot('tag-adicionando');
        for (const tag of ['teologia', 'clássicos da literatura cristã', 'para reler']) { await input.fill(tag); await page.locator('[data-bs-hero-tag-submit]').click(); }
        await oneLine('várias tags'); assert.ok(await row.evaluate(node => node.scrollWidth - node.clientWidth - node.scrollLeft < 2), 'a última tag fica à vista'); await shot('tag-varias-campo');
        await input.press('Escape'); await oneLine('campo fechado'); await shot('tag-varias');
        assert.deepEqual((await stored('b1')).tags, ['seminário', 'teologia', 'clássicos da literatura cristã', 'para reler']);
        while (await page.locator('[data-bs-hero-tag-remove]').count()) await page.locator('[data-bs-hero-tag-remove]').last().click();
        await oneLine('sem tags');
      }
      // Encerramento: só o mês ou o dia completo. O início antigo fica guardado, sem aparecer.
      assert.equal(await panel.getByText('Apêndice').count(), 0); assert.equal(await page.locator('.bs-hero').getByText('Início').count(), 0);
      const finished = page.locator('[data-bs-hero-finished] input'), precision = mode => page.locator(`[data-bs-hero-finished] [data-bs-finished-mode="${mode}"]`).click();
      await finished.fill('2025-11-20'); await finished.blur(); assert.equal((await stored('b1')).finishedAt, '2025-11-20');
      await precision('month'); assert.equal((await stored('b1')).finishedAt, '2025-11');
      await precision('date'); assert.equal(await finished.inputValue(), '2025-11-20');
      await precision('month'); await finished.fill('2025-10'); await finished.blur();
      await precision('date'); assert.equal((await stored('b1')).finishedAt, '2025-10', 'o mês continua salvo até um dia ser escolhido');
      await finished.fill('2025-10-05'); await finished.blur();
      assert.equal((await stored('b1')).finishedAt, '2025-10-05'); assert.equal((await stored('b1')).startedAt, '2025-12-01');
      await page.waitForTimeout(3000); await page.mouse.move(2, 2); await shot('ficha');

      // Páginas: régua escolhe o intervalo, os números ajustam e o botão marca.
      await panel.locator('[data-reading-unit="pages"]').click();
      const track = await panel.locator('.bs-reading-track').boundingBox(), y = track.y + track.height / 2;
      await drag(panel.locator('.bs-reading-track'), [[track.x + track.width * 0.75, y]]);
      const from = Number(await panel.locator('[data-reading-from]').inputValue()), to = Number(await panel.locator('[data-reading-to]').inputValue());
      assert.ok(Math.abs(from - 200) <= 2 && Math.abs(to - 300) <= 2, `${from} a ${to}`); assert.equal((await stored('b1')).readPages, undefined);
      await panel.locator('[data-reading-from]').fill('1'); await panel.locator('[data-reading-to]').fill('120'); await panel.locator('[data-reading-add]').click();
      await panel.locator('[data-reading-from]').fill('260'); await panel.locator('[data-reading-to]').fill('200'); await panel.locator('[data-reading-to]').press('Enter');
      assert.equal(await page.evaluate(() => document.activeElement.matches('input')), false, 'nenhum campo fica em destaque');
      assert.equal((await stored('b1')).readPages, '1–120, 200–260'); assert.equal(await summary.textContent(), '181 de 400 páginas · 45%');
      await shot('paginas');
      await panel.locator('[data-reading-remove="200-260"]').click(); assert.equal((await stored('b1')).readPages, '1–120');

      // Reordenar capítulos: o fantasma segue o ponteiro e o lugar da queda aparece antes de soltar.
      const order = async () => (await stored('b1')).summary.chapters.map(item => `${item.id}:${item.sections.map(section => section.id)}`).join(' ');
      const card = id => page.locator(`.bs-chapters-list [data-ch-card="${id}"]`), grip = id => card(id).locator('[data-bs-grip="chapter"]'), secGrip = id => page.locator(`.bs-chapters-list [data-sec-row="${id}"] [data-bs-grip]`);
      const below = locator => async () => { const box = await locator.boundingBox(); return [box.x + 40, box.y + box.height + 4]; };
      await page.locator('[data-sec-row="s2"] [data-bs-field-mode="handwriting"]').click(); // quadro de manuscrito aberto durante o arraste
      const argument = card('c1').locator('[data-bs-ch-arg] + .md-surface');
      const edges = await card('c1').evaluate(node => [...node.querySelectorAll('.md-surface')].map(field => Math.round(field.getBoundingClientRect().right)));
      assert.ok(Math.max(...edges) - Math.min(...edges) <= 1, `campos terminam em ${edges}`);
      await argument.scrollIntoViewIfNeeded(); await page.mouse.move(2, 2); await shot('capitulos');
      await argument.fill('Texto ainda não salvo');
      await grip('c1').evaluate(node => node.scrollIntoView({block: 'center'}));
      await drag(grip('c1'), [below(card('c2'))], async () => {
        assert.equal(await page.locator('.bs-drag-ghost').count(), 1);
        assert.deepEqual(await page.locator('.bs-chapters-list > [data-ch-card]').evaluateAll(items => items.map(item => item.dataset.chCard)), ['c2', 'c1', 'c3']);
        assert.equal(await order(), 'c1:s1,s2 c2:s3 c3:');
        await page.waitForTimeout(250); await shot('arrastando-capitulo');
      });
      await page.waitForFunction(() => !document.querySelector('.bs-drag-ghost'));
      assert.equal(await order(), 'c2:s3 c1:s1,s2 c3:'); assert.equal((await stored('b1')).summary.chapters[1].argument, 'Texto ainda não salvo');
      assert.deepEqual(await page.locator('.bs-chapter-index').allTextContents(), ['01', '02', '03']);

      assert.deepEqual((await stored('b1')).summary.chapters[1].sections[1].argumentHandwriting, books[0].summary.chapters[0].sections[1].argumentHandwriting);
      assert.ok(await page.locator('[data-sec-row="s2"] canvas').first().isVisible());

      // Seção muda de capítulo, inclusive para um que está vazio.
      await secGrip('s1').evaluate(node => node.scrollIntoView({block: 'center'}));
      await drag(secGrip('s1'), [below(card('c3'))], async () => { await page.waitForTimeout(250); await shot('arrastando-secao'); });
      await page.waitForFunction(() => !document.querySelector('.bs-drag-ghost'));
      assert.equal(await order(), 'c2:s3 c1:s2 c3:s1'); assert.equal((await stored('b1')).summary.chapters[2].sections[0].argument, 'Sobre s1');

      // Segurar no rodapé não rola para além da lista.
      const before = await order();
      await grip('c1').evaluate(node => node.scrollIntoView({block: 'center'}));
      await drag(grip('c1'), [async () => [(await center(grip('c1')))[0], viewport.height - 10]], async () => { await page.waitForTimeout(700); assert.ok(await page.locator('.is-drop-preview').evaluate(node => { const box = node.getBoundingClientRect(); return box.top > 0 && box.bottom < innerHeight; }), 'o lugar da queda continua à vista'); });
      await page.waitForFunction(() => !document.querySelector('.bs-drag-ghost'));
      assert.equal(await order(), 'c2:s3 c3:s1 c1:s2'); await grip('c1').press('ArrowUp'); assert.equal(await order(), before);

      // Esc desiste; as setas do teclado também movem.
      if (!touch) {
        await grip('c2').scrollIntoViewIfNeeded();
        await drag(grip('c2'), [below(card('c1'))], () => page.keyboard.press('Escape'));
        await page.waitForFunction(() => !document.querySelector('.bs-drag-ghost'));
        assert.equal(await order(), 'c2:s3 c1:s2 c3:s1'); assert.ok(await card('c2').isVisible());
      }
      await grip('c2').press('ArrowDown'); assert.equal(await order(), 'c1:s2 c2:s3 c3:s1');
      assert.equal(await page.evaluate(() => document.activeElement.closest('[data-ch-card]')?.dataset.chCard), 'c2');
      await secGrip('s1').press('ArrowUp'); assert.equal(await order(), 'c1:s2 c2:s3,s1 c3:');

      // Na estante: nem em Lendo, nem em Lidos.
      await page.locator('[data-bs-back]').click();
      await page.locator('[data-bs-view="cards"]').click();
      const titles = () => page.locator('.bs-card-title').allTextContents();
      await page.waitForTimeout(2500); await shot('lista');
      await page.locator('[data-bs-filter="reading"]').click(); assert.deepEqual(await titles(), []);
      await page.locator('[data-bs-filter="read"]').click(); assert.deepEqual(await titles(), ['Confissões']);
      await page.locator('[data-bs-filter="partial"]').click(); assert.deepEqual(await titles(), ['O peregrino']);
      assert.equal(await page.locator('.bs-card-date').textContent(), 'Capítulos lidos: 1–3, 7, Conclusão · Páginas lidas: 1–120');
      await page.locator('[data-bs-filter="all"]').click();
      await page.locator('[data-bs-group]').selectOption('status');
      assert.deepEqual(await page.locator('[data-bs-group-section]').evaluateAll(items => items.map(item => item.dataset.bsGroupSection)), ['status:partial', 'status:read', 'status:want']);

      // Capítulo criado e ainda em branco não aparece como "1 capítulo".
      const foot = id => page.locator('.bs-card', {has: page.locator(`[data-bs-open-book="${id}"]`)}).locator('.bs-card-flow').textContent();
      assert.equal(await foot('b2'), 'Resumo pendente'); assert.match(await foot('b1'), /^3 capítulos no resumo/);

      // Pela janela de edição, em outro livro.
      await page.locator('[data-bs-card-menu="b3"]').click(); await page.locator('[data-bs-card-menu-panel="b3"] [data-bs-edit-book]').click();
      const dialog = page.locator('.bs-modal-dialog');
      await dialog.locator('[name="status"]').selectOption('partial'); assert.equal(await dialog.locator('.bs-reading').count(), 0); await shot('edicao');
      assert.equal(await dialog.locator('[name="startedAt"]').count(), 0); await dialog.locator('.bs-more-details summary').click();
      await dialog.locator('[data-bs-finished-mode="month"]').click(); await dialog.locator('[name="finishedAt"]').fill('2025-09'); await shot('edicao-detalhes');
      await dialog.locator('[type="submit"]').click(); await dialog.waitFor({state: 'detached'});
      assert.equal((await stored('b3')).status, 'partial'); assert.equal((await stored('b3')).finishedAt, '2025-09');

      await page.locator('[data-bs-group]').selectOption('none'); await page.locator('[data-bs-view="covers"]').click();

      // Busca: sem servidor consulta os catálogos direto; com servidor usa a função; sem nenhum, explica.
      await page.locator('[data-bs-add]').first().click();
      const results = dialog.locator('[data-bs-lookup-results]'), search = () => dialog.locator('[data-bs-lookup-btn]').click();
      await dialog.locator('[data-bs-lookup-query]').fill('introdução ao novo testamento');
      api = 'fora'; await search(); await results.getByText('Os catálogos de livros não responderam agora').waitFor();
      api = 'ok'; await search(); await results.getByText('Pela função').waitFor();
      api = ''; await search(); await results.getByText('D. A. Carson').waitFor(); await shot('busca');
      await results.locator('[data-bs-pick-result]').first().click();
      assert.equal(await dialog.locator('[name="title"]').inputValue(), 'Introdução ao Novo Testamento');
      assert.equal(await dialog.locator('[name="year"]').inputValue(), '1997');
      // Cancelar e Adicionar ficam encostados à direita.
      const gap = await dialog.locator('.app-modal-actions').evaluate(row => row.getBoundingClientRect().right - row.lastElementChild.getBoundingClientRect().right);
      assert.ok(Math.abs(gap) < 1, `botões a ${gap}px da direita`);
      await dialog.locator('.app-modal-actions').scrollIntoViewIfNeeded(); await shot('botoes');
      
      // Livro novo: continua na estante, com o livro à vista e animado, mesmo com filtro e busca ativos.
      for (const [view, title] of [['covers', 'Livro nas capas'], ['spines', 'Livro nas lombadas'], ['cards', 'Livro na lista']]) {
        if (!await dialog.count()) { await page.locator(`[data-bs-view="${view}"]`).click(); await page.locator('[data-bs-filter="read"]').click(); await page.locator('[data-bs-shelf-search]').fill('nada'); await page.locator('.rp-head-actions [data-bs-add]').click(); }
        await dialog.locator('[name="title"]').fill(title);
        await dialog.locator('[type="submit"]').click(); await dialog.waitFor({state: 'detached'});
        const added = page.locator('.is-just-added');
        assert.equal(await added.count(), 1); assert.match(await added.textContent(), new RegExp(title)); assert.ok(await added.evaluate(node => node.getAnimations().length > 0));
        assert.equal(await page.locator('.bs-hero').count(), 0); assert.equal(await page.locator('#bookshelf-title').textContent(), 'Estante de livros');
        await page.waitForTimeout(1500); await shot(`novo-${view}`);
        const box = await added.boundingBox(); assert.ok(box.y >= 0 && box.y + box.height <= viewport.height, 'o livro novo aparece na tela');
        await page.waitForFunction(() => !document.querySelector('.is-just-added'));
      }

      // Continua depois de recarregar.
      await page.waitForTimeout(1500); await openShelf();
      await page.locator('[data-bs-open-book="b1"]').first().click(); await page.locator('[data-bs-hero-toggle]').click();
      assert.equal(await summary.textContent(), '120 de 400 páginas · 30%');
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      assert.deepEqual(errors, []);
      await context.close();
    }
    console.log('Estante: leitura, livro novo e reordenação, tudo certo.');
  } finally { await browser.close(); server.close(); }
})().catch(error => { console.error(error); process.exit(1); });
