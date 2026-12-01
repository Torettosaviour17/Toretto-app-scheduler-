// Owner-only WhatsApp Business connection. Tokens remain encrypted server-side.
const waConfigName='whatsapp-config-v1', waStateKey='whatsapp/state-v1';
const waGraphVersion='v27.0';
async function waConfig(env){return readPrivate(env,waConfigName)}
async function waReadState(env){
  const record=await env.BUCKET.get(waStateKey);
  return {record,state:record?await record.json():{settings:{autoReply:false,autoSave:false,replyText:'Thanks for contacting us. We will be with you shortly.'},messages:[],contacts:[],greetings:{},webhookAt:null}};
}
async function waChange(env,edit){
  for(let i=0;i<8;i++){const {state,record}=await waReadState(env);const result=edit(state);const saved=await env.BUCKET.put(waStateKey,JSON.stringify(state),{onlyIf:record?{etagMatches:record.etag}:{etagDoesNotMatch:'*'}});if(saved)return result}
  throw Error('WhatsApp storage is busy. Try again.');
}
async function waGraph(config,path,body){
  const response=await fetch('https://graph.facebook.com/'+waGraphVersion+'/'+path,{method:body?'POST':'GET',headers:{Authorization:'Bearer '+config.token,'Content-Type':'application/json'},...(body?{body:JSON.stringify(body)}:{}),signal:AbortSignal.timeout(15000)});
  const data=await response.json().catch(()=>({}));
  if(!response.ok)throw Error('Meta rejected the WhatsApp request. Check your business number and access permissions.');
  return data;
}
async function waHealth(env,businessAccountId){
  const config=await waConfig(env),{state}=await waReadState(env);
  const result={configured:Boolean(config),apiConnection:'not_connected',statusPublishing:false,webhook:{verifiedAt:state.webhookVerifiedAt||null,lastSignedEventAt:state.webhookEventAt||null,lastMatchingEventAt:state.webhookMatchingAt||null,lastInboundAt:state.webhookAt||null},inboundCount:state.messages.filter(m=>m.direction==='in').length};
  if(!config)return result;
  try{const account=await waGraph(config,config.phoneId+'?fields=id,display_phone_number,verified_name');result.apiConnection=String(account.id)===config.phoneId?'connected':'account_mismatch';result.account={name:account.verified_name||config.name,phoneId:config.phoneId,displayPhone:account.display_phone_number||config.displayPhone}}
  catch{result.apiConnection='verification_failed';result.account={phoneId:config.phoneId,name:config.name,displayPhone:config.displayPhone}}
  if(businessAccountId){
    try{const phones=await waGraph(config,businessAccountId+'/phone_numbers?fields=id&limit=100');if(!phones.data?.some(p=>String(p.id)===config.phoneId)){result.subscription={status:'number_not_found_in_account'};return result}const apps=await waGraph(config,businessAccountId+'/subscribed_apps');result.subscription={status:apps.data?.length?'apps_subscribed':'no_apps_subscribed',count:apps.data?.length||0}}
    catch{result.subscription={status:'unable_to_verify'}}
  }
  result.nextStep=result.apiConnection!=='connected'?'Refresh the WhatsApp access token for this registered number.':!result.webhook.lastInboundAt?'Verify the messages webhook subscription on the same WhatsApp Business Account, then send a new incoming message.':'Open the inbox to inspect the received conversation.';
  return result;
}
async function waSend(config,to,text){
  const result=await waGraph(config,config.phoneId+'/messages',{messaging_product:'whatsapp',recipient_type:'individual',to,type:'text',text:{body:text}});
  if(!result.messages?.[0]?.id)throw Error('Meta did not confirm the message.');
  return result.messages[0].id;
}
function waContact(state,number,name){const existing=state.contacts.find(c=>c.number===number);if(existing){if(name)existing.name=name;return}if(state.contacts.length<1000)state.contacts.unshift({number,name:name||number,savedAt:new Date().toISOString()})}
async function waOwnerRoute(request,env,url){
  if(request.headers.has('Origin')&&request.headers.get('Origin')!==url.origin)return json({error:'Origin mismatch'},403);
  const config=await waConfig(env);
  if(request.method==='GET'){
    const {state}=await waReadState(env);
    if(url.searchParams.get('check')==='1')return json(await waHealth(env));
    return json({connected:Boolean(config),account:config?{phoneId:config.phoneId,name:config.name,displayPhone:config.displayPhone}:null,webhook:{url:url.origin+'/webhooks/whatsapp',verifyToken:config?.verifyToken||null,lastReceivedAt:state.webhookAt},settings:state.settings,messages:state.messages,contacts:state.contacts,statusPublishing:false});
  }
  if(request.method!=='POST'||!request.headers.get('Content-Type')?.startsWith('application/json'))return json({error:'JSON POST required'},405);
  const body=await request.json();
  if(body.action==='connect'){
    const phoneId=String(body.phoneId||'').trim(),token=String(body.token||'').trim(),appSecret=String(body.appSecret||'').trim();
    if(!/^\d{5,30}$/.test(phoneId)||!token||token.length>4096||!appSecret||appSecret.length>256)return json({error:'Enter the Meta phone number ID, access token and app secret.'},400);
    if(!env.FB_VAULT_KEY)return json({error:'The encrypted configuration vault is unavailable.'},503);
    if(config&&config.phoneId!==phoneId)return json({error:'Disconnecting or replacing an existing number requires a separate migration.'},409);
    const next={phoneId,token,appSecret,verifyToken:config?.verifyToken||crypto.randomUUID()+crypto.randomUUID()};
    let account;try{account=await waGraph(next,phoneId+'?fields=id,display_phone_number,verified_name')}catch(error){return json({error:error.message},400)}
    if(String(account.id)!==phoneId)return json({error:'Meta returned a different phone number.'},400);
    next.name=account.verified_name||'WhatsApp Business';next.displayPhone=account.display_phone_number||'';
    await storePrivate(env,waConfigName,next);
    return json({connected:true,account:{phoneId,name:next.name,displayPhone:next.displayPhone},webhook:{url:url.origin+'/webhooks/whatsapp',verifyToken:next.verifyToken}});
  }
  if(body.action==='settings'){
    if(!config)return json({error:'Connect WhatsApp first.'},409);
    if(typeof body.autoReply!=='boolean'||typeof body.autoSave!=='boolean'||typeof body.replyText!=='string'||body.replyText.length>1000||body.autoReply&&!body.replyText.trim())return json({error:'Check the automation settings.'},400);
    await waChange(env,s=>{s.settings={autoReply:body.autoReply,autoSave:body.autoSave,replyText:body.replyText.trim()}});
    return json({saved:true});
  }
  const number=String(body.number||'');
  if(!/^\d{5,20}$/.test(number))return json({error:'Invalid contact.'},400);
  const {state}=await waReadState(env);
  const inbound=state.messages.find(m=>m.number===number&&m.direction==='in');
  if(!inbound)return json({error:'No incoming conversation with this contact.'},404);
  if(body.action==='save-contact'){await waChange(env,s=>waContact(s,number,inbound.name));return json({saved:true})}
  if(body.action==='reply'){
    if(!config)return json({error:'Connect WhatsApp first.'},409);
    if(Date.now()-inbound.at>=86400000)return json({error:'The 24-hour customer reply window has closed. An approved template is required.'},409);
    const text=typeof body.text==='string'?body.text.trim():'';
    if(!text||text.length>4096)return json({error:'Enter a reply up to 4,096 characters.'},400);
    let id;try{id=await waSend(config,number,text)}catch(error){return json({error:error.message},502)}
    await waChange(env,s=>{s.messages.unshift({id,number,name:inbound.name,direction:'out',text,at:Date.now()});s.messages=s.messages.slice(0,500)});
    return json({sent:true,id});
  }
  return json({error:'Unknown WhatsApp action.'},400);
}
async function waWebhook(request,env,url){
  if(!env.BUCKET)return info('Unavailable',503);
  const config=await waConfig(env);
  if(!config)return info('Not configured',404);
  if(request.method==='GET'){
    const q=url.searchParams;
    if(q.get('hub.mode')!=='subscribe'||q.get('hub.verify_token')!==config.verifyToken)return info('Forbidden',403);
    await waChange(env,s=>{s.webhookVerifiedAt=new Date().toISOString()});
    return info(q.get('hub.challenge')||'');
  }
  if(request.method!=='POST')return info('Method not allowed',405);
  const signature=request.headers.get('X-Hub-Signature-256')||'';
  if(!/^sha256=[a-f0-9]{64}$/i.test(signature))return info('Forbidden',403);
  if(Number(request.headers.get('content-length'))>1048576)return info('Too large',413);
  const raw=await request.arrayBuffer();if(raw.byteLength>1048576)return info('Too large',413);
  const key=await crypto.subtle.importKey('raw',new TextEncoder().encode(config.appSecret),{name:'HMAC',hash:'SHA-256'},false,['verify']);
  const bytes=Uint8Array.from(signature.slice(7).match(/../g),hex=>parseInt(hex,16));
  if(!await crypto.subtle.verify('HMAC',key,bytes,raw))return info('Forbidden',403);
  let payload;try{payload=JSON.parse(new TextDecoder().decode(raw))}catch{return info('Invalid JSON',400)}
  if(payload.object!=='whatsapp_business_account')return info('OK');
  await waChange(env,s=>{s.webhookEventAt=new Date().toISOString();if((payload.entry||[]).some(entry=>(entry.changes||[]).some(c=>c.field==='messages'&&String(c.value?.metadata?.phone_number_id)===config.phoneId)))s.webhookMatchingAt=s.webhookEventAt});
  for(const entry of payload.entry||[])for(const change of entry.changes||[]){
    const value=change.value;if(change.field!=='messages'||String(value?.metadata?.phone_number_id)!==config.phoneId)continue;
    for(const message of value.messages||[]){
      const number=String(message.from||''),id=String(message.id||''),at=Number(message.timestamp)*1000;
      if(!/^\d{5,20}$/.test(number)||!id||id.length>512||!Number.isFinite(at)||at>Date.now()+300000)continue;
      const name=String(value.contacts?.find(c=>c.wa_id===number)?.profile?.name||number).slice(0,160);
      const text=message.type==='text'?String(message.text?.body||'').slice(0,4096):'['+String(message.type||'message').slice(0,40)+']';
      const reply=await waChange(env,s=>{
        s.webhookAt=new Date().toISOString();if(s.messages.some(m=>m.id===id))return '';
        s.messages.unshift({id,number,name,direction:'in',text,at});s.messages.sort((a,b)=>b.at-a.at);s.messages=s.messages.slice(0,500);
        if(s.settings.autoSave)waContact(s,number,name);
        for(const n of Object.keys(s.greetings))if(Date.now()-s.greetings[n]>=86400000)delete s.greetings[n];
        if(s.settings.autoReply&&message.type==='text'&&Date.now()-at<86400000&&!s.greetings[number]){s.greetings[number]=Date.now();return s.settings.replyText}
        return '';
      });
      if(reply){try{const outId=await waSend(config,number,reply);await waChange(env,s=>{s.messages.unshift({id:outId,number,name,direction:'out',text:reply,at:Date.now(),automatic:true});s.messages=s.messages.slice(0,500)})}catch{/* Do not retry an ambiguous send or duplicate a greeting. */}}
    }
  }
  return info('OK');
}
