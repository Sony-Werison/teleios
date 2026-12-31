import {createClient} from '@supabase/supabase-js';
import {OUTLINE_VERSION_PREFIX,PRAYER_INK_PREFIX,isCloudKey,isShardKey,encodeCloudValue,decodeCloudRows,comparableCloudValue,ownedShardKeys,referencedShardKeys,logicalKeyOf,stripShared,graftShared} from './cloud-codec.js';
import {createSnapshotStore,mergeCloudValue} from './offline-store.js';

const DATA_PREFIX='canvas-biblico-';
const CONFIG_KEY='teleios-supabase-public-config-v1';
const DEFAULT_CONFIG={url:'https://jddepijzyaiufsaaazxn.supabase.co',publishableKey:'sb_publishable_LCKqt6KJBJqflERIra0w4w_VvtJCPQn'};
const TABLE='user_app_state';
const SHARED_PROFILES_TABLE='shared_structure_profiles';
const AVATAR_BUCKET='teleios-profile-avatars';
const RESTORE_KEY='teleios-cloud-restore-v1';
const LAST_SYNC_KEY='teleios-last-synced-v1';
// Chaves editadas neste aparelho que a conta ainda não tem. Sobrevive a fechar o app sem conexão.
const PENDING_KEY='teleios-pending-edits-v1';
// Conta dona dos dados deste navegador e a cópia (IndexedDB) que corresponde a eles.
const OWNER_KEY='teleios-offline-owner-v1';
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

// Contas antigas têm coleções em uma linha só, com campos que hoje não são enviados.
const logicalRows=wire=>{const rows=decodeCloudRows(wire);for(const [key,value] of rows)if(!String(wire.get(key)).includes('"teleios-cloud-collection-v2"'))rows.set(key,comparableCloudValue(key,value));return rows};
const deadline=()=>globalThis.AbortSignal?.timeout?.(20000);

export function createCloudStorage({onStatus=()=>{},onSession=()=>{},sanitizeStorageValue=(key,value)=>value,sharing=null,android=null,snapshots=createSnapshotStore(),needsReload=()=>true,onOfflineReady=()=>{},beforeSignOut=null}={}){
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
  let queuedFrom=new Map(),settled=new Map(),sent=new Map(),deferred=new Map(),deferTimer=0;
  // Versão da conta já incorporada ao que está neste navegador, por chave lógica: a base para juntar edições.
  // `settled` pode estar à frente dela enquanto uma atualização está adiada.
  let known=new Map(),stored=new Map(),openedFor='',trusted=false,stash=null,persisting=Promise.resolve();
  let offlineUser='',needsSync=false,verifiedAt=0,reconnectTimer=0,reconnectCount=0,touched=new Set();
  let broadcast=null,releaseLease=null,electionTimer=0,realtimeGeneration=0;
  const revision=value=>{const time=Date.parse(value);return Number.isFinite(time)?new Date(time).toISOString():value};
  const cacheKey=()=>`teleios-cloud-cache-v2:${readConfig().url}:${session?.user?.id}`;
  const saveCache=()=>{if(snapshots.available){void persist();return}try{sessionStorage.setItem(cacheKey(),JSON.stringify([...wire].map(([key,value])=>[key,value,revisions.get(key)])))}catch{/* A full read remains the safe fallback when cache storage is unavailable. */}};
  const loadCache=()=>{try{const rows=JSON.parse(sessionStorage.getItem(cacheKey())||'[]');wire=new Map(rows.map(([key,value])=>[key,value]));revisions=new Map(rows.map(([key,,version])=>[key,revision(version)]))}catch{wire=new Map();revisions=new Map()}};

  const settle=()=>{try{settled=logicalRows(wire)}catch{/* Coleção ainda incompleta: vale o último estado inteiro. */}};
  const forgetAccount=()=>{wire=new Map();revisions=new Map();queued.clear();queuedFrom=new Map();settled=new Map();sent=new Map();deferred.clear();clearTimeout(deferTimer);known=new Map();stored=new Map();openedFor='';trusted=false;stash=null;offlineUser='';verifiedAt=0};
  const isBrowserOffline=()=>typeof navigator!=='undefined'&&navigator.onLine===false;
  const readLastSync=()=>{try{const raw=native.get.call(localStorage,LAST_SYNC_KEY);const parsed=raw?JSON.parse(raw):null;return parsed?.at||null}catch{return null}};
  const writeLastSync=(at=new Date().toISOString())=>{try{native.set.call(localStorage,LAST_SYNC_KEY,JSON.stringify({url:readConfig().url,userId:session?.user?.id||'',at}))}catch{}return at};
  const scopedKeys=()=>Object.keys(localStorage).filter(key=>isCloudKey(key)&&!isShardKey(key));
  const applyStorage=(key,value)=>value===null?native.remove.call(localStorage,key):native.set.call(localStorage,key,value);

  const readJson=key=>{try{return JSON.parse(native.get.call(localStorage,key)||'null')}catch{return null}};
  const writeJson=(key,value)=>{try{if(value)native.set.call(localStorage,key,JSON.stringify(value));else native.remove.call(localStorage,key)}catch{/* Sem espaço: a fila em memória continua valendo. */}};
  const storedUserId=()=>{try{return readJson(`sb-${new URL(readConfig().url).hostname.split('.')[0]}-auth-token`)?.user?.id||''}catch{return ''}};
  const accountId=()=>session?.user?.id||offlineUser;
  // Antes de a conta ser aberta, o que muda aqui são só os valores padrão da inicialização.
  const editable=()=>{const id=accountId();return !!id&&(restoredUserId===id||offlineUser===id)};
  const pendingKeys=(user=accountId())=>{const pending=readJson(PENDING_KEY);return new Set(user&&pending?.user===user?pending.keys:[])};
  const setPending=(key,value)=>{const user=accountId(),keys=pendingKeys(user);if(keys.has(key)===value)return;if(value)keys.add(key);else keys.delete(key);writeJson(PENDING_KEY,keys.size?{user,keys:[...keys]}:null)};
  const localValue=key=>comparableCloudValue(key,native.get.call(localStorage,key));
  const settlePending=()=>{for(const key of pendingKeys())if(!queuedFor(key)&&localValue(key)===(settled.get(key)??null))setPending(key,false)};
  const queuedFor=key=>[key,...ownedShardKeys(key,new Map([...wire,...queued,...inFlight]))].some(item=>queued.has(item)||inFlight.has(item));
  const isNetworkError=error=>{const status=Number(error?.status||error?.statusCode||0);return isBrowserOffline()||status>=500||/failed to fetch|networkerror|network request failed|load failed|abort|timeout/i.test(`${error?.name||''} ${error?.message||''}`)};

  // Cópia da conta no aparelho. Só entra nela o que já foi incorporado: uma base à frente
  // do que está na tela faria a próxima junção ler o que falta como exclusão.
  const persist=()=>{
    const user=session?.user?.id;if(!user||openedFor!==user||restoredUserId!==user)return persisting;
    const held=new Set([...settled.keys()].filter(key=>known.get(key)!==settled.get(key))),changed=[],removed=[];
    for(const [key,value] of wire)if(stored.get(key)!==revisions.get(key)&&!held.has(logicalKeyOf(key)))changed.push([key,value,revisions.get(key)]);
    for(const key of stored.keys())if(!wire.has(key)&&!held.has(logicalKeyOf(key)))removed.push(key);
    let owner=readJson(OWNER_KEY);
    if(owner?.user!==user||!trusted){owner={user,token:globalThis.crypto?.randomUUID?.()||`${Date.now()}-${Math.random()}`};trusted=true}
    else if(!changed.length&&!removed.length)return persisting;
    const next=stored;for(const [key,,version] of changed)next.set(key,version);for(const key of removed)next.delete(key);
    return persisting=persisting.then(()=>snapshots.save(user,owner.token,changed,removed)).then(()=>writeJson(OWNER_KEY,owner)).catch(()=>{if(stored===next){stored=new Map();trusted=false}});
  };
  const openAccount=async user=>{
    if(openedFor===user)return;
    let snapshot=null;if(snapshots.available)try{snapshot=await snapshots.load(user)}catch{/* Sem a cópia, vale a leitura completa da conta. */}
    if(openedFor===user||(session?.user?.id||storedUserId())!==user)return;
    if(snapshot?.rows.length){wire=new Map(snapshot.rows.map(([key,value])=>[key,value]));revisions=new Map(snapshot.rows.map(([key,,version])=>[key,version]));stored=new Map(revisions)}
    else if(session)loadCache();
    settle();known=new Map(settled);stash=snapshot?.stash||null;
    const owner=readJson(OWNER_KEY);trusted=!!snapshot?.rows.length&&owner?.user===user&&owner.token===snapshot.token;openedFor=user;
  };
  /** Libera a edição sem conexão, desde que a base comum corresponda aos dados deste navegador. */
  const enableOffline=async()=>{
    const user=session?.user?.id||storedUserId();if(!user||awaitingReload)return;
    needsSync=true;
    if(restoredUserId!==user&&offlineUser!==user){
      await openAccount(user);
      if(openedFor!==user||!trusted||(session?.user?.id||storedUserId())!==user||restoredUserId===user)return;
      offlineUser=user;
    }
    onOfflineReady();
  };

  // As abas e janelas deste aparelho dividem o localStorage. Conferir a conta e gravar nela é uma vez de cada:
  // sem isso, uma aba com a cópia antiga poderia gravar por cima do que a vizinha acabou de enviar.
  const oneAtATime=async task=>{
    if(typeof navigator==='undefined'||!navigator.locks)return task();
    let started=false;const waiting=new AbortController(),limit=setTimeout(()=>waiting.abort(),8000);
    try{return await navigator.locks.request(`teleios-cloud-turn:${accountId()}`,{signal:waiting.signal},()=>{started=true;clearTimeout(limit);return task()})}
    catch(error){if(started)throw error;return task()}
    finally{clearTimeout(limit)}
  };
  // Outra aba pode ter gravado depois de a fila ser montada: o que sai é o que está neste navegador agora.
  const refreshQueue=()=>{for(const key of new Set([...queued.keys()].map(logicalKeyOf))){const value=native.get.call(localStorage,key);if(value!==queuedFrom.get(key))enqueue(key,value)}};
  // Alguém mudou na conta algo que está na fila? Então primeiro junta, depois envia.
  const accountMoved=async()=>{
    const keys=[...new Set([...queued.keys()].flatMap(key=>[key,logicalKeyOf(key)]))];
    for(let i=0;i<keys.length;i+=100){
      const {data,error}=await client.from(TABLE).select('storage_key,updated_at').in('storage_key',keys.slice(i,i+100)).abortSignal(deadline());if(error)throw error;
      if((data||[]).some(row=>revision(row.updated_at)!==revisions.get(row.storage_key)))return true;
    }
    verifiedAt=Date.now();return false;
  };
  // As outras abas também precisam reconhecer este envio quando ele voltar pelo tempo real.
  const rememberSent=(keys,version)=>{for(const key of keys)sent.set(key,[...(sent.get(key)||[]).slice(-49),version])};
  const flush=async({urgent=false}={})=>{
    if(flushPromise){const ok=await flushPromise;return ok&&queued.size?flush():ok}
    if(syncing||isBrowserOffline())return false;
    if(!session)return true;
    if(needsSync&&(queued.size||pendingKeys().size)){await resync({quiet:true});if(needsSync||awaitingReload)return false}
    if(!queued.size)return true;
    clearTimeout(timer);retryBlocked=false;syncing=true;
    const send=async()=>{
      let batch=[];
      try{
        refreshQueue();clearTimeout(timer);
        // Ao sair da página não há tempo para conferir antes, se isso acabou de ser feito.
        if(!(urgent&&Date.now()-verifiedAt<60000)&&await accountMoved())await reconcile(deadline());
        batch=[...queued].filter(([key,value])=>!wire.has(key)||wire.get(key)!==value);queued.clear();inFlight=new Map(batch);
        const updated_at=new Date().toISOString(),writes=batch.map(([storage_key,value])=>({user_id:session.user.id,storage_key,value,updated_at}));
        rememberSent(batch.map(([key])=>key),revision(updated_at));broadcast?.postMessage({sent:batch.map(([key])=>key),version:revision(updated_at)});
        if(writes.length){const {error}=await client.from(TABLE).upsert(writes,{onConflict:'user_id,storage_key'});if(error)throw error}
        for(const [key,value] of batch){wire.set(key,value);revisions.set(key,revision(updated_at))}
        // As vizinhas passam a partir desta versão sem esperar o tempo real.
        if(writes.length)broadcast?.postMessage({rows:writes.map(({storage_key,value})=>({storage_key,value,updated_at}))});
        settle();for(const key of new Set(batch.map(([key])=>logicalKeyOf(key))))if(settled.has(key))known.set(key,settled.get(key));
        inFlight.clear();settlePending();writeLastSync(updated_at);saveCache();retryCount=0;retryAt=0;onStatus('synced');return true;
      }catch(error){
        for(const [key,value] of batch)if(!queued.has(key))queued.set(key,value);
        retryCount++;
        const status=Number(error?.status||error?.statusCode),permanent=status>=400&&status<500&&![408,429].includes(status)||/^(22|23|42|PGRST)/.test(String(error?.code||''));
        retryBlocked=permanent||retryCount>=6;
        retryAt=Date.now()+Math.min(60000,2000*2**Math.min(retryCount-1,5));onStatus('error',error);
        if(isNetworkError(error)){void enableOffline();if(retryBlocked)scheduleReconnect()}
        return false;
      }finally{syncing=false;inFlight.clear();if(queued.size&&!retryBlocked&&!isBrowserOffline())queueFlush()}
    };
    // Ao sair da página, esperar a vez seria perder o envio.
    flushPromise=urgent?send():oneAtATime(send);
    try{return await flushPromise}finally{flushPromise=null}
  };
  const queueFlush=(delay=1200)=>{clearTimeout(timer);if(retryBlocked||isBrowserOffline())return;timer=setTimeout(()=>void flush(),Math.max(delay,retryAt-Date.now()))};
  const enqueue=(key,value)=>{
    if(!editable()||!isCloudKey(key)||isShardKey(key))return;
    setPending(key,true);
    // Durante uma leitura da conta ou sem conexão, basta a marca: a sincronização seguinte junta e envia.
    if(hydrating)return;
    if(known.get(key)!==settled.get(key)&&deferred.has(key)){clearTimeout(deferTimer);deferTimer=setTimeout(applyDeferred,0);return}
    queuedFrom.set(key,value);
    const encoded=encodeCloudValue(key,value),baseline=new Map([...wire,...inFlight]);
    for(const child of ownedShardKeys(key,queued))if(!encoded.has(child)&&!baseline.has(child))queued.delete(child);
    // Um registro que chegou antes da lista que o inclui ainda não é conhecido aqui, então não foi excluído.
    for(const child of referencedShardKeys(key,baseline))if(!encoded.has(child))encoded.set(child,null);
    for(const [storageKey,next] of encoded){if(baseline.has(storageKey)&&baseline.get(storageKey)===next)queued.delete(storageKey);else queued.set(storageKey,next)}
    if(!queuedFor(key))settlePending();
    if(queued.size&&session&&restoredUserId===session.user.id)queueFlush();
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
    if(key==='canvas-biblico-passages-v1'||key==='canvas-biblico-reader-passages-v1'||key==='canvas-biblico-sermon-library-v1'||key==='canvas-biblico-sermon-trash-v1'||key==='canvas-biblico-reading-plans-v1'||key==='canvas-biblico-bookshelf-v1'||key==='canvas-biblico-notebook-pages-v1')return Array.isArray(parsed)&&parsed.length===0;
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
    for(;;){const {data,error}=await client.from(TABLE).select('storage_key,updated_at').not('storage_key','like',OUTLINE_VERSION_PREFIX+'%').not('storage_key','like',PRAYER_INK_PREFIX+'%').order('storage_key').range(offset,offset+999).abortSignal(signal);if(error)throw error;metadata.push(...(data||[]).filter(row=>isCloudKey(row.storage_key)));if((data||[]).length<1000)break;offset+=1000}
    const next=new Map(),versions=new Map(),changed=[];
    for(const row of metadata){const version=revision(row.updated_at);versions.set(row.storage_key,version);if(version&&wire.has(row.storage_key)&&revisions.get(row.storage_key)===version)next.set(row.storage_key,wire.get(row.storage_key));else changed.push(row.storage_key)}
    for(let i=0;i<changed.length;i+=100){const {data,error}=await client.from(TABLE).select('storage_key,value,updated_at').in('storage_key',changed.slice(i,i+100)).abortSignal(signal);if(error)throw error;for(const row of data||[]){if(!isCloudKey(row.storage_key))continue;next.set(row.storage_key,sanitizeStorageValue(row.storage_key,row.value));versions.set(row.storage_key,revision(row.updated_at))}}
    // Never restore a partial collection if a concurrent change or response
    // limit omitted a requested record.
    for(const key of changed)if(!next.has(key))throw new Error('Dados incompletos recebidos da nuvem. Tente sincronizar novamente.');
    // O que chegou em tempo real durante a leitura é mais novo que ela.
    for(const key of touched)if(wire.has(key)){next.set(key,wire.get(key));versions.set(key,revisions.get(key))}else{next.delete(key);versions.delete(key)}
    return {next,versions,logical:logicalRows(next)};
  };

  /** Traz a conta para este navegador. O que foi editado aqui e ainda não foi enviado é juntado; no resto, vale a conta. */
  const reconcile=async signal=>{
    const live=editable(),user=session.user.id;touched=new Set();
    const {next,versions,logical}=await readCloud(signal);
    if(session?.user?.id!==user)throw new Error('A conta mudou durante a sincronização.');
    // O texto digitado há menos de um instante precisa entrar na junção.
    if(live)window.dispatchEvent(new CustomEvent('teleios:flush-edits'));
    const pending=pendingKeys(user),kept=stash,changed=[],own=[];
    wire=next;revisions=versions;settled=logical;queued.clear();
    for(const key of new Set([...scopedKeys(),...logical.keys(),...Object.keys(kept||{})])){
      const raw=native.get.call(localStorage,key),local=raw===null?null:sanitizeStorageValue(key,raw),theirs=logical.get(key)??null,mine=comparableCloudValue(key,local);
      const edited=kept&&key in kept?comparableCloudValue(key,kept[key]):pending.has(key)?mine:undefined;
      const value=edited===undefined?theirs:comparableCloudValue(key,mergeCloudValue(key,known.get(key)??null,edited,theirs));
      if(value!==mine){
        applyStorage(key,graftShared(key,value,local));
        // Startup recreates blank defaults; deleting them alone needs no reload.
        if(logical.has(key)||!isEmptyLocalSnapshot(key,stripShared(key,local)))changed.push(key);
      }
      known.set(key,theirs);if(edited!==undefined&&value!==theirs)own.push(key);
    }
    deferred.clear();restoredUserId=user;needsSync=false;verifiedAt=Date.now();
    for(const key of own)setPending(key,true);
    restoredSnapshot=snapshotMarker(JSON.stringify([user,[...logical].sort(([a],[b])=>a.localeCompare(b))]));
    settlePending();
    if(kept){stash=null;void snapshots.stash(user,null).catch(()=>{})}
    saveCache();
    const hydrated=hydrating;hydrating=false;
    if(live)for(const key of changed)announce(key);
    for(const key of pendingKeys(user))enqueue(key,native.get.call(localStorage,key));
    hydrating=hydrated;
    return {changed,live};
  };
  /** Devolve true quando a página precisa recarregar para mostrar o que chegou. */
  const syncFromCloud=async({quiet=false}={})=>{
    if(!client||!session||syncing)return false;
    syncing=true;hydrating=true;clearTimeout(timer);if(!quiet)onStatus('syncing');
    const syncController=new AbortController();let syncDeadline=0;
    try{
      const user=session.user.id,pending=readJson(PENDING_KEY);
      // Outra conta deixou edições sem enviar neste aparelho: ficam guardadas até ela voltar.
      if(pending?.user&&pending.user!==user){
        if(snapshots.available)await snapshots.stash(pending.user,Object.fromEntries(pending.keys.map(key=>[key,native.get.call(localStorage,key)])));
        writeJson(PENDING_KEY,null);
      }
      await openAccount(user);
      const {changed,live}=await oneAtATime(()=>{syncDeadline=setTimeout(()=>syncController.abort(),20000);return reconcile(syncController.signal)});
      offlineUser='';retryCount=0;retryAt=0;retryBlocked=false;reconnectCount=0;clearTimeout(reconnectTimer);
      writeLastSync();
      const reload=live?changed.some(needsReload):changed.length>0;
      // Antes de liberar a tela: quem já estivesse usando o app seria interrompido pela recarga.
      if(reload&&snapshots.available)await Promise.race([persisting,new Promise(resolve=>setTimeout(resolve,2000))]);
      onStatus('synced');
      return reload;
    }catch(error){await enableOffline();onStatus('error',error);if(isNetworkError(error))scheduleReconnect();return false}
    finally{clearTimeout(syncDeadline);hydrating=false;syncing=false;if(queued.size&&!isBrowserOffline())queueFlush()}
  };
  const resync=async options=>{if(await syncFromCloud(options))reloadRestoredSnapshot();if(!awaitingReload)startRealtime();return !needsSync};
  // Há redes que caem sem o navegador avisar, e voltam do mesmo jeito.
  const scheduleReconnect=()=>{
    clearTimeout(reconnectTimer);if(isBrowserOffline()||!editable())return;
    reconnectTimer=setTimeout(()=>void reconnect(),Math.min(120000,5000*2**Math.min(reconnectCount++,5)));
  };
  const reconnect=async({quiet=true}={})=>{
    clearTimeout(reconnectTimer);
    if(isBrowserOffline()||syncing||!client||awaitingReload)return false;
    if(!session){
      try{const {data,error}=await client.auth.getSession();if(error)throw error;if(!data.session)return false;if(!session){session=data.session;onSession(session)}}
      catch(error){onStatus('error',error);scheduleReconnect();return false}
    }
    return resync({quiet});
  };

  const stopRealtime=()=>{realtimeGeneration++;clearTimeout(electionTimer);releaseLease?.();releaseLease=null;broadcast?.close();broadcast=null;if(channel){void client?.removeChannel(channel);channel=null}channelUserId=null};
  const announce=key=>window.dispatchEvent(new CustomEvent('teleios:cloud-update',{detail:{key}}));
  const applyIncoming=(key,value)=>{applyStorage(key,graftShared(key,value,native.get.call(localStorage,key)));known.set(key,value);announce(key)};
  // A conta mudou algo que também foi editado aqui: ficam as duas mudanças, e o resultado é enviado.
  const mergeIncoming=(key,value)=>{
    const mine=localValue(key),merged=comparableCloudValue(key,mergeCloudValue(key,known.get(key)??null,mine,value));
    if(merged!==mine)applyStorage(key,graftShared(key,merged,native.get.call(localStorage,key)));
    known.set(key,value);if(merged!==mine)announce(key);
    enqueue(key,native.get.call(localStorage,key));
  };
  // Uma janela com a versão anterior do app divide este localStorage e grava sem deixar
  // marca. A versão da conta só entra por cima se o valor local ficar parado, sinal de
  // que ninguém vai enviá-lo.
  const defer=key=>{deferred.set(key,native.get.call(localStorage,key));clearTimeout(deferTimer);deferTimer=setTimeout(applyDeferred,10000)};
  const applyDeferred=()=>{
    const waiting=[...deferred],pending=pendingKeys();deferred.clear();
    for(const [key,raw] of waiting){
      const current=native.get.call(localStorage,key),value=settled.get(key);
      if(value===undefined)continue;
      if(comparableCloudValue(key,current)===value){known.set(key,value);continue}
      if(pending.has(key)||queuedFor(key))mergeIncoming(key,value);
      else if(current!==raw)defer(key);else applyIncoming(key,value);
    }
    saveCache();
  };
  const applyRealtime=payload=>{
      const row=payload.new||payload.old;if(!row?.storage_key?.startsWith(DATA_PREFIX))return;
      if(!isCloudKey(row.storage_key))return;
      // Eco atrasado de um envio desta aba que já foi substituído por outro mais novo.
      const echoes=payload.eventType==='DELETE'?[]:sent.get(row.storage_key)||[],echo=echoes.indexOf(revision(payload.new.updated_at));
      if(echo>=0&&echo<echoes.length-1)return;
      if(payload.eventType==='DELETE'){wire.delete(row.storage_key);revisions.delete(row.storage_key)}
      else{if(payload.new?.value===undefined)return;wire.set(row.storage_key,payload.new.value);revisions.set(row.storage_key,revision(payload.new.updated_at))}
      touched.add(row.storage_key);
      try{
        settled=logicalRows(wire);
        const changedKey=logicalKeyOf(row.storage_key),pending=pendingKeys();
        // O próprio envio de volta: já está aqui, talvez com mais texto digitado depois.
        if(echo>=0&&settled.has(changedKey))known.set(changedKey,settled.get(changedKey));
        for(const [key,value] of settled){
          const local=localValue(key);
          if(local===value){known.set(key,value);continue}
          if(pending.has(key)||queuedFor(key)){if(known.get(key)!==value)mergeIncoming(key,value);continue}
          if(local!==null&&local!==(known.get(key)??null))defer(key);
          else applyIncoming(key,value);
        }
        if(payload.eventType==='DELETE'&&!isShardKey(row.storage_key)&&!pending.has(row.storage_key)&&!queuedFor(row.storage_key)){applyStorage(row.storage_key,graftShared(row.storage_key,null,native.get.call(localStorage,row.storage_key)));known.delete(row.storage_key);announce(row.storage_key)}
        saveCache();
      }catch{/* A multi-row collection update is applied after its last record arrives. */}
  };
  const startRealtime=()=>{
    if(awaitingReload)return;
    // Só depois de a conta estar restaurada: antes disso, o que falta aqui não foi excluído.
    if(session&&restoredUserId===session.user.id)sharing?.start(client,session.user);
    if((channel||broadcast)&&channelUserId===session?.user?.id)return;
    stopRealtime();if(!client||!session||restoredUserId!==session.user.id)return;
    channelUserId=session.user.id;const generation=realtimeGeneration;
    const subscribe=()=>{if(generation!==realtimeGeneration||channel)return;channel=client.channel('user-app-state-'+channelUserId).on('postgres_changes',{event:'*',schema:'public',table:TABLE,filter:'user_id=eq.'+channelUserId},payload=>{broadcast?.postMessage(payload);applyRealtime(payload)}).subscribe()};
    // One subscription per account/origin when supported. Other tabs receive
    // the same events locally, instead of spending another Realtime message.
    if(typeof navigator==='undefined'||!navigator.locks||typeof BroadcastChannel==='undefined'){subscribe();return}
    try{
      const name='teleios-realtime-v2:'+readConfig().url+':'+channelUserId;
      broadcast=new BroadcastChannel(name);broadcast.onmessage=event=>{if(generation!==realtimeGeneration)return;if(event.data.sent)rememberSent(event.data.sent,event.data.version);else if(event.data.rows)for(const row of event.data.rows)applyRealtime({eventType:'UPDATE',new:row});else applyRealtime(event.data)};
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
    window.dispatchEvent(new CustomEvent('teleios:flush-edits'));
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
    let inIframe=false;try{inIframe=!window.teleiosPane&&window.self!==window.top}catch{inIframe=true}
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
        // Sem conexão, a sessão vencida não se renova, mas a pessoa não saiu da conta.
        if(!nextSession&&event!=='SIGNED_OUT'&&storedUserId())return;
        const previousUser=session?.user?.id||offlineUser;session=nextSession||null;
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
        if(session?.user?.id!==previousUser){forgetAccount();retryCount=0;retryBlocked=false}
        if(event==='TOKEN_REFRESHED'&&queued.size&&retryBlocked){retryBlocked=false;retryCount=0;retryAt=0;queueFlush()}
        if(session){if(event==='SIGNED_IN'&&restoredUserId!==session.user.id&&!syncing){const restored=await syncFromCloud();if(restored)reloadRestoredSnapshot()}startRealtime()}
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
    if(session){const changed=await syncFromCloud();if(changed)reloadRestoredSnapshot();/* sem recarga (já feita nesta aba), segue em tempo real */startRealtime()}else onStatus('signed-out');
    return true;
  };
  const configure=async({url,publishableKey,anonKey})=>connect({url,publishableKey:publishableKey||anonKey});
  const start=async()=>{const config=readConfig();if(config?.url&&config?.publishableKey){if(isBrowserOffline())await enableOffline();try{return await connect(config)}catch(error){await enableOffline();onStatus('error',error);if(isNetworkError(error))scheduleReconnect();return false}}onStatus('not-configured');return false};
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
    let inIframe=false;try{inIframe=!window.teleiosPane&&window.self!==window.top}catch{inIframe=true}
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
    let inIframe=false;try{inIframe=!window.teleiosPane&&window.self!==window.top}catch{inIframe=true}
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
  /** Devolve false quando não saiu, para nenhuma edição se perder. */
  const signOut=async()=>{if(!client)return false;const flushed=await flush();if(!flushed||!session&&pendingKeys().size)return false;await beforeSignOut?.();const user=accountId(),cache=cacheKey();const {error}=await client.auth.signOut();if(error){onStatus('error',error);return false}stopRealtime();clearTimeout(reconnectTimer);for(const key of Object.keys(localStorage).filter(key=>key.startsWith(DATA_PREFIX)))applyStorage(key,null);writeJson(PENDING_KEY,null);writeJson(OWNER_KEY,null);try{sessionStorage.removeItem(cache);sessionStorage.removeItem(RESTORE_KEY)}catch{}openedFor='';if(user)await persisting.then(()=>snapshots.clear(user)).catch(()=>{});await sharing?.clear();window.location.reload();return true};
  const state=()=>({configured:!!client,session,passwordRecovery:passwordRecoveryActive,offline:isBrowserOffline(),canEdit:editable(),pending:pendingKeys().size>0,lastSyncedAt:readLastSync()});
  window.addEventListener?.('offline',()=>{needsSync=true;void enableOffline()});
  window.addEventListener?.('online',()=>{if(session){retryBlocked=false;retryCount=0;retryAt=0;reconnectCount=0;needsSync=true;void (flushPromise||Promise.resolve()).then(()=>reconnect({quiet:false}))}});
  globalThis.document?.addEventListener?.('visibilitychange',()=>{
    if(document.visibilityState==='hidden'){if(queued.size&&session&&!retryBlocked&&!isBrowserOffline())void flush({urgent:true})}
    else if(needsSync&&editable()){reconnectCount=0;void reconnect()}
  });
  window.addEventListener?.('pagehide',()=>{if(queued.size&&session&&!retryBlocked&&!isBrowserOffline())void flush({urgent:true})});
  const sync=async()=>{
    // On entry the cloud is authoritative; pending user edits are merged into it, never erased.
    if(flushPromise)await flushPromise;
    if(syncing)return false;
    retryBlocked=false;retryAt=0;reconnectCount=0;
    if(!await reconnect({quiet:false}))return false;
    return awaitingReload||flush();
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
