// The campaign workflow is intentionally restricted to website traffic and a finite lifetime budget.
// Provider writes are split into durable steps; ambiguous writes are never retried automatically.
function metaCampaignOptions(data,prior){
  const str=(key,max=200)=>String(data[key]??prior?.[key]??'').slice(0,max).trim();
  const ids=key=>/^\d{5,30}$/.test(str(key))?str(key):'';
  const countries=[...new Set((Array.isArray(data.countries)?data.countries:prior?.countries||[]).map(s=>String(s).toUpperCase()).filter(s=>/^[A-Z]{2}$/.test(s)))].slice(0,25);
  const ageMin=Number(data.ageMin??prior?.ageMin??18),ageMax=Number(data.ageMax??prior?.ageMax??65);
  if(!Number.isInteger(ageMin)||!Number.isInteger(ageMax)||ageMin<18||ageMax>65||ageMax<ageMin)throw Error('Choose an age range between 18 and 65.');
  const gender=data.gender??prior?.gender??'all';if(!['all','men','women'].includes(gender))throw Error('Invalid audience gender.');
  const mediaType=data.mediaType??prior?.mediaType??'image';if(!['image','video'].includes(mediaType))throw Error('Invalid creative format.');
  const thumbnail=str('thumbnail',2000),startTime=str('startTime',40),endTime=str('endTime',40);
  return {pageId:ids('pageId'),instagramId:ids('instagramId'),countries,ageMin,ageMax,gender,mediaType,thumbnail,startTime,endTime,headline:str('headline',100),description:str('description',150)};
}
function metaFullValidation(d,account){
  if(d.objective!=='OUTCOME_TRAFFIC'||d.specialCategory!=='NONE')throw Error('Full launch is available for ordinary website traffic campaigns. Other objectives and special categories require separate Meta setup.');
  if(d.budgetType!=='Lifetime')throw Error('Choose a lifetime budget for a hard campaign total.');
  if(!d.pageId||!d.countries?.length||!d.placements?.length||!d.caption||!d.destination||!d.media)throw Error('Complete Page, audience, placement, text, destination and creative first.');
  if(d.placements.includes('instagram')&&!d.instagramId)throw Error('Select the Instagram account for Instagram placement.');
  const start=Date.parse(d.startTime),end=Date.parse(d.endTime);if(!Number.isFinite(start)||!Number.isFinite(end)||start<Date.now()+5*60000||end<=start)throw Error('Choose a future start and later end time with explicit timezone.');
  const local=localMediaKey(d.media);if(!local||d.mediaType==='image'&&!/\.(jpg|png|webp)$/i.test(local)||d.mediaType==='video'&&!/\.mp4$/i.test(local))throw Error('Upload the creative through After Dark first.');
  if(d.mediaType==='video'&&(!localMediaKey(d.thumbnail)||!/\.(jpg|png|webp)$/i.test(d.thumbnail)))throw Error('Upload a thumbnail for the video.');
  const digits=new Intl.NumberFormat('en',{style:'currency',currency:account.currency}).resolvedOptions().maximumFractionDigits,minor=Math.round(Number(d.budget)*10**digits);
  if(!Number.isSafeInteger(minor)||minor<1||minor>100000000000)throw Error('Invalid lifetime budget.');
  return {start:new Date(start).toISOString(),end:new Date(end).toISOString(),minor,local};
}
async function metaProviderWrite(token,path,body){
  const response=await fetch('https://graph.facebook.com/v27.0/'+path,{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify(body),signal:AbortSignal.timeout(20000)});const d=await response.json();if(!response.ok||d.error)throw Object.assign(Error('Meta rejected the request'+(d.error?.code?' (code '+d.error.code+')':'')+'.'),{providerRejected:true});return d;
}
function metaId(value){if(!/^\d{5,30}$/.test(String(value)))throw Error('Meta did not return a valid receipt. Review in Ads Manager before retrying.');return String(value);}
async function metaUploadImage(env,token,accountId,url){const key=localMediaKey(url);if(!key)throw Error('Upload the image in After Dark.');const object=await env.BUCKET.get(key);if(!object||object.size>8*1024*1024)throw Error('Image missing or larger than 8 MB.');const bytes=new Uint8Array(await object.arrayBuffer());if(bytes.length>8*1024*1024)throw Error('Image too large.');let binary='';for(let i=0;i<bytes.length;i+=16384)binary+=String.fromCharCode(...bytes.subarray(i,i+16384));const receipt=await metaProviderWrite(token,accountId+'/adimages',{bytes:btoa(binary)}),hash=Object.values(receipt.images||{})[0]?.hash;if(!hash)throw Error('Meta did not return an image hash.');return hash;}
async function metaCampaignAssets(saved,account){
  const pages=await metaAdsList(saved.token,account.adAccountId+'/promote_pages','id,name',3);
  const result=[];for(const p of pages.data.filter(p=>/^\d{5,30}$/.test(p.id)).slice(0,30)){let instagram=null;try{const detail=await metaAdsRead(saved.token,p.id,{fields:'instagram_business_account{id,username}'});instagram=detail.instagram_business_account||null}catch{}result.push({id:p.id,name:p.name,instagram});}return {pages:result,complete:pages.complete};
}
async function metaPrepareStep(env,saved,account,d){
  const spec=metaFullValidation(d,account),token=saved.token,ids=d.providerIds||{},aid=account.adAccountId;
  if(!ids.campaign){const r=await metaProviderWrite(token,aid+'/campaigns',{name:d.title,objective:'OUTCOME_TRAFFIC',status:'PAUSED',special_ad_categories:[],buying_type:'AUCTION'});return {campaign:metaId(r.id)};}
  if(!ids.adset){const targeting={geo_locations:{countries:d.countries},age_min:d.ageMin,age_max:d.ageMax,publisher_platforms:d.placements};if(d.gender!=='all')targeting.genders=[d.gender==='men'?1:2];if(d.placements.includes('facebook'))targeting.facebook_positions=['feed'];if(d.placements.includes('instagram'))targeting.instagram_positions=['stream'];const r=await metaProviderWrite(token,aid+'/adsets',{name:d.title+' • audience',campaign_id:ids.campaign,status:'PAUSED',optimization_goal:'LINK_CLICKS',billing_event:'IMPRESSIONS',bid_strategy:'LOWEST_COST_WITHOUT_CAP',destination_type:'WEBSITE',lifetime_budget:spec.minor,start_time:spec.start,end_time:spec.end,targeting});return {adset:metaId(r.id)};}
  if(d.mediaType==='image'&&!ids.imageHash)return {imageHash:await metaUploadImage(env,token,aid,d.media)};
  if(d.mediaType==='video'&&!ids.video){const r=await metaProviderWrite(token,aid+'/advideos',{file_url:d.media,title:d.title});return {video:metaId(r.id)};}
  if(d.mediaType==='video'&&!ids.imageHash)return {imageHash:await metaUploadImage(env,token,aid,d.thumbnail)};
  if(!ids.creative){if(ids.video){const v=await metaAdsRead(token,ids.video,{fields:'status'});if(v.status?.video_status!=='ready')return {waiting:true};}const cta={type:'LEARN_MORE',value:{link:d.destination}},story={page_id:d.pageId,...(d.instagramId?{instagram_user_id:d.instagramId}:{})};if(d.mediaType==='video')story.video_data={video_id:ids.video,image_hash:ids.imageHash,message:d.caption,title:d.headline||d.title,link_description:d.description,call_to_action:cta};else story.link_data={link:d.destination,message:d.caption,name:d.headline||d.title,description:d.description,image_hash:ids.imageHash,call_to_action:cta};const r=await metaProviderWrite(token,aid+'/adcreatives',{name:d.title+' • creative',object_story_spec:story});return {creative:metaId(r.id)};}
  if(!ids.ad){const r=await metaProviderWrite(token,aid+'/ads',{name:d.title+' • ad',adset_id:ids.adset,creative:{creative_id:ids.creative},status:'PAUSED'});return {ad:metaId(r.id)};}
  return {};
}
async function metaActivateVerified(saved,account,d){
  const spec=metaFullValidation(d,account),token=saved.token,ids=d.providerIds||{};if(!ids.ad||!ids.adset||!ids.campaign||!ids.creative)throw Error('Finish preparing all parts first.');
  const [live,sets,ads,campaign,adset,ad]=await Promise.all([metaAdsRead(token,account.adAccountId,{fields:metaAccountFields}),metaAdsList(token,ids.campaign+'/adsets','id,status',2),metaAdsList(token,ids.adset+'/ads','id,status',2),metaAdsRead(token,ids.campaign,{fields:'id,account_id,status,objective'}),metaAdsRead(token,ids.adset,{fields:'id,account_id,campaign_id,lifetime_budget,start_time,end_time,status'}),metaAdsRead(token,ids.ad,{fields:'id,account_id,adset_id,status,creative{id}'})]);
  const own=x=>String(x.account_id).replace(/^act_/,'')===account.adAccountId.slice(4);if(live.account_status!==1||Number(live.disable_reason)>0||!own(campaign)||!own(adset)||!own(ad)||campaign.status!=='PAUSED'||campaign.objective!=='OUTCOME_TRAFFIC'||adset.campaign_id!==ids.campaign||ad.adset_id!==ids.adset||ad.creative?.id!==ids.creative||Number(adset.lifetime_budget)!==spec.minor||Date.parse(adset.start_time)!==Date.parse(spec.start)||Date.parse(adset.end_time)!==Date.parse(spec.end)||!sets.complete||!ads.complete||sets.data.length!==1||sets.data[0].id!==ids.adset||ads.data.length!==1||ads.data[0].id!==ids.ad)throw Error('Meta objects or billing status changed. Review the campaign in Ads Manager; no activation was attempted.');
  if(Number(live.spend_cap)>0&&Number(live.spend_cap)-Number(live.amount_spent)<spec.minor)throw Error('Account spending limit has insufficient headroom. Check Meta billing.');
  // Activate children while the campaign is paused; only the last request enables delivery.
  await metaProviderWrite(token,ids.ad,{status:'ACTIVE'});await metaProviderWrite(token,ids.adset,{status:'ACTIVE'});await metaProviderWrite(token,ids.campaign,{status:'ACTIVE'});
  return {submittedAt:new Date().toISOString()};
}
