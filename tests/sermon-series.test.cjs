const test=require('node:test');
const assert=require('node:assert/strict');
const path=require('node:path');
const {buildSync}=require('esbuild');
const load=name=>{
 const {outputFiles}=buildSync({entryPoints:[path.join(__dirname,'..',name)],bundle:true,format:'cjs',platform:'node',write:false});
 const module={exports:{}};new Function('module','exports','require',outputFiles[0].text)(module,module.exports,require);return module.exports;
};
const m=load('sermon-series.js');
const ids=list=>list.map(item=>item.id).join('');

test('entrar, mover, ordenar por data e sair da série',()=>{
  const library=[{id:'a',date:'2027-03-01'},{id:'b'},{id:'c',date:'2027-01-01'},{id:'d'}],[a,b,c]=library;
  m.addToSeries(library,[a,b],'s');m.addToSeries(library,[c,a],'s');
  assert.equal(ids(m.seriesItems(library,'s')),'abc','quem já estava mantém a posição');
  assert.equal(m.moveInSeries(library,c,-1),true);assert.equal(ids(m.seriesItems(library,'s')),'acb');
  assert.equal(m.moveInSeries(library,a,-1),false,'o primeiro não sobe');
  assert.equal(ids(m.sortByDate(m.seriesItems(library,'s'),item=>item.date)),'cab','sem data vai para o fim');
  m.setSeriesSequence(library,'s',['c','a']);assert.equal(ids(m.seriesItems(library,'s')),'cab','quem faltou na lista fica no fim');
  m.removeFromSeries(a);assert.deepEqual(a,{id:'a',date:'2027-03-01'});
  assert.equal(ids(m.seriesItems(library,'s')),'cb');
});
test('registros sem posição ficam no fim, sem mudar entre si',()=>{
  assert.equal(ids(m.seriesItems([{id:'x',seriesId:'s'},{id:'y',seriesId:'s'},{id:'z',seriesId:'s',seriesOrder:1}],'s')),'zxy');
});
test('lista de séries ignora itens inválidos e repetidos',()=>{
  assert.deepEqual(m.normalizeSeries([null,{id:'1',name:' Romanos '},{id:'1',name:'x'},{name:'sem id'},{id:'2'}]),[{id:'1',name:'Romanos'},{id:'2',name:'Série sem nome'}]);
  assert.deepEqual(m.normalizeSeries({}),[]);
});
test('a série aparece na aba do que ela tem',()=>{
  const library=[{id:'a',seriesId:'s'},{id:'b',seriesId:'m',kind:'lesson'},{id:'c',seriesId:'m'}];
  assert.deepEqual(['','lesson'].map(kind=>m.seriesFitsKind(library,{id:'s'},kind)),[true,false]);
  assert.deepEqual(['','lesson'].map(kind=>m.seriesFitsKind(library,{id:'m'},kind)),[true,true],'mista aparece nas duas');
  assert.deepEqual(['','lesson'].map(kind=>m.seriesFitsKind(library,{id:'v',kind:'lesson'},kind)),[false,true],'vazia segue a aba em que nasceu');
});
test('contagem separa sermões e aulas',()=>{
  const lesson={kind:'lesson'};
  assert.equal(m.countLabel([]),'0 sermões');assert.equal(m.countLabel([{}]),'1 sermão');
  assert.equal(m.countLabel([lesson]),'1 aula');assert.equal(m.countLabel([{},{},lesson]),'2 sermões · 1 aula');
});

const names=list=>list.map(item=>item.name).join('');
const tree=()=>[{id:'a',name:'A'},{id:'b',name:'B',parentId:'a'},{id:'c',name:'C',parentId:'b'},{id:'d',name:'D',parentId:'a'},{id:'e',name:'E'}];
test('pastas: caminho, conteúdo e mudança de lugar',()=>{
  const list=tree(),[a,b,c]=list;
  assert.equal(names(m.seriesPath(list,c)),'ABC');assert.equal(names(m.seriesTree(list,a)),'ABCD');assert.equal(names(m.seriesChildren(list)),'AE');
  assert.equal(m.moveSeriesTo(list,a,'c'),false,'não entra em si mesma');assert.equal(m.moveSeriesTo(list,a,'a'),false);assert.equal(m.moveSeriesTo(list,a,'x'),false);
  assert.equal(m.moveSeriesTo(list,b,'e'),true);assert.equal(names(m.seriesPath(list,c)),'EBC');
  assert.equal(m.moveSeriesTo(list,b,''),true);assert.equal('parentId' in b,false);
});
test('ordem das pastas muda só entre as que foram arrastadas',()=>{
  const list=tree();m.setSeriesOrder(list,['d','b']);
  assert.equal(names(list),'ADCBE');assert.equal(names(m.seriesChildren(list,'a')),'DB');
});
test('pasta órfã ou em ciclo volta para o início',()=>{
  const list=m.normalizeSeries([{id:'a',name:'A',parentId:'b'},{id:'b',name:'B',parentId:'a'},{id:'c',name:'C',parentId:'sumiu'},{id:'d',name:'D',parentId:'d'},{id:'e',name:'E',parentId:'a'}]);
  assert.equal(names(m.seriesChildren(list)),'ACD');assert.equal(names(m.seriesTree(list,list[0])),'ABE');
});
test('a pasta aparece na aba do que há nas subpastas',()=>{
  const list=tree(),library=[{id:'x',seriesId:'c',kind:'lesson'}];
  assert.deepEqual(['','lesson'].map(kind=>m.seriesFitsKind(library,list[0],kind,list)),[true,true],'a subpasta D, vazia e antiga, vale para as duas');
  assert.deepEqual(['','lesson'].map(kind=>m.seriesFitsKind(library,list[1],kind,list)),[false,true]);
});
