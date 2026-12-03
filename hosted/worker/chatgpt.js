const CHATGPT_ACTIVITY_KEY='integrations/chatgpt-owner-v1';
const AFTER_DARK_PLUGIN_ID='plugin_asdk_app_sites_329fa8272b1c8191a71101b7b706f057';
const AFTER_DARK_ICON='https://toretto-post-desk.cloudlesspoppy8.chatgpt.site/icon-512.png';
const AFTER_DARK_VERSION='1.2.1';
const AFTER_DARK_RELEASE_POLICY='Version 1 is the early-access baseline. Bug fixes use patch releases, newly supported platforms or major feature additions use minor releases, and breaking changes use major releases.';
const MCP_SERVER_INFO={name:'after-dark',title:'After Dark',version:AFTER_DARK_VERSION,description:'Plan social content, manage drafts and check publishing through After Dark Scheduler.',websiteUrl:'https://toretto-post-desk.cloudlesspoppy8.chatgpt.site',icons:[{src:AFTER_DARK_ICON,mimeType:'image/png',sizes:['512x512']}]};
const CHATGPT_SCOPES={read:'View updates and post status',feedback:'Send feedback',write:'Create and edit drafts',schedule:'Schedule posts',delete:'Delete drafts and cancel posts',whatsapp_read:'Read WhatsApp inbox (owner only)',whatsapp_reply:'Reply to WhatsApp conversations (owner only)'};
const CHATGPT_TOOL_SCOPES={after_dark_meta_ads_assets:'read',after_dark_meta_ads_insights:'read',after_dark_prepare_meta_campaign:'write',after_dark_meta_ads_accounts:'read',after_dark_meta_campaign_drafts:'read',after_dark_save_meta_campaign:'write',after_dark_stage_meta_campaign:'write',after_dark_status:'read',after_dark_list_posts:'read',after_dark_audit_day:'read',after_dark_list_drafts:'read',after_dark_schedule_post:'schedule',after_dark_publish_due_instagram:'schedule',after_dark_cancel_post:'delete',after_dark_save_draft:'write',after_dark_feedback:'feedback',after_dark_delete_draft:'delete',after_dark_whatsapp_status:'read',after_dark_whatsapp_inbox:'whatsapp_read',after_dark_whatsapp_reply:'whatsapp_reply'};
CHATGPT_TOOL_SCOPES.after_dark_reschedule_youtube='schedule';
function chatGPTOwner(identity){return identity?.email==='torettosavads1@gmail.com';}
function chatGPTKey(identity,kind){return 'integrations/chatgpt/'+encodeURIComponent(identity.accountId)+'/'+kind;}
async function chatGPTAccess(request,env,scope){
  const identity=customerIdentity(request);
  if(!identity)return {allowed:false,code:'sign_in_required',error:'Sign in to your After Dark account.'};
  const owner=chatGPTOwner(identity);
  let plan='owner';
  if(!owner){
    const {state}=await readAdminState(env);
    plan=customerAllowance(state,identity,new Map(),lagosDay()).plan;
  }
  const grantRecord=await env.BUCKET.get(chatGPTKey(identity,'consent'));
  const consent=grantRecord?await grantRecord.json():null;
  const scopes=consent?.enabled?consent.scopes:consent?[]:owner?Object.keys(CHATGPT_SCOPES):[];
  const entitled=owner||plan==='pro';
  const enabled=consent?consent.enabled:owner;
  const result={identity,owner,plan,entitled,enabled,scopes,consent};
  // Always re-evaluate trusted plan records. Installing in ChatGPT grants no entitlement.
  if(!entitled)return {...result,allowed:false,code:'plan_required',error:'ChatGPT access is not included in this account’s current membership.',informationUrl:'https://toretto-post-desk.cloudlesspoppy8.chatgpt.site/membership'};
  if(!enabled)return {...result,allowed:false,code:'consent_required',error:'Authorize ChatGPT in Profile → Connections in After Dark.',authorizationUrl:'https://toretto-post-desk.cloudlesspoppy8.chatgpt.site/app#connections'};
  if(scope&&!scopes.includes(scope))return {...result,allowed:false,code:'permission_required',error:'This action is not authorized. Review ChatGPT permissions in After Dark.'};
  return {...result,allowed:true};
}
async function rememberChatGPTConnection(request,env){
  if(!env.BUCKET)return;
  const access=await chatGPTAccess(request,env);
  if(!access.allowed)return;
  const key=access.owner?CHATGPT_ACTIVITY_KEY:chatGPTKey(access.identity,'activity');
  const existing=await env.BUCKET.get(key),prior=existing?await existing.json():null;
  const now=new Date().toISOString();
  await env.BUCKET.put(key,JSON.stringify({firstVerifiedAt:prior?.firstVerifiedAt||now,lastVerifiedAt:now}));
}
async function ownerConnectionHealth(env){
  const page=await readPrivate(env,'page');const provider=page?{META_TOKEN:page.token,FACEBOOK_PAGE_ID:page.id,META_GRAPH_VERSION:page.version}:env;
  const [facebook,instagram,whatsapp,metaAds,youtube]=await Promise.all([schedulerFacebookHealth(env,provider).catch(()=>({status:'unavailable'})),igHealth(env).catch(()=>({status:'unavailable'})),waHealth(env).catch(()=>({apiConnection:'unavailable',statusPublishing:false})),readPrivate(env,'meta-ads').catch(()=>null),ytHealth(env).catch(()=>({status:'unavailable'}))]);
  return {facebook,instagram,whatsapp,channels:[...(facebook.status==='connected'?['facebook']:[]),...(instagram.status==='connected'?['instagram']:[]),...(youtube.status==='connected'?['youtube']:[])],platformConnections:[
    {id:'facebook',name:'Facebook',status:facebook.status,account:facebook.page?.name,detail:'Page publishing',settingsUrl:'/facebook'},
    {id:'instagram',name:'Instagram',status:instagram.status,account:instagram.account?.username?'@'+instagram.account.username:null,detail:'Photo and Reel publishing',settingsUrl:'/owner#platform-instagram/connect'},
    {id:'whatsapp',name:'WhatsApp',status:whatsapp.apiConnection==='connected'&&whatsapp.webhook?.lastInboundAt?'connected':'setup',detail:'Business messaging setup',settingsUrl:'/owner#platform-whatsapp/connect'},
    {id:'meta-ads',name:'Meta Ads',status:metaAds?.accounts?.length?'connected':'setup',detail:metaAds?.permissions?.includes('ads_management')?'Campaign preparation and approval':'Read-only portfolio connection',settingsUrl:'/owner#platform-meta-ads/connect'},
    {id:'youtube',name:'YouTube',status:youtube.status,account:youtube.channel?.name,detail:'Video scheduling',settingsUrl:'/owner#platform-youtube/connect'}]};
}
async function chatGPTConnection(request,env){
  const access=await chatGPTAccess(request,env);
  if(!access.identity)return {status:'sign_in_required'};
  const record=await env.BUCKET.get(access.owner?CHATGPT_ACTIVITY_KEY:chatGPTKey(access.identity,'activity'));
  const activity=record?await record.json():null;
  const currentActivity=activity&&(!access.consent?.updatedAt||activity.lastVerifiedAt>=access.consent.updatedAt)?activity:null;
  const platforms=access.owner?(await ownerConnectionHealth(env)).platformConnections:[];
  return {status:!access.entitled?'plan_required':!access.enabled?'not_authorized':currentActivity?'connected':'authorized',name:'After Dark',ownerAccess:access.owner,plan:access.plan,minimumPlan:'pro',entitled:access.entitled,enabled:access.enabled,scopes:access.scopes,scopeLabels:Object.fromEntries(Object.entries(CHATGPT_SCOPES).filter(([key])=>access.owner||!key.startsWith('whatsapp_'))),platformConnections:platforms,customerPublishing:'not_open',lastVerifiedAt:currentActivity?.lastVerifiedAt||null,directoryUrl:'https://chatgpt.com/plugins',settingsUrl:access.owner?'/owner#connections':'/app#connections',billingAvailable:false};
}
async function chatGPTRoute(request,env,url){
  if(!customerIdentity(request))return json({error:'Sign in required'},401);
  if(!env.BUCKET)return json({error:'Connection settings unavailable'},503);
  if(request.method==='GET')return json(await chatGPTConnection(request,env));
  if(request.method!=='POST')return json({error:'Method not allowed'},405);
  if(request.headers.get('Origin')!==url.origin)return json({error:'Open After Dark to change permissions'},403);
  if(!request.headers.get('Content-Type')?.startsWith('application/json'))return json({error:'JSON required'},415);
  let body;
  try{const raw=await request.text();if(raw.length>4096)throw Error();body=JSON.parse(raw);}catch{return json({error:'Invalid settings'},400);}
  const access=await chatGPTAccess(request,env);
  if(body?.action==='disconnect'){
    await env.BUCKET.put(chatGPTKey(access.identity,'consent'),JSON.stringify({enabled:false,scopes:[],updatedAt:new Date().toISOString()}));
    return json(await chatGPTConnection(request,env));
  }
  if(!access.entitled)return json({error:'Pro membership is required.',code:'plan_required',minimumPlan:'pro'},403);
  if(body?.action!=='authorize'||!Array.isArray(body.scopes)||!body.scopes.length||body.scopes.some(s=>!Object.hasOwn(CHATGPT_SCOPES,s)||!access.owner&&s.startsWith('whatsapp_')))return json({error:'Choose at least one valid permission'},400);
  const consent={enabled:true,scopes:[...new Set(body.scopes)],updatedAt:new Date().toISOString()};
  await env.BUCKET.put(chatGPTKey(access.identity,'consent'),JSON.stringify(consent));
  return json(await chatGPTConnection(request,env));
}
async function customerMcpCall(name,args,env,access){
  const {identity}=access;
  if(name==='after_dark_status')return mcpResult({name:'After Dark',chatgptConnection:{status:'connected',scopes:access.scopes},plan:access.plan,customerPublishing:'not_open'});
  if(name==='after_dark_list_posts'||name==='after_dark_audit_day'){
    if(args.day!==undefined&&!validMcpDay(args.day)||name==='after_dark_audit_day'&&!validMcpDay(args.day)||args.limit!==undefined&&(!Number.isInteger(args.limit)||args.limit<1||args.limit>100))return mcpResult({error:'Invalid day or limit'},true);
    const rows=(await snapshot(env)).rows.filter(p=>p.customerAccountId===identity.accountId&&p.status!=='dismissed'&&(!args.channel||p.channel===args.channel)&&(!args.day||lagosDay(p.due)===args.day));
    return mcpResult({posts:rows.slice(0,args.limit||50).map(p=>({id:p.id,caption:p.caption,status:p.status,at:new Date(p.due).toISOString(),permalink:p.permalink})),total:rows.length,source:'your_scheduler_records',customerPublishing:'not_open'});
  }
  // Customer Page publishing has not launched. Never fall through to the owner's Page.
  return mcpResult({code:'customer_publishing_not_open',error:'Customer Page connections and publishing are not open yet.'},true);
}
async function saveMcpDraft(args,env,access){
  if(typeof args.caption!=='string'||args.caption.length>63000||args.id!==undefined&&!/^[a-f0-9-]{36}$/.test(args.id)||args.channel!==undefined&&!['facebook','instagram'].includes(args.channel)||args.mediaKind!==undefined&&!['image','video'].includes(args.mediaKind)||args.draftAt!==undefined&&(typeof args.draftAt!=='string'||args.draftAt&&!Number.isFinite(Date.parse(args.draftAt))))return mcpResult({error:'Provide valid draft details.'},true);
  if(args.mediaUrl!==undefined&&args.mediaUrl!==''){try{if(typeof args.mediaUrl!=='string')throw Error();const url=new URL(args.mediaUrl);if(url.protocol!=='https:'||url.username||url.password)throw Error();}catch{return mcpResult({error:'Media URL must be public HTTPS.'},true);}}
  const key=chatGPTKey(access.identity,'drafts');
  for(let attempt=0;attempt<8;attempt++){
    const record=await env.BUCKET.get(key),rows=record?await record.json():[];
    const existing=args.id?rows.find(p=>p.id===args.id):null;
    if(args.id&&!existing)return mcpResult({error:'Draft not found'},true);
    if(!existing&&rows.length>=200)return mcpResult({error:'Draft limit reached'},true);
    const media=args.mediaUrl??existing?.media??'';if(!args.caption.trim()&&!media)return mcpResult({error:'Add a caption or media.'},true);
    const draft={id:existing?.id||crypto.randomUUID(),channel:args.channel||existing?.channel||'facebook',caption:args.caption,media,mediaKind:args.mediaKind||existing?.mediaKind||'image',draftAt:args.draftAt??existing?.draftAt??'',updatedAt:new Date().toISOString(),status:'draft'};
    if(existing)Object.assign(existing,draft);else rows.push(draft);
    if(await env.BUCKET.put(key,JSON.stringify(rows),{onlyIf:record?{etagMatches:record.etag}:{etagDoesNotMatch:'*'}})){if(access.owner)await rememberOwnerDraftMedia(env,rows);return mcpResult({draft});}
  }
  return mcpResult({error:'Drafts are busy. Try again.'},true);
}
async function listMcpDrafts(args,env,access){if(args.channel!==undefined&&!['facebook','instagram'].includes(args.channel))return mcpResult({error:'Unsupported channel'},true);const record=await env.BUCKET.get(chatGPTKey(access.identity,'drafts'));const rows=(record?await record.json():[]).map(p=>({...p,channel:p.channel||'facebook'})).filter(p=>!args.channel||p.channel===args.channel).sort((a,b)=>(b.updatedAt||'').localeCompare(a.updatedAt||''));return mcpResult({drafts:rows,total:rows.length});}
async function rememberOwnerDraftMedia(env,rows){const keys=[...new Set(rows.map(p=>localMediaKey(p.media)).filter(Boolean))];await env.BUCKET.put('integrations/owner-draft-media-v1',JSON.stringify(keys));}
async function ownerDraftRoute(request,env,url){const identity=customerIdentity(request);if(!chatGPTOwner(identity))return json({error:'Owner sign-in required'},403);const access={identity,owner:true};let result;if(request.method==='GET')result=await listMcpDrafts({channel:url.searchParams.get('channel')||undefined},env,access);else if(request.method==='POST'){if(request.headers.get('Origin')!==url.origin||!request.headers.get('Content-Type')?.startsWith('application/json'))return json({error:'Open After Dark to manage drafts'},403);const body=await request.json();result=body.action==='save'?await saveMcpDraft(body,env,access):body.action==='delete'?await deleteMcpDraft(body,env,access):mcpResult({error:'Unknown draft action'},true);}else return json({error:'Method not allowed'},405);return json(JSON.parse(result.content[0].text),result.isError?400:200);}
async function deleteMcpDraft(args,env,access){
  if(typeof args.id!=='string'||!/^[a-f0-9-]{36}$/.test(args.id))return mcpResult({error:'A valid draft ID is required'},true);
  const key=chatGPTKey(access.identity,'drafts');
  for(let attempt=0;attempt<8;attempt++){
    const record=await env.BUCKET.get(key),rows=record?await record.json():[];
    if(!rows.some(p=>p.id===args.id))return mcpResult({removed:true});
    const remaining=rows.filter(p=>p.id!==args.id);if(await env.BUCKET.put(key,JSON.stringify(remaining),{onlyIf:{etagMatches:record.etag}})){if(access.owner)await rememberOwnerDraftMedia(env,remaining);return mcpResult({removed:true});}
  }
  return mcpResult({error:'Drafts are busy. Try again.'},true);
}
async function sendMcpFeedback(args,env,access){
  if(typeof args.message!=='string'||!args.message.trim()||args.message.length>2000)return mcpResult({error:'Feedback must be between 1 and 2000 characters'},true);
  for(let attempt=0;attempt<8;attempt++){
    const {record,state}=await readAdminState(env);
    state.feedback??=[];
    if(state.feedback.filter(p=>p.accountId===access.identity.accountId).length>=100)return mcpResult({error:'Feedback limit reached'},true);
    state.feedback.push({id:crypto.randomUUID(),accountId:access.identity.accountId,subject:'ChatGPT feedback',message:args.message.trim(),createdAt:new Date().toISOString(),read:false});
    if(await env.BUCKET.put(ADMIN_KEY,JSON.stringify(state),{onlyIf:record?{etagMatches:record.etag}:{etagDoesNotMatch:'*'}}))return mcpResult({received:true});
  }
  return mcpResult({error:'Feedback is busy. Try again.'},true);
}
