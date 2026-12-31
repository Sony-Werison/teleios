// Navegação, busca rápida, sermões e backup em Chromium, com conta e nuvem simuladas.
const {chromium}=require('./support/browser.cjs');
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
  const day=offset=>{const date=new Date();date.setDate(date.getDate()+offset);return `${date.getFullYear()}-${String(date.getMonth()+1).padStart(2,'0')}-${String(date.getDate()).padStart(2,'0')}`};
  const sermons=[{id:'s1',title:'A esperança viva',updatedAt:'2026-01-02T00:00:00Z',data:{sermonTitle:'A esperança viva',form_dataPregacao:day(3)}},{id:'s2',title:'O bom pastor',updatedAt:'2026-01-01T00:00:00Z',data:{sermonTitle:'O bom pastor'}}];
  let rows=[{storage_key:LIB,value:JSON.stringify(sermons)},{storage_key:'canvas-biblico-home-shortcuts-v1',value:JSON.stringify({version:1,items:[{kind:'auto',auto:'next-sermon'}]})}];
  await context.route('**/*',route=>{
   const url=route.request().url();if(url.startsWith(base))return route.continue();
   if(url.includes('/rest/v1/')){if(route.request().method()==='GET')return route.fulfill({json:rows});for(const row of [].concat(route.request().postDataJSON()||[]))rows=[...rows.filter(item=>item.storage_key!==row.storage_key),row];return route.fulfill({json:[]})}
   if(url.includes('/auth/v1/user'))return route.fulfill({json:{id:'test-user',email:'test@example.invalid'}});
   return route.abort();
  });
  await context.addInitScript(({key,value})=>{if(sessionStorage.seeded)return;sessionStorage.seeded='1';const token=btoa('{"alg":"none"}')+'.'+btoa(JSON.stringify({sub:'test-user',exp:4102444800}))+'.test';localStorage.setItem('sb-jddepijzyaiufsaaazxn-auth-token',JSON.stringify({access_token:token,refresh_token:'test',expires_at:4102444800,expires_in:999999,token_type:'bearer',user:{id:'test-user',email:'test@example.invalid'}}));localStorage.setItem(key,value)},{key:LIB,value:JSON.stringify(sermons)});
  const page=await context.newPage(),errors=[];page.setDefaultTimeout(8000);page.on('pageerror',error=>errors.push(error.message));
  await page.goto(base+'/');
  const home=page.locator('#home-screen'),library=page.locator('#sermon-library-screen');
  await home.waitFor({state:'visible'});await page.waitForFunction(()=>history.state?.teleios?.screen==='home');
  await page.getByText('Próxima pregação · em 3 dias').waitFor();

  await page.keyboard.press('Control+k');await page.keyboard.type('esperanca');await page.keyboard.press('Enter');
  await page.waitForFunction(()=>history.state?.teleios?.sermonId==='s1');
  await page.goBack();await home.waitFor({state:'visible'});
  await page.goForward();await page.locator('#pulpit-sermon-title').waitFor({state:'visible'});
  await page.goBack();await home.waitFor({state:'visible'});

  await page.locator('[data-home-target="sermons"]').click();await library.waitFor({state:'visible'});
  await page.keyboard.press('Control+k');await page.goBack();
  assert.equal(await page.locator('#quick-search-dialog').isVisible(),false,'Voltar fecha a janela aberta');assert.ok(await library.isVisible(),'e mantém a tela');

  await page.locator('[data-library-sort-by="title"]').click();
  assert.equal(await page.locator('th[aria-sort="ascending"]').count(),1);
  await page.locator('#sermon-library-search').fill('ESPERANCA');assert.equal(await page.locator('[data-sermon-row]').count(),1);
  await page.locator('#sermon-library-search').fill('zzz');await page.locator('[data-library-clear-search]').click();assert.equal(await page.locator('[data-sermon-row]').count(),2);

  await page.locator('[data-library-view="calendar"]').click();await page.locator(`[data-library-create-date="${day(0)}"]`).click();
  await page.locator('#app-prompt-input').fill('Sermão de hoje');await page.keyboard.press('Enter');
  const [year,month,date]=day(0).split('-');
  await page.waitForFunction(value=>document.querySelector('[data-pulpit-record="form_dataPregacao"]')?.value===value,`${date}/${month}/${year}`);

  await page.locator('#cloud-account-button').click();await page.locator('.app-header [data-account-settings]').click();
  const [saved]=await Promise.all([page.waitForEvent('download'),page.locator('#backup-export').click()]);
  const backup=JSON.parse(await fs.readFile(await saved.path(),'utf8')),list=JSON.parse(backup.data[LIB]);
  assert.equal(list.length,3);assert.ok(!JSON.stringify(backup).includes('access_token'),'a sessão não vai para o arquivo');
  list.push({id:'s9',title:'Vindo do backup',updatedAt:'2026-01-01T00:00:00Z',data:{sermonTitle:'Vindo do backup'}});backup.data[LIB]=JSON.stringify(list);
  await page.locator('#backup-import').setInputFiles({name:'backup.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(backup))});
  await Promise.all([page.waitForEvent('load'),page.locator('#app-confirm-dialog button[value="confirm"]').click()]);
  await home.waitFor({state:'visible'});
  assert.equal(await page.evaluate(key=>JSON.parse(localStorage.getItem(key)).length,LIB),4,'o sermão restaurado continua após recarregar');
  assert.deepEqual(errors,[]);console.log('PASS: Voltar, busca rápida, biblioteca, calendário e backup');
 }finally{await browser.close();server.closeAllConnections();server.close()}
})().catch(error=>{console.error(error);process.exitCode=1;server.close()});
