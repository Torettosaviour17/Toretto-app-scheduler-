import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import worker from '../dist/server/index.js';
const read=path=>fs.readFileSync(new URL('../'+path,import.meta.url),'utf8');
class Node{
 constructor(tag){this.tagName=tag.toUpperCase();this.children=[];this.isConnected=true;this.attributes={};}
 append(...nodes){this.children.push(...nodes)}
 setAttribute(k,v){this.attributes[k]=v} focus(){this.focused=true}
 showModal(){this.open=true} close(){this.open=false;this.onclose?.()}
 remove(){this.isConnected=false}
}
const previous=new Node('button'),body=new Node('body'),document={body,activeElement:previous,createElement:tag=>new Node(tag)},window={};
vm.runInNewContext(read('assets/action-dialog.js'),{window,document});
const pending=window.afterDarkDialog.confirm('Delete this draft?'),dialog=body.children.at(-1);
assert(dialog.open);assert.equal(dialog.attributes['aria-labelledby'],'ad-dialog-title');
assert.equal(dialog.children[2].children[1].textContent,'Delete');assert(dialog.children[2].children[0].focused);
dialog.children[2].children[0].onclick();assert.equal(await pending,false);assert(previous.focused);
const next=window.afterDarkDialog.confirm('Disconnect YouTube?');body.children.at(-1).children[2].children[1].onclick();assert.equal(await next,true);
const escape=window.afterDarkDialog.confirm('Schedule this video?');body.children.at(-1).oncancel({preventDefault(){}});assert.equal(await escape,false);
const alert=window.afterDarkDialog.alert('Unable to load');assert.equal(body.children.at(-1).children[2].children.length,1);body.children.at(-1).children[2].children[0].onclick();await alert;
for(const path of ['owner.html','customer/components/Platforms.jsx','assets/connection-settings.js'])assert(!/(?<![\w.])(?:confirm|alert|prompt)\s*\(/.test(read(path)),path+' contains browser popup');
const origin='https://toretto-post-desk.cloudlesspoppy8.chatgpt.site';
for(const name of ['action-dialog.js','action-dialog.css']){const response=await worker.fetch(new Request(origin+'/'+name),{});assert.equal(response.status,200);assert((await response.text()).length>100)}
const welcome=await worker.fetch(new Request(origin+'/welcome'),{});const page=await welcome.text();assert(page.includes('/action-dialog.js'));assert(page.includes('/action-dialog.css'));
console.log('Themed confirmations, cancel/escape safety, alert dismissal, focus restoration and all dashboard entry points passed');
