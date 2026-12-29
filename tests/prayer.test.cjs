const test=require('node:test');
const assert=require('node:assert/strict');
const path=require('node:path');
const {buildSync}=require('esbuild');
const load=name=>{
 const {outputFiles}=buildSync({entryPoints:[path.join(__dirname,'..',name)],bundle:true,format:'cjs',platform:'node',write:false});
 const module={exports:{}};new Function('module','exports','require',outputFiles[0].text)(module,module.exports,require);return module.exports;
};
const {createPrayerStore,generateSession,PRAYER_KEYS}=load('prayer.js');
const {convertEloData,readEloFile}=load('prayer-elo.js');
const {encodeCloudValue,decodeCloudRows}=load('cloud-codec.js');
const memory=()=>{const map=new Map();return {getItem:key=>map.get(key)??null,setItem:(key,value)=>map.set(key,String(value)),removeItem:key=>map.delete(key)}};
const at=(day='2026-03-10')=>{const clock=()=>new Date(clock.day+'T12:00:00');clock.day=day;return clock};
const seed=(count,clock=at())=>{const store=createPrayerStore(memory(),clock),a=store.saveCategory({name:'A'}),b=store.saveCategory({name:'B'});for(let i=0;i<count;i++)store.saveItem({title:'Motivo '+i,categoryId:i%2?a.id:b.id});return store};

test('a sessão do dia não muda depois de orar e troca no dia seguinte',()=>{
 const clock=at(),store=seed(12,clock),first=store.today().map(group=>group.id);
 assert.equal(first.length,5);
 store.apply(first,'pray');
 assert.deepEqual(store.today().map(group=>group.id),first);
 clock.day='2026-03-11';
 const next=store.today().map(group=>group.id);
 assert.equal(next.length,5);assert.ok(next.every(id=>!first.includes(id)),'quem já foi lembrado espera o próximo ciclo');
});
test('motivo novo ocupa a vaga da sessão no mesmo dia',()=>{
 const store=seed(2);assert.equal(store.today().length,2);
 store.saveItem({title:'Novo',categoryId:store.categories()[0].id});assert.equal(store.today().length,3);
});
test('destaque entra sempre e motivo sem categoria fica fora',()=>{
 const store=seed(8);store.reshuffle(1);
 const star=store.saveItem({title:'Diário',categoryId:store.categories()[0].id,starred:true}),loose=store.saveItem({title:'Solto'});
 assert.ok(store.today().some(group=>group.id===star.id));
 assert.ok(!generateSession(store.groups(),{size:50}).some(group=>group.id===loose.id));
});
test('prazo próximo passa na frente do sorteio, prazo vencido não',()=>{
 const store=seed(8),categoryId=store.categories()[0].id;
 const late=store.saveItem({title:'Vencido',categoryId,dueDate:'2026-03-01'}),soon=store.saveItem({title:'Perto',categoryId,dueDate:'2026-03-12'});
 const ids=generateSession(store.groups(),{date:'2026-03-10',size:1}).map(group=>group.id);
 assert.deepEqual(ids,[soon.id]);assert.notEqual(ids[0],late.id);
});
test('desfazer limpa o histórico do dia; novo ciclo preserva respostas',()=>{
 const store=seed(2),[one,two]=store.items();
 store.apply([one.id],'pray');store.apply([one.id],'unpray');assert.equal(store.history()['2026-03'].length,0);
 store.apply([one.id],'pray');store.apply([two.id],'resolve');store.resetCycle();
 assert.equal(store.items().find(item=>item.id===one.id).cycleDone,false);assert.ok(store.items().find(item=>item.id===two.id).resolvedAt);
 assert.deepEqual(store.history()['2026-03'].map(event=>event.a),['pray','resolve']);
});
test('sequência conta até ontem quando hoje ainda não foi orado; a resposta fica guardada',()=>{
 const clock=at('2026-03-08'),store=seed(1,clock),[item]=store.items();
 for(const day of ['2026-03-08','2026-03-10','2026-03-11','2026-03-12']){clock.day=day;store.apply([item.id],'pray');store.resetCycle()}
 clock.day='2026-03-13';assert.equal(store.insights().streak,2+1);assert.deepEqual(store.insights().byItem.get(item.id),{count:4,last:'2026-03-12'});
 clock.day='2026-03-14';assert.equal(store.insights().streak,0);
 store.apply([item.id],'resolve',{answer:' Curado '});assert.equal(store.items()[0].answer,'Curado');
 store.merge({items:[{id:item.id,kind:'reason',title:'Do Elo',updatedAt:'2027-01-01T00:00:00Z'}],categories:[],history:{}});
 assert.equal(store.items()[0].title,'Do Elo');assert.equal(store.items()[0].answer,'Curado','importar não apaga o relato');
});
test('mover a pessoa leva os motivos; excluir a categoria não apaga nada',()=>{
 const store=seed(0),[a,b]=store.categories(),person=store.saveItem({kind:'person',title:'Fulano',categoryId:a.id}),reason=store.saveItem({title:'Saúde',personId:person.id});
 const find=id=>store.items().find(item=>item.id===id);
 assert.equal(find(reason.id).categoryId,a.id);
 store.saveItem({id:person.id,categoryId:b.id});assert.equal(find(reason.id).categoryId,b.id);
 store.removeCategory(b.id);assert.equal(store.items().length,2);assert.equal(find(reason.id).categoryId,'');
});
const elo=()=>({version:1,finance_accounts:[{id:'f1',name:'Banco secreto'}],settings:[{id:'x',prayer_session_size:8}],
 collections:[{id:'c1',kind:'prayer',name:'Família'},{id:'c2',kind:'prayer',name:'Entrada',is_inbox:true},{id:'c3',kind:'tasks',name:'Compras'},{id:'c4',kind:'prayer',name:'De outra pessoa',shared:true}],
 items:[{id:'p1',kind:'person',title:'Fulano',collection_id:'c1'},{id:'r1',kind:'reason',title:'Saúde',collection_id:'c1',parent_id:'p1',priority:3,due_date:'2026-04-01',cycle_done:true,updated_at:'2026-01-02T00:00:00Z'},
  {id:'r2',kind:'reason',title:'Emprego',collection_id:'c1',completed:true,resolved_at:'2026-01-05T10:00:00+00:00'},{id:'r3',kind:'reason',title:'Solto',collection_id:'c2',inbox:true},{id:'t1',kind:'task',title:'Leite',collection_id:'c3'},{id:'r9',kind:'reason',title:'Alheio',collection_id:'c4',shared:true}],
 prayer_history:[{id:'h1',item_id:'r1',title_snapshot:'Saúde',person_snapshot:'Fulano',action:'pray',prayed_on:'2026-01-03',created_at:'1'},{id:'h2',item_id:'r1',title_snapshot:'Saúde',action:'unpray',prayed_on:'2026-01-03',created_at:'2'},{id:'h3',item_id:'r1',title_snapshot:'Saúde',person_snapshot:'Fulano',action:'pray',prayed_on:'2026-01-04',created_at:'3'},{id:'h4',title_snapshot:'Novo ciclo de oração',action:'reset',prayed_on:'2026-01-04',created_at:'4'}]});
test('do Elo só entram as orações do próprio usuário',()=>{
 const data=readEloFile(JSON.stringify(elo()));
 assert.deepEqual(data.categories.map(item=>item.name),['Família']);
 assert.deepEqual(data.items.map(item=>item.title),['Fulano','Saúde','Emprego','Solto']);
 assert.ok(!JSON.stringify(data).includes('Banco secreto'));
 const by=Object.fromEntries(data.items.map(item=>[item.title,item]));
 assert.equal(by['Saúde'].starred,true);assert.equal(by['Saúde'].personId,'p1');assert.equal(by['Saúde'].dueDate,'2026-04-01');assert.ok(by.Emprego.resolvedAt);assert.equal(by.Solto.categoryId,'');
 assert.deepEqual(data.history,{'2026-01':[{d:'2026-01-04',a:'pray',i:'r1',t:'Saúde',p:'Fulano'}]});assert.equal(data.sessionSize,8);
 assert.throws(()=>readEloFile('{"a":1}'),/não é uma exportação/);assert.throws(()=>readEloFile('x'),/não é uma exportação/);
});
test('importar de novo não duplica nem desfaz o que mudou aqui',()=>{
 const store=createPrayerStore(memory(),at()),data=convertEloData(elo());
 assert.equal(store.merge(data).added,4);assert.equal(store.sessionSize(),8);
 store.saveItem({id:'r1',title:'Saúde e descanso'});
 assert.deepEqual(store.merge(data),{added:0,updated:0});
 assert.equal(store.items().find(item=>item.id==='r1').title,'Saúde e descanso');assert.equal(store.history()['2026-01'].length,1);
 const newer=elo();newer.items[1].title='Do Elo';newer.items[1].updated_at='2026-05-01T00:00:00Z';
 assert.deepEqual(store.merge(convertEloData(newer)),{added:0,updated:1});
});
test('a nuvem reenvia só o motivo e o mês alterados',()=>{
 const items=[{id:'a',title:'A'},{id:'b',title:'B'}],history={'2026-01':[{d:'2026-01-01',a:'pray',i:'a',t:'A'}],'2026-02':[]};
 for(const [key,value] of [[PRAYER_KEYS.items,items],[PRAYER_KEYS.history,history]]){const wire=encodeCloudValue(key,JSON.stringify(value));assert.equal(wire.size,3);assert.deepEqual(JSON.parse(decodeCloudRows(wire).get(key)),value)}
});
