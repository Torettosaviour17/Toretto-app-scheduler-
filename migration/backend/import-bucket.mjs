// One-way, idempotent import of an authorized export of the original Sites BUCKET.
// Does not connect to the Sites bucket: an export must be provided by its owner.
// Usage: node migration/backend/import-bucket.mjs ./bucket-export.json --dry-run
//        node migration/backend/import-bucket.mjs ./bucket-export.json --apply
// Export format: {"objects":[{"key":"...","value":"..."}]}
// value may be any JSON value or a string. Existing keys are NEVER overwritten.
import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import pg from 'pg';
const [file,mode]=process.argv.slice(2);
if(!file||!['--dry-run','--apply'].includes(mode))throw Error('Usage: import-bucket.mjs <export.json> --dry-run|--apply');
const raw=await readFile(file,'utf8');
const parsed=JSON.parse(raw);
if(!Array.isArray(parsed.objects))throw Error('Expected {"objects":[...]}');
const seen=new Set();
const records=parsed.objects.map((o,i)=>{
 if(!o||typeof o.key!=='string'||!o.key||o.key.length>1024||!Object.hasOwn(o,'value'))throw Error('Invalid object at index '+i);
 if(seen.has(o.key))throw Error('Duplicate export key: '+o.key);
 seen.add(o.key);
 const value=typeof o.value==='string'?o.value:JSON.stringify(o.value);
 if(Buffer.byteLength(value)>5_000_000)throw Error('Oversized value at index '+i);
 return {key:o.key,value,sha256:createHash('sha256').update(value).digest('hex')};
});
console.log(JSON.stringify({mode,count:records.length,exportSha256:createHash('sha256').update(raw).digest('hex')}));
if(mode==='--dry-run')process.exit(0);
if(!process.env.DATABASE_URL||!process.env.SUPABASE_DB_CA_CERT)throw Error('DATABASE_URL and SUPABASE_DB_CA_CERT required');
const db=new pg.Client({connectionString:process.env.DATABASE_URL,ssl:{rejectUnauthorized:true,ca:process.env.SUPABASE_DB_CA_CERT.replace(/\\n/g,'\n')}});
await db.connect();
let inserted=0,alreadyPresent=0,conflicts=0;
try{
 await db.query('BEGIN');
 for(const r of records){
  const {rows}=await db.query('select payload from after_dark.objects where key=$1 for update',[r.key]);
  if(rows.length){
   if(rows[0].payload===r.value)alreadyPresent++;
   else {conflicts++;console.error('Existing different value; refusing overwrite:',r.key);}
   continue;
  }
  const result=await db.query('select after_dark.compare_and_put($1,$2,$3,$4) as revision',[r.key,r.value,null,true]);
  if(result.rows[0]?.revision==null)throw Error('Concurrent write conflict at '+r.key);
  inserted++;
 }
 if(conflicts)throw Error(conflicts+' conflicting existing keys; rolled back entire import');
 await db.query('COMMIT');
 console.log(JSON.stringify({inserted,alreadyPresent,conflicts,verified:true}));
}catch(error){await db.query('ROLLBACK');throw error}finally{await db.end()}
