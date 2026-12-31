// Duas abas mexendo nos mesmos cadernos, livros e orações, com conta simulada: nenhuma apaga o que a outra gravou. Dados fictícios.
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
 'canvas-biblico-notebook-catalog-v1':['Estudos'],
 'canvas-biblico-notebook-pages-v1':[{id:'n1',kind:'note',notebook:'Estudos',title:'Graça',text:'Começo.',createdAt:stamp,updatedAt:stamp}],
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
 const PAGES='canvas-biblico-notebook-pages-v1',FOLDERS='canvas-biblico-notebook-folders-v1',BOOKS='canvas-biblico-bookshelf-v1';
 const go=(frame,place)=>frame.evaluate(place=>window.teleiosPane.host.open(place,{from:window.teleiosPane.id}),place);
 const local=(page,key)=>page.evaluate(key=>JSON.parse(localStorage.getItem(key)||'[]'),key);
 const until=async(check,message)=>{for(let left=60;left;left--){if(await check())return;await new Promise(resolve=>setTimeout(resolve,100))}assert.fail(message)};
 // O que está na conta, juntando os pedaços em que cada chave é guardada.
 const cloud=page=>page.context().rows.map(row=>typeof row.value==='string'?row.value:JSON.stringify(row.value)).join('\n');
 const typeEnd=async(field,text)=>{await field.click();const keyboard=field.page().keyboard;await keyboard.press('Control+End');await keyboard.type(text)};
 try{
  const page=await open({viewport:{width:1366,height:800}});await waitTitles(page,['Início']);const home=await pane(page,'Início');await home.locator('#home-screen').waitFor();

  // A mesma nota de caderno em duas abas: com markdown, e as duas edições ficam.
  await go(home,{screen:'notebooks',item:'Estudos\nn1'});await waitTitles(page,['Início','Graça']);const first=await pane(page,'Graça'),text=first.locator('[data-nb-note-text]');await text.waitFor();
  await go(first,{screen:'notebooks',item:'Estudos\nn1'});await waitTitles(page,['Início','Graça','Graça']);const second=await pane(page,'Graça'),other=second.locator('[data-nb-note-text]');await other.waitFor();
  await typeEnd(other,' Da **segunda** aba.');await until(async()=>/segunda/.test((await local(page,PAGES))[0].text),'a segunda aba grava');
  await tab(page,'Graça').first().click();await text.locator(':scope',{hasText:'segunda aba.'}).waitFor();
  await typeEnd(text,' Da primeira.');await page.keyboard.press('Enter');await page.keyboard.type('- item');await until(async()=>/item/.test((await local(page,PAGES))[0].text),'a primeira aba grava');
  await tab(page,'Graça').last().click();await other.locator('li',{hasText:'item'}).waitFor();await typeEnd(other,' final');await until(async()=>/item final/.test((await local(page,PAGES))[0].text),'a lista continua');
  let note=(await local(page,PAGES))[0];assert.match(note.text,/^Começo\. Da segunda aba\. Da primeira\./);assert.match(note.html,/<(b|strong)>segunda<\/\1>/);assert.match(note.html,/<li>/);

  // Pastas criadas em abas diferentes.
  for(const [frame,name,index] of [[first,'Antigo','first'],[second,'Novo','last']]){
   await page.locator('.tabs-tab').nth(index==='first'?1:2).click();await frame.locator('[data-nb-back]').click();await frame.locator('.nb-hero').waitFor();await frame.locator('[data-nb-back]').click();
   await frame.locator('.nb-new-folder').click();await frame.locator('.nb-small-dialog [name=folder]').fill(name);await frame.locator('.nb-small-dialog [type=submit]').click();await frame.locator('.nb-folder[data-nb-folder]',{hasText:name}).first().waitFor();
  }
  assert.deepEqual((await local(page,FOLDERS)).map(item=>item.name).sort(),['Antigo','Novo']);
  // Ctrl + clique abre a pasta em outra aba, com o nome dela.
  await second.locator('.nb-folder[data-nb-folder]',{hasText:'Antigo'}).first().click({modifiers:['Control']});await tab(page,'Antigo').waitFor();await(await pane(page,'Antigo')).locator('.nb-crumbs strong',{hasText:'Antigo'}).waitFor();

  // O mesmo livro em duas abas, com o campo de markdown.
  await go(home,{screen:'books',item:'b1'});await tab(page,'O peregrino').waitFor();const left=await pane(page,'O peregrino');
  await go(left,{screen:'books',item:'b1'});await page.waitForFunction(()=>document.querySelectorAll('iframe.tabs-frame[title="O peregrino"]').length===2);const right=await pane(page,'O peregrino');
  const sheet=frame=>frame.locator('[data-bs-note-general] + .md-surface');
  for(const [frame,at] of [[left,'first'],[right,'last']]){await tab(page,'O peregrino')[at]().click();await frame.locator('[data-bs-tab="notes"]').click();await sheet(frame).waitFor()}
  await sheet(right).click();await page.keyboard.type('Nota da direita.');await until(async()=>/direita/.test((await local(page,BOOKS))[0].typedNotes),'o livro grava');
  await tab(page,'O peregrino').first().click();await sheet(left).locator(':scope',{hasText:'Nota da direita.'}).waitFor();await typeEnd(sheet(left),' E da **esquerda**.');
  await until(async()=>/direita\. E da \*\*esquerda\*\*\./.test((await local(page,BOOKS))[0].typedNotes),'as duas edições ficam no livro');

  // Tudo chega à conta, e nada volta atrás depois que as abas param.
  await until(()=>['item final','Antigo','Novo','esquerda'].every(word=>cloud(page).includes(word)),'saiu para a conta');
  await page.waitForTimeout(2500);const kept=JSON.stringify([await local(page,PAGES),await local(page,FOLDERS),await local(page,BOOKS)]);
  await page.reload();await tab(page,'Antigo').waitFor();await page.waitForTimeout(2500);
  assert.equal(JSON.stringify([await local(page,PAGES),await local(page,FOLDERS),await local(page,BOOKS)]),kept,'recarregar não muda nada');
  for(const word of ['item final','Antigo','Novo','esquerda'])assert.ok(cloud(page).includes(word),word);
  assert.deepEqual(errors,[]);console.log('PASS: cadernos, pastas e livros em duas abas');
 }finally{await browser.close();server.close()}
})().catch(error=>{console.error(error);process.exitCode=1});
