// Sincronização das orações com o Elo, contra um Elo em memória. Nomes fictícios.
const test=require('node:test');
const assert=require('node:assert/strict');
const path=require('node:path');
const {buildSync}=require('esbuild');
const {createClient}=require('@supabase/supabase-js');
const createFakeElo=require('./fake-elo.cjs');
const load=name=>{
 const {outputFiles}=buildSync({entryPoints:[path.join(__dirname,'..',name)],bundle:true,format:'cjs',platform:'node',write:false});
 const module={exports:{}};new Function('module','exports','require',outputFiles[0].text)(module,module.exports,require);return module.exports;
};
const {createPrayerStore,PRAYER_KEYS,dayKey}=load('prayer.js');
const {runSync,createEloRemote}=load('prayer-sync.js');
const id=number=>`00000000-0000-4000-8000-${String(number).padStart(12,'0')}`,today=dayKey();
const memory=()=>{const map=new Map();return {map,getItem:key=>map.get(key)??null,setItem:(key,value)=>map.set(key,String(value)),removeItem:key=>map.delete(key)}};
function setup(){
 const at='2026-01-01T00:00:00Z',row=(number,extra)=>({id:id(number),created_at:at,updated_at:at,...extra});
 const elo=createFakeElo({collections:[row(1,{name:'Família',kind:'prayer'}),row(2,{name:'Igreja',kind:'prayer'})],settings:[{id:'s',prayer_session_size:5}],
  items:[row(10,{kind:'person',title:'Marina Exemplo',collection_id:id(1)}),row(11,{kind:'reason',title:'Cirurgia',collection_id:id(1),parent_id:id(10)}),row(12,{kind:'reason',title:'Emprego',collection_id:id(2)})]});
 const remote=createEloRemote(createClient('https://elo.invalid','chave',{auth:{persistSession:false},global:{fetch:elo.fetch}}),elo.UID);
 const device=(storage=memory())=>{const store=createPrayerStore(storage);let base={};
  return {storage,store,title:title=>store.items().find(item=>item.title===title),async sync(options={}){elo.writes.length=0;const result=await runSync({storage,remote,uid:elo.UID,base,...options});base=JSON.parse(JSON.stringify(result.base));return result}}};
 // Sem mudanças, uma nova sincronização não grava nada em lado nenhum.
 const quiet=async target=>{const result=await target.sync();assert.deepEqual(elo.writes,[]);assert.equal(result.changed,false)};
 return {elo,device,quiet};
}

test('a primeira sincronização une os dois lados sem duplicar nomes iguais',async()=>{
 const {elo,device,quiet}=setup(),mine=device(),family=mine.store.saveCategory({name:'familia'}),marina=mine.store.saveItem({kind:'person',title:'Marina Exemplo',categoryId:family.id});
 mine.store.saveItem({title:'Estudos',personId:marina.id});mine.store.saveItem({title:'Sem lugar'});
 const {counts}=await mine.sync({dry:true});assert.equal(counts.newThere,2);assert.equal(counts.newHere,3);assert.deepEqual(elo.writes,[]);assert.equal(mine.store.items().length,3);
 await mine.sync();
 assert.equal(mine.store.items().length,5);assert.equal(mine.store.categories().length,2);assert.equal(elo.data.items.length,5);
 assert.equal(elo.data.items.find(item=>item.title==='Estudos').parent_id,id(10));
 assert.equal(elo.data.collections.find(item=>item.is_inbox).id,elo.data.items.find(item=>item.title==='Sem lugar').collection_id);
 await quiet(mine);
});
test('mudanças em campos diferentes do mesmo motivo se juntam',async()=>{
 const {elo,device,quiet}=setup(),mine=device();await mine.sync();
 mine.store.saveItem({id:id(11),notes:'Retorno na sexta'});Object.assign(elo.find(id(11)),{title:'Cirurgia do joelho',updated_at:elo.now()});
 await mine.sync();
 assert.equal(mine.title('Cirurgia do joelho').notes,'Retorno na sexta');assert.equal(elo.find(id(11)).notes,'Retorno na sexta');assert.equal(elo.find(id(11)).title,'Cirurgia do joelho');
 await quiet(mine);
});
test('orar, desfazer, responder e reabrir passam para o outro lado com o histórico',async()=>{
 const {elo,device,quiet}=setup(),mine=device();await mine.sync();const last=()=>elo.data.prayer_history.at(-1);
 mine.store.apply([id(12)],'pray');await mine.sync();assert.equal(elo.find(id(12)).cycle_done,true);assert.equal(last().prayed_on,today);await quiet(mine);
 mine.store.apply([id(12)],'unpray');await mine.sync();assert.equal(elo.find(id(12)).cycle_done,false);assert.equal(last().action,'unpray');await quiet(mine);
 mine.store.apply([id(12)],'resolve',{answer:'Contratado'});await mine.sync();assert.equal(elo.find(id(12)).resolved_at,mine.title('Emprego').resolvedAt);await quiet(mine);
 elo.rpc.prayer_apply({p_item_id:id(12),p_action:'reopen',p_date:today});elo.rpc.prayer_apply({p_item_id:id(11),p_action:'pray',p_date:today});await mine.sync();
 assert.equal(mine.title('Emprego').resolvedAt,'');assert.equal(mine.title('Emprego').answer,'Contratado','o relato continua aqui');assert.equal(mine.title('Cirurgia').cycleDone,true);
 assert.deepEqual(Object.values(mine.store.history()).flat().map(event=>[event.a,event.t,event.p]),[['pray','Cirurgia','Marina Exemplo']]);await quiet(mine);
});
test('um novo ciclo não apaga as orações do histórico do Elo',async()=>{
 const {elo,device,quiet}=setup(),mine=device();await mine.sync();mine.store.apply([id(12)],'pray');await mine.sync();
 mine.store.resetCycle();await mine.sync();assert.equal(elo.find(id(12)).cycle_done,false);assert.deepEqual(elo.data.prayer_history.map(row=>row.action),['pray']);await quiet(mine);
});
test('exclusões passam para o outro lado e o que é novo sobrevive',async()=>{
 const {elo,device,quiet}=setup(),mine=device();await mine.sync();
 elo.data.items=elo.data.items.filter(item=>item.id!==id(12));elo.data.items.push({id:id(13),user_id:elo.UID,kind:'reason',title:'Novo no Elo',collection_id:id(1),parent_id:id(10),created_at:elo.now(),updated_at:elo.now()});
 mine.store.removeItem(id(10));await mine.sync();
 assert.deepEqual(mine.store.items().map(item=>[item.title,item.personId]),[['Novo no Elo','']]);assert.deepEqual(elo.data.items.map(item=>[item.title,item.parent_id]),[['Novo no Elo',null]]);
 mine.store.removeCategory(id(1));await mine.sync();assert.ok(!elo.data.collections.some(item=>item.id===id(1)));assert.equal(elo.data.items.length,1,'excluir a categoria preserva os motivos');await quiet(mine);
});
test('se quase tudo some do Elo, nada é apagado sem perguntar',async()=>{
 const {elo,device,quiet}=setup(),mine=device();await mine.sync();const total=mine.store.items().length;
 elo.data.items=[];elo.data.collections=[];
 assert.equal((await mine.sync()).held,true);assert.equal(mine.store.items().length,total);assert.deepEqual(elo.writes,[]);
 await mine.sync({gone:'keep'});assert.equal(elo.data.items.length,total);await quiet(mine);
});
test('um retrato antigo da nuvem não desfaz o que veio do Elo nem apaga nada lá',async()=>{
 const {elo,device,quiet}=setup(),mine=device();await mine.sync();const old=new Map(mine.storage.map);
 Object.assign(elo.find(id(12)),{title:'Emprego novo',updated_at:elo.now()});elo.data.items.push({id:id(14),user_id:elo.UID,kind:'reason',title:'Chegou depois',collection_id:id(2),created_at:elo.now(),updated_at:elo.now()});
 await mine.sync();for(const [key,value] of old)mine.storage.setItem(key,value);
 await mine.sync();assert.ok(mine.title('Emprego novo'));assert.ok(mine.title('Chegou depois'));assert.equal(elo.data.items.length,4);await quiet(mine);
 const second=device(memory());for(const [key,value] of mine.storage.map)second.storage.setItem(key,value);await quiet(second);
});
test('a lista e a quantidade do dia ficam iguais',async()=>{
 const {elo,device,quiet}=setup(),mine=device();await mine.sync();mine.store.today();await mine.sync();
 assert.deepEqual(elo.data.prayer_sessions[0].group_ids,JSON.parse(mine.storage.getItem(PRAYER_KEYS.session)).ids);
 elo.data.prayer_sessions[0].group_ids=[id(12)];await mine.sync();assert.deepEqual(JSON.parse(mine.storage.getItem(PRAYER_KEYS.session)).ids,[id(12)]);
 mine.store.reshuffle(1);await mine.sync();assert.equal(elo.data.settings[0].prayer_session_size,1);await quiet(mine);
});
