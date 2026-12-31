// Janela com abas em Chromium, com conta e nuvem simuladas: abrir, dividir, empilhar, outra janela e abas em dia. Dados fictícios.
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
const sermon=(id,title,html)=>({id,title,updatedAt:stamp,data:{sermonTitle:title,sermonOutlineHtml:html,sermonOutlineText:title,lastWorkspaceTab:'esboco'}});
const data={
 'canvas-biblico-sermon-library-v1':[sermon('s1','A esperança viva','<h1>A esperança viva</h1><p>Primeiro ponto.</p>'),sermon('s2','O bom pastor','<h1>O bom pastor</h1><p>Segundo texto.</p>')],
 'canvas-biblico-reading-plans-v1':[{id:'p1',name:'Salmos em família',range:'Sl 1-150',completed:[],createdAt:stamp}],
 'canvas-biblico-bookshelf-v1':[{id:'b1',title:'O peregrino',author:'John Bunyan',status:'reading',updatedAt:stamp}],
 'canvas-biblico-prayer-session-v1':{configured:true}
};
const LIBRARY='canvas-biblico-sermon-library-v1',NOTES='canvas-biblico-scripture-notes-v1';
(async()=>{
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 const base='http://127.0.0.1:'+server.address().port,errors=[];
 const browser=await chromium.launch(process.env.CHROME_PATH?{executablePath:process.env.CHROME_PATH}:{});
 const open=async options=>{
  const context=await browser.newContext({tabs:true,serviceWorkers:'block',locale:'pt-BR',deviceScaleFactor:shots?2:1,...options});
  context.rows=Object.entries(data).map(([storage_key,value])=>({storage_key,value:JSON.stringify(value)}));
  await context.route('**/*',route=>{
   const request=route.request(),url=request.url();if(url.startsWith(base))return route.continue();
   if(url.includes('/rest/v1/')){if(request.method()==='GET')return route.fulfill({json:context.rows});if(url.includes('user_app_state'))for(const row of [].concat(request.postDataJSON()||[]))context.rows=[...context.rows.filter(item=>item.storage_key!==row.storage_key),row];return route.fulfill({json:[]})}
   if(url.includes('/auth/v1/user'))return route.fulfill({json:{id:'test-user',email:'test@example.invalid'}});
   if(url.includes('/auth/v1/logout'))return route.fulfill({status:204,body:''});
   return route.abort();
  });
  await context.addInitScript(entries=>{
   if(self.origin==='null')return;if(localStorage.getItem('teste-semente'))return;localStorage.setItem('teste-semente','1');
   const token=btoa('{"alg":"none"}')+'.'+btoa(JSON.stringify({sub:'test-user',exp:4102444800}))+'.test';
   localStorage.setItem('sb-jddepijzyaiufsaaazxn-auth-token',JSON.stringify({access_token:token,refresh_token:'test',expires_at:4102444800,expires_in:3600,token_type:'bearer',user:{id:'test-user',email:'test@example.invalid',app_metadata:{},user_metadata:{}}}));
   for(const [key,value] of Object.entries(entries))localStorage.setItem(key,JSON.stringify(value));
  },data);
  context.on('page',page=>{page.setDefaultTimeout(8000);page.on('pageerror',error=>errors.push(error.message))});
  const page=await context.newPage();await page.goto(base+'/');
  return page;
 };
 const titles=page=>page.locator('.tabs-tab .tabs-title').allTextContents();
 const waitTitles=async(page,expected,message)=>{for(let left=60;left;left--){if(JSON.stringify(await titles(page))===JSON.stringify(expected))return;await page.waitForTimeout(100)}assert.deepEqual(await titles(page),expected,message)};
 const tab=(page,name)=>page.locator('.tabs-tab',{hasText:name});
 /** O app dentro da aba com este título. */
 const pane=async(page,name)=>{const frame=await(await page.locator(`iframe.tabs-frame[title="${name}"]`).last().elementHandle()).contentFrame();await frame.waitForFunction(()=>!document.body.classList.contains('auth-pending')&&!document.querySelector('#app-splash'));return frame};
 const choose=async(page,node,item)=>{await node.click({button:'right'});await page.getByRole('menuitem',{name:item}).click()};
 const shot=async(page,name)=>{if(shots){await page.waitForTimeout(700);await page.screenshot({path:path.join(shots,name+'.png')})}};
 const box=async(page,name)=>page.locator(`iframe.tabs-frame[title="${name}"]`).last().boundingBox();
 const outline=(page,id)=>page.evaluate(([key,id])=>JSON.parse(localStorage.getItem(key)).find(item=>item.id===id).data.sermonOutlineHtml,[LIBRARY,id]);
 const type=async(frame,text)=>{const editor=frame.locator('.pulpit-reading[contenteditable="true"]').first();await editor.click();await frame.page().keyboard.press('Control+End');await frame.page().keyboard.type(text)};
 try{
  const page=await open({viewport:{width:1366,height:800}});
  await waitTitles(page,['Início']);let home=await pane(page,'Início');await home.locator('#home-screen').waitFor();await installBible(home);await page.reload();
  home=await pane(page,'Início');await home.locator('#home-screen').waitFor();
  assert.equal(await page.locator('#auth-gate').count(),0,'a moldura não monta o app');

  // Nova aba, abrir em outra aba e o título de cada uma.
  await page.getByRole('button',{name:'Nova aba'}).click();await waitTitles(page,['Início','Início']);
  let second=await pane(page,'Início');await second.locator('[data-home-target="sermons"]').click();await waitTitles(page,['Início','Sermões']);
  const library=await pane(page,'Sermões');
  await library.locator('[data-open-sermon="s1"]').first().click({modifiers:['Control']});await waitTitles(page,['Início','Sermões','A esperança viva']);
  await tab(page,'Sermões').click();assert.equal(await library.evaluate(()=>document.body.classList.contains('sermon-library-open')),true,'a aba de origem fica onde estava');
  assert.equal(await library.evaluate(()=>document.visibilityState),'visible');assert.equal(await home.evaluate(()=>document.visibilityState),'hidden','a aba atrás fica em segundo plano');
  await shot(page,'abas');

  // Lado a lado pelo menu do item.
  await choose(page,library.locator('[data-open-sermon="s2"]').first(),'Abrir à direita');await waitTitles(page,['Início','Sermões','A esperança viva','O bom pastor']);
  await tab(page,'A esperança viva').click();
  const one=await pane(page,'A esperança viva'),two=await pane(page,'O bom pastor'),left=await box(page,'A esperança viva'),right=await box(page,'O bom pastor');
  assert.ok(right.x>=left.x+left.width-1&&Math.abs(left.width-right.width)<3,'as duas dividem a janela');
  await shot(page,'lado-a-lado');

  // Cada aba edita um sermão da mesma biblioteca; nenhuma apaga o que a outra gravou.
  await type(one,' Texto da esquerda.');await type(two,' Texto da direita.');await type(one,' Mais.');await page.waitForTimeout(1800);
  assert.match(await outline(page,'s1'),/Texto da esquerda\. Mais\./);assert.match(await outline(page,'s2'),/Texto da direita\./);
  // O mesmo sermão nas duas aparece igual, sem tirar o cursor de quem escreve.
  await choose(page,tab(page,'A esperança viva'),'Dividir abaixo');await page.waitForTimeout(300);
  await two.evaluate(()=>window.teleiosPane.host.open({screen:'editor',sermonId:'s1'},{from:window.teleiosPane.id}));
  await page.waitForFunction(()=>[...document.querySelectorAll('.tabs-tab .tabs-title')].filter(node=>node.textContent==='A esperança viva').length===2);
  const twin=await pane(page,'A esperança viva');await twin.locator('.pulpit-reading',{hasText:'Texto da esquerda'}).first().waitFor();
  await type(one,' Visto dos dois lados.');await twin.locator('.pulpit-reading',{hasText:'Visto dos dois lados.'}).first().waitFor();
  assert.equal(await one.evaluate(()=>document.activeElement?.classList.contains('pulpit-reading')),true);
  // Depois de uma edição, as abas param de gravar: uma não responde à outra sem fim.
  await page.waitForTimeout(2000);
  await page.evaluate(()=>{window.gravacoes=[];addEventListener('storage',event=>{if(event.key?.startsWith('canvas-biblico-'))window.gravacoes.push(event.key)})});
  await page.waitForTimeout(2500);assert.deepEqual(await page.evaluate(()=>window.gravacoes),[]);
  await page.keyboard.press('Alt+w');await waitTitles(page,['Início','Sermões','O bom pastor','A esperança viva']);const rest=await pane(page,'A esperança viva');

  // Bíblia: título com a passagem, e dois capítulos ao mesmo tempo.
  await tab(page,'Início').first().click();
  await home.evaluate(()=>window.teleiosPane.host.open({screen:'bible',passage:'offline:acf:jo:2'},{from:window.teleiosPane.id}));
  await page.locator('iframe.tabs-frame[title="João 2"]').waitFor({state:'attached'});
  const john=await pane(page,'João 2');await john.locator('.passage-text',{hasText:'Texto de exemplo'}).first().waitFor();
  await john.evaluate(()=>document.querySelector('#chapter-next').click());await page.locator('iframe.tabs-frame[title="João 3"]').waitFor({state:'attached'});

  // Histórico de cada aba.
  await tab(page,'Sermões').click();await library.locator('[data-page-history="-1"]:visible').last().click();await library.locator('#home-screen').waitFor();
  await library.locator('[data-page-history="1"]:visible').last().click();await library.locator('[data-open-sermon="s1"]').first().waitFor();
  assert.equal(await rest.evaluate(()=>document.body.classList.contains('sermon-editor-mode')),true,'voltar em uma aba não mexe nas outras');

  // Fechar envia o que faltava, e a aba pode voltar.
  await tab(page,'O bom pastor').click();await type(two,' Antes de fechar.');await tab(page,'O bom pastor').locator('.tabs-close').click();
  await page.locator('iframe.tabs-frame[title="O bom pastor"]').waitFor({state:'detached'});
  assert.match(await outline(page,'s2'),/Antes de fechar\./);assert.ok(page.context().rows.some(row=>row.value?.includes('Antes de fechar.')),'saiu para a conta');
  await tab(page,'Sermões').click();await page.keyboard.press('Alt+Shift+t');await tab(page,'O bom pastor').waitFor();const back=await pane(page,'O bom pastor');await page.waitForTimeout(1500);
  assert.match(await outline(page,'s2'),/Antes de fechar\./,'nenhuma aba grava uma cópia antiga por cima');assert.match(await back.locator('.pulpit-reading').first().textContent(),/Antes de fechar\./);assert.ok(page.context().rows.some(row=>row.value?.includes('Antes de fechar.')));

  // Empilhar: lombadas, e um toque traz a folha para a frente.
  const strip=page.locator('.tabs-group',{has:tab(page,'Sermões')});
  await strip.getByRole('button',{name:'Opções das abas'}).click();await page.getByRole('menuitem',{name:'Empilhar abas'}).click();
  assert.equal(await page.locator('.is-stacked .tabs-spines .tabs-tab').count()>=3,true);
  await tab(page,'Início').first().click();await page.waitForTimeout(700);
  assert.equal(await home.evaluate(()=>document.visibilityState),'visible');await shot(page,'empilhadas');
  await page.locator('.is-stacked').getByRole('button',{name:'Opções das abas'}).click();await page.getByRole('menuitem',{name:'Desempilhar abas'}).click();

  // Arrastar uma aba para a beirada divide a tela; recarregar traz tudo de volta.
  const fresh=await open({viewport:{width:1366,height:800}});await waitTitles(fresh,['Início']);
  await fresh.keyboard.press('Alt+t');await waitTitles(fresh,['Início','Início']);
  const plans=await pane(fresh,'Início');await plans.locator('[data-home-target="plans"]').click();await waitTitles(fresh,['Início','Planos de leitura']);
  await tab(fresh,'Planos de leitura').hover();await fresh.mouse.down();await fresh.mouse.move(900,400,{steps:4});await fresh.mouse.move(1330,420,{steps:4});await shot(fresh,'arrastando');await fresh.mouse.up();
  assert.equal(await fresh.locator('.tabs-group').count(),2);const moved=await box(fresh,'Planos de leitura');assert.ok(moved.x>600);
  assert.equal(await plans.evaluate(()=>document.body.classList.contains('reading-plans-open')),true,'arrastar não recarrega a aba');
  const divider=await fresh.locator('.tabs-divider').boundingBox();await fresh.mouse.move(divider.x+4,400);await fresh.mouse.down();await fresh.mouse.move(500,400,{steps:3});await fresh.mouse.up();
  assert.ok((await box(fresh,'Planos de leitura')).x<520);
  await fresh.waitForTimeout(300);await fresh.reload();await waitTitles(fresh,['Início','Planos de leitura']);assert.ok((await box(fresh,'Planos de leitura')).x<520);
  await(await pane(fresh,'Planos de leitura')).locator('[data-rp-open-plan="p1"]').first().waitFor();

  // Outra janela.
  const [popup]=await Promise.all([fresh.context().waitForEvent('page'),choose(fresh,tab(fresh,'Planos de leitura'),'Mover para outra janela')]);
  await waitTitles(popup,['Planos de leitura']);await waitTitles(fresh,['Início']);
  const apart=await pane(popup,'Planos de leitura');await apart.locator('[data-rp-open-plan="p1"]').first().click();await waitTitles(popup,['Salmos em família']);
  // O tema muda em todas.
  await(await pane(fresh,'Início')).evaluate(()=>document.querySelector('#home-screen .theme-button').click());
  await popup.waitForFunction(()=>document.documentElement.dataset.theme==='dark');await apart.waitForFunction(()=>document.body.classList.contains('dark-theme'));await shot(popup,'outra-janela');
  await popup.close();

  // Desligar nas Configurações e sair da conta.
  const calm=await pane(fresh,'Início');await calm.evaluate(()=>document.querySelector('#setting-tabs').click());
  await fresh.locator('#home-screen').waitFor();assert.equal(await fresh.locator('.tabs-frame').count(),0);
  await fresh.evaluate(()=>document.querySelector('#setting-tabs').click());await fresh.locator('.tabs-frame').first().waitFor();
  const last=await pane(fresh,'Início');await last.evaluate(()=>document.querySelector('[data-account-sign-out]:not([hidden])').click());
  await fresh.locator('#auth-gate').waitFor();assert.equal(await fresh.locator('.tabs-frame').count(),0,'a entrada na conta ocupa a janela inteira');

  const phone=await open({viewport:{width:390,height:844},isMobile:true,hasTouch:true});await phone.locator('#home-screen').waitFor();assert.equal(await phone.locator('.tabs-stage').count(),0,'no celular continua uma tela só');
  assert.deepEqual(errors,[]);
  console.log('tabs-flow ok');
 }catch(error){for(const context of browser.contexts())for(const page of context.pages())console.error('abas:',await titles(page).catch(()=>null),errors);throw error}finally{await browser.close();server.close()}
})().catch(error=>{console.error(error);process.exit(1)});
