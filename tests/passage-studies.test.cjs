const test=require('node:test');
const assert=require('node:assert/strict');
const path=require('node:path');
const {buildSync}=require('esbuild');
const {outputFiles}=buildSync({entryPoints:[path.join(__dirname,'..','passage-studies.js')],bundle:true,format:'cjs',platform:'node',write:false});
const loaded={exports:{}};new Function('module','exports','require',outputFiles[0].text)(loaded,loaded.exports,require);
const m=loaded.exports,labels=text=>m.findReferences(text).map(m.referenceLabel);

test('reconhece as formas comuns de citar',()=>{
  assert.deepEqual(labels('Veja Jo 3:16, 1Co 13.4-7 e 1 João 4:8.'),['João 3:16','1 Coríntios 13:4–7','1 João 4:8']);
  assert.deepEqual(labels('Salmo 23; Sl 1; Rm 5–8; joão capítulo 3'),['Salmos 23','Salmos 1','Romanos 5–8','João 3']);
  assert.deepEqual(labels('Jó 3:1 e Jo 3:1 e 2 Pe 1:3'),['Jó 3:1','João 3:1','2 Pedro 1:3']);
  assert.deepEqual(labels('Jo 3:16, 18 e 20; 4:2-3'),['João 3:16','João 3:18','João 3:20','João 4:2–3']);
  assert.deepEqual(labels('Jo 3:36-4:3'),['João 3:36–4:3']);
  assert.deepEqual(labels('Jd 3 e Fm 1'),['Judas 1:3','Filemom 1']);
});
test('não confunde palavras comuns com livros',()=>{
  assert.deepEqual(labels('os 12 discípulos, na 3 vez. Os 12 foram; Na 2 semana; is 40'),[]);
  assert.deepEqual(labels('Os 6. Is 40, Projeto 3:16 e Jo 99:1'),['Oséias 6','Isaías 40']);
  assert.deepEqual(labels('Jo 3:16, 18 pontos'),['João 3:16']);
});

const chapter=(id,book,number,notebooks,source='main')=>({source,id,bookId:'jo',version:'nvi',book,chapter:number,notebooks});
const target={book:43,chapter:3,start:16,end:18};
const collect=extra=>m.collectPassageStudies({target,bookNumber:id=>({jo:43,rm:45})[id]||0,...extra});

test('sermões: o texto base vem antes de quem só cita, e os versículos abertos antes do resto',()=>{
  const sermon=(id,data,extra={})=>({id,title:id,data,...extra});
  const found=collect({sermons:[
    sermon('cita',{h_texto:'Rm 5',sermonOutlineHtml:'<p>Deus prova o seu amor; veja <a>Jo&nbsp;3:16</a>.</p>'}),
    sermon('capitulo',{passages:{tabs:[{book:'jo',chapter:3,range:{chapter:3,start:1,end:8}}]},form_dataPregacao:'2026-05-01'}),
    sermon('base',{h_texto:'Jo 3:16-18',form_dataPregacao:'2026-01-01',form_locais:'Igreja Central'}),
    sermon('serie',{h_texto:'João 2-4'}),
    sermon('aula',{h_texto:'Jo 3'},{kind:'lesson'}),
    sermon('campo',{form_paralelos:'Comparar com Jo 3:1'}),
    sermon('outro',{h_texto:'Jo 4:1',form_locais:'Sala Jo 3'}),sermon('vazio',undefined)
  ]});
  assert.deepEqual(found.sermons.map(item=>item.record.id),['base','serie','capitulo','cita','campo']);
  assert.deepEqual(found.lessons.map(item=>item.record.id),['aula']);
  assert.equal(found.sermons[0].label,'João 3:16–18');assert.equal(found.sermons[0].place,'Igreja Central');
  assert.equal(found.sermons[3].excerpt,'Deus prova o seu amor; veja Jo 3:16.');assert.equal(found.sermons[3].about,false);
});
test('anotações: junta versões e notas ligadas, e acha citações em outros capítulos',()=>{
  const main={profileId:'a',name:'Caderno principal'},linked=[{text:'Amor que entrega',linkedId:'x'}];
  const found=collect({hasHandwriting:value=>Boolean(value?.strokes?.length),chapters:[
    chapter('nvi:jo:3',43,3,[{...main,content:{chapterNote:'Nicodemos de noite',notes:{16:linked,17:linked,2:'Fariseu',5:[{text:'\u200b '}]}}},{profileId:'b',name:'Exegese',content:{handwriting:{strokes:[1]}}}]),
    chapter('ara:jo:3',43,3,[{...main,content:{notes:{16:linked}}}]),
    chapter('nvi:rm:5',45,5,[{...main,content:{notes:{8:[{text:'Ligar com Jo 3:16'}],9:[{text:'Nada a ver'}]}}}])
  ]});
  assert.deepEqual(found.notes.map(note=>[note.kind,m.verseLabel(note.verses),note.cites]),[['verse','16–17',false],['chapter','',false],['verse','2',false],['handwriting','',false],['verse','8',true]]);
  assert.equal(found.notes[0].places.length,3);
  assert.equal(m.studiesSummary(found),'5 anotações');
});
test('o caderno aberto não conta no próprio capítulo, mas conta quando cita de outro',()=>{
  const main={profileId:'a',name:'Caderno principal',content:{chapterNote:'Resumo',notes:{16:[{text:'Amor'}]},handwriting:{strokes:[1]}}};
  const chapters=[chapter('nvi:jo:3',43,3,[main,{profileId:'b',name:'Lectio divina',content:{notes:{2:'Fariseu'}}}]),chapter('ara:jo:3',43,3,[main]),
    chapter('nvi:rm:5',45,5,[{...main,content:{notes:{8:'Ligar com Jo 3:16'}}}])];
  const open=profileId=>collect({chapters,hasHandwriting:Boolean,openNotebook:{source:'main',id:'nvi:jo:3',profileId}}).notes.map(note=>`${note.notebook} ${note.kind} ${m.verseLabel(note.verses)}`);
  assert.deepEqual(open('a'),['Lectio divina verse 2','Caderno principal verse 8']);
  assert.deepEqual(open('b'),['Caderno principal verse 16','Caderno principal chapter ','Caderno principal handwriting ','Caderno principal verse 8']);
});
test('livros entram pelo que foi escrito no resumo',()=>{
  const found=collect({books:[{id:'l1',title:'A cruz',summary:{chapters:[{argument:'Base em João 3:16',sections:[]}]}},{id:'l2',title:'Outro',notes:'Rm 8'}]});
  assert.deepEqual(found.books.map(item=>item.book.id),['l1']);
  assert.equal(m.studiesSummary({sermons:[1],lessons:[1,2],notes:[],books:found.books}),'1 sermão, 2 aulas e 1 livro');
  assert.equal(collect({}).total,0);
});
