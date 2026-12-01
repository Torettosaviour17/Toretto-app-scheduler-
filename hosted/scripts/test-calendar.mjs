import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import worker from '../dist/server/index.js';
const origin='https://toretto-post-desk.cloudlesspoppy8.chatgpt.site',objects=new Map(),deleted=[];
const env={FB_VAULT_KEY:Buffer.alloc(32,7).toString('base64'),BUCKET:{async get(k){return objects.get(k)||null},async put(k,value,options){const old=objects.get(k);if(options?.onlyIf?.etagMatches&&options.onlyIf.etagMatches!==old?.etag||options?.onlyIf?.etagDoesNotMatch==='*'&&old)return null;const entry={etag:randomUUID(),json:async()=>JSON.parse(value)};objects.set(k,entry);return entry},async delete(k){deleted.push(k);objects.delete(k)}}};
const owner={'oai-authenticated-user-email':'torettosavads1@gmail.com','oai-authenticated-user-id':'owner-fixture','Content-Type':'application/json'};
const route=(path,options={})=>worker.fetch(new Request(origin+path,options),env);
const now=Date.now(),old=now-4*86400000,future=now+86400000,recent=now-86400000,lagosDay=t=>new Date(t+3600000).toISOString().slice(0,10);
const a='media/aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa.jpg',b='media/bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb.jpg';
await env.BUCKET.put(a,'{}');await env.BUCKET.put(b,'{}');
await env.BUCKET.put('planner/queue-v1',JSON.stringify([
 {id:'old-facebook',channel:'facebook',due:old,status:'archived',cleanupAssetKey:a},
 {id:'old-instagram',channel:'instagram',due:old,status:'published',media:origin+'/'+b,caption:'Old data'},
 {id:'recent-facebook',channel:'facebook',due:recent,status:'published',caption:'Recent data'},
 {id:'future-instagram',channel:'instagram',due:future,status:'queued',media:origin+'/'+b},
 {id:'pending-facebook',channel:'facebook',due:old,status:'scheduled'},
 {id:'legacy-video',channel:'facebook',due:old,status:'scheduled',result:'12345678',mediaKind:'video'},
 {id:'future-facebook',channel:'facebook',due:future,status:'scheduled',result:'12345679'},
 {id:'old-failure',channel:'facebook',due:old,status:'review'},
 {id:'customer-post',channel:'facebook',due:old,status:'published',customerAccountId:'customer'}
]));
assert.equal((await route('/api/calendar-history')).status,403);
let history=await(await route('/api/calendar-history',{headers:owner})).json();
assert.equal(history.removed,4);assert.deepEqual(history.days.facebook,[lagosDay(old),lagosDay(recent),lagosDay(future)].sort());assert.deepEqual(history.days.instagram,[lagosDay(old),lagosDay(future)]);assert.deepEqual(deleted,[a]);
let remaining=await objects.get('planner/queue-v1').json();assert.equal(remaining.length,5);assert(remaining.some(p=>p.id==='pending-facebook'));assert(remaining.some(p=>p.id==='customer-post'));assert(remaining.some(p=>p.id==='recent-facebook'));assert(remaining.some(p=>p.id==='future-facebook'));assert(!remaining.some(p=>p.id==='legacy-video'));
assert.equal((await route('/api/posts/customer-post',{method:'DELETE',headers:owner})).status,404);
assert.equal((await route('/api/posts/recent-facebook',{method:'DELETE',headers:owner})).status,200);
assert.equal((await objects.get('planner/queue-v1').json()).find(p=>p.id==='recent-facebook').status,'dismissed');
history=await(await route('/api/calendar-history',{headers:owner})).json();assert.equal(history.removed,0);assert(history.days.facebook.includes(lagosDay(old)));assert(history.days.instagram.includes(lagosDay(old)));
const mark=await route('/api/calendar-history',{method:'POST',headers:owner,body:JSON.stringify({channel:'youtube',days:[lagosDay(old),lagosDay(old)]})});assert.equal(mark.status,200);assert.deepEqual((await mark.json()).days.youtube,[lagosDay(old)]);
assert.equal((await route('/api/calendar-history',{method:'POST',headers:{...owner,Origin:'https://evil.example'},body:JSON.stringify({channel:'youtube',days:[lagosDay(future)]})})).status,405);
console.log('Calendar history, three-day retention, shared media preservation, owner isolation and date-only marks passed');
