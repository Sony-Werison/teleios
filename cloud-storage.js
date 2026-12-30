import {createClient} from '@supabase/supabase-js';
import {OUTLINE_VERSION_PREFIX,isCloudKey,isShardKey,encodeCloudValue,decodeCloudRows,comparableCloudValue,ownedShardKeys,stripShared,graftShared} from './cloud-codec.js';

const DATA_PREFIX='canvas-biblico-';
const CONFIG_KEY='teleios-supabase-public-config-v1';
const DEFAULT_CONFIG={url:'https://jddepijzyaiufsaaazxn.supabase.co',publishableKey:'sb_publishable_LCKqt6KJBJqflERIra0w4w_VvtJCPQn'};
const TABLE='user_app_state';
const SHARED_PROFILES_TABLE='shared_structure_profiles';
const AVATAR_BUCKET='teleios-profile-avatars';
const RESTORE_KEY='teleios-cloud-restore-v1';
const LAST_SYNC_KEY='teleios-last-synced-v1';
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
// This is only a reload-loop marker, not a data-integrity/security hash. Keep
// it small so it cannot crowd out the actual cloud cache in sessionStorage.
function snapshotMarker(value){let a=0x811c9dc5,b=0x9e3779b9;for(let i=0;i<value.length;i++){const c=value.charCodeAt(i);a=Math.imul(a^c,16777619);b=Math.imul(b^c,2246822519)}return value.length+':'+(a>>>0).toString(16)+':'+(b>>>0).toString(16)}

export function createCloudStorage({onStatus=()=>{},onSession=()=>{},sanitizeStorageValue=(key,value)=>value,sharing=null,android=null,beforeSignOut=null}={}){
  let client=null,session=null,syncing=false,hydrating=false,queued=new Map(),timer=0,channel=null,authSubscription=null;
  let restoredSnapshot=null,restoredUserId=null,awaitingReload=false,passwordRecoveryActive=false;
  const RECOVERY_KEY='teleios-password-recovery-pending-v1';
  const urlIndicatesRecovery=()=>{
    try{
      const combined=`${window.location.search||''}&${window.location.hash||''}`;
      return /[?&#]type=recovery(?:&|$)/i.test(combined);
    }catch{return false}
  };
  const urlAuthError=()=>{
    try{
      const search=new URLSearchParams(window.location.search||'');
      const hash=new URLSearchParams(String(window.location.hash||'').replace(/^#/,''));
      const type=search.get('type')||hash.get('type')||'';
      const err=search.get('error_description')||hash.get('error_description')||search.get('error')||hash.get('error')||'';
      return err?{type,message:err.replace(/\+/g,' ')}:null;
    }catch{return null}
  };
  let wire=new Map(),revisions=new Map(),retryCount=0,retryAt=0,retryBlocked=false,channelUserId=null,flushPromise=null,inFlight=new Map();
  // Último estado da conta por chave lógica, envios desta aba e atualizações adiadas (ver applyRealtime).
  let settled=new Map(),sent=new Map(),deferred=new Map(),deferTimer=0;
  let broadcast=null,releaseLease=null,electionTimer=0,realtimeGeneration=0;
  const revision=value=>{const time=Date.parse(value);return Number.isFinite(time)?new Date(time).toISOString():value};
  const cacheKey=()=>`teleios-cloud-cache-v2:${readConfig().url}:${session?.user?.id}`;
  const saveCache=()=>{try{sessionStorage.setItem(cacheKey(),JSON.stringify([...wire].map(([key,value])=>[key,value,revisions.get(key)])))}catch{/* A full read remains the safe fallback when cache storage is unavailable. */}};
  const loadCache=()=>{try{const rows=JSON.parse(sessionStorage.getItem(cacheKey())||'[]');wire=new Map(rows.map(([key,value])=>[key,value]));revisions=new Map(rows.map(([key,,version])=>[key,revision(version)]))}catch{wire=new Map();revisions=new Map()}};

  const settle=()=>{try{settled=decodeCloudRows(wire)}catch{/* Coleção ainda incompleta: vale o último estado inteiro. */}};
  const forgetAccount=()=>{wire=new Map();revisions=new Map();queued.clear();settled=new Map();sent=new Map();deferred.clear();clearTimeout(deferTimer)};
  const isBrowserOffline=()=>typeof navigator!=='undefined'&&navigator.onLine===false;
  const readLastSync=()=>{try{const raw=native.get.call(localStorage,LAST_SYNC_KEY);const parsed=raw?JSON.parse(raw):null;return parsed?.at||null}catch{return null}};
  const writeLastSync=(at=new Date().toISOString())=>{try{native.set.call(localStorage,LAST_SYNC_KEY,JSON.stringify({url:readConfig().url,userId:session?.user?.id||'',at}))}catch{}return at};
  const scopedKeys=()=>Object.keys(localStorage).filter(key=>isCloudKey(key)&&!isShardKey(key));
  const applyStorage=(key,value)=>value===null?native.remove.call(localStorage,key):native.set.call(localStorage,key,value);
  const flush=async()=>{
    if(flushPromise){const ok=await flushPromise;return ok&&queued.size?flush():ok}
    if(syncing||isBrowserOffline())return false;
    if(!session||!queued.size)return true;
    clearTimeout(timer);retryBlocked=false;syncing=true;const batch=[...queued].filter(([key,value])=>!wire.has(key)||wire.get(key)!==value);queued.clear();inFlight=new Map(batch);
    flushPromise=(async()=>{
      try{
        const updated_at=new Date().toISOString(),writes=batch.map(([storage_key,value])=>({user_id:session.user.id,storage_key,value,updated_at}));
        for(const key of batch.map(([key])=>key))sent.set(key,[...(sent.get(key)||[]).slice(-49),revision(updated_at)]);
        if(writes.length){const {error}=await client.from(TABLE).upsert(writes,{onConflict:'user_id,storage_key'});if(error)throw error}
        for(const [key,value] of batch){wire.set(key,value);revisions.set(key,updated_at)}
        settle();writeLastSync(updated_at);saveCache();retryCount=0;retryAt=0;onStatus('synced');return true;
      }catch(error){
        for(const [key,value] of batch)if(!queued.has(key))queued.set(key,value);
        retryCount++;
        const status=Number(error?.status||error?.statusCode),permanent=status>=400&&status<500&&![408,429].includes(status)||/^(22|23|42|PGRST)/.test(String(error?.code||''));
        retryBlocked=permanent||retryCount>=6;
        retryAt=Date.now()+Math.min(60000,2000*2**Math.min(retryCount-1,5));onStatus('error',error);return false;
      }finally{syncing=false;inFlight.clear();if(queued.size&&!retryBlocked&&!isBrowserOffline())queueFlush()}
    })();
    try{return await flushPromise}finally{flushPromise=null}
  };
  const queueFlush=(delay=1200)=>{clearTimeout(timer);if(retryBlocked||isBrowserOffline())return;timer=setTimeout(()=>void flush(),Math.max(delay,retryAt-Date.now()))};
  const enqueue=(key,value)=>{
    if(!session||restoredUserId!==session.user.id||hydrating||isBrowserOffline()||!isCloudKey(key)||isShardKey(key))return;
    const encoded=encodeCloudValue(key,value),baseline=new Map([...wire,...inFlight]);
    for(const child of ownedShardKeys(key,queued))if(!encoded.has(child)&&!baseline.has(child))queued.delete(child);
    for(const child of ownedShardKeys(key,baseline))if(!encoded.has(child))encoded.set(child,null);
    for(const [storageKey,next] of encoded){if(baseline.has(storageKey)&&baseline.get(storageKey)===next)queued.delete(storageKey);else queued.set(storageKey,next)}
    if(queued.size)queueFlush();
  };
  const isBlankPassage=data=>{
    if(!data||typeof data!=='object'||Array.isArray(data))return true;
    const contents=[data,...(Array.isArray(data.studyNotebooks)?data.studyNotebooks.map(profile=>profile?.content||{}):[])];
    return contents.every(content=>!String(content.chapterNote||'').trim()&&!Object.keys(content.notes||{}).length&&!Object.keys(content.marks||{}).length&&!(content.breaks||[]).length);
  };
  const isEmptyLocalSnapshot=(key,value)=>{
    if(value==null||String(value).trim()==='')return true;
    if(key==='canvas-biblico-theme')return value==='light';
    let parsed;try{parsed=JSON.parse(value)}catch{return false}
    if(key==='canvas-biblico-passages-v1'||key==='canvas-biblico-reader-passages-v1'||key==='canvas-biblico-sermon-library-v1'||key==='canvas-biblico-sermon-trash-v1'||key==='canvas-biblico-reading-plans-v1'||key==='canvas-biblico-bookshelf-v1')return Array.isArray(parsed)&&parsed.length===0;
    if(key==='canvas-biblico-web-v1'||key==='canvas-biblico-reader-diagram-v1')return !!parsed&&Array.isArray(parsed.items)&&parsed.items.length===0&&!(parsed.connections||[]).length&&!(parsed.divisions||[]).length;
    if(key==='canvas-biblico-scripture-notes-v1')return !!parsed&&typeof parsed==='object'&&!Array.isArray(parsed)&&Object.values(parsed).every(isBlankPassage);
    return !!parsed&&typeof parsed==='object'&&!Array.isArray(parsed)&&Object.keys(parsed).length===0;
  };

  // Async startup tasks can finish between restoring storage and navigation.
  // Their stale in-memory defaults must not overwrite the restored snapshot.
  Storage.prototype.setItem=function(key,value){key=String(key);value=String(value);if(this===localStorage&&awaitingReload&&isCloudKey(key))return;const previous=native.get.call(this,key);if(this===localStorage&&previous!==value&&sharing)value=sharing.guard(key,previous,value);native.set.call(this,key,value);if(this===localStorage&&previous!==value){enqueue(key,value);sharing?.changed(key)}};
  Storage.prototype.removeItem=function(key){key=String(key);if(this===localStorage&&awaitingReload&&isCloudKey(key))return;const previous=native.get.call(this,key);native.remove.call(this,key);if(this===localStorage&&previous!==null)enqueue(key,null)};

  const readCloud=async signal=>{
    const metadata=[];let offset=0;
    for(;;){const {data,error}=await client.from(TABLE).select('storage_key,updated_at').not('storage_key','like',OUTLINE_VERSION_PREFIX+'%').order('storage_key').range(offset,offset+999).abortSignal(signal);if(error)throw error;metadata.push(...(data||[]).filter(row=>isCloudKey(row.storage_key)));if((data||[]).length<1000)break;offset+=1000}
    const next=new Map(),versions=new Map(),changed=[];
    for(const row of metadata){const version=revision(row.updated_at);versions.set(row.storage_key,version);if(version&&wire.has(row.storage_key)&&revisions.get(row.storage_key)===version)next.set(row.storage_key,wire.get(row.storage_key));else changed.push(row.storage_key)}
    for(let i=0;i<changed.length;i+=100){const {data,error}=await client.from(TABLE).select('storage_key,value,updated_at').in('storage_key',changed.slice(i,i+100)).abortSignal(signal);if(error)throw error;for(const row of data||[]){if(!isCloudKey(row.storage_key))continue;next.set(row.storage_key,sanitizeStorageValue(row.storage_key,row.value));versions.set(row.storage_key,revision(row.updated_at))}}
    // Never restore a partial collection if a concurrent change or response
    // limit omitted a requested record.
    for(const key of changed)if(!next.has(key))throw new Error('Dados incompletos recebidos da nuvem. Tente sincronizar novamente.');
    const logical=decodeCloudRows(next);wire=next;revisions=versions;settled=logical;saveCache();return logical;
  };

  const syncFromCloud=async()=>{
    if(!client||!session||syncing)return false;
    syncing=true;hydrating=true;clearTimeout(timer);onStatus('syncing');
    const syncController=new AbortController(),syncDeadline=setTimeout(()=>syncController.abort(),20000);
    try{
      const remote=await readCloud(syncController.signal),local=new Map(scopedKeys().map(key=>[key,sanitizeStorageValue(key,native.get.call(localStorage,key))]));let changed=false;
      // The account is authoritative on entry, including an empty account.
      // Never upload stale browser snapshots as part of restoring the account.
      queued.clear();
      for(const [key,value] of local)if(!remote.has(key)){
        applyStorage(key,graftShared(key,null,value));
        // Startup recreates blank defaults; deleting them alone needs no reload.
        if(!isEmptyLocalSnapshot(key,stripShared(key,value)))changed=true;
      }
      for(const [key,value] of remote)if(comparableCloudValue(key,local.get(key)??null)!==comparableCloudValue(key,value)){applyStorage(key,graftShared(key,value,local.get(key)));changed=true}
      restoredSnapshot=snapshotMarker(JSON.stringify([session.user.id,[...remote].sort(([a],[b])=>a.localeCompare(b))]));
      restoredUserId=session.user.id;
      writeLastSync();
      onStatus('synced');
      return changed;
    }catch(error){onStatus('error',error);return false}
    finally{clearTimeout(syncDeadline);hydrating=false;syncing=false;if(queued.size&&!isBrowserOffline())queueFlush()}
  };

  const stopRealtime=()=>{realtimeGeneration++;clearTimeout(electionTimer);releaseLease?.();releaseLease=null;broadcast?.close();broadcast=null;if(channel){void client?.removeChannel(channel);channel=null}channelUserId=null};
  const isDirty=key=>[key,...ownedShardKeys(key,wire)].some(item=>queued.has(item)||inFlight.has(item));
  const applyIncoming=(key,value)=>{applyStorage(key,graftShared(key,value,native.get.call(localStorage,key)));window.dispatchEvent(new CustomEvent('teleios:cloud-update',{detail:{key}}))};
  // Outra aba (ou a janela instalada) divide este localStorage e pode ter uma
  // edição que ainda não chegou à conta. A versão da conta só entra por cima se
  // o valor local ficar parado, sinal de que ninguém vai enviá-lo.
  const defer=key=>{deferred.set(key,native.get.call(localStorage,key));clearTimeout(deferTimer);deferTimer=setTimeout(applyDeferred,10000)};
  const applyDeferred=()=>{
    const waiting=[...deferred];deferred.clear();
    for(const [key,raw] of waiting){
      const current=native.get.call(localStorage,key),value=settled.get(key);
      if(value===undefined||isDirty(key)||comparableCloudValue(key,current)===comparableCloudValue(key,value))continue;
      if(current!==raw)defer(key);else applyIncoming(key,value);
    }
  };
  const applyRealtime=payload=>{
      const row=payload.new||payload.old;if(!row?.storage_key?.startsWith(DATA_PREFIX))return;
      if(!isCloudKey(row.storage_key))return;
      // Eco atrasado de um envio desta aba que já foi substituído por outro mais novo.
      const echoes=payload.eventType==='DELETE'?[]:sent.get(row.storage_key)||[],echo=echoes.indexOf(revision(payload.new.updated_at));
      if(echo>=0&&echo<echoes.length-1)return;
      if(payload.eventType==='DELETE'){wire.delete(row.storage_key);revisions.delete(row.storage_key)}
      else{if(payload.new?.value===undefined)return;wire.set(row.storage_key,payload.new.value);revisions.set(row.storage_key,revision(payload.new.updated_at))}
      try{
        const logical=decodeCloudRows(wire),baseline=settled;settled=logical;
        for(const [key,value] of logical){
          const local=comparableCloudValue(key,native.get.call(localStorage,key));
          if(isDirty(key)||local===comparableCloudValue(key,value))continue;
          if(local!==null&&local!==comparableCloudValue(key,baseline.get(key)??null))defer(key);
          else applyIncoming(key,value);
        }
        if(payload.eventType==='DELETE'&&!isShardKey(row.storage_key)&&!queued.has(row.storage_key)&&!inFlight.has(row.storage_key)){applyStorage(row.storage_key,graftShared(row.storage_key,null,native.get.call(localStorage,row.storage_key)));window.dispatchEvent(new CustomEvent('teleios:cloud-update',{detail:{key:row.storage_key}}))}
        saveCache();
      }catch{/* A multi-row collection update is applied after its last record arrives. */}
  };
  const startRealtime=()=>{
    if(awaitingReload)return;
    // Só depois de a conta estar restaurada: antes disso, o que falta aqui não foi excluído.
    if(session&&restoredUserId===session.user.id)sharing?.start(client,session.user);
    if((channel||broadcast)&&channelUserId===session?.user?.id)return;
    stopRealtime();if(!client||!session)return;
    channelUserId=session.user.id;const generation=realtimeGeneration;
    const subscribe=()=>{if(generation!==realtimeGeneration||channel)return;channel=client.channel('user-app-state-'+channelUserId).on('postgres_changes',{event:'*',schema:'public',table:TABLE,filter:'user_id=eq.'+channelUserId},payload=>{broadcast?.postMessage(payload);applyRealtime(payload)}).subscribe()};
    // One subscription per account/origin when supported. Other tabs receive
    // the same events locally, instead of spending another Realtime message.
    if(typeof navigator==='undefined'||!navigator.locks||typeof BroadcastChannel==='undefined'){subscribe();return}
    try{
      const name='teleios-realtime-v2:'+readConfig().url+':'+channelUserId;
      broadcast=new BroadcastChannel(name);broadcast.onmessage=event=>{if(generation===realtimeGeneration)applyRealtime(event.data)};
      const elect=()=>{if(generation!==realtimeGeneration)return;navigator.locks.request(name,{ifAvailable:true},async lock=>{
        if(generation!==realtimeGeneration)return;
        if(!lock){electionTimer=setTimeout(elect,5000);return}
        subscribe();await new Promise(resolve=>{releaseLease=resolve});
      }).catch(()=>{if(generation===realtimeGeneration)subscribe()})};elect();
    }catch{broadcast?.close();broadcast=null;subscribe()}
  };
  // A cloud snapshot may contain defaults which startup normalizes again.
  // Restore each cloud snapshot once per tab. Local startup defaults must not
  // change this fingerprint and cause an endless reload loop.
  const reloadRestoredSnapshot=()=>{
    const snapshot=restoredSnapshot;if(!snapshot)return;
    try{if(sessionStorage.getItem(RESTORE_KEY)===snapshot)return;sessionStorage.setItem(RESTORE_KEY,snapshot)}catch{return}
    awaitingReload=true;clearTimeout(timer);queued.clear();
    window.dispatchEvent(new CustomEvent('teleios:reloading'));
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
    let inIframe=false;try{inIframe=window.self!==window.top}catch{inIframe=true}
    const recoveryFromUrl=urlIndicatesRecovery();
    const pendingRecovery=(()=>{try{return sessionStorage.getItem(RECOVERY_KEY)==='1'}catch{return false}})();
    if(recoveryFromUrl){passwordRecoveryActive=true;try{sessionStorage.setItem(RECOVERY_KEY,'1')}catch{}}
    else if(pendingRecovery){passwordRecoveryActive=true}
    const initialAuthError=urlAuthError();
    stopRealtime();authSubscription?.unsubscribe();client=createClient(url,key,{auth:{persistSession:true,autoRefreshToken:true,detectSessionInUrl:true,...(inIframe&&!recoveryFromUrl?{flowType:'pkce'}:{})}});
    // Subscribe BEFORE getSession() so PASSWORD_RECOVERY events emitted while
    // Supabase consumes the URL hash/code are never missed.
    authSubscription=client.auth.onAuthStateChange((event,nextSession)=>{
      setTimeout(async()=>{
        const previousUser=session?.user?.id;session=nextSession||null;
        if(event==='PASSWORD_RECOVERY'){
          passwordRecoveryActive=true;
          try{sessionStorage.setItem(RECOVERY_KEY,'1')}catch{}
          onSession(session);
          onStatus('password-recovery');
          return;
        }
        onSession(session);
        if(passwordRecoveryActive){
          if(session)onStatus('password-recovery');
          else{passwordRecoveryActive=false;try{sessionStorage.removeItem(RECOVERY_KEY)}catch{};onStatus('signed-out')}
          return;
        }
        if(session?.user?.id!==previousUser){forgetAccount();retryCount=0;retryBlocked=false;if(session)loadCache()}
        if(event==='TOKEN_REFRESHED'&&queued.size&&retryBlocked){retryBlocked=false;retryCount=0;retryAt=0;queueFlush()}
        if(session){if(event==='SIGNED_IN'&&restoredUserId!==session.user.id){const restored=await syncFromCloud();if(restored)reloadRestoredSnapshot()}startRealtime()}
        else{restoredUserId=null;stopRealtime();sharing?.stop();onStatus('signed-out')}
      },0);
    }).data.subscription;
    android?.send('auth-ready');
    let sessionTimeout;
    const {data,error}=await Promise.race([
      client.auth.getSession(),
      new Promise((_,reject)=>{sessionTimeout=setTimeout(()=>{const timeoutError=new Error('A verificação da sessão demorou mais que o esperado. Tente novamente.');timeoutError.name='AbortError';reject(timeoutError)},15000)})
    ]).finally(()=>clearTimeout(sessionTimeout));if(error)throw error;
    session=data.session||null;
    if(passwordRecoveryActive&&session){
      onSession(session);
      onStatus('password-recovery');
      return true;
    }
    if(passwordRecoveryActive&&!session){
      passwordRecoveryActive=false;
      try{sessionStorage.removeItem(RECOVERY_KEY)}catch{}
    }
    onSession(session);
    if(initialAuthError&&!session){
      onStatus('error',new Error(initialAuthError.message));
      return true;
    }
    if(session){loadCache();const changed=await syncFromCloud();if(changed)reloadRestoredSnapshot();/* sem recarga (já feita nesta aba), segue em tempo real */startRealtime()}else onStatus('signed-out');
    return true;
  };
  const configure=async({url,publishableKey,anonKey})=>connect({url,publishableKey:publishableKey||anonKey});
  const start=async()=>{const config=readConfig();if(config?.url&&config?.publishableKey){try{return await connect(config)}catch(error){onStatus('error',error);return false}}onStatus('not-configured');return false};
  let cancelPendingOAuth=null;
  // O Google recusa login dentro de apps: ele abre no navegador do aparelho, que devolve um código (teleios://auth).
  // O código só vale com o verificador guardado aqui; por isso esse login tem um cliente próprio.
  const ANDROID_OAUTH_KEY='teleios-android-oauth';let oauthClient=null;
  const androidOAuthClient=()=>{const config=readConfig();return oauthClient||(oauthClient=createClient(config.url,config.publishableKey,{auth:{flowType:'pkce',persistSession:true,autoRefreshToken:false,detectSessionInUrl:false,storageKey:ANDROID_OAUTH_KEY}}))};
  android?.on('auth',async({search})=>{
    try{
      const params=new URLSearchParams(String(search||'')),code=params.get('code'),flowId=params.get('sb_flow_id');
      if(!code)throw new Error(params.get('error_description')||'O login não foi concluído.');
      const {data,error}=await androidOAuthClient().auth.exchangeCodeForSession(code,flowId?{flowId}:undefined);
      if(error)throw error;
      const result=await client.auth.setSession({access_token:data.session.access_token,refresh_token:data.session.refresh_token});
      if(result.error)throw result.error;
    }catch(error){onStatus('error',error)}
    finally{for(const key of Object.keys(localStorage))if(key.startsWith(ANDROID_OAUTH_KEY))native.remove.call(localStorage,key)}
  });
  const signIn=async(provider='google')=>{
    if(!client){onStatus('not-configured');return false}
    if(provider!=='google'){onStatus('error',new Error('Provedor de login inválido.'));return false}
    if(android){
      const {data,error}=await androidOAuthClient().auth.signInWithOAuth({provider,options:{redirectTo:window.location.origin+window.location.pathname,skipBrowserRedirect:true}});
      if(error||!data?.url){onStatus('error',error);throw error||new Error('Não foi possível iniciar o login com Google.')}
      android.send('auth',{url:data.url});
      return true;
    }
    let inIframe=false;try{inIframe=window.self!==window.top}catch{inIframe=true}
    if(!inIframe){
      const {error}=await client.auth.signInWithOAuth({provider,options:{redirectTo:window.location.origin+window.location.pathname}});
      if(error){onStatus('error',error);throw error}
      return true;
    }
    cancelPendingOAuth?.();cancelPendingOAuth=null;
    const popup=window.open('','teleios-google-oauth','width=520,height=680,menubar=no,toolbar=no,status=no');
    if(!popup||popup.closed)throw new Error('O navegador bloqueou a janela de login. Permita pop-ups para este site ou entre com e-mail.');
    try{popup.document.title='Conectando ao Google…';popup.document.body.innerHTML='<p style="font-family:system-ui,sans-serif;padding:24px">Abrindo autenticação com o Google…</p>'}catch{}
    const relayId=(globalThis.crypto?.randomUUID?.()||`${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`).replace(/[^a-zA-Z0-9_-]/g,'');
    const callbackUrl=new URL('./auth-callback.html',window.location.href);
    callbackUrl.searchParams.set('relay',relayId);
    const redirectTo=callbackUrl.href;
    const {data,error}=await client.auth.signInWithOAuth({provider,options:{redirectTo,skipBrowserRedirect:true}});
    if(error||!data?.url){try{popup.close()}catch{}onStatus('error',error);throw error||new Error('Não foi possível iniciar o login com Google.')}
    const initiatedFlowId=data.flowId||'';
    const isAiStudioDevPreview=/^ais-dev-.*\.run\.app$/i.test(window.location.hostname);
    const oauthReturnHint=isAiStudioDevPreview
      ?'O preview do AI Studio bloqueou o retorno do login com Google (erro 403 em applet-auth-bridge, que pode ocorrer tanto no Chrome quanto no Brave). Entre com e-mail e senha aqui (se sua conta é do Google, use “Esqueci minha senha” para definir uma senha) ou abra o link do app publicado para entrar com Google.'
      :`Se você concluiu o login, adicione "${window.location.origin}/**" em Redirect URLs no Supabase (Authentication → URL Configuration) ou entre com e-mail e senha.`;
    const relayStorageKey=`teleios-oauth-relay:${relayId}`;
    const callback=await new Promise((resolve,reject)=>{
      let settled=false,pollTimer=0,timeoutTimer=0,polling=false,closedAt=0,bc=null;
      const cleanup=()=>{
        settled=true;clearInterval(pollTimer);clearTimeout(timeoutTimer);
        window.removeEventListener('message',onMessage);
        window.removeEventListener('storage',onStorage);
        try{bc?.close()}catch{}
        try{native.remove.call(localStorage,relayStorageKey)}catch{}
        if(cancelPendingOAuth===cancel)cancelPendingOAuth=null;
      };
      const deliver=payload=>{
        if(settled||!payload)return false;
        const hasRelay=typeof payload.relay==='string'&&payload.relay.length>0;
        if(hasRelay&&payload.relay!==relayId)return false;
        cleanup();try{popup.close()}catch{}
        resolve(payload);
        return true;
      };
      const cancel=()=>{if(settled)return;cleanup();resolve(null)};
      cancelPendingOAuth=cancel;
      const onMessage=event=>{
        if(settled||event.origin!==window.location.origin||event.data?.type!=='TELEIOS_OAUTH_CALLBACK')return;
        const hasRelay=typeof event.data?.relay==='string'&&event.data.relay.length>0;
        if(!hasRelay&&event.source&&event.source!==popup)return;
        deliver(event.data);
      };
      const onStorage=event=>{
        if(settled||event.key!==relayStorageKey||!event.newValue)return;
        try{deliver(JSON.parse(event.newValue))}catch{}
      };
      const checkLocalRelay=()=>{
        try{
          const raw=native.get.call(localStorage,relayStorageKey);
          if(raw)deliver(JSON.parse(raw));
        }catch{}
      };
      window.addEventListener('message',onMessage);
      window.addEventListener('storage',onStorage);
      try{
        if(typeof BroadcastChannel!=='undefined'){
          bc=new BroadcastChannel('teleios-oauth-callback');
          bc.onmessage=event=>{
            if(settled||event.data?.type!=='TELEIOS_OAUTH_CALLBACK')return;
            deliver(event.data);
          };
        }
      }catch{}
      pollTimer=setInterval(async()=>{
        if(settled||polling)return;
        checkLocalRelay();
        if(settled)return;
        polling=true;
        try{
          const response=await fetch('./api/oauth-relay?id='+encodeURIComponent(relayId),{cache:'no-store',credentials:'same-origin'});
          if(!settled&&response.ok){
            const result=await response.json();
            if(result?.found){deliver(result);return}
          }
        }catch{}
        finally{polling=false}
        let isClosed=false;
        try{isClosed=!!popup.closed}catch{}
        if(isClosed){
          if(!closedAt)closedAt=Date.now();
          else if(Date.now()-closedAt>=4000&&!settled){
            cleanup();
            reject(new Error(`A janela de login foi fechada antes de retornar ao app. ${oauthReturnHint}`));
          }
        }
      },500);
      timeoutTimer=setTimeout(()=>{
        if(settled)return;
        cleanup();
        reject(new Error(`O login com Google não retornou a este preview. ${oauthReturnHint}`));
      },240000);
      try{popup.location.replace(data.url)}catch{popup.location.href=data.url}
    });
    if(!callback)return true;
    const searchParams=new URLSearchParams(String(callback.search||''));
    const hashParams=new URLSearchParams(String(callback.hash||'').replace(/^#/,''));
    const oauthError=searchParams.get('error_description')||hashParams.get('error_description')||searchParams.get('error')||hashParams.get('error');
    if(oauthError)throw new Error(oauthError);
    const code=searchParams.get('code');
    const flowId=searchParams.get('sb_flow_id')||initiatedFlowId;
    const accessToken=hashParams.get('access_token'),refreshToken=hashParams.get('refresh_token');
    let nextSession=null;
    if(code){
      let exchange=await client.auth.exchangeCodeForSession(code,flowId?{flowId}:undefined);
      if(exchange.error&&flowId&&!searchParams.get('sb_flow_id')){
        exchange=await client.auth.exchangeCodeForSession(code);
      }
      if(exchange.error)throw exchange.error;
      nextSession=exchange.data?.session||null;
    }else if(accessToken&&refreshToken){
      const {data:sessionData,error:sessionError}=await client.auth.setSession({access_token:accessToken,refresh_token:refreshToken});
      if(sessionError)throw sessionError;
      nextSession=sessionData?.session||null;
    }else throw new Error('O login não retornou uma sessão válida.');
    if(nextSession&&restoredUserId!==nextSession.user?.id){
      session=nextSession;
      onSession(session);
      loadCache();
      const restored=await syncFromCloud();
      if(restored)reloadRestoredSnapshot();
      else startRealtime();
    }
    return true;
  };
  const signInWithPassword=async({email,password})=>{if(!client)throw new Error('O serviço de autenticação não está configurado.');const {data,error}=await client.auth.signInWithPassword({email,password});if(error)throw error;return data};
  const signUp=async({email,password})=>{if(!client)throw new Error('O serviço de autenticação não está configurado.');const {data,error}=await client.auth.signUp({email,password,options:{emailRedirectTo:window.location.origin+window.location.pathname}});if(error)throw error;return data};
  const resendSignUpConfirmation=async(email)=>{if(!client)throw new Error('O serviço de autenticação não está configurado.');const {error}=await client.auth.resend({type:'signup',email,options:{emailRedirectTo:window.location.origin+window.location.pathname}});if(error)throw error;return true};
  const resetPassword=async(email)=>{
    const config=readConfig();
    let inIframe=false;try{inIframe=window.self!==window.top}catch{inIframe=true}
    // Use implicit flow when requesting reset from inside an iframe so the
    // link opens cleanly in a new top-level browser tab without needing the
    // iframe's partitioned PKCE code_verifier.
    const targetClient=inIframe&&config?.url&&config?.publishableKey
      ?createClient(config.url,config.publishableKey,{auth:{flowType:'implicit',persistSession:false,detectSessionInUrl:false}})
      :client;
    if(!targetClient)throw new Error('O serviço de autenticação não está configurado.');
    const {error}=await targetClient.auth.resetPasswordForEmail(email,{redirectTo:window.location.origin+window.location.pathname});
    if(error)throw error;
    return true;
  };
  const updatePassword=async(password)=>{
    if(!client)throw new Error('O serviço de autenticação não está configurado.');
    const {error}=await client.auth.updateUser({password});
    if(error)throw error;
    passwordRecoveryActive=false;
    try{sessionStorage.removeItem(RECOVERY_KEY)}catch{}
    try{window.history.replaceState(null,'',window.location.pathname)}catch{}
    return true;
  };
  const updateProfile=async({firstName,lastName,avatarFile}={})=>{
    if(!client||!session?.user)throw new Error('Entre na sua conta para editar o perfil.');
    const first=String(firstName||'').trim(),last=String(lastName||'').trim();
    if(!first||!last)throw new Error('Informe o nome e o sobrenome.');
    let avatarUrl=session.user.user_metadata?.profile_avatar_url||'';
    if(avatarFile){
      if(!avatarFile.type.startsWith('image/'))throw new Error('Escolha um arquivo de imagem.');
      if(avatarFile.size>12*1024*1024)throw new Error('A imagem deve ter no m\u00e1ximo 12 MB.');
      const bitmap=await createImageBitmap(avatarFile),scale=Math.min(1,512/Math.max(bitmap.width,bitmap.height)),canvas=document.createElement('canvas');
      canvas.width=Math.max(1,Math.round(bitmap.width*scale));canvas.height=Math.max(1,Math.round(bitmap.height*scale));
      canvas.getContext('2d').drawImage(bitmap,0,0,canvas.width,canvas.height);bitmap.close?.();
      const blob=await new Promise((resolve,reject)=>canvas.toBlob(value=>value?resolve(value):reject(new Error('N\u00e3o foi poss\u00edvel preparar a imagem.')),'image/webp',0.82));
      const path=`${session.user.id}/avatar.webp`,{error:uploadError}=await client.storage.from(AVATAR_BUCKET).upload(path,blob,{upsert:true,contentType:'image/webp',cacheControl:'3600'});
      if(uploadError)throw uploadError;
      avatarUrl=client.storage.from(AVATAR_BUCKET).getPublicUrl(path).data.publicUrl;
    }
    const {data,error}=await client.auth.updateUser({data:{first_name:first,last_name:last,full_name:`${first} ${last}`,profile_avatar_url:avatarUrl}});
    if(error)throw error;session=data.user?{...session,user:data.user}:session;return session.user;
  };
  const signOut=async()=>{if(!client)return;const flushed=await flush();if(!flushed)return;await beforeSignOut?.();const cache=cacheKey();const {error}=await client.auth.signOut();if(error){onStatus('error',error);return}stopRealtime();for(const key of Object.keys(localStorage).filter(key=>key.startsWith(DATA_PREFIX)))applyStorage(key,null);try{sessionStorage.removeItem(cache);sessionStorage.removeItem(RESTORE_KEY)}catch{}await sharing?.clear();window.location.reload()};
  const state=()=>({configured:!!client,session,passwordRecovery:passwordRecoveryActive,offline:isBrowserOffline(),lastSyncedAt:readLastSync()});
  window.addEventListener?.('online',()=>{if(!session)return;if(queued.size){retryBlocked=false;retryCount=0;retryAt=0;queueFlush(0)}else{void syncFromCloud().then(changed=>{if(changed)reloadRestoredSnapshot();else startRealtime()})}});
  globalThis.document?.addEventListener?.('visibilitychange',()=>{if(document.visibilityState==='hidden'&&queued.size&&session&&!retryBlocked&&!isBrowserOffline())void flush()});
  window.addEventListener?.('pagehide',()=>{if(queued.size&&session&&!retryBlocked&&!isBrowserOffline())void flush()});
  const sync=async()=>{
    // On entry the cloud is authoritative; after entry, an explicit retry must
    // save pending user edits before reading remote data, never erase them.
    if(queued.size&&restoredUserId===session?.user?.id){retryBlocked=false;retryAt=0;if(!await flush())return false}
    return syncFromCloud();
  };
  const listSharedStructureProfiles=async()=>{
    if(!client)throw new Error('O serviço de nuvem não está configurado.');
    const {data,error}=await client.from(SHARED_PROFILES_TABLE).select('id,author_id,author_name,name,structure,created_at,updated_at').order('updated_at',{ascending:false});
    if(error)throw error;
    return Array.isArray(data)?data:[];
  };
  const publishSharedStructureProfile=async({id,name,structure})=>{
    if(!client||!session?.user)throw new Error('Entre na sua conta para compartilhar perfis.');
    const cleanName=String(name||'').trim();
    if(!cleanName)throw new Error('Informe um nome para o perfil.');
    const authorName=String(session.user.user_metadata?.full_name||[session.user.user_metadata?.first_name,session.user.user_metadata?.last_name].filter(Boolean).join(' ')||session.user.email?.split('@')[0]||'').trim();
    const payload={id:String(id),author_id:session.user.id,author_name:authorName,name:cleanName,structure,updated_at:new Date().toISOString()};
    const {data,error}=await client.from(SHARED_PROFILES_TABLE).upsert(payload,{onConflict:'id'}).select('id,author_id,author_name,name,structure,created_at,updated_at').single();
    if(error)throw error;
    return data;
  };
  const deleteSharedStructureProfile=async id=>{
    if(!client||!session?.user)throw new Error('Entre na sua conta para remover perfis do catálogo.');
    const {error}=await client.from(SHARED_PROFILES_TABLE).delete().eq('id',String(id)).eq('author_id',session.user.id);
    if(error)throw error;
    return true;
  };
  // Registros da conta que não passam pelo localStorage.
  const table=()=>{if(!client||!session?.user)throw new Error('Entre na sua conta.');return client.from(TABLE)};
  const checked=async query=>{const {data,error}=await query;if(error)throw error;return data||[]};
  const likePrefix=prefix=>prefix.replace(/[\\%_]/g,'\\$&')+'%';
  const records={
    list:async prefix=>(await checked(table().select('storage_key').like('storage_key',likePrefix(prefix)))).map(row=>row.storage_key).filter(key=>key.startsWith(prefix)),
    read:async keys=>{const rows=[];for(let i=0;i<keys.length;i+=20)rows.push(...await checked(table().select('storage_key,value').in('storage_key',keys.slice(i,i+20))));return rows.filter(row=>keys.includes(row.storage_key)).map(row=>[row.storage_key,row.value])},
    write:async entries=>{const updated_at=new Date().toISOString();await checked(table().upsert(entries.map(([storage_key,value])=>({user_id:session.user.id,storage_key,value,updated_at})),{onConflict:'user_id,storage_key'}))},
    remove:async keys=>{for(let i=0;i<keys.length;i+=50)await checked(table().delete().eq('user_id',session.user.id).in('storage_key',keys.slice(i,i+50)))},
    removePrefix:async prefix=>{await checked(table().delete().eq('user_id',session.user.id).like('storage_key',likePrefix(prefix)))}
  };
  return {records,resetSession,configure,start,signIn,signInWithPassword,signUp,resendSignUpConfirmation,resetPassword,updatePassword,updateProfile,signOut,state,flush,sync,listSharedStructureProfiles,publishSharedStructureProfile,deleteSharedStructureProfile};
}
