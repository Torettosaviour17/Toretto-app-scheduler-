import {createHash} from 'node:crypto';
import {extname} from 'node:path';

const SOURCE_HOST = 'toretto-post-desk.cloudlesspoppy8.chatgpt.site';
const MIME_BY_EXT = Object.freeze({
  '.jpg':'image/jpeg','.jpeg':'image/jpeg','.png':'image/png','.webp':'image/webp','.gif':'image/gif',
  '.mp4':'video/mp4','.mov':'video/quicktime','.m4v':'video/x-m4v'
});
const EXT_BY_MIME = Object.freeze(Object.fromEntries(Object.entries(MIME_BY_EXT).map(([ext,mime])=>[mime,ext])));

function sourceMediaUrl(value) {
  if(typeof value!=='string'||!value)return null;
  let url;
  try{url=new URL(value);}catch{return null;}
  if(url.protocol!=='https:'||url.hostname!==SOURCE_HOST||url.port||url.username||url.password||url.hash)return null;
  if(!/^\/media\/[a-z0-9-]+\.(?:jpe?g|png|webp|gif|mp4|mov|m4v)$/i.test(url.pathname))return null;
  return url;
}

async function readBounded(response,maxBytes) {
  const declared=Number(response.headers.get('content-length'));
  if(Number.isFinite(declared)&&declared>maxBytes)throw Error('media_too_large');
  if(!response.body)throw Error('media_body_missing');
  const reader=response.body.getReader(),chunks=[];
  let size=0;
  try{
    for(;;){
      const {done,value}=await reader.read();
      if(done)break;
      size+=value.byteLength;
      if(size>maxBytes){await reader.cancel().catch(()=>{});throw Error('media_too_large');}
      chunks.push(Buffer.from(value));
    }
  }finally{await reader.cancel().catch(()=>{});}
  return Buffer.concat(chunks,size);
}

function mediaType(response,url) {
  const ext=extname(url.pathname).toLowerCase();
  const expected=MIME_BY_EXT[ext];
  const header=(response.headers.get('content-type')||'').split(';')[0].trim().toLowerCase();
  const type=header&&header!=='application/octet-stream'?header:expected;
  if(!type||!EXT_BY_MIME[type]||expected&&expected!==type)throw Error('unsupported_media_type');
  return {type,ext:expected?ext:EXT_BY_MIME[type]};
}

/**
 * Copy media referenced by imported post records from the old public media
 * endpoint into the new bucket, then conditionally rewrite the post URL.
 * The operation is paginated, idempotent, and never deletes or mutates source files.
 */
export async function migrateImportedMedia(bucket,{
  apply=false,
  cursor,
  limit=20,
  publicOrigin,
  fetchImpl=globalThis.fetch,
  maxBytes=40*1024*1024
}={}) {
  if(!bucket||typeof bucket.list!=='function'||typeof bucket.get!=='function'||typeof bucket.put!=='function'||typeof bucket.head!=='function')
    throw new TypeError('A readable and writable bucket is required');
  const origin=new URL(publicOrigin||'https://after-dark-api-staging-oixd.onrender.com');
  if(origin.protocol!=='https:'||origin.username||origin.password||origin.search||origin.hash)throw new TypeError('A trusted HTTPS public API origin is required');
  const pageSize=Math.min(50,Math.max(1,Number(limit)||20));
  const page=await bucket.list({prefix:'migration/imported-posts/',limit:pageSize,cursor});
  const report={dryRun:!apply,scanned:0,planned:0,migrated:0,stored:0,alreadyStored:0,alreadyMigrated:0,external:0,failed:[],nextCursor:page.truncated?page.cursor:null};
  for(const entry of page.objects||[]){
    report.scanned++;
    try{
      const postObject=await bucket.get(entry.key);
      if(!postObject)throw Error('post_record_missing');
      const post=await postObject.json();
      if(!post||typeof post!=='object'||Array.isArray(post)||typeof post.media!=='string'||!post.media)continue;
      if(post.media.startsWith(origin.origin+'/media/')){report.alreadyMigrated++;continue;}
      const source=sourceMediaUrl(post.media);
      if(!source){report.external++;continue;}
      const response=await fetchImpl(source.href,{redirect:'error',signal:AbortSignal.timeout(15000)});
      if(!response.ok)throw Error('source_fetch_failed');
      const {type,ext}=mediaType(response,source);
      const bytes=await readBounded(response,maxBytes);
      if(!bytes.length)throw Error('empty_media');
      const digest=createHash('sha256').update(bytes).digest('hex');
      const objectKey='media/'+digest+ext;
      const nextUrl=origin.origin+'/'+objectKey;
      if(!apply){report.planned++;continue;}
      const stored=await bucket.put(objectKey,bytes,{onlyIf:{etagDoesNotMatch:'*'},httpMetadata:{contentType:type}});
      if(stored)report.stored++;
      else{
        const existing=await bucket.head(objectKey);
        if(!existing||existing.size!==bytes.length)throw Error('media_store_conflict');
        report.alreadyStored++;
      }
      const updated={...post,media:nextUrl};
      const written=await bucket.put(entry.key,JSON.stringify(updated),{onlyIf:{etagMatches:postObject.etag}});
      if(!written)throw Error('post_record_conflict');
      report.migrated++;
    }catch(error){
      report.failed.push({key:entry.key,reason:/^[a-z_]+$/.test(error.message||'')?error.message:'media_migration_failed'});
    }
  }
  return report;
}
