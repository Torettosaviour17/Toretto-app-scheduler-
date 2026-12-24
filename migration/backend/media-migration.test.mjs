import test from 'node:test';
import assert from 'node:assert/strict';
import {migrateImportedMedia} from './media-migration.mjs';

function fakeBucket(initial={}) {
  const state=new Map(Object.entries(initial).map(([key,value])=>[key,{value,revision:1}]));
  return {
    state,
    async list({prefix='',limit=20,cursor}={}) {
      const keys=[...state.keys()].filter(key=>key.startsWith(prefix)&&key>(cursor||'')).sort();
      const page=keys.slice(0,limit);
      return {objects:page.map(key=>({key,etag:String(state.get(key).revision)})),truncated:keys.length>limit,cursor:keys.length>limit?page.at(-1):undefined};
    },
    async get(key) {
      const row=state.get(key);if(!row)return null;
      const value=row.value;
      return {etag:String(row.revision),json:async()=>JSON.parse(Buffer.from(value).toString('utf8'))};
    },
    async head(key) {
      const row=state.get(key);if(!row)return null;
      const value=Buffer.isBuffer(row.value)?row.value:Buffer.from(row.value);
      return {etag:String(row.revision),size:value.length};
    },
    async put(key,value,options={}) {
      const old=state.get(key),onlyIf=options.onlyIf||{};
      if(onlyIf.etagDoesNotMatch==='*'&&old)return null;
      if(onlyIf.etagMatches!==undefined&&(!old||String(old.revision)!==String(onlyIf.etagMatches)))return null;
      const revision=(old?.revision||0)+1;
      state.set(key,{value:Buffer.isBuffer(value)||value instanceof Uint8Array?Buffer.from(value):String(value),revision,httpMetadata:options.httpMetadata});
      return {etag:String(revision)};
    }
  };
}

const postKey='migration/imported-posts/facebook/post-1';
const oldUrl='https://toretto-post-desk.cloudlesspoppy8.chatgpt.site/media/example.jpg';
const jpeg=Buffer.from([255,216,255,217]);

test('media migration dry run plans without changing the archive',async()=>{
  const bucket=fakeBucket({[postKey]:JSON.stringify({id:'post-1',media:oldUrl,caption:'kept'})});
  const result=await migrateImportedMedia(bucket,{publicOrigin:'https://api.example',fetchImpl:async()=>new Response(jpeg,{headers:{'content-type':'image/jpeg'}})});
  assert.equal(result.dryRun,true);
  assert.equal(result.planned,1);
  assert.equal(result.migrated,0);
  assert.equal(bucket.state.get(postKey).revision,1);
  assert.equal(bucket.state.size,1);
});

test('media migration stores bytes and conditionally rewrites the post URL',async()=>{
  const bucket=fakeBucket({[postKey]:JSON.stringify({id:'post-1',media:oldUrl,caption:'kept'})});
  const result=await migrateImportedMedia(bucket,{apply:true,publicOrigin:'https://api.example',fetchImpl:async(url,options)=>{
    assert.equal(url,oldUrl);assert.equal(options.redirect,'error');
    return new Response(jpeg,{headers:{'content-type':'image/jpeg'}});
  }});
  assert.equal(result.migrated,1);
  assert.equal(result.stored,1);
  const post=JSON.parse(bucket.state.get(postKey).value);
  assert.match(post.media,/^https:\/\/api\.example\/media\/[a-f0-9]{64}\.jpg$/);
  assert.deepEqual([...bucket.state.get(post.media.replace('https://api.example/','')).value], [...jpeg]);
});

test('media migration leaves external media URLs untouched',async()=>{
  const bucket=fakeBucket({[postKey]:JSON.stringify({id:'post-1',media:'https://images.unsplash.com/photo-example'})});
  let called=false;
  const result=await migrateImportedMedia(bucket,{apply:true,publicOrigin:'https://api.example',fetchImpl:async()=>{called=true;throw Error('unexpected');}});
  assert.equal(result.external,1);
  assert.equal(result.migrated,0);
  assert.equal(called,false);
});

test('media migration rejects unsupported source content without rewriting',async()=>{
  const bucket=fakeBucket({[postKey]:JSON.stringify({id:'post-1',media:oldUrl})});
  const result=await migrateImportedMedia(bucket,{apply:true,publicOrigin:'https://api.example',fetchImpl:async()=>new Response('nope',{headers:{'content-type':'text/html'}})});
  assert.equal(result.migrated,0);
  assert.equal(result.failed[0].reason,'unsupported_media_type');
  assert.equal(JSON.parse(bucket.state.get(postKey).value).media,oldUrl);
});
