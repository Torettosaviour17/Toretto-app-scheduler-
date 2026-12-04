import test from 'node:test';
import assert from 'node:assert/strict';
import {makeExport,exportBucket} from './export-bucket.mjs';
import {copySnapshot} from './copy-snapshot.mjs';
test('verified export supports paginated dry-run',async()=>{
 const doc=makeExport([{key:'planner/queue-v1',payload:'[]'},{key:'other',payload:'ok'}]);
 const source=exportBucket(doc),dest={async get(){return null;},async put(){throw Error('dry run must not write')}};
 const report=await copySnapshot(source,dest,{limit:1});
 assert.equal(report.planned,2);
});
test('tampered payload is rejected',()=>{
 const doc=makeExport([{key:'planner/queue-v1',payload:'[]'}]);
 doc.objects[0].payload='[1]';
 assert.throws(()=>exportBucket(doc),/integrity/);
});
test('duplicate keys are rejected',()=>{
 const doc=makeExport([{key:'a',payload:'1'},{key:'a',payload:'2'}]);
 assert.throws(()=>exportBucket(doc),/Duplicate/);
});
