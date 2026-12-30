const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {buildSync}=require('esbuild');
const load=name=>{
 const {outputFiles}=buildSync({entryPoints:[path.join(__dirname,'..',name)],bundle:true,format:'cjs',write:false});
 const module={exports:{}};new Function('module','exports',outputFiles[0].text)(module,module.exports);return module.exports;
};
const {alignVerse,createAlignmentTable,tokenizePortuguese}=load('original-alignment.js');
const {parseGreekBook,parseHebrewBook}=load('bible-original.js');
const {mapHebrewVerse}=load('original-versification.js');
const table=name=>createAlignmentTable(JSON.parse(fs.readFileSync(path.join(__dirname,`../assets/original-alignment/${name}.json`),'utf8')));
const greek=table('greek'),hebrew=table('hebrew');
const MATTHEW=[['Βίβλος','N- ----NSF-','βίβλος'],['γενέσεως','N- ----GSF-','γένεσις'],['Ἰησοῦ','N- ----GSM-','Ἰησοῦς'],['χριστοῦ','N- ----GSM-','Χριστός'],['υἱοῦ','N- ----GSM-','υἱός'],['Δαυὶδ','N- ----GSM-','Δαυίδ'],['υἱοῦ','N- ----GSM-','υἱός'],['Ἀβραάμ','N- ----GSM-','Ἀβραάμ']]
 .map(([word,morph,lemma])=>`010101 ${morph} ${word} ${word} ${word} ${lemma}`).join('\n');
const PSALM=`<osis><verse osisID="Ps.13.1"><w lemma="l/5329" morph="HRd/Vprmsa">לַ/מְנַצֵּ֗חַ</w><w lemma="4210" morph="HNcmsa">מִזְמ֥וֹר</w><w lemma="l/1732" morph="HR/Np">לְ/דָוִֽד</w></verse>
<verse osisID="Ps.13.2"><w lemma="5704" morph="HR">עַד</w><w lemma="575" morph="HTi">אָ֣נָה</w><w lemma="3068" morph="HNp">יְ֭הוָה</w><w lemma="7911" morph="HVqi2ms/Sp1cs">תִּשְׁכָּחֵ֣/נִי</w><w lemma="5331" morph="HNcmsa">נֶ֑צַח</w></verse></osis>`;
const pairs=({cols},words)=>Object.fromEntries(cols.filter(col=>col.role==='head').map(col=>[col.surface,col.origIdxs.map(index=>words[index].text)]));

test('Mateus 1:1 na NVI: toda palavra grega tem par, inclusive Registro e Davi',()=>{
 const words=parseGreekBook(MATTHEW).chapters.get(1).get(1);
 const result=alignVerse(greek,'Registro da genealogia de Jesus Cristo, filho de Davi, filho de Abraão:',words);
 assert.deepEqual(result.unalignedOriginal,[]);
 const found=pairs(result,words);
 assert.deepEqual(found.Registro,['Βίβλος']);assert.deepEqual(found.genealogia,['γενέσεως']);assert.deepEqual(found['Davi,'],['Δαυὶδ']);
 assert.deepEqual(result.cols.filter(col=>col.surface==='filho').map(col=>col.origIdxs),[[4],[6]]);
});

test('Davi e Moisés recebem o número de Strong, apesar da grafia diferente no dicionário',()=>{
 const dict={G1138:{l:'Δαβίδ',d:'Davi'},G3475:{l:'Μωσεύς',d:'Moisés'}};
 const text=['Δαυίδ','Μωϋσῆς'].map(lemma=>`010101 N- ----NSM- ${lemma} ${lemma} ${lemma} ${lemma}`).join('\n');
 const words=parseGreekBook(text,{dict,greekIndex:{exact:new Map(),norm:new Map()}}).chapters.get(1).get(1);
 assert.deepEqual(words.map(word=>word.strongs),['G1138','G3475']);
});

test('Salmo 13:1 compara com o versículo certo e separa o título',()=>{
 const book=parseHebrewBook(18,PSALM),words=book.chapters.get(13).get(1);
 assert.ok(book.renumbered.has('13:1'));
 assert.deepEqual(words.map(word=>Boolean(word.isTitle)),[true,true,true,false,false,false,false,false]);
 const text='Até quando, SENHOR? Para sempre te esquecerás de mim?',result=alignVerse(hebrew,text,words),found=pairs(result,words);
 assert.deepEqual(result.unalignedOriginal,[]);assert.deepEqual(result.absentOriginal,[0,1,2]);
 assert.equal(found['SENHOR?'].length,1);assert.equal(found.sempre.length,1);assert.equal(found['esquecerás'].length,1);
 const titled=alignVerse(hebrew,`Ao mestre de música. Salmo de Davi. ${text}`,words);
 assert.deepEqual(titled.absentOriginal,[]);assert.deepEqual(pairs(titled,words)['Davi.'],[words[2].text]);
});

test('numeração hebraica: Joel, Malaquias, Isaías e Gênesis',()=>{
 assert.deepEqual(mapHebrewVerse(28,3,1),[2,28]);assert.deepEqual(mapHebrewVerse(28,4,1),[3,1]);
 assert.deepEqual(mapHebrewVerse(38,3,19),[4,1]);assert.deepEqual(mapHebrewVerse(22,64,1),[64,2]);
 assert.deepEqual(mapHebrewVerse(0,32,1),[31,55]);assert.deepEqual(mapHebrewVerse(0,1,1),[1,1]);
});

test('ajuste manual vence o automático e a divisão em palavras não muda',()=>{
 const words=parseGreekBook(MATTHEW).chapters.get(1).get(1),text='Registro da genealogia de Jesus Cristo, filho de Davi, filho de Abraão:';
 const result=alignVerse(greek,text,words,{0:-1,1:0});
 assert.equal(result.cols[0].role,'none');assert.ok(result.cols[0].manual);assert.deepEqual(result.cols[1].origIdxs,[0]);assert.equal(result.manualCount,2);
 assert.deepEqual(tokenizePortuguese('— Disse-lhe Jesus: “Vem!”').map(token=>[token.surface,token.forms.join('+')]),[['Disse-lhe','disse+lhe'],['Jesus:','jesus'],['“Vem!”','vem']]);
});

test('versículo sem palavras no original não quebra',()=>{
 assert.deepEqual(alignVerse(greek,'Texto qualquer',[]).cols.map(col=>col.role),['none','none']);
 assert.deepEqual(alignVerse(greek,'',parseGreekBook(MATTHEW).chapters.get(1).get(1)).cols,[]);
});
