import test from 'node:test';
import assert from 'node:assert/strict';
import {compareStores,fingerprint} from './reconcile.mjs';
const bucket=items=>({async list(){return {objects:Object.keys(items).map(key=>({key})),truncated:false}},async get(key){return items[key]===undefined?null:{text:async()=>items[key]}}});
test('reconciliation checks content rather than only object counts',async()=>{
 const result=await compareStores(bucket({a:'one',b:'two',c:'three'}),bucket({a:'one',b:'changed',d:'four'}));
 assert.deepEqual(result,{matching:false,sourceCount:3,destinationCount:3,missing:['c'],extra:['d'],different:['b']});
 assert.equal(fingerprint('same'),fingerprint('same'));
});
test('never reports complete for truncated storage listings',async()=>{
 const incomplete={list:async()=>({objects:[],truncated:true})};
 await assert.rejects(compareStores(incomplete,bucket({})),/pagination required/);
});
