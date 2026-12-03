// Owner OAuth and native YouTube scheduling; no credentials enter the browser response.
const YT_SCOPES='https://www.googleapis.com/auth/youtube.upload https://www.googleapis.com/auth/youtube.readonly';
const ytRedirect=origin=>origin+'/api/youtube/callback';
async function ytToken(params){
  const response=await fetch('https://oauth2.googleapis.com/token',{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams(params),signal:AbortSignal.timeout(15000)});
  const data=await response.json();if(!response.ok||typeof data.access_token!=='string')throw Error('Google authorization failed. Check credentials and reconnect.');return data;
}
async function ytRead(token,resource,params){
  const url=new URL('https://www.googleapis.com/youtube/v3/'+resource);for(const [k,v] of Object.entries(params))url.searchParams.set(k,v);
  const response=await fetch(url,{headers:{Authorization:'Bearer '+token},signal:AbortSignal.timeout(15000)});const data=await response.json();
  if(!response.ok||data.error)throw Error('YouTube API verification failed. Check project, permissions and channel.');return data;
}
async function ytAccess(env,saved){
  if(!saved?.refreshToken)throw Error('Connect YouTube first.');
  if(saved.accessToken&&saved.expiresAt>Date.now()+120000)return saved.accessToken;
  const result=await ytToken({client_id:saved.clientId,client_secret:saved.clientSecret,refresh_token:saved.refreshToken,grant_type:'refresh_token'});
  saved.accessToken=result.access_token;saved.expiresAt=Date.now()+Number(result.expires_in||3600)*1000;
  if(result.refresh_token)saved.refreshToken=result.refresh_token;await storePrivate(env,'youtube',saved);return saved.accessToken;
}
async function ytVerify(token){
  const data=await ytRead(token,'channels',{part:'id,snippet',mine:'true',maxResults:'1'}),c=data.items?.[0];
  if(!c?.id||!c.snippet?.title)throw Error('No YouTube channel was found. Create a channel and reconnect.');return {id:c.id,name:c.snippet.title};
}
async function ytHealth(env){
  const saved=await readPrivate(env,'youtube');if(!saved?.refreshToken)return {status:'setup'};
  try{const token=await ytAccess(env,saved),channel=await ytVerify(token);if(channel.id!==saved.channel.id)throw Error('Channel changed; reconnect.');return {status:'connected',channel,expiresAt:saved.expiresAt,refreshConfigured:true};}
  catch{return {status:'reconnect',channel:saved.channel,message:'Google authorization needs attention. Reconnect YouTube.'};}
}
async function youtubeRoute(request,env,url){
  if(request.method!=='GET'&&request.headers.get('Origin')!==url.origin)return json({error:'Open After Dark to manage YouTube.'},403);
  const key='youtube',saved=await readPrivate(env,key);
  if(url.pathname.endsWith('/callback')){
    const redirect=state=>Response.redirect(url.origin+'/owner?youtube='+state+'#platform-youtube/connect',303);
    if(request.method!=='GET'||!saved?.oauthState||saved.oauthExpiry<Date.now()||url.searchParams.get('state')!==saved.oauthState||!url.searchParams.get('code'))return redirect('failed');
    const code=url.searchParams.get('code'),verifier=saved.verifier;delete saved.oauthState;delete saved.oauthExpiry;delete saved.verifier;await storePrivate(env,key,saved);
    try{
      const t=await ytToken({client_id:saved.clientId,client_secret:saved.clientSecret,code,code_verifier:verifier,redirect_uri:ytRedirect(url.origin),grant_type:'authorization_code'});
      if(!t.refresh_token)throw Error('Google returned no refresh token. Reconnect with offline consent.');
      const channel=await ytVerify(t.access_token);await storePrivate(env,key,{clientId:saved.clientId,clientSecret:saved.clientSecret,refreshToken:t.refresh_token,accessToken:t.access_token,expiresAt:Date.now()+Number(t.expires_in||3600)*1000,channel});return redirect('connected');
    }catch{return redirect('failed');}
  }
  if(request.method==='GET'){
    await maintainPostHistory(env);const health=await ytHealth(env),rows=(await snapshot(env)).rows.filter(p=>p.channel==='youtube'&&!p.customerAccountId&&!['dismissed','archived','cancelled'].includes(p.status));
    if(health.status==='connected'){try{const token=await ytAccess(env,await readPrivate(env,key)),ids=rows.filter(p=>p.videoId&&p.status==='scheduled'&&p.due<=Date.now()).map(p=>p.videoId).slice(0,50);if(ids.length){const data=await ytRead(token,'videos',{part:'status',id:ids.join(',')});const published=new Set((data.items||[]).filter(v=>v.status?.privacyStatus==='public').map(v=>v.id));if(published.size)await change(env,all=>{for(const p of all)if(p.channel==='youtube'&&published.has(p.videoId)&&p.status==='scheduled'){p.status='published';p.publishedAt=new Date(p.due).toISOString()}});for(const p of rows)if(published.has(p.videoId))p.status='published';}}catch{}}
    return json({...health,posts:rows});
  }
  if(request.method!=='POST')return json({error:'Method not allowed'},405);
  const data=await request.json();
  if(data.action==='connect'){
    const clientId=String(data.clientId||'').trim(),clientSecret=String(data.clientSecret||'').trim();
    if(!/^[a-zA-Z0-9_-]+\.apps\.googleusercontent\.com$/.test(clientId)||!clientSecret||clientSecret.length>512)return json({error:'Enter your Google OAuth web client ID and secret.'},400);
    const random=()=>Array.from(crypto.getRandomValues(new Uint8Array(32)),b=>b.toString(16).padStart(2,'0')).join('');
    const state=random(),verifier=random(),hash=new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(verifier))),challenge=btoa(String.fromCharCode(...hash)).replaceAll('+','-').replaceAll('/','_').replace(/=+$/,'');
    await storePrivate(env,key,{...(saved?.clientId===clientId?saved:{}),clientId,clientSecret,oauthState:state,verifier,oauthExpiry:Date.now()+10*60000});
    const auth=new URL('https://accounts.google.com/o/oauth2/v2/auth');auth.search=new URLSearchParams({client_id:clientId,redirect_uri:ytRedirect(url.origin),response_type:'code',scope:YT_SCOPES,access_type:'offline',prompt:'consent',state,code_challenge:challenge,code_challenge_method:'S256'});return json({authorizationUrl:auth.href});
  }
  if(data.action==='reschedule'){
    const p=(await snapshot(env)).rows.find(x=>x.id===data.id&&x.channel==='youtube'&&!x.customerAccountId),due=Date.parse(data.at);
    if(!p||p.status!=='scheduled'||p.due<=Date.now()||!p.videoId)return json({error:'Only future confirmed videos can be rescheduled.'},409);
    if(typeof data.at!=='string'||!/(Z|[+-]\d{2}:\d{2})$/.test(data.at)||!Number.isFinite(due)||due<Date.now()+15*60000||due>Date.now()+28*86400000)return json({error:'Choose a time 15 minutes to 28 days ahead.'},400);
    const reserved=await change(env,rows=>{const current=rows.find(x=>x.id===p.id);if(!current||current.due!==p.due||current.status!=='scheduled'||current.reschedulingAt)return false;current.reschedulingAt=Date.now();return true});
    if(!reserved)return json({error:'This video changed or is being rescheduled. Refresh first.'},409);
    try{
      const token=await ytAccess(env,saved),before=await ytRead(token,'videos',{part:'status',id:p.videoId}),status=before.items?.[0]?.status;
      if(status?.privacyStatus!=='private'||Date.parse(status.publishAt)<=Date.now()||!status.publishAt)throw Error('YouTube could not confirm this future private schedule. Check Studio.');
      const nextStatus={privacyStatus:'private',publishAt:new Date(due).toISOString(),...(typeof status.selfDeclaredMadeForKids==='boolean'?{selfDeclaredMadeForKids:status.selfDeclaredMadeForKids}:{})};
      const response=await fetch('https://www.googleapis.com/youtube/v3/videos?part=status',{method:'PUT',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify({id:p.videoId,status:nextStatus}),signal:AbortSignal.timeout(20000)}),receipt=await response.json();
      if(!response.ok||receipt.id!==p.videoId||receipt.status?.privacyStatus!=='private'||Date.parse(receipt.status?.publishAt)!==due)throw Error('YouTube did not verify the new time. Check Studio before retrying.');
      const post=await change(env,rows=>{const current=rows.find(x=>x.id===p.id);Object.assign(current,{due,rescheduledAt:new Date().toISOString()});delete current.reschedulingAt;delete current.rescheduleError;return current});await rememberCalendarDays(env,[['youtube',lagosDay(due)]]);return json({post});
    }catch(e){await change(env,rows=>{const current=rows.find(x=>x.id===p.id);if(current){delete current.reschedulingAt;current.rescheduleError=e.message}});return json({error:e.message},409);}
  }
  if(data.action==='disconnect'){await env.BUCKET.delete('fb/'+key);return json({status:'setup'});}
  if(data.action==='delete'){
    const id=String(data.id||'');const changed=await change(env,rows=>{const p=rows.find(x=>x.id===id&&x.channel==='youtube'&&!x.customerAccountId);if(!p||p.status==='sending')return false;Object.assign(p,{status:'dismissed',caption:'',title:'',cleanupAssetKey:localMediaKey(p.media)||p.cleanupAssetKey,media:'',dismissedAt:new Date().toISOString()});return true});return json(changed?{removed:true}:{error:'Post not available'},changed?200:409);
  }
  if(data.action!=='schedule'||data.confirmation!=='SCHEDULE_YOUTUBE_VIDEO')return json({error:'Explicit scheduling confirmation required'},400);
  const id=String(data.id||''),title=String(data.title||'').trim(),caption=String(data.caption||''),media=String(data.media||''),due=Date.parse(data.at),mediaKey=localMediaKey(media);
  let bundled;try{const u=new URL(media);if(u.origin===url.origin&&Object.hasOwn(VIDEO_ASSETS,u.pathname))bundled=VIDEO_ASSETS[u.pathname];}catch{}
  if(!/^[a-f0-9-]{36}$/.test(id)||!title||title.length>100||caption.length>5000||(!mediaKey?.endsWith('.mp4')&&!bundled)||!Number.isFinite(due)||due<Date.now()+15*60000||due>Date.now()+28*86400000||typeof data.madeForKids!=='boolean')return json({error:'Choose a title (100 chars maximum), After Dark MP4, audience and a date 15 minutes to 28 days away.'},400);
  let token;try{token=await ytAccess(env,saved);const channel=await ytVerify(token);if(channel.id!==saved.channel.id)throw Error('Channel changed.');}catch{return json({error:'Connect and verify your YouTube channel first.'},409);}
  const bytes=bundled?Uint8Array.from(atob(bundled),c=>c.charCodeAt(0)):null;
  const file=bytes?{body:bytes,size:bytes.length}:await env.BUCKET.get(mediaKey);if(!file||!file.body||!file.size||file.size>40*1024*1024)return json({error:'Upload an MP4 up to 40 MB in After Dark.'},400);
  const booking=await change(env,rows=>{const existing=rows.find(p=>p.id===id);if(existing)return {existing:true,post:existing};const p={id,channel:'youtube',status:'sending',title,caption,media,mediaKind:'video',due,requestKey:id};rows.push(p);return {existing:false,post:p};});
  if(booking.existing)return json({post:booking.post},booking.post.status==='scheduled'?200:409);
  let videoId;
  try{
    const metadata={snippet:{title,description:caption,categoryId:'28'},status:{privacyStatus:'private',publishAt:new Date(due).toISOString(),selfDeclaredMadeForKids:data.madeForKids}};
    const init=await fetch('https://www.googleapis.com/upload/youtube/v3/videos?uploadType=resumable&part=snippet,status',{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json','X-Upload-Content-Type':'video/mp4','X-Upload-Content-Length':String(file.size)},body:JSON.stringify(metadata),signal:AbortSignal.timeout(20000)});
    if(!init.ok||!init.headers.get('Location'))throw Error('YouTube rejected upload initialization.');const session=new URL(init.headers.get('Location'));if(session.protocol!=='https:'||!['www.googleapis.com','youtube.googleapis.com'].includes(session.hostname)||session.username||session.password)throw Error('Unexpected upload server.');
    const uploaded=await fetch(session,{method:'PUT',headers:{Authorization:'Bearer '+token,'Content-Type':'video/mp4','Content-Length':String(file.size)},body:file.body,signal:AbortSignal.timeout(90000)}),receipt=await uploaded.json();
    if(!uploaded.ok||!/^[A-Za-z0-9_-]{11}$/.test(receipt.id))throw Error('No confirmed YouTube upload receipt. Check YouTube Studio before retrying.');videoId=receipt.id;
    const verified=receipt.status?.privacyStatus==='private'&&Date.parse(receipt.status.publishAt)===due;
    const post=await change(env,rows=>{const p=rows.find(x=>x.id===id);Object.assign(p,{videoId,result:videoId,status:verified?'scheduled':'review',everScheduled:verified});return p;});
    if(verified)await rememberCalendarDays(env,[['youtube',lagosDay(due)]]);return json({post},verified?200:409);
  }catch(e){await change(env,rows=>{const p=rows.find(x=>x.id===id);Object.assign(p,{status:'review',...(videoId?{videoId}:{}),result:'Upload not fully confirmed. Check YouTube Studio before retrying.'})});return json({error:'Upload not fully confirmed. Check YouTube Studio before retrying.'},409);}
}
