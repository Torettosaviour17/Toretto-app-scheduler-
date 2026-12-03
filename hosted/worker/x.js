// Owner-only X OAuth 2.0 PKCE and text scheduling.
const X_REDIRECT='/api/owner/x/callback';
const xB64=bytes=>btoa(String.fromCharCode(...bytes)).replaceAll('+','-').replaceAll('/','_').replace(/=+$/,'');
const xB64=bytes=>btoa(String.fromCharCode(...bytes)).replace(/\\+/g,'-').replace(/\\//g,'_').replace(/=+$/,'');
async function xChallenge(verifier){return xB64(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(verifier))))}
async function xToken(env,fields){const auth=btoa(env.X_CLIENT_ID+':'+env.X_CLIENT_SECRET);const r=await fetch('https://api.x.com/2/oauth2/token',{method:'POST',headers:{Authorization:'Basic '+auth,'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams(fields),signal:AbortSignal.timeout(15000)});const data=await r.json();if(!r.ok||!data.access_token)throw Error('X token exchange failed: '+(data.error||r.status));return data}
async function xAccess(env,saved){if(saved.accessToken&&saved.expiresAt>Date.now()+120000)return saved.accessToken;if(!saved.refreshToken)throw Error('Reconnect X to renew authorization');const t=await xToken(env,{grant_type:'refresh_token',refresh_token:saved.refreshToken});const updated={...saved,accessToken:t.access_token,refreshToken:t.refresh_token||saved.refreshToken,expiresAt:Date.now()+Number(t.expires_in||7200)*1000};await storePrivate(env,'owner-x',updated);return updated.accessToken}
async function xOwnerRoute(request,env,url){
 if(!env.X_CLIENT_ID||!env.X_CLIENT_SECRET)return xJson({status:'setup',error:'X_CLIENT_ID and X_CLIENT_SECRET must be configured in OpenAI Sites'},503);
 const saved=await readPrivate(env,'owner-x');
 if(url.pathname===X_REDIRECT){
  const state=url.searchParams.get('state'),code=url.searchParams.get('code'),pending=await readPrivate(env,'owner-x-pending');
  if(!state||!code||!pending||pending.state!==state||pending.expiresAt<Date.now())return xJson({error:'X authorization expired or state mismatch. Reconnect from owner dashboard.'},400);
  await storePrivate(env,'owner-x-pending',{});
  const t=await xToken(env,{grant_type:'authorization_code',code,redirect_uri:url.origin+X_REDIRECT,code_verifier:pending.verifier});
  const profile=await fetch('https://api.x.com/2/users/me',{headers:{Authorization:'Bearer '+t.access_token},signal:AbortSignal.timeout(15000)});
  const user=await profile.json();if(!profile.ok||!user.data?.id)throw Error('X account verification failed');
  await storePrivate(env,'owner-x',{accessToken:t.access_token,refreshToken:t.refresh_token||null,expiresAt:Date.now()+Number(t.expires_in||7200)*1000,user:{id:user.data.id,username:user.data.username,name:user.data.name}});
  return Response.redirect(url.origin+'/owner#platform-x/home',303);
 }
 if(request.method==='GET'&&url.searchParams.get('action')==='connect'){
  const verifier=xB64(crypto.getRandomValues(new Uint8Array(48))),state=xB64(crypto.getRandomValues(new Uint8Array(32)));
  await storePrivate(env,'owner-x-pending',{verifier,state,expiresAt:Date.now()+600000});
  const u=new URL('https://twitter.com/i/oauth2/authorize');u.search=new URLSearchParams({response_type:'code',client_id:env.X_CLIENT_ID,redirect_uri:url.origin+X_REDIRECT,scope:'tweet.read tweet.write users.read offline.access',state,code_challenge:await xChallenge(verifier),code_challenge_method:'S256'});
  return Response.redirect(u.href,302);
 }
 if(request.method==='GET')return xJson({status:saved?.refreshToken?'connected':'disconnected',user:saved?.user||null});
 if(request.method!=='POST'||request.headers.get('Origin')!==url.origin)return xJson({error:'Forbidden'},403);
 const data=await request.json();
 if(data.action==='disconnect'){await storePrivate(env,'owner-x',{});return xJson({status:'disconnected'})}
 if(data.action==='schedule'){
  if(!saved?.refreshToken)return xJson({error:'Connect X first'},409);
  const caption=String(data.caption||'').trim(),due=Date.parse(data.at);
  if(!caption||[...caption].length>280||!Number.isFinite(due)||due<Date.now()+660000||due>Date.now()+28*86400000)return xJson({error:'Enter 1–280 characters and a time 11 minutes to 28 days ahead.'},400);
  const requestKey=String(data.requestKey||'');if(!/^[a-zA-Z0-9_-]{1,100}$/.test(requestKey))return xJson({error:'Invalid request key'},400);
  const row=await change(env,rows=>{const existing=rows.find(p=>p.channel==='x'&&p.requestKey===requestKey);if(existing)return existing;const post={id:crypto.randomUUID(),channel:'x',due,caption,status:'queued',requestKey};rows.push(post);return post});
  return xJson({post:row});
 }
 return xJson({error:'Unknown X action'},400);
}
async function xPublish(env,post){const saved=await readPrivate(env,'owner-x');if(!saved?.refreshToken)throw Error('X account disconnected');const token=await xAccess(env,saved);const response=await fetch('https://api.x.com/2/tweets',{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify({text:post.caption}),signal:AbortSignal.timeout(20000)});const data=await response.json();if(!response.ok||!data.data?.id)throw Error('X did not confirm publishing: '+(data.detail||data.title||response.status));return data.data.id}
