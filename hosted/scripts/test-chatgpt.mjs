import assert from 'node:assert/strict';
import fs from 'node:fs';
const source=fs.readFileSync('dist/server/index.js','utf8');
const worker=(await import('data:text/javascript;base64,'+Buffer.from(source).toString('base64'))).default;
const records=new Map();let seq=0;
const BUCKET={async get(k){const v=records.get(k);return v?{etag:v.etag,json:async()=>JSON.parse(v.data)}:null;},async put(k,data,options){const v=records.get(k);if(options?.onlyIf?.etagMatches&&options.onlyIf.etagMatches!==v?.etag||options?.onlyIf?.etagDoesNotMatch==='*'&&v)return null;records.set(k,{data,etag:String(++seq)});return {etag:String(seq)};}};
const owner={'oai-authenticated-user-id':'owner','oai-authenticated-user-email':'torettosavads1@gmail.com'};
const customer={'oai-authenticated-user-id':'customer','oai-authenticated-user-email':'someone@example.com'};
const other={'oai-authenticated-user-id':'other','oai-authenticated-user-email':'other@example.com'};
const origin='https://toretto-post-desk.cloudlesspoppy8.chatgpt.site';
async function request(path,headers={},method='GET',body){return worker.fetch(new Request(origin+path,{headers,method,...(body?{body:JSON.stringify(body)}:{})}),{BUCKET});}
async function rpc(name,args={},identity=customer){const r=await request('/mcp',identity,'POST',{jsonrpc:'2.0',id:1,method:'tools/call',params:{name,arguments:args}});return (await r.json()).result;}
async function consent(scopes,identity=customer,action='authorize',extra={}){return request('/api/chatgpt',{...identity,Origin:origin,'Content-Type':'application/json'},'POST',{action,scopes,...extra});}
async function state(identity=customer){return (await request('/api/chatgpt',identity)).json();}
const payload=r=>JSON.parse(r.content[0].text);
const prices=JSON.parse(fs.readFileSync('customer/launch-prices.json'));
const admin={plans:Object.fromEntries(Object.entries(prices).map(([k,v])=>[k,{prices:v,limit:5}])),waitlist:[],grants:[],subscriptions:[],feedback:[]};
async function plan(tier,paidThrough=new Date(Date.now()+86400000).toISOString(),status='paid'){
 admin.subscriptions=[{accountId:'customer',plan:tier,status,paidThrough}];await BUCKET.put('admin/settings-v1',JSON.stringify(admin));
}
assert.equal((await request('/api/chatgpt')).status,401);
assert.equal((await request('/connections',customer)).status,200);
for(const tier of ['free','go','plus']){
 await plan(tier);assert.equal((await state()).status,'plan_required');
 assert.equal(payload(await rpc('after_dark_list_posts')).code,'plan_required');
 assert.equal((await consent(['read'],customer,'authorize',{plan:'pro',paid:true})).status,403);
}
await plan('pro');assert.equal((await state()).status,'not_authorized');
assert.equal(payload(await rpc('after_dark_list_posts')).code,'consent_required');
assert.equal((await request('/api/chatgpt',{...customer,Origin:'https://attacker.example','Content-Type':'application/json'},'POST',{action:'authorize',scopes:['read']})).status,403);
assert.equal((await consent(['invalid'])).status,400);
assert.equal((await consent(['read'])).status,200);
await BUCKET.put('planner/queue-v1',JSON.stringify([{id:'owner-post',customerAccountId:'owner',caption:'PRIVATE OWNER',due:Date.now(),status:'scheduled'},{id:'customer-post',customerAccountId:'customer',caption:'OWN POST',due:Date.now(),status:'scheduled'}]));
let r=await rpc('after_dark_list_posts');assert.equal(r.isError,false);assert.deepEqual(payload(r).posts.map(p=>p.id),['customer-post']);
assert.equal((await state()).status,'connected');
assert.equal(payload(await rpc('after_dark_schedule_post')).code,'permission_required');
assert.equal(payload(await rpc('after_dark_save_draft',{caption:'Draft'})).code,'permission_required');
assert.equal(payload(await rpc('after_dark_cancel_post',{id:'owner-post'})).code,'permission_required');
await consent(['read','write','schedule','delete','feedback']);
const draft=payload(await rpc('after_dark_save_draft',{caption:'My private draft'})).draft;
assert.ok(draft.id);
await plan('pro',new Date(Date.now()-1000).toISOString());
assert.equal(payload(await rpc('after_dark_list_posts')).code,'plan_required');
assert.equal(payload(await rpc('after_dark_save_draft',{caption:'Denied'})).code,'plan_required');
await plan('pro',undefined,'pending');assert.equal(payload(await rpc('after_dark_list_posts')).code,'plan_required');
await plan('pro');
assert.equal(payload(await rpc('after_dark_schedule_post',{caption:'Test',at:new Date(Date.now()+3600000).toISOString(),requestKey:'test'})).code,'customer_publishing_not_open');
assert.equal(payload(await rpc('after_dark_cancel_post',{id:'owner-post'})).code,'customer_publishing_not_open');
assert.equal((await rpc('after_dark_feedback',{message:'A useful connection'})).isError,false);
assert.equal(JSON.parse(records.get('admin/settings-v1').data).feedback[0].message,'A useful connection');
assert.equal((await rpc('after_dark_save_draft',{caption:'Try editing other draft',id:draft.id},other)).isError,true);
assert.equal((await rpc('after_dark_delete_draft',{id:draft.id})).isError,false);
await consent([],customer,'disconnect');assert.equal((await state()).status,'not_authorized');
assert.equal(payload(await rpc('after_dark_list_posts')).code,'consent_required');
// Owner keeps existing access until the owner explicitly changes it.
assert.equal((await rpc('after_dark_list_posts',{},owner)).isError,false);
assert.equal((await state(owner)).status,'connected');
await consent(['read'],owner);
assert.equal(payload(await rpc('after_dark_schedule_post',{},owner)).code,'permission_required');
await consent(Object.keys({read:1,write:1,feedback:1,schedule:1,delete:1}),owner);
const sharedDraft=payload(await rpc('after_dark_save_draft',{channel:'instagram',caption:'Shared Instagram draft',mediaUrl:'https://example.com/photo.jpg'},owner)).draft;
let sharedList=await (await request('/api/drafts?channel=instagram',owner)).json();assert.equal(sharedList.drafts[0].id,sharedDraft.id);
const fromUi=await request('/api/drafts',{...owner,Origin:origin,'Content-Type':'application/json'},'POST',{action:'save',channel:'facebook',caption:'Website draft'});assert.equal(fromUi.status,200);const uiDraft=(await fromUi.json()).draft;
assert.equal(payload(await rpc('after_dark_list_drafts',{channel:'facebook'},owner)).drafts[0].id,uiDraft.id);
assert.equal((await request('/api/drafts',customer)).status,403);
assert.equal((await rpc('after_dark_delete_draft',{id:uiDraft.id},owner)).isError,false);
assert.equal((await request('/api/drafts',{...owner,Origin:origin,'Content-Type':'application/json'},'POST',{action:'delete',id:sharedDraft.id})).status,200);
assert.equal(payload(await rpc('after_dark_list_drafts',{},owner)).total,0);
assert.equal((await request('/icon-512.png',{},'HEAD')).status,200);
assert.equal((await request('/owner',customer)).status,403);
const html=await (await request('/owner',owner)).text();
assert.ok(html.includes('id="connections"'));assert.ok(!html.includes('id="chatgpt-status"'));
assert.ok(html.includes('data-connection-settings'));assert.ok(!html.includes('<iframe src="/connections"'));
const home=html.slice(html.indexOf('id="home"'),html.indexOf('id="create"'));
assert.ok(!home.includes('ChatGPT'));
console.log('Pro gating, expired/pending payment, consent, permissions, cross-account isolation, revoke and owner regression passed');
