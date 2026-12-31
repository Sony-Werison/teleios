// Explicação de cada módulo na primeira visita, em Chromium, com conta e nuvem simuladas.
const {chromium}=require('playwright');
const {installBible}=require('./support/install-bible.cjs');
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const http=require('node:http');
const path=require('node:path');
const root=path.resolve(__dirname,'..'),shots=process.env.SHOTS,KEY='canvas-biblico-module-intros-v1';
const mime={'.js':'text/javascript','.css':'text/css','.html':'text/html','.png':'image/png','.jpg':'image/jpeg','.woff2':'font/woff2','.svg':'image/svg+xml'};
const server=http.createServer(async(req,res)=>{try{const name=decodeURIComponent(new URL(req.url,'http://local.test').pathname),file=path.resolve(root,'.'+(name==='/'?'/index.html':name));if(!file.startsWith(root+path.sep))throw new Error();const body=await fs.readFile(file);res.writeHead(200,{'Content-Type':mime[path.extname(file)]||'application/octet-stream'});res.end(body)}catch{res.writeHead(404);res.end()}});
const stamp='2026-01-01T00:00:00Z';
const data={'canvas-biblico-sermon-library-v1':[{id:'s1',title:'A esperança viva',updatedAt:stamp,data:{sermonTitle:'A esperança viva'}}]};
(async()=>{
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 const base='http://127.0.0.1:'+server.address().port;
 const browser=await chromium.launch(process.env.CHROME_PATH?{executablePath:process.env.CHROME_PATH}:{});
 // A nuvem é a mesma para todos os aparelhos.
 let rows=Object.entries(data).map(([storage_key,value])=>({storage_key,value:JSON.stringify(value)}));
 const open=async options=>{
  const context=await browser.newContext({serviceWorkers:'block',locale:'pt-BR',deviceScaleFactor:shots?2:1,...options});
  await context.route('**/*',route=>{
   const request=route.request(),url=request.url();if(url.startsWith(base))return route.continue();
   if(url.includes('/rest/v1/')){if(request.method()==='GET')return route.fulfill({json:rows});for(const row of [].concat(request.postDataJSON()||[]))rows=[...rows.filter(item=>item.storage_key!==row.storage_key),row];return route.fulfill({json:[]})}
   if(url.includes('/auth/v1/user'))return route.fulfill({json:{id:'test-user',email:'test@example.invalid'}});
   return route.abort();
  });
  await context.addInitScript(()=>{localStorage.setItem('teleios-abas','off');if(sessionStorage.seeded)return;sessionStorage.seeded='1';const token=btoa('{"alg":"none"}')+'.'+btoa(JSON.stringify({sub:'test-user',exp:4102444800}))+'.test';localStorage.setItem('sb-jddepijzyaiufsaaazxn-auth-token',JSON.stringify({access_token:token,refresh_token:'test',expires_at:4102444800,expires_in:3600,token_type:'bearer',user:{id:'test-user',email:'test@example.invalid',app_metadata:{},user_metadata:{}}}))});
  const page=await context.newPage();page.setDefaultTimeout(8000);
  page.errors=[];page.on('pageerror',error=>page.errors.push(error.message));
  await page.goto(base+'/');await page.locator('#home-screen').waitFor({state:'visible'});await page.locator('#app-splash').waitFor({state:'detached'});
  page.go=target=>page.evaluate(target=>document.querySelector(target==='calendar'?'#home-screen .home-date':`.brand-nav-wrap [data-nav-target="${target}"]`).click(),target);
  return page;
 };
 const shot=async(page,name)=>{if(shots){await page.waitForTimeout(500);await page.screenshot({path:path.join(shots,name+'.png')})}};
 const intro=page=>page.locator('.module-intro'),opened=page=>page.locator('dialog[open]').count();
 const none=async page=>{await page.waitForTimeout(500);assert.equal(await intro(page).count(),0)};
 try{
  const page=await open({viewport:{width:1280,height:800}});
  await none(page); // A tela inicial é o menu: não tem explicação.
  for(const screen of ['notebooks','search','sermons','plans','books','prayer','calendar']){
   await page.go(screen);await page.locator(`.module-intro[data-module="${screen}"]`).waitFor();
   assert.equal(await opened(page),1,'uma janela por vez em '+screen);
   assert.ok(await intro(page).evaluate(box=>box.scrollHeight<=box.clientHeight+1),'cabe sem rolar: '+screen);
   await shot(page,'computador-'+screen);
   await page.getByRole('button',{name:'Entendi'}).click();await none(page);
  }
  // Na Bíblia, o seletor de passagem só abre depois da explicação.
  const picker=page.locator('#passage-picker-dialog');
  await installBible(page);
  await page.go('bible');await page.locator('.module-intro[data-module="bible"]').waitFor();
  assert.equal(await picker.isVisible(),false);assert.equal(await opened(page),1);await shot(page,'computador-bible');
  await page.keyboard.press('Escape');await picker.waitFor({state:'visible'});assert.equal(await opened(page),1);await page.keyboard.press('Escape');
  // O editor também tem a sua, e uma janela já aberta tem prioridade.
  await page.go('sermons');await none(page);
  await page.locator('[data-open-sermon="s1"]').click();await page.locator('.module-intro[data-module="editor"]').waitFor();await shot(page,'computador-editor');
  await page.goBack();await none(page);assert.ok(await page.evaluate(()=>document.body.classList.contains('sermon-editor-mode')),'voltar fecha só a explicação');
  assert.deepEqual(Object.keys(await page.evaluate(key=>JSON.parse(localStorage.getItem(key)),KEY)).sort(),['bible','books','calendar','editor','notebooks','plans','prayer','search','sermons']);

  // Rever pelo menu da conta; no início a opção não aparece.
  const menu=async()=>{await page.locator(await page.evaluate(()=>document.body.classList.contains('home-screen-open'))?'#home-screen [data-account-trigger]':await page.evaluate(()=>document.body.classList.contains('prayer-open'))?'#prayer-screen [data-account-trigger]':'#cloud-account-button').click();return page.locator('.account-context-menu:visible [data-module-intro]')};
  await (await menu()).click();await page.locator('.module-intro[data-module="editor"]').waitFor();await page.mouse.click(5,400);await none(page);
  await page.go('prayer');await none(page);const again=await menu();await shot(page,'menu');await again.click();await page.locator('.module-intro[data-module="prayer"]').waitFor();await page.keyboard.press('Escape');await none(page);
  await page.reload();await page.locator('#home-screen').waitFor({state:'visible'});await page.locator('#app-splash').waitFor({state:'detached'});assert.equal(await (await menu()).isVisible(),false);await page.keyboard.press('Escape');
  await page.go('plans');await none(page);
  for(let i=0;i<40&&!rows.some(row=>row.storage_key===KEY&&row.value.includes('editor'));i++)await page.waitForTimeout(250);

  // Quem já viu em um aparelho não vê de novo em outro da mesma conta.
  assert.ok(rows.some(row=>row.storage_key===KEY),'a visita é guardada na conta');
  const second=await open({viewport:{width:820,height:1180}});await second.go('books');await none(second);

  // Primeira visita com outra janela aberta: a explicação espera ela fechar.
  rows=rows.filter(row=>row.storage_key!==KEY);
  const phone=await open({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
  await phone.evaluate(()=>{const dialog=document.createElement('dialog');dialog.id='outra';document.body.append(dialog);dialog.showModal()});
  await phone.go('prayer');await none(phone);await phone.evaluate(()=>document.querySelector('#outra').close());
  await intro(phone).waitFor();await shot(phone,'celular-prayer');await phone.getByRole('button',{name:'Entendi'}).click();
  await phone.go('bible');await intro(phone).waitFor();await shot(phone,'celular-bible');await phone.getByRole('button',{name:'Entendi'}).click();
  // Sem Bíblia no aparelho, depois da explicação vem a escolha da versão, e não o seletor de passagem.
  await phone.locator('#bible-repository-picker').waitFor({state:'visible'});assert.equal(await opened(phone),1);await shot(phone,'celular-versoes');
  await installBible(phone);await phone.reload();await phone.locator('#home-screen').waitFor({state:'visible'});await phone.locator('#app-splash').waitFor({state:'detached'});
  await phone.evaluate(()=>document.body.classList.add('dark-theme'));await phone.go('books');await intro(phone).waitFor();await shot(phone,'celular-escuro');
  for(const size of [{width:820,height:1180},{width:640,height:320}]){await phone.setViewportSize(size);assert.ok(await intro(phone).evaluate(box=>{const r=box.getBoundingClientRect();return r.top>=0&&r.bottom<=innerHeight&&r.left>=0&&r.right<=innerWidth}),'cabe em '+size.width)}
  await phone.getByRole('button',{name:'Entendi'}).click();await none(phone);
  for(const item of [page,second,phone])assert.deepEqual(item.errors,[]);
  console.log('module-intro-flow ok');
 }finally{await browser.close();server.close()}
})().catch(error=>{console.error(error);process.exit(1)});
