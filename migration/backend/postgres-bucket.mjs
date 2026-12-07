// Adapter for the existing worker's BUCKET API. Uses a dedicated PostgreSQL
// connection supplied by the migration environment, never the live Sites bucket.
// Database client must expose query(sql, parameters).
export function postgresBucket(db) {
  if (!db || typeof db.query !== 'function') throw new TypeError('Database query client required');
  return {
    async get(key) {
      const {rows}=await db.query('select payload,revision from after_dark.objects where key=$1',[key]);
      const row=rows[0];
      if(!row)return null;
      return {
        etag:String(row.revision),
        text:async()=>row.payload,
        json:async()=>JSON.parse(row.payload),
        arrayBuffer:async()=>new TextEncoder().encode(row.payload).buffer
      };
    },
    async head(key) {
      const {rows}=await db.query('select revision from after_dark.objects where key=$1',[key]);
      return rows[0]?{etag:String(rows[0].revision)}:null;
    },
    async put(key,value,options={}) {
      const text=typeof value==='string'?value:value instanceof Uint8Array?new TextDecoder().decode(value):value instanceof ArrayBuffer?new TextDecoder().decode(new Uint8Array(value)):JSON.stringify(value);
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
