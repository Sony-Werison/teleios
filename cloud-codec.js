const SHARD_PREFIX='canvas-biblico-cloud-record-v2:';
const FORMAT='teleios-cloud-collection-v2';
const LOCAL_KEYS=new Set(['canvas-biblico-sermon-v1','canvas-biblico-active-sermon-v1','canvas-biblico-bible-zoom-v1','canvas-biblico-outline-zoom-v1','canvas-biblico-pulpit-viewer-settings-v1']);
// Versões anteriores do esboço: ficam na mesma tabela, mas nunca vão para o localStorage (ver outline-versions.js).
export const OUTLINE_VERSION_PREFIX='canvas-biblico-outline-version-v1:';
// Folhas manuscritas do diário de oração: também ficam só na tabela e no IndexedDB (ver prayer-journal.js).
export const PRAYER_INK_PREFIX='canvas-biblico-prayer-ink-v1:';
export const isCloudKey=key=>key.startsWith('canvas-biblico-')&&!LOCAL_KEYS.has(key)&&!key.startsWith(OUTLINE_VERSION_PREFIX)&&!key.startsWith(PRAYER_INK_PREFIX);
export const isShardKey=key=>key.startsWith(SHARD_PREFIX);
const stable=value=>Array.isArray(value)?value.map(stable):value&&typeof value==='object'?Object.fromEntries(Object.keys(value).sort().map(key=>[key,stable(value[key])])):value;
const json=value=>JSON.stringify(stable(value));
// Conteúdo recebido de outra pessoa mora nas mesmas chaves locais, com id "s~dono~registro".
// Ele nunca é gravado na conta de quem recebe: sai aqui e volta em graftShared.
export const isSharedId=id=>typeof id==='string'&&id.startsWith('s~');
const SHARED_LISTS=new Set(['canvas-biblico-sermon-library-v1','canvas-biblico-reading-plans-v1','canvas-biblico-bookshelf-v1','canvas-biblico-prayer-items-v1','canvas-biblico-prayer-categories-v1','canvas-biblico-notebook-pages-v1']);
const NOTEBOOK_KEY='canvas-biblico-scripture-notes-v1',READER_PREFIX='canvas-biblico-independent-reader-v1:';
export const mayHoldShared=key=>SHARED_LISTS.has(key)||key===NOTEBOOK_KEY||key.startsWith(READER_PREFIX);
const isRecord=value=>Boolean(value)&&typeof value==='object'&&!Array.isArray(value);
const NOTE_FIELDS=['breaks','marks','notes','chapterNote','handwriting','updatedAt'];
/** Os campos soltos do capítulo espelham o caderno aberto; ao trocar o caderno, eles acompanham. */
export function openProfile(data,profile){
 const next={...data,activeStudyNotebookId:profile?.id||'',selected:[]},content=profile?.content||{};
 for(const field of NOTE_FIELDS)if(content[field]===undefined)delete next[field];else next[field]=content[field];
 next.breaks||=[];next.marks||={};next.notes||={};next.chapterNote||='';return next;
}
function stripChapter(data){
 if(!Array.isArray(data?.studyNotebooks)||!data.studyNotebooks.some(profile=>isSharedId(profile?.id)))return data;
 const own=data.studyNotebooks.filter(profile=>!isSharedId(profile?.id));
 const next={...data,studyNotebooks:own};
 if(isSharedId(data.activeStudyNotebookId))return own.length?openProfile(next,own[0]):null;
 return own.length?next:null;
}
function stripCache(cache){const next={};for(const [id,data] of Object.entries(cache)){const clean=stripChapter(data);if(clean)next[id]=clean}return next}
export function stripSharedValue(key,parsed){
 if(SHARED_LISTS.has(key))return Array.isArray(parsed)?parsed.filter(item=>!isSharedId(item?.id)):parsed;
 if(key===NOTEBOOK_KEY)return isRecord(parsed)?stripCache(parsed):parsed;
 if(key.startsWith(READER_PREFIX))return isRecord(parsed?.cache)?{...parsed,cache:stripCache(parsed.cache)}:parsed;
 return parsed;
}
export function stripShared(key,raw){
 if(typeof raw!=='string'||!raw.includes('"s~')||!mayHoldShared(key))return raw;
 try{return JSON.stringify(stripSharedValue(key,JSON.parse(raw)))}catch{return raw}
}
/** Recoloca em um valor vindo da conta os itens compartilhados que já estavam neste navegador. */
export function graftShared(key,ownRaw,localRaw){
 if(typeof localRaw!=='string'||!localRaw.includes('"s~')||!mayHoldShared(key))return ownRaw;
 try{
  const local=JSON.parse(localRaw),own=ownRaw===null||ownRaw===undefined?null:JSON.parse(ownRaw);
  if(SHARED_LISTS.has(key)){const shared=local.filter(item=>isSharedId(item?.id));return shared.length?JSON.stringify([...(own||[]),...shared]):ownRaw}
  const graft=(ownCache,localCache)=>{
   const next={...ownCache};
   for(const [id,data] of Object.entries(localCache||{})){
    const shared=(data?.studyNotebooks||[]).filter(profile=>isSharedId(profile?.id));if(!shared.length)continue;
    const base=next[id]||{breaks:[],marks:{},notes:{},chapterNote:''},merged={...base,studyNotebooks:[...(base.studyNotebooks||[]),...shared]};
    const active=shared.find(profile=>profile.id===data.activeStudyNotebookId);
    // Um capítulo só com cadernos recebidos não pode exibir um caderno que não existe.
    next[id]=active||!next[id]?openProfile(merged,active||shared[0]):merged;
   }
   return next;
  };
  if(key===NOTEBOOK_KEY)return JSON.stringify(graft(own||{},local));
  return own?JSON.stringify({...own,cache:graft(own.cache||{},local.cache)}):localRaw;
 }catch{return ownRaw}
}
const cleanChapter=value=>{if(!value||typeof value!=='object')return value;const next={...value};delete next.selected;delete next.selectedRanges;return next};
const shardKey=(key,id)=>SHARD_PREFIX+encodeURIComponent(key)+':'+encodeURIComponent(id);
export function encodeCloudValue(key,value){
 const result=new Map();if(!isCloudKey(key)||isShardKey(key))return result;
 if(value===null){result.set(key,null);return result}
 let parsed;try{parsed=stripSharedValue(key,JSON.parse(value))}catch{result.set(key,value);return result}
 let kind,entries,meta={};
 if((key==='canvas-biblico-sermon-library-v1'||key==='canvas-biblico-sermon-trash-v1'||key==='canvas-biblico-prayer-items-v1'||key==='canvas-biblico-prayer-journal-v1'||key==='canvas-biblico-notebook-pages-v1')&&Array.isArray(parsed)&&parsed.every(item=>typeof item?.id==='string')){kind='array';entries=parsed.map(item=>[item.id,item])}
 else if(key==='canvas-biblico-sermon-structure-profiles-v1'&&Array.isArray(parsed?.profiles)){kind='profiles';entries=parsed.profiles.map(item=>[item.id,item]);meta={...parsed};delete meta.profiles}
 else if(key==='canvas-biblico-scripture-notes-v1'&&parsed&&typeof parsed==='object'&&!Array.isArray(parsed)){kind='object';entries=Object.entries(parsed).map(([id,data])=>[id,cleanChapter(data)])}
 else if(key.startsWith('canvas-biblico-independent-reader-v1:')&&parsed?.cache){kind='reader';entries=Object.entries(parsed.cache).map(([id,data])=>[id,cleanChapter(data)]);meta={...parsed};delete meta.cache;delete meta.zoom}
 // O histórico de oração é dividido por mês: só o mês alterado é reenviado.
 else if(key==='canvas-biblico-prayer-history-v1'&&parsed&&typeof parsed==='object'&&!Array.isArray(parsed)){kind='object';entries=Object.entries(parsed)}
 if(!kind){result.set(key,json(parsed));return result}
 if(new Set(entries.map(([id])=>id)).size!==entries.length)throw new Error('Identificadores duplicados nos dados a sincronizar.');
 for(const [id,data] of entries)result.set(shardKey(key,id),json(data));
 result.set(key,json({format:FORMAT,kind,ids:entries.map(([id])=>id),meta}));return result;
}
export function decodeCloudRows(wire){
 const result=new Map();
 for(const [key,value] of wire){
  if(!isCloudKey(key)||isShardKey(key))continue;
  let parsed;try{parsed=JSON.parse(value)}catch{result.set(key,value);continue}
  if(parsed?.format!==FORMAT){result.set(key,value===null?null:json(parsed));continue}
  if(!Array.isArray(parsed.ids)||!['array','profiles','object','reader'].includes(parsed.kind))throw new Error('Formato de sincronização inválido.');
  const entries=parsed.ids.map(id=>{const raw=wire.get(shardKey(key,id));if(raw==null)throw new Error('A sincronização está incompleta. Tente novamente.');return [id,JSON.parse(raw)]});
  const items=entries.map(([,data])=>data),object=Object.fromEntries(entries);
  result.set(key,json(parsed.kind==='array'?items:parsed.kind==='profiles'?{...parsed.meta,profiles:items}:parsed.kind==='reader'?{...parsed.meta,cache:object}:object));
 }
 return result;
}
export function comparableCloudValue(key,value){
 if(typeof value==='string'){try{const parsed=JSON.parse(value);if(parsed?.format===FORMAT)return json(parsed)}catch{}}
 const encoded=encodeCloudValue(key,value);return decodeCloudRows(encoded).get(key)??null;
}
export function ownedShardKeys(key,wire){const prefix=SHARD_PREFIX+encodeURIComponent(key)+':';return [...wire.keys()].filter(item=>item.startsWith(prefix))}
/** Os registros que a lista gravada na conta inclui, sem os que chegaram antes dela. */
export function referencedShardKeys(key,wire){try{const parsed=JSON.parse(wire.get(key));return parsed?.format===FORMAT?parsed.ids.map(id=>shardKey(key,id)).filter(item=>wire.has(item)):[]}catch{return []}}
/** A chave deste navegador a que uma linha da conta pertence. */
export const logicalKeyOf=key=>isShardKey(key)?decodeURIComponent(key.slice(SHARD_PREFIX.length).split(':')[0]):key;
