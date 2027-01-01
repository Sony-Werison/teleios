// Modo foco: encerrar o timer para a música, mesmo com "Continuar música mesmo quando pausado".
const {chromium}=require('./support/browser.cjs');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises'), http = require('node:http'), path = require('node:path');
const root = path.resolve(__dirname, '..');
const mime = {'.js': 'text/javascript', '.css': 'text/css', '.html': 'text/html', '.png': 'image/png', '.jpg': 'image/jpeg', '.woff2': 'font/woff2', '.svg': 'image/svg+xml'};
const server = http.createServer(async (req, res) => {
  try {
    const name = decodeURIComponent(new URL(req.url, 'http://local.test').pathname), file = path.resolve(root, '.' + (name === '/' ? '/index.html' : name));
    if (!file.startsWith(root + path.sep)) throw new Error();
    const body = await fs.readFile(file);
    res.writeHead(200, {'content-type': mime[path.extname(file)] || 'application/octet-stream'}); res.end(body);
  } catch { res.writeHead(404); res.end(); }
});
const preset = (id, extra = {}) => ({id, name: id, mode: 'pomodoro', focusMin: 1, shortBreakMode: 'disabled', longBreakMode: 'disabled', cyclesBeforeLong: 1, alertBeforeEndSec: 0, keepMusicWhenPaused: false, ...extra});
const presets = [preset('normal'), preset('continua', {keepMusicWhenPaused: true}), preset('cronometro', {mode: 'stopwatch', keepMusicWhenPaused: true}), preset('pausas', {shortBreakMode: 'timed', shortBreakMin: 1, cyclesBeforeLong: 4, keepMusicWhenPaused: true})];
const rows = [{storage_key: 'canvas-biblico-sermon-library-v1', value: JSON.stringify([{id: 's1', title: 'A esperança viva', updatedAt: '2026-01-02T00:00:00Z', data: {sermonTitle: 'A esperança viva'}}])}];

(async () => {
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const base = 'http://127.0.0.1:' + server.address().port;
  const browser = await chromium.launch(process.env.CHROME_PATH ? {executablePath: process.env.CHROME_PATH} : {});
  const errors = [];
  const open = async (activePresetId, slow = false) => {
    const context = await browser.newContext({serviceWorkers: 'block', locale: 'pt-BR', viewport: {width: 1280, height: 800}});
    await context.route('**/*', route => {
      const url = route.request().url(); if (url.startsWith(base)) return route.continue();
      if (url.includes('/rest/v1/')) return route.fulfill({json: route.request().method() === 'GET' ? rows : []});
      if (url.includes('/auth/v1/user')) return route.fulfill({json: {id: 'test-user', email: 'test@example.invalid'}});
      return route.abort();
    });
    await context.addInitScript(({base, presets, activePresetId, slow}) => {
      if (!location.href.startsWith(base)) return;
      const token = btoa('{"alg":"none"}') + '.' + btoa(JSON.stringify({sub: 'test-user', exp: 4102444800})) + '.test';
      localStorage.setItem('sb-jddepijzyaiufsaaazxn-auth-token', JSON.stringify({access_token: token, refresh_token: 'test', expires_at: 4102444800, expires_in: 3600, token_type: 'bearer', user: {id: 'test-user', email: 'test@example.invalid'}}));
      localStorage.setItem('canvas-biblico-focus-pomodoro-v1', JSON.stringify({showIcon: true, defaultsSeededV2: true, activePresetId, presets, youtubeLinks: [{id: 'yt1', title: 'Piano', url: 'https://www.youtube.com/watch?v=abcdefghijk'}], activeYoutubeId: 'yt1'}));
      // Player do YouTube simulado; no modo lento ele toca só quando o teste manda, como em uma conexão ruim.
      const music = window.__music = {playing: false, asked: false};
      window.YT = {PlayerState: {ENDED: 0, PLAYING: 1, PAUSED: 2}, Player: class {
        constructor(_, options) {
          const send = data => options.events.onStateChange({data});
          music.start = () => { music.playing = true; send(1); };
          this.playVideo = () => { music.asked = true; if (!slow) setTimeout(music.start); };
          this.pauseVideo = () => { if (!music.playing) return; music.playing = false; setTimeout(() => send(2)); };
          this.loadVideoById = this.playVideo; this.cueVideoById = this.setVolume = this.mute = this.unMute = () => {};
          setTimeout(options.events.onReady);
        }
      }};
    }, {base, presets, activePresetId, slow});
    const page = await context.newPage(); page.setDefaultTimeout(8000); page.on('pageerror', error => errors.push(error.message));
    await page.goto(base + '/'); await page.locator('#home-screen').waitFor({state: 'visible'}); await page.waitForFunction(() => history.state?.teleios?.screen === 'home');
    await page.keyboard.press('Control+k'); await page.keyboard.type('esperanca'); await page.keyboard.press('Enter');
    await page.locator('#focus-pomodoro-fab').waitFor({state: 'visible'}); await page.clock.install();
    await page.locator('#focus-pomodoro-fab').click();
    const toggle = page.locator('[data-fp-toggle]'), settle = () => page.clock.runFor(500);
    return {
      page, settle, context,
      playing: () => page.evaluate(() => window.__music.playing),
      toggle: async () => { await toggle.click(); await settle(); },
      reset: async () => { await page.locator('[data-fp-reset]').click(); await settle(); },
      icon: () => page.locator('[data-fp-yt-toggle]').getAttribute('data-fp-yt-playing'),
    };
  };
  try {
    for (const id of ['normal', 'continua', 'cronometro']) {
      const t = await open(id), keeps = id !== 'normal';
      await t.toggle(); assert.equal(await t.playing(), true, id + ': iniciar toca');
      await t.toggle(); assert.equal(await t.playing(), keeps, id + ': pausar respeita a opção');
      await t.toggle(); assert.equal(await t.playing(), true, id + ': retomar toca');
      await t.reset(); assert.equal(await t.playing(), false, id + ': encerrar para a música'); assert.equal(await t.icon(), '0');
      await t.toggle(); assert.equal(await t.playing(), true, id + ': começar de novo volta a tocar');
      if (keeps) { await t.toggle(); await t.reset(); assert.equal(await t.playing(), false, id + ': encerrar já pausado também para'); }
      await t.context.close();
    }
    { // Fim do último ciclo.
      const t = await open('continua'); await t.toggle(); await t.page.clock.runFor(61000);
      assert.equal(await t.playing(), false, 'fim da sessão para a música'); await t.context.close();
    }
    { // A pausa entre ciclos não é o fim: a música segue.
      const t = await open('pausas'); await t.toggle(); await t.page.clock.runFor(61000);
      assert.match(await t.page.locator('[data-fp-phase-label]').innerText(), /Pausa curta/i); assert.equal(await t.playing(), true);
      await t.page.locator('[data-fp-preset-select]').selectOption('continua'); await t.settle();
      assert.equal(await t.playing(), false, 'trocar de esquema com o timer ligado para a música'); await t.context.close();
    }
    { // Encerrar enquanto o áudio ainda carrega.
      const t = await open('continua', true); await t.toggle(); assert.equal(await t.page.evaluate(() => window.__music.asked), true);
      await t.reset(); await t.page.evaluate(() => window.__music.start()); await t.settle();
      assert.equal(await t.playing(), false, 'a música não começa depois de encerrar'); assert.equal(await t.icon(), '0');
      await t.toggle(); await t.page.evaluate(() => window.__music.start()); await t.settle(); assert.equal(await t.playing(), true); await t.context.close();
    }
    { // Música pausada manualmente antes de pausar o timer continua pausada ao retomar.
      const t = await open('normal'); await t.toggle(); assert.equal(await t.playing(), true);
      await t.page.locator('[data-fp-yt-toggle]').click(); await t.settle(); assert.equal(await t.playing(), false);
      await t.toggle(); assert.equal(await t.playing(), false, 'pausar com música já pausada mantém pausada');
      await t.toggle(); assert.equal(await t.playing(), false, 'retomar timer não força música que estava pausada');
      await t.context.close();
    }
    { // Encerrar e zerar volta para Foco no ciclo 1 e desabilita o botão no início.
      const t = await open('pausas');
      assert.equal(await t.page.locator('[data-fp-stop]').isDisabled(), true);
      await t.toggle(); await t.page.clock.runFor(61000);
      assert.match(await t.page.locator('[data-fp-phase-label]').innerText(), /Pausa curta/i);
      assert.equal(await t.page.locator('[data-fp-stop]').isDisabled(), false);
      await t.page.locator('[data-fp-stop]').click(); await t.settle();
      assert.equal(await t.playing(), false, 'encerrar sessão para a música');
      assert.match(await t.page.locator('[data-fp-phase-label]').innerText(), /Foco/i);
      assert.match(await t.page.locator('[data-fp-cycle-count]').innerText(), /1\s*\/\s*4/);
      assert.equal(await t.page.locator('[data-fp-stop]').isDisabled(), true);
      await t.context.close();
    }
    assert.deepEqual(errors, []);
    console.log('focus music flow ok');
  } finally { await browser.close(); server.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
