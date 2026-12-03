import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const html=fs.readFileSync(new URL('../owner.html',import.meta.url),'utf8');
const script=html.match(/<script>([\s\S]*?)<\/script>/g).find(s=>s.includes('youtubeQueueGroups')).slice(8,-9);
new vm.Script(script);
const source=script.slice(script.indexOf('function youtubeQueueGroups('),script.indexOf('async function loadYoutube('));
const context=vm.createContext({Date,local:d=>new Date(d.getTime()+3600000).toISOString().slice(0,16)});
vm.runInContext(source,context);
const now=Date.parse('2026-12-03T00:00:00Z');
const rows=[
 {id:'late',due:Date.parse('2026-12-03T22:59:00Z'),status:'scheduled'},
 {id:'midnight',due:Date.parse('2026-12-03T23:00:00Z'),status:'scheduled'},
 {id:'early',due:Date.parse('2026-12-03T02:00:00Z'),status:'scheduled'},
 {id:'published',due:Date.parse('2026-12-02T23:00:00Z'),status:'published'},
 {id:'review',due:Date.parse('2026-12-03T08:00:00Z'),status:'review'},
 {id:'expired',due:Date.parse('2026-12-02T20:00:00Z'),status:'scheduled'},
 {id:'hidden',due:now,status:'dismissed'}
];
const group=(filter)=>context.youtubeQueueGroups(rows,filter,now);
assert.deepEqual([...group('scheduled').keys()],['2026-12-03','2026-12-04']);
assert.deepEqual(Array.from(group('scheduled').get('2026-12-03'),x=>x.id),['early','late']);
assert.equal(group('scheduled').get('2026-12-04')[0].id,'midnight');
assert.deepEqual([...group('review').values()].flat().map(x=>x.id),['review','expired']);
assert.equal(group('published').get('2026-12-03')[0].id,'published');
assert.equal(group('draft').size,0);
assert(![...group('all').values()].flat().some(x=>x.id==='hidden'));
assert.match(script,/platformFormDate\?platformFormDate\+'T'\+defaultTime/);
console.log('YouTube queue date grouping, chronological schedule, WAT midnight, status filters and calendar selection passed');
