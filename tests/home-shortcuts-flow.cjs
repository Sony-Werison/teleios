// Atalhos da tela inicial em Chromium, com conta e nuvem simuladas. Dados fictícios.
const {chromium}=require('./support/browser.cjs');
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const http=require('node:http');
const path=require('node:path');
const root=path.resolve(__dirname,'..'),shots=process.env.SHOTS;
const mime={'.js':'text/javascript','.css':'text/css','.html':'text/html','.png':'image/png','.jpg':'image/jpeg','.woff2':'font/woff2','.svg':'image/svg+xml'};
const server=http.createServer(async(req,res)=>{try{const name=decodeURIComponent(new URL(req.url,'http://local.test').pathname),file=path.resolve(root,'.'+(name==='/'?'/index.html':name));if(!file.startsWith(root+path.sep))throw new Error();const body=await fs.readFile(file);res.setHeader('Content-Type',mime[path.extname(file)]||'application/octet-stream');res.end(body)}catch{res.writeHead(404);res.end()}});
const day=offset=>{const date=new Date();date.setDate(date.getDate()+offset);return `${date.getFullYear()}-${String(date.getMonth()+1).padStart(2,'0')}-${String(date.getDate()).padStart(2,'0')}`};
const stamp='2026-01-01T00:00:00Z',sermon=(id,title,offset,place='')=>({id,title,updatedAt:stamp,data:{sermonTitle:title,form_dataPregacao:offset===null?'':day(offset),form_locais:place}});
const data={
 'canvas-biblico-home-shortcuts-v1':{version:1,items:['next-sermon','recent-passage','recent-sermon','active-plans','recent-book'].map(auto=>({kind:'auto',auto}))},
 'canvas-biblico-sermon-library-v1':[sermon('s1','A esperança viva',3,'Igreja Exemplo'),sermon('s2','O bom pastor',10,'Congregação Exemplo'),sermon('s3','Graça suficiente',24),sermon('s4','Meditação de Natal',-5),sermon('s5','A parábola do semeador',null)],
 'canvas-biblico-reading-plans-v1':[{id:'p1',name:'Leitura do seminário',range:'Mt 1-Jo 21',completed:['mt-1'],createdAt:stamp},{id:'p2',name:'Salmos em família',range:'Sl 1-150',completed:[],createdAt:stamp}],
 'canvas-biblico-bookshelf-v1':[{id:'b1',title:'O peregrino',author:'John Bunyan',status:'reading',updatedAt:stamp},{id:'b2',title:'Confissões',author:'Agostinho',status:'read',updatedAt:stamp}],
 'canvas-biblico-prayer-categories-v1':[{id:'c1',name:'Família',updatedAt:stamp}],
 'canvas-biblico-prayer-history-v1':[-1,-2,-3].reduce((all,offset)=>{const d=day(offset);(all[d.slice(0,7)]||=[]).push({d,a:'pray',i:'m1',t:'Saúde da família'});return all},{}),
 'canvas-biblico-prayer-items-v1':[{id:'m1',kind:'reason',title:'Saúde da família',categoryId:'c1',updatedAt:stamp}]
};
const chapters=(count)=>Array.from({length:count},(_,index)=>({number:index+1,verses:[{number:1,text:'Texto de teste.'},{number:2,text:'Outro versículo.'}]}));
const bible={id:'nvi',abbreviation:'NVI',name:'Teste',format:'teleios-bible',version:1,books:[{id:'sl',name:'Salmos',chapters:chapters(150)},{id:'mt',name:'Mateus',chapters:chapters(28)},{id:'jo',name:'João',chapters:chapters(21)}]};
(async()=>{
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 const base='http://127.0.0.1:'+server.address().port;
 const browser=await chromium.launch(process.env.CHROME_PATH?{executablePath:process.env.CHROME_PATH}:{});
 try{
  const context=await browser.newContext({serviceWorkers:'block',locale:'pt-BR',colorScheme:'dark',viewport:{width:1280,height:800},deviceScaleFactor:shots?2:1});
  let rows=Object.entries(data).map(([storage_key,value])=>({storage_key,value:JSON.stringify(value)}));rows.push({storage_key:'canvas-biblico-theme',value:'dark'});
  await context.route('**/*',route=>{
   const request=route.request(),url=request.url();if(url.startsWith(base))return route.continue();
   if(url.includes('/rest/v1/')){if(request.method()==='GET')return route.fulfill({json:rows});for(const row of [].concat(request.postDataJSON()||[]))rows=[...rows.filter(item=>item.storage_key!==row.storage_key),row];return route.fulfill({json:[]})}
   if(url.includes('/auth/v1/user'))return route.fulfill({json:{id:'test-user',email:'test@example.invalid'}});
   return route.abort();
  });
  await context.addInitScript(entries=>{if(sessionStorage.seeded)return;sessionStorage.seeded='1';const token=btoa('{"alg":"none"}')+'.'+btoa(JSON.stringify({sub:'test-user',exp:4102444800}))+'.test';localStorage.setItem('sb-jddepijzyaiufsaaazxn-auth-token',JSON.stringify({access_token:token,refresh_token:'test',expires_at:4102444800,expires_in:3600,token_type:'bearer',user:{id:'test-user',email:'test@example.invalid',app_metadata:{},user_metadata:{}}}));for(const [key,value] of Object.entries(entries))localStorage.setItem(key,JSON.stringify(value));localStorage.setItem('canvas-biblico-theme','dark')},data);
  const page=await context.newPage(),errors=[];page.setDefaultTimeout(8000);page.on('pageerror',error=>errors.push(error.message));
  const home=page.locator('#home-screen'),cards=page.locator('#home-screen [data-shortcut-card]'),panel=page.locator('.home-resume-panel'),editor=page.locator('.shortcut-editor');
  const shot=name=>shots?page.screenshot({path:path.join(shots,name+'.png')}):null;
  await page.goto(base+'/');await home.waitFor({state:'visible'});
  await page.evaluate(bible=>new Promise((resolve,reject)=>{const open=indexedDB.open('teleios-offline-bibles-v1',1);open.onupgradeneeded=()=>open.result.createObjectStore('bibles',{keyPath:'id'});open.onerror=()=>reject(open.error);open.onsuccess=()=>{const tx=open.result.transaction('bibles','readwrite');tx.objectStore('bibles').put(bible);tx.oncomplete=()=>{open.result.close();resolve()}}}),bible);
  await page.reload();await home.waitFor({state:'visible'});await page.getByText('Próxima pregação · em 3 dias').waitFor();

  // Dados que chegam depois da abertura não recriam os ícones, o que reiniciaria a animação de entrada.
  await page.evaluate(()=>{window.dockAdded=0;new MutationObserver(list=>{for(const change of list)window.dockAdded+=[...change.addedNodes].filter(node=>node.nodeType===1).length}).observe(document.querySelector('[data-home-dock]'),{childList:true,subtree:true})});
  await cards.first().locator('[data-shortcut-more]').click();
  await page.evaluate(()=>{for(let i=0;i<3;i++)window.dispatchEvent(new CustomEvent('teleios:cloud-update',{detail:{key:'canvas-biblico-sermon-library-v1'}}))});
  assert.equal(await page.evaluate(()=>window.dockAdded),0,'os ícones não são recriados');assert.ok(await panel.isVisible(),'a lista aberta continua aberta');
  await page.evaluate(()=>{const key='canvas-biblico-sermon-library-v1',list=JSON.parse(localStorage.getItem(key));localStorage.setItem(key,JSON.stringify(list.slice(0,4)));window.dispatchEvent(new CustomEvent('teleios:cloud-update',{detail:{key}}));window.before=list});
  assert.match(await home.locator('[data-home-target="sermons"] .home-dock-meta').textContent(),/^4 /,'os números são atualizados');
  await page.evaluate(()=>{const key='canvas-biblico-sermon-library-v1';localStorage.setItem(key,JSON.stringify(window.before));window.dispatchEvent(new CustomEvent('teleios:cloud-update',{detail:{key}}))});
  await page.keyboard.press('Escape');await panel.waitFor({state:'detached'});

  // Várias pregações marcadas ficam no mesmo cartão, que expande.
  assert.deepEqual(await cards.locator('.home-resume-title').allTextContents(),['A esperança viva','O bom pastor','Leitura do seminário','O peregrino']);
  await cards.first().locator('[data-shortcut-more]').click();
  assert.deepEqual(await panel.locator('.home-resume-title').allTextContents(),['A esperança viva','O bom pastor','Graça suficiente']);
  await page.waitForTimeout(200);await shot('computador-expandido');
  await page.keyboard.press('Escape');await panel.waitFor({state:'detached'});
  await cards.first().locator('[data-shortcut-more]').click();await panel.getByText('O bom pastor').click();
  await page.waitForFunction(()=>history.state?.teleios?.sermonId==='s2');
  await page.goBack();await home.waitFor({state:'visible'});

  // Passagens abertas entram no atalho automático e reabrem no leitor.
  const openPassage=async text=>{await page.keyboard.press('Control+k');await page.keyboard.type(text);await page.keyboard.press('Enter');await page.waitForFunction(()=>document.body.classList.contains('standalone-bible-mode'));await page.waitForTimeout(400);await page.goBack();await home.waitFor({state:'visible'})};
  await openPassage('Salmos 13');await openPassage('João 3');
  const passages=cards.filter({hasText:'Última passagem aberta'});
  assert.equal(await passages.locator('.home-resume-title').textContent(),'João 3');
  await passages.locator('[data-shortcut-more]').click();await panel.getByText('Salmos 13').click();
  await page.waitForFunction(()=>document.querySelector('#passage-title')?.textContent.includes('Salmos 13'));
  await page.goBack();await home.waitFor({state:'visible'});
  assert.equal(await passages.locator('.home-resume-title').textContent(),'Salmos 13');

  // Personalizar: itens específicos, limite de 8, ordem e remoção.
  const slot=home.locator('[data-shortcut-new]'),closed=()=>editor.waitFor({state:'detached'});
  await page.waitForTimeout(700);await shot('computador-espaco-vazio');
  await slot.click();await page.waitForTimeout(200);await shot('computador-adicionar');
  await editor.locator('[data-add-auto="prayer-today"]').click();
  assert.equal(await editor.locator('.is-new strong').textContent(),'Oração de hoje','depois de adicionar, a lista mostra o novo atalho');
  await editor.locator('[data-editor-done]').click();await closed();
  // O atalho de oração mostra a sequência de dias, e não a contagem de motivos.
  const prayer=cards.filter({hasText:'Oração'});
  assert.equal(await prayer.locator('.home-resume-kicker').textContent(),'Oração · falta hoje');assert.equal(await prayer.locator('.home-resume-title').textContent(),'3 dias seguidos');
  await page.evaluate(today=>{const key='canvas-biblico-prayer-history-v1',all=JSON.parse(localStorage.getItem(key));(all[today.slice(0,7)]||=[]).push({d:today,a:'pray',i:'m1',t:'Saúde da família'});localStorage.setItem(key,JSON.stringify(all));window.dispatchEvent(new CustomEvent('teleios:cloud-update',{detail:{key}}))},day(0));
  await page.getByText('Oração · já orou hoje').waitFor();assert.equal(await prayer.locator('.home-resume-title').textContent(),'4 dias seguidos');assert.equal(await prayer.locator('.home-resume-flame.is-on').count(),1);
  assert.equal(await home.getByText(/^Ler Salmos/).count(),0,'o plano não tem mais o botão de ler');
  await slot.click();
  assert.deepEqual(await editor.locator('[data-group] strong').allTextContents(),['Planos de leitura','Sermões e aulas','Livros','Passagens da Bíblia','Motivos de oração','Ações rápidas'],'primeiro os tipos que têm itens');
  await editor.locator('[data-group="sermon"]').click();await page.waitForTimeout(100);await shot('computador-adicionar-sermao');
  assert.equal(await editor.locator('[data-add-pin]').count(),5);
  await editor.locator('[data-editor-back]').click();await editor.locator('[data-group="plan"]').click();
  await editor.locator('[data-add-pin]',{hasText:'Salmos em família'}).click();await editor.locator('[data-editor-done]').click();await closed();
  await page.locator('[data-home-shortcuts-edit]').click();await page.waitForTimeout(200);await shot('computador-personalizar');
  assert.equal(await editor.locator('[data-editor-count]').textContent(),'7 de 8');
  await editor.locator('[data-editor-add]').click();await editor.locator('[data-group="passage"]').click();
  assert.deepEqual(await editor.locator('[data-add-pin] strong').allTextContents(),['Salmos 13','João 3'],'as passagens abertas servem de exemplo');
  await editor.locator('[data-editor-search]').fill('João 3:16');await editor.locator('[data-add-pin]',{hasText:'João 3:16'}).click();
  assert.equal(await editor.locator('[data-editor-count]').textContent(),'8 de 8');
  assert.equal(await editor.locator('[data-editor-add]').count(),0,'com 8 atalhos não dá para adicionar outro');
  // A ordem muda com as setas ou arrastando.
  const order=()=>editor.locator('[data-index] strong').allTextContents(),before=await order();
  await editor.locator('[data-index="6"] [data-grip]').focus();await page.keyboard.press('ArrowUp');
  assert.equal((await order())[5],'Salmos em família');
  const drag=async(from,to)=>{const grip=await editor.locator(`[data-index="${from}"] [data-grip]`).boundingBox(),target=await editor.locator(`[data-index="${to}"]`).boundingBox();await page.mouse.move(grip.x+10,grip.y+20);await page.mouse.down();await page.mouse.move(grip.x+10,target.y+target.height/2,{steps:8});if(from<to)await shot('computador-arrastando');await page.mouse.up()};
  const reference=await order();await drag(0,3);
  assert.deepEqual(await order(),[...reference.slice(1,4),reference[0],...reference.slice(4)]);
  await drag(3,0);assert.deepEqual(await order(),reference);assert.equal(before.length,8);
  await editor.locator('[data-editor-close]').click();await closed();
  assert.equal(await slot.count(),0,'com 8 atalhos o espaço vazio some');
  assert.equal(await cards.count(),8);
  await page.waitForTimeout(300);await shot('computador-8');
  await cards.filter({hasText:'João 3:16'}).locator('[data-shortcut-open]').click();
  await page.waitForFunction(()=>document.querySelector('#passage-title')?.textContent.includes('João 3'));
  await page.goBack();await home.waitFor({state:'visible'});
  await cards.filter({hasText:'Salmos em família'}).locator('[data-shortcut-open]').click();await page.locator('body.reading-plans-open').waitFor();
  await page.getByRole('heading',{name:'Salmos em família'}).waitFor();
  await page.locator('[data-rp-back]').first().click();await page.goBack();await home.waitFor({state:'visible'});

  // A escolha vai para a conta e volta depois de recarregar.
  await page.waitForTimeout(1600);assert.ok(rows.some(row=>row.storage_key==='canvas-biblico-home-shortcuts-v1'));
  await page.reload();await home.waitFor({state:'visible'});await cards.nth(7).waitFor();

  // Cada automático junta quantos itens a pessoa quiser; as pregações marcadas aparecem todas.
  const books=cards.filter({hasText:'Último livro aberto'}),limit=id=>editor.locator(`[data-limit="${id}"]`);
  assert.equal(await books.locator('[data-shortcut-more]').count(),1);
  await page.locator('[data-home-shortcuts-edit]').click();
  assert.equal(await limit('next-sermon').count(),0);assert.equal(await limit('recent-book').inputValue(),'5');
  await limit('recent-book').selectOption('1');await limit('recent-sermon').selectOption('2');await page.waitForTimeout(150);await shot('computador-personalizar-8');
  await editor.locator('[data-editor-close]').click();await closed();
  assert.equal(await books.locator('[data-shortcut-more]').count(),0);
  assert.match(await cards.filter({hasText:'Último sermão aberto'}).locator('[data-shortcut-more]').textContent(),/\+1/);
  await page.locator('[data-home-shortcuts-edit]').click();await limit('recent-book').selectOption('5');await editor.locator('[data-editor-close]').click();await closed();

  // Versículos longos aparecem inteiros em qualquer tela.
  const verse=home.locator('[data-home-verse-text]');
  if(shots){await page.setViewportSize({width:390,height:844});await page.waitForTimeout(300);await shot('celular-inicio')}
  await verse.evaluate(node=>{node.textContent='“'+'Texto longo de teste para o versículo da tela inicial. '.repeat(7).trim()+'”'});
  for(const [name,width,height] of [['celular',390,844],['celular-pequeno',360,640],['notebook-baixo',1100,620],['tablet',768,1024]]){
   await page.setViewportSize({width,height});await page.waitForTimeout(250);
   assert.ok(await page.evaluate(()=>{const screen=document.querySelector('#home-screen');return screen.scrollWidth<=screen.clientWidth}),name+': sem rolagem lateral');
   assert.ok(await verse.evaluate(node=>node.scrollHeight<=node.clientHeight+1&&getComputedStyle(node).webkitLineClamp==='none'&&node.getBoundingClientRect().bottom<=document.querySelector('.home-epigraph-footer').getBoundingClientRect().top),name+': versículo inteiro');
   await cards.last().scrollIntoViewIfNeeded();await cards.last().click({trial:true});await page.evaluate(()=>{document.querySelector('#home-screen').scrollTop=0});await shot(name+'-8');
   const more=page.locator('#home-screen [data-shortcut-more]').last();await more.click();
   const box=await panel.boundingBox();assert.ok(box.x>=0&&box.y>=0&&box.x+box.width<=width&&box.y+box.height<=height,name+': lista dentro da tela');
   await page.waitForTimeout(200);await shot(name+'-expandido');
   await panel.locator('[data-shortcut-collapse]').click();
  }
  await page.setViewportSize({width:390,height:844});await page.locator('[data-home-shortcuts-edit]').click();await page.waitForTimeout(200);await shot('celular-personalizar');
  while(await editor.locator('[data-remove]').count())await editor.locator('[data-remove]').first().click();
  await editor.locator('[data-editor-close]').click();assert.equal(await cards.count(),0);
  assert.ok(await page.locator('[data-home-shortcuts-edit]').isHidden(),'sem atalhos, só o espaço de adicionar aparece');await page.waitForTimeout(200);await shot('celular-sem-atalhos');await slot.click();await editor.locator('[data-add-auto="recent-book"]').click();await limit('recent-book').selectOption('1');await editor.locator('[data-editor-done]').click();await closed();
  assert.equal(await cards.count(),1);assert.equal(await cards.locator('[data-shortcut-more]').count(),0,'a quantidade escolhida vale');await slot.click();await page.waitForTimeout(200);await shot('celular-adicionar');await editor.locator('[data-group="sermon"]').click();await shot('celular-adicionar-item');await editor.locator('[data-editor-close]').click();await closed();
  // Quem nunca escolheu atalhos começa sem nenhum.
  rows=rows.filter(row=>row.storage_key!=='canvas-biblico-home-shortcuts-v1');await page.evaluate(()=>localStorage.removeItem('canvas-biblico-home-shortcuts-v1'));
  await page.reload();await slot.waitFor();assert.equal(await cards.count(),0);
  // Com qualquer quantidade, até 4 cartões por linha.
  for(const total of [2,3,4,5,8]){
   await page.evaluate(total=>{const key='canvas-biblico-home-shortcuts-v1',autos=['next-sermon','active-plans','recent-book','prayer-today'];localStorage.setItem(key,JSON.stringify({version:1,items:[...autos.map(auto=>({kind:'auto',auto})),...[1,2,3,4].map(n=>({kind:'pin',type:'passage',ref:'João '+n,title:'João '+n}))].slice(0,total)}));window.dispatchEvent(new CustomEvent('teleios:cloud-update',{detail:{key}}))},total);
   for(const [name,width,height] of [['computador',1280,800],['tablet-em-pe',820,1180]]){
    await page.setViewportSize({width,height});await page.waitForTimeout(150);
    assert.equal(await page.locator('[data-home-resume-list]').evaluate(node=>getComputedStyle(node).gridTemplateColumns.split(' ').length),Math.min(4,Math.min(8,total+1)),`${name}: ${total} atalhos`);
    if(total===5||total===8){await page.waitForTimeout(700);await shot(`${name}-${total}-atalhos`)}
   }
  }
  await page.evaluate(()=>{localStorage.removeItem('canvas-biblico-home-shortcuts-v1');window.dispatchEvent(new CustomEvent('teleios:cloud-update',{detail:{key:'canvas-biblico-home-shortcuts-v1'}}))});
  await page.setViewportSize({width:1280,height:800});await page.waitForTimeout(700);await shot('computador-sem-atalhos');await page.setViewportSize({width:390,height:844});
  await page.waitForTimeout(200);await shot('celular-inicio-vazio');await page.evaluate(()=>document.body.classList.remove('dark-theme'));await page.waitForTimeout(200);await shot('celular-claro');await slot.click();await editor.locator('[data-add-auto="recent-book"]').click();await page.waitForTimeout(1700);await shot('celular-claro-lista');await editor.locator('[data-editor-done]').click();await closed();
  assert.deepEqual(errors,[]);console.log('PASS: atalhos automáticos, manuais, agrupados e personalização');
 }finally{await browser.close();server.closeAllConnections();server.close()}
})().catch(error=>{console.error(error);process.exitCode=1;server.close()});
