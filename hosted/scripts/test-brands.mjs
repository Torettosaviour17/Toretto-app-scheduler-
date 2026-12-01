import assert from 'node:assert/strict';
import fs from 'node:fs';
import worker from '../dist/server/index.js';
const origin='https://toretto-post-desk.cloudlesspoppy8.chatgpt.site';
const ids=['facebook','instagram','whatsapp','tiktok','youtube','x','meta-ads','google-ads'];
for(const id of ids){const response=await worker.fetch(new Request(origin+'/brand/'+id+'.svg'),{});assert.equal(response.status,200);assert.equal(response.headers.get('Content-Type'),'image/svg+xml');const svg=await response.text();assert(svg.startsWith('<svg'));assert(svg.includes('<path'));assert(!svg.includes('<script'));if(id==='facebook')assert(svg.includes('#1877f2'));if(id==='instagram')assert(svg.includes('ig-brand'));if(id==='google-ads')assert(svg.includes('#fbbc04'));}
const owner=fs.readFileSync('owner.html','utf8');assert(owner.includes('id="selected-platform-name"'));for(const id of ids)assert(owner.includes('data-platform="'+id+'"'));assert(!owner.includes('>▦</summary>'));assert(!owner.includes('<span class="fb">f</span>'));
console.log('Eight branded SVG endpoints, platform selector and Facebook icon replacement passed');
