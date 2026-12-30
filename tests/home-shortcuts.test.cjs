const test=require('node:test');
const assert=require('node:assert/strict');
const path=require('node:path');
const {buildSync}=require('esbuild');
const {outputFiles}=buildSync({entryPoints:[path.join(__dirname,'..','home-shortcuts.js')],bundle:true,format:'cjs',platform:'node',write:false});
const loaded={exports:{}};new Function('module','exports','require',outputFiles[0].text)(loaded,loaded.exports,require);
const {readShortcuts,saveShortcuts,defaultShortcuts,rememberRecent,readRecents,sortByRecent,shortcutLimit,HOME_SHORTCUTS_KEY}=loaded.exports;
const memory=()=>{const map=new Map();return {getItem:key=>map.get(key)??null,setItem:(key,value)=>map.set(key,String(value))}};

test('sem escolha salva, ficam os atalhos padrão; lista vazia é uma escolha',()=>{
 const storage=memory();
 assert.deepEqual(readShortcuts(storage),defaultShortcuts());
 storage.setItem(HOME_SHORTCUTS_KEY,'{quebrado');assert.deepEqual(readShortcuts(storage),defaultShortcuts());
 saveShortcuts([],storage);assert.deepEqual(readShortcuts(storage),[]);
});
test('guarda até 8 atalhos, sem repetidos nem tipos desconhecidos',()=>{
 const storage=memory(),pins=Array.from({length:12},(_,index)=>({kind:'pin',type:'plan',ref:'p'+index,title:'Plano '+index}));
 saveShortcuts([{kind:'auto',auto:'next-sermon'},{kind:'auto',auto:'next-sermon'},{kind:'auto',auto:'outro'},{kind:'pin',type:'toString',ref:'x'},...pins],storage);
 const saved=readShortcuts(storage);
 assert.equal(saved.length,8);assert.deepEqual(saved.slice(0,2),[{kind:'auto',auto:'next-sermon'},pins[0]]);
});
test('os abertos por último vêm primeiro, sem repetir, e os demais mantêm a ordem',()=>{
 const storage=memory();
 for(const id of ['a','b','c','a'])rememberRecent('book',id,storage);
 assert.deepEqual(readRecents('book',storage),['a','c','b']);assert.deepEqual(readRecents('plan',storage),[]);
 for(let i=0;i<30;i++)rememberRecent('book','x'+i,storage);assert.equal(readRecents('book',storage).length,20);
 assert.deepEqual(sortByRecent([{id:'z'},{id:'b'},{id:'y'},{id:'a'}],['a','b']).map(item=>item.id),['a','b','z','y']);
});
test('cada automático guarda quantos itens junta; pregações marcadas não têm limite',()=>{
 const storage=memory(),auto=(id,limit)=>({kind:'auto',auto:id,limit});
 saveShortcuts([auto('recent-book',3),auto('recent-sermon',99),auto('active-plans',5),auto('next-sermon',2)],storage);
 const saved=readShortcuts(storage);
 assert.deepEqual(saved,[auto('recent-book',3),{kind:'auto',auto:'recent-sermon'},{kind:'auto',auto:'active-plans'},{kind:'auto',auto:'next-sermon'}]);
 assert.deepEqual(saved.map(shortcutLimit),[3,5,5,Infinity]);
});
