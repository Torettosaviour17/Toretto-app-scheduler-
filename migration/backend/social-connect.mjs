import {randomBytes, createHash, createCipheriv} from 'node:crypto';

const nonce=()=>randomBytes(32).toString('base64url');
const digest=value=>createHash('sha256').update(value).digest('hex');
const scopes={meta:'pages_show_list,pages_read_engagement,pages_manage_posts,instagram_basic,instagram_content_publish',youtube:'https://www.googleapis.com/auth/youtube.readonly https://www.googleapis.com/auth/youtube.upload'};
export function socialConnections({bucket,env=process.env,send=fetch,now=Date.now}){
  const origin='https://after-dark-api-staging-oixd.onrender.com';
  const key=Buffer.from(env.SOCIAL_VAULT_KEY||'','base64');
  const config=provider=>provider==='meta'?{id:env.META_APP_ID,secret:env.META_APP_SECRET}:provider==='youtube'?{id:env.GOOGLE_CLIENT_ID?.trim(),secret:env.GOOGLE_CLIENT_SECRET?.trim()}:null;
  const missing=provider=>[...(key.length===32?[]:['SOCIAL_VAULT_KEY (must decode to 32 bytes)']),...(provider==='meta'?['META_APP_ID','META_APP_SECRET','META_EXPECTED_PAGE_ID','META_EXPECTED_INSTAGRAM_ID']:['GOOGLE_CLIENT_ID','GOOGLE_CLIENT_SECRET','YOUTUBE_EXPECTED_CHANNEL_ID']).filter(k=>!env[k]?.trim())];
  const ready=provider=>Boolean(config(provider)&&missing(provider).length===0);
  const callback=provider=>origin+'/api/v1/social/callback/'+provider;
  const seal=(payload,aad)=>{const iv=randomBytes(12),cipher=createCipheriv('aes-256-gcm',key,iv);cipher.setAAD(Buffer.from(aad));return JSON.stringify({iv:iv.toString('base64'),data:Buffer.concat([cipher.update(JSON.stringify(payload)),cipher.final()]).toString('base64'),tag:cipher.getAuthTag().toString('base64')});};
  async function start(provider,userId){
    if(!ready(provider))throw Error('provider_configuration_required');
    const state=nonce(),verifier=nonce(),cfg=config(provider);
    const stateKey='social-state/'+digest(state);
    if(!await bucket.put(stateKey,{provider,userId,verifier,expires:now()+600000},{onlyIf:{etagDoesNotMatch:'*'}}))throw Error('state_conflict');
    const url=new URL(provider==='meta'?'https://www.facebook.com/v27.0/dialog/oauth':'https://accounts.google.com/o/oauth2/v2/auth');
    const params={client_id:cfg.id,redirect_uri:callback(provider),response_type:'code',scope:scopes[provider],state};
    if(provider==='youtube')Object.assign(params,{access_type:'offline',prompt:'consent',code_challenge:createHash('sha256').update(verifier).digest('base64url'),code_challenge_method:'S256'});
    url.search=new URLSearchParams(params);return url.href;
  }
  async function request(url,options){
    const r=await send(url,{...options,redirect:'error',signal:AbortSignal.timeout(15000)});const data=await r.json();
    if(!r.ok||data.error){
      const known=['invalid_client','invalid_grant','redirect_uri_mismatch','invalid_scope','access_denied','unauthorized_client'];
      if(typeof data.error==='string'&&known.includes(data.error))throw Error(data.error);
      if(url.startsWith('https://www.googleapis.com/youtube/')&&r.status===403)throw Error('youtube_api_permission_denied');
      throw Error('provider_verification_failed');
    }return data;
  }
  async function complete(provider,state,code){
    if(!ready(provider)||typeof state!=='string'||!/^[-_\w]{43}$/.test(state)||typeof code!=='string'||!code||code.length>4096)throw Error('invalid_callback');
    const stateKey='social-state/'+digest(state),record=await bucket.get(stateKey),pending=record&&await record.json();
    if(!pending||pending.provider!==provider||pending.expires<now()||pending.used)throw Error('invalid_state');
    if(!await bucket.put(stateKey,{...pending,used:true},{onlyIf:{etagMatches:record.etag}}))throw Error('invalid_state');
    const cfg=config(provider),params={client_id:cfg.id,client_secret:cfg.secret,redirect_uri:callback(provider),code,grant_type:'authorization_code'};
    if(provider==='youtube')params.code_verifier=pending.verifier;
    const endpoint=provider==='meta'?'https://graph.facebook.com/v27.0/oauth/access_token':'https://oauth2.googleapis.com/token';
    const token=await request(endpoint,{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams(params)});
    if(!token.access_token)throw Error('provider_verification_failed');
    const headers={Authorization:'Bearer '+token.access_token};
    let accounts,credentials;
    if(provider==='youtube'){
      if(!token.refresh_token)throw Error('offline_consent_required');
      const result=await request('https://www.googleapis.com/youtube/v3/channels?part=id,snippet&mine=true&maxResults=50',{headers});
      const channel=(result.items||[]).find(c=>c.id===env.YOUTUBE_EXPECTED_CHANNEL_ID?.trim());
      if(!channel)throw Error('channel_verification_failed');
      accounts=[{id:channel.id,name:channel.snippet?.title}];
      credentials={refreshToken:token.refresh_token,accessToken:token.access_token,expiresAt:now()+Number(token.expires_in||3600)*1000,accounts};
    }else{
      const result=await request('https://graph.facebook.com/v27.0/me/accounts?fields=id,name,access_token,instagram_business_account,tasks&limit=100',{headers});
      const page=(result.data||[]).find(p=>p.id===env.META_EXPECTED_PAGE_ID&&p.access_token&&p.tasks?.some(t=>['CREATE_CONTENT','MANAGE','PROFILE_PLUS_CREATE_CONTENT'].includes(t)));
      if(!page)throw Error('page_verification_failed');
      const ig=page.instagram_business_account?.id;
      if(!ig||ig!==env.META_EXPECTED_INSTAGRAM_ID)throw Error('instagram_verification_failed');
      const permissions=await request('https://graph.facebook.com/v27.0/me/permissions',{headers});
      const granted=new Set((permissions.data||[]).filter(p=>p.status==='granted').map(p=>p.permission));
      if(!scopes.meta.split(',').every(p=>granted.has(p)))throw Error('permissions_missing');
      accounts=[{id:page.id,name:page.name,platform:'facebook'},{id:ig,platform:'instagram'}];
      credentials={pageToken:page.access_token,userToken:token.access_token,accounts};
    }
    const storageKey='social-private/'+pending.userId+'/'+provider;
    await bucket.put(storageKey,seal(credentials,storageKey));
    await bucket.put('social-status/'+pending.userId+'/'+provider,{accounts,verifiedAt:new Date(now()).toISOString()});
    return true;
  }
  async function status(userId){const out={};for(const p of ['meta','youtube']){const r=await bucket.get('social-status/'+userId+'/'+p);out[p]={configured:ready(p),missingConfiguration:missing(p),connection:r?await r.json():null,callback:callback(p)};}return out;}
  return {start,complete,status};
}
