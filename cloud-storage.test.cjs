const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
function harness(rows){
 class Storage{getItem(k){return Object.hasOwn(this,k)?this[k]:null}setItem(k,v){this[k]=String(v)}removeItem(k){delete this[k]}}
 const localStorage=new Storage(),sessionStorage=new Storage();let reloads=0;
 const query={select(){return this},order(){return this},abortSignal(){return Promise.resolve({data:rows,error:null})},upsert:async()=>({error:null})};
 const client={from:()=>query,channel:()=>({on(){return this},subscribe(){return this}}),removeChannel(){},auth:{getSession:async()=>({data:{session:{user:{id:'user-1'}}}}),onAuthStateChange:()=>({data:{subscription:{unsubscribe(){}}}})}};
 const ctx={Storage,localStorage,sessionStorage,URL,AbortController,setTimeout,clearTimeout,atob,console,window:{location:{reload(){reloads++},pathname:'/',search:''},history:{replaceState(){}},confirm:()=>true}};
 vm.createContext(ctx);
 const source=fs.readFileSync('cloud-storage.js','utf8').replace("import {createClient} from '@supabase/supabase-js';",'const createClient=()=>mockClient;').replace('export function createCloudStorage','function createCloudStorage');
 ctx.mockClient=client;vm.runInContext(source+';globalThis.make=createCloudStorage;',ctx);
 return {localStorage,sessionStorage,make:ctx.make,reloads:()=>reloads};
}
test('cloud tombstone for an absent key does not reload',async()=>{
 const h=harness([{storage_key:'canvas-biblico-deleted',value:null}]);
 await h.make().start();assert.equal(h.reloads(),0);
});
test('the same restored snapshot reloads only once, even when startup recreates defaults',async()=>{
 const h=harness([{storage_key:'canvas-biblico-example',value:'cloud'}]);
 await h.make().start();assert.equal(h.reloads(),1);
 h.localStorage.setItem('canvas-biblico-example','startup');
 await h.make().start();assert.equal(h.reloads(),1);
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
