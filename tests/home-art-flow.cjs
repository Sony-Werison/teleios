// Imagem da tela inicial: abrir a passagem e ver só a arte, em Chromium, com conta e nuvem simuladas. Dados fictícios.
const {chromium}=require('./support/browser.cjs');
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const http=require('node:http');
const path=require('node:path');
const root=path.resolve(__dirname,'..'),shots=process.env.SHOTS;
const mime={'.js':'text/javascript','.css':'text/css','.html':'text/html','.png':'image/png','.jpg':'image/jpeg','.woff2':'font/woff2','.svg':'image/svg+xml'};
const server=http.createServer(async(req,res)=>{try{const name=decodeURIComponent(new URL(req.url,'http://local.test').pathname),file=path.resolve(root,'.'+(name==='/'?'/index.html':name));if(!file.startsWith(root+path.sep))throw new Error();const body=await fs.readFile(file);res.setHeader('Content-Type',mime[path.extname(file)]||'application/octet-stream');res.end(body)}catch{res.writeHead(404);res.end()}});
const data={};
// Um intervalo comum e um que vai até o fim do capítulo, como o catálogo real marca.
let catalog={source:'The Anselm Project',sourceUrl:'https://www.anselm-project.com/',chapters:{ap:{5:[['trono.webp',1,14,'']]}}};
const verses=Array.from({length:40},(_,index)=>({number:index+1,text:'Texto de teste. '.repeat(12)}));
const bible={id:'nvi',abbreviation:'NVI',name:'Teste',format:'teleios-bible',version:1,books:[['jo','João',21],['ap','Apocalipse',22]].map(([id,name,total])=>({id,name,chapters:Array.from({length:total},(_,index)=>({number:index+1,verses}))}))};
const art=process.env.ART_FILE?require('node:fs').readFileSync(process.env.ART_FILE):'<svg xmlns="http://www.w3.org/2000/svg" width="1600" height="900"><rect width="1600" height="900" fill="#754"/><circle cx="800" cy="450" r="300" fill="#eb6"/></svg>';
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
   if(url.endsWith('/bible-art/catalog.json'))return route.fulfill({json:catalog});
   if(url.includes('/bible-art/images/'))return route.fulfill({contentType:process.env.ART_FILE?'image/jpeg':'image/svg+xml',body:art});
   return route.abort();
  });
  await context.addInitScript(entries=>{if(sessionStorage.seeded)return;sessionStorage.seeded='1';const token=btoa('{"alg":"none"}')+'.'+btoa(JSON.stringify({sub:'test-user',exp:4102444800}))+'.test';localStorage.setItem('sb-jddepijzyaiufsaaazxn-auth-token',JSON.stringify({access_token:token,refresh_token:'test',expires_at:4102444800,expires_in:3600,token_type:'bearer',user:{id:'test-user',email:'test@example.invalid',app_metadata:{},user_metadata:{}}}));for(const [key,value] of Object.entries(entries))localStorage.setItem(key,JSON.stringify(value))},data);
  const page=await context.newPage();page.setDefaultTimeout(8000);
  await page.goto(base+'/');await page.locator('#home-screen').waitFor({state:'visible'});await page.waitForFunction(()=>history.state?.teleios?.screen==='home');
  await page.evaluate(bible=>new Promise((resolve,reject)=>{const open=indexedDB.open('teleios-offline-bibles-v1',1);open.onupgradeneeded=()=>open.result.createObjectStore('bibles',{keyPath:'id'});open.onerror=()=>reject(open.error);open.onsuccess=()=>{const tx=open.result.transaction('bibles','readwrite');tx.objectStore('bibles').put(bible);tx.oncomplete=()=>{open.result.close();resolve()}}}),bible);
  await page.reload();await page.locator('#home-screen').waitFor({state:'visible'});
  return page;
 };
 try{
  const page=await open({viewport:{width:1280,height:800}}),errors=[];page.on('pageerror',error=>errors.push(error.message));
  const home=page.locator('#home-screen'),passage=home.locator('[data-home-art-passage]'),view=page.locator('.home-art-view'),eye=home.locator('[data-home-art-view]');
  const shot=async name=>{if(shots){await page.waitForTimeout(1200);await page.screenshot({path:path.join(shots,name+'.png')})}};
  await passage.waitFor();await page.waitForTimeout(1700);assert.equal(await passage.textContent(),'Apocalipse 5:1–14');
  const sizes=[['computador',1280,800],['tablet',820,1180],['celular',390,844],['celular-pequeno',360,640]];
  for(const [name,width,height] of sizes){
   await page.setViewportSize({width,height});await page.waitForTimeout(200);
   assert.ok(await home.evaluate(node=>node.scrollWidth<=node.clientWidth),name+': sem rolagem lateral');
   await passage.click({trial:true});await shot(name+'-inicio');await eye.click();await view.waitFor();
   // A imagem fica exatamente onde já estava na tela inicial.
   const place=selector=>page.locator(selector).evaluate(node=>{const {x,y,width,height}=node.getBoundingClientRect(),css=getComputedStyle(node);return [x,y,width,height,css.backgroundImage,css.backgroundSize,css.backgroundPosition,css.transform]});
   assert.deepEqual(await place('.home-art-view .home-backdrop-layer'),await place('#home-screen .home-backdrop-layer.is-visible'),name+': imagem no mesmo lugar');
   const bar=await view.locator('.home-art-view-bar').boundingBox();
   assert.ok(bar.x>=0&&bar.x+bar.width<=width&&bar.y+bar.height<=height,name+': barra dentro da tela');
   await shot(name+'-imagem');await view.locator('[data-home-art-close]').click();await view.waitFor({state:'detached'});
   assert.ok(await home.isVisible());
  }
  // Esc e um toque na imagem também voltam.
  await page.setViewportSize({width:1280,height:800});
  await eye.click();await page.keyboard.press('Escape');await view.waitFor({state:'detached'});
  await eye.click();await page.mouse.click(300,200);await view.waitFor({state:'detached'});
  // A passagem abre no leitor pelos créditos e pela imagem; voltar retorna ao início.
  const opened=ref=>page.waitForFunction(ref=>history.state?.teleios?.screen==='bible'&&document.querySelector('#passage-title')?.textContent.includes(ref),ref);
  const range=()=>page.evaluate(()=>window._passageTabs.find(tab=>tab.chapter===5)?.range);
  await passage.click();await opened('Apocalipse 5');await shot('computador-passagem');
  assert.deepEqual(await range().then(value=>[value.chapter,value.start,value.end]),[5,1,14]);
  await page.goBack();await home.waitFor({state:'visible'});
  // Andar no histórico com a imagem aberta só fecha a imagem.
  await eye.click();await view.waitFor();await page.goForward();await view.waitFor({state:'detached'});
  await page.waitForTimeout(200);assert.ok(await home.isVisible());
  await eye.click();await view.locator('[data-home-art-passage]').click();await opened('Apocalipse 5');assert.equal(await view.count(),0);
  // Intervalo “até o fim do capítulo” abre no primeiro versículo.
  catalog={...catalog,chapters:{jo:{3:[['noite.webp',16,999,'']]}}};
  const other=await open({viewport:{width:390,height:844},hasTouch:true});
  const credit=other.locator('#home-screen [data-home-art-passage]');await credit.waitFor();assert.equal(await credit.textContent(),'João 3:16+');
  await credit.tap();await other.waitForFunction(()=>window._passageTabs?.some(tab=>tab.chapter===3&&tab.range?.start===16));
  // A cena começa no versículo 16: o leitor rola até ele.
  await other.waitForFunction(()=>{const verse=document.querySelector('#passage-text .verse-text[data-verse="16"]')?.getBoundingClientRect();return verse&&verse.top>60&&verse.top<innerHeight*.8});
  await other.waitForTimeout(700);
  assert.ok(await other.evaluate(()=>{const top=document.querySelector('#passage-text .verse-text[data-verse="16"]').getBoundingClientRect().top;return top>60&&top<innerHeight*.8}),'continua no versículo 16');
  if(shots)await other.screenshot({path:path.join(shots,'celular-versiculo-16.png')});
  // “16+”: o realce vai do 16 ao fim do capítulo, some sozinho e não deixa nada selecionado.
  const lit=(target,name='is-arrival')=>target.evaluate(name=>[...document.querySelectorAll('#passage-text .verse-text.'+name)].map(node=>Number(node.dataset.verse)),name);
  assert.deepEqual(await lit(other),verses.slice(15).map(verse=>verse.number));
  await other.waitForFunction(()=>!document.querySelector('.is-arrival'));assert.deepEqual(await lit(other,'is-selected'),[]);
  // Busca rápida pelo teclado: rola até o trecho e destaca só ele, mesmo saindo de um capítulo com arte.
  const quick=async ref=>{await page.keyboard.press('Control+k');await page.locator('dialog[open] input').fill(ref);await page.locator('dialog[open] [role="option"]').first().waitFor();await page.keyboard.press('Enter')};
  await quick('Jo 5:30-31');await opened('João 5');await page.locator('#passage-text .is-arrival').first().waitFor();await page.waitForTimeout(1200);
  assert.deepEqual(await lit(page),[30,31]);assert.deepEqual(await lit(page,'is-selected'),[]);
  assert.ok(await page.evaluate(()=>{const box=document.querySelector('#passage-text').getBoundingClientRect(),verse=document.querySelector('.verse-text[data-verse="30"]').getBoundingClientRect();return verse.top>=box.top&&verse.bottom<=box.bottom}),'versículo 30 à vista');
  // Trocar de capítulo encerra o realce.
  await page.locator('#chapter-next').click();await opened('João 6');await page.locator('#passage-text .verse-text').first().waitFor();assert.deepEqual(await lit(page),[]);
  assert.deepEqual(errors,[]);console.log('PASS: passagem da imagem e modo só imagem na tela inicial');
 }finally{await browser.close();server.closeAllConnections();server.close()}
})().catch(error=>{console.error(error);process.exitCode=1;server.close()});
