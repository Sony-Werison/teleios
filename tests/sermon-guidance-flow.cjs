// Orientações das perguntas recolhidas e abas do sermão sem contorno depois do clique.
const {chromium}=require('./support/browser.cjs');
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const http=require('node:http');
const path=require('node:path');
const root=path.resolve(__dirname,'..');
const mime={'.js':'text/javascript','.css':'text/css','.html':'text/html','.png':'image/png','.jpg':'image/jpeg','.woff2':'font/woff2','.svg':'image/svg+xml'};
const server=http.createServer(async(req,res)=>{try{const name=decodeURIComponent(new URL(req.url,'http://local.test').pathname),file=path.resolve(root,'.'+(name==='/'?'/index.html':name));if(!file.startsWith(root+path.sep))throw Error();const body=await fs.readFile(file);res.setHeader('Content-Type',mime[path.extname(file)]||'application/octet-stream');res.end(body)}catch{res.writeHead(404);res.end()}});
const profile=require('../sermon-outline-profiles.json').profiles.find(item=>item.name.startsWith('Básico'));
const shots=process.env.SHOTS;
(async()=>{
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 const base='http://127.0.0.1:'+server.address().port;
 const browser=await chromium.launch({executablePath:process.env.CHROME_PATH||'/usr/bin/chromium'});
 try{
  const context=await browser.newContext({serviceWorkers:'block',locale:'pt-BR',viewport:{width:1600,height:900},deviceScaleFactor:shots?2:1});
  let rows=[{storage_key:'canvas-biblico-sermon-library-v1',value:JSON.stringify([{id:'s1',title:'A esperança viva',updatedAt:'2026-01-02T00:00:00Z',data:{sermonTitle:'A esperança viva',structureProfileId:profile.id}}])},{storage_key:'canvas-biblico-sermon-structure-profiles-v1',value:JSON.stringify({activeId:profile.id,profiles:[profile]})}];
  await context.route('**/*',route=>{
   const url=route.request().url();if(url.startsWith(base))return route.continue();
   if(url.includes('/rest/v1/')){if(route.request().method()==='GET')return route.fulfill({json:rows});for(const row of [].concat(route.request().postDataJSON()||[]))rows=[...rows.filter(item=>item.storage_key!==row.storage_key),row];return route.fulfill({json:[]})}
   if(url.includes('/auth/v1/user'))return route.fulfill({json:{id:'test-user',email:'test@example.invalid'}});
   return route.abort();
  });
  await context.addInitScript(()=>{const token=btoa('{"alg":"none"}')+'.'+btoa(JSON.stringify({sub:'test-user',exp:4102444800}))+'.test';localStorage.setItem('sb-jddepijzyaiufsaaazxn-auth-token',JSON.stringify({access_token:token,refresh_token:'test-only',expires_at:4102444800,expires_in:999999,token_type:'bearer',user:{id:'test-user',email:'test@example.invalid'}}))});
  const page=await context.newPage(),errors=[];page.setDefaultTimeout(8000);page.on('pageerror',error=>errors.push(error.message));
  await page.goto(base+'/');
  await page.locator('#home-screen').waitFor({state:'visible'});await page.waitForFunction(()=>history.state?.teleios?.screen==='home');
  await page.keyboard.press('Control+k');await page.keyboard.type('esperanca');await page.keyboard.press('Enter');
  const steps=page.locator('.sermon-steps .sermon-step[data-stage]');
  await steps.first().waitFor({state:'visible'});
  if(process.env.THEME)await page.evaluate(theme=>document.body.classList.toggle('dark-theme',theme==='dark'),process.env.THEME);
  const step=page.locator('.sermon-steps [data-stage="ouvintes-esboco"]');
  await step.click();
  await page.locator('.sermon-stage .form-question').first().waitFor({state:'visible'});
  if(shots)await page.screenshot({path:shots+'-recolhido.png'});

  // Uma tecla depois do clique (Alt, Shift, captura de tela) fazia o contorno de foco aparecer e ficar.
  const outlined=()=>page.evaluate(()=>[...document.querySelectorAll('.workspace-tab-strip button')].filter(button=>button.matches(':focus-visible')).map(button=>button.textContent.trim()));
  await page.keyboard.press('Shift');
  assert.deepEqual(await outlined(),[],'a aba clicada não fica contornada');
  await page.keyboard.press('Tab');
  await step.focus();
  assert.equal((await outlined()).length,1,'pelo teclado o contorno continua visível');

  const help=page.locator('.sermon-stage .form-help'),toggle=page.locator('.sermon-stage .form-help-toggle');
  assert.ok(await help.count()>0);
  assert.equal(await help.filter({visible:true}).count(),0,'as orientações começam recolhidas');
  assert.equal(await toggle.count(),await help.count());
  await toggle.first().click();
  assert.equal(await help.first().isVisible(),true);
  assert.equal(await toggle.first().getAttribute('aria-expanded'),'true');
  assert.equal(await help.filter({visible:true}).count(),1,'abre só a pergunta tocada');
  await page.keyboard.press('Shift');assert.equal(await page.locator('.form-help-toggle:focus-visible').count(),0,'nem a pergunta clicada fica contornada');
  if(shots)await page.screenshot({path:shots+'-aberto.png'});
  const other=steps.nth(await steps.count()-3);
  await other.click();await step.click();
  assert.equal(await help.first().isVisible(),true,'continua aberta ao voltar para a etapa');
  await toggle.first().focus();await page.keyboard.press('Enter');
  assert.equal(await help.first().isVisible(),false,'recolhe pelo teclado');
  if(shots){await page.setViewportSize({width:390,height:844});await page.waitForTimeout(400);await page.screenshot({path:shots+'-celular.png'})}
  assert.deepEqual(errors,[]);console.log('PASS: orientações recolhidas e abas sem contorno persistente');
 }finally{await browser.close();server.closeAllConnections();server.close()}
})().catch(error=>{console.error(error);process.exitCode=1;server.close()});
