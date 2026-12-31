// Módulo de oração em Chromium, com conta e nuvem simuladas. Nomes fictícios.
const {chromium}=require('./support/browser.cjs');
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const http=require('node:http');
const path=require('node:path');
const root=path.resolve(__dirname,'..'),shots=process.env.SHOTS;
const mime={'.js':'text/javascript','.css':'text/css','.html':'text/html','.png':'image/png','.jpg':'image/jpeg','.woff2':'font/woff2','.svg':'image/svg+xml'};
const server=http.createServer(async(req,res)=>{try{const name=decodeURIComponent(new URL(req.url,'http://local.test').pathname),file=path.resolve(root,'.'+(name==='/'?'/index.html':name));if(!file.startsWith(root+path.sep))throw new Error();const body=await fs.readFile(file);res.setHeader('Content-Type',mime[path.extname(file)]||'application/octet-stream');res.end(body)}catch{res.writeHead(404);res.end()}});
const month=new Date().toISOString().slice(0,7);
const at='2026-01-01T00:00:00Z',categories=[{id:'c1',name:'Família',updatedAt:at},{id:'c2',name:'Igreja',updatedAt:at}];
const reason=(id,title,categoryId,extra={})=>({id,kind:'reason',title,categoryId,personId:'',notes:'',dueDate:'',starred:false,cycleDone:false,prayedAt:'',resolvedAt:'',updatedAt:at,...extra}),person=(id,title,categoryId)=>({id,kind:'person',title,categoryId,updatedAt:at});
const items=[person('p1','Marina Exemplo','c1'),reason('r1','Recuperação da cirurgia','c1',{personId:'p1',starred:true,notes:'Consulta de retorno marcada para o mês que vem.'}),reason('r2','Paciência com os filhos','c1',{personId:'p1'}),person('p2','Otávio Exemplo','c2'),reason('r3','Novo emprego','c2',{personId:'p2',dueDate:month+'-28'}),reason('r4','Construção do templo','c2'),reason('r5','Viagem missionária','c2',{resolvedAt:'2026-02-01T00:00:00Z'}),reason('r6','Anotar o pedido do vizinho','')];
const seed={'canvas-biblico-prayer-items-v1':items,'canvas-biblico-prayer-categories-v1':categories,'canvas-biblico-prayer-history-v1':{[month]:[{d:month+'-01',a:'pray',i:'r2',t:'Paciência com os filhos',p:'Marina Exemplo'}]}};
(async()=>{
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 const base='http://127.0.0.1:'+server.address().port;
 const browser=await chromium.launch(process.env.CHROME_PATH?{executablePath:process.env.CHROME_PATH}:{});
 try{
  const context=await browser.newContext({serviceWorkers:'block',locale:'pt-BR',viewport:{width:1280,height:800},deviceScaleFactor:shots?2:1});
  let rows=[];
  await context.route('**/*',route=>{
   const request=route.request(),url=request.url();if(url.startsWith(base))return route.continue();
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
  await page.locator('[data-home-target="prayer"]').click();await screen.waitFor({state:'visible'});assert.deepEqual((await screen.locator('.pr-tabs button').allInnerTexts()).slice(0,2),['Motivos','Hoje'],'o mural vem primeiro');await shot('01-vazio');

  // A tela vazia convida a criar; depois entram os dados fictícios
  const dialog=page.locator('.pr-dialog');
  await screen.locator('.rp-empty-state [data-pr="new-person"]').click();await dialog.locator('[aria-label="Fechar"]').click();
  await page.evaluate(seed=>{for(const [key,value] of Object.entries(seed))localStorage.setItem(key,JSON.stringify(value))},seed);
  await screen.locator('.pr-tabs [data-id="list"]').click();
  await screen.locator('[data-pr-key="menu-head-"]').click();assert.equal(await screen.locator('.pr-menu').getByText('Elo').count(),0);await page.keyboard.press('Escape');
  await fits();await shot('04-motivos');
  // Uma pasta por categoria. Pessoa sem motivo conta como um motivo, no total e na pasta
  const total=()=>screen.locator('[data-pr-key="tab-list"] span').innerText(),folder=id=>screen.locator(`[data-pr-key="folder-${id}"]`),inFolder=id=>folder(id).locator('.pr-when').innerText().then(text=>text.replace(/\u00a0/g,' ')),back=()=>folder('back').click(),again=()=>screen.locator('.pr-tabs [data-id="list"]').click();
  assert.deepEqual(await screen.locator('.pr-folder .env-name').allInnerTexts(),['Todos os dias','Família','Igreja','Sem categoria']);assert.equal(await screen.locator('.pr-reason').count(),0);
  assert.deepEqual([await total(),await inFolder('c1'),await inFolder('c2')],['5','1 pessoa · 2 motivos','1 pessoa · 2 motivos']);
  await page.evaluate(()=>{const key='canvas-biblico-prayer-items-v1',items=JSON.parse(localStorage.getItem(key));items.push({id:'p3',kind:'person',title:'Sem Motivo',categoryId:'c1'});localStorage.setItem(key,JSON.stringify(items))});
  await again();assert.deepEqual([await total(),await inFolder('c1')],['6','2 pessoas · 3 motivos']);
  await page.evaluate(()=>{const key='canvas-biblico-prayer-items-v1',items=JSON.parse(localStorage.getItem(key));localStorage.setItem(key,JSON.stringify(items.filter(item=>item.id!=='p3')))});await again();

  // Dentro da pasta, os cartões; sair pelo botão, pelo Voltar e pela aba
  const place=item=>page.waitForFunction(item=>(history.state.teleios.item||'')===item,item);
  await folder('c2').click();await screen.getByRole('heading',{name:'Igreja'}).waitFor();assert.equal(await screen.locator('.pr-card').count(),2);assert.equal(await page.evaluate(()=>document.activeElement.dataset.prKey),'folder-back');await shot('04-pasta');await place('folder:c2');
  await back();await place('');assert.equal(await page.evaluate(()=>document.activeElement.dataset.prKey),'folder-c2');
  await page.goForward();await screen.getByRole('heading',{name:'Igreja'}).waitFor();await page.goBack();await folder('c1').waitFor();assert.ok(await screen.isVisible());
  await folder('c1').click();await place('folder:c1');await again();await place('');await folder('c1').waitFor();

  // Todas as linhas têm as mesmas colunas, com a mesma largura, nas pastas e nos cartões
  await page.evaluate(()=>{const key='canvas-biblico-prayer-items-v1',items=JSON.parse(localStorage.getItem(key));for(let i=0;i<5;i++)items.push({id:'x'+i,kind:'reason',title:'Motivo '+i,categoryId:'c2',personId:''});localStorage.setItem(key,JSON.stringify(items))});await again();await folder('c2').click();
  const columns=()=>page.evaluate(()=>{const rows={};for(const card of document.querySelector('#prayer-screen .pr-grid').children){const box=card.getBoundingClientRect();(rows[Math.round(box.top)]||=[]).push([Math.round(box.left),Math.round(box.width)].join())}const list=Object.values(rows);return {count:list[0].length,aligned:list.every(row=>row.every((cell,index)=>cell===list[0][index]))}});
  for(const [width,count] of [[1280,3],[820,2],[375,1]]){await page.setViewportSize({width,height:800});await page.waitForTimeout(100);assert.deepEqual(await columns(),{count,aligned:true},'colunas em '+width);await fits()}
  await page.setViewportSize({width:1280,height:800});
  await page.evaluate(()=>{const key='canvas-biblico-prayer-items-v1',items=JSON.parse(localStorage.getItem(key));localStorage.setItem(key,JSON.stringify(items.filter(item=>!item.id.startsWith('x'))))});await again();

  // Cada categoria tem o próprio envelope, e os cartões dela seguem a mesma aparência
  const stage=page.locator('.pr-dialog'),category=id=>page.evaluate(id=>JSON.parse(localStorage.getItem('canvas-biblico-prayer-categories-v1')).find(item=>item.id===id),id),radio=(group,value)=>stage.locator(`input[name="${group}"][value="${value}"]`).check({force:true});
  await screen.locator('[data-pr-key="menu-category-c2"]').click();await screen.locator('.pr-menu [data-pr="edit-category"]').click();await stage.locator('[type="submit"]').click();assert.equal((await category('c2')).look,undefined,'sem mudar nada, segue a aparência automática');
  await screen.locator('[data-pr-key="menu-category-c2"]').click();await screen.locator('.pr-menu [data-pr="edit-category"]').click();await radio('paper','aereo');await radio('color','7');await radio('seal','chama');await radio('fastener','percevejo');await radio('fastenerColor','azul');assert.equal(await stage.locator('.env-preview .env.is-aereo[data-color="7"] .env-percevejo[data-fastener="azul"]').count(),1,'a prévia acompanha');await shot('04-envelope');await stage.locator('[type="submit"]').click();
  assert.deepEqual((await category('c2')).look,{color:7,paper:'aereo',fastener:'percevejo',fastenerColor:'azul',seal:'chama'});assert.equal(await folder('c2').locator('.env.is-aereo .env-seal').count(),1);
  await folder('c2').click();assert.equal(await screen.locator('.pr-note.is-aereo[data-color="7"] > .env-percevejo').count(),2);await back();
  await screen.locator('.pr-folder-new').click();await stage.locator('[name="name"]').fill('Igreja');await stage.locator('[type="submit"]').click();await stage.getByText('Já existe uma categoria com esse nome.').waitFor();await stage.locator('[name="name"]').fill('Missões');assert.equal(await stage.locator('[name="seal"]:checked').getAttribute('value'),'globo','o nome sugere o selo');await stage.locator('[type="submit"]').click();await screen.locator('.pr-folder').getByText('Missões',{exact:true}).waitFor();
  await page.evaluate(()=>{const key='canvas-biblico-prayer-categories-v1';localStorage.setItem(key,JSON.stringify(JSON.parse(localStorage.getItem(key)).filter(item=>item.name!=='Missões')))});
  await screen.locator('[data-pr-key="wall-feltro"]').click();assert.equal(await screen.locator('.pr-wall').getAttribute('data-wall'),'feltro');await screen.locator('[data-pr-key="wall-cortica"]').click();
  for(const width of [360,700,1280]){await page.setViewportSize({width,height:800});await fits()}

  // Busca sem acento e filtro
  await screen.locator('[data-pr-search]').fill('cirurgia');assert.equal(await screen.locator('.pr-reason').count(),1);assert.deepEqual(await screen.locator('.pr-section h2').allInnerTexts(),['Família'],'a busca mostra o envelope');await screen.locator('[data-pr-search]').fill('');
  await folder('starred').click();assert.equal(await screen.locator('.pr-reason').count(),1);await back();
  await folder('c2').click();await screen.locator('[data-pr-search]').fill('cirurgia');assert.equal(await screen.locator('.pr-reason').count(),0,'no envelope, a busca fica nele');await back();await folder('c1').click();

  // Na lista o círculo marca a resposta, com Desfazer; a oração fica no menu
  const stored=id=>page.evaluate(id=>JSON.parse(localStorage.getItem('canvas-biblico-prayer-items-v1')).find(item=>item.id===id),id);
  await screen.locator('[data-pr-key="answer-r2"]').click();assert.ok((await stored('r2')).resolvedAt);assert.ok(!(await stored('r2')).cycleDone,'responder não marca como orado');assert.equal(await screen.locator('[data-pr-key="answer-r2"]').count(),0);
  await page.locator('.app-toast-action').click();assert.equal((await stored('r2')).resolvedAt,'');
  await screen.locator('[data-pr-key="menu-reason-list-r2"]').click();await screen.locator('.pr-menu [data-pr="pray"]').click();assert.ok((await stored('r2')).cycleDone);await screen.getByText('Orado hoje').waitFor();
  await screen.locator('[data-pr-key="menu-reason-list-r2"]').click();await screen.locator('.pr-menu [data-pr="pray"]').click();assert.ok(!(await stored('r2')).cycleDone);

  // Cartões da mesma linha com a mesma altura, e "ver mais" só na anotação cortada
  assert.ok(await page.evaluate(()=>[...document.querySelectorAll('.pr-grid')].every(grid=>{const rows={};for(const card of grid.children){const box=card.getBoundingClientRect();(rows[Math.round(box.top)]||=new Set()).add(Math.round(box.height))}return Object.values(rows).every(set=>set.size===1)})));
  const more1=screen.locator('[data-pr-key="more-r1"]');assert.equal(await more1.isVisible(),false);
  await page.evaluate(()=>{const key='canvas-biblico-prayer-items-v1',items=JSON.parse(localStorage.getItem(key));items.find(item=>item.id==='r1').notes='Primeira linha\n\nSegunda linha\nTerceira linha\nÚltima linha';localStorage.setItem(key,JSON.stringify(items))});
  await again();await folder('c1').click();await more1.click();assert.equal(await more1.innerText(),'Ver menos');assert.equal(await page.evaluate(()=>document.activeElement.dataset.prKey),'more-r1');
  assert.ok(await page.evaluate(()=>{const notes=document.querySelector('.pr-notes[data-id="r1"]');return notes.scrollHeight<=notes.clientHeight+1&&notes.textContent.includes('Última linha')}));await more1.click();assert.equal(await more1.innerText(),'Ver mais');

  // Sessão do dia
  // Na primeira vez, pergunta quantos pedidos e de onde; sem escolher, nada muda
  const choice=screen.locator('.pr-choice'),pick=name=>choice.getByRole('button',{name,exact:true}).click(),saved=()=>page.evaluate(()=>JSON.parse(localStorage.getItem('canvas-biblico-prayer-session-v1')||'{}')),startNote=screen.locator('.pr-start-note span');
  await screen.locator('.pr-tabs [data-id="today"]').click();await choice.waitFor();await shot('05-escolha');await fits();assert.equal(await screen.locator('.pr-card').count(),0);
  await screen.locator('.pr-tabs [data-id="answered"]').click();await screen.locator('.pr-tabs [data-id="today"]').click();await choice.waitFor();assert.ok(!(await saved()).configured,'sair sem responder pergunta de novo');
  await screen.locator('[data-pr-key="choice-mode-people"]').click();assert.equal(await page.evaluate(()=>document.activeElement.dataset.prKey),'choice-mode-people');
  await screen.locator('[data-pr="choice-save"]').click();await page.getByText('Escolha pelo menos uma pessoa.').waitFor();
  await pick('Marina Exemplo');await shot('05-escolha-pessoas');await screen.locator('[data-pr="choice-save"]').click();
  await screen.getByText('Hoje: Marina Exemplo').waitFor();assert.equal(await screen.locator('.pr-card').count(),1);
  await screen.locator('[data-pr-key="menu-head-"]').click();assert.equal(await screen.locator('.pr-menu [data-pr="shuffle"]').count(),0);await page.keyboard.press('Escape');
  // No dia seguinte pergunta de novo, com quem já foi orado marcado
  await screen.locator('[data-pr="finish"]').click();await screen.getByText('Oração de hoje completa').waitFor();
  const yesterday=()=>page.evaluate(()=>{const day=new Date(Date.now()-864e5),key='canvas-biblico-prayer-session-v1',items='canvas-biblico-prayer-items-v1';localStorage.setItem(key,JSON.stringify({...JSON.parse(localStorage.getItem(key)),pickedOn:'2026-01-01'}));localStorage.setItem(items,JSON.stringify(JSON.parse(localStorage.getItem(items)).map(item=>item.prayedAt?{...item,prayedAt:day.toISOString()}:item)))});
  await yesterday();await screen.locator('.pr-tabs [data-id="today"]').click();await screen.getByRole('heading',{name:'Por quem você quer orar hoje?'}).waitFor();await shot('05-dia-seguinte');await page.setViewportSize({width:360,height:740});await fits();await page.setViewportSize({width:1280,height:800});
  assert.deepEqual(await choice.locator('.pr-pick strong').allInnerTexts(),['Otávio Exemplo','Marina Exemplo']);assert.equal(await choice.locator('[data-prayed]').getAttribute('aria-label'),'Marina Exemplo, já lembrada em oração');assert.equal(await choice.locator('[aria-pressed="true"]').count(),0,'nada vem escolhido');
  await screen.locator('[data-pr="choice-full"]').click();await screen.locator('[data-pr-key="choice-mode-categories"]').click();await pick('Igreja');await shot('05-escolha-categorias');await screen.locator('[data-pr="choice-save"]').click();
  assert.equal(await startNote.innerText(),'Hoje: Igreja');assert.equal(await screen.locator('.pr-card').count(),3,'as duas da igreja e a que tem motivo diário');
  await screen.locator('[data-pr-key="choose"]').click();await screen.locator('[data-pr-key="choice-mode-random"]').click();await screen.locator('[data-pr="choice-cancel"]').click();assert.equal((await saved()).mode,'categories','cancelar mantém a escolha');
  await screen.locator('[data-pr-key="choose"]').click();await choice.locator('[data-pr="reset"]').click();await page.locator('#app-confirm-dialog [value="confirm"]').click();await choice.locator('[data-prayed]').waitFor({state:'detached'});await screen.locator('[data-pr="choice-cancel"]').click();
  await screen.locator('[data-pr-key="choose"]').click();await screen.locator('[data-pr-key="choice-mode-random"]').click();await pick('5');await screen.locator('[data-pr="choice-save"]').click();
  assert.equal(await startNote.innerText(),'5 pedidos por dia, sorteados entre todos');await shot('05-hoje');await fits();assert.equal(await screen.getByText(/\d+ de \d+ orados/).count(),0);
  assert.equal(await screen.locator('.pr-card').count(),3);const count=async done=>assert.equal(await screen.locator('.pr-check.is-done').count(),done);await count(0);
  const check=screen.locator('[data-pr-key="pray-r2"]');await check.focus();await page.keyboard.press('Enter');
  await count(1);assert.equal(await page.evaluate(()=>document.activeElement.dataset.prKey),'pray-r2','o foco continua no mesmo motivo');
  await screen.locator('[data-pr-key="focus"]').click();await shot('06-foco');assert.equal(await screen.locator('.library-header').isVisible(),false);
  const step=screen.locator('.pr-step-count');assert.equal(await step.innerText(),'1/3');
  // Como nos stories: toque à direita avança, à esquerda volta, e arrastar também funciona
  const tap=async at=>{const {width,height}=page.viewportSize();await page.mouse.click(width*at,height*.8)},drag=async(from,to)=>{const {width,height}=page.viewportSize();await page.mouse.move(width*from,height*.5);await page.mouse.down();await page.mouse.move(width*to,height*.5,{steps:4});await page.mouse.up()};
  await screen.getByText('Toque à direita para avançar').waitFor();await tap(.1);assert.equal(await step.innerText(),'1/3','no primeiro, a esquerda não faz nada');
  await page.keyboard.press('ArrowRight');assert.equal(await step.innerText(),'2/3');assert.equal(await screen.locator('.pr-guide-hint').count(),0,'a dica some depois do primeiro passo');
  await tap(.1);assert.equal(await step.innerText(),'1/3');await tap(.9);assert.equal(await step.innerText(),'2/3');
  await drag(.4,.8);assert.equal(await step.innerText(),'1/3');await drag(.8,.4);assert.equal(await step.innerText(),'2/3','arrastar avança um só passo');await drag(.1,.3);assert.equal(await step.innerText(),'1/3');
  assert.equal(await screen.locator('.pr-guide [data-pr="pray"], .pr-guide .pr-check').count(),0,'a oração guiada não marca como orado nem como respondida');
  await page.evaluate(()=>document.body.classList.add('dark-theme'));await page.mouse.move(900,500);await page.waitForTimeout(300);assert.equal(await screen.locator('.pr-zone.is-next').evaluate(zone=>getComputedStyle(zone).backgroundColor),'rgba(0, 0, 0, 0)','a área de toque não aparece sobre o texto');await page.evaluate(()=>document.body.classList.remove('dark-theme'));
  for(const count of ['1/3','2/3','3/3']){assert.equal(await step.innerText(),count);await shot('06-passo-'+count[0]);await tap(.6)}
  await screen.getByText('Você chegou ao fim').waitFor();await shot('06-fim');await tap(.1);assert.equal(await step.innerText(),'3/3','do fim também se volta');await tap(.9);
  await page.goBack();assert.ok(await screen.locator('.library-header').isVisible(),'Voltar sai da oração guiada');assert.ok(await screen.isVisible());
  await count(1);
  await screen.locator('[data-pr-key="focus"]').click();while(await step.innerText())await tap(.9);
  await screen.locator('[data-pr="guide-finish"]').click();await screen.getByText('Oração de hoje completa').waitFor();assert.ok(await screen.locator('.library-header').isVisible());assert.ok((await stored('r3')).cycleDone);
  await page.locator('.app-toast-action').click();await count(1);
  await screen.locator('[data-pr="finish"]').click();await screen.getByText('Oração de hoje completa').waitFor();

  const done=screen.locator('[data-pr-key="done"]');
  // Um cartão completo espera um instante e se recolhe; desmarcar traz de volta
  await page.locator('.app-toast-action').click();await screen.locator('[data-pr-key="pray-r3"]').click();await done.waitFor();assert.equal(await screen.locator('[data-pr-key="pray-r3"]').count(),0);
  await done.click();await screen.locator('.pr-done [data-pr-key="pray-r3"]').click();assert.equal(await done.count(),0);assert.equal(await screen.locator('.pr-card').count(),3);await screen.locator('[data-pr="finish"]').click();

  // Adicionar pela pessoa, responder, desfazer e editar
  // Quem já foi orado fica recolhido e abre com um toque
  assert.equal(await screen.locator('.pr-card').count(),0);assert.equal(await done.getAttribute('aria-expanded'),'false');await done.click();assert.equal(await screen.locator('.pr-done .pr-card').count(),3);
  await screen.locator('[data-pr-key="add-p2"]').click();await screen.locator('.pr-inline-add input').fill('Estudos <b>');await page.keyboard.press('Enter');await screen.getByText('Estudos <b>').waitFor();
  await page.keyboard.press('Escape');assert.equal(await screen.locator('.pr-inline-add').count(),0);
  const answers=()=>page.evaluate(()=>JSON.parse(localStorage.getItem('canvas-biblico-prayer-items-v1')).find(item=>item.id==='r4'));
  await screen.locator('[data-pr-key^="menu-reason"][data-id="r4"]').click();await page.keyboard.press('Escape');assert.equal(await screen.locator('.pr-menu').count(),0);
  await screen.locator('[data-pr-key^="menu-reason"][data-id="r4"]').click();await screen.locator('.pr-menu [data-pr="resolve"]').click();await dialog.locator('.md-surface').fill('Portas abertas');await dialog.locator('[type="submit"]').click();
  await page.waitForFunction(()=>JSON.parse(localStorage.getItem('canvas-biblico-prayer-items-v1')).find(item=>item.id==='r4').resolvedAt);assert.equal((await answers()).answer,'Portas abertas');await page.locator('.app-toast-action').click();
  assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem('canvas-biblico-prayer-items-v1')).find(item=>item.id==='r4').resolvedAt),'');
  await screen.locator('[data-pr="organize"]').click();await screen.getByRole('heading',{name:'Sem categoria'}).waitFor();await screen.locator('.pr-reason-body').click();
  await dialog.locator('[name="categoryId"]').selectOption('+');await dialog.locator('[name="newCategory"]').fill('Vizinhos');await shot('07-editar');await dialog.locator('[type="submit"]').click();
  await screen.locator('.pr-folder').getByText('Vizinhos',{exact:true}).waitFor();assert.equal(await folder('none').count(),0,'o envelope vazio some');
  await screen.locator('[data-id="answered"]').click();await screen.getByText('Viagem missionária').waitFor();
  await screen.locator('[data-id="history"]').click();assert.ok(await screen.locator('.pr-day-list li').count()>=3);await shot('08-historico');

  // Pessoa nova junto com o motivo, e outro em seguida
  await screen.locator('.pr-head [data-pr="new-reason"]').click();await dialog.locator('[name="title"]').fill('Mudança de casa');await dialog.locator('[name="personId"]').selectOption('+');await dialog.locator('[name="newPerson"]').fill('Clara Exemplo');
  await dialog.locator('[name="categoryId"]').selectOption({label:'Igreja'});await dialog.locator('[data-pr-again]').click();await dialog.locator('[name="title"]').fill('Novo trabalho');await page.keyboard.press('Enter');await page.waitForFunction(()=>!document.querySelector('.pr-dialog'));
  const clara=await page.evaluate(()=>{const items=JSON.parse(localStorage.getItem('canvas-biblico-prayer-items-v1')),person=items.find(item=>item.title==='Clara Exemplo');return items.filter(item=>item.personId===person.id).map(item=>item.title)});assert.deepEqual(clara,['Mudança de casa','Novo trabalho']);

  // Busca rápida, sincronização e recarga
  await page.keyboard.press('Control+k');await page.keyboard.type('otavio');await page.keyboard.press('Enter');await dialog.locator('[name="title"]').waitFor();assert.equal(await dialog.locator('[name="title"]').inputValue(),'Otávio Exemplo');await dialog.locator('[aria-label="Fechar"]').click();
  await page.waitForTimeout(1600);assert.ok(rows.some(row=>row.storage_key.includes('prayer-items')&&row.storage_key.endsWith(':r1')),'os motivos vão para a conta');
  await place('folder:c2');await page.goBack();await place('');await page.goBack();await home.waitFor({state:'visible'});
  await page.reload();await home.waitFor({state:'visible'});assert.match(await page.locator('[data-home-target="prayer"]').getAttribute('aria-label'),/Oração de hoje completa|Motivos de hoje para orar/);await shot('09-inicio');
  await page.locator('.home-screen .brand-nav-trigger').click();await shot('10-menu');await page.locator('.home-screen [data-nav-target="prayer"]').click();await screen.waitFor({state:'visible'});
  await page.locator('#prayer-screen .brand-nav-trigger').click();await page.locator('#prayer-screen [data-nav-target="books"]').click();assert.equal(await screen.isVisible(),false);assert.ok(await page.locator('#bookshelf-screen').isVisible());

  // Celular e tema escuro
  await page.setViewportSize({width:375,height:740});await page.evaluate(()=>document.body.classList.add('dark-theme'));
  await page.goBack();await screen.waitFor({state:'visible'});
  assert.ok(await screen.locator('#prayer-title').evaluate(title=>title.getBoundingClientRect().width>40),'o título aparece no celular');
  for(const id of ['today','list','answered','history']){await screen.locator(`.pr-tabs [data-id="${id}"]`).click();await fits();await shot('12-celular-'+id)}
  await screen.locator('.pr-tabs [data-id="list"]').click();await folder('c2').click();await fits();await shot('12-celular-pasta');await back();await screen.locator('.pr-tabs [data-id="today"]').click();await screen.locator('[data-pr-key="choose"]').click();await fits();await shot('12-celular-escolha');await screen.locator('.pr-tabs [data-id="history"]').click();
  await page.evaluate(()=>document.body.classList.remove('dark-theme'));await page.goBack();await home.waitFor({state:'visible'});await shot('13-celular-inicio');
  // No celular, o broto abre o seletor e só no segundo toque leva ao início
  await page.locator('[data-home-target="prayer"]').click();await screen.waitFor({state:'visible'});
  const sprout=screen.locator('.brand-nav-trigger .library-brand-icon'),opened=()=>screen.locator('.brand-nav-wrap.is-open').count();
  await sprout.click();assert.equal(await opened(),1);assert.ok(await screen.isVisible());await page.waitForTimeout(500);await sprout.click();await home.waitFor({state:'visible'});
  // Leitor: ferramentas, zoom e capítulos sem um botão sobre o outro
  await page.locator('[data-home-target="bible"]').click();await page.locator('#stage-bible-pane .bible-zoom-statusbar').waitFor();await page.keyboard.press('Escape');
  const parts=await page.evaluate(()=>['[data-bible-nav="prev"]','.scripture-quick-tools','[data-bible-zoom-step="-10"]','[data-bible-zoom-step="10"]','[data-bible-nav="next"]'].map(name=>{const box=document.querySelector('#stage-bible-pane '+name).getBoundingClientRect();return [box.left,box.right]}));
  parts.forEach(([left],index)=>assert.ok(!index||left>=parts[index-1][1]-.5,'botões do leitor não se sobrepõem'));
  assert.deepEqual(errors,[]);console.log('PASS: oração, oração guiada, histórico e navegação');
 }finally{await browser.close();server.closeAllConnections();server.close()}
})().catch(error=>{console.error(error);process.exitCode=1;server.close()});
