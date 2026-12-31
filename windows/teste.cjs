// Roda em um Windows de verdade (workflow App Windows), com o app instalado: node windows/teste.cjs <pasta das telas>
// Usa a página do próprio repositório com uma conta de mentira e, no fim, abre o site publicado.
const assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path');
const {spawn, spawnSync} = require('node:child_process');
const {chromium} = require('playwright');

const local = process.env.LOCALAPPDATA, shots = path.resolve(process.argv[2] || 'telas');
const exe = path.join(local, 'Programs', 'Teleios', 'Teleios.exe');
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
const ps = script => { const run = spawnSync('powershell', ['-NoProfile', '-Command', script], {encoding: 'utf8'}); if (run.status) throw new Error(run.stderr); return run.stdout.trim(); };
const count = name => Number(ps(`@(Get-Process ${name} -ErrorAction SilentlyContinue).Count`));
async function until(check, what, limit = 20000) { for (const end = Date.now() + limit; Date.now() < end; await wait(250)) if (await check()) return; throw new Error('Passou do tempo: ' + what); }
const step = text => console.log(`::notice title=App Windows::${text}`);
const shot = name => ps(`Add-Type -AssemblyName System.Windows.Forms, System.Drawing; $b=[Windows.Forms.Screen]::PrimaryScreen.Bounds; $i=New-Object Drawing.Bitmap $b.Width,$b.Height; [Drawing.Graphics]::FromImage($i).CopyFromScreen(0,0,0,0,$i.Size); $i.Save('${path.join(shots, name)}')`);

async function start(url) {
  const app = spawn(exe, [], {env: {...process.env, TELEIOS_TESTE_URL: url}, stdio: 'ignore'});
  let browser;
  await until(async () => { try { return browser = await chromium.connectOverCDP('http://127.0.0.1:9222'); } catch { return false; } }, 'abrir o app', 60000);
  await until(() => browser.contexts()[0]?.pages().some(page => /^http/.test(page.url())), 'carregar a página');
  return {app, browser, page: browser.contexts()[0].pages().find(page => /^http/.test(page.url()))};
}
async function close({app, browser}) {
  await browser.close();
  const at = Date.now();
  spawnSync('taskkill', ['/IM', 'Teleios.exe']);
  await until(() => app.exitCode !== null, 'fechar o app');
  return Date.now() - at;
}

(async () => {
  fs.mkdirSync(shots, {recursive: true});
  const url = 'http://localhost:3000/', env = {...process.env, TELEIOS_TESTE_URL: url};
  let server = spawn(process.execPath, [path.join(__dirname, '../android/test-server.cjs')], {stdio: 'ignore'});

  let run = await start(url), {page} = run;
  // O app roda dentro da aba; a página é a moldura com as abas (tabs.js).
  await page.locator('.tabs-tab').first().waitFor({state: 'visible', timeout: 30000});
  let pane = page.frameLocator('iframe.tabs-frame').first();
  await pane.locator('#home-screen').waitFor({state: 'visible', timeout: 30000});
  assert.match(await pane.locator('html').getAttribute('class'), /windows-app/);
  assert.equal(await pane.locator('[data-install-app]:visible').count(), 0, 'não oferece instalar o que já é app');
  await wait(4000); shot('inicio.png');
  step('abre a tela inicial');

  const sound = await page.evaluate(() => new Audio('./assets/teleios-abertura.mp3').play().then(() => 'ok', error => error.name));
  assert.notEqual(sound, 'NotAllowedError'); step('som sem esperar clique: ' + sound);

  // Volta do login: o navegador chama teleios://auth, que chega à janela já aberta.
  await page.evaluate(() => { window.chegou = []; const old = window.TeleiosWindows.onmessage; window.TeleiosWindows.onmessage = event => { window.chegou.push(JSON.parse(event.data)); old(event); }; });
  assert.match(ps(`(Get-ItemProperty 'HKCU:\\Software\\Classes\\teleios\\shell\\open\\command').'(default)'`), /Teleios\.exe" "%1"$/);
  spawnSync('cmd', ['/c', 'start', '', 'teleios://auth?code=abc123'], {env});
  await page.waitForFunction(() => window.chegou.some(item => item.type === 'auth' && item.search === '?code=abc123'), null, {timeout: 20000});
  await until(() => count('Teleios') === 1, 'continuar com uma janela só');
  step('o login volta pelo endereço teleios:// para a janela aberta');

  // Ida do login: só o endereço da conta sai para o navegador.
  const browsers = () => count('msedge') + count('chrome') + count('firefox');
  const send = data => page.evaluate(data => window.TeleiosWindows.postMessage(JSON.stringify(data)), data);
  const before = browsers();
  await send({type: 'auth', url: 'https://example.com/'}); await wait(3000);
  assert.equal(browsers(), before, 'outro endereço não abre');
  await send({type: 'auth', url: 'https://jddepijzyaiufsaaazxn.supabase.co/auth/v1/health'});
  await until(() => browsers() > before, 'abrir o navegador');
  step('o login do Google abre no navegador');
  ps('Get-Process msedge,chrome,firefox -ErrorAction SilentlyContinue | Stop-Process -Force -ErrorAction SilentlyContinue; exit 0');

  // Links externos também saem; a janela fica onde está.
  await page.evaluate(() => { location.href = 'https://example.com/'; }).catch(() => {});
  await until(() => browsers() > 0, 'abrir o link externo');
  assert.equal(page.url(), url); step('links externos abrem no navegador');
  ps('Get-Process msedge,chrome,firefox -ErrorAction SilentlyContinue | Stop-Process -Force -ErrorAction SilentlyContinue; exit 0');

  // Uma aba em outra janela do app, com a mesma conta; fechar as duas encerra.
  await page.locator('.tabs-tab').first().click({button: 'right'});
  const names = () => Number(ps(`Add-Type 'using System;using System.Text;using System.Runtime.InteropServices;public class J{delegate bool P(IntPtr h,IntPtr l);[DllImport("user32.dll")]static extern bool EnumWindows(P p,IntPtr l);[DllImport("user32.dll")]static extern bool IsWindowVisible(IntPtr h);[DllImport("user32.dll",CharSet=CharSet.Unicode)]static extern int GetWindowText(IntPtr h,StringBuilder s,int n);public static int N(){int n=0;EnumWindows((h,l)=>{var s=new StringBuilder(99);GetWindowText(h,s,99);if(IsWindowVisible(h)&&s.ToString()=="T\u00e9leios")n++;return true;},IntPtr.Zero);return n;}}'; [J]::N()`));
  await page.getByRole('menuitem', {name: 'outra janela'}).click();
  // A página muda de janela logo depois do window.open, e a conexão já aberta a perde de vista; uma nova a encontra.
  let apart, again;
  const targets = async () => (await (await fetch('http://127.0.0.1:9222/json')).json()).map(item => `${item.type} ${item.url}`);
  await until(() => names() === 2, 'abrir a outra janela'); await wait(3000);
  await until(async () => {
    again = await chromium.connectOverCDP('http://127.0.0.1:9222');
    apart = again.contexts().flatMap(context => context.pages()).find(item => /\?janela=/.test(item.url()));
    if (apart) return true;
    await again.close(); await wait(1000);
  }, 'achar a página da outra janela').catch(async error => { shot('sem-outra-janela.png'); throw new Error(`${error.message}. No navegador: ${JSON.stringify(await targets())}`); });
  await apart.locator('.tabs-tab').first().waitFor({state: 'visible', timeout: 30000});
  await apart.frameLocator('iframe.tabs-frame').first().locator('#home-screen').waitFor({state: 'visible', timeout: 30000});
  assert.match(apart.url(), /\?janela=/); assert.equal(count('Teleios'), 1);
  await wait(1500); assert.equal(names(), 2, 'duas janelas do app'); shot('outra-janela.png');
  await apart.locator('.tabs-close').first().click({force: true});
  await until(() => names() === 1, 'fechar a segunda janela'); await again.close(); step('abre uma aba em outra janela e a fecha com a última aba');

  // Tela cheia, tema e dados guardados ao fechar.
  const screen = await page.evaluate(() => [window.screen.width, window.screen.height]);
  await page.evaluate(() => { const button = document.createElement('button'); button.id = 'cheia'; button.style.cssText = 'position:fixed;top:0;left:0;z-index:2147483647;width:40px;height:40px'; button.onclick = () => document.documentElement.requestFullscreen(); document.body.append(button); });
  await page.locator('#cheia').click();
  await page.waitForFunction(([w, h]) => innerWidth === w && innerHeight === h, screen, {timeout: 10000});
  shot('tela-cheia.png');
  await page.evaluate(() => document.exitFullscreen());
  await page.waitForFunction(h => innerHeight < h, screen[1], {timeout: 10000}); step('tela cheia cobre a tela toda e volta');
  await page.evaluate(() => { document.querySelector('#cheia').remove(); document.documentElement.dataset.theme = 'dark'; window.addEventListener('pagehide', () => localStorage.setItem('teste-ao-fechar', 'sim')); });
  await wait(1000); shot('barra-escura.png');
  const took = await close(run);
  await until(() => count('Teleios') === 0, 'encerrar'); step(`fecha em ${took} ms`);
  const saved = JSON.parse(fs.readFileSync(path.join(local, 'Teleios-teste', 'janela.json'), 'utf8'));
  assert.equal(saved.Dark, true); assert.equal(saved.Maximized, true);

  run = await start(url); ({page} = run);
  // A página pode recarregar uma vez ao trazer os dados da conta.
  await page.frameLocator('iframe.tabs-frame').first().locator('#home-screen').waitFor({state: 'visible', timeout: 30000}); await wait(3000);
  assert.equal(await page.evaluate(() => localStorage.getItem('teste-ao-fechar')), 'sim'); step('o que a página grava ao fechar continua lá');

  // Sem conexão.
  server.kill(); await wait(500);
  await page.reload().catch(() => {}); await wait(2000); shot('sem-conexao.png');
  await close(run);

  // O site publicado.
  run = await start('https://sony-werison.github.io/teleios/'); ({page} = run);
  await page.locator('#auth-gate').waitFor({state: 'visible', timeout: 30000}); await wait(3000); shot('site-publicado.png');
  await close(run); step('abre o Téleios publicado');
  console.log('teste do app Windows: ok');
  process.exit(0);
})().catch(error => {
  try { shot('falha.png'); } catch {}
  // Janelas abertas e processos do app, para entender a falha sem baixar as telas.
  let state = '';
  try {
    state = ps(`Get-Process | Where-Object MainWindowTitle | ForEach-Object { $_.ProcessName + ': ' + $_.MainWindowTitle }; Get-CimInstance Win32_Process -Filter "Name='Teleios.exe' or Name='msedgewebview2.exe'" | ForEach-Object { $_.Name + ' ' + $_.CommandLine.Substring(0, [Math]::Min(700, $_.CommandLine.Length)) } | Select-Object -First 4; Get-WinEvent -FilterHashtable @{LogName='Application'; Level=2} -MaxEvents 2 -ErrorAction SilentlyContinue | ForEach-Object { $_.Message.Substring(0, [Math]::Min(900, $_.Message.Length)) }`);
  } catch (failure) { state = String(failure); }
  console.log('::error title=Estado do Windows::' + state.replace(/\r?\n/g, '%0A'));
  console.log('::error title=App Windows::' + String(error.stack).replace(/\r?\n/g, '%0A'));
  process.exit(1);
});
