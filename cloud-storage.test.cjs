const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
function harness(rows,error=null,options={}){
 class Storage{getItem(k){return Object.hasOwn(this,k)?this[k]:null}setItem(k,v){this[k]=String(v)}removeItem(k){delete this[k]}}
 const localStorage=new Storage(),sessionStorage=new Storage(),writes=[],reads=[],timers=new Map(),events=[];let reloads=0,authCallback=null,realtimeCallback=null,channels=0,timerId=0,writeError=options.writeError||null;
 const records=new Map(rows.map(row=>[row.storage_key,{updated_at:'2026-01-01T00:00:00.000Z',...row}]));
 const client={from:()=>{
  let fields='',keys=null,range=null;return {select(value){fields=value;return this},order(){return this},not(){return this},range(a,b){range=[a,b];return this},in(key,values){keys=values;return this},abortSignal(){
   reads.push({fields,keys,range});let data=[...records.values()].filter(row=>!keys||keys.includes(row.storage_key)).sort((a,b)=>a.storage_key.localeCompare(b.storage_key));if(range)data=data.slice(range[0],range[1]+1);
   return Promise.resolve({data:data.map(row=>Object.fromEntries(fields.split(',').map(key=>[key,row[key]]))),error});
  },upsert:async batch=>{writes.push(...batch);if(writeError)return {error:writeError};for(const row of batch)records.set(row.storage_key,row);return {error:null}}};
 },channel:()=>{channels++;return {on(type,filter,callback){realtimeCallback=callback;return this},subscribe(){return this}}},removeChannel(){},auth:{getSession:async()=>({data:{session:{user:{id:'user-1'}}}}),signOut:async()=>({error:null}),onAuthStateChange:callback=>{authCallback=callback;return {data:{subscription:{unsubscribe(){}}}}}}};
 const clockSet=options.fakeTimers?(fn,delay)=>{timers.set(++timerId,{fn,delay});return timerId}:setTimeout,clockClear=options.fakeTimers?id=>timers.delete(id):clearTimeout;
 const ctx={Storage,localStorage,sessionStorage,URL,AbortController,setTimeout:clockSet,clearTimeout:clockClear,atob,console,CustomEvent:class{constructor(type,args){this.type=type;this.detail=args?.detail}},window:{addEventListener(){},dispatchEvent:event=>events.push(event),location:{reload(){reloads++},pathname:'/',search:''},history:{replaceState(){}},confirm:()=>{throw new Error('Cloud restore must not prompt')}}};
 if(options.coordinator){ctx.navigator={locks:options.coordinator.locks};ctx.BroadcastChannel=options.coordinator.BroadcastChannel}
 vm.createContext(ctx);
 const codec=fs.readFileSync('cloud-codec.js','utf8').replace(/export /g,'');
 const source=fs.readFileSync('cloud-storage.js','utf8').replace("import {createClient} from '@supabase/supabase-js';",'const createClient=()=>mockClient;').replace(/^import .* from '\.\/(?:cloud-codec|offline-store).js';\r?\n/gm,'').replace('export function createCloudStorage','function createCloudStorage');
 ctx.mockClient=client;const plain=file=>fs.readFileSync(file,'utf8').replace(/^import .*\r?\n/gm,'').replace(/^export /gm,'');
 const isolated=(file,names)=>`const {${names}}=(()=>{${plain(file)};return {${names}}})();`;
 const extra=isolated('share-merge.js','merge3')+'\n'+isolated('offline-store.js','createSnapshotStore,mergeCloudValue');
 vm.runInContext(codec+'\n'+extra+'\n'+source+';globalThis.make=createCloudStorage;globalThis.encode=encodeCloudValue;globalThis.decode=decodeCloudRows;',ctx);
 return {localStorage,sessionStorage,writes,reads,records,timers,events,encode:ctx.encode,decode:ctx.decode,make:ctx.make,reloads:()=>reloads,channels:()=>channels,failWrites:value=>{writeError=value},realtime:payload=>realtimeCallback?.(payload),authEvent:event=>authCallback?.(event,{user:{id:'user-1'}})};
}
test('cloud tombstone for an absent key does not reload',async()=>{
 const h=harness([{storage_key:'canvas-biblico-deleted',value:null}]);
 await h.make().start();assert.equal(h.reloads(),0);
});
test('the same restored snapshot reloads only once, even when startup recreates defaults',async()=>{
 const h=harness([{storage_key:'canvas-biblico-example',value:'cloud'}]);
 await h.make().start();assert.equal(h.reloads(),1);
 const nextPage=h.make();
 h.localStorage.setItem('canvas-biblico-example','startup');
 h.localStorage.setItem('canvas-biblico-theme','light');
 await nextPage.start();assert.equal(h.reloads(),1);
});
test('cloud wins silently over conflicts and local-only records without uploading them',async()=>{
 const h=harness([{storage_key:'canvas-biblico-study',value:'cloud'},{storage_key:'canvas-biblico-deleted',value:null}]);
 h.localStorage.setItem('canvas-biblico-study','stale');
 h.localStorage.setItem('canvas-biblico-local-only','local');
 h.localStorage.setItem('canvas-biblico-deleted','deleted in cloud');
 h.localStorage.setItem('unrelated','keep');
 await h.make().start();
 assert.equal(h.localStorage.getItem('canvas-biblico-study'),'cloud');
 assert.equal(h.localStorage.getItem('canvas-biblico-local-only'),null);
 assert.equal(h.localStorage.getItem('canvas-biblico-deleted'),null);
 assert.equal(h.localStorage.getItem('unrelated'),'keep');
 assert.equal(h.writes.length,0);
});
test('an empty account does not import old browser data',async()=>{
 const h=harness([]);
 h.localStorage.setItem('canvas-biblico-study','old browser work');
 await h.make().start();
 assert.equal(h.localStorage.getItem('canvas-biblico-study'),null);
 assert.equal(h.writes.length,0);
});
test('a failed cloud read preserves local data',async()=>{
 const h=harness([],new Error('offline'));
 h.localStorage.setItem('canvas-biblico-study','local');
 const statuses=[];
 await h.make({onStatus:status=>statuses.push(status)}).start();
 assert.equal(h.localStorage.getItem('canvas-biblico-study'),'local');
 assert.equal(statuses.at(-1),'error');
 assert.equal(h.reloads(),0);
});
test('edits after restoration still save to the account',async()=>{
 const h=harness([{storage_key:'canvas-biblico-study',value:'cloud'}]);
 await h.make().start();const storage=h.make();await storage.start();
 h.localStorage.setItem('canvas-biblico-study','new edit');
 await storage.signOut();
 assert.equal(h.writes.length,1);
 assert.equal(h.writes[0].value,'new edit');
 assert.equal(h.writes[0].user_id,'user-1');
});
test('manual retry saves pending user edits before restoring cloud data',async()=>{
 const h=harness([{storage_key:'canvas-biblico-study',value:'cloud'}]);
 await h.make().start();const storage=h.make();await storage.start();
 h.localStorage.setItem('canvas-biblico-study','stale queued edit');
 await storage.sync();await storage.signOut();
 assert.equal(h.writes.length,1);assert.equal(h.writes[0].value,'stale queued edit');
});
test('async startup defaults cannot overwrite cloud data while reload is pending',async()=>{
 const h=harness([{storage_key:'canvas-biblico-study',value:'cloud'}]);
 await h.make().start();
 h.localStorage.setItem('canvas-biblico-study','stale startup default');
 h.localStorage.removeItem('canvas-biblico-study');
 assert.equal(h.localStorage.getItem('canvas-biblico-study'),'cloud');
 assert.equal(h.writes.length,0);
});
test('repeated SIGNED_IN events for the same account do not discard new work',async()=>{
 const h=harness([{storage_key:'canvas-biblico-study',value:'cloud'}]);
 await h.make().start();const storage=h.make();await storage.start();
 h.localStorage.setItem('canvas-biblico-study','new sermon');
 h.authEvent('SIGNED_IN');await new Promise(resolve=>setTimeout(resolve,20));
 assert.equal(h.localStorage.getItem('canvas-biblico-study'),'new sermon');
 await storage.signOut();assert.equal(h.writes[0].value,'new sermon');
});
test('session recovery preserves local work and unrelated credentials',async()=>{
 const h=harness([]);
 h.localStorage.setItem('canvas-biblico-study','unsynced');
 h.localStorage.setItem('sb-jddepijzyaiufsaaazxn-auth-token','expired');
 h.localStorage.setItem('sb-other-auth-token','other');
 h.make().resetSession();
 assert.equal(h.localStorage.getItem('canvas-biblico-study'),'unsynced');
 assert.equal(h.localStorage.getItem('sb-jddepijzyaiufsaaazxn-auth-token'),null);
 assert.equal(h.localStorage.getItem('sb-other-auth-token'),'other');assert.equal(h.reloads(),1);
});
test('identical values are never uploaded, even when explicitly flushed',async()=>{
 const h=harness([{storage_key:'canvas-biblico-study',value:'cloud'}]);await h.make().start();const storage=h.make();await storage.start();
 for(let i=0;i<100;i++){h.localStorage.setItem('canvas-biblico-study','cloud');await storage.flush()}
 assert.equal(h.writes.length,0);
});
test('after legacy migration only the edited sermon record is uploaded',async()=>{
 const key='canvas-biblico-sermon-library-v1',library=Array.from({length:100},(_,i)=>({id:'sermon-'+i,title:'Sermon '+i,data:{outline:'x'.repeat(2000)}}));
 const h=harness([{storage_key:key,value:JSON.stringify(library)}]);await h.make().start();const storage=h.make();await storage.start();
 library[0].title='First edit';h.localStorage.setItem(key,JSON.stringify(library));await storage.flush();assert.equal(h.writes.length,101);
 h.writes.length=0;library[0].title='Second edit';h.localStorage.setItem(key,JSON.stringify(library));await storage.flush();
 assert.equal(h.writes.length,1);assert.ok(h.writes[0].storage_key.includes('cloud-record-v2:'));
 assert.ok(Buffer.byteLength(h.writes[0].value)<Buffer.byteLength(JSON.stringify(library))/50);
 assert.equal(JSON.parse(h.decode(new Map([...h.records].map(([key,row])=>[key,row.value]))).get(key))[0].title,'Second edit');
});
test('selection changes and device preferences do not generate cloud writes',async()=>{
 const key='canvas-biblico-scripture-notes-v1',notes={'nvi:jo:3':{notes:{},marks:{},chapterNote:'Saved',selected:[]}};
 const h=harness([...harness([]).encode(key,JSON.stringify(notes))].map(([storage_key,value])=>({storage_key,value})));
 await h.make().start();const storage=h.make();await storage.start();
 notes['nvi:jo:3'].selected=[1,2];h.localStorage.setItem(key,JSON.stringify(notes));
 for(const key of ['canvas-biblico-bible-zoom-v1','canvas-biblico-outline-zoom-v1','canvas-biblico-pulpit-viewer-settings-v1','canvas-biblico-sermon-v1'])h.localStorage.setItem(key,'100');
 await storage.flush();assert.equal(h.writes.length,0);
});
test('restoration after reload downloads metadata only when the cached revisions match',async()=>{
 const h=harness([{storage_key:'canvas-biblico-study',value:'cloud'}]);await h.make().start();h.reads.length=0;await h.make().start();
 assert.equal(h.reads.length,1);assert.equal(h.reads[0].fields,'storage_key,updated_at');
 h.records.set('canvas-biblico-study',{storage_key:'canvas-biblico-study',value:'changed remotely',updated_at:'2026-02-01'});
 h.reads.length=0;await h.make().start();assert.equal(h.reads.length,2);assert.equal(h.localStorage.getItem('canvas-biblico-study'),'changed remotely');
});
test('an incomplete collection never replaces local work',async()=>{
 const codec=harness([]),encoded=[...codec.encode('canvas-biblico-sermon-library-v1',JSON.stringify([{id:'a',data:{}}]))];
 const h=harness(encoded.slice(-1).map(([storage_key,value])=>({storage_key,value})));h.localStorage.setItem('canvas-biblico-study','keep');
 const statuses=[];await h.make({onStatus:value=>statuses.push(value)}).start();assert.equal(statuses.at(-1),'error');assert.equal(h.localStorage.getItem('canvas-biblico-study'),'keep');assert.equal(h.reloads(),0);
});
test('transient errors back off and stop automatically after six failures',async()=>{
 const h=harness([],null,{fakeTimers:true,writeError:new Error('offline')}),storage=h.make();await storage.start();
 h.localStorage.setItem('canvas-biblico-study','keep queued');await storage.flush();
 const delays=[];
 for(let attempt=1;attempt<6;attempt++){
  const [id,timer]=[...h.timers].at(-1);delays.push(timer.delay);h.timers.delete(id);timer.fn();for(let i=0;i<12;i++)await Promise.resolve();
 }
 assert.equal(h.writes.length,6);assert.equal(h.timers.size,0);assert.ok(delays[0]>=1900);assert.ok(delays.at(-1)>=30000);
 h.failWrites(null);assert.equal(await storage.flush(),true);assert.equal(h.records.get('canvas-biblico-study').value,'keep queued');
});
test('permanent database errors are not retried in a loop',async()=>{
 const h=harness([],null,{fakeTimers:true,writeError:{code:'42501',message:'permission denied'}}),storage=h.make();await storage.start();
 h.localStorage.setItem('canvas-biblico-study','keep queued');await storage.flush();assert.equal(h.timers.size,0);assert.equal(h.writes.length,1);
});
test('refreshing authentication reuses the existing Realtime channel',async()=>{
 const h=harness([]),storage=h.make();await storage.start();h.authEvent('TOKEN_REFRESHED');await new Promise(resolve=>setTimeout(resolve,20));assert.equal(h.channels(),1);
});
test('two tabs share a Realtime subscription and the follower can take over',async()=>{
 const locksHeld=new Set(),peers=new Map();
 const coordinator={locks:{async request(name,options,callback){if(locksHeld.has(name))return callback(null);locksHeld.add(name);try{return await callback({name})}finally{locksHeld.delete(name)}}},BroadcastChannel:class{
  constructor(name){this.name=name;if(!peers.has(name))peers.set(name,new Set());peers.get(name).add(this)}
  postMessage(data){for(const peer of peers.get(this.name)||[])if(peer!==this)peer.onmessage?.({data})}
  close(){peers.get(this.name)?.delete(this)}
 }};
 const first=harness([],null,{coordinator,fakeTimers:true}),second=harness([],null,{coordinator,fakeTimers:true});
 const a=first.make(),b=second.make();await a.start();await b.start();assert.equal(first.channels()+second.channels(),1);
 first.realtime({eventType:'UPDATE',new:{storage_key:'canvas-biblico-study',value:'shared update',updated_at:'2026-04-01'}});
 assert.equal(second.localStorage.getItem('canvas-biblico-study'),'shared update');assert.equal(second.writes.length,0);
 await a.signOut();for(let i=0;i<8;i++)await Promise.resolve();
 const [id,timer]=[...second.timers].find(([,timer])=>timer.delay===5000);second.timers.delete(id);timer.fn();for(let i=0;i<8;i++)await Promise.resolve();
 assert.equal(second.channels(),1);await b.signOut();
});
test('remote collections restore correctly across paginated metadata requests',async()=>{
 const rows=Array.from({length:1205},(_,i)=>({storage_key:'canvas-biblico-item-'+String(i).padStart(4,'0'),value:String(i)}));
 const h=harness(rows);await h.make().start();assert.equal(h.localStorage.getItem('canvas-biblico-item-1204'),'1204');
 assert.equal(h.reads.filter(read=>read.fields==='storage_key,updated_at').length,2);
});
test('removing an entity updates the manifest and prevents its restoration',async()=>{
 const key='canvas-biblico-sermon-library-v1',codec=harness([]),library=[{id:'a',title:'A'},{id:'b',title:'B'}];
 const h=harness([...codec.encode(key,JSON.stringify(library))].map(([storage_key,value])=>({storage_key,value})));
 await h.make().start();const storage=h.make();await storage.start();h.localStorage.setItem(key,JSON.stringify(library.slice(1)));await storage.flush();
 assert.equal(h.writes.length,2);assert.ok(h.writes.some(row=>row.value===null));
 await h.make().start();assert.deepEqual(JSON.parse(h.localStorage.getItem(key)),library.slice(1));
});
test('failed initial restoration cannot upload startup defaults',async()=>{
 const h=harness([],new Error('offline'));const storage=h.make();await storage.start();h.localStorage.setItem('canvas-biblico-study','startup default');await storage.flush();assert.equal(h.writes.length,0);
});
test('sermon trash shards per record and removes permanently deleted shards',async()=>{
 const key='canvas-biblico-sermon-trash-v1',codec=harness([]);
 const trash=[{id:'t1',title:'Um',deletedAt:'2026-12-20T12:00:00.000Z',data:{}},{id:'t2',title:'Dois',deletedAt:'2026-12-19T12:00:00.000Z',data:{}}];
 const encoded=[...codec.encode(key,JSON.stringify(trash))];
 assert.equal(encoded.length,3);
 const h=harness(encoded.map(([storage_key,value])=>({storage_key,value})));
 await h.make().start();const storage=h.make();await storage.start();
 assert.deepEqual(JSON.parse(h.localStorage.getItem(key)),trash);
 h.localStorage.setItem(key,JSON.stringify(trash.slice(1)));await storage.flush();
 assert.ok(h.writes.some(row=>row.value===null));
 await h.make().start();
 assert.deepEqual(JSON.parse(h.localStorage.getItem(key)),trash.slice(1));
});
test('empty sermon trash local snapshot does not trigger reload',async()=>{
 const h=harness([]);h.localStorage.setItem('canvas-biblico-sermon-trash-v1','[]');
 await h.make().start();
 assert.equal(h.reloads(),0);
});


const PLANS='canvas-biblico-reading-plans-v1';
const plansWith=(...completed)=>JSON.stringify([{id:'plan-1',completed}]);
const planRow=(value,updated_at)=>({eventType:'UPDATE',new:{storage_key:PLANS,value,updated_at}});
const flushTimer=async h=>{const [id,timer]=[...h.timers].find(([,timer])=>timer.delay===1200);h.timers.delete(id);timer.fn();for(let i=0;i<20;i++)await Promise.resolve()};
test('a late echo of an earlier write does not undo a newer edit',async()=>{
 const h=harness([],null,{fakeTimers:true});await h.make().start();
 h.localStorage.setItem(PLANS,plansWith('PSA:18'));await flushTimer(h);const first={...h.writes.at(-1)};
 await new Promise(resolve=>setTimeout(resolve,5));
 h.localStorage.setItem(PLANS,plansWith('PSA:18','PSA:19'));await flushTimer(h);const second={...h.writes.at(-1)};
 h.realtime(planRow(first.value,first.updated_at));
 assert.equal(h.localStorage.getItem(PLANS),plansWith('PSA:18','PSA:19'));
 h.realtime(planRow(second.value,second.updated_at));
 h.realtime(planRow(plansWith('PSA:18','PSA:19','PSA:20'),'2099-01-01T00:00:00.000Z'));
 assert.deepEqual(JSON.parse(h.localStorage.getItem(PLANS))[0].completed,['PSA:18','PSA:19','PSA:20']);
});
test('a second window does not undo an edit the first one has not sent yet',async()=>{
 const h=harness([],null,{fakeTimers:true});await h.make().start();
 h.realtime(planRow(plansWith('PSA:18'),'2026-04-01'));
 // A outra janela grava direto no localStorage que as duas dividem.
 h.localStorage[PLANS]=plansWith('PSA:18','PSA:19');
 h.realtime({eventType:'UPDATE',new:{storage_key:'canvas-biblico-study',value:'anything else',updated_at:'2026-04-02'}});
 assert.equal(h.localStorage.getItem(PLANS),plansWith('PSA:18','PSA:19'));
 assert.equal(h.localStorage.getItem('canvas-biblico-study'),'anything else');
 // Ninguém enviou e nada mudou em 10 s: volta a valer a conta.
 const [,timer]=[...h.timers].find(([,timer])=>timer.delay===10000);timer.fn();
 assert.deepEqual(JSON.parse(h.localStorage.getItem(PLANS))[0].completed,['PSA:18']);
});
