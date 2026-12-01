async function graphRead(e,path,token=e.META_TOKEN){
 if(!token)return {ok:false,error:{message:'No saved Facebook connection'}};
 const r=await fetch('https://graph.facebook.com/'+e.META_GRAPH_VERSION+'/'+path,{headers:{Authorization:'Bearer '+token},signal:AbortSignal.timeout(15000)});
 const d=await r.json();
 if(!r.ok||d.error)return {ok:false,error:{code:d.error?.code,message:String(d.error?.message||'Request failed').replaceAll(token||'','[redacted]')}};
 return {ok:true,data:d};
}
async function inspectVisibility(env,e,rows){
 const ids=[...new Set(rows.filter(p=>p.channel==='facebook'&&p.status==='published'&&p.result).sort((a,b)=>b.due-a.due).slice(0,3).map(p=>p.result))];
 const posts=[];
 for(const id of ids){
  const result=await graphRead(e,encodeURIComponent(id)+'?fields=id,message,created_time,permalink_url,is_published,is_hidden,privacy,application{id,name},status_type');
  const extras={};for(const field of ['timeline_visibility','targeting','feed_targeting'])extras[field]=await graphRead(e,encodeURIComponent(id)+'?fields='+field);
  posts.push({id,result,extras});
 }
 const config=await readPrivate(env,'config');const app={id:config?.appId,checks:{}};
 if(config){const token=config.appId+'|'+config.secret;for(const field of ['restrictions'])app.checks[field]=await graphRead(e,config.appId+'?fields=id,'+field,token);}
 const feed=await graphRead(e,e.FACEBOOK_PAGE_ID+'/feed?fields=id,message,status_type,permalink_url&limit=50');
 const feedIds=new Set(feed.ok?(feed.data.data||[]).map(p=>p.id):[]);
 for(const p of posts)p.inPageFeed=feed.ok?feedIds.has(p.id):null;
 const manualComparison=await graphRead(e,e.FACEBOOK_PAGE_ID+'_122118435357506489?fields=id,is_published,is_hidden,privacy,permalink_url,application');
 const page=await graphRead(e,e.FACEBOOK_PAGE_ID+'?fields=id,name,link,username,is_published,has_transitioned_to_new_page_experience');
 app.publicationStatus='Not exposed by these Graph API fields; check Publish in the Meta app dashboard.';
 return {checkedAt:new Date().toISOString(),page,posts,app,feedCheck:{ok:feed.ok,count:feed.ok?feed.data.data?.length:undefined,error:feed.error},manualComparison,warning:'Published status alone does not prove visibility to a visitor without an app role.'};
}
