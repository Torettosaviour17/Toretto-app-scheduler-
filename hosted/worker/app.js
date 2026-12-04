const queueKey='planner/queue-v1';
async function snapshot(env){
  const object=await env.BUCKET.get(queueKey);
  return {rows:object?await object.json():[],etag:object?.etag};
}
async function change(env, edit){
  for(let i=0;i<8;i++){
    const {rows,etag}=await snapshot(env),result=edit(rows);
    const saved=await env.BUCKET.put(queueKey,JSON.stringify(rows),{onlyIf:etag?{etagMatches:etag}:{etagDoesNotMatch:'*'}});
    if(saved)return result;
  }
  throw Error('Queue is busy. Please try again.');
}
function json(data,status=200){return Response.json(data,{status,headers:{'Cache-Control':'no-store'}});}
const metaAccountFields='id,name,account_status,currency,timezone_name,balance,amount_spent,spend_cap,is_prepay_account,disable_reason,business{id,name}';
async function metaAdsRead(token,path,query={}){const u=new URL('https://graph.facebook.com/v27.0/'+path);for(const [k,v] of Object.entries(query))u.searchParams.set(k,String(v));const r=await fetch(u.href,{headers:{Authorization:'Bearer '+token},signal:AbortSignal.timeout(15000)});const data=await r.json();if(!r.ok||data.error){if(query.fields===metaAccountFields&&Number(data.error?.code)===100)return metaAdsRead(token,path,{...query,fields:metaAccountFields.replace(',business{id,name}','')});const code=Number(data.error?.code)||null;throw Object.assign(Error(code===190?'Meta access token expired or was invalidated. Reconnect Meta Ads.':'Meta could not verify this data. Check permissions and account access.'),{metaCode:code});}return data;}
async function metaAdsList(token,path,fields,maxPages=5){let data=[],after;for(let i=0;i<maxPages;i++){const result=await metaAdsRead(token,path,{fields,limit:100,...(after?{after}:{})});if(!Array.isArray(result.data))throw Error('Invalid Meta response');data.push(...result.data);if(!result.paging?.next)return {data,complete:true};after=result.paging?.cursors?.after;if(typeof after!=='string'||after.length>4096)break;}return {data,complete:false};}
function metaAccount(raw){return {adAccountId:String(raw.id),name:String(raw.name||raw.id),currency:String(raw.currency||''),timezone:String(raw.timezone_name||''),accountStatus:Number(raw.account_status)||null,balance:raw.balance??null,amountSpent:raw.amount_spent??null,spendCap:raw.spend_cap??null,prepaid:raw.is_prepay_account??null,disableReason:raw.disable_reason??null,businessId:/^\d{5,30}$/.test(raw.business?.id)?raw.business.id:null,businessName:raw.business?.name||null};}
async function metaAdsDiscover(token){
  const own=await metaAdsList(token,'me/adaccounts',metaAccountFields),accounts=new Map(own.data.filter(a=>/^act_\d{5,30}$/.test(a.id)).map(a=>[a.id,metaAccount(a)])),portfolios=[];let complete=own.complete,warning='';
  let businesses;try{businesses=await metaAdsList(token,'me/businesses','id,name');complete=complete&&businesses.complete}catch{businesses={data:[]};complete=false;warning='Business portfolios could not be read. Check business_management permissions.'}
  for(const b of businesses.data.filter(b=>/^\d{5,30}$/.test(b.id)).slice(0,50)){
    const ids=new Set([...accounts.values()].filter(a=>a.businessId===b.id).map(a=>a.adAccountId));let verified=true;for(const edge of ['owned_ad_accounts','client_ad_accounts']){try{const list=await metaAdsList(token,b.id+'/'+edge,metaAccountFields);complete=complete&&list.complete;for(const raw of list.data.filter(a=>/^act_\d{5,30}$/.test(a.id))){accounts.set(raw.id,metaAccount(raw));ids.add(raw.id)}}catch{verified=false;complete=false}}
    portfolios.push({id:b.id,name:String(b.name||b.id),accountIds:[...ids],verified});
  }
  for(const a of accounts.values())if(a.businessId){let group=portfolios.find(p=>p.id===a.businessId);if(!group){group={id:a.businessId,name:a.businessName||'Business '+a.businessId,accountIds:[],verified:false};portfolios.push(group)}if(!group.accountIds.includes(a.adAccountId))group.accountIds.push(a.adAccountId)}
  const listed=new Set(portfolios.flatMap(p=>p.accountIds));const unassigned=[...accounts.keys()].filter(id=>!listed.has(id));if(unassigned.length)portfolios.push({id:'unassigned',name:'Personal / other accounts',accountIds:unassigned,verified:complete});
  let permissions=[];try{const p=await metaAdsRead(token,'me/permissions');permissions=(p.data||[]).filter(x=>x.status==='granted').map(x=>x.permission)}catch{}
  return {accounts:[...accounts.values()],portfolios,complete,warning,permissions,discoveryVersion:2,verifiedAt:new Date().toISOString()};
}
async function metaAdsKey(identity){return identity?'meta-ads-customer-'+Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(identity.accountId))),x=>x.toString(16).padStart(2,'0')).join(''):'meta-ads'}
async function metaAdsExtendOwnerToken(env,token){const config=await readPrivate(env,'config');if(!config?.appId||!config?.secret)return {token,tokenLifetime:'unverified'};try{const u=new URL('https://graph.facebook.com/v27.0/oauth/access_token');u.search=new URLSearchParams({client_id:config.appId,client_secret:config.secret,grant_type:'fb_exchange_token',fb_exchange_token:token});const response=await fetch(u.href,{signal:AbortSignal.timeout(15000)}),d=await response.json();if(response.ok&&d.access_token&&Number(d.expires_in)>0)return {token:d.access_token,expiresAt:new Date(Date.now()+Number(d.expires_in)*1000).toISOString(),tokenLifetime:'extended'};}catch{}return {token,tokenLifetime:'unverified'};}
function metaAdState(a,now=Date.now()){
  const start=[a.adset?.start_time,a.campaign?.start_time].filter(x=>Number.isFinite(Date.parse(x))).sort((x,y)=>Date.parse(y)-Date.parse(x))[0]||null;
  const end=[a.adset?.end_time,a.campaign?.stop_time].filter(x=>Number.isFinite(Date.parse(x))).sort((x,y)=>Date.parse(x)-Date.parse(y))[0]||null;
  const state=a.effective_status||a.configured_status||'UNKNOWN',parents=[a.adset?.effective_status,a.campaign?.effective_status,a.adset?.status,a.campaign?.status];let status='OTHER';
  if(end&&Date.parse(end)<=now)status='COMPLETED';else if(['ARCHIVED','DELETED'].includes(state))status=state;else if(['PAUSED','CAMPAIGN_PAUSED','ADSET_PAUSED'].includes(state)||parents.some(s=>['PAUSED','CAMPAIGN_PAUSED','ADSET_PAUSED'].includes(s)))status='PAUSED';else if(['DISAPPROVED','WITH_ISSUES','PENDING_REVIEW','PENDING_BILLING_INFO'].includes(state))status='ISSUE';else if(start&&Date.parse(start)>now)status='SCHEDULED';else if(state==='ACTIVE')status='ACTIVE_UNVERIFIED';
  return {id:a.id,name:a.name,status,metaStatus:state,start,end};
}
async function metaAdsRoute(request,env,url,identity=null){
  if(!env.BUCKET)return json({error:'Storage unavailable'},503);
  if(identity&&request.method!=='GET'&&request.headers.get('Origin')!==url.origin)return json({error:'Open After Dark to change your connection.'},403);
  if(request.method!=='GET'&&request.headers.get('Origin')&&request.headers.get('Origin')!==url.origin)return json({error:'Origin mismatch'},403);
  const key=await metaAdsKey(identity);
  const output=(saved,status='connected')=>({status,account:saved.accounts?.[0]||null,accounts:saved.accounts||[],portfolios:saved.portfolios||[],complete:saved.complete??false,warning:saved.warning||'',permissions:saved.permissions||[],verifiedAt:saved.verifiedAt||null,expiresAt:saved.expiresAt||null,tokenLifetime:saved.tokenLifetime||'unverified',tokenKind:saved.tokenKind||'unknown',maintenanceStatus:saved.maintenanceStatus||'setup_required',renewedAt:saved.renewedAt||null,message:status==='connected'?(saved.permissions?.includes('ads_management')?'Connected. Campaign preparation is enabled; delivery requires explicit approval.':'Connected. Read and draft access only.'):'Reconnect to refresh your Meta accounts.'});
  if(request.method==='GET'){
    let saved=await readPrivate(env,key);if(!saved)return json({status:'disconnected'});if(!identity)saved=await metaAdsMaintainOwnerToken(env,saved);
    if(url.searchParams.get('check')==='1'||!saved.accounts||saved.discoveryVersion!==2||Date.now()-Date.parse(saved.verifiedAt||0)>30*60000){try{const next={...saved,...await metaAdsDiscover(saved.token)};await storePrivate(env,key,next);if(!url.searchParams.has('account'))return json(output(next));Object.assign(saved,next)}catch(e){if(url.searchParams.has('account'))return json({error:e.message,metaCode:e.metaCode||null},409);return json({...output(saved,'verification_failed'),message:e.message,metaCode:e.metaCode||null})}}
    const accountId=url.searchParams.get('account');if(accountId){if(!saved.accounts.some(a=>a.adAccountId===accountId))return json({error:'Account is not connected.'},403);try{const raw=await metaAdsRead(saved.token,accountId,{fields:metaAccountFields});if(raw.id!==accountId)throw Error();let ads,timingVerified=true;try{ads=await metaAdsList(saved.token,accountId+'/ads','id,name,effective_status,configured_status,adset{start_time,end_time,status,effective_status},campaign{start_time,stop_time,status,effective_status}',5)}catch{timingVerified=false;ads=await metaAdsList(saved.token,accountId+'/ads','id,name,effective_status,configured_status',5)}const items=ads.data.map(a=>metaAdState(a)),counts={active:0,paused:0,completed:0,scheduled:0,issues:0,other:0};for(const a of items){const key={ACTIVE_UNVERIFIED:'active',PAUSED:'paused',COMPLETED:'completed',SCHEDULED:'scheduled',ISSUE:'issues'}[a.status]||'other';counts[key]++;}return json({account:metaAccount(raw),ads:items,counts,complete:ads.complete,timingVerified,checkedAt:new Date().toISOString()})}catch{return json({error:'Meta could not read this account’s current ads. Check permissions.'},400)}}
    return json(output(saved));
  }
  if(request.method==='DELETE'){await env.BUCKET.delete('fb/'+key);return json({status:'disconnected'});}
  if(request.method!=='POST')return json({error:'Method not allowed'},405);
  const data=await request.json(),token=typeof data.token==='string'?data.token.trim():'';if(!token||token.length>4096||/\s/.test(token))return json({error:'Enter a valid Marketing API token.'},400);
  try{const lifetime=identity?{token,tokenLifetime:'unverified'}:await metaAdsConnectOwnerToken(env,token,data.tokenMode||'auto');const discovered=await metaAdsDiscover(lifetime.token),credentials={...lifetime,...discovered,permissions:[...new Set([...(lifetime.permissions||[]),...(discovered.permissions||[])])]};await storePrivate(env,key,credentials);return json(output(credentials));}catch(e){return json({error:data.tokenMode==='system_user'&&e.safeMessage?e.message:'Unable to verify Meta access. Check the token, app, ads_read and business_management permissions.'},400)}
}
const META_OBJECTIVES=['OUTCOME_AWARENESS','OUTCOME_TRAFFIC','OUTCOME_ENGAGEMENT','OUTCOME_LEADS','OUTCOME_APP_PROMOTION','OUTCOME_SALES'];
async function metaDraftsRoute(request,env,url,identity=null){
  if(!env.BUCKET)return json({error:'Storage unavailable'},503);
  if(request.method!=='GET'&&request.headers.get('Origin')&&request.headers.get('Origin')!==url.origin)return json({error:'Origin mismatch'},403);
  const key=await metaAdsKey(identity);let saved=await readPrivate(env,key);if(saved&&!identity)saved=await metaAdsMaintainOwnerToken(env,saved);if(!saved?.accounts)return json({error:'Connect Meta Ads first'},409);
  const storeKey='meta-ads-drafts/'+key,read=async()=>{const record=await env.BUCKET.get(storeKey);return {record,rows:record?await record.json():[]}};
  const update=async edit=>{for(let i=0;i<8;i++){const {record,rows}=await read();const result=edit(rows);if(await env.BUCKET.put(storeKey,JSON.stringify(rows),{onlyIf:record?{etagMatches:record.etag}:{etagDoesNotMatch:'*'}}))return result;}throw Error('Drafts are busy. Try again.');};
  if(request.method==='GET'){const account=url.searchParams.get('account');if(account&&!saved.accounts.some(a=>a.adAccountId===account))return json({error:'Account is not connected'},403);if(url.searchParams.has('assets')||url.searchParams.has('insights')){const a=saved.accounts.find(x=>x.adAccountId===account);if(!a)return json({error:'Select an account'},400);try{return json(url.searchParams.has('assets')?await metaCampaignAssets(saved,a):await metaAdsRead(saved.token,a.adAccountId+'/insights',{fields:'spend,impressions,reach,clicks,cpc,cpm,ctr,actions',date_preset:'last_7d'}))}catch(e){return json({error:e.message},409)}}return json({drafts:(await read()).rows.filter(d=>!account||d.adAccountId===account)});}
  if(request.method!=='POST')return json({error:'Method not allowed'},405);
  const data=await request.json(),account=saved.accounts.find(a=>a.adAccountId===data.adAccountId);if(!account)return json({error:'Choose a connected ad account'},403);
  if(data.action==='stage'){
    if(identity)return json({error:'Customer Meta campaign creation is not open yet'},403);
    if(data.confirmation!=='CREATE_PAUSED_CAMPAIGN'||!saved.permissions?.includes('ads_management'))return json({error:'Confirm the paused campaign and grant ads_management first'},403);
    let draft;try{draft=await update(rows=>{const d=rows.find(d=>d.id===data.id&&d.adAccountId===account.adAccountId);if(!d||d.providerIds||d.stageStatus==='sending'||d.stageStatus==='review')throw Error('Draft not available for staging');d.stageStatus='sending';return {...d}})}catch(e){return json({error:e.message},409)}
    try{
      let path=account.adAccountId+'/campaigns',body={name:draft.title,objective:draft.objective,status:'PAUSED',special_ad_categories:draft.specialCategory==='NONE'?[]:[draft.specialCategory]};
      if(draft.metaCampaignId){const existing=await metaAdsRead(saved.token,draft.metaCampaignId,{fields:'id,account_id,status,objective'});if(String(existing.account_id)!==account.adAccountId.slice(4)||existing.status!=='PAUSED'||existing.objective!==draft.objective)throw Error('Only paused campaigns on this account can be edited; objective changes require a new draft.');path=draft.metaCampaignId;body={name:draft.title,status:'PAUSED'};}
      const r=await fetch('https://graph.facebook.com/v27.0/'+path,{method:'POST',headers:{Authorization:'Bearer '+saved.token,'Content-Type':'application/json'},body:JSON.stringify(body),signal:AbortSignal.timeout(30000)}),receipt=await r.json();if(!r.ok||receipt.error||(!draft.metaCampaignId&&!/^\d+$/.test(receipt.id)))throw Error('Meta rejected paused campaign staging. Review in Ads Manager.');
      const staged=await update(rows=>{const d=rows.find(x=>x.id===draft.id&&x.adAccountId===account.adAccountId);Object.assign(d,{stageStatus:'paused',metaCampaignId:draft.metaCampaignId||receipt.id});return d});return json({draft:staged});
    }catch(e){await update(rows=>{const d=rows.find(x=>x.id===draft.id);if(d)d.stageStatus='review'});return json({error:e.message},409)}
  }
  if(['prepare_full','activate_full'].includes(data.action)){
    if(identity||!saved.permissions?.includes('ads_management'))return json({error:'Owner and ads_management required'},403);
    const activate=data.action==='activate_full';
    if(activate?(request.headers.get('Origin')!==url.origin||data.confirmation!=='APPROVE_LIFETIME_SPEND'||data.fundingConfirmed!==true):data.confirmation!=='PREPARE_PAUSED_CAMPAIGN')return json({error:'Explicit confirmation required'},403);
    let draft;try{draft=await update(rows=>{const d=rows.find(x=>x.id===data.id&&x.adAccountId===account.adAccountId);if(!d||['sending','review','preparing_full','activating','submitted'].includes(d.stageStatus)||d.metaCampaignId&&!d.providerIds)throw Error('Draft unavailable; review existing campaign in Meta');metaFullValidation(d,account);if(activate&&(d.stageStatus!=='ready'||Number(data.budget)!==d.budget||data.currency!==d.currency||data.startTime!==d.startTime||data.endTime!==d.endTime))throw Error('Approval must match the complete prepared draft');if(!activate&&d.stageStatus==='ready')throw Error('Already prepared');d.stageStatus=activate?'activating':'preparing_full';return {...d}})}catch(e){return json({error:e.message},409)}
    try{let receipt;if(activate)receipt=await metaActivateVerified(saved,account,draft);else{if(!draft.providerIds?.campaign){const assets=await metaCampaignAssets(saved,account),page=assets.pages.find(p=>p.id===draft.pageId);if(!page||draft.placements.includes('instagram')&&page.instagram?.id!==draft.instagramId)throw Error('Page or Instagram account not eligible for this ad account.');}receipt=await metaPrepareStep(env,saved,account,draft);}
      const result=await update(rows=>{const d=rows.find(x=>x.id===draft.id);if(activate){Object.assign(d,receipt,{stageStatus:'submitted'});}else{const {waiting,...ids}=receipt;d.providerIds={...d.providerIds,...ids};d.metaCampaignId=d.providerIds.campaign||null;d.stageStatus=d.providerIds.ad?'ready':'building';}return d});return json({draft:result,waiting:receipt.waiting===true});
    }catch(e){await update(rows=>{const d=rows.find(x=>x.id===draft.id);if(d)d.stageStatus='review'});return json({error:e.message},409)}
  }
  if(data.action!=='save'&&data.action!=='delete')return json({error:'Unknown draft action'},400);
  try{const result=await update(rows=>{const prior=data.id?rows.find(d=>d.id===data.id&&d.adAccountId===account.adAccountId):null;if(data.id&&!prior)throw Error('Draft not found');if(prior?.providerIds||['sending','review','preparing_full','activating','submitted'].includes(prior?.stageStatus))throw Error('Campaign is being staged');if(data.action==='delete'){if(!prior||prior.metaCampaignId||prior.stageStatus==='review')throw Error('Only unstaged drafts can be removed');rows.splice(rows.indexOf(prior),1);return {removed:true}}if(typeof data.title!=='string'||!data.title.trim()||data.title.length>200||!META_OBJECTIVES.includes(data.objective))throw Error('Enter a campaign name and objective');const budget=Number(data.budget);if(!Number.isFinite(budget)||budget<=0||budget>1000000000)throw Error('Enter a valid planned budget');const category=data.specialCategory||'NONE';if(!['NONE','HOUSING','EMPLOYMENT','FINANCIAL_PRODUCTS_SERVICES','ISSUES_ELECTIONS_POLITICS'].includes(category))throw Error('Invalid category');if(prior?.metaCampaignId&&prior.objective!==data.objective)throw Error('Objective cannot change on a staged campaign');const media=String(data.media||'').slice(0,2000),destination=String(data.destination||'').slice(0,2000);for(const link of [media,destination])if(link){const u=new URL(link);if(u.protocol!=='https:'||u.username||u.password)throw Error('Use public HTTPS URLs');}if(!prior&&rows.length>=200)throw Error('Draft limit reached');const draft={...metaCampaignOptions(data,prior),id:prior?.id||crypto.randomUUID(),adAccountId:account.adAccountId,title:data.title.trim(),objective:data.objective,budget,currency:account.currency,budgetType:data.budgetType==='Daily'?'Daily':'Lifetime',specialCategory:category,placements:Array.isArray(data.placements)?[...new Set(data.placements.filter(x=>['facebook','instagram'].includes(x)))]:[],caption:String(data.caption||'').slice(0,2200),media,destination,start:String(data.start||'').slice(0,10),end:String(data.end||'').slice(0,10),updatedAt:new Date().toISOString(),stageStatus:prior?.stageStatus||'draft',metaCampaignId:prior?.metaCampaignId||null};if(prior)Object.assign(prior,draft);else rows.push(draft);return {draft}});return json(result)}catch(e){return json({error:e.message},400)}
}
function instagramPhotoError(bytes){
  if(bytes.length>8*1024*1024)return 'Instagram photos must be 8 MB or smaller.';
  if(bytes[0]!==255||bytes[1]!==216)return 'Instagram requires a JPEG photo. Upload it in the Instagram composer for automatic conversion.';
  for(let i=2;i+8<bytes.length;){
    if(bytes[i++]!==255)break;while(bytes[i]===255)i++;const marker=bytes[i++];if(marker===218||marker===217)break;
    const length=bytes[i]*256+bytes[i+1];if(length<2||i+length>bytes.length)break;
    if([192,193,194,195,197,198,199,201,202,203,205,206,207].includes(marker)&&length>=8){
      const height=bytes[i+3]*256+bytes[i+4],width=bytes[i+5]*256+bytes[i+6];
      if(width<320||width>1440||!height||width/height<.8||width/height>1.91)return 'Instagram needs 320–1440 px wide and a 4:5 to 1.91:1 aspect ratio. Upload the photo in the composer to resize it.';
      return null;
    }i+=length;
  }return 'The JPEG could not be read. Upload the photo again.';
}
function mediaByteRange(header,size){
 if(!header)return null;
 const match=/^bytes=(\d*)-(\d*)$/.exec(header);
 if(!match||!size||!match[1]&&!match[2])return false;
 const start=match[1]?Number(match[1]):Math.max(0,size-Number(match[2])),end=match[1]&&match[2]?Math.min(size-1,Number(match[2])):size-1;
 if(!Number.isSafeInteger(start)||!Number.isSafeInteger(end)||start<0||start>=size||end<start)return false;
 return {start,end,length:end-start+1};
}
function mediaRangeHeaders(headers,range,size){
 headers['Accept-Ranges']='bytes';
 if(range){headers['Content-Range']='bytes '+range.start+'-'+range.end+'/'+size;headers['Content-Length']=String(range.length);}
 return headers;
}
async function handle(request,env){
  const url=new URL(request.url);
  url.protocol='https:';
  url.host='toretto-post-desk.cloudlesspoppy8.chatgpt.site';
  const path=url.pathname;
  if(['GET','HEAD'].includes(request.method)&&Object.hasOwn(VIDEO_ASSETS,path)){
    const bytes=Uint8Array.from(atob(VIDEO_ASSETS[path]),c=>c.charCodeAt(0)),headers={'Content-Type':'video/mp4','Content-Length':String(bytes.length),'Cache-Control':'public,max-age=31536000,immutable','X-Content-Type-Options':'nosniff'};
    const range=mediaByteRange(request.headers.get('Range'),bytes.length);if(range===false)return new Response(null,{status:416,headers:{'Content-Range':'bytes */'+bytes.length,'Accept-Ranges':'bytes'}});
    return new Response(request.method==='HEAD'?null:range?bytes.subarray(range.start,range.end+1):bytes,{status:range?206:200,headers:mediaRangeHeaders(headers,range,bytes.length)});
  }
  if(['GET','HEAD'].includes(request.method)&&Object.hasOwn(CAMPAIGN_ASSETS,path))return new Response(request.method==='HEAD'?null:Uint8Array.from(atob(CAMPAIGN_ASSETS[path]),c=>c.charCodeAt(0)),{headers:{'Content-Type':'image/jpeg','Cache-Control':'public,max-age=86400','X-Content-Type-Options':'nosniff'}});
  if(['GET','HEAD'].includes(request.method)&&Object.hasOwn(BRAND_ASSETS,path))return new Response(request.method==='HEAD'?null:BRAND_ASSETS[path],{headers:{'Content-Type':'image/svg+xml','Cache-Control':'public,max-age=86400','X-Content-Type-Options':'nosniff','Content-Security-Policy':"default-src 'none'; style-src 'unsafe-inline'"}});
  if(path==='/webhooks/whatsapp')return waWebhook(request,env,url);
  if(path==='/mcp')return mcpRoute(request,env);
  if(request.method==='GET'&&['/privacy','/data-deletion'].includes(path))return new Response(path==='/privacy'?PRIVACY_PAGE:DELETION_PAGE,{headers:{'Content-Type':'text/html; charset=utf-8','Cache-Control':'public,max-age=300'}});
  if(request.method==='GET'&&path==='/support')return new Response(SUPPORT_PAGE,{headers:{'Content-Type':'text/html; charset=utf-8','Cache-Control':'public,max-age=300','X-Content-Type-Options':'nosniff'}});
  if(['GET','HEAD'].includes(request.method)&&path.startsWith('/media/')){
    if(!/^\/media\/[a-f0-9-]+\.(png|jpg|webp|mp4)$/.test(path))return json({error:'Not found'},404);
    if(path.endsWith('.mp4')&&(request.headers.has('Range')||request.method==='HEAD')){
      const key=path.slice(1),meta=await env.BUCKET.head(key);if(!meta)return json({error:'Not found'},404);
      const range=mediaByteRange(request.headers.get('Range'),meta.size);if(range===false)return new Response(null,{status:416,headers:{'Content-Range':'bytes */'+meta.size,'Accept-Ranges':'bytes'}});
      const headers=mediaRangeHeaders({'Content-Type':'video/mp4','Content-Length':String(meta.size),'Cache-Control':'public,max-age=31536000,immutable','X-Content-Type-Options':'nosniff'},range,meta.size);
      if(request.method==='HEAD')return new Response(null,{status:range?206:200,headers});
      const part=await env.BUCKET.get(key,range?{range:{offset:range.start,length:range.length}}:undefined);if(!part)return json({error:'Not found'},404);
      return new Response(part.body,{status:range?206:200,headers});
    }
    const file=await env.BUCKET.get(path.slice(1));if(!file)return json({error:'Not found'},404);
    const headers={'Content-Type':file.httpMetadata?.contentType||'application/octet-stream','Cache-Control':'public,max-age=31536000,immutable','X-Content-Type-Options':'nosniff'};if(path.endsWith('.mp4'))headers['Accept-Ranges']='bytes';if(Number.isFinite(file.size))headers['Content-Length']=String(file.size);
    return new Response(request.method==='HEAD'?null:file.body,{headers});
  }
  if(['GET','HEAD'].includes(request.method)&&PWA[path])return new Response(request.method==='HEAD'?null:PWA[path].base64?Uint8Array.from(atob(PWA[path].base64),c=>c.charCodeAt(0)):PWA[path].body,{headers:{'Content-Type':PWA[path].type,'Cache-Control':'no-cache','Service-Worker-Allowed':'/'}});
  if(request.method==='GET'&&path==='/connections'){
    if(!customerIdentity(request))return new Response('<p>Sign in to After Dark to manage connections.</p><a href="/app" target="_top">Open your account</a>',{status:401,headers:{'Content-Type':'text/html; charset=utf-8'}});
    return new Response(CONNECTIONS_PAGE,{headers:{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store','Content-Security-Policy':"default-src 'self'; frame-ancestors 'self'; object-src 'none'; base-uri 'none'"}});
  }
  if(path==='/api/chatgpt')return chatGPTRoute(request,env,url);
  if(request.method==='GET'&&path==='/membership')return new Response('<!doctype html><meta name=viewport content=width=device-width,initial-scale=1><title>After Dark membership</title><main style="font:16px/1.6 system-ui;max-width:640px;margin:12vh auto;padding:24px"><h1>ChatGPT access</h1><p>ChatGPT tools require an active After Dark Pro membership and the permissions you authorize. Customer publishing is not open yet. Billing is not live.</p><p>Your ChatGPT subscription is separate from your After Dark membership.</p><a href=/app#connections>Account connections</a></main>',{headers:{'Content-Type':'text/html; charset=utf-8'}});
  const owner=request.headers.get('oai-authenticated-user-email')?.toLowerCase()==='torettosavads1@gmail.com';
  if (request.method === 'GET' && path === '/api/public/pricing') return publicPricing(env);
  if (path === '/api/customer/waitlist') {
    return joinCustomerWaitlist(request, env, url, customerIdentity(request), owner);
  }
  if(path==='/api/customer/meta-ads'){const identity=customerIdentity(request);return identity&&!owner?metaAdsRoute(request,env,url,identity):json({error:'Customer sign-in required'},403);}
  if(path==='/api/customer/meta-ads/drafts'){const identity=customerIdentity(request);return identity&&!owner&&(request.method==='GET'||request.headers.get('Origin')===url.origin)?metaDraftsRoute(request,env,url,identity):json({error:'Customer sign-in required'},403);}
  if (request.method === 'GET') {
    if (path === '/entry') {
      const destination = owner ? '/owner' : customerIdentity(request) ? '/app' : '/welcome';
      return new Response(null, {status:302, headers:{Location:destination, 'Cache-Control':'no-store'}});
    }
    if (path === '/app') {
      if (owner) return Response.redirect(url.origin + '/owner', 302);
      return customerIdentity(request) ? customerHtml() : customerSignIn(url);
    }
    if (['/signin', '/create-account'].includes(path)) {
      if (owner || customerIdentity(request)) return Response.redirect(url.origin + '/app', 302);
      return customerHtml();
    }
    if (path === '/welcome' || (path === '/' && !owner)) return customerHtml();
    if (Object.hasOwn(CUSTOMER_ASSETS, path)) {
      const asset = CUSTOMER_ASSETS[path];
      return new Response(asset.body, {headers:{
        'Content-Type': asset.type + '; charset=utf-8',
        'Cache-Control': 'public, max-age=31536000, immutable',
        'X-Content-Type-Options': 'nosniff',
      }});
    }
  }
  const runner=path==='/api/tick' && env.SCHEDULER_RUN_KEY && request.headers.get('X-Run-Token')===env.SCHEDULER_RUN_KEY;
  const queueRequest = ['/api/posts','/api/media','/api/audit','/api/connection-check','/api/visibility'].includes(path) && ['GET','POST'].includes(request.method);
  const plannerCancellation = request.method === 'DELETE' && /^\/api\/posts\/[a-f0-9-]{36}$/.test(path);
  const chatPlanner = (queueRequest || plannerCancellation) && !request.headers.has('Origin') && env.SCHEDULER_RUN_KEY &&
    request.headers.get('X-Planner-Token') === env.SCHEDULER_RUN_KEY;
  if(!owner && !runner && !chatPlanner){
    if(request.method==='GET' && ['/owner', '/facebook','/facebook/callback'].includes(path) && !request.headers.has('oai-authenticated-user-id'))
      return Response.redirect(url.origin+'/signin-with-chatgpt?return_to='+encodeURIComponent(url.pathname+url.search),302);
    if(request.method==='GET' && ['/owner', '/facebook','/facebook/callback'].includes(path))
      return new Response('<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><title>Switch account</title><main style="max-width:32rem;margin:12vh auto;padding:20px;font:18px/1.5 system-ui"><h1>Switch ChatGPT account</h1><p>This account does not own After Dark Scheduler. Use the ChatGPT account that created this planner.</p><a href="/signout-with-chatgpt?return_to=%2Ffacebook">Use a different account</a></main>',{status:403,headers:{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store'}});
    return json({error:'Owner sign-in required'},403);
  }
  // Deployment fingerprint: compare this endpoint on the live site to the current source.
  if(path==='/api/build-info'&&request.method==='GET')return json({release:'after-dark-x-mobile-20261203-r2',features:['owner-x-oauth','mobile-nav-fixed'],source:'github-main'});
  if(request.method==='GET' && ['/', '/owner'].includes(path))return new Response(PAGE,{headers:{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store', 'X-After-Dark-Release':'after-dark-x-mobile-20261203-r2'}});
  if(!env.BUCKET)return json({error:'Queue storage is unavailable'},503);
  // Owner-only, read-only export of non-secret bucket records for migration.
  // Deliberately excludes credentials, OAuth tokens, session material and binary media.
  // Cursor is a bucket key; consumers can page without asking the owner to copy rows.
  if(path==='/api/migration/export' && request.method==='GET'){
    if(!owner)return json({error:'Owner sign-in required'},403);
    const cursor=url.searchParams.get('cursor')||'';
    if(cursor.length>1024)return json({error:'Invalid cursor'},400);
    const page=await env.BUCKET.list({limit:100,cursor:cursor||undefined});
    const blocked=/(token|secret|credential|session|oauth|auth|password|private|fb\\/|instagram\\/|youtube\\/|x\\/)/i;
    const objects=[];
    for(const entry of page.objects||[]){
      if(blocked.test(entry.key)||entry.key.startsWith('media/'))continue;
      const object=await env.BUCKET.get(entry.key);
      if(!object||object.size>1024*1024)continue;
      const value=await object.text();
      objects.push({key:entry.key,value});
    }
    return new Response(JSON.stringify({objects,cursor:page.truncated?page.cursor:null,hasMore:Boolean(page.truncated),scope:'non_secret_text_only'}),{headers:{'Content-Type':'application/json','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
  }
  if(path==='/api/admin')return owner?adminRoute(request,env,url):json({error:'Owner sign-in required'},403);
  if(path==='/api/drafts')return owner?ownerDraftRoute(request,env,url):json({error:'Owner sign-in required'},403);
  if(path==='/api/whatsapp')return owner?waOwnerRoute(request,env,url):json({error:'Owner sign-in required'},403);
  if(path==='/api/instagram')return owner&&(!request.headers.has('Origin')||request.headers.get('Origin')===url.origin)?igOwnerRoute(request,env):json({error:'Owner sign-in required'},403);
  if(path==='/api/customer/youtube'||path==='/api/customer/youtube/callback')return customerYouTubeRoute(request,env,url,customerIdentity(request));
  if(path==='/api/owner/x'||path==='/api/owner/x/callback')return owner?xOwnerRoute(request,env,url):json({error:'Owner sign-in required'},403);
  if(path==='/api/youtube'||path==='/api/youtube/callback')return owner?youtubeRoute(request,env,url):json({error:'Owner sign-in required'},403);
  if(path==='/api/meta-ads')return owner&&(!request.headers.has('Origin')||request.headers.get('Origin')===url.origin)?metaAdsRoute(request,env,url):json({error:'Owner sign-in required'},403);
  if(path==='/api/meta-ads/drafts')return owner&&(!request.headers.has('Origin')||request.headers.get('Origin')===url.origin)?metaDraftsRoute(request,env,url):json({error:'Owner sign-in required'},403);
  if(path==='/api/calendar-history'){
    if(!owner)return json({error:'Owner sign-in required'},403);
    if(request.method==='GET')return json(await maintainPostHistory(env));
    if(request.method==='POST'&&(!request.headers.has('Origin')||request.headers.get('Origin')===url.origin)){const body=await request.json();if(!calendarChannels.includes(body.channel)||!Array.isArray(body.days)||body.days.length>1000||body.days.some(d=>typeof d!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(d)||!Number.isFinite(Date.parse(d))))return json({error:'Invalid calendar dates'},400);return json({days:await rememberCalendarDays(env,body.days.map(d=>[body.channel,d]))});}
    return json({error:'Method not allowed'},405);
  }
  if(path==='/api/instagram/posts'&&request.method==='GET'){if(!owner)return json({error:'Owner sign-in required'},403);const history=await maintainPostHistory(env);return json({posts:(await snapshot(env)).rows.filter(p=>p.channel==='instagram'&&!['dismissed','cancelled'].includes(p.status)),calendarDays:history.days.instagram||[],delivery:await instagramDeliveryStatus(env,true)});}
  if(path==='/facebook'||path.startsWith('/facebook/'))return facebookRoute(request,env,url);
  const page=await readPrivate(env,'page');
  const fbEnv=page?{META_TOKEN:page.token,FACEBOOK_PAGE_ID:page.id,META_GRAPH_VERSION:page.version}:env;
  const ig=await readPrivate(env,'instagram');
  const igEnv=ig?{META_TOKEN:ig.token,INSTAGRAM_ACCOUNT_ID:ig.id,META_GRAPH_VERSION:ig.version}:{};
  const providerEnv=c=>c==='facebook'?fbEnv:c==='instagram'?igEnv:env;
  const channels=['facebook','instagram','x'];
  if(path==='/api/visibility'&&request.method==='GET')return json(await inspectVisibility(env,fbEnv,(await snapshot(env)).rows));
  if(path==='/api/connection-check'&&request.method==='GET'){
    const pending=await readPrivate(env,'pending'),c=await readPrivate(env,'config');
    const check=async(path,token)=>{if(!token)return {ok:false,error:'No saved connection'};const r=await fetch('https://graph.facebook.com/'+fbEnv.META_GRAPH_VERSION+path,{headers:{Authorization:'Bearer '+token},signal:AbortSignal.timeout(15000)});const d=await r.json();return {ok:r.ok,error:d.error?{code:d.error.code,message:String(d.error.message).replaceAll(token,'[redacted]')}:null,...(r.ok?{data:d.data||{id:d.id,name:d.name}}:{})}};
    const pageCheck=await check('/me?fields=id,name',page?.token),permissionCheck=await check('/me/permissions',pending?.token);
    return json({checkedAt:new Date().toISOString(),pageCheck,permissionCheck,appId:c?.appId});
  }

  if(request.method==='GET'&&path==='/api/audit'){
    const access=await schedulerFacebookHealth(env,fbEnv);
    if(access.status!=='connected')return json({error:access.message,facebookConnection:access},access.status==='unavailable'?503:409);
    try{
      return json(await facebookAudit(fbEnv,url.searchParams.get('day')||lagosDay()));
    }catch(error){
      if(!facebookCredentialRejected(error.metaCode))throw error;
      const blocked=await pauseFacebookRequests(env,fbEnv,error.metaCode);
      return json({error:error.message,facebookConnection:blocked},409);
    }
  }
  if(request.method==='GET' && path==='/api/posts'){
    const [priorState,initialConnection]=await Promise.all([snapshot(env),schedulerFacebookHealth(env,fbEnv)]);
    let facebookConnection=initialConnection;
    const readForMaintenance=async (provider,path)=>{
      if(facebookConnection.status!=='connected')return {ok:false};
      const result=await graphRead(provider,path);
      if(facebookCredentialRejected(result.error?.code)){
        facebookConnection=await pauseFacebookRequests(env,provider,result.error.code);
      }
      return result;
    };
    const history=await maintainPostHistory(env);
    const cleanup={archived:history.removed,localMediaDeleted:history.mediaDeleted};
    const allRows=(await snapshot(env)).rows;
    const rows=allRows.filter(p=>p.status!=='dismissed' && (p.status!=='archived'||url.searchParams.get('includeArchived')==='1'));
    const checks=rows.filter(p=>p.channel==='facebook'&&facebookConnection.status==='connected'&&p.status==='scheduled'&&((p.due<=Date.now()&&Date.now()-(Date.parse(p.confirmedAt)||0)>=facebookHealthTtl)||url.searchParams.get('verify')==='1')).slice(0,20);
    for(const p of checks){try{
      if(facebookConnection.status!=='connected')break;
      const {ok,data}=await readForMaintenance(fbEnv,encodeURIComponent(p.result)+'?fields=is_published,scheduled_publish_time,created_time,is_hidden,privacy,permalink_url');
      if(ok&&typeof data.is_published==='boolean'){
        const patch={facebookPublished:data.is_published,facebookScheduledTime:data.scheduled_publish_time||null,confirmedAt:new Date().toISOString(),timelineHidden:data.is_hidden===true,privacy:data.privacy?.value||null,permalink:data.permalink_url||p.permalink||'',publicVisibility:'not_verified',...(data.is_published?{status:'published',publishedAt:new Date(Math.max(Date.parse(data.created_time)||p.due,p.due)).toISOString()}:{})};
        await change(env,all=>{const current=all.find(x=>x.id===p.id);if(current?.status==='scheduled')Object.assign(current,patch)});Object.assign(p,patch);
      }
    }catch{/* Preserve the confirmed schedule during temporary read failures. */}}
    return json({posts:rows.sort((a,b)=>a.due-b.due),cleanup,calendarDays:history.days,facebookConnection,archivedCount:allRows.filter(p=>p.status==='archived').length,configured:channels.filter(c=>configured(c,providerEnv(c))),facebookDiagnostic:await readPrivate(env,'diagnostic')});
  }
  if(request.headers.has('Origin') && request.headers.get('Origin')!==url.origin)return json({error:'Origin mismatch'},403);
  if(request.method==='POST'&&path==='/api/media'){
    const type=request.headers.get('content-type')?.split(';')[0],ext={'image/png':'png','image/jpeg':'jpg','image/webp':'webp','video/mp4':'mp4'}[type];
    if(!ext)return json({error:'Choose a JPG, PNG, WebP or MP4 file.'},415);
    const max=ext==='mp4'?40*1024*1024:10*1024*1024;
    if(Number(request.headers.get('content-length'))>max)return json({error:'File too large: photos up to 10 MB, videos up to 40 MB.'},413);
    const reader=request.body?.getReader();if(!reader)return json({error:'Empty file'},400);
    const chunks=[];let size=0;while(true){const {done,value}=await reader.read();if(done)break;size+=value.length;if(size>max){await reader.cancel();return json({error:'File too large'},413)}chunks.push(value)}
    if(!size)return json({error:'Empty file'},400);
    const bytes=new Uint8Array(size);let offset=0;for(const part of chunks){bytes.set(part,offset);offset+=part.length}
    if(url.searchParams.get('instagram')==='1'){const error=type==='image/jpeg'?instagramPhotoError(bytes):'Instagram requires a JPEG photo.';if(error)return json({error},400);}
    const key='media/'+crypto.randomUUID()+'.'+ext;await env.BUCKET.put(key,bytes,{httpMetadata:{contentType:type}});
    return json({url:url.origin+'/'+key,mediaKind:ext==='mp4'?'video':'image'},201);
  }
  if(request.method==='POST' && path==='/api/posts'){
    if(!request.headers.get('content-type')?.startsWith('application/json'))return json({error:'JSON required'},415);
    const body=await request.json(),due=Date.parse(body.at),selected=Array.isArray(body.channels)?[...new Set(body.channels)]:[];
    if(!selected.length || selected.some(c=>!channels.includes(c)) || !Number.isFinite(due)||due<=Date.now()||typeof body.caption!=='string'||(!body.caption.trim()&&!body.media)||body.caption.length>63000)return json({error:'Choose channels, a future date and a caption.'},400);
    const requestKey=body.requestKey||'';
    if(requestKey&&!/^[a-zA-Z0-9_-]{1,100}$/.test(requestKey))return json({error:'Invalid request key'},400);
    if(requestKey){const existing=(await snapshot(env)).rows.filter(p=>p.requestKey===requestKey);if(existing.length)return json({posts:existing,ids:existing.map(p=>p.id),alreadyExists:true},200);}
    const dailyDate=body.dailyDate||'';
    if(dailyDate&&(!/^\d{4}-\d{2}-\d{2}$/.test(dailyDate)||lagosDay(due)!==dailyDate||!requestKey||!body.media||body.mediaKind==='video'||selected.length!==1||selected[0]!=='facebook'))return json({error:'Daily top-ups require a unique request key, image, Facebook and a matching Lagos date.'},400);
    const media=body.media||'';
    if(selected.includes('instagram')&&(!(body.mediaKind==='video'?/^https:\/\/[^\s]+\.mp4(?:[?#][^\s]*)?$/i:/^https:\/\/[^\s]+\.jpe?g(?:[?#][^\s]*)?$/i).test(media)||[...body.caption].length>2200))return json({error:'Instagram scheduling supports JPEG photos and MP4 Reels with captions up to 2200 characters.'},400);
    if(selected.includes('instagram')){if(!owner)return json({error:'Instagram scheduling is owner-only'},403);const key=localMediaKey(media);if(key){const object=await env.BUCKET.get(key);if(!object)return json({error:'This uploaded image is no longer available. Upload it again.'},400);if(body.mediaKind==='video'){if(object.size>40*1024*1024)return json({error:'Reels must be 40 MB or smaller.'},400);}else{if(object.size>8*1024*1024)return json({error:'Instagram photos must be 8 MB or smaller.'},400);const error=instagramPhotoError(new Uint8Array(await object.arrayBuffer()));if(error)return json({error},400);}}const health=await igHealth(env);if(health.status!=='connected')return json({error:'Reconnect Instagram before scheduling.'},409);const saved=await igExtendToken(env);if(saved?.expiresAt&&Date.parse(saved.expiresAt)<=due+3600000)return json({error:'Instagram authorization expires before this post can be delivered. Reconnect Instagram first.'},409);}
    if((media && !/^https:\/\//i.test(media))||(selected.includes('instagram')&&!media)||(selected.includes('x')&&(media||[...body.caption].length>280)))return json({error:'Instagram needs public HTTPS media. X accepts text up to 280 characters.'},400);
    if(selected.some(c=>!configured(c,providerEnv(c))))return json({error:'Connect the selected account first.'},400);
    if(due<Date.now()+660000)return json({error:'Choose a time at least 11 minutes from now.'},400);
    if(due>Date.now()+28*86400000)return json({error:'Facebook scheduling currently supports the next 28 days.'},400);
    if(body.mediaKind==='video'&&!media)return json({error:'Upload a video first.'},400);
    if(selected.includes('facebook')){
      const access=await schedulerFacebookHealth(env,fbEnv);
      if(access.status!=='connected')return json({error:access.message,facebookConnection:access},access.status==='unavailable'?503:409);
    }
    const posts=selected.map(channel=>({id:crypto.randomUUID(),channel,due,caption:body.caption,media,mediaKind:body.mediaKind==='video'?'video':'image',status:'preparing',...(requestKey?{requestKey}:{}),...(dailyDate?{dailyDate}:{})}));
    let audit=null;
    if(dailyDate){
      try{audit=await facebookAudit(fbEnv,dailyDate);}
      catch(error){
        if(!facebookCredentialRejected(error.metaCode))throw error;
        const blocked=await pauseFacebookRequests(env,fbEnv,error.metaCode);
        return json({error:error.message,facebookConnection:blocked},409);
      }
    }
    const reserved=await change(env,rows=>{
      if(requestKey){const existing=rows.filter(p=>p.requestKey===requestKey);if(existing.length)return {existing};}
      if(audit){const ids=new Set([...audit.published,...audit.scheduled].filter(p=>p.hasImage).map(p=>p.id));let count=ids.size;
        for(const p of rows)if(p.channel==='facebook'&&p.media&&p.mediaKind!=='video'&&lagosDay(p.due)===dailyDate&&['preparing','scheduled','published','review'].includes(p.status)&&!ids.has(p.result))count++;
        if(count>=20)return {full:true};
      }
      rows.push(...posts);return {ok:true};
    });
    if(reserved.existing)return json({posts:reserved.existing,ids:reserved.existing.map(p=>p.id),alreadyExists:true});
    if(reserved.full)return json({error:'This day already has 20 image posts published, reserved or scheduled. Check the audit before adding more.'},409);
    for(const p of posts){
      try{if(p.channel==='instagram'){p.status='queued';}else{if(p.channel!=='facebook')throw Error('This planner currently supports Facebook and Instagram only.');p.result=await scheduleFacebook(p,fbEnv);p.status='scheduled';}p.everScheduled=true;}
      catch(e){p.result=e.message;p.status='review';p.facebookErrorCode=e.metaCode;}
      await change(env,rows=>{Object.assign(rows.find(x=>x.id===p.id),p)});
      if(facebookCredentialRejected(p.facebookErrorCode)){
        await pauseFacebookRequests(env,fbEnv,p.facebookErrorCode);
      }
    }
    try{await rememberCalendarDays(env,calendarEntries(posts));}catch{/* The confirmed queue record is the durable source for the next history pass. */}
    return json({posts,ids:posts.map(p=>p.id),error:posts.find(p=>p.status==='review')?.result},posts.some(p=>p.status==='review')?502:201);
  }
  if(request.method==='POST' && /^\/api\/posts\/[a-f0-9-]{36}\/reschedule$/.test(path)){
    if(!owner||request.headers.get('Origin')!==url.origin)return json({error:'Owner sign-in required'},403);
    const id=path.split('/')[3],data=await request.json(),due=Date.parse(data.at);
    if(typeof data.at!=='string'||!/(Z|[+-]\d{2}:\d{2})$/.test(data.at)||!Number.isFinite(due)||due<Date.now()+11*60000||due>Date.now()+28*86400000)return json({error:'Choose a time 11 minutes to 28 days ahead, with a timezone.'},400);
    const p=(await snapshot(env)).rows.find(p=>p.id===id&&!p.customerAccountId);
    if(!p||!['facebook','instagram'].includes(p.channel)||!['scheduled','queued'].includes(p.status)||p.due<=Date.now())return json({error:'Only future schedules can be rescheduled.'},409);
    const reserved=await change(env,rows=>{const current=rows.find(x=>x.id===id);if(!current||current.due!==p.due||current.status!==p.status||current.reschedulingAt)return false;current.reschedulingAt=Date.now();return true});
    if(!reserved)return json({error:'This post changed or is being rescheduled. Refresh before trying again.'},409);
    try{
      if(p.channel==='facebook'){
        const endpoint='https://graph.facebook.com/'+fbEnv.META_GRAPH_VERSION+'/'+encodeURIComponent(p.result),headers={Authorization:'Bearer '+fbEnv.META_TOKEN};
        const before=await fetch(endpoint+'?fields=is_published,scheduled_publish_time',{headers,signal:AbortSignal.timeout(15000)}),old=await before.json();
        if(!before.ok||old.is_published!==false||Number(old.scheduled_publish_time)*1000<=Date.now()||!old.scheduled_publish_time)throw Error('Facebook could not confirm a future schedule. Refresh and check the platform.');
        const response=await fetch(endpoint,{method:'POST',headers:{...headers,'Content-Type':'application/json'},body:JSON.stringify({scheduled_publish_time:Math.floor(due/1000)}),signal:AbortSignal.timeout(20000)}),receipt=await response.json();
        if(!response.ok||receipt.success!==true)throw Error('Facebook did not confirm the time change. Check the platform before retrying.');
        const check=await fetch(endpoint+'?fields=is_published,scheduled_publish_time',{headers,signal:AbortSignal.timeout(15000)}),verified=await check.json();
        if(!check.ok||verified.is_published!==false||Number(verified.scheduled_publish_time)!==Math.floor(due/1000))throw Error('Time change needs verification on Facebook. Refresh before retrying.');
      }
      const post=await change(env,rows=>{const current=rows.find(x=>x.id===id);Object.assign(current,{due,confirmedAt:new Date().toISOString(),rescheduledAt:new Date().toISOString()});delete current.reschedulingAt;delete current.rescheduleError;return current});
      await rememberCalendarDays(env,[[p.channel,lagosDay(due)]]);return json({post});
    }catch(e){await change(env,rows=>{const current=rows.find(x=>x.id===id);if(current){delete current.reschedulingAt;current.rescheduleError=e.message}});return json({error:e.message},409);}
  }
  if(request.method==='DELETE' && path.startsWith('/api/posts/')){
    const id=path.split('/').pop(),p=(await snapshot(env)).rows.find(x=>x.id===id);
    if(!p||p.customerAccountId||!['facebook','instagram','x'].includes(p.channel))return json({error:'Post not found.'},404);
    if(['dismissed','cancelled'].includes(p.status))return json({removed:true});
    if(['review','queued','published','archived'].includes(p.status)||(p.channel==='facebook'&&p.status==='scheduled'&&(p.due<=Date.now()||p.mediaKind==='video'&&url.searchParams.get('local')==='1'))){
      const removed=await change(env,rows=>{
        const current=rows.find(x=>x.id===id);
        if(!current||current.customerAccountId||current.status!==p.status)return false;
        Object.assign(current,{status:'dismissed',cleanupAssetKey:localMediaKey(current.media)||current.cleanupAssetKey,caption:'',media:'',dismissedAt:new Date().toISOString()});
        return true;
      });
      return removed?json({removed:true}):json({error:'This post changed. Refresh the list and try again.'},409);
    }
    if(p.status!=='scheduled'||p.due<=Date.now())return json({error:'Only future Facebook schedules can be cancelled.'},409);
    if(p.status==='scheduled'){
      const base='https://graph.facebook.com/'+fbEnv.META_GRAPH_VERSION+'/'+encodeURIComponent(p.result);
      const check=await fetch(base+'?fields=is_published,scheduled_publish_time,created_time,is_hidden,privacy,permalink_url',{headers:{Authorization:'Bearer '+fbEnv.META_TOKEN}});const data=await check.json();
      if(!check.ok||data.is_published!==false||!data.scheduled_publish_time||data.scheduled_publish_time*1000<=Date.now())return json({error:'Facebook could not confirm that this post is still scheduled. Refresh before cancelling.'},409);
      const r=await fetch(base,{method:'DELETE',headers:{Authorization:'Bearer '+fbEnv.META_TOKEN}});const deleted=await r.json();
      if(!r.ok||deleted.success!==true)return json({error:'Facebook did not confirm cancellation.'},502);
    }
    await change(env,rows=>{const current=rows.find(x=>x.id===id);if(current?.status==='scheduled')current.status='cancelled'});return json({cancelled:true});
  }

  if(request.method==='POST' && path==='/api/tick'){
    if(request.headers.get('X-Scheduler-Run')!=='due')return json({error:'Run header required'},400);
    const eligible=(await snapshot(env)).rows.some(p=>p.status==='queued'&&p.due<=Date.now()&&(p.channel==='x'||configured(p.channel,providerEnv(p.channel))));
    if(!eligible)return json({processed:0});
    const p=await change(env,rows=>{const job=rows.filter(x=>x.status==='queued'&&x.due<=Date.now()&&configured(x.channel,providerEnv(x.channel))).sort((a,b)=>a.due-b.due)[0];if(job)job.status='sending';return job});
    if(!p)return json({processed:0});
    let status,result;try{result=p.channel==='x'?await xPublish(env,p):await publish(p,providerEnv(p.channel));if(!result)throw Error('Missing platform receipt');status='published';}catch(e){status='review';result=e.message;}
    await change(env,rows=>{Object.assign(rows.find(x=>x.id===p.id),{status,result})});return json({processed:1,status});
  }
  return json({error:'Unknown endpoint'},404);
}
export default {async fetch(req,env){try{return await handle(req,env)}catch(e){return json({error:e.message},500)}}};
