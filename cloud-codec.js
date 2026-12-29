const SHARD_PREFIX='canvas-biblico-cloud-record-v2:';
const FORMAT='teleios-cloud-collection-v2';
const LOCAL_KEYS=new Set(['canvas-biblico-sermon-v1','canvas-biblico-active-sermon-v1','canvas-biblico-bible-zoom-v1','canvas-biblico-outline-zoom-v1','canvas-biblico-pulpit-viewer-settings-v1']);
export const isCloudKey=key=>key.startsWith('canvas-biblico-')&&!LOCAL_KEYS.has(key);
export const isShardKey=key=>key.startsWith(SHARD_PREFIX);
const stable=value=>Array.isArray(value)?value.map(stable):value&&typeof value==='object'?Object.fromEntries(Object.keys(value).sort().map(key=>[key,stable(value[key])])):value;
const json=value=>JSON.stringify(stable(value));
const cleanChapter=value=>{if(!value||typeof value!=='object')return value;const next={...value};delete next.selected;delete next.selectedRanges;return next};
const shardKey=(key,id)=>SHARD_PREFIX+encodeURIComponent(key)+':'+encodeURIComponent(id);
export function encodeCloudValue(key,value){
 const result=new Map();if(!isCloudKey(key)||isShardKey(key))return result;
 if(value===null){result.set(key,null);return result}
 let parsed;try{parsed=JSON.parse(value)}catch{result.set(key,value);return result}
 let kind,entries,meta={};
 if((key==='canvas-biblico-sermon-library-v1'||key==='canvas-biblico-sermon-trash-v1'||key==='canvas-biblico-prayer-items-v1')&&Array.isArray(parsed)&&parsed.every(item=>typeof item?.id==='string')){kind='array';entries=parsed.map(item=>[item.id,item])}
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
