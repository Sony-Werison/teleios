// Andamento dos motivos de oração: motivo diário, novidades com data e prazo vencido, em dois aparelhos. Dados fictícios.
const {chromium}=require('./support/browser.cjs');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises'), http = require('node:http'), path = require('node:path');
const {startDatabase} = require('./support/sharing-db.cjs'), {createBackend} = require('./support/fake-supabase.cjs');
const root = path.resolve(__dirname, '..'), shots = process.env.SHOTS;
const mime = {'.js': 'text/javascript', '.css': 'text/css', '.html': 'text/html', '.png': 'image/png', '.jpg': 'image/jpeg', '.woff2': 'font/woff2', '.svg': 'image/svg+xml'};
const server = http.createServer(async (req, res) => { try { const name = decodeURIComponent(new URL(req.url, 'http://local.test').pathname), file = path.resolve(root, '.' + (name === '/' ? '/index.html' : name)); if (!file.startsWith(root + path.sep)) throw new Error(); const body = await fs.readFile(file); res.setHeader('Content-Type', mime[path.extname(file)] || 'application/octet-stream'); res.end(body); } catch { res.writeHead(404); res.end(); } });

const ANA = {id: '00000000-0000-4000-8000-00000000000a', email: 'ana@exemplo.com', name: 'Ana Lima'};
const K = {items: 'canvas-biblico-prayer-items-v1', categories: 'canvas-biblico-prayer-categories-v1', history: 'canvas-biblico-prayer-history-v1'};
const pad = value => String(value).padStart(2, '0');
const day = offset => { const date = new Date(); date.setHours(12, 0, 0, 0); date.setDate(date.getDate() + offset); return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`; };
const at = `${day(-40)}T12:00:00.000Z`;
const reason = (id, title, categoryId, extra = {}) => ({id, kind: 'reason', title, categoryId, personId: '', notes: '', dueDate: '', starred: false, cycleDone: false, prayedAt: '', resolvedAt: '', createdAt: at, updatedAt: at, ...extra});
const seed = {
  'canvas-biblico-prayer-session-v1': {configured: true},
  [K.categories]: [{id: 'fam', name: 'Família', updatedAt: at}, {id: 'igr', name: 'Igreja', updatedAt: at}],
  [K.items]: [
    {id: 'p1', kind: 'person', title: 'Marina Exemplo', categoryId: 'fam', createdAt: at, updatedAt: at},
    reason('r1', 'Recuperação da cirurgia', 'fam', {personId: 'p1', starred: true, cycleDone: true, prayedAt: `${day(-1)}T12:00:00.000Z`, notes: 'O médico pediu novos exames antes de decidir.', updates: [{id: 'u1', date: day(-20), text: 'Os exames ficaram prontos e não há nada grave.', createdAt: at}, {id: 'u2', date: day(-6), text: 'A cirurgia foi marcada para o mês que vem.', createdAt: at}]}),
    reason('r2', 'Paciência com os filhos', 'fam', {personId: 'p1', cycleDone: true, prayedAt: `${day(-1)}T12:00:00.000Z`}),
    reason('r3', 'Novo emprego do Otávio', 'igr', {dueDate: day(-3)}),
    reason('r4', 'Reforma do templo', 'igr', {dueDate: day(-2)}),
    reason('r5', 'Viagem missionária', 'igr', {notes: 'Falta o visto de duas pessoas.'})]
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
      const context = await browser.newContext({locale: 'pt-BR', serviceWorkers: 'block', deviceScaleFactor: shots ? 2 : 1, ...options});
      await backend.connect(context, ANA);
      const page = await context.newPage();
      page.setDefaultTimeout(10000);
      page.on('pageerror', error => errors.push(`${name}: ${error.stack}`));
      await page.goto(base + '/');
      await page.locator('#home-screen').waitFor({state: 'visible'});
      await page.waitForFunction(() => document.querySelector('[data-sync-chip]')?.dataset.state === 'synced' && localStorage.getItem('teleios-offline-owner-v1'));
      await page.locator('[data-home-target="prayer"]').click();
      await page.locator('#prayer-screen').waitFor({state: 'visible'});
      await page.locator('[data-pr-key="tab-today"]').click();
      return page;
    };
    const desk = await enter('computador', {viewport: {width: 1280, height: 800}}), phone = await enter('celular', {viewport: {width: 390, height: 844}, hasTouch: true, isMobile: true});
    const shot = async (page, name) => { if (shots) { await page.waitForTimeout(700); await page.screenshot({path: path.join(shots, name + '.png')}); } };
    const item = (page, id) => page.evaluate(([key, id]) => JSON.parse(localStorage.getItem(key)).find(entry => entry.id === id), [K.items, id]);
    const key = (page, name) => page.locator(`#prayer-screen [data-pr-key="${name}"]`), dialog = page => page.locator('.pr-dialog').last();
    const tab = (page, id) => key(page, 'tab-' + id).click(), folder = async (page, id) => { await tab(page, 'list'); await key(page, 'folder-' + id).click(); }, closed = page => page.waitForFunction(() => !document.querySelector('.pr-dialog'));
    const fits = async page => assert.ok(await page.evaluate(() => [document.querySelector('#prayer-screen'), ...document.querySelectorAll('.pr-dialog .rp-modal-card')].every(box => box.scrollWidth <= box.clientWidth + 1)), 'sem rolagem lateral');
    const cut = route => route.abort('internetdisconnected'), network = async (page, on) => { if (on) await page.context().unroute(/supabase\.co/, cut); else await page.context().route(/supabase\.co/, cut); await page.context().setOffline(!on); };
    const synced = page => page.waitForFunction(() => !localStorage.getItem('teleios-pending-edits-v1') && document.querySelector('[data-sync-chip]').dataset.state === 'synced');

    // 1. Orado ontem: o diário volta pendente; o comum espera o próximo ciclo
    assert.equal(await key(desk, 'pray-r1').getAttribute('aria-pressed'), 'false');
    assert.equal((await item(desk, 'r1')).cycleDone, true, 'abrir a tela não grava a virada do dia');
    await key(desk, 'pray-r1').click();
    assert.equal(await key(desk, 'pray-r1').getAttribute('aria-pressed'), 'true');
    assert.equal((await item(desk, 'r1')).prayedAt.slice(0, 7), new Date().toISOString().slice(0, 7));

    // 2. Prazo vencido: uma pergunta por vez, da mais antiga para a mais recente
    const question = page => page.locator('.pr-overdue');
    assert.match(await question(desk).innerText(), /mais 1 com prazo vencido[\s\S]*Novo emprego do Otávio/); await fits(desk); await shot(desk, '01-computador-hoje');
    await fits(phone); await shot(phone, '02-celular-hoje');
    await key(desk, 'clear-due').click(); assert.equal((await item(desk, 'r3')).dueDate, ''); await question(desk).getByText('Reforma do templo').waitFor();
    await desk.locator('.app-toast-action').click(); assert.equal((await item(desk, 'r3')).dueDate, day(-3), 'Desfazer devolve o prazo');
    await key(desk, 'change-due').click(); await dialog(desk).locator('[name="date"]').fill(day(-1)); await dialog(desk).locator('[type="submit"]').click(); await dialog(desk).getByText('Escolha uma data a partir de hoje.').waitFor();
    await dialog(desk).locator('[name="date"]').fill(day(15)); await dialog(desk).locator('[type="submit"]').click(); await closed(desk); assert.equal((await item(desk, 'r3')).dueDate, day(15));
    await key(desk, 'resolve').click(); await dialog(desk).locator('[name="answer"] + .md-surface').fill('A obra terminou antes do previsto.'); await dialog(desk).locator('[type="submit"]').click(); await closed(desk);
    assert.ok((await item(desk, 'r4')).resolvedAt); assert.equal(await question(desk).count(), 0);
    // Na lista, a etiqueta do prazo abre a mesma pergunta
    await synced(desk); await phone.waitForFunction(([key, date]) => JSON.parse(localStorage.getItem(key)).find(entry => entry.id === 'r3').dueDate === date, [K.items, day(15)]);
    await desk.evaluate(([key, date]) => { const list = JSON.parse(localStorage.getItem(key)); list.find(entry => entry.id === 'r3').dueDate = date; localStorage.setItem(key, JSON.stringify(list)); }, [K.items, day(-3)]);
    await folder(desk, 'igr'); await key(desk, 'overdue-r3').click(); await shot(desk, '03-pergunta-na-lista'); await dialog(desk).locator('[data-choice="clear"]').click(); await closed(desk); assert.equal((await item(desk, 'r3')).dueDate, '');

    // 3. História: a última novidade no cartão; editar, registrar e recusar data futura
    await folder(desk, 'fam'); await shot(desk, '04-computador-motivos');
    assert.match(await key(desk, 'story-r1').innerText(), /A cirurgia foi marcada/);
    await desk.locator('[data-pr-search]').fill('nada grave'); assert.equal(await desk.locator('.pr-reason').count(), 1, 'a busca encontra as novidades'); await desk.locator('[data-pr-search]').fill('');
    await key(desk, 'story-r1').click(); await fits(desk);
    assert.deepEqual(await dialog(desk).locator('.pr-story-text').allInnerTexts(), ['O médico pediu novos exames antes de decidir.', 'Os exames ficaram prontos e não há nada grave.', 'A cirurgia foi marcada para o mês que vem.']); await shot(desk, '05-computador-historia');
    await dialog(desk).locator('[data-story-edit="u2"]').click(); await dialog(desk).locator('[name="text"] + .md-surface').fill('A cirurgia foi marcada para o dia 12.'); await dialog(desk).locator('[type="submit"]').click(); await dialog(desk).getByText('para o dia 12').waitFor();
    await dialog(desk).locator('[name="text"] + .md-surface').fill('Amanhã'); await dialog(desk).locator('[name="date"]').fill(day(1)); await dialog(desk).locator('[type="submit"]').click(); await dialog(desk).getByText('Escolha uma data até hoje.').waitFor(); assert.equal(await dialog(desk).locator('[name="text"]').inputValue(), 'Amanhã', 'o texto não se perde');
    await dialog(desk).locator('[aria-label="Fechar"]').click(); await closed(desk); await synced(desk);
    await phone.waitForFunction(key => localStorage.getItem(key).includes('para o dia 12'), K.items);

    // 4. O celular fica sem internet; os dois registram novidades no mesmo motivo
    await network(phone, false); await phone.waitForFunction(() => document.querySelector('[data-sync-chip]').textContent.includes('salvo neste aparelho'));
    const write = async (page, id, text) => { await key(page, `menu-reason-list-${id}`).click(); await page.locator('.pr-menu [data-pr="update"]').click(); await dialog(page).locator('[name="text"] + .md-surface').fill(text); await dialog(page).locator('[type="submit"]').click(); await dialog(page).locator('.pr-story').getByText(text).waitFor(); };
    await folder(phone, 'fam'); await write(phone, 'r1', 'A cirurgia correu bem.'); await fits(phone); await shot(phone, '06-celular-historia'); await dialog(phone).locator('[aria-label="Fechar"]').click();
    await write(desk, 'r1', 'A família chegou para ajudar.'); await dialog(desk).locator('[aria-label="Fechar"]').click(); await synced(desk);
    await network(phone, true); await synced(phone);
    const texts = async page => (await item(page, 'r1')).updates.map(entry => entry.text).sort();
    await desk.waitForFunction(key => localStorage.getItem(key).includes('correu bem'), K.items);
    assert.equal((await texts(phone)).length, 4); assert.deepEqual(await texts(phone), await texts(desk)); assert.equal((await item(phone, 'r1')).notes, seed[K.items][1].notes, 'as anotações continuam iguais');

    // 5. Pelo diálogo de edição, sem perder o que está sendo escrito
    await folder(desk, 'igr'); await desk.locator('.pr-reason-body[data-id="r5"]').click(); await dialog(desk).locator('[name="notes"] + .md-surface').fill('Falta um visto.'); await shot(desk, '07-computador-editar'); await dialog(desk).locator('[data-pr-story] button').click();
    await dialog(desk).locator('[name="text"] + .md-surface').fill('Um visto saiu.'); await dialog(desk).locator('[type="submit"]').click(); await dialog(desk).locator('.pr-story').getByText('Um visto saiu.').waitFor(); await dialog(desk).locator('[aria-label="Fechar"]').click();
    await dialog(desk).getByText('Ver a história (1)').waitFor(); await dialog(desk).locator('[type="submit"]').last().click(); await closed(desk);
    assert.equal((await item(desk, 'r5')).notes, 'Falta um visto.'); assert.equal((await item(desk, 'r5')).updates.length, 1);

    // 6. Orar agora e a resposta, com a história inteira
    await tab(phone, 'today'); await key(phone, 'focus').click(); for (let i = 0; i < 6 && !await phone.locator('.pr-guide-latest').count(); i++) await phone.keyboard.press('ArrowLeft'); assert.equal(await phone.locator('.pr-guide-latest').count(), 1); await shot(phone, '08-celular-orar-agora'); await phone.locator('.pr-guide-top [data-pr="focus"]').click();
    await folder(phone, 'fam'); await key(phone, 'menu-reason-list-r1').click(); await phone.locator('.pr-menu [data-pr="resolve"]').click(); assert.equal(await dialog(phone).locator('.pr-story .is-update').count(), 4); await dialog(phone).locator('.md-surface').fill('Marina voltou para casa curada.'); await fits(phone); await shot(phone, '09-celular-resposta');
    await dialog(phone).locator('[type="submit"]').click(); await closed(phone); await tab(phone, 'answered'); await key(phone, 'story-r1').click();
    assert.match(await dialog(phone).locator('.pr-story li').last().innerText(), /Deus respondeu[\s\S]*curada/); assert.equal(await dialog(phone).locator('form').isVisible(), false, 'respondido, a história é para reler'); await fits(phone); await shot(phone, '10-celular-historia-completa'); await dialog(phone).locator('[aria-label="Fechar"]').click(); await synced(phone);
    // Excluir uma novidade
    await desk.waitForFunction(key => JSON.parse(localStorage.getItem(key)).find(entry => entry.id === 'r1').resolvedAt, K.items); await tab(desk, 'answered'); await desk.evaluate(() => document.body.classList.add('dark-theme')); await key(desk, 'story-r1').click(); await shot(desk, '11-computador-escuro');
    await dialog(desk).locator('[data-story-edit="u1"]').click(); await dialog(desk).locator('[data-story-delete]').click(); await desk.locator('#app-confirm-dialog [value="confirm"]').click(); await desk.waitForFunction(() => document.querySelectorAll('.pr-story .is-update').length === 3); assert.equal((await item(desk, 'r1')).updates.length, 3);
    assert.deepEqual(errors, []);
    console.log('PASS: motivo diário, novidades com data e prazo vencido');
  } finally { await browser?.close(); db.stop?.(); server.closeAllConnections(); server.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; server.close(); });
