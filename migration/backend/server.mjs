import http from 'node:http';
import {randomUUID} from 'node:crypto';
import {postgresBucket} from './postgres-bucket.mjs';
import {socialConnections} from './social-connect.mjs';
import {migrateImportedMedia} from './media-migration.mjs';

let database;
let lastStorageFailure = 'not_checked';
async function storageCheck(){
  if(!process.env.DATABASE_URL){lastStorageFailure='database_url_missing';return false;}
  if(!/^postgres(ql)?:\/\//i.test(process.env.DATABASE_URL)){lastStorageFailure='database_url_invalid';return false;}
  try {
    if(!database){const {default:pg}=await import('pg');database=new pg.Pool({connectionString:process.env.DATABASE_URL,max:4,connectionTimeoutMillis:3000,ssl:{rejectUnauthorized:true,...(process.env.SUPABASE_DB_CA_CERT?{ca:process.env.SUPABASE_DB_CA_CERT.replace(/\\n/g,'\n')}: {})}});}
    const {rows}=await database.query("select to_regclass('after_dark.objects') is not null as objects_ready, to_regclass('after_dark.account_roles') is not null as roles_ready, to_regprocedure('after_dark.compare_and_put(text,text,bigint,boolean)') is not null as writer_ready");
    const ready=rows[0]?.objects_ready===true&&rows[0]?.roles_ready===true&&rows[0]?.writer_ready===true;
    lastStorageFailure=ready?null:'schema_missing';
    return ready;
  } catch(error){lastStorageFailure=error.code==='ENOTFOUND'?'database_host_unreachable':error.code==='28P01'?'database_credentials_rejected':error.code==='SELF_SIGNED_CERT_IN_CHAIN'||error.code==='UNABLE_TO_VERIFY_LEAF_SIGNATURE'?'database_tls_untrusted':'database_connection_failed';
    console.error('Storage readiness check failed:',error.code||error.name);return false;}
}
export async function storageBucket(){if(!await storageCheck())throw new Error('Database not ready');return postgresBucket(database);}


const port = Number(process.env.PORT || 10000);
const started = new Date().toISOString();
const productionOrigin='https://afterdark-virid-seven.vercel.app';
const allowedOrigins = [...new Set([productionOrigin,...(process.env.FRONTEND_ORIGINS || '').split(',').map(s=>s.trim()).filter(Boolean),'https://afterdark-git-migration-vercel-render-torettos-projects.vercel.app'])];
const supabaseUrl=process.env.SUPABASE_URL?.replace(/\/$/,'');
const supabaseKey=process.env.SUPABASE_PUBLISHABLE_KEY;
async function authenticatedIdentity(req){
 const token=/^Bearer (\S+)$/i.exec(req.headers.authorization||'')?.[1];
 if(!token||!supabaseUrl||!supabaseKey)return null;
 const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),5000);
 try{
  const response=await fetch(supabaseUrl+'/auth/v1/user',{headers:{authorization:'Bearer '+token,apikey:supabaseKey},signal:controller.signal});
  if(!response.ok)return null;
  const user=await response.json();
  return /^[0-9a-f-]{36}$/i.test(user.id||'')?{id:user.id,email:user.email||null}:null;
 }catch{return null}finally{clearTimeout(timer)}
}
async function identityRole(id){
 if(!await storageCheck())return 'user';
 try{
  const {rows}=await database.query('select role from after_dark.account_roles where user_id=$1 limit 1',[id]);
  return rows[0]?.role==='admin'?'admin':rows[0]?.role==='supervisor'?'supervisor':'user';
 }catch{return 'user'}
}
const capabilities = () => Object.freeze({authentication:Boolean(supabaseUrl&&supabaseKey),database:false,mediaMigration:true,mediaServing:true,facebook:false,instagram:false,x:false,youtube:false,scheduler:false});
const deploymentRevision=process.env.RENDER_GIT_COMMIT||process.env.AFTER_DARK_STAGING_REVISION||null;
function parseByteRange(value,size){
  if(!value)return null;
  const match=/^bytes=(\d*)-(\d*)$/.exec(value.trim());
  if(!match||(!match[1]&&!match[2]))return false;
  let start,end;
  if(!match[1]){
    const suffix=Number(match[2]);
    if(!Number.isSafeInteger(suffix)||suffix<=0)return false;
    start=Math.max(0,size-suffix);end=size-1;
  }else{
    start=Number(match[1]);end=match[2]?Number(match[2]):size-1;
  }
  if(!Number.isSafeInteger(start)||!Number.isSafeInteger(end)||start<0||end<start||start>=size)return false;
  end=Math.min(end,size-1);
  return {offset:start,length:end-start+1,start,end};
}
const json = (res,status,data,origin) => {
  const headers = {'x-after-dark-revision':deploymentRevision||'unknown','content-type':'application/json; charset=utf-8','cache-control':'no-store','x-content-type-options':'nosniff','x-frame-options':'DENY','referrer-policy':'no-referrer','vary':'Origin'};
  if(origin && allowedOrigins.includes(origin)) {headers['access-control-allow-origin']=origin;headers['access-control-allow-methods']='GET, HEAD, POST, OPTIONS';headers['access-control-allow-headers']='Content-Type, Authorization, Range';}
  res.writeHead(status,headers);res.end(JSON.stringify(data));
};
const server = http.createServer(async (req,res)=>{
  const origin = req.headers.origin || '';
  const id = randomUUID();
  let path;
  try {path = new URL(req.url,'http://localhost').pathname;} catch {return json(res,400,{error:'invalid_url',requestId:id},origin);}
  if(req.method==='OPTIONS') return json(res,allowedOrigins.includes(origin)?204:403,{},origin);
  if(path.startsWith('/media/')&&(req.method==='GET'||req.method==='HEAD')){
    const match=/^\/media\/([a-f0-9]{64}\.(?:jpe?g|png|webp|gif|mp4|mov|m4v))$/i.exec(path);
    if(!match)return json(res,404,{error:'media_not_found',requestId:id},origin);
    try{
      const bucket=await storageBucket(),key='media/'+match[1];
      const metadata=await bucket.head(key);
      if(!metadata)return json(res,404,{error:'media_not_found',requestId:id},origin);
      const size=Number(metadata.size)||0;
      const range=req.method==='GET'?parseByteRange(req.headers.range,size):null;
      if(range===false){
        const headers={'Content-Range':`bytes */${size}`,'Accept-Ranges':'bytes','Cache-Control':'public,max-age=31536000,immutable'};
        res.writeHead(416,headers);return res.end();
      }
      const file=req.method==='HEAD'?null:await bucket.get(key,range?{range:{offset:range.offset,length:range.length}}:undefined);
      if(req.method==='GET'&&!file)return json(res,404,{error:'media_not_found',requestId:id},origin);
      const length=range?range.length:size;
      const headers={
        'Content-Type':metadata.httpMetadata?.contentType||'application/octet-stream',
        'Content-Length':String(length),
        'Accept-Ranges':'bytes',
        'Cache-Control':'public,max-age=31536000,immutable',
        'X-Content-Type-Options':'nosniff',
        'ETag':`"${metadata.etag}"`,
        'Vary':'Origin'
      };
      if(range)headers['Content-Range']=`bytes ${range.start}-${range.end}/${size}`;
      if(origin&&allowedOrigins.includes(origin))headers['Access-Control-Allow-Origin']=origin;
      res.writeHead(range?206:200,headers);
      return res.end(req.method==='HEAD'?undefined:Buffer.from(await file.arrayBuffer()));
    }catch(error){
      console.error('Media read failed:',error.code||error.message||error);
      return json(res,503,{error:'media_storage_unavailable',requestId:id},origin);
    }
  }
  if(path.startsWith('/media/'))return json(res,405,{error:'method_not_allowed',requestId:id},origin);
  if(req.method==='GET' && (path==='/health'||path==='/api/v1/health')) return json(res,200,{status:'ok',service:'after-dark-api-staging',started,revision:deploymentRevision,requestId:id},origin);
  if(req.method==='GET' && (path==='/ready'||path==='/api/v1/ready')) {const storage=await storageCheck();return json(res,storage?200:503,{status:storage?'storage_ready':'migration_pending',storageConnected:storage,storageIssue:storage?null:lastStorageFailure,revision:deploymentRevision,capabilities:{...capabilities(),database:storage},requestId:id},origin);}
  if(req.method==='GET' && path==='/api/v1/capabilities') {const storage=await storageCheck();return json(res,200,{service:'after-dark-api-staging',capabilities:{...capabilities(),database:storage},readOnly:true,requestId:id},origin);}
  if(req.method==='GET'&&path==='/api/v1/me'){
    const identity=await authenticatedIdentity(req);
    if(!identity)return json(res,401,{error:'authentication_required',requestId:id},origin);
    const storage=await storageCheck();
    return json(res,200,{user:identity,role:await identityRole(identity.id),storageConnected:storage,publishingEnabled:false,requestId:id},origin);
  }
  // Administrative reconciliation inventory, never a publishing queue.
  if(req.method==='GET'&&path==='/api/v1/admin/migration'){
    const identity=await authenticatedIdentity(req);
    if(!identity)return json(res,401,{error:'authentication_required',requestId:id},origin);
    if(await identityRole(identity.id)!=='admin')return json(res,403,{error:'admin_required',requestId:id},origin);
    try{
      const {rows}=await database.query("select split_part(key,'/',3) as channel,count(*)::int as count from after_dark.objects where key like 'migration/imported-posts/%' and split_part(key,'/',3) in ('facebook','instagram','youtube') group by 1 order by 1");
      const archive=Object.fromEntries(['facebook','instagram','youtube'].map(channel=>[channel,rows.find(row=>row.channel===channel)?.count||0]));
      return json(res,200,{archive,total:Object.values(archive).reduce((a,b)=>a+b,0),publishingEnabled:false,cutoverEnabled:false,requestId:id},origin);
    }catch{return json(res,503,{error:'inventory_unavailable',requestId:id},origin);}
  }
  if(req.method==='POST'&&path==='/api/v1/admin/migrate-media'){
    const identity=await authenticatedIdentity(req);
    if(!identity)return json(res,401,{error:'authentication_required',requestId:id},origin);
    if(await identityRole(identity.id)!=='admin')return json(res,403,{error:'admin_required',requestId:id},origin);
    const chunks=[];let bytes=0;
    try{
      for await(const chunk of req){bytes+=chunk.length;if(bytes>16384)return json(res,413,{error:'request_too_large',requestId:id},origin);chunks.push(chunk);}
      const input=JSON.parse(Buffer.concat(chunks).toString('utf8'));
      if(input.cursor!==undefined&&(typeof input.cursor!=='string'||input.cursor.length>1024))return json(res,400,{error:'invalid_cursor',requestId:id},origin);
      const result=await migrateImportedMedia(await storageBucket(),{
        apply:input.apply===true,
        cursor:input.cursor,
        limit:input.limit,
        publicOrigin:process.env.PUBLIC_API_ORIGIN||'https://after-dark-api-staging-oixd.onrender.com'
      });
      return json(res,200,{...result,publishingEnabled:false,requestId:id},origin);
    }catch(error){
      console.error('Media migration batch failed:',error.message||error);
      return json(res,503,{error:'media_migration_unavailable',requestId:id},origin);
    }
  }
  // Fresh provider authorization; no existing production credentials are accessed.
  const callbackMatch=/^\/api\/v1\/social\/callback\/(meta|youtube)$/.exec(path);
  if(req.method==='GET'&&callbackMatch){
    try{
      const params=new URL(req.url,'http://localhost').searchParams;
      const social=socialConnections({bucket:await storageBucket()});
      await social.complete(callbackMatch[1],params.get('state'),params.get('code'));
      if(req.headers.accept?.includes('text/html')){res.writeHead(303,{Location:productionOrigin+'/auth/social-complete?provider='+callbackMatch[1], 'Cache-Control':'no-store','Referrer-Policy':'no-referrer'});return res.end();}
      return json(res,200,{message:'Account verified in staging. Return to After Dark and refresh connections. Publishing remains disabled.'},origin);
    }catch(error){
      const messages={invalid_client:'The OAuth client configuration was rejected; check the client ID and secret in Render.',invalid_grant:'The authorization code expired or was rejected. Start a new connection.',redirect_uri_mismatch:'Check the registered callback URL in Google or Meta.',invalid_scope:'The requested permissions are not enabled for this application.',access_denied:'Authorization was declined.',unauthorized_client:'This OAuth client is not permitted to use the requested flow.',offline_consent_required:'Google did not grant offline access. Reconnect and approve consent.',youtube_api_permission_denied:'Google denied access to the YouTube Data API. Check the API and permissions.',channel_verification_failed:'The authorized Google account does not contain the expected YouTube channel. Select the correct channel or confirm its channel ID.',invalid_state:'The authorization request expired or was already used.',invalid_callback:'The provider returned an incomplete authorization response.',provider_verification_failed:'The provider could not verify the authorization.'};
      const reason=Object.hasOwn(messages,error.message)?error.message:'connection_failed';
      return json(res,400,{error:'authorization_failed',provider:callbackMatch[1],reason,message:messages[reason]||'Return to After Dark and retry the official connection flow.'},origin);
    }
  }
  const startMatch=/^\/api\/v1\/social\/start\/(meta|youtube)$/.exec(path);
  if(req.method==='GET'&&path==='/api/v1/social/status'||req.method==='POST'&&startMatch){
    const identity=await authenticatedIdentity(req);
    if(!identity)return json(res,401,{error:'authentication_required',requestId:id},origin);
    if(await identityRole(identity.id)!=='admin')return json(res,403,{error:'admin_required',requestId:id},origin);
    try{
      const social=socialConnections({bucket:await storageBucket()});
      if(startMatch)return json(res,200,{authorizationUrl:await social.start(startMatch[1],identity.id),publishingEnabled:false},origin);
      return json(res,200,{connections:await social.status(identity.id),publishingEnabled:false},origin);
    }catch{return json(res,503,{error:'provider_configuration_required',requestId:id},origin);}
  }
  // Staging-only durable queue: authenticated per-user records, no social delivery.
  if(path==='/api/v1/queue' && (req.method==='GET'||req.method==='POST')){
    const identity=await authenticatedIdentity(req);
    if(!identity)return json(res,401,{error:'authentication_required',requestId:id},origin);
    if(!await storageCheck())return json(res,503,{error:'storage_unavailable',requestId:id},origin);
    const bucket=postgresBucket(database),key='staging/queue/'+identity.id;
    if(req.method==='GET'){
      const record=await bucket.get(key);
      return json(res,200,{items:record?await record.json():[],revision:record?.etag||null,publishingEnabled:false,requestId:id},origin);
    }
    const chunks=[];let bytes=0;
    try{
      for await(const chunk of req){bytes+=chunk.length;if(bytes>65536)return json(res,413,{error:'request_too_large',requestId:id},origin);chunks.push(chunk);}
      const input=JSON.parse(Buffer.concat(chunks).toString('utf8'));
      if(!input||typeof input!=='object'||typeof input.caption!=='string'||input.caption.length<1||input.caption.length>2200||!['facebook','instagram','youtube'].includes(input.channel)||typeof input.at!=='string'||!/^\d{4}-\d{2}-\d{2}T/.test(input.at)||!Number.isFinite(Date.parse(input.at))||Date.parse(input.at)<=Date.now())return json(res,400,{error:'invalid_schedule',requestId:id},origin);
      if(input.media!==undefined&&(typeof input.media!=='string'||input.media.length>2048||!/^https:\/\//.test(input.media)))return json(res,400,{error:'invalid_media',requestId:id},origin);
      for(let attempt=0;attempt<4;attempt++){
        const record=await bucket.get(key),items=record?await record.json():[];
        if(!Array.isArray(items)||items.length>=1000)return json(res,409,{error:'queue_limit_reached',requestId:id},origin);
        const item={id:randomUUID(),channel:input.channel,caption:input.caption,at:new Date(input.at).toISOString(),media:input.media||null,status:'staging_only',createdAt:new Date().toISOString()};
        const result=await bucket.put(key,JSON.stringify([...items,item]),{onlyIf:record?{etagMatches:record.etag}:{etagDoesNotMatch:'*'}});
        if(result)return json(res,201,{item,revision:result.etag,publishingEnabled:false,requestId:id},origin);
      }
      return json(res,409,{error:'queue_conflict_retry',requestId:id},origin);
    }catch{return json(res,400,{error:'invalid_request',requestId:id},origin);}
  }
  if(path.startsWith('/api/')) return json(res,503,{error:'migration_not_ready',message:'Publishing, accounts and queue operations are disabled until verified authentication and durable storage are connected.',requestId:id},origin);
  return json(res,404,{error:'not_found',requestId:id},origin);
});
server.requestTimeout=15000;
server.headersTimeout=10000;
server.listen(port,'0.0.0.0',()=>console.log('After Dark staging API listening on',port));
