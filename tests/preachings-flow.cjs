// Histórico de pregações em Chromium, com conta e nuvem simuladas. Hoje é 10/06/2026.
const {chromium}=require('./support/browser.cjs');
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const http=require('node:http');
const path=require('node:path');
const root=path.resolve(__dirname,'..'),shots=process.env.SHOTS;
const mime={'.js':'text/javascript','.css':'text/css','.html':'text/html','.png':'image/png','.jpg':'image/jpeg','.woff2':'font/woff2','.svg':'image/svg+xml'};
const server=http.createServer(async(req,res)=>{try{const name=decodeURIComponent(new URL(req.url,'http://local.test').pathname),file=path.resolve(root,'.'+(name==='/'?'/index.html':name));if(!file.startsWith(root+path.sep))throw new Error();const body=await fs.readFile(file);res.setHeader('Content-Type',mime[path.extname(file)]||'application/octet-stream');res.end(body)}catch{res.writeHead(404);res.end()}});
const LIB='canvas-biblico-sermon-library-v1';
(async()=>{
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 const base='http://127.0.0.1:'+server.address().port;
 const browser=await chromium.launch({executablePath:process.env.CHROME_PATH||'/usr/bin/chromium'});
 try{
  for(const phone of [false,true]){
   const context=await browser.newContext({serviceWorkers:'block',locale:'pt-BR',timezoneId:'America/Sao_Paulo',colorScheme:'light',deviceScaleFactor:shots?2:1,...(phone?{viewport:{width:390,height:844},hasTouch:true,isMobile:true}:{viewport:{width:1280,height:860}})});
   await context.clock.install({time:new Date('2026-06-10T15:00:00Z')});
   const sermon=(id,title,date,place,extra={})=>({id,title,updatedAt:'2026-01-01T00:00:00Z',data:{sermonTitle:title,form_dataPregacao:date,form_locais:place,sermonOutlineHtml:`<p>Esboço ${id}</p>`,lastWorkspaceTab:'esboco'},...extra});
   const sermons=[sermon('s1','Andar na luz','2026-02-08','Igreja Batista Central'),sermon('s2','O bom pastor','2026-03-01','Congregação do Vale'),sermon('a1','Panorama de João','2026-02-01','Classe de jovens',{kind:'lesson'})];
   let rows=[{storage_key:LIB,value:JSON.stringify(sermons)}];
   await context.route('**/*',route=>{
    const url=route.request().url();if(url.startsWith(base))return route.continue();
    if(url.includes('/rest/v1/')){if(route.request().method()==='GET')return route.fulfill({json:rows});for(const row of [].concat(route.request().postDataJSON()||[]))rows=[...rows.filter(item=>item.storage_key!==row.storage_key),row];return route.fulfill({json:[]})}
    if(url.includes('/auth/v1/user'))return route.fulfill({json:{id:'test-user',email:'test@example.invalid'}});
    return route.abort();
   });
   await context.addInitScript(({key,value})=>{if(sessionStorage.seeded)return;sessionStorage.seeded='1';const token=btoa('{"alg":"none"}')+'.'+btoa(JSON.stringify({sub:'test-user',exp:4102444800}))+'.test';localStorage.setItem('sb-jddepijzyaiufsaaazxn-auth-token',JSON.stringify({access_token:token,refresh_token:'test',expires_at:4102444800,expires_in:999999,token_type:'bearer',user:{id:'test-user',email:'test@example.invalid'}}));localStorage.setItem(key,value)},{key:LIB,value:JSON.stringify(sermons)});
   const page=await context.newPage(),errors=[];page.setDefaultTimeout(6000);page.on('pageerror',error=>errors.push(error.message));
   const shot=name=>shots?page.screenshot({path:path.join(shots,`${phone?'celular':'computador'}-${name}.png`)}):null;
   await page.goto(base+'/');
   const home=page.locator('#home-screen'),library=page.locator('#sermon-library-screen'),toast=page.locator('#app-toast');
   await home.waitFor({state:'visible'});await page.waitForFunction(()=>history.state?.teleios?.screen==='home');
   const read=id=>page.evaluate(([key,id])=>JSON.parse(localStorage.getItem(key)).find(item=>item.id===id).data,[LIB,id]);
   const before=JSON.stringify(await read('s1'));
   await page.locator('[data-home-target="sermons"]').click();await library.waitFor({state:'visible'});
   const menu=async(title,action)=>{await page.getByRole('button',{name:'Opções para '+title}).click();await page.getByRole('button',{name:action,exact:true}).click()};
   const dialog=page.locator('#preaching-dialog'),items=scope=>scope.locator('.preaching-item'),field=(scope,name)=>scope.locator(`[data-preaching-field="${name}"]`);

   // A data e o local que já existiam aparecem como o primeiro registro, sem regravar o sermão.
   await menu('Andar na luz','Histórico de pregações');
   assert.match(await items(dialog).innerText(),/Igreja Batista Central\s+08\/02\/2026/);
   assert.equal(JSON.stringify(await read('s1')),before,'abrir o histórico não altera o sermão');
   await dialog.getByRole('button',{name:'Registrar pregação'}).click();
   assert.equal(await field(dialog,'date').inputValue(),'2026-06-10');
   assert.ok(await page.locator('#preaching-places option[value="Congregação do Vale"]').count(),'sugere locais já usados');
   await dialog.locator('[data-preaching-save]').click();assert.equal(await items(dialog).count(),1,'sem local não salva');
   await field(dialog,'place').fill('igreja batista  central');await shot('aviso');
   assert.equal(await dialog.locator('.preaching-warning').innerText(),'Este sermão já foi pregado em Igreja Batista Central: 08/02/2026.');
   await field(dialog,'notes').fill('Culto da noite. <b>Encurtar</b> a introdução.');
   await dialog.getByRole('button',{name:'Registrar mesmo assim'}).click();
   assert.equal(await items(dialog).count(),2);assert.match(await items(dialog).first().innerText(),/10\/06\/2026\s+Culto da noite\. <b>Encurtar<\/b>/);
   await dialog.getByRole('button',{name:'Registrar pregação'}).click();await field(dialog,'place').fill('Igreja da Paz');
   assert.ok(await dialog.locator('.preaching-warning').isHidden());await field(dialog,'date').fill('2026-06-14');await field(dialog,'place').press('Enter');
   assert.match(await items(dialog).first().innerText(),/Igreja da Paz\s+14\/06\/2026 Marcada, em 4 dias/);
   assert.equal(await dialog.locator('.preaching-header p').innerText(),'Pregado 2 vezes');await shot('historico');if(shots){await page.evaluate(()=>document.body.classList.add('dark-theme'));await shot('escuro');await page.evaluate(()=>document.body.classList.remove('dark-theme'))}
   let data=await read('s1');
   assert.equal(data.form_dataPregacao,'2026-06-10','a de hoje continua como a principal até o dia acabar');assert.equal(data.form_locais,'Igreja Batista Central','o mesmo lugar mantém a grafia já usada');assert.equal(data.preachings.length,2);assert.equal(data.sermonOutlineHtml,'<p>Esboço s1</p>');
   await dialog.getByRole('button',{name:/^Excluir 10\/06/}).click();assert.equal(await items(dialog).count(),2);
   await toast.getByRole('button',{name:'Desfazer'}).click();assert.equal((await read('s1')).preachings.length,2,'desfazer devolve o registro');
   await dialog.getByRole('button',{name:'Fechar'}).click();
   const row=page.locator('[data-sermon-row]',{hasText:'Andar na luz'});
   if(!phone)assert.match(await row.innerText(),/Igreja Batista Central/);
   if(!phone){await row.getByRole('button',{name:'2 vezes'}).click();assert.equal(await items(dialog).count(),3);await dialog.getByRole('button',{name:'Fechar'}).click()}
   await shot('biblioteca');
   await page.locator('#sermon-library-search').fill('batista central');assert.equal(await page.locator('[data-sermon-row]').count(),1,'a busca acha por um local do histórico');
   await page.locator('#sermon-library-search').fill('');
   await page.locator('[data-library-view="calendar"]').click();assert.equal(await page.locator('.library-calendar-day [data-open-sermon="s1"]').count(),2,'o calendário mostra cada pregação');
   await page.locator('[data-library-view="table"]').click();

   // Mudar a data de um sermão já pregado guarda a pregação anterior e avisa a repetição.
   await page.locator('[data-open-sermon="s2"]').click();await page.locator('.pulpit-reading').first().waitFor();
   if(phone)await page.locator('.record-more-toggle').click();
   const date=page.locator('[data-pulpit-record="form_dataPregacao"]'),place=page.locator('[data-pulpit-record="form_locais"]');
   await date.fill('21/06/2026');await date.press('Tab');
   await page.waitForFunction(()=>document.querySelector('.app-toast-message')?.textContent.startsWith('A pregação de 01/03/2026'));if(shots)await page.clock.runFor(600);
   assert.equal(await toast.locator('.app-toast-message').innerText(),'A pregação de 01/03/2026 foi para o histórico. Este sermão já foi pregado em Congregação do Vale: 01/03/2026.');await shot('troca-de-data');
   data=await read('s2');assert.equal(data.form_dataPregacao,'2026-06-21');assert.deepEqual(data.preachings.map(({date,place})=>[date,place]),[['2026-03-01','Congregação do Vale']]);
   await place.fill('Igreja da Paz');await place.press('Tab');
   assert.deepEqual((await read('s2')).preachings.map(item=>item.place),['Congregação do Vale'],'o local antigo continua no histórico');
   await place.fill('Congregacao do Vale');await place.press('Tab');
   await page.waitForFunction(()=>document.querySelector('.app-toast-message')?.textContent.startsWith('Este sermão já foi pregado em Congregação do Vale'));
   // O sermão aberto também leva ao histórico.
   await shot('editor');await page.locator('.record-history').click();assert.equal(await items(dialog).count(),2);
   await dialog.getByRole('button',{name:/^Alterar 01\/03/}).click();await field(dialog,'notes').fill('Primeira vez');await dialog.locator('[data-preaching-save]').click();
   assert.equal((await read('s2')).preachings[0].notes,'Primeira vez');
   await dialog.getByRole('button',{name:/^Excluir 21\/06/}).click();assert.equal(await date.inputValue(),'01/03/2026','o cabeçalho acompanha');
   await toast.getByRole('button',{name:'Desfazer'}).click();assert.equal(await date.inputValue(),'21/06/2026');
   await dialog.getByRole('button',{name:'Fechar'}).click();
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'sem rolagem lateral');

   // Aulas usam as próprias palavras.
   await page.goto(base+'/');await home.waitFor({state:'visible'});await page.locator('[data-home-target="sermons"]').click();await library.waitFor({state:'visible'});
   await page.locator('[data-library-kind="lesson"]').click();await menu('Panorama de João','Histórico de aulas');
   await dialog.getByRole('button',{name:'Registrar aula'}).click();await field(dialog,'place').fill('Classe de Jovens');
   assert.match(await dialog.locator('.preaching-warning').innerText(),/^Esta aula já foi dada/);
   await dialog.getByRole('button',{name:'Fechar'}).click();
   // Pela janela de propriedades da biblioteca vale a mesma regra.
   await menu('Panorama de João','Alterar propriedades');const properties=page.locator('#sermon-properties-dialog');
   await properties.locator('[name=date]').fill('28/06/2026');assert.match(await properties.locator('.preaching-warning').innerText(),/^Esta aula já foi dada/);await shot('janela-propriedades');
   await properties.locator('[type=submit]').click();
   data=await read('a1');assert.equal(data.form_dataPregacao,'2026-06-28');assert.equal(data.preachings[0].date,'2026-02-01');
   assert.deepEqual(errors,[]);await context.close();
  }
  console.log('Histórico de pregações: ok');
 }finally{await browser.close();server.close()}
})().catch(error=>{console.error(error);process.exit(1)});
