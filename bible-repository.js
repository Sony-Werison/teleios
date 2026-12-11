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

let repositoryTreePromise;
async function repositoryTree(){
  if(!repositoryTreePromise)repositoryTreePromise=(async()=>{
    const response=await fetch('https://api.github.com/repos/damarals/biblias/git/trees/main?recursive=1',{headers:{Accept:'application/vnd.github+json'}});
    if(!response.ok)throw new Error(response.status===403?'O GitHub limitou temporariamente a consulta ao catálogo. Tente novamente mais tarde.':'Não foi possível consultar o catálogo do repositório.');
    const payload=await response.json();
    if(!Array.isArray(payload.tree)||payload.truncated)throw new Error('O catálogo do repositório veio incompleto.');
    return payload.tree.map(entry=>entry.path).filter(path=>/^data\/canonical\/[A-Z0-9]+\/[A-Z0-9]+\.json$/.test(path));
  })().catch(error=>{repositoryTreePromise=null;throw error});
  return repositoryTreePromise;
}

export async function downloadBibleEdition(code,onProgress=()=>{}){
  const edition=BIBLE_REPOSITORY_EDITIONS.find(item=>item.code===code);
  if(!edition)throw new Error('Versão não disponível no catálogo.');
  const paths=(await repositoryTree()).filter(path=>path.startsWith(`data/canonical/${code}/`));
  if(paths.length!==66)throw new Error(`${edition.code}: o repositório retornou ${paths.length} livros; esperado 66. A importação foi cancelada.`);
  const books=new Array(paths.length);let nextIndex=0,completed=0;
  async function worker(){
    while(nextIndex<paths.length){
      const index=nextIndex++,path=paths[index],response=await fetch(`https://raw.githubusercontent.com/damarals/biblias/main/${path}`);
      if(!response.ok)throw new Error(`Falha ao baixar ${path.split('/').at(-1)} (${response.status}).`);
      const book=await response.json();
      if(!book||typeof book.name!=='string'||!Array.isArray(book.chapters))throw new Error(`Formato inválido em ${path.split('/').at(-1)}.`);
      books[index]={id:String(book.code||path.split('/').at(-1).replace(/\.json$/,'')).toLowerCase(),name:book.name,chapters:book.chapters.map(chapter=>({number:Number(chapter.number),verses:(chapter.verses||[]).map(verse=>({number:Number(verse.number),text:String(verse.text||'')}))}))};
      onProgress(++completed,paths.length);
    }
  }
  await Promise.all(Array.from({length:4},worker));
  return {format:'teleios-bible',version:1,id:code.toLowerCase(),name:edition.name,abbreviation:code,language:'pt-BR',license:'Catálogo e software do repositório damarals/biblias sob MIT (Daniel Amaral, 2022–2026). A licença MIT não altera os direitos próprios das traduções; consulte a editora e os termos aplicáveis.',year:edition.year,publisher:edition.publisher,sourceUrl:BIBLE_REPOSITORY_URL,books};
}
