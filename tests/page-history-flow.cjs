// Botões de página anterior e próxima em Chromium, com conta e nuvem simuladas. Dados fictícios.
const {chromium}=require('./support/browser.cjs');
const {installBible}=require('./support/install-bible.cjs');
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const http=require('node:http');
const path=require('node:path');
const root=path.resolve(__dirname,'..'),shots=process.env.SHOTS;
const mime={'.js':'text/javascript','.css':'text/css','.html':'text/html','.png':'image/png','.jpg':'image/jpeg','.woff2':'font/woff2','.svg':'image/svg+xml'};
const server=http.createServer(async(req,res)=>{try{const name=decodeURIComponent(new URL(req.url,'http://local.test').pathname),file=path.resolve(root,'.'+(name==='/'?'/index.html':name));if(!file.startsWith(root+path.sep))throw new Error();const body=await fs.readFile(file);res.setHeader('Content-Type',mime[path.extname(file)]||'application/octet-stream');res.end(body)}catch{res.writeHead(404);res.end()}});
const stamp='2026-01-01T00:00:00Z';
const data={
 'canvas-biblico-sermon-library-v1':[{id:'s1',title:'A esperança viva',updatedAt:stamp,data:{sermonTitle:'A esperança viva'}}],
 'canvas-biblico-sermon-series-v1':[{id:'f1',name:'Cartas',createdAt:stamp,updatedAt:stamp},{id:'f2',name:'Parte 1',parentId:'f1',createdAt:stamp,updatedAt:stamp}],
 'canvas-biblico-reading-plans-v1':[{id:'p1',name:'Salmos em família',range:'Sl 1-150',completed:[],createdAt:stamp}],
 'canvas-biblico-bookshelf-v1':[{id:'b1',title:'O peregrino',author:'John Bunyan',status:'reading',updatedAt:stamp}],
 'canvas-biblico-prayer-items-v1':[{id:'m1',kind:'reason',title:'Saúde da família',categoryId:'c1',updatedAt:stamp}],
 'canvas-biblico-prayer-session-v1':{configured:true},
 'canvas-biblico-prayer-categories-v1':[{id:'c1',name:'Família',updatedAt:stamp}]
};
(async()=>{
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 const base='http://127.0.0.1:'+server.address().port;
 const browser=await chromium.launch(process.env.CHROME_PATH?{executablePath:process.env.CHROME_PATH}:{});
 const open=async options=>{
  const context=await browser.newContext({serviceWorkers:'block',locale:'pt-BR',deviceScaleFactor:shots?2:1,...options});
  let rows=Object.entries(data).map(([storage_key,value])=>({storage_key,value:JSON.stringify(value)}));
  await context.route('**/*',route=>{
   const request=route.request(),url=request.url();if(url.startsWith(base))return route.continue();
   if(url.includes('/rest/v1/')){if(request.method()==='GET')return route.fulfill({json:rows});for(const row of [].concat(request.postDataJSON()||[]))rows=[...rows.filter(item=>item.storage_key!==row.storage_key),row];return route.fulfill({json:[]})}
   if(url.includes('/auth/v1/user'))return route.fulfill({json:{id:'test-user',email:'test@example.invalid'}});
   return route.abort();
  });
  await context.addInitScript(entries=>{if(sessionStorage.seeded)return;sessionStorage.seeded='1';const token=btoa('{"alg":"none"}')+'.'+btoa(JSON.stringify({sub:'test-user',exp:4102444800}))+'.test';localStorage.setItem('sb-jddepijzyaiufsaaazxn-auth-token',JSON.stringify({access_token:token,refresh_token:'test',expires_at:4102444800,expires_in:3600,token_type:'bearer',user:{id:'test-user',email:'test@example.invalid',app_metadata:{},user_metadata:{}}}));for(const [key,value] of Object.entries(entries))localStorage.setItem(key,JSON.stringify(value))},data);
  const page=await context.newPage();page.setDefaultTimeout(8000);
  await page.goto(base+'/');await page.locator('#home-screen').waitFor({state:'visible'});await page.waitForFunction(()=>history.state?.teleios?.screen==='home');
  return page;
 };
 try{
  const page=await open({viewport:{width:1280,height:800}}),errors=[];page.on('pageerror',error=>errors.push(error.message));
  // As telas da biblioteca cobrem o cabeçalho do editor, que continua por baixo.
  let current='home';
  const button=step=>page.locator(`${['editor','bible'].includes(current)?'.app-header':current==='home'?'#home-screen':'.sermon-library-screen'} [data-page-history="${step}"]:visible`);
  const at=async(screen,item='')=>{current=screen;await page.waitForFunction(([screen,item])=>{const here=history.state?.teleios;return here?.screen===screen&&(here.item||here.sermonId||'')===item},[screen,item]);await page.waitForTimeout(60)};
  const back=async(...where)=>{await button(-1).click();await at(...where)},forward=async(...where)=>{await button(1).click();await at(...where)};
  const go=async target=>{await page.evaluate(target=>document.querySelector(target==='calendar'?'#home-screen .home-date':`.brand-nav-wrap [data-nav-target="${target}"]`).click(),target);await at(target)};
  const shot=async name=>{if(shots){await page.mouse.move(640,700);await page.waitForTimeout(500);await page.screenshot({path:path.join(shots,name+'.png')})}};

  assert.ok(await button(-1).isDisabled()&&await button(1).isDisabled(),'sem histórico, os dois ficam desligados');
  await installBible(page);
  // Todas as telas têm os botões, uma vez só.
  for(const screen of ['sermons','bible','notebooks','search','plans','books','prayer','calendar']){
   await go(screen);if(screen==='bible'){await page.locator('#passage-picker-dialog').waitFor({state:'visible'});await page.keyboard.press('Escape')}assert.equal(await button(-1).count(),1,screen);assert.equal(await button(1).count(),1,screen);
   assert.ok(await button(-1).isEnabled()&&await button(1).isDisabled(),screen);await shot('tela-'+screen);
  }
  assert.equal(await button(-1).getAttribute('title'),'Página anterior: Oração');
  for(const screen of ['prayer','books','plans','search','notebooks','bible','sermons','home'])await back(screen);
  await page.locator('#home-screen').waitFor({state:'visible'});assert.ok(await button(-1).isDisabled());await shot('tela-home');
  for(const screen of ['sermons','bible','notebooks','search','plans','books'])await forward(screen);

  // Ficha do livro: voltar mostra a estante e avançar reabre o livro. O botão da própria ficha faz o mesmo caminho.
  const detail=page.locator('[data-bs-back]:visible');
  await page.locator('[data-bs-open-book="b1"]').first().click();await at('books','b1');assert.ok(await button(1).isDisabled(),'abrir outra página apaga as seguintes');await shot('livro');
  await back('books');assert.equal(await detail.count(),0);
  await forward('books','b1');assert.equal(await detail.count(),1);
  await detail.click();await at('books');assert.ok(await button(1).isEnabled());await forward('books','b1');
  // Depois de recarregar, o caminho continua valendo.
  await page.reload();await page.waitForFunction(()=>!document.body.classList.contains('auth-pending')&&document.querySelector('[data-page-history="-1"]:not(:disabled)'));
  await at('home');await page.locator('#app-splash').waitFor({state:'detached'});await back('books');

  // Plano, oração guiada e pastas.
  await go('plans');await page.locator('[data-rp-open-plan="p1"]').first().click();await at('plans','p1');await back('plans');await forward('plans','p1');
  await go('prayer');await page.locator('[data-pr-key="tab-today"]').click();await page.locator('[data-pr-key="focus"]').click();await at('prayer','guided');
  await page.keyboard.press('Alt+ArrowLeft');await at('prayer');await forward('prayer','guided');await page.keyboard.press('Escape');await at('prayer');
  await go('sermons');await page.locator('[data-library-view="series"]').click();
  await page.locator('[data-series-open]',{hasText:'Cartas'}).click();await at('sermons','f1');await page.locator('[data-series-open]',{hasText:'Parte 1'}).click();await at('sermons','f2');
  await back('sermons','f1');await forward('sermons','f2');await page.locator('[data-series-up]').click();await at('sermons','f1');await forward('sermons','f2');
  await back('sermons','f1');await back('sermons');

  // Editor, janela aberta por cima e atalho.
  await page.locator('[data-library-view="table"]').click();await page.locator('[data-open-sermon="s1"]').click();await at('editor','s1');await shot('editor');
  await back('sermons');await page.keyboard.press('Control+k');await page.keyboard.press('Alt+ArrowLeft');await page.locator('#quick-search-dialog').waitFor({state:'hidden'});await at('sermons');
  assert.ok(await button(1).isEnabled(),'fechar a janela não apaga a próxima página');
  await page.keyboard.press('Alt+ArrowRight');await at('editor','s1');
  for(const width of [1100,1024,768,640]){await page.setViewportSize({width,height:800});assert.ok(await button(-1).isVisible());assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'cabe em '+width);await shot('editor-'+width)}
  assert.deepEqual(errors,[]);

  const phone=await open({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
  assert.equal(await phone.locator('[data-page-history]:visible').count(),0,'no celular não aparecem');
  console.log('page-history-flow ok');
 }finally{await browser.close();server.close()}
})().catch(error=>{console.error(error);process.exit(1)});
