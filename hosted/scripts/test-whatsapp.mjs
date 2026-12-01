import assert from 'node:assert/strict';
import {randomUUID,createHmac} from 'node:crypto';
import worker from '../dist/server/index.js';
const origin='https://toretto-post-desk.cloudlesspoppy8.chatgpt.site';
const objects=new Map();
const env={FB_VAULT_KEY:Buffer.alloc(32,7).toString('base64'),BUCKET:{
  async get(key){return objects.get(key)||null},
  async put(key,value,options){const existing=objects.get(key);const conditional=options?.onlyIf;if(conditional?.etagMatches&&conditional.etagMatches!==existing?.etag)return null;if(conditional?.etagDoesNotMatch==='*'&&existing)return null;const object={etag:randomUUID(),json:async()=>JSON.parse(value)};objects.set(key,object);return object}
}};
const owner={'oai-authenticated-user-email':'torettosavads1@gmail.com','oai-authenticated-user-id':'owner-fixture','Content-Type':'application/json'};
const route=(path,options={})=>worker.fetch(new Request(origin+path,options),env);
let sends=0;
globalThis.fetch=async (url,options)=>{
  if(String(url).includes('/messages')){sends++;return Response.json({messages:[{id:'out-'+sends}]})}
  return Response.json({id:'123456789',display_phone_number:'+10000000000',verified_name:'Preview business'});
};
assert.equal((await route('/api/whatsapp')).status,403);
assert.equal((await route('/api/whatsapp',{headers:{...owner,'oai-authenticated-user-email':'customer@example.test'}})).status,403);
assert.equal((await route('/api/whatsapp',{headers:owner})).status,200);
const action=(body)=>route('/api/whatsapp',{method:'POST',headers:owner,body:JSON.stringify(body)});
assert.equal((await action({action:'connect',phoneId:'123456789',token:'fixture-token',appSecret:'fixture-secret'})).status,200);
const status=await (await route('/api/whatsapp',{headers:owner})).json();
assert.equal(status.connected,true);assert.equal(status.statusPublishing,false);assert(!JSON.stringify(status).includes('fixture-token'));assert(!JSON.stringify(status).includes('fixture-secret'));
assert.equal((await route('/webhooks/whatsapp?hub.mode=subscribe&hub.verify_token=invalid&hub.challenge=123')).status,403);
assert.equal(await (await route('/webhooks/whatsapp?hub.mode=subscribe&hub.verify_token='+status.webhook.verifyToken+'&hub.challenge=123')).text(),'123');
assert.equal((await action({action:'settings',autoReply:true,autoSave:true,replyText:'Hello from preview'})).status,200);
const event={object:'whatsapp_business_account',entry:[{changes:[{field:'messages',value:{metadata:{phone_number_id:'123456789'},contacts:[{wa_id:'10000000001',profile:{name:'Preview customer'}}],messages:[{from:'10000000001',id:'message-1',timestamp:String(Math.floor(Date.now()/1000)),type:'text',text:{body:'Hello'}}]}}]}]};
const body=JSON.stringify(event),signature='sha256='+createHmac('sha256','fixture-secret').update(body).digest('hex');
assert.equal((await route('/webhooks/whatsapp',{method:'POST',body})).status,403);
const deliver=()=>route('/webhooks/whatsapp',{method:'POST',body,headers:{'X-Hub-Signature-256':signature}});
assert.equal((await deliver()).status,200);assert.equal((await deliver()).status,200);assert.equal(sends,1);
const after=await (await route('/api/whatsapp',{headers:owner})).json();
assert.equal(after.contacts.length,1);assert.equal(after.messages.length,2);
assert.equal((await action({action:'reply',number:'10000000001',text:'Another reply'})).status,200);
assert.equal(sends,2);
assert.equal((await action({action:'reply',number:'10000000002',text:'Unsolicited'})).status,404);
const rpc=async(name,args={},headers=owner)=>{const r=await route('/mcp',{method:'POST',headers,body:JSON.stringify({jsonrpc:'2.0',id:1,method:'tools/call',params:{name,arguments:args}})});return (await r.json()).result};
const health=await rpc('after_dark_whatsapp_status');assert.equal(health.isError,false);const details=JSON.parse(health.content[0].text);assert.equal(details.apiConnection,'connected');assert.equal(details.inboundCount,1);assert(details.webhook.lastMatchingEventAt);assert(details.webhook.verifiedAt);
const inbox=await rpc('after_dark_whatsapp_inbox');assert.equal(inbox.isError,false);assert.equal(JSON.parse(inbox.content[0].text).total,3);
assert.equal((await rpc('after_dark_whatsapp_reply',{number:'10000000001',text:'MCP reply'})).isError,false);assert.equal(sends,3);
assert.equal((await rpc('after_dark_whatsapp_inbox',{}, {...owner,'oai-authenticated-user-email':'customer@example.test'})).isError,true);
console.log('WhatsApp owner authorization, encrypted configuration, signed webhook, duplicate suppression, inbound contact saving and replies passed');
