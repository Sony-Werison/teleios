// Edição sem internet: guarda no aparelho a última versão da conta (a base comum) e junta as edições na volta.
import {openProfile} from './cloud-codec.js';
import {merge3} from './share-merge.js';

const DB_NAME='teleios-offline-v1';
const NOTEBOOK_KEY='canvas-biblico-scripture-notes-v1',READER_PREFIX='canvas-biblico-independent-reader-v1:';

/** Linhas da conta em IndexedDB, por usuário. Sem IndexedDB, `load` devolve null e a edição sem internet fica desligada. */
export function createSnapshotStore(idb=globalThis.indexedDB){
  let ready=null;
  const range=user=>IDBKeyRange.bound([user],[user,[]]);
  const open=()=>ready||=new Promise((resolve,reject)=>{
    // Outra aba pode prender a abertura; o app não espera por ela.
    const limit=setTimeout(()=>reject(new Error('IndexedDB não respondeu.')),4000),request=idb.open(DB_NAME,1);
    request.onupgradeneeded=()=>{request.result.createObjectStore('rows',{keyPath:['user','key']});request.result.createObjectStore('accounts',{keyPath:'user'})};
    request.onsuccess=()=>{clearTimeout(limit);request.result.onversionchange=()=>{request.result.close();ready=null};resolve(request.result)};
    request.onerror=()=>{clearTimeout(limit);reject(request.error)};
  });
  const run=async(mode,action)=>{
    const tx=(await open()).transaction(['rows','accounts'],mode),result=action(tx.objectStore('rows'),tx.objectStore('accounts'));
    return new Promise((resolve,reject)=>{tx.oncomplete=()=>resolve(result);tx.onerror=tx.onabort=()=>reject(tx.error)});
  };
  return {
    available:Boolean(idb),
    async load(user){
      if(!idb)return null;
      const {rows,account}=await run('readonly',(rows,accounts)=>({rows:rows.getAll(range(user)),account:accounts.get(user)}));
      return account.result?{token:account.result.token,stash:account.result.stash||null,rows:rows.result.map(row=>[row.key,row.value,row.version])}:null;
    },
    /** Grava só as linhas que mudaram, tudo ou nada. */
    save:(user,token,changed,removed)=>run('readwrite',(rows,accounts)=>{
      for(const [key,value,version] of changed)rows.put({user,key,value,version});
      for(const key of removed)rows.delete([user,key]);
      const account=accounts.get(user);account.onsuccess=()=>accounts.put({...account.result,user,token});
    }),
    /** Edições não enviadas de uma conta quando outra entra no mesmo aparelho; null apaga. */
    stash:(user,entries)=>run('readwrite',(rows,accounts)=>{const account=accounts.get(user);account.onsuccess=()=>accounts.put({token:'',...account.result,user,stash:entries})}),
    clear:user=>idb?run('readwrite',(rows,accounts)=>{rows.delete(range(user));accounts.delete(user)}):Promise.resolve()
  };
}

const parse=value=>{try{return {ok:true,value:JSON.parse(value)}}catch{return {ok:false}}};
const isRecord=value=>Boolean(value)&&typeof value==='object'&&!Array.isArray(value);
// Os campos soltos do capítulo espelham o caderno aberto; juntados à parte, misturariam dois cadernos.
const alignChapters=cache=>{
  for(const [id,data] of Object.entries(cache)){
    const open=isRecord(data)&&Array.isArray(data.studyNotebooks)&&data.studyNotebooks.find(profile=>profile?.id===data.activeStudyNotebookId);
    if(open)cache[id]=openProfile(data,open);
  }
};
/** Junta duas versões de uma chave a partir da última versão comum. Os valores são os textos JSON guardados, ou null. */
export function mergeCloudValue(key,base,mine,theirs){
  if(mine===theirs||theirs===base)return mine;
  if(mine===base)return theirs;
  if(mine===null||theirs===null)return mine??theirs; // apagar não vence uma edição
  const ours=parse(mine),other=parse(theirs),was=base===null?{ok:true,value:undefined}:parse(base);
  if(!ours.ok||!other.ok)return mine;
  const merged=merge3(was.ok?was.value:undefined,ours.value,other.value);
  if(key===NOTEBOOK_KEY&&isRecord(merged))alignChapters(merged);
  else if(key.startsWith(READER_PREFIX)&&isRecord(merged?.cache))alignChapters(merged.cache);
  return JSON.stringify(merged);
}
