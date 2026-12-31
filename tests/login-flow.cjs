// Tela de login em Chromium, com a autenticação simulada. Dados fictícios.
const {chromium}=require('./support/browser.cjs');
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const http=require('node:http');
const path=require('node:path');
const root=path.resolve(__dirname,'..');
const mime={'.js':'text/javascript','.css':'text/css','.html':'text/html','.png':'image/png','.woff2':'font/woff2'};
const server=http.createServer(async(req,res)=>{try{const name=decodeURIComponent(new URL(req.url,'http://local.test').pathname),file=path.resolve(root,'.'+(name==='/'?'/index.html':name));if(!file.startsWith(root+path.sep))throw new Error();const body=await fs.readFile(file);res.setHeader('Content-Type',mime[path.extname(file)]||'application/octet-stream');res.end(body)}catch{res.writeHead(404);res.end()}});
const user={id:'test-user',email:'test@example.invalid',app_metadata:{},user_metadata:{},identities:[{id:'1'}]};
(async()=>{
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 const base='http://127.0.0.1:'+server.address().port;
 const browser=await chromium.launch(process.env.CHROME_PATH?{executablePath:process.env.CHROME_PATH}:{});
 try{
  for(const options of [{viewport:{width:1280,height:800}},{viewport:{width:390,height:844},isMobile:true,hasTouch:true}]){
   const context=await browser.newContext({serviceWorkers:'block',locale:'pt-BR',reducedMotion:'reduce',...options}),calls=[];
   await context.route('**/*',async route=>{
    const request=route.request(),url=new URL(request.url());if(request.url().startsWith(base))return route.continue();
    if(request.method()==='OPTIONS')return route.fulfill({status:200,headers:{'access-control-allow-origin':'*','access-control-allow-headers':'*','access-control-allow-methods':'*'}});
    if(url.pathname.startsWith('/auth/v1/'))calls.push(url.pathname.slice(9)+(url.searchParams.get('provider')||''));
    if(url.pathname==='/auth/v1/authorize')return route.fulfill({contentType:'text/html',body:'google'});
    if(url.pathname==='/auth/v1/recover')return route.fulfill({json:{}});
    if(url.pathname==='/auth/v1/signup')return route.fulfill({json:user});
    if(url.pathname==='/auth/v1/user')return route.fulfill({json:user});
    if(url.pathname==='/auth/v1/token'){
     if(request.postDataJSON().password!=='senha-certa')return route.fulfill({status:400,json:{error:'invalid_grant',error_description:'Invalid login credentials',msg:'Invalid login credentials'}});
     const access_token=btoa('{"alg":"none"}')+'.'+btoa(JSON.stringify({sub:user.id,exp:4102444800}))+'.test';return route.fulfill({json:{access_token,refresh_token:'test',expires_at:4102444800,expires_in:3600,token_type:'bearer',user}});
    }
    if(url.pathname.startsWith('/rest/v1/'))return route.fulfill({json:[]});
    return route.abort();
   });
   const page=await context.newPage(),errors=[];page.setDefaultTimeout(9000);page.on('pageerror',error=>errors.push(error.message));
   const title=page.locator('#auth-gate-title'),email=page.locator('#auth-email'),password=page.locator('#auth-password'),submit=page.locator('#auth-email-submit'),status=page.locator('#auth-gate-status'),google=page.locator('[data-auth-provider=google]'),change=page.locator('#auth-mode-switch'),forgot=page.locator('#auth-mode-recovery');
   await page.goto(base+'/');await email.waitFor();await page.waitForFunction(()=>!document.getElementById('app-splash'));
   assert.equal(await title.innerText(),'Entre na sua conta');
   assert.equal(await page.locator('.auth-story').isVisible(),!options.isMobile,'a apresentação só aparece com espaço');
   assert.equal(await page.evaluate(()=>{const gate=document.getElementById('auth-gate');return gate.scrollWidth>gate.clientWidth||gate.scrollHeight>gate.clientHeight}),false,'cabe sem rolagem');
   // Tema e senha visível.
   await page.locator('.auth-theme').click();assert.equal(await page.evaluate(()=>document.documentElement.dataset.theme),'dark');await page.locator('.auth-theme').click();
   await password.fill('segredo');await page.locator('#auth-password-reveal').click();assert.equal(await password.getAttribute('type'),'text');
   // Recuperação: só o e-mail.
   await forgot.click();assert.equal(await title.innerText(),'Recuperar senha');assert.equal(await password.isVisible(),false);assert.equal(await google.isVisible(),false);assert.equal(await password.getAttribute('type'),'password','a senha volta a ficar oculta');
   await email.fill('test@example.invalid');await submit.click();await page.waitForFunction(()=>/Se houver uma conta/.test(document.getElementById('auth-gate-status').textContent));assert.ok(calls.includes('recover'));
   await change.click();assert.equal(await title.innerText(),'Entre na sua conta');assert.ok(await google.isVisible());assert.equal(await status.innerText(),'');
   // Cadastro, com reenvio da confirmação.
   await change.click();assert.equal(await title.innerText(),'Criar sua conta');assert.equal(await forgot.isVisible(),false);assert.equal(await password.getAttribute('autocomplete'),'new-password');
   await password.fill('senha-certa');await submit.click();await page.getByRole('button',{name:'Reenviar e-mail de confirmação'}).waitFor();assert.ok(calls.includes('signup'));
   await change.click();
   // Google.
   await google.click();await page.waitForURL(/authorize/);assert.ok(calls.includes('authorizegoogle'));
   await page.goto(base+'/');await email.waitFor();await page.waitForFunction(()=>!document.getElementById('app-splash'));
   // Senha errada e, depois, a certa.
   await email.fill('test@example.invalid');await password.fill('senha-errada');await submit.click();await page.waitForFunction(()=>document.getElementById('auth-gate-status').dataset.error==='true');assert.match(await status.innerText(),/incorretos/);
   await password.fill('senha-certa');await password.press('Enter');await page.locator('#auth-gate').waitFor({state:'hidden'});await page.locator('#home-screen').waitFor();
   assert.deepEqual(errors,[]);await context.close();
  }
  // A apresentação acompanha o formulário de tablet em pé para cima, sem sobrar nada para os lados.
  {const context=await browser.newContext({serviceWorkers:'block',reducedMotion:'reduce'});await context.route('**/*',route=>route.request().url().startsWith(base)?route.continue():route.abort());const page=await context.newPage();await page.goto(base+'/');await page.locator('#auth-email').waitFor();
   for(const [width,height,story] of [[360,640,false],[600,960,false],[768,1024,true],[820,1180,true],[844,390,true],[1024,768,true],[1366,650,true]]){await page.setViewportSize({width,height});const name=width+'x'+height;assert.equal(await page.locator('.auth-story').isVisible(),story,name);assert.ok(await page.locator('.auth-brand').isVisible(),name);assert.equal(await page.evaluate(()=>{const gate=document.getElementById('auth-gate');return gate.scrollWidth>gate.clientWidth}),false,name)}
   await context.close()}
  console.log('PASS: login — entrar, cadastro, recuperação, Google, tema e senha visível, no computador e no celular');
 }finally{await browser.close();server.closeAllConnections();await new Promise(resolve=>server.close(resolve))}
})().catch(error=>{console.error(error);server.close();process.exitCode=1});
