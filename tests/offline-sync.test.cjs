// Edição sem internet: dois aparelhos da mesma conta, com a nuvem e o IndexedDB simulados. Dados fictícios.
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {buildSync}=require('esbuild');
const root=path.join(__dirname,'..'),LIBRARY='canvas-biblico-sermon-library-v1',NOTES='canvas-biblico-scripture-notes-v1',ITEMS='canvas-biblico-prayer-items-v1';
const code=buildSync({stdin:{contents:"export * from './cloud-storage.js';export * from './cloud-codec.js';export {mergeCloudValue} from './offline-store.js'",resolveDir:root},bundle:true,write:false,format:'cjs',platform:'neutral',mainFields:['module','main'],external:['@supabase/supabase-js']}).outputFiles[0].text;
const tick=(ms=0)=>new Promise(resolve=>setTimeout(resolve,ms));
const AUTH='sb-jddepijzyaiufsaaazxn-auth-token';

function cloud(){const rows=new Map();return {rows,writes:0,put(user,key,value,updated_at){rows.set(user+'|'+key,{user,storage_key:key,value,updated_at})}}}
/** O disco de um aparelho: sobrevive a fechar e abrir o app. */
function disk(){return {local:new Map(),accounts:new Map()}}
function snapshotsOf(disk){const copy=value=>structuredClone(value);return {available:true,
 load:async user=>{const item=disk.accounts.get(user);return item?{token:item.token,stash:copy(item.stash||null),rows:[...item.rows].map(([key,row])=>[key,...row])}:null},
 save:async(user,token,changed,removed)=>{const item=disk.accounts.get(user)||{rows:new Map()};item.token=token;for(const [key,value,version] of changed)item.rows.set(key,[value,version]);for(const key of removed)item.rows.delete(key);disk.accounts.set(user,item)},
 stash:async(user,entries)=>{const item=disk.accounts.get(user)||{rows:new Map(),token:''};item.stash=entries;disk.accounts.set(user,item)},
 clear:async user=>{disk.accounts.delete(user)}}}
let clock=Date.parse('2026-05-01T00:00:00.000Z');
/** Abre o app em um aparelho. */
function device(server,disk,{online=true,expired=false,user='ana'}={}){
 const net={online,expired,failUpsert:false,beforeUpsert:null},listeners={},events=[];let reloads=0;
 class Storage{getItem(k){return store(this).get(String(k))??null}setItem(k,v){store(this).set(String(k),String(v))}removeItem(k){store(this).delete(String(k))}}
 const session=new Map(),proxy=map=>new Proxy(new Storage(),{ownKeys:()=>[...map.keys()],getOwnPropertyDescriptor:(t,k)=>map.has(k)?{enumerable:true,configurable:true,value:map.get(k)}:undefined}),localStorage=proxy(disk.local),sessionStorage=proxy(session);
 function store(target){return target===localStorage?disk.local:session}
 if(user&&!disk.local.has(AUTH))disk.local.set(AUTH,JSON.stringify({user:{id:user}}));
 const failure=()=>({message:'TypeError: Failed to fetch'}),who=()=>JSON.parse(disk.local.get(AUTH)||'null')?.user;
 const client={
  from:()=>{let fields,keys=null,range=[0,999];return {select(value){fields=value.split(',');return this},order(){return this},not(){return this},range(a,b){range=[a,b];return this},in(_,values){keys=values;return this},
   async abortSignal(){await tick();if(!net.online)return {error:failure()};const data=[...server.rows.values()].filter(row=>row.user===who().id&&(!keys||keys.includes(row.storage_key))).sort((a,b)=>a.storage_key<b.storage_key?-1:1).slice(range[0],range[1]+1);return {data:data.map(row=>Object.fromEntries(fields.map(name=>[name,row[name]])))}},
   async upsert(batch){await tick();if(net.beforeUpsert){const run=net.beforeUpsert;net.beforeUpsert=null;run()}if(!net.online||net.failUpsert)return {error:failure()};for(const row of batch){server.writes++;server.put(row.user_id,row.storage_key,row.value,row.updated_at)}return {error:null}}}},
  channel:()=>({on(_,__,callback){net.realtime=callback;return this},subscribe(){return this}}),removeChannel(){},
  auth:{getSession:async()=>net.expired&&!net.online?{data:{session:null},error:failure()}:{data:{session:who()?{user:who()}:null}},signOut:async()=>{disk.local.delete(AUTH);return {error:null}},onAuthStateChange:()=>({data:{subscription:{unsubscribe(){}}}})}};
 class Clock extends Date{constructor(...args){super(...(args.length?args:[clock+=1000]))}static now(){return clock+=1}}
 const window={addEventListener:(name,run)=>(listeners[name]||=[]).push(run),dispatchEvent:event=>{events.push(event.detail?.key||event.type)},location:{reload(){reloads++},pathname:'/',search:'',hash:''},history:{replaceState(){}}};
 const ctx={Storage,localStorage,sessionStorage,URL,URLSearchParams,AbortController,AbortSignal,setTimeout:(run,delay)=>{const id=setTimeout(run,delay);id.unref();return id},clearTimeout,atob,console,structuredClone,crypto,Date:Clock,navigator:{get onLine(){return net.navigator??net.online}},CustomEvent:class{constructor(type,init){this.type=type;this.detail=init?.detail}},window,module:{exports:{}},require:()=>({createClient:()=>client})};
 vm.createContext(ctx);vm.runInContext(`(function(module,exports,require){${code}\n})(module,module.exports,require)`,ctx);
 const statuses=[],app=ctx.module.exports.createCloudStorage({snapshots:snapshotsOf(disk),needsReload:()=>false,onStatus:state=>statuses.push(state)});
 return {app,net,events,statuses,reloads:()=>reloads,
  read:key=>JSON.parse(localStorage.getItem(key)||'null'),write:(key,value)=>localStorage.setItem(key,JSON.stringify(value)),
  edit(key,change){const value=this.read(key);localStorage.setItem(key,JSON.stringify(change(value)||value))},
  async go(value){net.online=value;for(const run of listeners[value?'online':'offline']||[])run();await tick(40)}};
}
const sermon=(id,html,extra={})=>({id,title:'Sermão '+id,updatedAt:'2026-01-01T00:00:00.000Z',data:{sermonTitle:'Sermão '+id,sermonOutlineHtml:html},...extra});
/** Conta com dois sermões, aberta em um celular e em um computador. */
async function pair(){
 const server=cloud(),phone=disk(),desk=disk(),first=device(server,desk);await first.app.start();
 first.write(LIBRARY,[sermon('a','<p>Um</p><p>Dois</p>'),sermon('b','<p>B</p>')]);first.write(ITEMS,[{id:'mae',kind:'person',title:'Mãe'}]);
 first.write(NOTES,{'nvi:jo:3':{breaks:[],marks:{},notes:{},chapterNote:'Base',activeStudyNotebookId:'n1',studyNotebooks:[{id:'n1',name:'Um',content:{breaks:[],marks:{},notes:{},chapterNote:'Base'}},{id:'n2',name:'Dois',content:{breaks:[],marks:{},notes:{},chapterNote:'Outro'}}]}});
 assert.equal(await first.app.flush(),true);
 const a=device(server,phone);await a.app.start();await tick(5);const b=device(server,phone);await b.app.start();await tick(5);
 return {server,phoneDisk:phone,deskDisk:desk,desk:first,phone:b};
}
const outline=(target,id='a')=>target.read(LIBRARY).find(item=>item.id===id)?.data.sermonOutlineHtml;
const typeIn=(target,id,from,to)=>target.edit(LIBRARY,list=>{const item=list.find(item=>item.id===id);item.data.sermonOutlineHtml=item.data.sermonOutlineHtml.replace(from,to);item.updatedAt=new Date(clock+=1000).toISOString()});

test('edita sem conexão, fecha o app e tudo é juntado na volta',async()=>{
 const {server,phoneDisk,desk,phone}=await pair();
 await phone.go(false);assert.equal(phone.app.state().canEdit,true);
 typeIn(phone,'a','Um','Um do celular');phone.edit(ITEMS,list=>{list.push({id:'novo',kind:'reason',title:'Motivo do celular'})});
 // Fechou e abriu, ainda sem conexão e com a sessão vencida
 const again=device(server,phoneDisk,{online:false,expired:true});await again.app.start();
 assert.equal(again.app.state().canEdit,true);assert.equal(outline(again),'<p>Um do celular</p><p>Dois</p>');
 again.edit(LIBRARY,list=>{list.push(sermon('c','<p>Novo</p>'))});
 typeIn(desk,'a','Dois','Dois do computador');desk.edit(ITEMS,list=>{list.push({id:'outro',kind:'reason',title:'Motivo do computador'})});await desk.app.flush();
 again.net.online=true;assert.equal(await again.app.sync(),true);
 assert.equal(outline(again),'<p>Um do celular</p><p>Dois do computador</p>');assert.equal(again.reloads(),0);assert.equal(again.app.state().pending,false);
 await desk.app.sync();
 assert.deepEqual(desk.read(LIBRARY),again.read(LIBRARY));assert.deepEqual(desk.read(LIBRARY).map(item=>item.id).sort(),['a','b','c']);
 assert.deepEqual(desk.read(ITEMS).map(item=>item.id).sort(),['mae','novo','outro']);
});
test('o evento de conexão sincroniza sozinho e atualiza as telas abertas',async()=>{
 const {desk,phone}=await pair();
 await phone.go(false);typeIn(phone,'a','Um','Um!');typeIn(desk,'b','B','B!');await desk.app.flush();
 phone.events.length=0;await phone.go(true);await phone.app.flush();
 assert.equal(outline(phone,'b'),'<p>B!</p>');assert.ok(phone.events.includes(LIBRARY));
 await desk.app.sync();assert.equal(outline(desk),'<p>Um!</p><p>Dois</p>');
});
test('exclusões valem, mas não apagam o que o outro aparelho editou',async()=>{
 const {desk,phone}=await pair();
 await phone.go(false);phone.edit(LIBRARY,list=>list.filter(item=>item.id!=='b'));
 desk.edit(LIBRARY,list=>list.filter(item=>item.id!=='a'));await desk.app.flush();
 typeIn(phone,'a','Um','Um editado');
 await phone.go(true);await phone.app.flush();await desk.app.sync();
 for(const target of [desk,phone])assert.deepEqual(target.read(LIBRARY).map(item=>item.id),['a']);
 assert.equal(outline(desk),'<p>Um editado</p><p>Dois</p>');
});
test('enviar com uma leitura antiga não passa por cima de outro aparelho',async()=>{
 const {desk,phone}=await pair();
 // Os dois conectados, mas o aviso em tempo real se perdeu
 typeIn(desk,'a','Dois','Dois do computador');await desk.app.flush();
 typeIn(phone,'a','Um','Um do celular');assert.equal(await phone.app.flush(),true);
 await desk.app.sync();for(const target of [desk,phone])assert.equal(outline(target),'<p>Um do celular</p><p>Dois do computador</p>');
});
test('uma mudança em tempo real entra sem perder o que ainda não foi enviado',async()=>{
 const {server,desk,phone}=await pair();
 typeIn(phone,'a','Um','Um do celular');typeIn(desk,'a','Dois','Dois do computador');await desk.app.flush();
 const row=[...server.rows.values()].find(row=>row.value?.includes('Dois do computador'));phone.net.realtime({eventType:'UPDATE',new:row});
 assert.equal(outline(phone),'<p>Um do celular</p><p>Dois do computador</p>');
 await phone.app.flush();await desk.app.sync();assert.equal(outline(desk),outline(phone));
});
test('o próprio envio que volta pelo tempo real não duplica o texto digitado depois',async()=>{
 const {server,phone}=await pair();
 typeIn(phone,'a','Um','Um tex');await phone.app.flush();const row={...[...server.rows.values()].find(row=>row.value?.includes('Um tex'))};
 typeIn(phone,'a','Um tex','Um texto');phone.net.realtime({eventType:'UPDATE',new:row});
 assert.equal(outline(phone),'<p>Um texto</p><p>Dois</p>');await phone.app.flush();assert.equal(outline(phone),'<p>Um texto</p><p>Dois</p>');
});
test('um registro novo que chega antes da lista não é apagado',async()=>{
 const {server,desk,phone}=await pair();
 desk.edit(LIBRARY,list=>{list.push(sermon('c','<p>Novo</p>'))});await desk.app.flush();
 const shard=[...server.rows.values()].find(row=>row.value?.includes('<p>Novo</p>'));phone.net.realtime({eventType:'INSERT',new:{...shard}});
 typeIn(phone,'a','Um','Um!');await phone.app.flush();await desk.app.sync();
 assert.deepEqual(desk.read(LIBRARY).map(item=>item.id).sort(),['a','b','c']);assert.equal(outline(desk),'<p>Um!</p><p>Dois</p>');
});
test('rede que cai sem o navegador avisar também guarda e envia depois',async()=>{
 const {server,phoneDisk,desk,phone}=await pair();
 phone.net.navigator=true;phone.net.online=false;typeIn(phone,'a','Um','Um guardado');assert.equal(await phone.app.flush(),false);
 const again=device(server,phoneDisk,{online:true});await again.app.start();await again.app.flush();await desk.app.sync();
 assert.equal(outline(desk),'<p>Um guardado</p><p>Dois</p>');
});
test('um envio que chegou, mas cuja resposta se perdeu, não duplica nada',async()=>{
 const {server,phoneDisk,desk,phone}=await pair();
 typeIn(phone,'a','Um','Um par');
 const upsert=server.put;phone.net.beforeUpsert=()=>{const put=server.put;server.put=function(...args){put.apply(this,args);server.put=put;throw {message:'Failed to fetch'}}};
 await phone.app.flush();server.put=upsert;typeIn(phone,'a','Um par','Um parágrafo');
 const again=device(server,phoneDisk);await again.app.start();await again.app.flush();await desk.app.sync();
 assert.equal(outline(desk),'<p>Um parágrafo</p><p>Dois</p>');
});
test('sem a cópia da conta neste navegador, continua só para ver',async()=>{
 const {server,phoneDisk}=await pair();
 phoneDisk.local.delete('teleios-offline-owner-v1');phoneDisk.local.set(LIBRARY,'[]');
 const again=device(server,phoneDisk,{online:false});await again.app.start();assert.equal(again.app.state().canEdit,false);
 again.write(LIBRARY,[sermon('x','')]);again.net.online=true;await again.app.sync();
 assert.deepEqual(again.read(LIBRARY).map(item=>item.id),['a','b']);
});
test('sair sem conexão é recusado; outra conta no aparelho não perde nem recebe as edições',async()=>{
 const {server,phoneDisk,desk,phone}=await pair();
 await phone.go(false);typeIn(phone,'a','Um','Um da Ana');assert.equal(await phone.app.signOut(),false);assert.equal(outline(phone),'<p>Um da Ana</p><p>Dois</p>');
 phoneDisk.local.set(AUTH,JSON.stringify({user:{id:'beto'}}));
 const beto=device(server,phoneDisk,{user:'beto'});await beto.app.start();assert.equal(beto.read(LIBRARY),null);await beto.app.flush();
 assert.ok(![...server.rows.values()].some(row=>row.user==='beto'&&row.value));
 phoneDisk.local.set(AUTH,JSON.stringify({user:{id:'ana'}}));
 // A página recarrega para mostrar os dados da conta que entrou
 const entering=device(server,phoneDisk);await entering.app.start();assert.equal(entering.reloads(),1);
 const ana=device(server,phoneDisk);await ana.app.start();await ana.app.flush();await desk.app.sync();
 assert.equal(outline(desk),'<p>Um da Ana</p><p>Dois</p>');
});
test('sair da conta apaga a cópia deste aparelho',async()=>{
 const {phoneDisk,phone}=await pair();typeIn(phone,'a','Um','Fim');assert.equal(await phone.app.signOut(),true);
 assert.equal(phoneDisk.accounts.size,0);assert.ok(![...phoneDisk.local.keys()].some(key=>key.startsWith('canvas-biblico-')||key.startsWith('teleios-pending')));
});
test('junção: cadernos abertos diferentes não se misturam, e códigos ficam inteiros',()=>{
 const ctx={module:{exports:{}},require:()=>({}),Storage:class{},window:{}};vm.createContext(ctx);vm.runInContext(`(function(module,exports,require){${code}\n})(module,module.exports,require)`,ctx);
 const {mergeCloudValue}=ctx.module.exports,merge=(key,...values)=>JSON.parse(mergeCloudValue(key,...values.map(value=>JSON.stringify(value))));
 const book=(note,id)=>({id,name:id,content:{breaks:[],marks:{},notes:{},chapterNote:note}}),chapter=(open,one,two)=>({c:{activeStudyNotebookId:open,chapterNote:open==='n1'?one:two,breaks:[],marks:{},notes:{},studyNotebooks:[book(one,'n1'),book(two,'n2')]}});
 const out=merge(NOTES,chapter('n1','Um','Dois'),chapter('n2','Um','Dois meu'),chapter('n1','Um dele','Dois')).c;
 assert.equal(out.activeStudyNotebookId,'n2');assert.equal(out.chapterNote,'Dois meu');assert.deepEqual(out.studyNotebooks.map(item=>item.content.chapterNote),['Um dele','Dois meu']);
 assert.deepEqual(merge('canvas-biblico-x',{date:'2026-01-02',color:'#112233',ref:'Jo 3:16'},{date:'2026-01-05',color:'#112299',ref:'Jo 4:16'},{date:'2026-03-02',color:'#992233',ref:'Jo 3:18'}),{date:'2026-01-05',color:'#112299',ref:'Jo 4:16'});
});
test('pregações registradas em cada aparelho ficam as duas no histórico',async()=>{
 const {desk,phone}=await pair();
 await phone.go(false);
 phone.edit(LIBRARY,list=>{Object.assign(list.find(item=>item.id==='a').data,{form_dataPregacao:'2026-03-01',form_locais:'Capela Norte',preachingId:'p1'})});
 desk.edit(LIBRARY,list=>{Object.assign(list.find(item=>item.id==='a').data,{form_dataPregacao:'2026-03-08',form_locais:'Igreja do Sul',preachingId:'p2'})});await desk.app.flush();
 await phone.go(true);await phone.app.flush();await desk.app.sync();
 const of=target=>{const {data}=target.read(LIBRARY).find(item=>item.id==='a');return [[data.form_dataPregacao,data.form_locais],...data.preachings.map(item=>[item.date,item.place])].sort()};
 assert.deepEqual(of(phone),[['2026-03-01','Capela Norte'],['2026-03-08','Igreja do Sul']]);assert.deepEqual(of(desk),of(phone));
});
