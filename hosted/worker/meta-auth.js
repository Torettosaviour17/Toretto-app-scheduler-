// Owner-only durable credentials. Customer Facebook Login remains unchanged.
function metaAuthError(message){return Object.assign(Error(message),{safeMessage:true});}
const META_RENEW_WINDOW=14*86400000;
async function metaAdsTokenInfo(env,token,send=fetch){
  const config=await readPrivate(env,'config');
  if(!config?.appId||!config.secret)return null;
  const url=new URL('https://graph.facebook.com/v27.0/debug_token');url.searchParams.set('input_token',token);
  const response=await send(url,{headers:{Authorization:'Bearer '+config.appId+'|'+config.secret},signal:AbortSignal.timeout(15000)});
  const body=await response.json(),d=body.data;
  if(!response.ok||!d?.is_valid||String(d.app_id)!==String(config.appId))throw metaAuthError('Meta could not verify this token for the saved app. Generate it for the same Meta app.');
  const expires=Number(d.expires_at),dataExpires=Number(d.data_access_expires_at);
  const ends=[expires,dataExpires].filter(n=>Number.isFinite(n)&&n>0);
  return {tokenKind:d.type==='SYSTEM_USER'?'system_user':d.type==='USER'?'user':'unknown',subjectId:String(d.user_id||''),expiresAt:ends.length?new Date(Math.min(...ends)*1000).toISOString():null,expiryVerified:typeof d.expires_at==='number'&&Number.isFinite(expires)&&expires>=0,permissions:Array.isArray(d.scopes)?d.scopes:[]};
}
async function metaAdsConnectOwnerToken(env,token,mode='auto'){
  if(!['auto','system_user'].includes(mode))throw metaAuthError('Choose a valid token type.');
  const info=await metaAdsTokenInfo(env,token);
  if(info?.tokenKind==='system_user'){
    if(!info.expiryVerified||!/^\d{5,30}$/.test(info.subjectId))throw metaAuthError('Meta did not return verifiable token expiry. Try the system-user setup again.');
    return {token,...info,tokenLifetime:info.expiresAt?'system_expiring_verified':'system_non_expiring_verified',maintenanceStatus:'ready',tokenVerifiedAt:new Date().toISOString()};
  }
  if(mode==='system_user')throw metaAuthError('Meta did not identify this as a system-user token. Use Business settings → Users → System users, with this app and your ad account assigned.');
  const extended=await metaAdsExtendOwnerToken(env,token);
  return {...extended,...(info?{tokenKind:info.tokenKind,subjectId:info.subjectId}:{}),maintenanceStatus:'setup_required'};
}
async function metaAdsMaintainOwnerToken(env,saved,send=fetch){
  if(saved.tokenKind!=='system_user'||!['system_expiring_verified','system_non_expiring_verified'].includes(saved.tokenLifetime))return saved;
  if(!saved.expiresAt||Date.parse(saved.expiresAt)-Date.now()>META_RENEW_WINDOW)return saved;
  if(Date.parse(saved.expiresAt)<=Date.now())return {...saved,maintenanceStatus:'reconnect_required'};
  if(Date.parse(saved.nextRenewAttemptAt||'')>Date.now())return saved;
  const lockKey='meta-ads-owner-renew-lock',now=Date.now(),lock=await env.BUCKET.get(lockKey),prior=lock?await lock.json():null;
  if(prior?.until>now)return saved;
  const lease=await env.BUCKET.put(lockKey,JSON.stringify({until:now+120000}),{onlyIf:lock?{etagMatches:lock.etag}:{etagDoesNotMatch:'*'}});
  if(!lease)return saved;
  const current=await readPrivate(env,'meta-ads');if(current?.token!==saved.token)return current||saved;
  try{
    const config=await readPrivate(env,'config');if(!config?.appId||!config.secret)throw Error();
    const url=new URL('https://graph.facebook.com/v27.0/oauth/access_token');
    url.search=new URLSearchParams({client_id:config.appId,client_secret:config.secret,grant_type:'fb_exchange_token',fb_exchange_token:saved.token,set_token_expires_in_60_days:'true'});
    const response=await send(url,{signal:AbortSignal.timeout(15000)}),body=await response.json();
    if(!response.ok||typeof body.access_token!=='string'||Number(body.expires_in)<=0)throw Error();
    const info=await metaAdsTokenInfo(env,body.access_token,send);
    if(info?.tokenKind!=='system_user'||!info.expiryVerified||info.subjectId!==saved.subjectId||!info.expiresAt||Date.parse(info.expiresAt)<=Date.parse(saved.expiresAt))throw Error();
    // Verify asset access before replacing the encrypted credential. Never revoke the old token here.
    const assets=await metaAdsDiscover(body.access_token);
    if((saved.accounts||[]).some(a=>!assets.accounts.some(b=>b.adAccountId===a.adAccountId)))throw Error();
    const latest=await readPrivate(env,'meta-ads');if(latest?.token!==saved.token)return latest||saved;
    const next={...saved,...info,...assets,permissions:[...new Set([...(info.permissions||[]),...(assets.permissions||[])])],token:body.access_token,renewedAt:new Date().toISOString(),nextRenewAttemptAt:null,maintenanceStatus:'ready'};
    await storePrivate(env,'meta-ads',next);return next;
  }catch{
    const latest=await readPrivate(env,'meta-ads');if(latest?.token!==saved.token)return latest||saved;
    const next={...saved,maintenanceStatus:'renewal_failed',nextRenewAttemptAt:new Date(now+6*3600000).toISOString()};
    await storePrivate(env,'meta-ads',next);return next;
  }
}
