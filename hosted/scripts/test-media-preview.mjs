import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import worker from '../dist/server/index.js';
const html=fs.readFileSync(new URL('../owner.html',import.meta.url),'utf8');
const source=html.slice(html.indexOf('function postElement('),html.indexOf('function renderQueuePost('));
const origin='https://toretto-post-desk.cloudlesspoppy8.chatgpt.site';
const nodes=new Map();
class Node{
 constructor(tag){this.tagName=tag.toUpperCase();this.children=[];this.isConnected=true;this.attributes={};}
 setAttribute(k,v){this.attributes[k]=v;} removeAttribute(k){delete this[k];}
 append(...n){this.children.push(...n);for(const item of n)if(item.id)nodes.set(item.id,item);}
 replaceChildren(...n){this.children=[];this.append(...n);} focus(){this.focused=true;}
 showModal(){this.open=true;} close(){this.open=false;this.onclose?.();}
 pause(){this.paused=true;} load(){this.loaded=true;}
}
const document={createElement:t=>new Node(t),body:new Node('body')};
const context=vm.createContext({URL,location:{origin},document,el:id=>nodes.get(id),format:()=> '03 Dec, 07:30 am'});
vm.runInContext(source,context);
const photo=context.queueMediaThumbnail({media:'https://images.example.com/p.jpg',mediaKind:'image'},'Facebook');
assert.equal(photo.tagName,'BUTTON');assert.equal(photo.attributes['aria-label'],'View image preview');
photo.onclick();let dialog=nodes.get('queue-media-dialog');assert(dialog.open);assert.equal(dialog.children[1].children[0].tagName,'IMG');dialog.children[0].children[1].onclick();assert(photo.focused);
const video=context.queueMediaThumbnail({media:origin+'/videos/keep-building.mp4',mediaKind:'video',videoId:'IQ2ojpKod54',channel:'youtube'},'YouTube');
assert.equal(video.attributes['aria-label'],'Play video preview');video.onclick();assert(dialog.open);
let player=dialog.children[1].children[0];assert.equal(player.tagName,'VIDEO');assert.equal(player.controls,true);assert.equal(player.playsInline,true);dialog.close();assert(player.paused);assert(video.focused);
const noMedia=context.queueMediaThumbnail({media:'javascript:alert(1)'},'Facebook');assert.equal(noMedia.tagName,'SPAN');
const mediaPath='/media/00000000-0000-0000-0000-000000000000.mp4',bytes=new Uint8Array([0,1,2,3,4,5,6,7]);
const env={BUCKET:{head:async()=>({size:bytes.length}),get:async(k,options)=>{const range=options?.range;return {body:range?bytes.slice(range.offset,range.offset+range.length):bytes,size:bytes.length,httpMetadata:{contentType:'video/mp4'}}}}};
let response=await worker.fetch(new Request(origin+mediaPath,{headers:{Range:'bytes=2-4'}}),env);assert.equal(response.status,206);assert.equal(response.headers.get('Content-Range'),'bytes 2-4/8');assert.deepEqual([...new Uint8Array(await response.arrayBuffer())],[2,3,4]);
response=await worker.fetch(new Request(origin+mediaPath,{headers:{Range:'bytes=-2'}}),env);assert.deepEqual([...new Uint8Array(await response.arrayBuffer())],[6,7]);
response=await worker.fetch(new Request(origin+mediaPath,{headers:{Range:'bytes=99-'}}),env);assert.equal(response.status,416);
response=await worker.fetch(new Request(origin+mediaPath,{method:'HEAD'}),env);assert.equal(response.headers.get('Content-Length'),'8');
response=await worker.fetch(new Request(origin+'/videos/keep-building.mp4',{headers:{Range:'bytes=0-7'}}),{});assert.equal(response.status,206);assert.equal((await response.arrayBuffer()).byteLength,8);
console.log('Photo/video popup, controls, close and focus, invalid source handling and mobile MP4 range playback passed');
