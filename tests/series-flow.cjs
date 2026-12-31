// Séries e aulas em Chromium, com conta e nuvem simuladas.
const {chromium}=require('./support/browser.cjs');
const {installBible}=require('./support/install-bible.cjs');
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const http=require('node:http');
const path=require('node:path');
const root=path.resolve(__dirname,'..');
const mime={'.js':'text/javascript','.css':'text/css','.html':'text/html','.png':'image/png','.jpg':'image/jpeg','.woff2':'font/woff2','.svg':'image/svg+xml'};
const server=http.createServer(async(req,res)=>{try{const name=decodeURIComponent(new URL(req.url,'http://local.test').pathname),file=path.resolve(root,'.'+(name==='/'?'/index.html':name));if(!file.startsWith(root+path.sep))throw new Error();const body=await fs.readFile(file);res.setHeader('Content-Type',mime[path.extname(file)]||'application/octet-stream');res.end(body)}catch{res.writeHead(404);res.end()}});
const LIB='canvas-biblico-sermon-library-v1';
(async()=>{
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 const base='http://127.0.0.1:'+server.address().port;
 const browser=await chromium.launch({executablePath:process.env.CHROME_PATH||'/usr/bin/chromium'});
 try{
  const context=await browser.newContext({serviceWorkers:'block',locale:'pt-BR',viewport:{width:1280,height:800}});
  const sermon=(id,title,date)=>({id,title,updatedAt:'2026-01-01T00:00:00Z',data:{sermonTitle:title,form_dataPregacao:date}});
  const sermons=[sermon('s1','Andar na luz','2026-02-08'),sermon('s2','O advogado','2026-02-01'),sermon('s3','Avulso','')];
  let rows=[{storage_key:LIB,value:JSON.stringify(sermons)}];
  await context.route('**/*',route=>{
   const url=route.request().url();if(url.startsWith(base))return route.continue();
   if(url.includes('/rest/v1/')){if(route.request().method()==='GET')return route.fulfill({json:rows});for(const row of [].concat(route.request().postDataJSON()||[]))rows=[...rows.filter(item=>item.storage_key!==row.storage_key),row];return route.fulfill({json:[]})}
   if(url.includes('/auth/v1/user'))return route.fulfill({json:{id:'test-user',email:'test@example.invalid'}});
   return route.abort();
  });
  await context.addInitScript(({key,value})=>{if(sessionStorage.seeded)return;sessionStorage.seeded='1';const token=btoa('{"alg":"none"}')+'.'+btoa(JSON.stringify({sub:'test-user',exp:4102444800}))+'.test';localStorage.setItem('sb-jddepijzyaiufsaaazxn-auth-token',JSON.stringify({access_token:token,refresh_token:'test',expires_at:4102444800,expires_in:999999,token_type:'bearer',user:{id:'test-user',email:'test@example.invalid'}}));localStorage.setItem(key,value)},{key:LIB,value:JSON.stringify(sermons)});
  const page=await context.newPage(),errors=[];page.setDefaultTimeout(5000);page.on('pageerror',error=>errors.push(error.message));
  await page.goto(base+'/');
  const home=page.locator('#home-screen'),library=page.locator('#sermon-library-screen');
  await home.waitFor({state:'visible'});await page.waitForFunction(()=>history.state?.teleios?.screen==='home');
  const read=()=>page.evaluate(key=>Object.fromEntries(JSON.parse(localStorage.getItem(key)).map(item=>[item.title,item])),LIB);
  const names=()=>page.locator('.series-records .library-row-title-text').allTextContents();
  const rowMenu=async(title,action)=>{await page.getByRole('button',{name:'Opções para '+title}).click();await page.getByRole('button',{name:action,exact:true}).click()};
  const seriesMenu=async action=>{await page.getByRole('button',{name:'Opções da série Cartas de João'}).click();await page.getByRole('button',{name:action,exact:true}).click()};
  const tabs=()=>page.locator('.sermon-step:visible').allTextContents();

  await page.locator('[data-home-target="sermons"]').click();await library.waitFor({state:'visible'});
  // O diagrama aberto no sermão não pode aparecer na aula.
  await page.locator('[data-open-sermon="s3"]').click();await page.locator('[data-workspace-tab="diagram"]').click();
  await page.goBack();await library.waitFor({state:'visible'});

  await page.locator('[data-library-view="series"]').click();await page.getByRole('button',{name:'Criar primeira série'}).click();
  await page.locator('#app-prompt-input').fill('Cartas de João');await page.keyboard.press('Enter');
  await page.getByText('Esta série ainda está vazia.').waitFor();await page.locator('.series-empty').getByRole('button',{name:'Adicionar sermões'}).click();
  await page.locator('#library-series-dialog input[value="s1"]').check();await page.locator('#library-series-dialog input[value="s2"]').check();
  await page.getByRole('button',{name:'Adicionar (2)'}).click();
  const sequence=page.locator('.series-sequence li'),order=()=>sequence.locator('strong').allTextContents(),save=()=>page.getByRole('button',{name:'Salvar',exact:true}).click();
  assert.deepEqual(await order(),['Andar na luz','O advogado'],'a sequência abre depois de adicionar');
  await page.getByRole('button',{name:'Ordenar por data'}).click();assert.deepEqual(await order(),['O advogado','Andar na luz']);
  await page.getByRole('button',{name:'Subir Andar na luz'}).click();await save();
  assert.deepEqual(await names(),['Andar na luz','O advogado']);
  await page.getByRole('button',{name:'Definir a sequência da série Cartas de João'}).click();
  const from=await sequence.nth(1).locator('.series-sequence-handle').boundingBox(),to=await sequence.first().boundingBox();
  await page.mouse.move(from.x+8,from.y+15);await page.mouse.down();await page.mouse.move(from.x+8,to.y+20,{steps:4});await page.mouse.move(from.x+8,to.y+4);
  const ghost=page.locator('.bs-drag-ghost'),ghostBox=await ghost.boundingBox();
  assert.match(await ghost.textContent(),/1O advogado/,'o fantasma mostra o item e a posição nova');assert.ok(Math.abs(ghostBox.y+ghostBox.height/2-to.y-4)<20,'o fantasma segue o ponteiro');
  await page.mouse.up();await ghost.waitFor({state:'detached'});
  assert.deepEqual(await order(),['O advogado','Andar na luz'],'arrastar muda a ordem');await save();
  assert.deepEqual(await names(),['O advogado','Andar na luz']);
  await rowMenu('Andar na luz','Mover para cima');assert.deepEqual(await names(),['Andar na luz','O advogado']);
  await page.locator('[data-library-view="table"]').click();await page.getByText('Cartas de João · 1 de 2').waitFor();

  // Pastas: subpasta, arrastar para dentro e para fora, e criar já dentro da pasta aberta.
  const drag=async(source,target,part=0.5)=>{const a=await source.boundingBox(),b=await target.boundingBox();await page.mouse.move(a.x+a.width/2,a.y+a.height/2);await page.mouse.down();await page.mouse.move(b.x+20,b.y+b.height*part,{steps:8});await page.waitForTimeout(60);await page.mouse.up();await page.locator('.bs-drag-ghost').waitFor({state:'detached'})};
  const row=title=>page.locator('.series-item',{hasText:title}),folders=()=>page.locator('.series-folder strong').allTextContents(),path=()=>page.locator('.series-path strong').textContent();
  const newFolder=async name=>{await page.locator('.library-new-series').click();await page.locator('#app-prompt-input').fill(name);await page.keyboard.press('Enter');await page.locator('.series-path strong',{hasText:name}).waitFor()};
  await page.locator('[data-library-view="series"]').click();assert.equal(await path(),'Cartas de João','a pasta continua aberta');
  await drag(row('O advogado'),row('Andar na luz'),0.1);assert.deepEqual(await names(),['O advogado','Andar na luz'],'arrastar pela linha muda a ordem sem abrir o item');
  await page.getByRole('button',{name:'Mover O advogado.'}).press('ArrowDown');assert.deepEqual(await names(),['Andar na luz','O advogado']);
  await newFolder('Primeira');await page.locator('[data-series-up]').click();await page.waitForTimeout(150);const pages=await page.evaluate(()=>history.state.index);await newFolder('Segunda');await page.waitForFunction(from=>history.state.index>from,pages);await page.goBack();
  assert.equal(await path(),'Cartas de João','voltar sobe uma pasta');assert.deepEqual(await folders(),['Primeira','Segunda']);
  await drag(row('Segunda'),row('Primeira'),0.1);assert.deepEqual(await folders(),['Segunda','Primeira'],'a borda troca a ordem');
  await drag(row('O advogado'),row('Primeira'));assert.deepEqual(await names(),['Andar na luz'],'entra na pasta');
  await page.locator('#app-toast').getByRole('button',{name:'Desfazer'}).click();assert.deepEqual(await names(),['Andar na luz','O advogado']);
  await drag(row('O advogado'),row('Primeira'));await drag(row('Segunda'),row('Primeira'));assert.deepEqual(await folders(),['Primeira'],'pasta dentro de pasta');
  await page.locator('[data-series-open]',{hasText:'Primeira'}).click();assert.deepEqual(await folders(),['Segunda']);
  await page.locator('#create-sermon').click();assert.equal((await page.locator('#app-prompt-dialog select option:checked').textContent()).trim(),'Primeira');
  await installBible(page);
  await page.locator('#app-prompt-input').fill('Novo na pasta');await page.keyboard.press('Enter');await page.locator('#pulpit-sermon-title').waitFor({state:'visible'});
  await page.locator('#passage-picker-dialog').waitFor({state:'visible'});await page.goBack();await page.locator('#passage-picker-dialog').waitFor({state:'hidden'});await page.goBack();await library.waitFor({state:'visible'});assert.deepEqual(await names(),['O advogado','Novo na pasta'],'nasce na pasta aberta');
  await page.locator('#sermon-library-search').fill('segunda');await page.locator('.series-folder',{hasText:'Cartas de João › Primeira › Segunda'}).waitFor();await page.locator('#sermon-library-search').fill('');
  await drag(row('O advogado'),page.locator('.series-path button',{hasText:'Cartas'}));await drag(row('Novo na pasta'),page.locator('.series-path button',{hasText:'Séries'}));
  await page.locator('[data-series-up]').click();assert.deepEqual(await names(),['Andar na luz','O advogado'],'o caminho recebe o que sai da pasta');
  const folderMenu=async(name,action)=>{await page.getByRole('button',{name:'Opções da subpasta '+name}).click();await page.getByRole('button',{name:action,exact:true}).click()};
  await folderMenu('Primeira','Excluir subpasta');await page.locator('#app-confirm-dialog button[value="confirm"]').click();await row('Segunda').waitFor();assert.deepEqual(await folders(),['Segunda'],'o conteúdo sobe um nível');
  await folderMenu('Segunda','Mover para…');await page.locator('#library-series-dialog select').selectOption('');await page.locator('#library-series-dialog [type=submit]').click();await row('Segunda').waitFor({state:'detached'});
  await page.locator('[data-series-up]').click();assert.deepEqual((await folders()).sort(),['Cartas de João','Segunda']);assert.deepEqual((await names()).sort(),['Avulso','Novo na pasta']);
  await page.getByRole('button',{name:'Opções da série Segunda'}).click();await page.getByRole('button',{name:'Excluir série'}).click();await page.locator('#app-confirm-dialog button[value="confirm"]').click();
  await rowMenu('Novo na pasta','Mover para a lixeira');await page.locator('#app-confirm-dialog button[value="confirm"]').click();await page.locator('[data-notice-dismiss]').click();
  await page.locator('[data-library-view="trash"]').click();await page.locator('[data-empty-trash]').click();await page.locator('#app-confirm-dialog button[value="confirm"]').click();await page.locator('[data-library-view="table"]').click();

  // Aulas têm a própria aba, com as próprias séries.
  const kind=name=>page.locator('.library-kind-tabs').getByRole('button',{name}).click();
  await kind('Aulas');await page.getByText('Nenhuma aula ainda').waitFor();
  await page.locator('[data-library-view="series"]').click();await page.getByText('Nenhuma série de aulas ainda').waitFor();
  await page.locator('#create-sermon').click();await page.locator('#app-prompt-input').fill('Contexto das cartas');
  assert.equal(await page.locator('#app-prompt-dialog select').count(),0,'séries de sermões não aparecem para a aula');await page.keyboard.press('Enter');
  const outline=page.locator('.pulpit-reading');await outline.waitFor();
  assert.deepEqual(await tabs(),['Bíblia','Diagrama','Esboço','Apresentação'],'a aula não tem fluxo nem plano');
  assert.equal(await page.locator('#production-workspace').isVisible(),false);
  await outline.fill('Situar as cartas');await outline.blur();
  let lesson=(await read())['Contexto das cartas'];
  assert.equal(lesson.kind,'lesson');assert.match(lesson.data.sermonOutlineText,/Situar as cartas/);

  // Títulos longos do sumário ficam à esquerda e inteiros.
  await page.evaluate(()=>{const editor=document.querySelector('.pulpit-reading');editor.innerHTML='<h1>Curto</h1><p>a</p><h2>2. Compreender (explicar com as próprias palavras o que o texto quer dizer)</h2><p>b</p>';editor.dispatchEvent(new InputEvent('input',{bubbles:true}));editor.blur()});
  await page.locator('.sermon-step[data-stage=pulpito]').click();await page.locator('.viewer-heading-index').hover();await page.waitForTimeout(300);
  const lines=await page.locator('.viewer-heading-index .viewer-history-item').evaluateAll(list=>list.map(button=>{const range=document.createRange();range.selectNodeContents(button);const text=range.getBoundingClientRect(),box=button.getBoundingClientRect();return {left:Math.round(text.left),inside:text.right<=box.right+1&&text.bottom<=box.bottom+1}}));
  assert.equal(lines.length,2);assert.equal(lines[0].left,lines[1].left,'mesma margem esquerda');assert.ok(lines.every(line=>line.inside),'nada cortado');

  // O diagrama da aula começa vazio, guarda o que é inserido e reabre na mesma aba.
  await page.locator('[data-workspace-tab="diagram"]').click();await page.locator('#production-workspace').waitFor({state:'visible'});
  await page.locator('#diagram-insert-menu').click();await page.locator('#diagram-insert button').first().click();
  await page.locator('#board').click({position:{x:200,y:150}});
  await page.waitForFunction(key=>JSON.parse(localStorage.getItem(key)).find(item=>item.title==='Contexto das cartas').data.diagram.items.length===1,LIB);
  assert.equal((await read())['Avulso'].data.diagram?.items?.length||0,0,'o diagrama fica só na aula');
  await page.goBack();await library.waitFor({state:'visible'});await page.locator('[data-library-view="table"]').click();await page.locator('[data-open-sermon]',{hasText:'Contexto das cartas'}).click();
  await page.locator('#production-workspace').waitFor({state:'visible'});assert.equal(await page.locator('#board .diagram-object').count(),1);

  // Um trecho selecionado na Bíblia da aula vai para o diagrama dela, e só para o dela.
  await page.waitForTimeout(1500);await page.goBack();await library.waitFor({state:'visible'});await page.reload();await home.waitFor({state:'visible'});
  await page.locator('[data-home-target="sermons"]').click();await library.waitFor({state:'visible'});await kind('Aulas');await page.locator('[data-library-view="table"]').click();await page.locator('[data-open-sermon]',{hasText:'Contexto das cartas'}).click();
  await page.locator('[data-workspace-tab="bible"]').click();const picker=page.locator('#passage-picker-dialog');await picker.waitFor();
  await picker.locator('select').first().selectOption('offline:acf');await page.locator('#passage-picker-search').fill('Jo 3');await page.locator('#picker-search-submit').click();
  const passage=page.locator('.passage-text:visible',{hasText:'Texto de exemplo'}).first();await passage.waitFor();
  const spot=await passage.evaluate(text=>{const walker=document.createTreeWalker(text,NodeFilter.SHOW_TEXT);let node;while((node=walker.nextNode())&&!node.data.includes('Texto de exemplo'));const from=node.data.indexOf('Texto de exemplo'),range=document.createRange();range.setStart(node,from);range.setEnd(node,from+16);const box=range.getBoundingClientRect();return {left:box.left,right:box.right,y:box.top+box.height/2}});
  await page.mouse.move(spot.left+1,spot.y);await page.mouse.down();await page.mouse.move(spot.right,spot.y,{steps:6});await page.mouse.up();await page.mouse.click(spot.left+20,spot.y,{button:'right'});
  await page.locator('.scripture-context-menu:visible [data-scripture-context-diagram]').click();
  await page.waitForFunction(key=>JSON.parse(localStorage.getItem(key)).find(item=>item.title==='Contexto das cartas').data.diagram.items.length>1,LIB);
  assert.match((await read())['Contexto das cartas'].data.diagram.items.map(item=>item.text).join(' '),/João 3:1 .*Texto de exemplo/);assert.equal((await read())['Avulso'].data.diagram?.items?.length||0,0);
  await page.locator('[data-workspace-tab="diagram"]').click();await page.locator('#production-workspace').waitFor({state:'visible'});await page.locator('#board',{hasText:'Texto'}).waitFor();

  await page.goBack();await library.waitFor({state:'visible'});
  await page.locator('[data-library-view="table"]').click();
  await rowMenu('Contexto das cartas','Alterar propriedades');await page.locator('#sermon-properties-dialog [name=location]').fill('Escola bíblica');
  assert.equal(await page.locator('#sermon-properties-dialog [name=structureProfile]').isVisible(),false);
  await page.getByRole('button',{name:'Salvar propriedades'}).click();
  lesson=(await read())['Contexto das cartas'];assert.equal(lesson.data.form_locais,'Escola bíblica');assert.equal(lesson.data.structureProfileId,'none');
  assert.equal(await page.locator('[data-sermon-row]').count(),1);
  await page.locator('#sermon-library-search').fill('advogado');await page.getByRole('button',{name:'Ver 1 em Sermões'}).click();
  assert.equal(await page.locator('[data-sermon-row]').count(),1);await page.locator('#sermon-library-search').fill('');
  await kind('Aulas');

  // Excluir na aba Aulas e esvaziar a lixeira não pode levar sermões junto.
  await kind('Sermões');await rowMenu('Avulso','Mover para a lixeira');await page.locator('#app-confirm-dialog button[value="confirm"]').click();await page.locator('[data-notice-dismiss]').click();
  await kind('Aulas');await rowMenu('Contexto das cartas','Duplicar');await rowMenu('Contexto das cartas (cópia)','Mover para a lixeira');await page.locator('#app-confirm-dialog button[value="confirm"]').click();
  await page.locator('[data-library-view="trash"]').click();await page.locator('[data-empty-trash]').click();await page.locator('#app-confirm-dialog button[value="confirm"]').click();await page.getByText('A lixeira está vazia').waitFor();
  await kind('Sermões');await page.locator('[data-restore-sermon]').click();
  await page.locator('[data-library-view="table"]').click();await kind('Aulas');

  await rowMenu('Contexto das cartas','Converter em sermão');
  await rowMenu('Contexto das cartas','Adicionar à série');await page.locator('#library-series-dialog select').selectOption({label:'Cartas de João'});await page.locator('#library-series-dialog [type=submit]').click();
  await page.locator('[data-open-sermon]',{hasText:'Contexto das cartas'}).click();await page.locator('#pulpit-sermon-title').waitFor({state:'visible'});
  assert.deepEqual(await tabs(),['Bíblia','Diagrama','Fluxo','Esboço','Púlpito']);

  await page.waitForTimeout(1500);await page.reload();await home.waitFor({state:'visible'});
  await page.locator('[data-home-target="sermons"]').click();await page.locator('[data-library-view="series"]').click();await page.locator('[data-series-open]',{hasText:'Cartas de João'}).click();
  assert.deepEqual(await names(),['Andar na luz','O advogado','Contexto das cartas'],'a série continua após recarregar');
  await rowMenu('O advogado','Mover para a lixeira');await page.locator('#app-confirm-dialog button[value="confirm"]').click();
  await page.locator('[data-notice-undo]').click();assert.equal((await names()).length,3,'restaurar devolve à série');
  await seriesMenu('Excluir série');await page.locator('#app-confirm-dialog button[value="confirm"]').click();
  await page.getByText('Nenhuma série de sermões ainda').waitFor();const after=await read();assert.equal(Object.keys(after).length,4);assert.ok(Object.values(after).every(item=>!item.seriesId),'os itens ficam na biblioteca');
  assert.deepEqual(errors,[]);console.log('PASS: séries, aulas e conversão entre os tipos');
 }finally{await browser.close();server.closeAllConnections();server.close()}
})().catch(error=>{console.error(error);process.exitCode=1;server.close()});
