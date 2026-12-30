const test=require('node:test');
const assert=require('node:assert/strict');
const path=require('node:path');
const {buildSync}=require('esbuild');
const load=name=>{
 const {outputFiles}=buildSync({entryPoints:[path.join(__dirname,'..',name)],bundle:true,format:'cjs',platform:'node',write:false});
 const module={exports:{}};new Function('module','exports','require',outputFiles[0].text)(module,module.exports,require);return module.exports;
};
const {createPrayerStore,generateSession,PRAYER_KEYS}=load('prayer.js');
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
});
test('mover a pessoa leva os motivos; excluir a categoria não apaga nada',()=>{
 const store=seed(0),[a,b]=store.categories(),person=store.saveItem({kind:'person',title:'Fulano',categoryId:a.id}),reason=store.saveItem({title:'Saúde',personId:person.id});
 const find=id=>store.items().find(item=>item.id===id);
 assert.equal(find(reason.id).categoryId,a.id);
 store.saveItem({id:person.id,categoryId:b.id});assert.equal(find(reason.id).categoryId,b.id);
 store.removeCategory(b.id);assert.equal(store.items().length,2);assert.equal(find(reason.id).categoryId,'');
});
test('responder não traz outro motivo para a lista do dia',()=>{
 const clock=at(),store=seed(12,clock),first=store.today().map(group=>group.id);
 store.apply([first[0]],'resolve');assert.deepEqual(store.today().map(group=>group.id),first.slice(1));
 store.saveItem({title:'Novo',categoryId:store.categories()[0].id});store.removeItem(first[1]);
 assert.equal(store.today().length,4,'a vaga do excluído é preenchida; a do respondido, não');assert.equal(store.today().length,4);
 store.apply([first[0]],'reopen');assert.ok(store.today().some(group=>group.id===first[0]));
 store.apply([first[0]],'resolve');store.swap(first[2]);assert.equal(store.today().length,4);
 clock.day='2026-03-11';assert.equal(store.today().length,5);
});
test('a nuvem reenvia só o motivo e o mês alterados',()=>{
 const items=[{id:'a',title:'A'},{id:'b',title:'B'}],history={'2026-01':[{d:'2026-01-01',a:'pray',i:'a',t:'A'}],'2026-02':[]};
 for(const [key,value] of [[PRAYER_KEYS.items,items],[PRAYER_KEYS.history,history]]){const wire=encodeCloudValue(key,JSON.stringify(value));assert.equal(wire.size,3);assert.deepEqual(JSON.parse(decodeCloudRows(wire).get(key)),value)}
});
