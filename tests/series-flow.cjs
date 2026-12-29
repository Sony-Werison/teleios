// Séries e aulas em Chromium, com conta e nuvem simuladas.
const {chromium}=require('playwright');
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
  const names=()=>page.locator('.series-block').first().locator('.library-row-title-text').allTextContents();
  const rowMenu=async(title,action)=>{await page.getByRole('button',{name:'Opções para '+title}).click();await page.getByRole('button',{name:action,exact:true}).click()};
  const seriesMenu=async action=>{await page.getByRole('button',{name:'Opções da série Cartas de João'}).click();await page.getByRole('button',{name:action,exact:true}).click()};
  const tabs=()=>page.locator('.sermon-step:visible').allTextContents();

  await page.locator('[data-home-target="sermons"]').click();await library.waitFor({state:'visible'});
  // Um diagrama aberto não pode vazar para a aula.
  await page.locator('[data-open-sermon="s3"]').click();await page.locator('[data-workspace-tab="diagram"]').click();
  await page.goBack();await library.waitFor({state:'visible'});

  await page.locator('[data-library-view="series"]').click();await page.getByRole('button',{name:'Criar primeira série'}).click();
  await page.locator('#app-prompt-input').fill('Cartas de João');await page.keyboard.press('Enter');
  await page.locator('#library-series-dialog input[value="s1"]').check();await page.locator('#library-series-dialog input[value="s2"]').check();
  await page.getByRole('button',{name:'Adicionar (2)'}).click();
  assert.deepEqual(await names(),['Andar na luz','O advogado']);
  await seriesMenu('Ordenar por data');assert.deepEqual(await names(),['O advogado','Andar na luz']);
  await rowMenu('Andar na luz','Mover para cima');assert.deepEqual(await names(),['Andar na luz','O advogado']);

  await seriesMenu('Nova aula na série');await page.locator('#app-prompt-input').fill('Contexto das cartas');await page.keyboard.press('Enter');
  const goal=page.locator('[data-sermon-field="form_aula_objetivo"]');await goal.fill('Situar as cartas');
  assert.deepEqual(await tabs(),['Bíblia','Plano','Esboço','Apresentação'],'a aula não tem diagrama nem fluxo');
  assert.equal(await page.locator('#production-workspace').isVisible(),false);
  let lesson=(await read())['Contexto das cartas'];
  assert.equal(lesson.kind,'lesson');assert.equal(lesson.seriesOrder,3);assert.equal(lesson.data.form_aula_objetivo,'Situar as cartas');

  await page.goBack();await library.waitFor({state:'visible'});
  await rowMenu('Contexto das cartas','Alterar propriedades');await page.locator('#sermon-properties-dialog [name=location]').fill('Escola bíblica');
  assert.equal(await page.locator('#sermon-properties-dialog [name=structureProfile]').isVisible(),false);
  await page.getByRole('button',{name:'Salvar propriedades'}).click();
  lesson=(await read())['Contexto das cartas'];assert.equal(lesson.data.form_locais,'Escola bíblica');assert.equal(lesson.data.structureProfileId,'none');
  await page.locator('[data-library-view="table"]').click();await page.locator('#sermon-library-kind').selectOption('lesson');
  assert.equal(await page.locator('[data-sermon-row]').count(),1);

  await rowMenu('Contexto das cartas','Converter em sermão');await page.locator('#sermon-library-kind').selectOption('');
  await page.locator('[data-open-sermon]',{hasText:'Contexto das cartas'}).click();await page.locator('#pulpit-sermon-title').waitFor({state:'visible'});
  assert.deepEqual(await tabs(),['Bíblia','Diagrama','Fluxo','Esboço','Púlpito']);
  assert.equal((await read())['Contexto das cartas'].data.form_aula_objetivo,'Situar as cartas','a conversão não apaga o plano');

  await page.waitForTimeout(1500);await page.reload();await home.waitFor({state:'visible'});
  await page.locator('[data-home-target="sermons"]').click();await page.locator('[data-library-view="series"]').click();
  assert.deepEqual(await names(),['Andar na luz','O advogado','Contexto das cartas'],'a série continua após recarregar');
  await rowMenu('O advogado','Mover para a lixeira');await page.locator('#app-confirm-dialog button[value="confirm"]').click();
  await page.locator('[data-notice-undo]').click();assert.equal((await names()).length,3,'restaurar devolve à série');
  await seriesMenu('Excluir série');await page.locator('#app-confirm-dialog button[value="confirm"]').click();
  await page.getByText('Nenhuma série ainda').waitFor();const after=await read();assert.equal(Object.keys(after).length,4);assert.ok(Object.values(after).every(item=>!item.seriesId),'os itens ficam na biblioteca');
  assert.deepEqual(errors,[]);console.log('PASS: séries, aulas e conversão entre os tipos');
 }finally{await browser.close();server.closeAllConnections();server.close()}
})().catch(error=>{console.error(error);process.exitCode=1;server.close()});
