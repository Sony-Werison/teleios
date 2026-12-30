const test=require('node:test');
const assert=require('node:assert/strict');
const path=require('node:path');
const {buildSync}=require('esbuild');
const load=name=>{
 const {outputFiles}=buildSync({entryPoints:[path.join(__dirname,'..',name)],bundle:true,format:'cjs',write:false});
 const module={exports:{}};new Function('module','exports',outputFiles[0].text)(module,module.exports);return module.exports;
};
const {rankSearchItems,matchingNote,markMatches,excerptAround}=load('quick-search.js');
const {notebookAnnotations,bookAnnotations}=load('annotation-search.js');
const {createBackup,readBackup,planRestore,mergeBackupValue}=load('backup.js');
const LIB='canvas-biblico-sermon-library-v1',TRASH='canvas-biblico-sermon-trash-v1',NOTES='canvas-biblico-scripture-notes-v1';
const storageOf=data=>{const map=new Map(Object.entries(data).map(([key,value])=>[key,typeof value==='string'?value:JSON.stringify(value)]));return {get length(){return map.size},key:index=>[...map.keys()][index],getItem:key=>map.get(key)??null}};

test('busca ignora acentos, exige todas as palavras e prioriza o título',()=>{
 const items=[{group:'S',title:'Outro',body:'a esperança'},{group:'S',title:'A Esperança viva'},{group:'S',title:'Graça'}];
 assert.deepEqual(rankSearchItems(items,'ESPERANCA')[0].items.map(item=>item.title),['A Esperança viva','Outro']);
 assert.equal(rankSearchItems(items,'esperança zzz').length,0);
 assert.equal(rankSearchItems(items,'').length,0,'sem texto só aparecem os sugeridos');
});
test('anotações do caderno: capítulo, versículos e notas ligadas uma vez só',()=>{
 assert.deepEqual(notebookAnnotations({chapterNote:'Novo\n nascimento\u200b',notes:{16:[{text:' '},{text:'Amor'},{text:'Dádiva',linkedId:'x'}],2:'Noite',17:[{text:'Dádiva',linkedId:'x'}]}}),[
  {key:'chapter',label:'Capítulo',text:'Novo nascimento'},{key:'2:0',text:'Noite',label:'v. 2'},{key:'16:0',text:'Amor',label:'v. 16'},{key:'x',text:'Dádiva',label:'v. 16, 17'}]);
 assert.deepEqual(notebookAnnotations(undefined),[]);
});
test('anotações do livro: resumo, capítulos, seções e observações',()=>{
 const notes=bookAnnotations({notes:'Edição antiga',summary:{theme:'Jornada',chapters:[{id:'a',title:'Capítulo 1',argument:''},{id:'b',title:'A porta',argument:'Estreita',sections:[{id:'s',name:'',argument:'Boa vontade'}]}]}});
 assert.deepEqual(notes.map(note=>[note.key,note.label,note.text]),[['theme','Tema do livro','Jornada'],['ch:b','A porta','Estreita'],['sec:b:s','A porta, seção','Boa vontade'],['notes','Observações','Edição antiga']]);
 assert.deepEqual(bookAnnotations({typedNotes:'Geral',noteSections:[{id:'n1',title:'Dia 1',text:'Fardo'},{id:'n2',title:'',text:''}]}).map(note=>[note.key,note.label,note.text]),[['general','Anotações gerais','Geral'],['note:n1','Dia 1','Fardo']]);
 assert.deepEqual(bookAnnotations({id:'x'}),[]);
});
test('busca nas anotações acha, explica o trecho e prefere palavras juntas',()=>{
 const book=(title,...texts)=>({group:'E',title,notes:texts.map((text,index)=>({key:String(index),label:'Tema',text}))});
 const apart=book('Separadas','a graça','é comum'),close=book('Juntas','outra','a graça comum');
 assert.deepEqual(rankSearchItems([apart,close],'graca comum')[0].items.map(item=>item.title),['Juntas','Separadas']);
 assert.equal(matchingNote(close,['graca','comum']).note.key,'1');
 assert.equal(matchingNote(close,['juntas','graca']).note.key,'1','o título cobre uma palavra e a anotação, a outra');
 assert.equal(matchingNote(close,['juntas']),null);
 assert.equal(rankSearchItems([apart],'tema').length,0,'o rótulo do campo não conta');
 assert.equal(rankSearchItems(Array.from({length:9},()=>book('L','fé')),'fe')[0].total,9);
 assert.deepEqual(markMatches('A Graça é',['graca']),[{text:'A ',hit:false},{text:'Graça',hit:true},{text:' é',hit:false}]);
 const long=`${'palavra '.repeat(30)}esperança ${'depois '.repeat(40)}`.trim(),cut=excerptAround(long,['esperanca']);
 assert.match(cut,/^…palavra .*esperança depois.* depois…$/);assert.ok(cut.length<160);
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
