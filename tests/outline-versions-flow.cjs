// Versões anteriores do esboço em Chromium, com conta e nuvem simuladas. Dados fictícios.
const {chromium}=require('./support/browser.cjs');
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const http=require('node:http');
const path=require('node:path');
const root=path.resolve(__dirname,'..'),shots=process.env.SHOTS;
const mime={'.js':'text/javascript','.css':'text/css','.html':'text/html','.png':'image/png','.jpg':'image/jpeg','.woff2':'font/woff2','.svg':'image/svg+xml'};
const server=http.createServer(async(req,res)=>{try{const name=decodeURIComponent(new URL(req.url,'http://local.test').pathname),file=path.resolve(root,'.'+(name==='/'?'/index.html':name));if(!file.startsWith(root+path.sep))throw new Error();const body=await fs.readFile(file);res.setHeader('Content-Type',mime[path.extname(file)]||'application/octet-stream');res.end(body)}catch{res.writeHead(404);res.end()}});
const LIBRARY='canvas-biblico-sermon-library-v1',TRASH='canvas-biblico-sermon-trash-v1',PREFIX='canvas-biblico-outline-version-v1:';
const ago=(days,hour,minute=0)=>{const date=new Date();date.setDate(date.getDate()-days);date.setHours(hour,minute,0,0);return date.toISOString()};
const intro='<h1>A esperança que não decepciona</h1><p><strong>Texto:</strong> Romanos 5.1-11</p><h2>Introdução</h2>';
const yesterday=intro+'<p>Paulo escreve a uma igreja que conhece a tribulação e mostra que ela não apaga a esperança.</p><h2>1. Justificados pela fé</h2><p>Temos paz com Deus por meio de Jesus.</p><ul><li>Paz que não depende das circunstâncias</li><li>Acesso à graça em que estamos firmes</li></ul><h2>Conclusão</h2><p>Descanse na graça e sirva com esperança.</p>';
const older=intro+'<p>Paulo escreve a uma igreja que conhece o sofrimento.</p><blockquote>A ilustração do farol: a luz não acalma o mar, mas mostra onde está o porto.</blockquote><h2>1. Justificados pela fé</h2><p>Temos paz com Deus.</p><h2>Conclusão</h2><p>Descanse na graça.</p>';
const sermon={id:'s1',title:'A esperança que não decepciona',updatedAt:ago(1,18,2),data:{sermonTitle:'A esperança que não decepciona',lastWorkspaceTab:'esboco',sermonOutlineHtml:yesterday,sermonOutlineUpdatedAt:ago(1,18,2)}};
const key=(id,at)=>PREFIX+id+'|'+at;
(async()=>{
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 const base='http://127.0.0.1:'+server.address().port;
 const browser=await chromium.launch(process.env.CHROME_PATH?{executablePath:process.env.CHROME_PATH}:{});
 let rows=new Map([[LIBRARY,JSON.stringify([sermon])],[key('s1',ago(1,9,30)),JSON.stringify({html:older+'<p>Aplicação em aberto.</p>'})],[key('s1',ago(12,20,15)),JSON.stringify({html:older})]]);
 const versions=()=>[...rows].filter(([name])=>name.startsWith(PREFIX)).map(([name,value])=>JSON.parse(value).html);
 const open=async options=>{
  const context=await browser.newContext({serviceWorkers:'block',locale:'pt-BR',deviceScaleFactor:shots?2:1,...options});
  await context.route('**/*',route=>{
   const request=route.request(),url=request.url();if(url.startsWith(base))return route.continue();
   if(url.includes('/rest/v1/user_app_state')){
    const filter=new URL(url).searchParams.getAll('storage_key').join('&'),like=/^(not\.)?like\.(.*)%$/s.exec(filter),list=/^in\.\((.*)\)$/s.exec(filter)?.[1].split(',').map(item=>item.replace(/^"|"$/g,''));
    const match=name=>like?name.startsWith(like[2].replace(/\\(.)/g,'$1'))!==Boolean(like[1]):!list||list.includes(name);
    if(request.method()==='GET')return route.fulfill({json:[...rows].filter(([name])=>match(name)).map(([storage_key,value])=>({storage_key,value,updated_at:'2026-01-01T00:00:00Z'}))});
    if(request.method()==='DELETE'){assert.ok(filter,'exclusão sempre com filtro');for(const name of [...rows.keys()])if(match(name))rows.delete(name);return route.fulfill({json:[]})}
    for(const row of [].concat(request.postDataJSON()||[]))rows.set(row.storage_key,row.value);return route.fulfill({json:[]});
   }
   if(url.includes('/rest/v1/'))return route.fulfill({json:[]});
   if(url.includes('/auth/v1/user'))return route.fulfill({json:{id:'test-user',email:'test@example.invalid'}});
   return route.abort();
  });
  await context.addInitScript(()=>{if(localStorage.getItem('sb-jddepijzyaiufsaaazxn-auth-token'))return;const token=btoa('{"alg":"none"}')+'.'+btoa(JSON.stringify({sub:'test-user',exp:4102444800}))+'.test';localStorage.setItem('sb-jddepijzyaiufsaaazxn-auth-token',JSON.stringify({access_token:token,refresh_token:'test',expires_at:4102444800,expires_in:3600,token_type:'bearer',user:{id:'test-user',email:'test@example.invalid',app_metadata:{},user_metadata:{}}}))});
  const page=await context.newPage(),errors=[];page.setDefaultTimeout(8000);page.on('pageerror',error=>errors.push(error.message));page.errors=errors;
  await page.goto(base+'/');await page.locator('#home-screen').waitFor({state:'visible'});await page.waitForFunction(key=>localStorage.getItem(key)?.includes('s1')&&!document.body.classList.contains('auth-pending'),LIBRARY);await page.locator('#app-splash').waitFor({state:'detached'});
  return page;
 };
 const openSermon=async page=>{await page.evaluate(()=>document.querySelector('.brand-nav-wrap [data-nav-target="sermons"]').click());await page.locator('[data-open-sermon="s1"]:visible').first().click();await page.locator('#pulpit-reading').waitFor({state:'visible'})};
 const shot=async(page,name)=>{if(shots){await page.waitForTimeout(400);await page.screenshot({path:path.join(shots,name+'.png')})}};
 const until=async(check,message)=>{for(let i=0;i<100;i++){if(await check())return;await new Promise(resolve=>setTimeout(resolve,100))}assert.fail(message)};
 const dialog=page=>page.locator('#outline-versions-dialog');
 const outline=page=>page.evaluate(key=>JSON.parse(localStorage.getItem(key)).find(item=>item.id==='s1').data.sermonOutlineHtml,LIBRARY);
 try{
  const page=await open({viewport:{width:1280,height:800}});
  assert.equal(await page.evaluate(prefix=>Object.keys(localStorage).filter(name=>name.startsWith(prefix)).length,PREFIX),0,'as versões não ocupam o armazenamento local');
  await openSermon(page);
  // A primeira mudança do dia guarda o texto como estava ontem.
  await page.locator('#pulpit-reading p').last().click();await page.keyboard.press('End');await page.keyboard.type(' Cristo volta.');
  await until(()=>versions().includes(yesterday),'o texto de ontem subiu para a conta');
  assert.equal(versions().length,3,'digitar não cria uma versão por letra');
  await shot(page,'botao');
  await page.locator('[data-outline-versions]').click();await dialog(page).locator('nav button').first().waitFor();
  assert.deepEqual(await dialog(page).locator('nav h3').allTextContents().then(list=>list.length),2);
  assert.equal(await dialog(page).locator('nav h3').first().textContent(),'Ontem');
  assert.match(await dialog(page).locator('nav button').first().textContent(),/18:02/);
  assert.equal(await dialog(page).locator('article ins').textContent(),' Cristo volta.');assert.equal(await dialog(page).locator('article del').count(),0);
  await dialog(page).locator('nav button').last().click();
  assert.ok((await dialog(page).locator('article del').allTextContents()).some(text=>text.includes('ilustração do farol')));
  await shot(page,'computador-comparar');
  await dialog(page).locator('[data-version-mode="text"]').click();assert.equal(await dialog(page).locator('article').innerHTML(),older);await shot(page,'computador-texto');
  await page.evaluate(()=>document.body.classList.add('dark-theme'));await dialog(page).locator('[data-version-mode="compare"]').click();await shot(page,'computador-escuro');await page.evaluate(()=>document.body.classList.remove('dark-theme'));
  // Recuperar troca o editor e guarda o que estava lá.
  await dialog(page).locator('[data-version-restore]').click();await dialog(page).waitFor({state:'detached'});
  assert.equal(await outline(page),older);assert.match(await page.locator('#pulpit-reading').textContent(),/farol/);
  await until(()=>versions().some(html=>html.includes('Cristo volta.')),'o texto substituído também virou versão');
  await shot(page,'recuperado');
  await page.locator('.app-toast-action').click();await until(async()=>(await outline(page)).includes('Cristo volta.'),'desfazer');assert.match(await page.locator('#pulpit-reading').textContent(),/Cristo volta/);
  assert.deepEqual(page.errors,[]);

  // Outro aparelho vê as mesmas versões.
  await until(()=>[...rows].some(([name,value])=>name.includes('cloud-record')&&value.includes('Cristo volta.')),'o esboço subiu');
  const phone=await open({viewport:{width:390,height:844},hasTouch:true,isMobile:true});await openSermon(phone);
  const button=phone.locator('[data-outline-versions]');if(!await button.isVisible())await phone.locator('.pulpit-editor-toolbar .mobile-cat-trigger',{hasText:'Mais'}).tap();
  await shot(phone,'celular-botao');await button.tap();await dialog(phone).locator('nav button').first().waitFor();await shot(phone,'celular-lista');
  await dialog(phone).locator('nav button').last().tap();await dialog(phone).locator('article del').first().waitFor();await shot(phone,'celular-comparar');
  assert.ok(await phone.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await dialog(phone).locator('[data-version-back]').tap();await dialog(phone).locator('nav').waitFor({state:'visible'});await dialog(phone).locator('[data-version-close]').tap();await dialog(phone).waitFor({state:'detached'});
  assert.deepEqual(phone.errors,[]);

  // Excluir de vez leva as versões junto; a lixeira ainda não.
  await page.evaluate(()=>document.querySelector('.brand-nav-wrap [data-nav-target="sermons"]').click());
  await page.locator('.library-delete:visible').first().click();await page.locator('[data-delete-sermon="s1"]:visible').click();
  const confirm=page.locator('#app-confirm-dialog button[value="confirm"]');await page.waitForTimeout(300);if(await confirm.isVisible())await confirm.click();
  await until(()=>page.evaluate(key=>JSON.parse(localStorage.getItem(key)||'[]').length===1,TRASH),'foi para a lixeira');assert.ok(versions().length>=4);
  await page.locator('[data-notice-open-trash]').click();await page.locator('[data-empty-trash]').click();await confirm.click();
  await until(()=>versions().length===0,'as versões saíram da conta');
  assert.deepEqual(page.errors,[]);
  console.log('Versões do esboço: ok');
 }finally{await browser.close();server.close()}
})().catch(error=>{console.error(error);process.exitCode=1;server.close()});
