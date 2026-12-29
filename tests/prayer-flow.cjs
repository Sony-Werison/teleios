// Módulo de oração em Chromium, com conta, nuvem e Elo simulados. Nomes fictícios.
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const http=require('node:http');
const path=require('node:path');
const createFakeElo=require('./fake-elo.cjs');
const root=path.resolve(__dirname,'..'),shots=process.env.SHOTS;
const mime={'.js':'text/javascript','.css':'text/css','.html':'text/html','.png':'image/png','.jpg':'image/jpeg','.woff2':'font/woff2','.svg':'image/svg+xml'};
const server=http.createServer(async(req,res)=>{try{const name=decodeURIComponent(new URL(req.url,'http://local.test').pathname),file=path.resolve(root,'.'+(name==='/'?'/index.html':name));if(!file.startsWith(root+path.sep))throw new Error();const body=await fs.readFile(file);res.setHeader('Content-Type',mime[path.extname(file)]||'application/octet-stream');res.end(body)}catch{res.writeHead(404);res.end()}});
const month=new Date().toISOString().slice(0,7);
const collections=[{id:'c1',kind:'prayer',name:'Família'},{id:'c2',kind:'prayer',name:'Igreja'},{id:'c3',kind:'prayer',name:'Entrada',is_inbox:true}];
const reason=(id,title,collection_id,extra={})=>({id,kind:'reason',title,collection_id,updated_at:'2026-01-01T00:00:00Z',...extra}),person=(id,title,collection_id)=>({id,kind:'person',title,collection_id,updated_at:'2026-01-01T00:00:00Z'});
const items=[person('p1','Marina Exemplo','c1'),reason('r1','Recuperação da cirurgia','c1',{parent_id:'p1',starred:true,notes:'Consulta de retorno marcada para o mês que vem.'}),reason('r2','Paciência com os filhos','c1',{parent_id:'p1'}),person('p2','Otávio Exemplo','c2'),reason('r3','Novo emprego','c2',{parent_id:'p2',due_date:month+'-28'}),reason('r4','Construção do templo','c2'),reason('r5','Viagem missionária','c2',{completed:true,resolved_at:'2026-02-01T00:00:00Z'}),reason('r6','Anotar o pedido do vizinho','c3',{inbox:true})];
const elo={collections,items,settings:[{id:'s',prayer_session_size:5}],prayer_history:[{id:'h1',item_id:'r2',title_snapshot:'Paciência com os filhos',person_snapshot:'Marina Exemplo',action:'pray',prayed_on:month+'-01',created_at:month+'-01T10:00:00Z'}]};
(async()=>{
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 const base='http://127.0.0.1:'+server.address().port;
 const browser=await chromium.launch(process.env.CHROME_PATH?{executablePath:process.env.CHROME_PATH}:{});
 try{
  const context=await browser.newContext({serviceWorkers:'block',locale:'pt-BR',viewport:{width:1280,height:800},deviceScaleFactor:shots?2:1});
  let rows=[];const fake=createFakeElo(structuredClone(elo));let eloDown=false;const cors={'access-control-allow-origin':'*','access-control-allow-headers':'*','access-control-allow-methods':'*'};
  await context.route('**/*',route=>{
   const request=route.request(),url=request.url();if(url.startsWith(base))return route.continue();
   if(url.includes('jzvzngexvgfxgrlbmdht')){
    if(request.method()==='OPTIONS')return route.fulfill({headers:cors,body:''});
    if(url.includes('/token')){const ok=request.postDataJSON().password==='senha-de-teste';return route.fulfill(ok?{headers:cors,json:{access_token:'a.'+Buffer.from(JSON.stringify({sub:fake.UID,exp:4102444800})).toString('base64url')+'.c',refresh_token:'r',expires_in:3600,token_type:'bearer',user:{id:fake.UID,email:'test@example.invalid'}}}:{status:400,headers:cors,json:{code:'invalid_credentials',msg:'Invalid login credentials'}})}
    if(eloDown)return route.fulfill({status:503,headers:cors,json:{message:'fora do ar'}});
    if(!url.includes('/rest/v1/'))return route.fulfill({headers:cors,json:{}});
    return fake.fetch(url,{method:request.method(),body:request.postData(),headers:request.headers()}).then(async result=>route.fulfill({status:result.status,headers:cors,body:await result.text(),contentType:'application/json'}));
   }
   if(url.includes('/rest/v1/')){if(request.method()==='GET')return route.fulfill({json:rows});for(const row of [].concat(request.postDataJSON()||[]))rows=[...rows.filter(item=>item.storage_key!==row.storage_key),row];return route.fulfill({json:[]})}
   if(url.includes('/auth/v1/user'))return route.fulfill({json:{id:'test-user',email:'test@example.invalid'}});
   return route.abort();
  });
  await context.addInitScript(()=>{if(sessionStorage.seeded)return;sessionStorage.seeded='1';const token=btoa('{"alg":"none"}')+'.'+btoa(JSON.stringify({sub:'test-user',exp:4102444800}))+'.test';localStorage.setItem('sb-jddepijzyaiufsaaazxn-auth-token',JSON.stringify({access_token:token,refresh_token:'test',expires_at:4102444800,expires_in:999999,token_type:'bearer',user:{id:'test-user',email:'test@example.invalid'}}))});
  const page=await context.newPage(),errors=[];page.setDefaultTimeout(8000);page.on('pageerror',error=>errors.push(error.message));
  const shot=async name=>{if(shots){await page.waitForTimeout(700);await page.screenshot({path:path.join(shots,name+'.png')})}};
  const fits=async()=>assert.ok(await page.evaluate(()=>{const s=document.querySelector('#prayer-screen');return s.scrollWidth<=s.clientWidth}),'sem rolagem lateral');
  await page.goto(base+'/');
  const home=page.locator('#home-screen'),screen=page.locator('#prayer-screen');
  await home.waitFor({state:'visible'});await page.waitForFunction(()=>history.state?.teleios?.screen==='home');
  await page.locator('[data-home-target="prayer"]').click();await screen.waitFor({state:'visible'});await shot('01-vazio');

  // Ligação com o Elo: nada muda antes de confirmar, e desistir encerra o acesso
  const more=async(anchor,action)=>{await screen.locator(`[data-pr-key="${anchor}"]`).click();await screen.locator(`.pr-menu [data-pr="${action}"]`).click()};
  const dialog=page.locator('.pr-dialog'),login=async()=>{await dialog.locator('[name="email"]').fill('test@example.invalid');await dialog.locator('[name="password"]').fill('senha-de-teste');await dialog.locator('[type="submit"]').click()};
  const eloKeys=()=>page.evaluate(()=>Object.keys(localStorage).filter(key=>key.startsWith('teleios-elo')).sort());
  await screen.locator('.rp-empty-state [data-pr="elo"]').click();await shot('02-conectar');
  await dialog.locator('[name="email"]').fill('test@example.invalid');await dialog.locator('[name="password"]').fill('errada');await dialog.locator('[type="submit"]').click();
  await dialog.getByText('E-mail ou senha do Elo incorretos.').waitFor();
  await login();await page.getByText('10 registros vêm do Elo para cá').waitFor();await shot('03-confirmar');assert.deepEqual(fake.writes,[]);
  await page.locator('#app-confirm-dialog button[value="cancel"]').click();await dialog.locator('[data-pr-cancel]').click();await page.waitForFunction(()=>!Object.keys(localStorage).some(key=>key.startsWith('teleios-elo')));
  await screen.locator('.rp-empty-state [data-pr="elo"]').click();await login();
  await page.locator('#app-confirm-dialog button[value="confirm"]').click();await page.getByText('Orações sincronizadas com o Elo.').waitFor();
  assert.equal(await dialog.count(),0);assert.deepEqual(await eloKeys(),['teleios-elo-auth','teleios-elo-sync-v1']);
  assert.ok(!await page.evaluate(()=>JSON.stringify({...localStorage,...sessionStorage}).includes('senha-de-teste')));
  await screen.locator('.pr-tabs [data-id="list"]').click();
  await fits();await shot('04-motivos');

  // O arquivo exportado leva aos mesmos registros
  await more('menu-head-','elo');await dialog.getByText('Sincronizado às').waitFor();await shot('03b-conectado');await page.setViewportSize({width:375,height:740});await shot('03c-celular');await page.setViewportSize({width:1280,height:800});
  await dialog.locator('[data-elo="unlink"]').click();await page.locator('#app-confirm-dialog button[value="confirm"]').click();await page.getByText('Elo desconectado deste aparelho.').waitFor();assert.deepEqual(await eloKeys(),[]);
  await more('menu-head-','elo');
  await dialog.locator('[type="file"]').setInputFiles({name:'x.json',mimeType:'application/json',buffer:Buffer.from('{}')});await dialog.getByText('Este arquivo não é uma exportação do Elo.').waitFor();
  await dialog.locator('[type="file"]').setInputFiles({name:'elo-backup.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(elo))});
  await page.locator('#app-confirm-dialog button[value="confirm"]').click();await page.getByText('Tudo já estava no Téleios.').waitFor();
  await more('menu-head-','elo');await login();await page.locator('#app-confirm-dialog button[value="confirm"]').click();await page.getByText('Orações sincronizadas com o Elo.').waitFor();

  // Busca sem acento e filtro
  await screen.locator('[data-pr-search]').fill('cirurgia');assert.equal(await screen.locator('.pr-reason').count(),1);await screen.locator('[data-pr-search]').fill('');
  await screen.locator('[data-pr-key="filter-starred"]').click();assert.equal(await screen.locator('.pr-reason').count(),1);await screen.locator('[data-pr-key="filter-all"]').click();

  // Sessão do dia
  await screen.locator('[data-id="today"]').click();await shot('05-hoje');await fits();
  assert.equal(await screen.locator('.pr-card').count(),3);await screen.getByText('0 de 4 orados',{exact:true}).waitFor();
  const check=screen.locator('[data-pr-key="pray-r2"]');await check.focus();await page.keyboard.press('Enter');
  await screen.getByText('1 de 4 orados',{exact:true}).waitFor();assert.equal(await page.evaluate(()=>document.activeElement.dataset.prKey),'pray-r2','o foco continua no mesmo motivo');
  await screen.locator('[data-pr-key="focus"]').click();await shot('06-foco');assert.equal(await screen.locator('.library-header').isVisible(),false);
  const step=screen.locator('.pr-step-count');assert.equal(await step.innerText(),'1/3');
  await page.keyboard.press('ArrowRight');assert.equal(await step.innerText(),'2/3');await screen.locator('[data-pr="guide-prev"]').click();
  await screen.locator('[data-pr="guide-pray"]').click();assert.equal(await step.innerText(),'2/3');await screen.locator('[data-pr="guide-next"]').click();await screen.locator('[data-pr="guide-next"]').click();
  await screen.getByText('Você chegou ao fim').waitFor();await screen.locator('[data-pr="guide-pending"]').click();assert.equal(await step.innerText(),'2/3','volta ao primeiro que faltou');
  await page.goBack();assert.ok(await screen.locator('.library-header').isVisible(),'Voltar sai da oração guiada');assert.ok(await screen.isVisible());
  await screen.locator('[data-pr="finish"]').click();await screen.getByText('Oração de hoje completa').waitFor();

  // Adicionar pela pessoa, responder, desfazer e editar
  await screen.locator('[data-pr-key="add-p2"]').click();await screen.locator('.pr-inline-add input').fill('Estudos <b>');await page.keyboard.press('Enter');await screen.getByText('Estudos <b>').waitFor();
  await page.keyboard.press('Escape');assert.equal(await screen.locator('.pr-inline-add').count(),0);
  const answers=()=>page.evaluate(()=>JSON.parse(localStorage.getItem('canvas-biblico-prayer-items-v1')).find(item=>item.id==='r4'));
  await screen.locator('[data-pr-key^="menu-reason"][data-id="r4"]').click();await page.keyboard.press('Escape');assert.equal(await screen.locator('.pr-menu').count(),0);
  await screen.locator('[data-pr-key^="menu-reason"][data-id="r4"]').click();await screen.locator('.pr-menu [data-pr="resolve"]').click();await dialog.locator('textarea').fill('Portas abertas');await dialog.locator('[type="submit"]').click();
  await page.waitForFunction(()=>JSON.parse(localStorage.getItem('canvas-biblico-prayer-items-v1')).find(item=>item.id==='r4').resolvedAt);assert.equal((await answers()).answer,'Portas abertas');await page.locator('.app-toast-action').click();
  assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem('canvas-biblico-prayer-items-v1')).find(item=>item.id==='r4').resolvedAt),'');
  await screen.locator('[data-pr="organize"]').click();await screen.locator('.pr-reason-body').click();
  await dialog.locator('[name="categoryId"]').selectOption('+');await dialog.locator('[name="newCategory"]').fill('Vizinhos');await shot('07-editar');await dialog.locator('[type="submit"]').click();
  await screen.locator('[data-pr-key="filter-all"]').click();await screen.getByRole('heading',{name:'Vizinhos'}).waitFor();
  await screen.locator('[data-id="answered"]').click();await screen.getByText('Viagem missionária').waitFor();
  await screen.locator('[data-id="history"]').click();assert.ok(await screen.locator('.pr-day-list li').count()>=3);await shot('08-historico');

  // Pessoa nova junto com o motivo, e outro em seguida
  await screen.locator('.pr-head [data-pr="new-reason"]').click();await dialog.locator('[name="title"]').fill('Mudança de casa');await dialog.locator('[name="personId"]').selectOption('+');await dialog.locator('[name="newPerson"]').fill('Clara Exemplo');
  await dialog.locator('[name="categoryId"]').selectOption({label:'Igreja'});await dialog.locator('[data-pr-again]').click();await dialog.locator('[name="title"]').fill('Novo trabalho');await page.keyboard.press('Enter');await page.waitForFunction(()=>!document.querySelector('.pr-dialog'));
  const clara=await page.evaluate(()=>{const items=JSON.parse(localStorage.getItem('canvas-biblico-prayer-items-v1')),person=items.find(item=>item.title==='Clara Exemplo');return items.filter(item=>item.personId===person.id).map(item=>item.title)});assert.deepEqual(clara,['Mudança de casa','Novo trabalho']);

  // Busca rápida, sincronização e recarga
  await page.keyboard.press('Control+k');await page.keyboard.type('otavio');await page.keyboard.press('Enter');await dialog.locator('[name="title"]').waitFor();assert.equal(await dialog.locator('[name="title"]').inputValue(),'Otávio Exemplo');await dialog.locator('[aria-label="Fechar"]').click();
  await page.waitForTimeout(1600);assert.ok(rows.some(row=>row.storage_key.includes('prayer-items')&&row.storage_key.endsWith(':r1')),'os motivos vão para a conta');
  await page.goBack();await home.waitFor({state:'visible'});
  await page.reload();await home.waitFor({state:'visible'});assert.match(await page.locator('[data-home-target="prayer"]').getAttribute('aria-label'),/orados hoje/);await shot('09-inicio');
  await page.locator('.home-screen .brand-nav-trigger').click();await shot('10-menu');await page.locator('.home-screen [data-nav-target="prayer"]').click();await screen.waitFor({state:'visible'});
  await page.locator('#prayer-screen .brand-nav-trigger').click();await page.locator('#prayer-screen [data-nav-target="books"]').click();assert.equal(await screen.isVisible(),false);assert.ok(await page.locator('#bookshelf-screen').isVisible());

  // O que muda aqui chega ao Elo sozinho, e o que muda lá aparece aqui
  await page.waitForFunction(()=>JSON.parse(localStorage.getItem('teleios-elo-sync-v1')).at);
  const until=async(test,message)=>{for(let i=0;i<60;i++){if(await test())return;await page.waitForTimeout(150)}assert.fail(message)};
  await until(()=>fake.data.items.some(item=>item.title==='Novo trabalho'),'o motivo novo vai para o Elo');assert.equal(fake.data.items.filter(item=>item.title==='Clara Exemplo').length,1);
  assert.ok(fake.data.prayer_history.some(row=>row.item_id==='r2'&&row.action==='pray'&&row.prayed_on.startsWith(month)));
  await page.goBack();await screen.waitFor({state:'visible'});await screen.locator('.pr-tabs [data-id="list"]').click();
  Object.assign(fake.find('r1'),{title:'Recuperação completa',updated_at:fake.now()});await more('menu-head-','elo');await dialog.locator('[data-elo="now"]').click();
  await until(()=>screen.getByText('Recuperação completa').count(),'a mudança do Elo aparece');eloDown=true;await dialog.locator('[data-elo="now"]').click();await dialog.getByText('Não deu para falar com o Elo agora.').waitFor();
  eloDown=false;await dialog.locator('[data-elo="now"]').click();await dialog.getByText('Sincronizado às').waitFor();await dialog.locator('[data-pr-cancel]').click();
  await page.locator('#prayer-screen .brand-nav-trigger').click();await page.locator('#prayer-screen [data-nav-target="books"]').click();

  // Celular e tema escuro
  await page.setViewportSize({width:375,height:740});await page.evaluate(()=>document.body.classList.add('dark-theme'));
  await page.goBack();await screen.waitFor({state:'visible'});
  for(const id of ['today','list','answered','history']){await screen.locator(`.pr-tabs [data-id="${id}"]`).click();await fits();await shot('12-celular-'+id)}
  await page.evaluate(()=>document.body.classList.remove('dark-theme'));await page.goBack();await home.waitFor({state:'visible'});await shot('13-celular-inicio');
  assert.deepEqual(errors,[]);console.log('PASS: oração, importação do Elo, histórico e navegação');
 }finally{await browser.close();server.closeAllConnections();server.close()}
})().catch(error=>{console.error(error);process.exitCode=1;server.close()});
