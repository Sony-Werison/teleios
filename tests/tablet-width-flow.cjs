// Nenhum módulo pode passar da largura da tela, em especial no tablet em pé. Conta e nuvem simuladas.
const {chromium}=require('./support/browser.cjs');
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const http=require('node:http');
const path=require('node:path');
const root=path.resolve(__dirname,'..');
const mime={'.js':'text/javascript','.css':'text/css','.html':'text/html','.png':'image/png','.jpg':'image/jpeg','.woff2':'font/woff2','.svg':'image/svg+xml'};
const server=http.createServer(async(req,res)=>{try{const name=decodeURIComponent(new URL(req.url,'http://local.test').pathname),file=path.resolve(root,'.'+(name==='/'?'/index.html':name));if(!file.startsWith(root+path.sep))throw new Error();const body=await fs.readFile(file);res.writeHead(200,{'Content-Type':mime[path.extname(file)]||'application/octet-stream'});res.end(body)}catch{res.writeHead(404);res.end()}});
(async()=>{
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 const base='http://127.0.0.1:'+server.address().port;
 const browser=await chromium.launch(process.env.CHROME_PATH?{executablePath:process.env.CHROME_PATH}:{});
 try{
  for(const [width,height] of [[390,844],[744,1133],[800,1280],[820,1180],[1180,820]]){
   // isMobile: só assim o Chromium alarga a página inteira quando algo passa da borda, como no aparelho.
   const context=await browser.newContext({serviceWorkers:'block',locale:'pt-BR',viewport:{width,height},hasTouch:true,isMobile:true});
   await context.route('**/*',route=>{
    const url=route.request().url();if(url.startsWith(base))return route.continue();
    if(url.includes('/rest/v1/'))return route.fulfill({json:[]});
    if(url.includes('/auth/v1/user'))return route.fulfill({json:{id:'test-user',email:'test@example.invalid'}});
    return route.abort();
   });
   await context.addInitScript(()=>{const token=btoa('{"alg":"none"}')+'.'+btoa(JSON.stringify({sub:'test-user',exp:4102444800}))+'.test';localStorage.setItem('sb-jddepijzyaiufsaaazxn-auth-token',JSON.stringify({access_token:token,refresh_token:'test',expires_at:4102444800,expires_in:3600,token_type:'bearer',user:{id:'test-user',email:'test@example.invalid'}}))});
   const page=await context.newPage();page.setDefaultTimeout(8000);
   await page.goto(base+'/');await page.locator('#home-screen').waitFor({state:'visible'});await page.locator('#app-splash').waitFor({state:'detached'});
   for(const screen of ['sermons','plans','books','prayer','notebooks','search']){
    await page.evaluate(target=>document.querySelector(`.brand-nav-wrap [data-nav-target="${target}"]`).click(),screen);
    await page.locator('.sermon-library-screen:visible').first().waitFor();await page.waitForTimeout(200);
    const widths=await page.evaluate(()=>[innerWidth,document.documentElement.scrollWidth,document.body.scrollWidth,...[...document.querySelectorAll('.sermon-library-screen')].filter(node=>node.checkVisibility()).map(node=>Math.round(node.getBoundingClientRect().right))]);
    assert.ok(widths.every(value=>value<=width),`${screen} passa da largura de ${width}px: ${widths}`);
   }
   await context.close();
  }
  console.log('PASS: módulos cabem na largura do celular, do tablet em pé e do tablet deitado');
 }finally{await browser.close();server.close()}
})().catch(error=>{console.error(error);process.exit(1)});
