const {chromium}=require('./support/browser.cjs');
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const JSZip=require('jszip');
const http=require('node:http');
const path=require('node:path');
const root=path.resolve(__dirname,'..');
const server=http.createServer(async(req,res)=>{
 try{const name=decodeURIComponent(new URL(req.url,'http://local.test').pathname),file=path.resolve(root,'.'+(name==='/'?'/index.html':name));if(!file.startsWith(root+path.sep)){res.writeHead(403);res.end();return}const mime={'.js':'text/javascript','.css':'text/css','.html':'text/html','.woff2':'font/woff2','.png':'image/png','.jpg':'image/jpeg','.svg':'image/svg+xml'};res.setHeader('Content-Type',mime[path.extname(file)]||'application/octet-stream');res.end(await fs.readFile(file))}catch{res.writeHead(404);res.end()}
});
(async()=>{
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const baseURL='http://127.0.0.1:'+server.address().port;
const browser=await chromium.launch({executablePath:process.env.CHROME_PATH||'/usr/bin/chromium',headless:true});
try{
 const context=await browser.newContext({serviceWorkers:'block'});
 const errors=[];
 const books=[{name:'João',abbrev:{pt:'jo'},chapters:21},{name:'1 Coríntios',abbrev:{pt:'1co'},chapters:16},{name:'Gênesis',abbrev:{pt:'gn'},chapters:50}];
 const records=[{id:'feedback-test',title:'Estudo de teste',data:{sermonTitle:'Estudo de teste',sermonOutlineHtml:'<h1>Introdução</h1><p>Texto inicial</p><h2>Aplicação</h2><p>Outro trecho</p>'}}];
 await context.route('**/*',async route=>{const url=route.request().url();if(url.startsWith(baseURL))return route.continue();if(url.includes('.supabase.co')){if(url.includes('/rest/v1/'))return route.fulfill({json:route.request().method()==='GET'?[{storage_key:'canvas-biblico-sermon-library-v1',value:JSON.stringify(records)}]:[]});if(url.includes('/auth/v1/user'))return route.fulfill({json:{id:'test-user',email:'test@example.invalid'}})}if(url.endsWith('/versions'))return route.fulfill({json:[{version:'nvi'}]});if(url.endsWith('/books'))return route.fulfill({json:books});if(url.includes('/verses/'))return route.fulfill({json:{verses:[{number:1,text:'No princípio era o Verbo.'},{number:2,text:'Ele estava com Deus.'}]}});return route.abort()});
 await context.addInitScript(()=>{
  if(sessionStorage.getItem('feedback-seeded'))return;sessionStorage.setItem('feedback-seeded','1');
  const token=btoa(JSON.stringify({alg:'none'}))+'.'+btoa(JSON.stringify({sub:'test-user',exp:4102444800}))+'.test';
  localStorage.setItem('sb-jddepijzyaiufsaaazxn-auth-token',JSON.stringify({access_token:token,refresh_token:'test-only',expires_at:4102444800,expires_in:999999,token_type:'bearer',user:{id:'test-user',email:'test@example.invalid'}}));
  localStorage.setItem('canvas-biblico-sermon-library-v1',JSON.stringify([{id:'feedback-test',title:'Estudo de teste',data:{sermonTitle:'Estudo de teste',sermonOutlineHtml:'<h1>Introdução</h1><p>Texto inicial</p><h2>Aplicação</h2><p>Outro trecho</p>'}}]));
 });
 const page=await context.newPage();page.setDefaultTimeout(12000);page.on('pageerror',e=>{errors.push(e.message);console.error('PAGE ERROR',e.stack)});
 await page.goto(baseURL+'/',{waitUntil:'domcontentloaded'});
 await page.locator('.library-row-open').first().waitFor({state:'visible'});
 await page.locator('[data-tutorial-close]').click();
 assert.equal(await page.getByRole('columnheader',{name:'Passagem / tema',exact:true}).count(),0);
 await page.getByRole('button',{name:'Cadernos',exact:true}).click();
 await page.getByRole('heading',{name:'Biblioteca de cadernos'}).waitFor();
 page.once('dialog',dialog=>dialog.accept('Caderno de teste'));await page.locator('[data-notebook-manage="create"]').click();assert.equal(await page.locator('[data-notebook-library-select]').inputValue(),'Caderno de teste');
 await page.locator('[data-notebook-library-close]').click();
 await page.locator('.library-row-open').first().click();
 await page.locator('.sermon-steps [data-workspace-tab="bible"]').click();await page.locator('#passage-text .verse-number').first().click();await page.keyboard.press('Escape');assert.equal(await page.locator('#passage-text .is-selected').count(),0,'Escape clears verse selections');
 await page.locator('#passage-title-trigger').click();await page.locator('#passage-picker-search').fill('Gn 1');await page.locator('#picker-search-submit').click();
 await page.locator('.sermon-steps [data-stage="leitura-livro"]').click();
 await page.locator('[data-stage-book="jo"]').click();await page.locator('textarea[data-sermon-field]').first().fill('Resposta sobre João');
 await page.locator('[data-stage-book="gn"]').click();assert.equal(await page.locator('textarea[data-sermon-field]').first().inputValue(),'','different books have independent answers');await page.locator('textarea[data-sermon-field]').first().fill('Resposta sobre Gênesis');await page.locator('[data-stage-book="jo"]').click();assert.equal(await page.locator('textarea[data-sermon-field]').first().inputValue(),'Resposta sobre João');
 await page.locator('[data-related-all]').first().click();const related=page.locator('.related-questions-pane textarea[data-related-answer]').first();await related.fill('Resposta editada nas questões relacionadas');assert.ok(await page.evaluate(()=>JSON.parse(localStorage.getItem('canvas-biblico-sermon-library-v1')).some(record=>Object.values(record.data).includes('Resposta editada nas questões relacionadas'))),'inline related answer saved');await page.locator('.related-questions-pane .related-questions-close').click();
 await page.locator('#sermon-properties-tab').click();
 const profile=page.locator('[data-stage-structure-profile]');const original=await profile.inputValue(),options=await profile.locator('option').evaluateAll(options=>options.map(option=>option.value));
 let navigations=0;page.on('framenavigated',()=>navigations++);
 await profile.selectOption(options.find(value=>value!==original));await page.locator('[data-stage-structure-profile]').selectOption(original);assert.equal(navigations,0,'profiles update without reload');
 for(let i=0;i<6;i++){await page.locator('.sermon-steps [data-workspace-tab="diagram"]').click();await page.locator('#sermon-properties-tab').click()}
 assert.equal(await page.locator('#workflow-layout > .dock-pane').count(),1,'top tabs never create splits');
 await page.locator('.sermon-steps [data-stage="esboco"]').click();
 const reading=page.locator('#pulpit-reading');await reading.waitFor({state:'visible'});
 await reading.fill('');await reading.pressSequentially('1co 10:31',{delay:30});
 assert.equal(await reading.locator('a').count(),0,'no links while still typing reference');
 await reading.pressSequentially(' ');assert.equal(await reading.locator('a').count(),1,'space completes link');
 await reading.pressSequentially('palavra');assert.match(await reading.innerText(),/1co 10:31\s+palavra/,'caret stays after completed reference');
 await reading.locator('a').click();await reading.press('Escape');
 await page.evaluate(()=>{const link=document.querySelector('#pulpit-reading a');const range=document.createRange();range.selectNodeContents(link);const selection=getSelection();selection.removeAllRanges();selection.addRange(range)});
 await page.locator('[data-unlink-reference]').click();assert.equal(await reading.locator('a').count(),0);
 await page.locator('.sermon-steps [data-stage="pulpito"]').click();
 assert.equal(await page.locator('[data-viewer-setting="displayMode"]').count(),0);
 assert.equal(await page.locator('[data-viewer-setting="fontSize"]').count(),0);
 await page.locator('[data-viewer-zoom]').fill('125');
 await page.locator('[data-viewer-action="settings"]').click();await page.locator('[data-value="full"]').click();
 for(const family of ['display','lora','baskerville']){await page.locator('[data-viewer-setting="fontFamily"][data-value="'+family+'"]').click();assert.ok(await page.evaluate(async family=>{const name={display:'Poppins',lora:'Lora',baskerville:'Baskerville'}[family];return (await document.fonts.load('20px '+name)).length>0},family),'bundled font loads')}

 assert.ok(await page.locator('.viewer-heading-index .viewer-history-item').count()>0,'heading index generated');
 await page.locator('#viewer-settings [data-viewer-action="close"]').click();
 await page.screenshot({animations:'disabled',path:'/tmp/teleios-viewer-light.png'});
 await page.locator('.theme-button').first().click();await page.setViewportSize({width:390,height:844});const zoomBox=await page.locator('[data-viewer-zoom]').boundingBox();assert.ok(zoomBox.y+zoomBox.height<=844,'viewer zoom remains in the available mobile viewport');
 await page.screenshot({animations:'disabled',path:'/tmp/teleios-viewer-mobile.png'});await page.setViewportSize({width:1280,height:720});
 await page.locator('.theme-button').first().click();
 await page.locator('.sermon-steps [data-workspace-tab="diagram"]').click();await page.locator('.diagram-empty-passage').click();await page.locator('#passage-picker-search').fill('Jo 1:1-2');await page.locator('#picker-search-submit').click();
 await page.locator('#board .item').first().waitFor();assert.ok(await page.locator('#board .item').count()>5);
 await page.locator('#board .item').nth(1).click();
 await page.locator('[popovertarget="diagram-format"]').click();await page.locator('#apply-highlight').click();await page.getByRole('button',{name:'+ Cor personalizada',exact:true}).click();await page.locator('[data-color-hex]').fill('#ff9900');await page.locator('[data-color-favorite]').click();assert.equal(await page.locator('.app-color-favorites button').first().getAttribute('aria-label'),'Favorita 1 #ff9900');await page.locator('[data-color-apply]').click();
 assert.ok(await page.locator('#board div.diagram-word-marks > div').count()>0,'highlight applied');
 await page.locator('[popovertarget="diagram-annotate"]').click();await page.locator('#diagram-note-menu').click();await page.locator('#note-text').fill('Anotação de teste');await page.locator('#diagram-note-editor button[type="submit"]').click();
 const note=page.locator('#board .item.note');await note.waitFor();await note.locator('.note-resize-handle').scrollIntoViewIfNeeded();const handle=await note.locator('.note-resize-handle').boundingBox();const before=await note.boundingBox();await page.mouse.move(handle.x+handle.width/2,handle.y+handle.height/2);await page.mouse.down();await page.mouse.move(handle.x+70,handle.y+40);await page.mouse.up();assert.ok((await note.boundingBox()).width>before.width,'notes resize');
 await page.locator('#fit-height').evaluate(button=>button.click());
 await page.locator('#diagram-animations-toggle').click();const firstAnimation=page.locator('.diagram-animation-start').first();await firstAnimation.selectOption('slideStart');assert.ok(await page.locator('.diagram-animation-slide').count()>0);
 const [download]=await Promise.all([page.waitForEvent('download'),page.locator('#diagram-export-pptx').click()]);const zip=await JSZip.loadAsync(await fs.readFile(await download.path()));const xml=await zip.file('ppt/slides/slide2.xml').async('string');assert.match(xml,/<p:timing>/);assert.match(xml,/nodeType="mainSeq"/);assert.match(xml,/<p:cTn id="\d+" fill="hold"><p:stCondLst><p:cond delay="0"/,'automatic slide animation');
 await page.screenshot({animations:'disabled',path:'/tmp/teleios-feedback.png'});
 assert.deepEqual(errors,[]);console.log('PASS: biblioteca, cadernos, perfis sem recarga, abas sem divisões, edição de referências, fontes, zoom, realce, notas redimensionáveis e animação no PowerPoint');
}finally{await browser.close();server.closeAllConnections();await new Promise(resolve=>server.close(resolve))}
})().catch(e=>{console.error(e);server.close();process.exitCode=1});
