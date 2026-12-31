// Celular deitado: o texto da Bíblia ocupa a maior parte da tela e nenhum módulo passa da largura. Conta e nuvem simuladas.
const {chromium}=require('./support/browser.cjs');
const {installBible}=require('./support/install-bible.cjs');
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const http=require('node:http');
const path=require('node:path');
const root=path.resolve(__dirname,'..'),shots=process.env.SHOTS;
const mime={'.js':'text/javascript','.css':'text/css','.html':'text/html','.png':'image/png','.jpg':'image/jpeg','.woff2':'font/woff2','.svg':'image/svg+xml'};
const server=http.createServer(async(req,res)=>{try{const name=decodeURIComponent(new URL(req.url,'http://local.test').pathname),file=path.resolve(root,'.'+(name==='/'?'/index.html':name));if(!file.startsWith(root+path.sep))throw new Error();const body=await fs.readFile(file);res.writeHead(200,{'Content-Type':mime[path.extname(file)]||'application/octet-stream'});res.end(body)}catch{res.writeHead(404);res.end()}});
const at='2026-01-01T00:00:00Z',today=new Date().toLocaleDateString('sv');
const notebook={breaks:[],marks:{},notes:{},chapterNote:'Nicodemos veio de noite',updatedAt:at};
const rows=[{storage_key:'canvas-biblico-sermon-library-v1',value:JSON.stringify([{id:'s1',title:'A esperança viva',updatedAt:'2026-01-01T00:00:00Z',data:{sermonTitle:'A esperança viva',form_dataPregacao:today}}])},
 {storage_key:'canvas-biblico-bookshelf-v1',value:JSON.stringify([{id:'b1',title:'O peregrino',author:'John Bunyan',pages:300,status:'reading',tags:['clássicos'],readingGoal:{scope:'book',unit:'pages',deadline:today},createdAt:at,updatedAt:at}])},
 {storage_key:'canvas-biblico-scripture-notes-v1',value:JSON.stringify({'offline:acf:jo:3':{selected:[],...notebook,studyNotebooks:[{id:'n1',name:'Devocional',content:notebook}],activeStudyNotebookId:'n1'}})}];
(async()=>{
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 const base='http://127.0.0.1:'+server.address().port;
 const browser=await chromium.launch(process.env.CHROME_PATH?{executablePath:process.env.CHROME_PATH}:{});
 try{
  // iPhone SE, Android comum com a barra do navegador, iPhone com recorte da câmera e o maior dos atuais.
  for(const [width,height,inset] of [[667,320,0],[740,340,0],[844,340,47],[956,440,62]]){
   const where=`${width}x${height}`,context=await browser.newContext({serviceWorkers:'block',locale:'pt-BR',viewport:{width,height},screen:{width,height},hasTouch:true,isMobile:true});
   await context.route('**/*',route=>{
    const url=route.request().url();if(url.startsWith(base))return route.continue();
    if(url.includes('/rest/v1/'))return route.fulfill({json:route.request().method()==='GET'&&url.includes('user_app_state')?rows:[]});
    if(url.includes('/auth/v1/user'))return route.fulfill({json:{id:'test-user',email:'test@example.invalid'}});
    return route.abort();
   });
   await context.addInitScript(()=>{const token=btoa('{"alg":"none"}')+'.'+btoa(JSON.stringify({sub:'test-user',exp:4102444800}))+'.test';localStorage.setItem('sb-jddepijzyaiufsaaazxn-auth-token',JSON.stringify({access_token:token,refresh_token:'test',expires_at:4102444800,expires_in:3600,token_type:'bearer',user:{id:'test-user',email:'test@example.invalid'}}))});
   const page=await context.newPage(),errors=[];page.setDefaultTimeout(8000);page.on('pageerror',error=>errors.push(error.message));
   if(inset)await (await context.newCDPSession(page)).send('Emulation.setSafeAreaInsetsOverride',{insets:{left:inset,right:inset,bottom:21}});
   const home=page.locator('#home-screen'),ready=async()=>{await home.waitFor({state:'visible'});await page.locator('#app-splash').waitFor({state:'detached'})};
   const shot=async name=>{if(shots){await page.waitForTimeout(400);await page.screenshot({path:path.join(shots,`${where}-${name}.png`)})}};
   const box=selector=>page.locator(selector).first().evaluate(node=>{const r=node.getBoundingClientRect();return{left:r.left,right:r.right,top:r.top,bottom:r.bottom,height:r.height}});
   const go=target=>page.evaluate(target=>document.querySelector(target==='calendar'?'#home-screen .home-date':`.brand-nav-wrap [data-nav-target="${target}"]`).click(),target);
   await page.goto(base+'/');await ready();await installBible(page);await page.reload();await ready();
   const dock=await page.locator('.home-dock-item').evaluateAll(list=>list.map(node=>Math.round(node.getBoundingClientRect().top)));
   assert.equal(new Set(dock).size,1,`${where}: módulos do início em uma linha`);
   const date=await box('#home-screen .home-date'),greeting=await box('#home-screen .home-greeting'),tools=await page.locator('#home-screen .home-header-actions button:visible').first().evaluate(node=>node.getBoundingClientRect().left);
   assert.ok(date.right-date.left>=30&&date.left>=greeting.right&&date.right<=tools+1,`${where}: o calendário abre por um ícone entre a saudação e os botões: ${JSON.stringify({date,greeting,tools})}`);await shot('inicio');
   for(const screen of ['sermons','plans','books','prayer','notebooks','search','calendar']){
    await go(screen);const main=page.locator('.sermon-library-main:visible').first();await main.waitFor();await page.waitForTimeout(200);await shot(screen);
    const size=await main.evaluate(node=>{const r=node.getBoundingClientRect(),header=node.closest('.sermon-library-screen').querySelector('.library-header');return{left:r.left,right:r.right,scroll:document.documentElement.scrollWidth,header:header.getBoundingClientRect().height}});
    assert.ok(size.scroll<=width&&size.left>=inset&&size.right<=width-inset,`${where}: ${screen} fora da área visível: ${JSON.stringify(size)}`);
    assert.ok(size.header<=48,`${where}: ${screen} com cabeçalho de ${size.header}px`);
   }
   // Calendário: o mês ao lado do dia escolhido, com as semanas à vista.
   await go('calendar');await page.locator('.cal-grid').waitFor();const grid=await box('.cal-grid'),side=await box('.cal-side');
   assert.ok(side.left>=grid.right,`${where}: o dia escolhido fica ao lado do mês`);assert.ok(await page.locator('.cal-side .cal-row').count()>=2);
   // Páginas do caderno e anotações do livro, com a barra de ferramentas em uma linha.
   const inside=async(selector,name)=>{const size=await page.locator(selector).first().evaluate(node=>{const r=node.getBoundingClientRect();return{left:r.left,right:r.right,scroll:document.documentElement.scrollWidth}});assert.ok(size.scroll<=width&&size.left>=inset&&size.right<=width-inset,`${where}: ${name} fora da área visível: ${JSON.stringify(size)}`)};
   await go('notebooks');await page.locator('.notebook-library-screen [data-nb-open]').first().click();await page.locator('.nb-spread').waitFor();await page.waitForTimeout(900);await inside('.nb-spread','caderno');await shot('notebook-pages');
   await go('books');await page.locator('#bookshelf-screen [data-bs-open-book]').first().click();await page.locator('[data-bs-tab="notes"]').click();await page.locator('.bs-notes').waitFor();await inside('.bs-notes','livro');await shot('book');
   const note=page.locator('.bs-notes .pulpit-editor-toolbar:visible').first();await note.scrollIntoViewIfNeeded();await inside('.bs-notes .pulpit-editor-toolbar','barra da anotação');assert.ok((await note.boundingBox()).height<=56,`${where}: barra da anotação em uma linha`);await shot('book-note');
   // A Bíblia sozinha: só uma barra em cima e outra embaixo, e o timer fora do texto.
   await page.keyboard.press('Control+k');await page.keyboard.type('Jo 3');await page.keyboard.press('Enter');
   await page.waitForFunction(()=>document.querySelector('#passage-title')?.textContent==='João 3');await page.waitForTimeout(300);await shot('bible');
   const text=await box('#passage-text'),timer=await box('.focus-pomodoro-fab');
   assert.ok(text.height>=(height-(inset?21:0))*.7,`${where}: só ${Math.round(text.height)}px de texto bíblico`);
   assert.ok(text.left>=inset&&text.right<=width-inset,`${where}: texto sob o recorte da câmera`);
   assert.ok(timer.top>=text.bottom-1,`${where}: timer sobre o texto`);
   // O menu da conta cabe na tela, rolando se for preciso.
   await page.locator('#cloud-account-button').click();const menu=await box('.app-header .account-context-menu');assert.ok(menu.bottom<=height,`${where}: menu da conta passa da tela`);await page.keyboard.press('Escape');
   // No sermão, com as abas do editor, ainda sobra mais da metade.
   await go('sermons');await page.locator('[data-open-sermon="s1"]').first().click();await page.waitForFunction(()=>document.body.classList.contains('sermon-editor-mode'));await page.waitForTimeout(300);await shot('editor');
   const pane=await box('#stage-bible-pane');assert.ok(pane.height>=(height-(inset?21:0))*.7,`${where}: editor com ${Math.round(pane.height)}px`);
   assert.deepEqual(errors,[]);await context.close();
  }
  console.log('PASS: Bíblia, editor e módulos no celular deitado');
 }finally{await browser.close();server.close()}
})().catch(error=>{console.error(error);process.exit(1)});
