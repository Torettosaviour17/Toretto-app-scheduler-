import test from 'node:test';
import assert from 'node:assert/strict';
import {postgresBucket} from './postgres-bucket.mjs';
test('bucket preserves optimistic concurrency semantics',async()=>{
 const state=new Map();
 const db={async query(sql,args){
   const key=args[0];
   if(sql.startsWith('select revision')){const row=state.get(key);return {rows:row?[{revision:row.revision}]:[]};}
   if(sql.startsWith('select payload')){const row=state.get(key);return {rows:row?[{payload:row.payload,revision:row.revision}]:[]};}
   if(sql.startsWith('select after_dark.compare_and_put')){
     const [,payload,expected,mustNotExist]=args,old=state.get(key);
     if(mustNotExist&&old||expected!==null&&(!old||old.revision!==expected))return {rows:[{revision:null}]};
     const revision=(old?.revision||0)+1;state.set(key,{payload,revision});return {rows:[{revision}]};
   }
   throw Error('Unexpected SQL');
 }};
 const bucket=postgresBucket(db);
 assert.equal(await bucket.get('planner/queue-v1'),null);
 assert.equal(await bucket.head('planner/queue-v1'),null);
 const first=await bucket.put('planner/queue-v1','[]',{onlyIf:{etagDoesNotMatch:'*'}});
 assert.equal(first.etag,'1');
 assert.deepEqual(await bucket.head('planner/queue-v1'),{etag:'1'});
 assert.equal(await bucket.put('planner/queue-v1','[1]',{onlyIf:{etagDoesNotMatch:'*'}}),null);
 assert.equal(await bucket.put('planner/queue-v1','[1]',{onlyIf:{etagMatches:'9'}}),null);
 const next=await bucket.put('planner/queue-v1','[1]',{onlyIf:{etagMatches:first.etag}});
 assert.equal(next.etag,'2');
 assert.deepEqual(await (await bucket.get('planner/queue-v1')).json(),[1]);
});
