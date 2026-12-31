// Marcar capítulos em sequência com duas janelas abertas, com conta e nuvem simuladas. Dados fictícios.
const {chromium}=require('./support/browser.cjs');
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const http=require('node:http');
const path=require('node:path');
const root=path.resolve(__dirname,'..');
const mime={'.js':'text/javascript','.css':'text/css','.html':'text/html','.png':'image/png','.jpg':'image/jpeg','.woff2':'font/woff2','.svg':'image/svg+xml'};
const server=http.createServer(async(req,res)=>{try{const name=decodeURIComponent(new URL(req.url,'http://local.test').pathname),file=path.resolve(root,'.'+(name==='/'?'/index.html':name));if(!file.startsWith(root+path.sep))throw new Error();const body=await fs.readFile(file);res.setHeader('Content-Type',mime[path.extname(file)]||'application/octet-stream');res.end(body)}catch{res.writeHead(404);res.end()}});
const PLANS='canvas-biblico-reading-plans-v1',keys=(...list)=>list.map(chapter=>'Sl:'+chapter);
const data={[PLANS]:[{id:'p1',name:'Lectio Divina',range:'Sl 1-150',completed:keys(1,2,3),createdAt:'2026-01-01T00:00:00Z'}]};
(async()=>{
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 const base='http://127.0.0.1:'+server.address().port;
 const browser=await chromium.launch(process.env.CHROME_PATH?{executablePath:process.env.CHROME_PATH}:{});
 try{
  const context=await browser.newContext({serviceWorkers:'block',locale:'pt-BR',viewport:{width:1280,height:800}});
  let rows=Object.entries(data).map(([storage_key,value])=>({storage_key,value:JSON.stringify(value),updated_at:'2026-01-01T00:00:00.000Z'}));
  const topics=new Set();
  const announce=row=>{for(const {ws,topic,ids} of topics)ws.send(JSON.stringify([null,null,topic,'postgres_changes',{ids,data:{schema:'public',table:'user_app_state',type:'UPDATE',commit_timestamp:new Date().toISOString(),columns:['user_id','storage_key','value','updated_at'].map(name=>({name,type:'text'})),record:{user_id:'test-user',...row},old_record:{},errors:null}}]))};
  await context.routeWebSocket(/supabase\.co/,ws=>ws.onMessage(raw=>{
   const [join,ref,topic,event,payload]=JSON.parse(raw);let response={};
   if(event==='phx_join'){const bindings=(payload.config.postgres_changes||[]).map((item,index)=>({...item,id:index+1})),ids=bindings.filter(item=>item.table==='user_app_state').map(item=>item.id);if(ids.length)topics.add({ws,topic,ids});response={postgres_changes:bindings}}
   ws.send(JSON.stringify([join,ref,topic,'phx_reply',{status:'ok',response}]));
  }));
  await context.route('**/*',route=>{
   const request=route.request(),url=request.url();if(url.startsWith(base))return route.continue();
   if(url.includes('/rest/v1/user_app_state')){if(request.method()==='GET')return route.fulfill({json:rows});for(const row of [].concat(request.postDataJSON()||[]))rows=[...rows.filter(item=>item.storage_key!==row.storage_key),row];return route.fulfill({status:201,body:''})}
   if(url.includes('/rest/v1/'))return route.fulfill({json:[]});
   if(url.includes('/auth/v1/user'))return route.fulfill({json:{id:'test-user',email:'test@example.invalid'}});
   return route.abort();
  });
  await context.addInitScript(entries=>{if(sessionStorage.seeded)return;sessionStorage.seeded='1';const token=btoa('{"alg":"none"}')+'.'+btoa(JSON.stringify({sub:'test-user',exp:4102444800}))+'.test';localStorage.setItem('sb-jddepijzyaiufsaaazxn-auth-token',JSON.stringify({access_token:token,refresh_token:'test',expires_at:4102444800,expires_in:3600,token_type:'bearer',user:{id:'test-user',email:'test@example.invalid',app_metadata:{},user_metadata:{}}}));for(const [key,value] of Object.entries(entries))localStorage.setItem(key,JSON.stringify(value));localStorage.setItem('canvas-biblico-theme','dark')},data);
  await context.addInitScript(()=>{window.tones=0;const start=OscillatorNode.prototype.start;OscillatorNode.prototype.start=function(...args){window.tones++;return start.apply(this,args)}});
  const page=await context.newPage(),errors=[];page.setDefaultTimeout(8000);page.on('pageerror',error=>errors.push(error.message));
  await page.goto(base+'/');await page.locator('#home-screen').waitFor({state:'visible'});
  const other=await context.newPage();await other.goto(base+'/');await other.locator('#home-screen').waitFor({state:'visible'});
  for(let wait=0;!topics.size&&wait<50;wait++)await page.waitForTimeout(100);
  assert.ok(topics.size,'a conta avisa em tempo real');
  await page.bringToFront();
  await page.keyboard.press('Control+k');await page.keyboard.type('Lectio Divina');await page.keyboard.press('Enter');
  const chapter=number=>page.locator(`[data-rp-toggle-ch$=":${number}"]`),read=number=>chapter(number).getAttribute('aria-pressed');
  await chapter(4).waitFor();

  // Marca o 4; antes de ele chegar à conta, a outra janela recebe um aviso qualquer; marca o 5.
  await chapter(4).click();assert.equal(await read(4),'true');
  await page.waitForFunction(()=>window.tones>0);
  announce({storage_key:'canvas-biblico-aviso-de-teste',value:'"qualquer"',updated_at:new Date().toISOString()});
  await page.waitForTimeout(500);
  await chapter(5).click();
  assert.deepEqual([await read(4),await read(5)],['true','true'],'marcar o 5 não desmarca o 4');
  await page.waitForTimeout(2000);
  assert.deepEqual(JSON.parse(rows.find(row=>row.storage_key===PLANS).value)[0].completed,keys(1,2,3,4,5),'a conta recebe os dois');

  // O "plim" toca ao marcar, não ao desmarcar.
  const tones=await page.evaluate(()=>window.tones);assert.ok(tones>0);
  await chapter(5).click();assert.equal(await read(5),'false');await page.waitForTimeout(200);
  assert.equal(await page.evaluate(()=>window.tones),tones,'desmarcar é silencioso');
  await page.locator('[data-rp-mark-next]').first().click();assert.equal(await read(5),'true');
  await page.waitForFunction(before=>window.tones>before,tones);
  // No celular, voltar e as ações do plano cabem em uma linha, sem cobrir a conta.
  if(process.env.SHOTS)await page.screenshot({path:process.env.SHOTS+'/plano-computador.png'});
  for(const width of [390,360]){await page.setViewportSize({width,height:844});await page.waitForTimeout(300);const right=await page.locator('.rp-detail-nav button').evaluateAll(items=>Math.max(...items.map(item=>item.getBoundingClientRect().right)));assert.ok(right<=width-44,`ações até ${right} de ${width}`);}
  if(process.env.SHOTS)await page.screenshot({path:process.env.SHOTS+'/plano-celular.png'});
  assert.deepEqual(errors,[]);
  console.log('Planos de leitura: marcações em sequência e som conferidos.');
 }finally{await browser.close();server.close()}
})().catch(error=>{console.error(error);process.exitCode=1;server.close()});
