// Monta o corpus paralelo (unidades do original × palavras em português) para o train.cpp.
// Uso: node scripts/alignment/corpus.cjs <morphhb> <sblgnt> <biblias> <saída> [siglas a deixar de fora]
const {mkdirSync,readFileSync,readdirSync,writeFileSync}=require('node:fs');
const path=require('node:path');
const {buildSync}=require('esbuild');
const load=name=>{
 const {outputFiles}=buildSync({entryPoints:[path.join(__dirname,'../..',name)],bundle:true,format:'cjs',write:false});
 const module={exports:{}};new Function('module','exports',outputFiles[0].text)(module,module.exports);return module.exports;
};
const {ORIGINAL_BOOK_FILES,parseGreekBook,parseHebrewBook}=load('bible-original.js');
const {originalUnits,tokenizePortuguese}=load('original-alignment.js');

const [,,hebrewDir,greekDir,biblesDir,outDir,exclude='']=process.argv;
const BOOKS='GEN EXO LEV NUM DEU JOS JDG RUT 1SA 2SA 1KI 2KI 1CH 2CH EZR NEH EST JOB PSA PRO ECC SNG ISA JER LAM EZK DAN HOS JOL AMO OBA JON MIC NAM HAB ZEP HAG ZEC MAL MAT MRK LUK JHN ACT ROM 1CO 2CO GAL EPH PHP COL 1TH 2TH 1TI 2TI TIT PHM HEB JAS 1PE 2PE 1JN 2JN 3JN JUD REV'.split(' ');
// A Mensagem é uma paráfrase por parágrafos: não ajuda a aprender pares.
const skip=new Set(['MENS',...exclude.split(',').filter(Boolean)]);
const root=path.join(biblesDir,'data/canonical');
const versions=readdirSync(root).filter(code=>!skip.has(code)).sort();
mkdirSync(outDir,{recursive:true});

const originals=ORIGINAL_BOOK_FILES.map((file,book0)=>book0<39
  ?parseHebrewBook(book0,readFileSync(path.join(hebrewDir,'wlc',file),'utf8')).chapters
  :parseGreekBook(readFileSync(path.join(greekDir,file),'utf8')).chapters);

for(const [name,from,to] of [['hebrew',0,39],['greek',39,66]]){
  const units=new Map(),forms=new Map(),lines=[];
  const idOf=(map,key)=>{if(!map.has(key))map.set(key,map.size);return map.get(key)};
  for(const version of versions){
    for(let book0=from;book0<to;book0++){
      const book=JSON.parse(readFileSync(path.join(root,version,`${BOOKS[book0]}.json`),'utf8'));
      for(const chapter of book.chapters)for(const verse of chapter.verses){
        const words=(originals[book0].get(chapter.number)?.get(verse.number)||[]).filter(word=>!word.isTitle&&!word.isKetiv);
        const tokens=tokenizePortuguese(verse.text);
        if(!words.length||!tokens.length||tokens.length>150)continue;
        const source=words.flatMap((word,index)=>originalUnits(word).map(unit=>`${idOf(units,unit)}:${index}`));
        const target=tokens.flatMap((token,index)=>token.forms.map(form=>`${idOf(forms,form)}:${index}`));
        lines.push(`${source.join(' ')}\t${target.join(' ')}`);
      }
    }
  }
  writeFileSync(path.join(outDir,`${name}.txt`),`${units.size} ${forms.size} ${lines.length}\n${lines.join('\n')}\n`);
  writeFileSync(path.join(outDir,`${name}.vocab.json`),JSON.stringify({units:[...units.keys()],forms:[...forms.keys()]}));
  console.log(name,versions.length,'versões,',lines.length,'versículos,',units.size,'unidades,',forms.size,'formas');
}
