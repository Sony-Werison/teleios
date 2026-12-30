// Banco de ilustrações em Chromium, com conta e nuvem simuladas. Textos fictícios.
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const http=require('node:http');
const path=require('node:path');
const root=path.resolve(__dirname,'..'),shots=process.env.SHOTS;
const mime={'.js':'text/javascript','.css':'text/css','.html':'text/html','.png':'image/png','.jpg':'image/jpeg','.woff2':'font/woff2','.svg':'image/svg+xml'};
const server=http.createServer(async(req,res)=>{try{const name=decodeURIComponent(new URL(req.url,'http://local.test').pathname),file=path.resolve(root,'.'+(name==='/'?'/index.html':name));if(!file.startsWith(root+path.sep))throw new Error();const body=await fs.readFile(file);res.setHeader('Content-Type',mime[path.extname(file)]||'application/octet-stream');res.end(body)}catch{res.writeHead(404);res.end()}});
const LIB='canvas-biblico-sermon-library-v1',BANK='canvas-biblico-illustrations-v1';
const FAROL='O faroleiro manteve a luz acesa a noite inteira, mesmo sem saber se havia algum barco no mar.\n\nDe manhã, três pescadores bateram à porta para agradecer.';
const sermon=(id,title,date,local,html)=>({id,title,updatedAt:'2026-01-01T00:00:00Z',data:{sermonTitle:title,form_dataPregacao:date,form_locais:local,structureProfileId:'none',lastWorkspaceTab:'esboco',sermonOutlineHtml:html,sermonOutlineText:'x'}});
const sermons=[sermon('s1','Andar na luz','2026-02-08','Igreja Esperança','<h1>Andar na luz</h1><p>Primeiro ponto</p><p>Segundo ponto</p>'),sermon('s2','O advogado','2026-02-01','Congregação do Vale','<p>Abertura</p><p>O perdão custa caro a quem perdoa, e por isso mesmo vale tanto para quem recebe.</p>')];
const bank=[
 {id:'i1',kind:'story',title:'O farol e os pescadores',text:FAROL,author:'',source:'',themes:['Fidelidade','Luz'],createdAt:'2026-01-03T00:00:00Z',updatedAt:'2026-01-03T00:00:00Z'},
 {id:'i2',kind:'quote',title:'',text:'O perdão custa caro a quem perdoa, e por isso mesmo vale tanto para quem recebe.',author:'Autor Exemplo',source:'Livro de Exemplo, p. 42',themes:['Perdão'],createdAt:'2026-01-02T00:00:00Z',updatedAt:'2026-01-02T00:00:00Z'},
 {id:'i3',kind:'story',title:'A ponte do vilarejo',text:'Durante anos, duas famílias atravessaram o rio por caminhos diferentes para não se encontrarem. Quando a enchente levou uma das pontes, sobrou só uma.',author:'',source:'Contada em família',themes:['Perdão','Família'],createdAt:'2026-01-01T00:00:00Z',updatedAt:'2026-01-01T00:00:00Z'}];
(async()=>{
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 const base='http://127.0.0.1:'+server.address().port;
 const browser=await chromium.launch(process.env.CHROME_PATH?{executablePath:process.env.CHROME_PATH}:{});
 const open=async(options,seed)=>{
  const context=await browser.newContext({serviceWorkers:'block',locale:'pt-BR',deviceScaleFactor:shots?2:1,...options});
  let rows=[];
  await context.route('**/*',route=>{
   const request=route.request(),url=request.url();if(url.startsWith(base))return route.continue();
   if(url.includes('/rest/v1/')){if(request.method()==='GET')return route.fulfill({json:rows});for(const row of [].concat(request.postDataJSON()||[]))rows=[...rows.filter(item=>item.storage_key!==row.storage_key),row];return route.fulfill({json:[]})}
   if(url.includes('/auth/v1/user'))return route.fulfill({json:{id:'test-user',email:'test@example.invalid'}});
   return route.abort();
  });
  rows=Object.entries(seed).map(([storage_key,value])=>({storage_key,value:JSON.stringify(value)}));
  await context.addInitScript(seed=>{if(sessionStorage.seeded)return;sessionStorage.seeded='1';const token=btoa('{"alg":"none"}')+'.'+btoa(JSON.stringify({sub:'test-user',exp:4102444800}))+'.test';localStorage.setItem('sb-jddepijzyaiufsaaazxn-auth-token',JSON.stringify({access_token:token,refresh_token:'test',expires_at:4102444800,expires_in:999999,token_type:'bearer',user:{id:'test-user',email:'test@example.invalid'}}));for(const [key,value] of Object.entries(seed))localStorage.setItem(key,JSON.stringify(value))},seed);
  const page=await context.newPage(),errors=[];page.setDefaultTimeout(8000);page.on('pageerror',error=>errors.push(error.message));
  await page.goto(base+'/');await page.locator('#home-screen').waitFor({state:'visible'});await page.waitForFunction(()=>history.state?.teleios?.screen==='home');
  return {context,page,errors,rows:()=>rows};
 };
 const shot=async(page,name)=>{if(shots){await page.waitForTimeout(500);await page.screenshot({path:path.join(shots,name+'.png')})}};
 try{
  const {page,errors,rows,context}=await open({viewport:{width:1280,height:800}},{[LIB]:sermons});
  const tab=name=>page.locator('.library-kind-tabs').getByRole('button',{name}),library=page.locator('#illustration-library'),dialog=page.locator('.il-dialog').last(),editor=page.locator('.pulpit-reading');
  const stored=()=>page.evaluate(key=>JSON.parse(localStorage.getItem(key))||[],BANK),outline=()=>page.evaluate(key=>JSON.parse(localStorage.getItem(key)).find(item=>item.id==='s1').data.sermonOutlineHtml,LIB);

  // Vazio, primeiro item e validação
  await page.locator('[data-home-target="sermons"]').click();await tab('Ilustrações').click();
  await library.getByText('Guarde histórias e citações').waitFor();await shot(page,'01-vazio');
  assert.equal(await page.locator('#sermon-library-list').isVisible(),false);
  await library.getByRole('button',{name:'Guardar a primeira'}).click();
  await dialog.getByRole('button',{name:'Salvar'}).click();await dialog.getByText('Escreva o texto').waitFor();
  await dialog.locator('[name=title]').fill('O farol e os pescadores');await dialog.locator('[name=text]').fill(FAROL);await dialog.locator('[name=themes]').fill('Fidelidade, Luz');
  await shot(page,'02-editar');await dialog.getByRole('button',{name:'Salvar'}).click();
  await library.getByText('Ainda não usada').waitFor();assert.deepEqual((await stored())[0].themes,['Fidelidade','Luz']);

  // O uso reconhece o texto que já estava num sermão antes do banco
  await page.evaluate(({key,bank})=>localStorage.setItem(key,JSON.stringify(bank)),{key:BANK,bank});
  await tab('Sermões').click();assert.equal(await page.locator('[data-sermon-row]').count(),2);await tab('Ilustrações').click();
  assert.equal(await library.locator('.il-card').count(),3);
  const card=text=>library.locator('.il-card',{hasText:text});
  await card('custa caro').getByRole('button',{name:'O advogado'}).waitFor();await shot(page,'03-banco');
  await library.getByRole('button',{name:/^Perdão/}).click();assert.equal(await library.locator('.il-card').count(),2);
  await library.getByRole('button',{name:'Histórias'}).click();assert.equal(await library.locator('.il-card').count(),1);
  await library.locator('[data-il-search]').fill('nada disso');await library.getByRole('button',{name:'Limpar filtros'}).click();assert.equal(await library.locator('.il-card').count(),3);
  await library.locator('[data-il-search]').fill('familia rio');assert.equal(await library.locator('.il-card').count(),1);await library.locator('[data-il-search]').fill('');

  // Do banco para o sermão e de volta
  await card('custa caro').getByRole('button',{name:'O advogado'}).click();await editor.getByText('Abertura').waitFor();
  await page.waitForFunction(()=>history.state?.teleios?.screen==='editor');await page.goBack();await library.waitFor({state:'visible'});
  await page.goBack();await page.locator('#sermon-library-list').waitFor({state:'visible'});await page.goForward();await library.waitFor({state:'visible'});await tab('Sermões').click();

  // Um toque insere depois do parágrafo do cursor; Desfazer tira
  await page.locator('[data-open-sermon="s1"]').click();await editor.getByText('Primeiro ponto').click();
  const pick=page.getByRole('button',{name:'Inserir ilustração ou citação do banco'});
  await pick.click();await dialog.getByText('Já usada em O advogado · 01/02/2026 · Congregação do Vale').waitFor();await shot(page,'04-escolher');
  await dialog.getByRole('button',{name:'Inserir: O farol'}).click();await page.locator('.il-dialog').waitFor({state:'detached'});
  assert.match(await outline(),/<p>Primeiro ponto<\/p><blockquote data-illustration="i1"><strong>O farol e os pescadores<\/strong><br>.*<\/blockquote><p>Segundo ponto<\/p>/);await shot(page,'05-inserida');
  await page.locator('.app-toast-action').click();assert.doesNotMatch(await outline(),/blockquote/);
  await editor.getByText('Segundo ponto').click();await pick.click();await dialog.getByRole('button',{name:'Inserir: O farol'}).click();await page.locator('.il-dialog').waitFor({state:'detached'});
  await page.keyboard.type('Depois da história');await page.waitForTimeout(400);assert.match(await outline(),/<\/blockquote><p>Depois da história<\/p>$/,'quem insere no fim continua escrevendo fora da citação');
  await pick.click();await dialog.getByText('Já está neste esboço').waitFor();
  // Criar de dentro do esboço e já inserir
  await dialog.getByRole('button',{name:'Nova'}).click();await dialog.locator('.il-kind-switch label').nth(1).click();await dialog.locator('[name=text]').fill('A paciência é a esperança que aprendeu a esperar.');await dialog.locator('[name=author]').fill('Outro Autor');
  await dialog.getByRole('button',{name:'Salvar e inserir'}).click();await page.locator('.il-dialog').waitFor({state:'detached'});
  assert.match(await outline(),/“A paciência é a esperança que aprendeu a esperar\.”<br>— Outro Autor/);assert.equal((await stored()).length,4);
  // Guardar o que está selecionado
  await editor.getByText('Primeiro ponto').click({clickCount:3});await pick.click();await dialog.getByRole('button',{name:/Guardar o trecho/}).click();
  assert.equal(await dialog.locator('[name=text]').inputValue(),'Primeiro ponto');await dialog.getByRole('button',{name:'Fechar'}).click();await dialog.getByRole('button',{name:'Fechar'}).click();
  // O púlpito mostra o bloco
  await page.locator('.sermon-step[data-stage=pulpito]').click();await page.locator('.sermon-viewer-content blockquote',{hasText:'faroleiro'}).waitFor();await shot(page,'06-pulpito');
  await page.goBack();await page.locator('[data-library-kind="illustrations"]').click();
  await card('faroleiro').getByRole('button',{name:'Andar na luz'}).waitFor();

  // Excluir com Desfazer, e o texto continua no sermão
  await card('faroleiro').locator('.il-card-main').click();await dialog.getByText('Usada em 1 sermão ou aula').waitFor();await dialog.getByRole('button',{name:'Excluir'}).click();
  await page.getByText('O texto continua nos sermões').waitFor();await page.locator('#app-confirm-dialog button[value="confirm"]').click();await card('faroleiro').waitFor({state:'detached'});assert.match(await outline(),/faroleiro/);
  await page.locator('.app-toast-action').click();await card('faroleiro').getByRole('button',{name:'Andar na luz'}).waitFor();

  // Busca rápida, sincronização e recarga
  await page.keyboard.press('Control+k');await page.keyboard.type('ponte vilarejo');await page.keyboard.press('Enter');assert.equal(await dialog.locator('[name=title]').inputValue(),'A ponte do vilarejo');await page.keyboard.press('Escape');
  await page.waitForTimeout(1500);assert.equal(rows().filter(row=>row.storage_key.includes('illustrations')&&row.value&&row.storage_key!==BANK).length,4);
  await page.reload();await page.locator('#home-screen').waitFor({state:'visible'});assert.equal((await stored()).length,4);
  await page.evaluate(()=>document.body.classList.add('dark-theme'));await page.locator('[data-home-target="sermons"]').click();assert.equal(await library.isVisible(),false,'Sermões abre nos sermões');await tab('Ilustrações').click();await shot(page,'07-escuro');
  assert.deepEqual(errors,[]);await context.close();

  // Celular
  const phone=await open({viewport:{width:360,height:740},hasTouch:true,isMobile:true},{[LIB]:sermons,[BANK]:bank}),small=phone.page;
  const fits=async selector=>assert.ok(await small.evaluate(selector=>{const node=document.querySelector(selector);return node.scrollWidth<=node.clientWidth+1&&document.documentElement.scrollWidth<=innerWidth},selector),'sem rolagem lateral: '+selector);
  await small.locator('[data-home-target="sermons"]').tap();for(const width of [320,360]){await small.setViewportSize({width,height:740});await fits('#sermon-library-screen')}assert.ok(await small.evaluate(()=>{const tabs=document.querySelector('.library-kind-tabs');return tabs.scrollWidth<=tabs.clientWidth+1}),'as três abas aparecem inteiras em 360 px');await shot(small,'08-celular-sermoes');
  await small.locator('[data-library-kind="illustrations"]').tap();await fits('#sermon-library-screen');await shot(small,'09-celular-banco');
  await small.locator('.il-card-main').first().tap();await fits('.il-dialog');await shot(small,'10-celular-editar');await small.locator('.il-dialog [aria-label="Fechar"]').tap();
  await small.locator('[data-library-kind=""]').tap();await small.locator('[data-open-sermon="s1"]').tap();await small.locator('.pulpit-reading').getByText('Primeiro ponto').tap();
  await small.getByRole('button',{name:'Inserir ilustração ou citação do banco'}).tap();await small.locator('.il-pick').first().waitFor();await fits('.il-dialog');await shot(small,'11-celular-escolher');
  await small.locator('.il-pick').first().tap();await small.locator('.pulpit-reading blockquote').waitFor();await fits('.pulpit-editor-toolbar');await shot(small,'12-celular-inserida');
  assert.match(await small.locator('.pulpit-reading').innerHTML(),/<p>Primeiro ponto<\/p><blockquote/);
  assert.deepEqual(phone.errors,[]);console.log('PASS: banco de ilustrações, inserção no esboço e uso por sermão');
 }finally{await browser.close();server.close()}
})().catch(error=>{console.error(error);process.exit(1)});
