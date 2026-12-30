// Abertura do app em Chromium, com conta e nuvem simuladas. Dados fictícios.
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const http=require('node:http');
const path=require('node:path');
const root=path.resolve(__dirname,'..');
const mime={'.js':'text/javascript','.css':'text/css','.html':'text/html','.png':'image/png','.jpg':'image/jpeg','.woff2':'font/woff2','.svg':'image/svg+xml'};
const server=http.createServer(async(req,res)=>{try{const name=decodeURIComponent(new URL(req.url,'http://local.test').pathname),file=path.resolve(root,'.'+(name==='/'?'/index.html':name));if(!file.startsWith(root+path.sep))throw new Error();const body=await fs.readFile(file);res.setHeader('Content-Type',mime[path.extname(file)]||'application/octet-stream');res.end(body)}catch{res.writeHead(404);res.end()}});
const sermons=JSON.stringify([{id:'s1',title:'A esperança viva',updatedAt:'2026-01-01T00:00:00Z',data:{sermonTitle:'A esperança viva'}}]);
(async()=>{
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 const base='http://127.0.0.1:'+server.address().port;
 const browser=await chromium.launch(process.env.CHROME_PATH?{executablePath:process.env.CHROME_PATH}:{});
 const open=async({signed=true,cloudDelay=0,local=true,options={}}={})=>{
  const context=await browser.newContext({serviceWorkers:'block',locale:'pt-BR',viewport:{width:1280,height:800},...options});
  await context.route('**/*',async route=>{
   const request=route.request(),url=request.url();if(url.startsWith(base))return route.continue();
   if(url.includes('/rest/v1/')){if(cloudDelay)await new Promise(resolve=>setTimeout(resolve,cloudDelay));return route.fulfill({json:request.method()==='GET'?[{storage_key:'canvas-biblico-sermon-library-v1',value:sermons,updated_at:'2026-01-01T00:00:00Z'}]:[]})}
   if(url.includes('/auth/v1/user'))return route.fulfill({json:{id:'test-user',email:'test@example.invalid'}});
   return route.abort();
  });
  await context.addInitScript(({signed,local,sermons})=>{
   const log=JSON.parse(sessionStorage.log||'[]');log.push({elapsed:null,grown:null});sessionStorage.log=JSON.stringify(log);
   new MutationObserver((_,observer)=>{const splash=document.getElementById('app-splash');if(!splash||!document.getElementById('auth-gate'))return;observer.disconnect();const entry=log.at(-1);entry.elapsed=parseFloat(splash.style.getPropertyValue('--elapsed'));entry.grown=splash.classList.contains('is-grown');sessionStorage.log=JSON.stringify(log);
    new MutationObserver(()=>{if(splash.classList.contains('is-leaving')&&!entry.left){entry.left=Math.round(performance.now());entry.flew=!!splash.querySelector('.app-splash-mark').getAnimations().length;sessionStorage.log=JSON.stringify(log)}}).observe(splash,{attributes:true});
   }).observe(document,{childList:true,subtree:true});
   if(!signed)return;
   const token=btoa('{"alg":"none"}')+'.'+btoa(JSON.stringify({sub:'test-user',exp:4102444800}))+'.test';localStorage.setItem('sb-jddepijzyaiufsaaazxn-auth-token',JSON.stringify({access_token:token,refresh_token:'test',expires_at:4102444800,expires_in:3600,token_type:'bearer',user:{id:'test-user',email:'test@example.invalid',app_metadata:{},user_metadata:{}}}));
   if(local&&!localStorage.getItem('canvas-biblico-sermon-library-v1'))localStorage.setItem('canvas-biblico-sermon-library-v1',sermons);
  },{signed,local,sermons});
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
  console.log('PASS: abertura do app — continuidade na recarga, login, movimento reduzido e celular');
 }finally{await browser.close();server.closeAllConnections();await new Promise(resolve=>server.close(resolve))}
})().catch(error=>{console.error(error);server.close();process.exitCode=1});
