export function configured(channel, e=process.env) {
  if(channel==='x') return Boolean(e.X_USER_TOKEN);
  return Boolean(e.META_GRAPH_VERSION && e.META_TOKEN && (channel==='facebook'?e.FACEBOOK_PAGE_ID:e.INSTAGRAM_ACCOUNT_ID));
}
export async function publish(p, e=process.env, send=fetch, pause=ms=>new Promise(resolve=>setTimeout(resolve,ms)),rememberContainer=async()=>{}) {
  if(!configured(p.channel,e)) throw Error('Account credentials missing');
  async function request(url,token,body) {
    const response=await send(url,{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify(body),signal:AbortSignal.timeout(30000)});
    const data=await response.json();
    if(!response.ok||data.error) throw Object.assign(Error('Platform rejected request'+(data.error?.code?' (code '+data.error.code+')':'')+'.'),{metaCode:Number(data.error?.code)||null});
    return data;
  }
  if(p.channel==='x') return (await request('https://api.x.com/2/tweets',e.X_USER_TOKEN,{text:p.caption})).data.id;
  const base='https://graph.facebook.com/'+e.META_GRAPH_VERSION+'/';
  if(p.channel==='facebook') {
    const path=p.media?'photos':'feed';
    return (await request(base+encodeURIComponent(e.FACEBOOK_PAGE_ID)+'/'+path,e.META_TOKEN,p.media?{url:p.media,caption:p.caption}:{message:p.caption})).id;
  }
  const ig=base+encodeURIComponent(e.INSTAGRAM_ACCOUNT_ID);
  const container=p.containerId?{id:p.containerId}:await request(ig+'/media',e.META_TOKEN,p.mediaKind==='video'?{media_type:'REELS',video_url:p.media,caption:p.caption,share_to_feed:true}:{image_url:p.media,caption:p.caption});
  if(!container.id)throw Error('Instagram did not return a media container.');
  await rememberContainer(container.id);
  const pending=()=>Object.assign(Error('Instagram is still preparing the media; waiting for the next delivery check.'),{instagramPending:true,containerId:container.id});
  // Creating a container only starts Meta's asynchronous image processing.
  // Wait for FINISHED; never publish an ERROR, EXPIRED or already PUBLISHED container.
  for(let attempt=0;attempt<7;attempt++){
    const r=await send(base+encodeURIComponent(container.id)+'?fields=status_code',{headers:{Authorization:'Bearer '+e.META_TOKEN},signal:AbortSignal.timeout(15000)});
    const data=await r.json();
    if(!r.ok||data.error){if(Number(data.error?.code)===9007){if(attempt===6)throw pending();await pause(2000);continue;}throw Error('Instagram container status could not be verified'+(data.error?.code?' (code '+data.error.code+')':'')+'.');}
    const state=data.status_code;
    if(state==='FINISHED'){
      try{return (await request(ig+'/media_publish',e.META_TOKEN,{creation_id:container.id})).id;}
      catch(error){if(error.metaCode!==9007)throw error;/* Explicit rejection: recheck the same container, never create a second one. */}
    }else if(state!=='IN_PROGRESS'){throw Error('Instagram media container state: '+(state||'unknown')+'. Review before attempting to publish again.');}
    if(attempt<6)await pause(2000);
  }
  throw pending();
}
async function igPublishingQuota(env,saved){
  if(!saved?.id||!saved?.token)return null;
  try{const url='https://graph.facebook.com/'+saved.version+'/'+encodeURIComponent(saved.id)+'/content_publishing_limit?fields=quota_usage,config';const response=await fetch(url,{headers:{Authorization:'Bearer '+saved.token},signal:AbortSignal.timeout(10000)}),data=await response.json(),q=data.data?.[0],used=Number(q?.quota_usage),limit=Number(q?.config?.quota_total),duration=Number(q?.config?.quota_duration);return response.ok&&Number.isFinite(used)&&Number.isFinite(limit)&&limit>0?{used,limit,durationSeconds:duration||86400}:null;}catch{return null}
}
async function instagramDeliveryStatus(env,checkQuota=false){
  const rows=(await snapshot(env)).rows.filter(p=>p.channel==='instagram'&&!p.customerAccountId),overdue=rows.filter(p=>p.status==='queued'&&p.due<=Date.now()),record=await env.BUCKET.get('planner/instagram-run-v1'),lastRun=record?await record.json():null;
  return {overdue:overdue.length,oldestDue:overdue.length?new Date(Math.min(...overdue.map(p=>p.due))).toISOString():null,lastRun,runnerStale:!lastRun?.at||Date.now()-Date.parse(lastRun.at)>90*60000,...(checkQuota?{quota:await igPublishingQuota(env,await readPrivate(env,'instagram'))}:{})};
}
async function publishDueInstagram(env){
  const at=new Date().toISOString();let result;
  try{result=await publishDueInstagramInner(env);return result;}finally{try{await env.BUCKET.put('planner/instagram-run-v1',JSON.stringify({at,processed:result?.processed||0,connection:result?.connection||null,lastResults:result?.results?.map(r=>({id:r.id,status:r.status}))||[],...(result?{}:{failed:true})}))}catch{}}
}
async function publishDueInstagramInner(env){
  await maintainPostHistory(env);
  const saved=await readPrivate(env,'instagram');if(!saved)return {processed:0,connection:'not_connected'};
  const e={META_TOKEN:saved.token,INSTAGRAM_ACCOUNT_ID:saved.id,META_GRAPH_VERSION:saved.version};
  const isDue=p=>p.channel==='instagram'&&!p.customerAccountId&&!p.reschedulingAt&&p.status==='queued'&&p.due<=Date.now()&&(!p.retryAt||p.retryAt<=Date.now());
  const initial=(await snapshot(env)).rows,stale=initial.filter(p=>p.channel==='instagram'&&p.status==='sending'&&Date.now()-(p.sendingAt||p.due)>10*60000);
  const due=initial.some(isDue);
  if(!due&&!stale.length)return {processed:0,connection:'configured'};
  const health=await igHealth(env);if(health.status!=='connected')return {processed:0,connection:health.status};
  const quota=due?await igPublishingQuota(env,saved):null;if(quota&&quota.used>=quota.limit)return {processed:0,connection:'quota_reached',quota};
  const results=[];
  if(stale.length){try{const url='https://graph.facebook.com/'+e.META_GRAPH_VERSION+'/'+encodeURIComponent(e.INSTAGRAM_ACCOUNT_ID)+'/media?fields=id,caption,timestamp&limit=50';const response=await fetch(url,{headers:{Authorization:'Bearer '+e.META_TOKEN},signal:AbortSignal.timeout(10000)});const data=await response.json();if(response.ok&&Array.isArray(data.data)){await change(env,rows=>{for(const p of stale){const current=rows.find(x=>x.id===p.id);if(current?.status!=='sending')continue;const matches=data.data.filter(m=>m.caption===p.caption&&Date.parse(m.timestamp)>=(p.sendingAt||p.due)-60000&&!rows.some(x=>x.id!==p.id&&x.result===m.id));if(matches.length===1){Object.assign(current,{status:'published',result:matches[0].id,publishedAt:matches[0].timestamp});results.push({id:p.id,status:'published',receipt:matches[0].id});}else{Object.assign(current,{status:'review',result:'Previous delivery timed out; no unique publication receipt. Review before rescheduling.'});results.push({id:p.id,status:'review',receipt:current.result});}}})}}catch{/* Preserve unresolved sending records if the platform cannot be read. */}}
  // One delivery per call; a backlog of slow Meta requests must not exceed the MCP deadline.
  for(let i=0;i<1;i++){
    const p=await change(env,rows=>{const job=rows.filter(isDue).sort((a,b)=>a.due-b.due)[0];if(job){job.status='sending';job.sendingAt=Date.now()}return job});if(!p)break;
    let status,result,patch={};try{result=await publish(p,e,fetch,undefined,async containerId=>{await change(env,rows=>{const current=rows.find(x=>x.id===p.id);if(current?.status!=='sending')throw Error('Delivery reservation changed');current.containerId=containerId})});if(!result)throw Error('Missing Instagram publication receipt');status='published';}catch(error){status='review';result=error.message;if(error.instagramPending&&Number(p.processingAttempts||0)<3){status='queued';patch={containerId:error.containerId,processingAttempts:Number(p.processingAttempts||0)+1,retryAt:Date.now()+60000};}}
    await change(env,rows=>{const current=rows.find(x=>x.id===p.id);if(current?.status==='sending'){Object.assign(current,{status,result,...patch,...(status==='published'?{publishedAt:new Date().toISOString()}:{})});if(status==='published'){delete current.containerId;delete current.retryAt;delete current.processingAttempts;delete current.sendingAt;}}});results.push({id:p.id,status,receipt:result});
  }
  return {processed:results.length,results};
}

// Let Facebook deliver supported near-term posts at their exact requested time.
export async function scheduleFacebook(p,e,send=fetch){
  if(!configured('facebook',e))throw Error('Connect Facebook before scheduling.');
  const base='https://graph.facebook.com/'+e.META_GRAPH_VERSION+'/';
  async function call(path,body){
    const r=await send(base+path,{method:body?'POST':'GET',headers:{Authorization:'Bearer '+e.META_TOKEN,...(body?{'Content-Type':'application/json'}:{})},...(body?{body:JSON.stringify(body)}:{}),signal:AbortSignal.timeout(60000)});
    const data=await r.json();
    if(!r.ok||data.error){
      const code=data.error?.code;
      if(facebookAccessProblem(code))throw Object.assign(new Error(facebookAccessMessage+' (Meta code '+code+'.)'),{metaCode:code});
      throw Error('Facebook rejected this request'+(code?' (code '+code+')':'')+'. '+(data.error?.error_user_msg||'Check the media and try again.'));
    }
    return data;
  }
  const scheduled_publish_time=Math.floor(p.due/1000);
  let result;
  if(p.mediaKind==='video')result=await call(e.FACEBOOK_PAGE_ID+'/videos',{file_url:p.media,description:p.caption,published:false,scheduled_publish_time});
  else{
    const attached_media=[];
    if(p.media){const photo=await call(e.FACEBOOK_PAGE_ID+'/photos',{url:p.media,published:false});if(!photo.id)throw Error('Facebook did not return a photo receipt.');attached_media.push({media_fbid:photo.id});}
    result=await call(e.FACEBOOK_PAGE_ID+'/feed',{message:p.caption,published:false,scheduled_publish_time,...(attached_media.length?{attached_media}:{})});
  }
  if(!result.id)throw Error('Facebook did not return a scheduling receipt.');
  return result.id;
}
