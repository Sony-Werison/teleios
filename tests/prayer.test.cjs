const test=require('node:test');
const assert=require('node:assert/strict');
const path=require('node:path');
const {buildSync}=require('esbuild');
const load=name=>{
 const {outputFiles}=buildSync({entryPoints:[path.join(__dirname,'..',name)],bundle:true,format:'cjs',platform:'node',write:false});
 const module={exports:{}};new Function('module','exports','require',outputFiles[0].text)(module,module.exports,require);return module.exports;
};
const {createPrayerStore,generateSession,updatesOf,PRAYER_KEYS,elapsedText,pickMemory}=load('prayer.js');
const {mergeCloudValue}=load('offline-store.js');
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
 const store=seed(8);store.saveSessionChoice({mode:'random',size:1});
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
test('o motivo de todos os dias volta a ficar pendente no dia seguinte, sem gravar nada',()=>{
 const clock=at(),storage=memory(),store=createPrayerStore(storage,clock),categoryId=store.saveCategory({name:'A'}).id;
 const daily=store.saveItem({title:'Diário',categoryId,starred:true}),common=store.saveItem({title:'Comum',categoryId}),done=id=>store.items().find(item=>item.id===id).cycleDone;
 store.apply([daily.id,common.id],'pray');assert.deepEqual([done(daily.id),done(common.id)],[true,true]);
 clock.day='2026-03-11';const saved=storage.getItem(PRAYER_KEYS.items);
 assert.deepEqual([done(daily.id),done(common.id)],[false,true],'o comum só volta em um novo ciclo');assert.equal(storage.getItem(PRAYER_KEYS.items),saved);
 assert.equal(store.apply([daily.id],'pray'),1,'pode ser marcado de novo');assert.equal(done(daily.id),true);assert.equal(store.insights().byItem.get(daily.id).count,2);
 store.apply([daily.id],'unpray');assert.equal(done(daily.id),false);assert.equal(store.insights().byItem.get(daily.id).count,1);
});
test('orações diárias em dois aparelhos se juntam sem perder a de hoje',()=>{
 const base=[{id:'a',kind:'reason',title:'A',starred:true,cycleDone:true,prayedAt:'2026-03-10T12:00:00.000Z'},{id:'b',kind:'reason',title:'B',notes:''}];
 const open=(list,day)=>{const storage=memory();storage.setItem(PRAYER_KEYS.items,JSON.stringify(list));return {storage,store:createPrayerStore(storage,at(day)),raw:()=>storage.getItem(PRAYER_KEYS.items)}};
 const phone=open(base,'2026-03-11'),desk=open(base,'2026-03-11');
 phone.store.apply(['a'],'pray');desk.store.saveItem({id:'b',notes:'Editado no computador'});
 const merged=open(JSON.parse(mergeCloudValue(PRAYER_KEYS.items,JSON.stringify(base),desk.raw(),phone.raw())),'2026-03-11').store.items();
 assert.equal(merged[0].cycleDone,true);assert.equal(merged[1].notes,'Editado no computador');
});
test('novidades têm data, preservam as anotações e se somam entre dois aparelhos',()=>{
 const clock=at(),store=seed(1,clock),[{id}]=store.items(),find=()=>store.items().find(item=>item.id===id);
 store.saveItem({id,notes:'Anotação antiga'});
 store.saveUpdate(id,{date:'2026-03-09',text:' Segunda '});store.saveUpdate(id,{date:'2026-03-01',text:'Primeira'});
 assert.deepEqual(updatesOf(find()).map(entry=>entry.text),['Primeira','Segunda']);assert.equal(find().notes,'Anotação antiga');
 assert.throws(()=>store.saveUpdate(id,{date:'2026-03-11',text:'Futuro'}),/até hoje/);assert.throws(()=>store.saveUpdate(id,{date:'2026-03-10',text:' '}),/Escreva/);
 const base=JSON.stringify(store.items()),device=()=>{const storage=memory();storage.setItem(PRAYER_KEYS.items,base);return {raw:()=>storage.getItem(PRAYER_KEYS.items),store:createPrayerStore(storage,clock)}};
 const phone=device(),desk=device(),[first]=updatesOf(find());
 phone.store.saveUpdate(id,{date:'2026-03-10',text:'Do celular'});phone.store.removeUpdate(id,first.id);desk.store.saveUpdate(id,{date:'2026-03-10',text:'Do computador'});
 const [merged]=JSON.parse(mergeCloudValue(PRAYER_KEYS.items,base,desk.raw(),phone.raw()));
 assert.deepEqual(updatesOf(merged).map(entry=>entry.text).sort(),['Do celular','Do computador','Segunda']);
 store.apply([id],'resolve',{answer:'Sim'});assert.equal(updatesOf(find()).length,2,'a resposta não apaga a história');
});
test('prazo vencido pergunta só pelos motivos abertos',()=>{
 const clock=at(),store=seed(0,clock),today=store.saveItem({title:'Hoje',dueDate:'2026-03-10'}),late=store.saveItem({title:'Vencido',dueDate:'2026-03-09'}),older=store.saveItem({title:'Mais antigo',dueDate:'2026-02-01'});store.saveItem({title:'Sem prazo'});
 assert.deepEqual(store.overdue().map(item=>item.id),[older.id,late.id]);
 store.saveItem({id:older.id,dueDate:''});store.apply([late.id],'resolve');assert.deepEqual(store.overdue(),[]);
 clock.day='2026-03-11';assert.deepEqual(store.overdue().map(item=>item.id),[today.id]);
});
test('a primeira escolha fica guardada e só refaz a lista de hoje se mudar algo',()=>{
 const store=seed(12),first=store.today().map(group=>group.id);assert.equal(store.sessionChoice().configured,false);
 store.saveSessionChoice({...store.sessionChoice()});assert.equal(store.sessionChoice().configured,true);assert.deepEqual(store.today().map(group=>group.id),first,'confirmar o padrão mantém a lista');
 store.saveSessionChoice({mode:'random',size:7});assert.equal(store.today().length,7);
 store.apply([store.today()[0].id],'pray');store.swap(store.today()[1].id);assert.deepEqual([store.sessionChoice().size,store.sessionChoice().configured],[7,true],'a lista do dia não apaga a escolha');
 assert.throws(()=>store.saveSessionChoice({mode:'categories',size:5}),/categoria/);assert.throws(()=>store.saveSessionChoice({mode:'people',size:5}),/pessoa/);
});
test('as categorias são escolhidas a cada dia, e as de ontem aparecem como oradas',()=>{
 const clock=at(),store=seed(8,clock),[a,b]=store.categories();store.saveCategory({name:'Vazia'});const star=store.saveItem({title:'Diário',categoryId:b.id,starred:true});
 const ids=()=>store.today().map(group=>group.id),marks=()=>store.sessionOptions('categories').map(entry=>[entry.name,entry.prayed]),inA=store.items().filter(item=>item.categoryId===a.id).map(item=>item.id);
 store.saveSessionChoice({mode:'categories',size:5,ids:[a.id]});assert.deepEqual(ids().sort(),[star.id,...inA].sort(),'a categoria entra inteira, com o de todos os dias');
 store.apply(ids(),'pray');assert.deepEqual(marks(),[['A',true],['B',false]],'categoria vazia não é opção');
 clock.day='2026-03-11';assert.equal(store.sessionChoice().pending,true);assert.deepEqual(store.sessionChoice().ids,[]);assert.deepEqual(ids(),[star.id]);assert.deepEqual(marks(),[['A',true],['B',false]]);
 store.saveSessionChoice({mode:'categories',size:5,ids:[a.id]});assert.ok(store.items().filter(item=>inA.includes(item.id)).every(item=>!item.cycleDone),'escolhida de novo, volta pendente hoje');
 assert.deepEqual(marks()[0],['A',true],'sem orar, a marca anterior continua');clock.day='2026-03-12';assert.deepEqual(marks()[0],['A',true]);
 store.resetCycle();assert.deepEqual(marks(),[['A',false],['B',false]]);assert.equal(store.sessionChoice().mode,'categories');
 store.saveSessionChoice({mode:'categories',size:5,ids:[a.id]});store.removeCategory(a.id);assert.equal(store.sessionChoice().pending,true,'sem a categoria, pergunta de novo');
});
test('as pessoas são escolhidas a cada dia; o sorteio não pergunta de novo',()=>{
 const clock=at(),store=seed(6,clock),[a]=store.categories(),person=title=>store.saveItem({kind:'person',title,categoryId:a.id}),one=person('Ana'),two=person('Beto'),motive=store.saveItem({title:'Saúde',personId:one.id});
 const ids=()=>store.today().map(group=>group.id),marks=()=>store.sessionOptions('people').map(entry=>entry.prayed);
 store.saveSessionChoice({mode:'people',size:5,ids:[two.id,one.id]});assert.deepEqual(ids(),[one.id,two.id]);store.apply([motive.id],'pray');assert.deepEqual(marks(),[true,false],'só quem foi orado é marcado');
 clock.day='2026-03-11';assert.deepEqual(ids(),[]);store.saveSessionChoice({mode:'people',size:5,ids:[two.id]});store.apply([two.id],'pray');assert.deepEqual(marks(),[true,true]);
 store.saveSessionChoice({mode:'random',size:3});assert.equal(store.today().length,3);clock.day='2026-03-12';assert.equal(store.sessionChoice().pending,false);assert.equal(store.today().length,3);
});
test('o tempo até a resposta sai em palavras',()=>{
 const cases=[['2026-03-10','2026-03-10','no mesmo dia'],['2026-03-10','2026-03-11','1 dia'],['2026-01-31','2026-02-28','28 dias'],['2026-01-10','2026-05-09','3 meses'],['2025-01-10','2026-03-10','1 ano e 2 meses'],['2024-03-10','2026-03-10','2 anos'],['2026-03-10','2026-03-01',''],['','2026-03-01','']];
 for(const [from,to,text] of cases)assert.equal(elapsedText(from,to),text);
});
test('uma resposta antiga reaparece em alguns dias e sempre no aniversário',()=>{
 const answer=(id,day,text='')=>({id,kind:'reason',title:id,resolvedAt:day+'T12:00:00',answer:text}),items=[answer('a','2025-06-15'),answer('b','2025-08-01','Curado'),answer('c','2026-03-01','Recente')];
 assert.equal(pickMemory(items,'2026-06-15').id,'a');assert.equal(pickMemory([answer('c','2026-03-01')],'2026-03-20'),null);
 const days=Array.from({length:28},(_,i)=>pickMemory(items,'2026-02-'+String(i+1).padStart(2,'0'))),shown=days.filter(Boolean);
 assert.ok(shown.length>=4&&shown.length<=16,String(shown.length));assert.ok(shown.every(item=>item.id==='b'),'prefere a que foi contada');
 assert.deepEqual(pickMemory(items,'2026-02-10'),pickMemory(items,'2026-02-10'));
});

test('envelope: aparência escolhida fica na categoria e a automática não muda com novas categorias',()=>{
 const storage=memory(),store=createPrayerStore(storage,at()),a=store.saveCategory({name:'Família'});store.saveCategory({name:'Igreja'});
 const look=id=>store.categories().find(item=>item.id===id).look,auto=look(a.id);assert.equal(auto.seal,'casa');
 store.saveCategory({name:'Ação social'});assert.deepEqual(look(a.id),auto);assert.equal(JSON.parse(storage.getItem('canvas-biblico-prayer-categories-v1')).find(item=>item.id===a.id).look,undefined);
 store.saveCategory({id:a.id,name:'Família',look:{...auto,color:8,paper:'kraft',seal:''}});store.saveCategory({id:a.id,name:'Parentes'});
 assert.deepEqual(look(a.id),{...auto,color:8,paper:'kraft',seal:''},'renomear mantém o envelope');assert.equal(store.categories().find(item=>item.id===a.id).color,8);
 store.saveCategory({id:a.id,name:'Parentes',look:{color:99,paper:'x'}});assert.equal(look(a.id).color,0,'valor desconhecido volta ao automático');
});
