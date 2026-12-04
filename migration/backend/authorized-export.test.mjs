import test from 'node:test';
import assert from 'node:assert/strict';
import {exportAuthorizedBucket} from './authorized-export.mjs';
import {exportBucket} from './export-bucket.mjs';
test('reads approved source records without writing',async()=>{
 const accessed=[],bucket={async get(key){accessed.push(key);return {text:async()=>key==='planner/queue-v1'?'[]':'x'};},async put(){throw Error('must never write')}};
 const result=await exportAuthorizedBucket(bucket,{keys:['planner/queue-v1','planner/queue-v1'],includePrefixes:['planner/']});
 assert.equal(result.objects.length,1);
 assert.deepEqual(accessed,['planner/queue-v1']);
 assert.equal(await (await exportBucket(result).get('planner/queue-v1')).text(),'[]');
});
test('rejects keys outside approved scope',async()=>{
 const bucket={async get(){throw Error('must not read')}};
 await assert.rejects(exportAuthorizedBucket(bucket,{keys:['private/secret'],includePrefixes:['planner/']}),/outside approved/);
});
test('fails closed if an approved record disappears',async()=>{
 await assert.rejects(exportAuthorizedBucket({async get(){return null}},{keys:['planner/queue-v1']}),/Missing source key/);
});
