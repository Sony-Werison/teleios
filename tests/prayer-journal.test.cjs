// Diário de oração: busca, formato das folhas e envio entre aparelhos, com a nuvem simulada. Dados fictícios.
const test=require('node:test'),assert=require('node:assert/strict'),path=require('node:path');
const {buildSync}=require('esbuild');
// Os envios adiados não seguram o fim do teste.
const later=(run,wait)=>{const id=setTimeout(run,wait);id.unref();return id};
const mod={exports:{}};new Function('module','exports','setTimeout',buildSync({entryPoints:[path.join(__dirname,'../prayer-journal.js')],bundle:true,write:false,format:'cjs',platform:'neutral'}).outputFiles[0].text)(mod,mod.exports,later);
const {createJournal,createJournalInk,encodeInk,decodeInk,searchEntries,isBlankEntry}=mod.exports;
const stroke=(id,x=1)=>({id,tool:'pen',nib:'fountain',color:'ink-auto',width:2.6,opacity:1,points:[[x,2.5,.4],[x+3.5,1.1,.55],[x+9.5,40,1]]}),sheet=(...ids)=>({template:'lined',strokes:ids.map((id,index)=>stroke(id,index*10+.5))});
const memory=()=>{const map=new Map();return {getItem:key=>map.get(key)??null,setItem:(key,value)=>map.set(key,value)}};
const database=()=>{const rows=new Map(),key=(user,id)=>user+'|'+id;return {rows,get:async(user,id)=>structuredClone(rows.get(key(user,id))),all:async user=>[...rows.values()].filter(row=>row.user===user).map(row=>structuredClone(row)),change:async(user,id,change)=>{const next=change(structuredClone(rows.get(key(user,id))));if(next)rows.set(key(user,id),structuredClone({...next,user,id}));else if(next===null)rows.delete(key(user,id))}}};
const server=()=>{const rows=new Map(),state={online:true,during:null},check=()=>{if(!state.online)throw new Error('sem rede')};return {rows,state,read:async keys=>{check();return keys.filter(key=>rows.has(key)).map(key=>[key,rows.get(key)])},write:async list=>{check();const run=state.during;state.during=null;await run?.();for(const [key,value] of list)rows.set(key,value)},remove:async keys=>{check();for(const key of keys)rows.delete(key)}}};
const device=(cloud,journal,user={id:'ana'})=>{const db=database();return {db,user,ink:createJournalInk({cloud:()=>cloud,user:()=>user.id,journal,db,delay:1e6})}};
const ids=async(ink,id)=>(await ink.load(id)).data?.strokes.map(item=>item.id).sort();
const write=async(ink,journal,id,data)=>{const rev=ink.newRev();journal.save(id,{strokes:data.strokes.length,inkAt:rev});await ink.save(id,data,rev)};

test('a folha volta igual e ocupa menos',()=>{
 const data=sheet('a','b'),raw=encodeInk('r1',data);assert.deepEqual(decodeInk(raw),{rev:'r1',data});
 const long={template:'lined',strokes:[{...stroke('c'),points:Array.from({length:400},(_,index)=>[300+index*1.7,200+Math.round(Math.sin(index)*80)/10,.52].map(value=>Math.round(value*100)/100).map((value,axis)=>axis<2?Math.round(value*10)/10:value))}]};
 assert.deepEqual(decodeInk(encodeInk('r',long)).data,long);assert.ok(encodeInk('r',long).length<JSON.stringify(long).length*.65);
});
test('busca por título vem antes do texto e ignora acentos',()=>{
 const all=[{id:'1',date:'2026-01-02',title:'Trabalho',text:'Peço direção ao Senhor.'},{id:'2',date:'2026-01-01',title:'Direção para o ano',text:''}];
 assert.deepEqual(searchEntries(all,'direcao').map(item=>[item.entry.id,item.inTitle]),[['2',true],['1',false]]);assert.match(searchEntries(all,'senhor')[0].snippet,/Peço direção/);assert.equal(searchEntries(all,'nada').length,0);
});
test('salvar recria o que foi excluído enquanto era escrito; entrada vazia é reconhecida',()=>{
 const journal=createJournal(memory()),entry=journal.save('',{title:'Um'});journal.remove(entry.id);journal.save(entry.id,{title:'Um dois',date:'2026-01-01'});assert.equal(journal.get(entry.id).title,'Um dois');
 assert.ok(isBlankEntry({title:' ',text:'',strokes:0}));assert.ok(!isBlankEntry({title:'',text:'',strokes:1}));
});
test('dois aparelhos na mesma folha: os traços se somam e o apagado não volta',async()=>{
 const cloud=server(),journal=createJournal(memory()),a=device(cloud,journal),b=device(cloud,journal);journal.save('e',{});
 await write(a.ink,journal,'e',sheet('1','2'));await a.ink.sync();await b.ink.sync();assert.deepEqual(await ids(b.ink,'e'),['1','2']);
 const now=(await b.ink.load('e')).data;await write(b.ink,journal,'e',{...now,strokes:[now.strokes[1],stroke('3')]});
 const other=(await a.ink.load('e')).data;await write(a.ink,journal,'e',{...other,strokes:[...other.strokes,stroke('4')]});
 await b.ink.sync();await a.ink.sync();await b.ink.sync();assert.deepEqual(await ids(a.ink,'e'),['2','3','4']);assert.deepEqual(await ids(b.ink,'e'),['2','3','4']);assert.equal(journal.get('e').strokes,3);
});
test('o que é escrito durante o envio não se perde, nem o que foi escrito sem internet',async()=>{
 const cloud=server(),journal=createJournal(memory()),a=device(cloud,journal);journal.save('e',{});
 await write(a.ink,journal,'e',sheet('1'));cloud.state.during=()=>write(a.ink,journal,'e',sheet('1','2'));await a.ink.sync();assert.deepEqual(await ids(a.ink,'e'),['1','2']);await a.ink.sync();assert.equal(decodeInk([...cloud.rows.values()][0]).data.strokes.length,2);
 cloud.state.online=false;await write(a.ink,journal,'e',sheet('1','2','3'));assert.equal(await a.ink.sync(),false);
 // Sair da conta sem conexão guarda a folha até a mesma pessoa voltar; outra conta não a vê nem a envia
 await a.ink.clear();a.user.id='bia';assert.equal((await a.ink.load('e')).data,null);cloud.state.online=true;await a.ink.sync();assert.equal(decodeInk([...cloud.rows.values()][0]).data.strokes.length,2);
 a.user.id='ana';await a.ink.sync();assert.equal(decodeInk([...cloud.rows.values()][0]).data.strokes.length,3);
});
test('excluir remove a folha da conta, mas não a que outro aparelho acabou de mudar',async()=>{
 const cloud=server(),journal=createJournal(memory()),a=device(cloud,journal),b=device(cloud,journal);journal.save('e',{});await write(a.ink,journal,'e',sheet('1'));await a.ink.sync();await b.ink.sync();
 await write(b.ink,journal,'e',sheet('1','2'));await b.ink.sync();await a.ink.forget('e');await a.ink.sync();assert.equal(cloud.rows.size,1);assert.deepEqual(await ids(a.ink,'e'),['1','2']);
 const {inkAt}=journal.get('e');journal.remove('e');await b.ink.forget('e',inkAt);await b.ink.sync();assert.equal(cloud.rows.size,0);await a.ink.sync();assert.equal(a.db.rows.size,0);
});
test('backup leva as folhas e devolve só as da versão restaurada',async()=>{
 const cloud=server(),journal=createJournal(memory()),a=device(cloud,journal),b=device(server(),journal);journal.save('e',{});await write(a.ink,journal,'e',sheet('1'));const saved=await a.ink.exportAll();
 await b.ink.importAll({...saved,estranha:'{',outra:encodeInk('x',sheet('9'))});assert.deepEqual(await ids(b.ink,'e'),['1']);assert.equal(b.db.rows.size,1);
 journal.save('e',{inkAt:'mais nova'});const c=device(server(),journal);await c.ink.importAll(saved);assert.equal(c.db.rows.size,0);
});
