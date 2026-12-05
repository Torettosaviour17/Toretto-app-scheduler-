function customerHtml() {
  return new Response(CUSTOMER_PAGE, {headers:{
    'Content-Type': 'text/html; charset=utf-8',
    'Cache-Control': 'no-store',
    'Content-Security-Policy': "default-src 'self'; object-src 'none'; base-uri 'none'",
  }});
}

function customerSignIn(url) {
  return Response.redirect(url.origin + '/signin-with-chatgpt?return_to=%2Fapp', 302);
}

function customerIdentity(request) {
  const id = request.headers.get('oai-authenticated-user-id');
  const email = request.headers.get('oai-authenticated-user-email')?.trim().toLowerCase();
  if (!id || !email) return null;
  return {accountId:id, email};
}

async function dailyCustomerUsage(env, day) {
  const {rows} = await snapshot(env);
  const postsByAccount = new Map();
  for (const post of rows) {
    // A confirmed activity consumes one shared allowance, regardless of platform.
    // Preserve usage even when a confirmed scheduled activity is later cancelled.
    if (!post.customerAccountId || !post.id ||
        !['scheduled','queued','sending','published','archived','cancelled','dismissed','review'].includes(post.status)||(!post.activityAcceptedAt&&!post.scheduledAt)) continue;
    const bookedAt = Date.parse(post.activityAcceptedAt||post.scheduledAt);
    if (!Number.isFinite(bookedAt) || lagosDay(bookedAt) !== day) continue;
    if (!postsByAccount.has(post.customerAccountId)) postsByAccount.set(post.customerAccountId, new Set());
    postsByAccount.get(post.customerAccountId).add(post.id);
  }
  return postsByAccount;
}

function customerAllowance(state, identity, postsByAccount, day) {
  const now=Date.now();
  const grant = (state.grants || []).find(entry => entry.email === identity.email && ADMIN_PLANS.indexOf(entry.plan)>0 && Date.parse(grantExpiry(entry)) > now);
  // Subscription records are written by the trusted billing integration after payment verification.
  const subscription = identity.accountId && state.subscriptions?.filter(entry =>
    entry.accountId === identity.accountId && entry.status === 'paid' &&
    ADMIN_PLANS.indexOf(entry.plan) > 0 && Date.parse(entry.paidThrough) > now).sort((a,b)=>ADMIN_PLANS.indexOf(b.plan)-ADMIN_PLANS.indexOf(a.plan)||Date.parse(b.paidThrough)-Date.parse(a.paidThrough))[0];
  const paidPlan = subscription?.plan ?? 'free';
  const grantedPlan = grant?.plan ?? 'free';
  const plan = ADMIN_PLANS.indexOf(grantedPlan) > ADMIN_PLANS.indexOf(paidPlan) ? grantedPlan : paidPlan;
  const dailyLimit = (grant?.plan === plan ? grant.limit : null) ?? state.plans[plan].limit;
  const used = postsByAccount.get(identity.accountId)?.size ?? 0;
  const expiryTimes=[grant?.plan===plan?Date.parse(grantExpiry(grant)):0,subscription?.plan===plan?Date.parse(subscription.paidThrough):0];
  const expiry=Math.max(...expiryTimes);
  const membershipExpiresAt=plan==='free'||!expiry?null:new Date(expiry).toISOString();
  const membershipDaysRemaining=membershipExpiresAt?Math.ceil((expiry-now)/86400000):null;
  return {
    plan, dailyLimit, used, day,membershipExpiresAt,membershipDaysRemaining,membershipExpiringSoon:membershipDaysRemaining!==null&&membershipDaysRemaining<=5,
    planSource:paidPlan !== 'free' && plan === paidPlan ? 'subscription' : grant ? 'grant' : 'free',
    remaining:dailyLimit === null ? null : Math.max(0, dailyLimit - used),
  };
}

async function joinCustomerWaitlist(request, env, url, identity, owner) {
  if (!['GET', 'POST'].includes(request.method)) return json({error:'Method not allowed.'}, 405);
  if (!identity) return json({error:'Sign in to join the waitlist.'}, 401);
  if (owner) return json({error:'The owner already has access.'}, 403);
  if (!env.BUCKET) return json({error:'Waitlist storage is temporarily unavailable.'}, 503);
  const saving = request.method === 'POST';
  let names;
  if (saving) {
    if (request.headers.get('Origin') !== url.origin) return json({error:'Open the After Dark app to save your profile.'}, 403);
    if (request.headers.get('Content-Type')?.split(';')[0] !== 'application/json') {
      return json({error:'Send your first and last names.'}, 415);
    }
    try {
      const body = await request.text();
      if (body.length > 2048) return json({error:'The profile is too large.'}, 413);
      const {firstName, lastName} = JSON.parse(body) ?? {};
      names = {
        firstName:adminText(firstName, 60, 'your first name'),
        lastName:adminText(lastName, 60, 'your last name'),
      };
    } catch (error) {
      return json({error:error instanceof TypeError ? error.message : 'Enter your first and last names.'}, 400);
    }
  }

  const day = lagosDay();
  const usage = await dailyCustomerUsage(env, day);
  for (let attempt = 0; attempt < 8; attempt++) {
    const {state, record} = await readAdminState(env);
    let index = state.waitlist.findIndex(entry => entry.accountId === identity.accountId);
    if (index < 0) index = state.waitlist.findIndex(entry => !entry.accountId && entry.email === identity.email);
    const prior = state.waitlist[index];
    const firstName = names?.firstName ?? prior?.firstName ?? '';
    const lastName = names?.lastName ?? prior?.lastName ?? '';
    const result = {
      email:identity.email, firstName, lastName, profileComplete:Boolean(firstName && lastName),
      status:prior || saving ? 'waitlisted' : 'not_joined',
      ...customerAllowance(state, identity, usage, day),
    };
    if (!saving || (prior?.accountId === identity.accountId && prior.email === identity.email &&
        firstName === prior.firstName && lastName === prior.lastName)) return json(result);

    const entry = {...identity, ...names, name:firstName + ' ' + lastName, joinedAt:prior?.joinedAt ?? new Date().toISOString()};
    if (index < 0) state.waitlist.push(entry);
    else state.waitlist[index] = entry;

    const saved = await env.BUCKET.put(ADMIN_KEY, JSON.stringify(state), {
      onlyIf: record ? {etagMatches:record.etag} : {etagDoesNotMatch:'*'},
    });
    if (saved) return json(result, prior ? 200 : 201);
  }
  return json({error:'The waitlist is busy. Please try again.'}, 503);
}


// Customer-only YouTube OAuth and publishing. Credentials are configured once by the app.
async function customerYouTubeKey(identity){
 const bytes=new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(identity.accountId)));
 return 'customer-youtube-'+Array.from(bytes,b=>b.toString(16).padStart(2,'0')).join('');
}
async function customerYouTubeRoute(request,env,url,identity){
 if(!identity&&!url.pathname.endsWith('/callback'))return json({error:'Sign in to connect YouTube.'},401);
 if(request.method!=='GET'&&request.headers.get('Origin')!==url.origin)return json({error:'Open After Dark to manage your channel.'},403);
 let key=identity?await customerYouTubeKey(identity):null;
 if(url.pathname.endsWith('/callback')){
   const state=url.searchParams.get('state')||'';
   if(!/^[a-f0-9]{64}$/.test(state))return Response.redirect(url.origin+'/app#platform-youtube',303);
   const binding=await readPrivate(env,'customer-youtube-state-'+state);
   if(!binding?.key||binding.expiresAt<Date.now())return Response.redirect(url.origin+'/app#platform-youtube',303);
   key=binding.key;
   await env.BUCKET.delete('fb/customer-youtube-state-'+state);
 }
 const saved=await readPrivate(env,key);
 const clientId=env.YOUTUBE_CLIENT_ID,clientSecret=env.YOUTUBE_CLIENT_SECRET;
 const callback=url.origin+'/api/customer/youtube/callback';
 if(url.pathname.endsWith('/callback')){
   const redirect=state=>Response.redirect(url.origin+'/app#platform-youtube?youtube='+state,303);
   if(!saved?.oauthState||saved.oauthExpiry<Date.now()||saved.oauthState!==url.searchParams.get('state')||!url.searchParams.get('code'))return redirect('failed');
   const verifier=saved.verifier;
   await storePrivate(env,key,{...saved,oauthState:null,oauthExpiry:0,verifier:null});
   try{
     const t=await ytToken({client_id:clientId,client_secret:clientSecret,code:url.searchParams.get('code'),code_verifier:verifier,redirect_uri:callback,grant_type:'authorization_code'});
     if(!t.refresh_token)throw Error('Missing refresh token');
     const channel=await ytVerify(t.access_token);
     await storePrivate(env,key,{refreshToken:t.refresh_token,accessToken:t.access_token,expiresAt:Date.now()+Number(t.expires_in||3600)*1000,channel});
     return redirect('connected');
   }catch{return redirect('failed');}
 }
 if(request.method==='GET'){
   if(!saved?.refreshToken)return json({status:'disconnected',configured:Boolean(clientId&&clientSecret)});
   try{
     const token=await customerYouTubeAccess(env,key,saved,clientId,clientSecret),channel=await ytVerify(token);
     if(channel.id!==saved.channel?.id)throw Error('Channel mismatch');
     const posts=(await snapshot(env)).rows.filter(p=>p.customerAccountId===identity.accountId&&p.channel==='youtube'&&p.status!=='dismissed');
     return json({status:'connected',channel,posts});
   }catch{return json({status:'reconnect',channel:saved.channel||null});}
 }
 if(request.method!=='POST')return json({error:'Method not allowed'},405);
 const data=await request.json();
 if(data.action==='connect'){
   if(!clientId||!clientSecret)return json({error:'Google OAuth setup is pending. Configure the application credentials.'},503);
   const random=()=>Array.from(crypto.getRandomValues(new Uint8Array(32)),b=>b.toString(16).padStart(2,'0')).join('');
   const state=random(),verifier=random(),hash=new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(verifier)));
   const challenge=btoa(String.fromCharCode(...hash)).replaceAll('+','-').replaceAll('/','_').replace(/=+$/,'');
   await storePrivate(env,key,{...saved,oauthState:state,oauthExpiry:Date.now()+600000,verifier});
   await storePrivate(env,'customer-youtube-state-'+state,{key,expiresAt:Date.now()+600000});
   const auth=new URL('https://accounts.google.com/o/oauth2/v2/auth');
   auth.search=new URLSearchParams({client_id:clientId,redirect_uri:callback,response_type:'code',scope:YT_SCOPES,access_type:'offline',prompt:'consent',state,code_challenge:challenge,code_challenge_method:'S256'});
   return json({authorizationUrl:auth.href});
 }
 if(data.action==='disconnect'){await env.BUCKET.delete('fb/'+key);return json({status:'disconnected'});}
 if(data.action!=='schedule'||data.confirmation!=='SCHEDULE_YOUTUBE_VIDEO')return json({error:'Explicit video scheduling confirmation required'},400);
 const id=String(data.id||''),title=String(data.title||'').trim(),caption=String(data.caption||''),media=String(data.media||''),due=Date.parse(data.at),mediaKey=localMediaKey(media);
 if(!saved?.refreshToken)return json({error:'Connect your YouTube channel first'},409);
 if(!/^[a-f0-9-]{36}$/.test(id)||!title||title.length>100||caption.length>5000||!mediaKey?.endsWith('.mp4')||!Number.isFinite(due)||due<Date.now()+900000||due>Date.now()+28*86400000||typeof data.madeForKids!=='boolean')return json({error:'Choose an MP4, title, audience and a time 15 minutes to 28 days ahead.'},400);
 const file=await env.BUCKET.get(mediaKey);
 if(!file?.body||!file.size||file.size>40*1024*1024)return json({error:'Upload an MP4 up to 40 MB.'},400);
 let token;
 try{token=await customerYouTubeAccess(env,key,saved,clientId,clientSecret);const channel=await ytVerify(token);if(channel.id!==saved.channel?.id)throw Error('Channel changed')}catch{return json({error:'Reconnect your YouTube channel'},409)}
 const existing=(await snapshot(env)).rows.find(p=>p.id===id);
 if(existing)return existing.customerAccountId===identity.accountId?json({post:existing},existing.status==='scheduled'?200:409):json({error:'Post ID unavailable'},409);
 const booked=await change(env,rows=>{if(rows.some(p=>p.id===id))return false;rows.push({id,customerAccountId:identity.accountId,channel:'youtube',status:'sending',title,caption,media,mediaKind:'video',due,scheduledAt:new Date().toISOString()});return true});
 if(!booked)return json({error:'Post already exists'},409);
 let videoId;
 try{
   const metadata={snippet:{title,description:caption,categoryId:'28'},status:{privacyStatus:'private',publishAt:new Date(due).toISOString(),selfDeclaredMadeForKids:data.madeForKids}};
   const init=await fetch('https://www.googleapis.com/upload/youtube/v3/videos?uploadType=resumable&part=snippet,status',{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json','X-Upload-Content-Type':'video/mp4','X-Upload-Content-Length':String(file.size)},body:JSON.stringify(metadata),signal:AbortSignal.timeout(20000)});
   if(!init.ok||!init.headers.get('Location'))throw Error('Upload initialization failed');
   const session=new URL(init.headers.get('Location'));
   if(session.protocol!=='https:'||!['www.googleapis.com','youtube.googleapis.com'].includes(session.hostname))throw Error('Unexpected upload server');
   const uploaded=await fetch(session,{method:'PUT',headers:{Authorization:'Bearer '+token,'Content-Type':'video/mp4'},body:file.body,signal:AbortSignal.timeout(90000)}),receipt=await uploaded.json();
   if(!uploaded.ok||!/^[A-Za-z0-9_-]{11}$/.test(receipt.id))throw Error('Upload not confirmed');
   videoId=receipt.id;
   const verified=receipt.status?.privacyStatus==='private'&&Date.parse(receipt.status?.publishAt)===due;
   const post=await change(env,rows=>{const p=rows.find(x=>x.id===id&&x.customerAccountId===identity.accountId);if(!p)return null;Object.assign(p,{videoId,status:verified?'scheduled':'review'});return p});
   return json({post},verified?200:409);
 }catch{
   await change(env,rows=>{const p=rows.find(x=>x.id===id&&x.customerAccountId===identity.accountId);if(p)Object.assign(p,{status:'review',...(videoId?{videoId}:{})})});
   return json({error:'Upload not confirmed. Check YouTube Studio before retrying.'},409);
 }
}
async function customerYouTubeAccess(env,key,saved,clientId,clientSecret){
 if(saved.accessToken&&saved.expiresAt>Date.now()+120000)return saved.accessToken;
 const t=await ytToken({client_id:clientId,client_secret:clientSecret,refresh_token:saved.refreshToken,grant_type:'refresh_token'});
 saved.accessToken=t.access_token;saved.expiresAt=Date.now()+Number(t.expires_in||3600)*1000;
 if(t.refresh_token)saved.refreshToken=t.refresh_token;
 await storePrivate(env,key,saved);return saved.accessToken;
}
