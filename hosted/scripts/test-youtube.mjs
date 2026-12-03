import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import worker from '../dist/server/index.js';
const origin='https://toretto-post-desk.cloudlesspoppy8.chatgpt.site',objects=new Map();
const env={FB_VAULT_KEY:Buffer.alloc(32,7).toString('base64'),BUCKET:{
 async get(k){return objects.get(k)||null},
 async put(k,value,options){const old=objects.get(k);if(options?.onlyIf?.etagMatches&&options.onlyIf.etagMatches!==old?.etag||options?.onlyIf?.etagDoesNotMatch==='*'&&old)return null;const entry={etag:randomUUID(),json:async()=>JSON.parse(value)};objects.set(k,entry);return entry},
 async delete(k){objects.delete(k)}
}};
const owner={'oai-authenticated-user-email':'torettosavads1@gmail.com','oai-authenticated-user-id':'owner-fixture','Content-Type':'application/json',Origin:origin};
const route=(path,body,headers=owner)=>worker.fetch(new Request(origin+path,{method:body?'POST':'GET',headers,...(body?{body:JSON.stringify(body)}:{})}),env);
let metadata,uploads=0,tokens=0;
globalThis.fetch=async(input,options={})=>{
 const url=new URL(input);
 if(url.hostname==='oauth2.googleapis.com'){tokens++;return Response.json({access_token:'fixture-access',refresh_token:'fixture-refresh',expires_in:3600})}
 if(url.pathname==='/youtube/v3/channels')return Response.json({items:[{id:'UCfixture',snippet:{title:'Fixture channel'}}]});
 if(url.pathname==='/youtube/v3/videos'){if(options.method==='PUT'){metadata.status=JSON.parse(options.body).status;return Response.json({id:'abcdefghijk',status:metadata.status})}return Response.json({items:[{id:'abcdefghijk',status:metadata.status}]})}
 if(url.pathname==='/upload/youtube/v3/videos'){metadata=JSON.parse(options.body);return new Response(null,{status:200,headers:{Location:'https://www.googleapis.com/upload/session?upload_id=fixture'}})}
 if(url.pathname==='/upload/session'){uploads++;return Response.json({id:'abcdefghijk',status:metadata.status})}
 throw Error('Unexpected external request '+url.hostname+url.pathname);
};
assert.equal((await route('/api/youtube',null,{})).status,403);
assert.equal((await (await route('/api/youtube')).json()).status,'setup');
assert.equal((await route('/api/youtube',{action:'connect',clientId:'xxx.apps.googleusercontent.com',clientSecret:'fixture-secret'},{...owner,Origin:'https://wrong.example'})).status,403);
let resp=await route('/api/youtube',{action:'connect',clientId:'fixture.apps.googleusercontent.com',clientSecret:'fixture-secret'});const auth=new URL((await resp.json()).authorizationUrl);assert.equal(auth.hostname,'accounts.google.com');assert.equal(auth.searchParams.get('access_type'),'offline');assert.equal(auth.searchParams.get('redirect_uri'),origin+'/api/youtube/callback');assert.equal(auth.searchParams.get('code_challenge_method'),'S256');assert(!auth.href.includes('fixture-secret'));
resp=await route('/api/youtube/callback?state=incorrect&code=fixture');assert.equal(resp.status,303);assert.equal(tokens,0);
resp=await route('/api/youtube/callback?state='+auth.searchParams.get('state')+'&code=fixture');assert.equal(resp.status,303);assert.match(resp.headers.get('location'),/youtube=connected/);assert.equal(tokens,1);
const health=await(await route('/api/youtube')).json();assert.equal(health.status,'connected');assert.equal(health.channel.id,'UCfixture');assert(!JSON.stringify(health).includes('fixture-secret'));assert(!JSON.stringify(health).includes('fixture-refresh'));
const fileKey='media/'+randomUUID()+'.mp4';objects.set(fileKey,{size:4,body:new ReadableStream({start(c){c.enqueue(new Uint8Array([0,1,2,3]));c.close()}})});
const id=randomUUID(),at=new Date(Date.now()+3600000).toISOString(),payload={action:'schedule',id,title:'Test video',caption:'Test description',media:origin+'/'+fileKey,at,madeForKids:false};
assert.equal((await route('/api/youtube',payload)).status,400);assert.equal(uploads,0);
const confirmed={...payload,confirmation:'SCHEDULE_YOUTUBE_VIDEO'};resp=await route('/api/youtube',confirmed);assert.equal(resp.status,200);assert.equal((await resp.json()).post.status,'scheduled');assert.equal(metadata.status.privacyStatus,'private');assert.equal(metadata.status.publishAt,at);assert.equal(uploads,1);
assert.equal((await route('/api/youtube',confirmed)).status,200);assert.equal(uploads,1);
const nextAt=new Date(Date.now()+7200000).toISOString();
assert.equal((await route('/api/youtube',{action:'reschedule',id,at:new Date().toISOString()})).status,400);
resp=await route('/api/youtube',{action:'reschedule',id,at:nextAt});assert.equal(resp.status,200);assert.equal((await resp.json()).post.due,Date.parse(nextAt));assert.equal(metadata.status.publishAt,nextAt);assert.equal(uploads,1);
assert.equal((await route('/api/youtube',{action:'reschedule',id,at:nextAt},{...owner,Origin:'https://wrong.example'})).status,403);
assert.equal((await route('/api/youtube',{action:'delete',id})).status,200);
assert.equal((await(await route('/api/youtube')).json()).posts.length,0);assert.equal(uploads,1);
const rpc=async(name,args,headers=owner)=>(await (await route('/mcp',{jsonrpc:'2.0',id:1,method:'tools/call',params:{name,arguments:args}},headers)).json()).result;
const list=(await(await route('/mcp',{jsonrpc:'2.0',id:1,method:'tools/list'})).json()).result.tools;
assert(list.find(t=>t.name==='after_dark_schedule_post').inputSchema.properties.channel.enum.includes('youtube'));
const chatVideo={channel:'youtube',title:'Keep Building',caption:'Keep building',at,mediaUrl:origin+'/videos/keep-building.mp4',mediaKind:'video',madeForKids:false,requestKey:'chat-youtube-test'};
let chat=await rpc('after_dark_schedule_post',chatVideo);assert.equal(chat.isError,false);let saved=JSON.parse(chat.content[0].text).post;assert.equal(saved.status,'scheduled');assert.equal(uploads,2);
chat=await rpc('after_dark_schedule_post',chatVideo);assert.equal(chat.isError,false);assert.equal(uploads,2);
chat=await rpc('after_dark_list_posts',{channel:'youtube'});assert.equal(JSON.parse(chat.content[0].text).posts[0].videoId,'abcdefghijk');
chat=await rpc('after_dark_reschedule_youtube',{id:saved.id,at:nextAt});assert.equal(chat.isError,false);assert.equal(uploads,2);
chat=await rpc('after_dark_schedule_post',{...chatVideo,requestKey:'other',madeForKids:undefined});assert.equal(chat.isError,true);assert.equal(uploads,2);
chat=await rpc('after_dark_schedule_post',{...chatVideo,requestKey:'unauthorized'},{});assert.equal(chat.isError,true);assert.equal(uploads,2);
console.log('YouTube OAuth state, owner isolation, encrypted credentials, scheduled upload receipt, idempotency and local deletion passed');
