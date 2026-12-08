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

test('list uses stable cursor pagination without false truncation',async()=>{
 const calls=[];
 const db={async query(sql,args){calls.push({sql,args});const keys=['a','b','c'];const selected=keys.filter(key=>key.startsWith(args[0])&&key>args[1]).slice(0,args[2]);return {rows:selected.map(key=>({key,revision:1}))};}};
 const bucket=postgresBucket(db);
 const first=await bucket.list({limit:2});
 assert.deepEqual(first.objects.map(x=>x.key),['a','b']);
 assert.equal(first.truncated,true);
 assert.equal(first.cursor,'b');
 const second=await bucket.list({limit:2,cursor:first.cursor});
 assert.deepEqual(second.objects.map(x=>x.key),['c']);
 assert.equal(second.truncated,false);
 assert.equal(second.cursor,undefined);
 assert.equal(calls[0].args[2],3);
});


test('bucket rejects invalid revision tokens without changing storage',async()=>{
 let calls=0;
 const bucket=postgresBucket({async query(){calls++;return {rows:[{revision:1}]};}});
 assert.equal(await bucket.put('planner/queue-v1','[]',{onlyIf:{etagMatches:'invalid'}}),null);
 assert.equal(await bucket.put('planner/queue-v1','[]',{onlyIf:{etagMatches:'0'}}),null);
 assert.equal(calls,0);
});

test('bucket limits pagination size to prevent unbounded queue reads',async()=>{
 let limit;
 const bucket=postgresBucket({async query(_sql,args){limit=args[2];return {rows:[]};}});
 await bucket.list({prefix:'planner/',limit:999999});
 assert.equal(limit,1001);
});

test('bucket serves binary media with metadata and byte ranges',async()=>{
 let payload;
 const db={async query(sql,args){
   if(sql.startsWith('select after_dark.compare_and_put')){
     payload=args[1];
     return {rows:[{revision:1}]};
   }
   if(sql.startsWith('select revision'))return {rows:[{
     revision:1,header:payload.split('\n')[0],bytes:Buffer.byteLength(payload)
   }]};
   if(sql.startsWith('select payload'))return {rows:[{payload,revision:1}]};
   throw Error('Unexpected SQL');
 }};
 const bucket=postgresBucket(db);
 const bytes=Uint8Array.from([0,255,216,0,128,217,255]);
 await bucket.put('media/example.mp4',bytes,{httpMetadata:{contentType:'video/mp4'}});
 assert.deepEqual(await bucket.head('media/example.mp4'),{
   etag:'1',size:bytes.length,httpMetadata:{contentType:'video/mp4'}
 });
 const full=await bucket.get('media/example.mp4');
 assert.deepEqual(new Uint8Array(await full.arrayBuffer()),bytes);
 assert.equal(full.httpMetadata.contentType,'video/mp4');
 const range=await bucket.get('media/example.mp4',{range:{offset:2,length:3}});
 assert.deepEqual(new Uint8Array(await range.arrayBuffer()),bytes.slice(2,5));
});
