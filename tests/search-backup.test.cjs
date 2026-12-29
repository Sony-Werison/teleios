const test=require('node:test');
const assert=require('node:assert/strict');
const path=require('node:path');
const {buildSync}=require('esbuild');
const load=name=>{
 const {outputFiles}=buildSync({entryPoints:[path.join(__dirname,'..',name)],bundle:true,format:'cjs',write:false});
 const module={exports:{}};new Function('module','exports',outputFiles[0].text)(module,module.exports);return module.exports;
};
const {rankSearchItems}=load('quick-search.js');
const {createBackup,readBackup,planRestore,mergeBackupValue}=load('backup.js');
const LIB='canvas-biblico-sermon-library-v1',TRASH='canvas-biblico-sermon-trash-v1',NOTES='canvas-biblico-scripture-notes-v1';
const storageOf=data=>{const map=new Map(Object.entries(data).map(([key,value])=>[key,typeof value==='string'?value:JSON.stringify(value)]));return {get length(){return map.size},key:index=>[...map.keys()][index],getItem:key=>map.get(key)??null}};

test('busca ignora acentos, exige todas as palavras e prioriza o título',()=>{
 const items=[{group:'S',title:'Outro',body:'a esperança'},{group:'S',title:'A Esperança viva'},{group:'S',title:'Graça'}];
 assert.deepEqual(rankSearchItems(items,'ESPERANCA')[0].items.map(item=>item.title),['A Esperança viva','Outro']);
 assert.equal(rankSearchItems(items,'esperança zzz').length,0);
 assert.equal(rankSearchItems(items,'').length,0,'sem texto só aparecem os sugeridos');
});
test('backup guarda dados do usuário e deixa a sessão de fora',()=>{
 const backup=createBackup(storageOf({[LIB]:[],'sb-token':'segredo','canvas-biblico-active-sermon-v1':'x'}));
 assert.deepEqual(Object.keys(backup.data),[LIB]);
 assert.deepEqual(readBackup(JSON.stringify(backup)).entries,[[LIB,'[]']]);
});
test('restauração acrescenta, atualiza pelo mais novo e não apaga',()=>{
 const current=storageOf({[LIB]:[{id:'a',updatedAt:'2026-02-01',v:'atual'},{id:'b',updatedAt:'2026-01-01',v:'velho'},{id:'local',updatedAt:'2026-01-01'}]});
 const next=planRestore(current,[[LIB,JSON.stringify([{id:'a',updatedAt:'2026-01-01',v:'velho'},{id:'b',updatedAt:'2026-03-01',v:'novo'},{id:'c'}])]]);
 const merged=JSON.parse(next.get(LIB));
 assert.deepEqual(merged.map(item=>item.id),['a','b','local','c']);
 assert.equal(merged[0].v,'atual');assert.equal(merged[1].v,'novo');
});
test('capítulos já anotados são preservados e a lixeira não duplica',()=>{
 assert.deepEqual(JSON.parse(mergeBackupValue('{"jo:3":1}','{"jo:3":2,"jo:4":3}')),{'jo:3':1,'jo:4':3});
 const next=planRestore(storageOf({[LIB]:[],[TRASH]:[{id:'a'}]}),[[LIB,'[{"id":"a"}]'],[NOTES,'{}']]);
 assert.equal(next.get(TRASH),'[]');
 assert.equal(planRestore(storageOf({[LIB]:'[{"id":"a"}]'}),[[LIB,'[{"id":"a"}]']]).size,0);
});
test('arquivo inválido é recusado',()=>{
 for(const text of ['x','{}','{"format":"teleios-backup","version":1,"data":{}}',JSON.stringify({format:'teleios-backup',version:1,data:{[LIB]:'{}'}})])assert.throws(()=>readBackup(text));
});
