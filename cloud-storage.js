import {createClient} from '@supabase/supabase-js';

const DATA_PREFIX='canvas-biblico-';
const CONFIG_KEY='teleios-supabase-public-config-v1';
const DEFAULT_CONFIG={url:'https://jddepijzyaiufsaaazxn.supabase.co',publishableKey:'sb_publishable_LCKqt6KJBJqflERIra0w4w_VvtJCPQn'};
const TABLE='user_app_state';
const RESTORE_KEY='teleios-cloud-restore-v1';
const native={
  set:Storage.prototype.setItem,
  remove:Storage.prototype.removeItem,
  get:Storage.prototype.getItem
};
const isServiceRoleKey=value=>{
  if(/^sb_secret_/i.test(value))return true;
  try{return JSON.parse(atob(value.split('.')[1])).role==='service_role'}catch{return false}
};

function readConfig(){
  try{return JSON.parse(native.get.call(localStorage,CONFIG_KEY)||'null')||DEFAULT_CONFIG}catch{return DEFAULT_CONFIG}
}

export function createCloudStorage({onStatus=()=>{},onSession=()=>{},sanitizeStorageValue=(key,value)=>value}={}){
  let client=null,session=null,syncing=false,hydrating=false,queued=new Map(),timer=0,channel=null,authSubscription=null;
  let onConflict=({localCount,remoteCount})=>remoteCount?window.confirm(`Encontramos ${remoteCount} registros na nuvem e ${localCount} neste navegador. OK: usar a nuvem; Cancelar: enviar os dados deste navegador para a nuvem.`):true;

  const scopedKeys=()=>Object.keys(localStorage).filter(key=>key.startsWith(DATA_PREFIX));
  const applyStorage=(key,value)=>value===null?native.remove.call(localStorage,key):native.set.call(localStorage,key,value);
  const flush=async()=>{
    if(syncing)return false;
    if(!session||!queued.size)return true;
    syncing=true;const batch=[...queued.entries()];queued.clear();
    try{
      const writes=batch.map(([storage_key,value])=>({user_id:session.user.id,storage_key,value,updated_at:new Date().toISOString()}));
      if(writes.length){const {error}=await client.from(TABLE).upsert(writes,{onConflict:'user_id,storage_key'});if(error)throw error}
      onStatus('synced');
      return true;
    }catch(error){for(const [key,value] of batch)if(!queued.has(key))queued.set(key,value);onStatus('error',error)}
    finally{syncing=false;if(queued.size)queueFlush()}
    return false;
  };
  const queueFlush=()=>{clearTimeout(timer);timer=setTimeout(()=>void flush(),700)};
  const enqueue=(key,value)=>{if(!session||hydrating||!key.startsWith(DATA_PREFIX))return;queued.set(key,value);queueFlush()};
  const isBlankPassage=data=>{
    if(!data||typeof data!=='object'||Array.isArray(data))return true;
    const contents=[data,...(Array.isArray(data.studyNotebooks)?data.studyNotebooks.map(profile=>profile?.content||{}):[])];
    return contents.every(content=>!String(content.chapterNote||'').trim()&&!Object.keys(content.notes||{}).length&&!Object.keys(content.marks||{}).length&&!(content.breaks||[]).length);
  };
  const isEmptyLocalSnapshot=(key,value)=>{
    if(value==null||String(value).trim()==='')return true;
    if(key==='canvas-biblico-theme')return value==='light';
    let parsed;try{parsed=JSON.parse(value)}catch{return false}
    if(key==='canvas-biblico-passages-v1'||key==='canvas-biblico-reader-passages-v1'||key==='canvas-biblico-sermon-library-v1')return Array.isArray(parsed)&&parsed.length===0;
    if(key==='canvas-biblico-web-v1'||key==='canvas-biblico-reader-diagram-v1')return !!parsed&&Array.isArray(parsed.items)&&parsed.items.length===0&&!(parsed.connections||[]).length&&!(parsed.divisions||[]).length;
    if(key==='canvas-biblico-scripture-notes-v1')return !!parsed&&typeof parsed==='object'&&!Array.isArray(parsed)&&Object.values(parsed).every(isBlankPassage);
    return !!parsed&&typeof parsed==='object'&&!Array.isArray(parsed)&&Object.keys(parsed).length===0;
  };

  Storage.prototype.setItem=function(key,value){native.set.call(this,key,value);if(this===localStorage)enqueue(String(key),String(value))};
  Storage.prototype.removeItem=function(key){native.remove.call(this,key);if(this===localStorage)enqueue(String(key),null)};

  const syncFromCloud=async()=>{
    if(!client||!session||syncing)return false;
    syncing=true;hydrating=true;onStatus('syncing');
    const syncController=new AbortController(),syncDeadline=setTimeout(()=>syncController.abort(),20000);
    try{
      const {data,error}=await client.from(TABLE).select('storage_key,value,updated_at').order('updated_at',{ascending:false}).abortSignal(syncController.signal);
      if(error)throw error;
      const rows=(data||[]).map(row=>({...row,value:sanitizeStorageValue(row.storage_key,row.value)})),local=new Map(scopedKeys().map(key=>[key,sanitizeStorageValue(key,native.get.call(localStorage,key))]));let changed=false;
      const cleanedRemote=rows.filter((row,index)=>row.value!==(data||[])[index]?.value);
      if(cleanedRemote.length){const writes=cleanedRemote.map(row=>({user_id:session.user.id,storage_key:row.storage_key,value:row.value,updated_at:new Date().toISOString()}));const result=await client.from(TABLE).upsert(writes,{onConflict:'user_id,storage_key'});if(result.error)throw result.error}
      for(const [storage_key,value] of local){const current=native.get.call(localStorage,storage_key);if(current!==value)applyStorage(storage_key,value)}
      if(!rows.length){
        const initial=[...local.entries()].map(([storage_key,value])=>({user_id:session.user.id,storage_key,value,updated_at:new Date().toISOString()}));
        if(initial.length){const result=await client.from(TABLE).upsert(initial,{onConflict:'user_id,storage_key'});if(result.error)throw result.error}
      }else{
        const remote=new Map(rows.map(row=>[row.storage_key,row.value]));
        const conflicts=[...local].filter(([key,value])=>remote.has(key)&&remote.get(key)!==value).length;
        const localOnly=[...local.keys()].filter(key=>!remote.has(key)).length;
        // App startup recreates blank defaults even after browser storage was
        // cleared. They are not user data and should not trigger a conflict or
        // an endless delete/reload cycle when the cloud has the real records.
        const meaningfulLocal=[...local].filter(([key,value])=>!isEmptyLocalSnapshot(key,value));
        const meaningfulConflicts=meaningfulLocal.filter(([key,value])=>remote.has(key)&&remote.get(key)!==value).length;
        const meaningfulLocalOnly=meaningfulLocal.filter(([key])=>!remote.has(key)).length;
        const cloudIsSuperset=meaningfulLocalOnly===0&&meaningfulConflicts===0&&remote.size>=meaningfulLocal.length;
        const useCloud=local.size===0||cloudIsSuperset||conflicts===0&&localOnly===0||onConflict({localCount:local.size,remoteCount:remote.size,conflicts,localOnly});
        if(useCloud){
          for(const [key,value] of local)if(!remote.has(key)&&!isEmptyLocalSnapshot(key,value)){applyStorage(key,null);changed=true}
          for(const [key,value] of remote)if((local.get(key)??null)!==value){applyStorage(key,value);changed=true}
        }else{
          // Keep cloud-only records when the user chooses the local version for
          // conflicts. The old union-with-null behavior converted every absent
          // local key into a cloud tombstone and could make this prompt recur.
          for(const [storage_key,value] of remote)if(!local.has(storage_key)){applyStorage(storage_key,value);changed=true}
          const upload=[...local.entries()].map(([storage_key,value])=>({user_id:session.user.id,storage_key,value,updated_at:new Date().toISOString()}));
          if(upload.length){const result=await client.from(TABLE).upsert(upload,{onConflict:'user_id,storage_key'});if(result.error)throw result.error}
        }
      }
      onStatus('synced');
      return changed;
    }catch(error){onStatus('error',error);return false}
    finally{clearTimeout(syncDeadline);hydrating=false;syncing=false}
  };

  const stopRealtime=()=>{if(channel){void client?.removeChannel(channel);channel=null}};
  const startRealtime=()=>{
    stopRealtime();if(!client||!session)return;
    channel=client.channel('user-app-state-'+session.user.id).on('postgres_changes',{event:'*',schema:'public',table:TABLE,filter:'user_id=eq.'+session.user.id},payload=>{
      const row=payload.new||payload.old;if(!row?.storage_key?.startsWith(DATA_PREFIX))return;
      const next=payload.eventType==='DELETE'?null:payload.new?.value,current=native.get.call(localStorage,row.storage_key);
      if(current===next)return;
      if(payload.eventType==='DELETE'||next===null)applyStorage(row.storage_key,null);
      else if(next!==undefined)applyStorage(row.storage_key,next);
      window.dispatchEvent(new CustomEvent('teleios:cloud-update',{detail:{key:row.storage_key}}));
    }).subscribe();
  };
  // A cloud snapshot may contain defaults which startup normalizes again.
  // Restore each snapshot once per tab instead of reloading indefinitely.
  const reloadRestoredSnapshot=()=>{
    const snapshot=JSON.stringify([session?.user?.id,scopedKeys().sort().map(key=>[key,native.get.call(localStorage,key)])]);
    try{if(sessionStorage.getItem(RESTORE_KEY)===snapshot)return;sessionStorage.setItem(RESTORE_KEY,snapshot)}catch{return}
    window.location.reload();
  };
  const resetSession=()=>{
    clearTimeout(timer);queued.clear();stopRealtime();authSubscription?.unsubscribe();
    const ref=new URL(readConfig().url).hostname.split('.')[0];
    for(const key of Object.keys(localStorage))if(key===`sb-${ref}-auth-token`||key.startsWith(`sb-${ref}-auth-token-`))native.remove.call(localStorage,key);
    sessionStorage.removeItem(RESTORE_KEY);
    // Keep sermons, diagrams and other unsynced local work.
    window.history.replaceState(null,'',window.location.pathname+window.location.search);
    window.location.reload();
  };
  const connect=async config=>{
    const url=String(config?.url||'').trim(),key=String(config?.publishableKey||config?.anonKey||'').trim();
    if(!/^https:\/\/[a-z0-9-]+\.supabase\.co$/i.test(url)||!key||isServiceRoleKey(key)){onStatus('not-configured');throw new Error('Use somente uma chave publicável do Supabase.')}
    try{native.set.call(localStorage,CONFIG_KEY,JSON.stringify({url,publishableKey:key}))}catch{}
    stopRealtime();authSubscription?.unsubscribe();client=createClient(url,key,{auth:{persistSession:true,autoRefreshToken:true,detectSessionInUrl:true}});
    const {data,error}=await client.auth.getSession();if(error)throw error;
    session=data.session||null;onSession(session);if(session){const changed=await syncFromCloud();startRealtime();if(changed)reloadRestoredSnapshot()}else onStatus('signed-out');
    authSubscription=client.auth.onAuthStateChange((event,nextSession)=>{
      setTimeout(async()=>{
        session=nextSession||null;onSession(session);
        if(event==='PASSWORD_RECOVERY'){onStatus('password-recovery');return}
        if(session){if(event==='SIGNED_IN'){const restored=await syncFromCloud();if(restored)reloadRestoredSnapshot()}startRealtime()}
        else{stopRealtime();onStatus('signed-out')}
      },0);
    }).data.subscription;
    return true;
  };
  const configure=async({url,publishableKey,anonKey})=>connect({url,publishableKey:publishableKey||anonKey});
  const start=async()=>{const config=readConfig();if(config?.url&&config?.publishableKey){try{return await connect(config)}catch(error){onStatus('error',error);return false}}onStatus('not-configured');return false};
  const signIn=async(provider='google')=>{if(!client){onStatus('not-configured');return false}if(provider!=='google'){onStatus('error',new Error('Provedor de login inválido.'));return false}const {error}=await client.auth.signInWithOAuth({provider,options:{redirectTo:window.location.origin+window.location.pathname}});if(error){onStatus('error',error);throw error}return true};
  const signInWithPassword=async({email,password})=>{if(!client)throw new Error('O serviço de autenticação não está configurado.');const {data,error}=await client.auth.signInWithPassword({email,password});if(error)throw error;return data};
  const signUp=async({email,password})=>{if(!client)throw new Error('O serviço de autenticação não está configurado.');const {data,error}=await client.auth.signUp({email,password,options:{emailRedirectTo:window.location.origin+window.location.pathname}});if(error)throw error;return data};
  const resetPassword=async(email)=>{if(!client)throw new Error('O serviço de autenticação não está configurado.');const {error}=await client.auth.resetPasswordForEmail(email,{redirectTo:window.location.origin+window.location.pathname});if(error)throw error;return true};
  const updatePassword=async(password)=>{if(!client)throw new Error('O serviço de autenticação não está configurado.');const {error}=await client.auth.updateUser({password});if(error)throw error;return true};
  const signOut=async()=>{if(!client)return;const flushed=await flush();if(!flushed)return;const {error}=await client.auth.signOut();if(error){onStatus('error',error);return}for(const key of scopedKeys())applyStorage(key,null);window.location.reload()};
  const setConflictHandler=handler=>{onConflict=handler};
  const state=()=>({configured:!!client,session});
  return {resetSession,configure,start,signIn,signInWithPassword,signUp,resetPassword,updatePassword,signOut,setConflictHandler,state,sync:syncFromCloud};
}
