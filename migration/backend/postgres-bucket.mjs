import {Buffer} from 'node:buffer';

// Adapter for the existing worker's BUCKET API. Uses a dedicated PostgreSQL
// connection supplied by the migration environment, never the live Sites bucket.
// Database client must expose query(sql, parameters).
// Keep existing text records readable without rewriting the database.
const BINARY_PREFIX = 'after-dark-bucket-binary-v1:';

function binaryMetadata(payload) {
  if (!payload.startsWith(BINARY_PREFIX)) return null;
  const end = payload.indexOf('\n', BINARY_PREFIX.length);
  if (end === -1) throw new Error('Invalid binary bucket record');
  return {...JSON.parse(payload.slice(BINARY_PREFIX.length,end)), offset:end+1};
}

export function postgresBucket(db) {
  if (!db || typeof db.query !== 'function') throw new TypeError('Database query client required');
  return {
    async get(key, options={}) {
      const {rows}=await db.query('select payload,revision from after_dark.objects where key=$1',[key]);
      const row=rows[0];
      if(!row)return null;
      const metadata=binaryMetadata(row.payload);
      const full=metadata ? Buffer.from(row.payload.slice(metadata.offset),'base64') : Buffer.from(row.payload);
      if(metadata && full.length!==metadata.size)throw new Error('Corrupt binary bucket record');
      const range=options.range;
      const body=range ? full.subarray(range.offset,range.offset+range.length) : full;
      return {
        etag:String(row.revision),
        body,
        size:full.length,
        httpMetadata:metadata?.httpMetadata,
        text:async()=>body.toString('utf8'),
        json:async()=>JSON.parse(body.toString('utf8')),
        arrayBuffer:async()=>Uint8Array.from(body).buffer
      };
    },
    async head(key) {
      const {rows}=await db.query("select revision, split_part(payload, chr(10), 1) as header, octet_length(payload) as bytes from after_dark.objects where key=$1",[key]);
      const row=rows[0];
      if(!row)return null;
      const metadata=row.header?.startsWith(BINARY_PREFIX)?binaryMetadata(row.header+'\n'):null;
      return {etag:String(row.revision),...(row.bytes==null?{}:{size:metadata?.size??row.bytes}),...(metadata?{httpMetadata:metadata.httpMetadata}:{})};
    },
    async put(key,value,options={}) {
      const binary=value instanceof Uint8Array||value instanceof ArrayBuffer;
      const bytes=binary?Buffer.from(value):null;
      const text=bytes
        ? BINARY_PREFIX+JSON.stringify({size:bytes.length,httpMetadata:options.httpMetadata})+'\n'+bytes.toString('base64')
        : typeof value==='string'?value:JSON.stringify(value);
      const onlyIf=options.onlyIf||{};
      const expected=onlyIf.etagMatches===undefined?null:Number(onlyIf.etagMatches);
      if(expected!==null&&(!Number.isSafeInteger(expected)||expected<1))return null;
      const mustNotExist=onlyIf.etagDoesNotMatch==='*';
      const {rows}=await db.query('select after_dark.compare_and_put($1,$2,$3,$4) as revision',[key,text,expected,mustNotExist]);
      const revision=rows[0]?.revision;
      return revision==null?null:{etag:String(revision)};
    },
    async delete(key) {await db.query('delete from after_dark.objects where key=$1',[key]);},
    async list({prefix='',limit=1000,cursor}={}) {
      const size=Math.min(Math.max(1,Number(limit)||1000),1000);
      const {rows}=await db.query('select key,revision from after_dark.objects where left(key,length($1))=$1 and key > $2 order by key limit $3',[prefix,cursor||'',size+1]);
      const page=rows.slice(0,size),truncated=rows.length>size;
      return {objects:page.map(r=>({key:r.key,etag:String(r.revision)})),truncated,cursor:truncated?page.at(-1).key:undefined};
    }
  };
}
