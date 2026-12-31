// Abertura do app em Chromium, com conta e nuvem simuladas. Dados fictícios.
const {chromium}=require('./support/browser.cjs');
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const http=require('node:http');
const path=require('node:path');
const root=path.resolve(__dirname,'..');
const mime={'.mp3':'audio/mpeg','.js':'text/javascript','.css':'text/css','.html':'text/html','.png':'image/png','.jpg':'image/jpeg','.woff2':'font/woff2','.svg':'image/svg+xml'};
const server=http.createServer(async(req,res)=>{try{const name=decodeURIComponent(new URL(req.url,'http://local.test').pathname),file=path.resolve(root,'.'+(name==='/'?'/index.html':name));if(!file.startsWith(root+path.sep))throw new Error();const body=await fs.readFile(file);res.setHeader('Content-Type',mime[path.extname(file)]||'application/octet-stream');res.end(body)}catch{res.writeHead(404);res.end()}});
const sermons=JSON.stringify([{id:'s1',title:'A esperança viva',updatedAt:'2026-01-01T00:00:00Z',data:{sermonTitle:'A esperança viva'}}]);
(async()=>{
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 const base='http://127.0.0.1:'+server.address().port;
 const launch=policy=>chromium.launch({args:['--autoplay-policy='+policy],...(process.env.CHROME_PATH?{executablePath:process.env.CHROME_PATH}:{})});
 let browser=await launch('document-user-activation-required');
 const open=async({signed=true,cloudDelay=0,local=true,muted=false,options={}}={})=>{
  const context=await browser.newContext({serviceWorkers:'block',locale:'pt-BR',viewport:{width:1280,height:800},...options});
  await context.route('**/*',async route=>{
   const request=route.request(),url=request.url();if(url.startsWith(base))return route.continue();
   if(url.includes('/rest/v1/')){if(cloudDelay)await new Promise(resolve=>setTimeout(resolve,cloudDelay));return route.fulfill({json:request.method()==='GET'?[{storage_key:'canvas-biblico-sermon-library-v1',value:sermons,updated_at:'2026-01-01T00:00:00Z'}]:[]})}
   if(url.includes('/auth/v1/user'))return route.fulfill({json:{id:'test-user',email:'test@example.invalid'}});
   return route.abort();
  });
  await context.addInitScript(({signed,local,sermons,muted})=>{
   if(muted)localStorage.setItem('teleios-startup-sound','off');
   const played=JSON.parse(sessionStorage.played||'[]');window.played=played;const play=AudioBufferSourceNode.prototype.start;AudioBufferSourceNode.prototype.start=function(when,from,length){window.played.push({from,late:Math.abs(this.buffer.duration-5.3)>.2});sessionStorage.played=JSON.stringify(played);return play.call(this,when,from,length)};
   const log=JSON.parse(sessionStorage.log||'[]');log.push({elapsed:null,grown:null});sessionStorage.log=JSON.stringify(log);
   new MutationObserver((_,observer)=>{const splash=document.getElementById('app-splash');if(!splash||!document.getElementById('auth-gate'))return;observer.disconnect();const entry=log.at(-1);entry.elapsed=parseFloat(splash.style.getPropertyValue('--elapsed'));entry.grown=splash.classList.contains('is-grown');sessionStorage.log=JSON.stringify(log);
    new MutationObserver(()=>{if(splash.classList.contains('is-leaving')&&!entry.left){entry.left=Math.round(performance.now());entry.flew=!!splash.querySelector('.app-splash-mark').getAnimations().length;sessionStorage.log=JSON.stringify(log)}}).observe(splash,{attributes:true});
   }).observe(document,{childList:true,subtree:true});
   if(!signed)return;
   const token=btoa('{"alg":"none"}')+'.'+btoa(JSON.stringify({sub:'test-user',exp:4102444800}))+'.test';localStorage.setItem('sb-jddepijzyaiufsaaazxn-auth-token',JSON.stringify({access_token:token,refresh_token:'test',expires_at:4102444800,expires_in:3600,token_type:'bearer',user:{id:'test-user',email:'test@example.invalid',app_metadata:{},user_metadata:{}}}));
   if(local&&!localStorage.getItem('canvas-biblico-sermon-library-v1'))localStorage.setItem('canvas-biblico-sermon-library-v1',sermons);
  },{signed,local,sermons,muted});
  const page=await context.newPage(),errors=[];page.setDefaultTimeout(9000);page.on('pageerror',error=>errors.push(error.message));
  await page.goto(base+'/');
  return {context,page,errors,log:()=>page.evaluate(()=>JSON.parse(sessionStorage.log)),gone:()=>page.waitForFunction(()=>JSON.parse(sessionStorage.log||'[]').at(-1)?.left&&!document.getElementById('app-splash'))};
 };
 try{
  // Dados vindos de outro aparelho recarregam a página: a abertura continua, sem recomeçar nem sair antes da hora.
  for(const cloudDelay of [0,1300]){
   const {context,page,errors,log,gone}=await open({local:false,cloudDelay});await gone();
   const entries=await log();
   assert.equal(entries.length,2,'a restauração recarrega uma vez');
   assert.equal(entries[0].left,undefined,'a abertura não sai antes da recarga');
   assert.ok(entries[1].elapsed>0&&!entries[1].grown,'a animação continua de onde parou');
   assert.ok(entries[1].flew,'o broto pousa no logo');
   assert.ok(await page.locator('#home-screen').isVisible());
   assert.deepEqual(await page.evaluate(()=>[...document.querySelectorAll('.library-brand-icon,.brand-mark img')].every(image=>getComputedStyle(image).opacity==='1')),true,'o logo volta a aparecer');
   assert.equal(await page.evaluate(()=>document.body.classList.contains('splash-active')),false);
   // Recarregar não repete o crescimento.
   await page.reload();await gone();const last=(await log()).at(-1);assert.ok(last.grown&&!last.flew,'ao recarregar o broto já está crescido');
   assert.deepEqual(errors,[]);await context.close();
  }
  // Sem sessão, a abertura dá lugar ao login e o broto pousa no logo do cartão.
  {const {context,page,errors,log,gone}=await open({signed:false});await gone();assert.ok(await page.locator('#auth-email-form').isVisible());assert.ok((await log())[0].flew);await page.locator('#auth-email').fill('a@b.co');assert.deepEqual(errors,[]);await context.close()}
  // Movimento reduzido: nada cresce nem voa. No celular o broto também pousa no logo.
  {const {context,log,gone}=await open({options:{reducedMotion:'reduce'}});await gone();const entry=(await log()).at(-1);assert.ok(entry.grown&&!entry.flew);await context.close()}
  {const {context,log,gone}=await open({options:{viewport:{width:390,height:844},isMobile:true,hasTouch:true}});await gone();assert.ok((await log()).at(-1).flew);await context.close()}
  // Som: silêncio enquanto o navegador não libera; um toque durante a abertura libera.
  // evaluate() conta como gesto no Chromium, então aqui só se espera.
  {const {context,page}=await open();await new Promise(resolve=>setTimeout(resolve,3500));assert.deepEqual(await page.evaluate(()=>window.played),[],'bloqueado: nada toca sozinho');assert.equal(await page.evaluate(()=>localStorage.getItem('teleios-startup-sound-last')),'blocked');await context.close()}
  // Bloqueado: o primeiro toque depois da abertura responde com as notas do pouso, uma vez só.
  {const {context,page,errors}=await open({options:{viewport:{width:1100,height:800},hasTouch:true}});await new Promise(resolve=>setTimeout(resolve,3500));await page.touchscreen.tap(600,790);await page.waitForTimeout(500);await page.touchscreen.tap(600,790);await page.waitForTimeout(300);
   assert.deepEqual((await page.evaluate(()=>window.played)).map(item=>item.from),[3]);
   await page.evaluate(()=>document.getElementById('cloud-account-dialog').showModal());assert.match(await page.locator('#setting-startup-sound-last').innerText(),/primeiro toque/);
   if(process.env.SHOTS)await page.locator('.teleios-startup-sound-settings').screenshot({path:path.join(process.env.SHOTS,'som-diagnostico.png')});
   assert.deepEqual(errors,[]);await context.close()}
  {const {context,page,gone}=await open({cloudDelay:2500});await page.mouse.click(300,300);await gone();const played=await page.evaluate(()=>window.played);assert.equal(played.length,2,JSON.stringify([played,await page.evaluate(()=>sessionStorage.log)]));assert.ok(played[0].from>0&&played[0].from<2.2);assert.equal(played[1].from,3);await context.close()}
  // Liberado (app instalado): toca o broto e o pouso; desligado nas configurações, não toca.
  await browser.close();browser=await launch('no-user-gesture-required');
  {const {context,page,errors,log,gone}=await open();await gone();const played=await page.evaluate(()=>window.played);// A restauração recarrega a página uma vez; o som continua do ponto em que estava.
   const from=played.map(item=>item.from);assert.ok(from[0]<0.6&&from.at(-1)===3&&from.every((value,index)=>!index||value>from[index-1]),'acompanha a animação: '+from);assert.ok(played.every(item=>!item.late));console.log('som em',from.join(' '));
   await page.evaluate(()=>document.getElementById('cloud-account-dialog').showModal());const toggle=page.locator('#setting-startup-sound');assert.ok(await toggle.isChecked());await page.locator('#setting-startup-sound-play').click();
   if(process.env.SHOTS)await page.locator('.teleios-startup-sound-settings').screenshot({path:path.join(process.env.SHOTS,'som-configuracoes.png')});
   await page.locator('.teleios-startup-sound-settings .teleios-switch').click();assert.equal(await page.evaluate(()=>localStorage.getItem('teleios-startup-sound')),'off');
   await page.reload();await gone();assert.deepEqual((await page.evaluate(()=>window.played)).length,played.length,'recarregar não toca');assert.deepEqual(errors,[]);await context.close()}
  // Tablets Android com "remover animações" pedem movimento reduzido: sem animação, mas com o som inteiro.
  {const {context,page,errors,log,gone}=await open({options:{reducedMotion:'reduce'}});await gone();await page.waitForTimeout(2500);const from=(await page.evaluate(()=>window.played)).map(item=>item.from),entry=(await log()).at(-1);
   assert.ok(entry.grown&&!entry.flew);assert.ok(from[0]<0.8&&from.at(-1)===3,'som com movimento reduzido: '+from);
   await page.reload();await gone();await page.waitForTimeout(600);assert.equal((await page.evaluate(()=>window.played)).length,from.length,'recarregar não toca');assert.deepEqual(errors,[]);await context.close()}
  // Aba devolvida pelo sistema depois de muito tempo conta como abrir de novo.
  {const {context,page,log,gone}=await open();await gone();const before=(await page.evaluate(()=>window.played)).length;
   await page.addInitScript(()=>{if(!sessionStorage.aged){sessionStorage.aged='1';sessionStorage.setItem('teleios-splash-left',String(Date.now()-3600000))}});
   await page.reload();await gone();const entry=(await log()).at(-1);assert.ok(!entry.grown&&entry.flew,'o broto volta a crescer');assert.ok((await page.evaluate(()=>window.played)).length>before,'e o som volta a tocar');await context.close()}
  {const {context,page,gone}=await open({muted:true});await gone();assert.deepEqual(await page.evaluate(()=>window.played),[]);await context.close()}
  console.log('PASS: abertura do app — continuidade na recarga, login, movimento reduzido, celular e som');
 }finally{await browser.close();server.closeAllConnections();await new Promise(resolve=>server.close(resolve))}
})().catch(error=>{console.error(error);server.close();process.exitCode=1});
