import test from 'node:test';
import assert from 'node:assert/strict';
import {copySnapshot} from './copy-snapshot.mjs';
function bucket(initial={}){
 const data=new Map(Object.entries(initial));
 return {data,async list({prefix='',limit=1000,cursor}={}){const keys=[...data.keys()].filter(k=>k.startsWith(prefix)&&k>(cursor||'')).sort();return {objects:keys.slice(0,limit).map(key=>({key})),truncated:keys.length>limit,cursor:keys.length>limit?keys[limit-1]:undefined};},async get(k){return data.has(k)?{text:async()=>data.get(k)}:null;},async put(k,v,{onlyIf}={}){if(onlyIf?.etagDoesNotMatch==='*'&&data.has(k))return null;data.set(k,v);return {etag:'1'};}};
}
test('dry run leaves destination unchanged',async()=>{const a=bucket({a:'A',b:'B'}),b=bucket();const r=await copySnapshot(a,b,{limit:1});assert.equal(r.planned,2);assert.equal(b.data.size,0);});
test('copies with pagination and never overwrites conflicts',async()=>{const a=bucket({a:'A',b:'B',c:'C'}),b=bucket({b:'different'});const r=await copySnapshot(a,b,{limit:1,dryRun:false});assert.equal(r.copied,2);assert.deepEqual(r.conflicts,['b']);assert.equal(b.data.get('b'),'different');});
test('repeat copy is idempotent',async()=>{const a=bucket({a:'A'}),b=bucket();await copySnapshot(a,b,{dryRun:false});const r=await copySnapshot(a,b,{dryRun:false});assert.equal(r.identical,1);assert.equal(r.copied,0);});

test('cyclic source cursors fail safely',async()=>{
 const source={async list(){return {objects:[],truncated:true,cursor:'same'};},async get(){throw Error('unexpected')}};
 const dest={async get(){throw Error('unexpected')},async put(){throw Error('unexpected')}};
 await assert.rejects(copySnapshot(source,dest),/cursor invalid or repeated/);
});
