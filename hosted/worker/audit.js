function lagosDay(ms=Date.now()){return new Date(ms+3600000).toISOString().slice(0,10)}
function hasPhoto(p){
 const scan=a=>a?.some(x=>x.media_type==='photo'||x.type==='photo'||scan(x.subattachments?.data));
 return !!scan(p.attachments?.data);
}
async function facebookAudit(e,day,send=fetch){
 if(!/^\d{4}-\d{2}-\d{2}$/.test(day)||!Number.isFinite(Date.parse(day+'T00:00:00+01:00')))throw Error('Use a valid YYYY-MM-DD day.');
 const start=Date.parse(day+'T00:00:00+01:00'),end=start+86400000,previous=start-86400000;
 const base='https://graph.facebook.com/'+e.META_GRAPH_VERSION+'/'+e.FACEBOOK_PAGE_ID+'/';
 async function list(edge,params){
  let url=new URL(base+edge);url.search=new URLSearchParams({...params,limit:'100'});const rows=[];
  for(let page=0;page<10;page++){
   const r=await send(url.href,{headers:{Authorization:'Bearer '+e.META_TOKEN},signal:AbortSignal.timeout(30000)}),data=await r.json();
   if(!r.ok||data.error)throw Object.assign(new Error('Facebook '+edge+' audit failed'+(data.error?.code?' (code '+data.error.code+')':'')+': '+String(data.error?.message||'Request failed').replaceAll(e.META_TOKEN,'[redacted]')),{metaCode:data.error?.code});
   if(!Array.isArray(data.data))throw Error('Facebook audit did not return a complete list.');rows.push(...data.data);
   if(!data.paging?.next)return rows;
   url=new URL(data.paging.next);if(url.origin!=='https://graph.facebook.com')throw Error('Unexpected Facebook pagination origin.');url.searchParams.delete('access_token');
  }
  throw Error('Facebook audit exceeded the pagination safety limit; no automatic top-up was attempted.');
 }
 const fields='id,message,created_time,attachments{type,media_type,subattachments{type,media_type}}';
 const published=await list('posts',{fields,since:String(Math.floor(previous/1000)),until:String(Math.floor(end/1000))});
 const scheduled=await list('scheduled_posts',{fields:fields+',scheduled_publish_time'});
 const clean=(p,time)=>({id:p.id,time,caption:p.message||'',hasImage:hasPhoto(p)});
 const todayPublished=published.filter(p=>{const t=Date.parse(p.created_time);return t>=start&&t<end}).map(p=>clean(p,Date.parse(p.created_time)));
 const yesterdayPublished=published.filter(p=>{const t=Date.parse(p.created_time);return t>=previous&&t<start}).map(p=>clean(p,Date.parse(p.created_time)));
 const todayScheduled=scheduled.filter(p=>{const t=Number(p.scheduled_publish_time)*1000;return t>=start&&t<end&&t>Date.now()}).map(p=>clean(p,Number(p.scheduled_publish_time)*1000));
 const unique=a=>[...new Map(a.map(p=>[p.id,p])).values()];
 const images=unique([...todayPublished,...todayScheduled]).filter(p=>p.hasImage);
 return {day,timeZone:'Africa/Lagos',checkedAt:new Date().toISOString(),goal:20,publishedImageCount:todayPublished.filter(p=>p.hasImage).length,scheduledImageCount:todayScheduled.filter(p=>p.hasImage).length,coveredImageCount:images.length,remaining:Math.max(0,20-images.length),published:todayPublished,scheduled:todayScheduled,yesterday:{day:lagosDay(previous),publishedImageCount:yesterdayPublished.filter(p=>p.hasImage).length,shortfall:Math.max(0,20-yesterdayPublished.filter(p=>p.hasImage).length)},source:'Facebook Page posts and scheduled_posts'};
}
