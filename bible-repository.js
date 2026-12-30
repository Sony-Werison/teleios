export const BIBLE_REPOSITORY_URL='https://github.com/damarals/biblias';
export const BIBLE_REPOSITORY_LICENSE_URL='https://github.com/damarals/biblias/blob/main/LICENSE';
export const BIBLE_REPOSITORY_EDITIONS=[
  {code:'ACF',name:'Almeida Corrigida e Fiel',year:'1994',publisher:'SBTB'},
  {code:'ARA',name:'Almeida Revista e Atualizada',year:'1993',publisher:'SBB'},
  {code:'ARC',name:'Almeida Revista e Corrigida',year:'1995',publisher:'SBB'},
  {code:'AS21',name:'Almeida Século 21',year:'2009',publisher:'Vida Nova'},
  {code:'JFAA',name:'Almeida Atualizada',year:'—',publisher:'—'},
  {code:'KJA',name:'King James Atualizada',year:'1999',publisher:'Abba Press'},
  {code:'KJF',name:'King James Fiel',year:'1611',publisher:'BVBooks'},
  {code:'NAA',name:'Nova Almeida Atualizada',year:'2017',publisher:'SBB'},
  {code:'NBV',name:'Nova Bíblia Viva',year:'2007',publisher:'Mundo Cristão'},
  {code:'NTLH',name:'Nova Tradução na Linguagem de Hoje',year:'1988',publisher:'SBB'},
  {code:'NVI',name:'Nova Versão Internacional',year:'2011',publisher:'Biblica'},
  {code:'NVT',name:'Nova Versão Transformadora',year:'2016',publisher:'Mundo Cristão'},
  {code:'TB',name:'Tradução Brasileira',year:'2010',publisher:'SBB'},
  {code:'MENS',name:'A Mensagem',year:'2016',publisher:'Editora Vida'},
  {code:'VFL',name:'Versão Fácil de Ler',year:'2017',publisher:'Bible League International'}
];

// Os mesmos 66 arquivos existem em todas as versões do catálogo. A lista fixa dispensa a API do GitHub, que limita as consultas por hora.
const BOOK_FILES='GEN EXO LEV NUM DEU JOS JDG RUT 1SA 2SA 1KI 2KI 1CH 2CH EZR NEH EST JOB PSA PRO ECC SNG ISA JER LAM EZK DAN HOS JOL AMO OBA JON MIC NAM HAB ZEP HAG ZEC MAL MAT MRK LUK JHN ACT ROM 1CO 2CO GAL EPH PHP COL 1TH 2TH 1TI 2TI TIT PHM HEB JAS 1PE 2PE 1JN 2JN 3JN JUD REV'.split(' ');
const BOOK_TIMEOUT_MS=45000;

async function fetchBook(code,file,signal){
  const url=`https://raw.githubusercontent.com/damarals/biblias/main/data/canonical/${code}/${file}.json`;
  for(let attempt=1;;attempt++){
    // Uma conexão parada não pode deixar o download pendurado para sempre.
    const controller=new AbortController(),stop=()=>controller.abort(),timer=setTimeout(stop,BOOK_TIMEOUT_MS);
    signal.addEventListener('abort',stop,{once:true});
    try{
      signal.throwIfAborted();
      const response=await fetch(url,{signal:controller.signal});
      if(!response.ok)throw new Error(`Falha ao baixar ${file} (${response.status}).`);
      return await response.json();
    }catch(error){
      if(signal.aborted||attempt===2)throw error;
    }finally{
      clearTimeout(timer);signal.removeEventListener('abort',stop);
    }
  }
}

export async function downloadBibleEdition(code,onProgress=()=>{},{signal}={}){
  const edition=BIBLE_REPOSITORY_EDITIONS.find(item=>item.code===code);
  if(!edition)throw new Error('Versão não disponível no catálogo.');
  const books=new Array(BOOK_FILES.length),group=new AbortController(),stop=()=>group.abort();let nextIndex=0,completed=0;
  if(signal?.aborted)stop();else signal?.addEventListener('abort',stop,{once:true});
  async function worker(){
    while(nextIndex<BOOK_FILES.length){
      const index=nextIndex++,file=BOOK_FILES[index],book=await fetchBook(code,file,group.signal);
      if(!book||typeof book.name!=='string'||!Array.isArray(book.chapters))throw new Error(`Formato inválido em ${file}.`);
      books[index]={id:String(book.code||file).toLowerCase(),name:book.name,chapters:book.chapters.map(chapter=>({number:Number(chapter.number),verses:(chapter.verses||[]).map(verse=>({number:Number(verse.number),text:String(verse.text||'')}))}))};
      onProgress(++completed,BOOK_FILES.length);
    }
  }
  // Se um livro falhar, os outros param também.
  try{await Promise.all(Array.from({length:4},worker))}catch(error){stop();throw error}finally{signal?.removeEventListener('abort',stop)}
  return {format:'teleios-bible',version:1,id:code.toLowerCase(),name:edition.name,abbreviation:code,language:'pt-BR',license:'Catálogo e software do repositório damarals/biblias sob MIT (Daniel Amaral, 2022–2026). A licença MIT não altera os direitos próprios das traduções; consulte a editora e os termos aplicáveis.',year:edition.year,publisher:edition.publisher,sourceUrl:BIBLE_REPOSITORY_URL,books};
}
