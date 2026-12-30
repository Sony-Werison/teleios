const test=require('node:test'),assert=require('node:assert/strict'),path=require('node:path'),{buildSync}=require('esbuild');
const load=name=>{
 const {outputFiles}=buildSync({entryPoints:[path.join(__dirname,'..',name)],bundle:true,format:'cjs',platform:'node',write:false});
 const module={exports:{}};new Function('module','exports','require',outputFiles[0].text)(module,module.exports,require);return module.exports;
};
const memory=()=>{const data=new Map();return {getItem:key=>data.get(key)??null,setItem:(key,value)=>data.set(key,String(value)),data}};
const LONG='O farol continuou aceso durante a noite inteira, mesmo quando ninguém no porto olhava para ele.';

test('guarda, edita e exclui, reaproveitando a grafia dos temas',()=>{
  const {createIllustrationStore}=load('illustrations.js'),store=createIllustrationStore(memory());
  const first=store.save({kind:'story',title:' O  farol ',text:LONG,themes:'Fé, Graça, fé'});
  assert.equal(first.title,'O farol');assert.deepEqual(first.themes,['Fé','Graça']);
  const second=store.save({kind:'quote',text:'Tudo é graça.',themes:'graca; Esperança'});
  assert.deepEqual(second.themes,['Graça','Esperança']);
  assert.equal(store.save({...first,text:'Outro'}).createdAt,first.createdAt);assert.equal(store.items().length,2);
  assert.throws(()=>store.save({text:'  '}),/Escreva o texto/);
  store.remove(first.id);assert.deepEqual(store.items().map(item=>item.id),[second.id]);
});
test('busca sem acento em todos os campos e combina com tipo e tema',()=>{
  const {filterIllustrations}=load('illustrations.js');
  const items=[{id:'a',kind:'story',title:'O farol',text:LONG,author:'',source:'',themes:['Fé']},{id:'b',kind:'quote',title:'',text:'Tudo é graça',author:'Autor Exemplo',source:'Livro',themes:['Graça']}];
  const ids=options=>filterIllustrations(items,options).map(item=>item.id);
  assert.deepEqual(ids({query:'exemplo GRACA'}),['b']);assert.deepEqual(ids({kind:'story'}),['a']);assert.deepEqual(ids({theme:'Fé',query:'graça'}),[]);
});
test('o texto que entra no esboço é escapado e identificado',()=>{
  const {illustrationHtml}=load('illustrations.js');
  assert.equal(illustrationHtml({id:'q1',kind:'quote',title:'interno',text:'a < b',author:'A & B',source:'Livro, p. 3'}),'<blockquote data-illustration="q1">“a &lt; b”<br>— A &amp; B, <em>Livro, p. 3</em></blockquote>');
  assert.equal(illustrationHtml({id:'s1',kind:'story',title:'Farol',text:'um\n\ndois',author:'',source:''}),'<blockquote data-illustration="s1"><strong>Farol</strong><br>um<br><br>dois</blockquote>');
});
test('o uso vem do bloco inserido ou do mesmo texto colado; trecho curto não conta',()=>{
  const {createUsageIndex}=load('illustrations.js'),usageOf=createUsageIndex();
  const items=[{id:'a',text:LONG},{id:'b',text:'Tudo é graça'}],sermon=(id,html)=>({id,data:{sermonOutlineHtml:html}});
  const sermons=[sermon('1','<blockquote data-illustration="a">adaptado</blockquote>'),sermon('2',`<p>Antes</p><p>“${LONG.replace('noite','<b>noi</b>te')}”</p>`),sermon('3','<p>Tudo é graça</p>'),{id:'4'}];
  const ids=usage=>items.map(item=>usage.get(item.id).map(entry=>entry.id));
  assert.deepEqual(ids(usageOf(items,sermons)),[['1','2'],[]]);
  sermons[0]=sermon('1','<p>saiu</p>');assert.deepEqual(ids(usageOf(items,sermons)),[['2'],[]],'tirar do esboço tira o uso');
});
test('cada item sincroniza como um registro próprio',()=>{
  const {encodeCloudValue,decodeCloudRows}=load('cloud-codec.js'),{ILLUSTRATIONS_KEY}=load('illustrations.js');
  const rows=encodeCloudValue(ILLUSTRATIONS_KEY,JSON.stringify([{id:'a',text:'1'},{id:'b',text:'2'}]));
  assert.equal(rows.size,3);assert.deepEqual(JSON.parse(decodeCloudRows(rows).get(ILLUSTRATIONS_KEY)).map(item=>item.id),['a','b']);
});
