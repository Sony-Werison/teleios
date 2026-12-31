const {chromium}=require('./support/browser.cjs');
const fs=require('node:fs/promises');
const http=require('node:http');
const path=require('node:path');
const root=path.resolve(__dirname,'..');
const sermon={id:'genre-test',title:'Teste de gênero',data:{sermonTitle:'Teste de gênero'}};
let cloudRows=[{storage_key:'canvas-biblico-sermon-library-v1',value:JSON.stringify([sermon])}];
const server=http.createServer(async(req,res)=>{
 try{
  const pathname=decodeURIComponent(new URL(req.url,'http://test').pathname);
  const file=path.resolve(root,'.'+(pathname==='/'?'/index.html':pathname));
  if(!file.startsWith(root+path.sep)){res.writeHead(403);res.end();return}
  res.setHeader('Content-Type',({'.js':'text/javascript','.css':'text/css','.html':'text/html'})[path.extname(file)]||'application/octet-stream');
  res.end(await fs.readFile(file));
 }catch{res.writeHead(404);res.end()}
});
(async()=>{
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 const base='http://127.0.0.1:'+server.address().port;
 const executablePath=process.env.CHROME_PATH||(process.platform==='win32'?'C:/Program Files/Google/Chrome/Application/chrome.exe':'/usr/bin/chromium');
 const browser=await chromium.launch({executablePath,headless:true});
 try{
  const context=await browser.newContext({serviceWorkers:'block'});
  await context.route('**/*',async route=>{
   const url=route.request().url();
   if(url.startsWith(base))return route.continue();
   if(url.includes('.supabase.co')){
    if(url.includes('/rest/v1/')){
     if(route.request().method()!=='GET'){
      for(const row of route.request().postDataJSON()||[]){cloudRows=cloudRows.filter(item=>item.storage_key!==row.storage_key);cloudRows.push(row)}
      return route.fulfill({json:[]});
     }
     return route.fulfill({json:cloudRows});
    }
    if(url.includes('/auth/v1/user'))return route.fulfill({json:{id:'genre-test-user',email:'genre-test@example.invalid'}});
   }
   if(url.endsWith('/versions'))return route.fulfill({json:[{version:'nvi'}]});
   if(url.endsWith('/books'))return route.fulfill({json:[{name:'João',abbrev:{pt:'jo'},chapters:21}]});
   if(url.includes('/verses/'))return route.fulfill({json:{verses:[{number:1,text:'No princípio era o Verbo.'}]}});
   return route.abort();
  });
  await context.addInitScript(()=>{
   const token=btoa(JSON.stringify({alg:'none'}))+'.'+btoa(JSON.stringify({sub:'genre-test-user',exp:4102444800}))+'.test';
   localStorage.setItem('sb-jddepijzyaiufsaaazxn-auth-token',JSON.stringify({access_token:token,refresh_token:'test-only',expires_at:4102444800,expires_in:999999,token_type:'bearer',user:{id:'genre-test-user',email:'genre-test@example.invalid'}}));
  });
  const page=await context.newPage();page.setDefaultTimeout(10000);
  await page.goto(base,{waitUntil:'domcontentloaded'});
  await page.locator('.library-row-open').filter({hasText:'Teste de gênero'}).waitFor();
  if(await page.locator('[data-tutorial-close]').isVisible())await page.locator('[data-tutorial-close]').click();
  await page.locator('.library-row-open').filter({hasText:'Teste de gênero'}).click();
  await page.locator('.sermon-steps [data-stage="passagem"]').click();
  const selector=page.locator('[data-form-section="generoPassagem"] [data-sermon-genre-selector]');
  await selector.waitFor({state:'visible'});
  if(await selector.inputValue()!=='nar')throw Error('The genre should be presumed from the selected Bible book; got '+await selector.inputValue()+'.');
  await selector.selectOption('ep');
  await page.locator('[data-form-section="generoPassagem"] .genre-questions').waitFor({state:'visible'});
  if(await selector.inputValue()!=='ep')throw Error('The passage genre selector did not retain the selected genre.');
  console.log('The passage genre selector renders, accepts a choice, and shows its questions.');
  await context.close();
 }finally{await browser.close();await new Promise(resolve=>server.close(resolve))}
})().catch(error=>{console.error(error);process.exitCode=1});
