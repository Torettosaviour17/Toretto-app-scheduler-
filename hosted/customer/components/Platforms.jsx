import {useEffect,useRef,useState} from 'react';
export const platforms = [
  {id:'facebook', name:'Facebook', detail:'Page posts, photos and videos.'},
  {id:'whatsapp', name:'WhatsApp', detail:'Business inbox, contacts and automated replies.'},
  {id:'instagram', name:'Instagram', detail:'Posts, Reels and eligible Stories.'},
  {id:'tiktok', name:'TikTok', detail:'Video and photo posts.'},
  {id:'youtube', name:'YouTube', detail:'Videos and Shorts.'},
  {id:'x', name:'X / Twitter', detail:'Text and media posts.'},
  {id:'meta-ads', name:'Meta Ads', detail:'Campaigns, budgets and performance.'},
  {id:'google-ads', name:'Google Ads', detail:'Campaigns, budgets and performance.'},
];
export function BrandLogo({id,className=''}) {return <img className={'platform-brand-logo '+className} data-brand={id} src={'/brand/'+id+'.svg'} alt=""/>;}

export function PlatformSelector({value, onChange}) {
  const selected=platforms.find(p=>p.id===value)||platforms[0];
  const menu=useRef(null);useEffect(()=>{const outside=e=>{if(menu.current?.open&&!menu.current.contains(e.target))menu.current.open=false;};const escape=e=>{if(e.key==='Escape'&&menu.current?.open){menu.current.open=false;menu.current.querySelector('summary').focus();}};document.addEventListener('pointerdown',outside);document.addEventListener('keydown',escape);return()=>{document.removeEventListener('pointerdown',outside);document.removeEventListener('keydown',escape)}},[]);
  return <div className="platform-switch"><span>Platform</span><details ref={menu} className="customer-platform-menu"><summary aria-label={'Switch platform, currently '+selected.name}><BrandLogo id={selected.id}/><span>{selected.name}</span></summary><div className="customer-platform-options">{platforms.map(p=><button type="button" key={p.id} aria-current={p.id===value?'page':undefined} onClick={event=>{event.currentTarget.closest('details').open=false;onChange(p.id)}}><BrandLogo id={p.id}/><span>{p.name}</span><small>{p.id==='youtube'?'YouTube workspace':p.id==='facebook'?'First at launch':'Coming soon'}</small></button>)}</div></details></div>;
}

const features = {
  instagram:['Posts','Reels','Stories','Calendar'],
  tiktok:['Posts','Videos','Calendar','Account'],
  youtube:['Videos','Shorts','Calendar','Channel'],
  x:['Posts','Media','Calendar','Account'],
  'meta-ads':['Campaigns','Ad sets','Creative','Performance'],
  'google-ads':['Campaigns','Ad groups','Creative','Performance'],
};

function MetaAdsWorkspace(){
  const [data,setData]=useState(null),[portfolio,setPortfolio]=useState(''),[accountId,setAccountId]=useState(''),[activity,setActivity]=useState(null),[error,setError]=useState(''),[busy,setBusy]=useState(false),[token,setToken]=useState('');
  async function request(query='',method='GET',body){const r=await fetch('/api/customer/meta-ads'+query,{method,...(body?{headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}:{})});const d=await r.json();if(!r.ok)throw Error(d.error||'Connection unavailable');return d}
  async function connect(method='GET',query='',body){setBusy(true);setError('');try{const next=await request(query,method,body);setData(next);setPortfolio('all');setAccountId(next.accounts?.[0]?.adAccountId||'');setToken('')}catch(e){setError(e.message)}finally{setBusy(false)}}
  useEffect(()=>{connect()},[]);
  useEffect(()=>{setActivity(null);if(!accountId)return;let active=true;request('?account='+encodeURIComponent(accountId)).then(d=>{if(active)setActivity(d)}).catch(e=>{if(active)setError(e.message)});return()=>{active=false}},[accountId]);
  const groups=[{id:'all',name:'All ad accounts',accountIds:data?.accounts?.map(a=>a.adAccountId)||[]},...(data?.portfolios||[])],group=groups.find(p=>p.id===portfolio),accounts=data?.accounts?.filter(a=>group?.accountIds.includes(a.adAccountId))||[],account=accounts.find(a=>a.adAccountId===accountId);
  const money=(value,currency)=>{if(value===null||value===undefined||!currency)return 'Unavailable';try{const f=new Intl.NumberFormat('en',{style:'currency',currency});return f.format(Number(value)/10**f.resolvedOptions().maximumFractionDigits)}catch{return 'Unavailable'}};
  return <div className="platform-workspace"><section className="workspace-card platform-intro"><BrandLogo id="meta-ads" className="platform-icon"/><div><h2>Meta Ads</h2><p>Manage your authorized business portfolios.</p></div><span className="platform-badge">{data?.status==='connected'?'Connected':'Read-only preview'}</span></section>
  {data?.status==='connected'?<><section className="workspace-card"><h2>Business workspace</h2><div className="meta-switcher"><label>Business portfolio<select value={portfolio} onChange={e=>{setPortfolio(e.target.value);setAccountId(groups.find(p=>p.id===e.target.value)?.accountIds[0]||'')}}>{groups.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</select></label><label>Ad account<select value={accountId} disabled={!accounts.length} onChange={e=>setAccountId(e.target.value)}>{!accounts.length&&<option value="">No accounts available</option>}{accounts.map(a=><option key={a.adAccountId} value={a.adAccountId}>{a.name}</option>)}</select></label></div>{data.warning&&<p role="status">{data.warning}</p>}<details><summary>Connection settings</summary><button className="button quiet" disabled={busy} onClick={()=>connect('GET','?check=1')}>Refresh accounts</button> <button className="button quiet" disabled={busy} onClick={async()=>{if(await window.afterDarkDialog.confirm('Disconnect Meta Ads?'))connect('DELETE')}}>Disconnect</button></details></section>
  {account&&<><section className="workspace-card"><h2>{account.name}</h2><p className="muted">{account.adAccountId} · {account.currency}</p><div className="platform-feature-grid">{[['Running ads',activity?.counts?.active],['Paused ads',activity?.counts?.paused],['Ads needing review',activity?.counts?.issues],['Reported spend',activity?money(activity.account.amountSpent,account.currency):null]].map(([label,value])=><div className="workspace-card" key={label}><strong>{value??'—'}</strong><p>{label}</p></div>)}</div>{activity&&<><h3>Billing & funds</h3><p>Amount due: {money(activity.account.balance,account.currency)}</p><p className="muted">Meta’s balance field is not spendable funds. Confirm available funds in Ads Manager.</p>{activity.ads.slice(0,20).map(ad=><div className="platform-setting" key={ad.id}><strong>{ad.name}</strong><span className="platform-badge">{ad.status}</span></div>)}</>}</section><CustomerMetaDrafts key={account.adAccountId} account={account}/></>}</>:<section className="workspace-card"><h2>Connect Meta</h2><p>Use an authorized Marketing API token to discover your accounts. Meta app approval may be needed for customer access.</p><form onSubmit={e=>{e.preventDefault();connect('POST','',{token})}}><label>Access token<input type="password" value={token} required autoComplete="off" onChange={e=>setToken(e.target.value)}/></label><button className="button primary" disabled={busy}>{busy?'Connecting…':'Discover businesses'}</button></form></section>}{error&&<p role="alert">{error}</p>}</div>
}
function CustomerMetaDrafts({account}){const [drafts,setDrafts]=useState([]),[draft,setDraft]=useState(null),[error,setError]=useState(''),[busy,setBusy]=useState(false);const endpoint='/api/customer/meta-ads/drafts';async function load(){const r=await fetch(endpoint+'?account='+encodeURIComponent(account.adAccountId));const d=await r.json();if(!r.ok)throw Error(d.error);setDrafts(d.drafts)}useEffect(()=>{load().catch(e=>setError(e.message))},[]);const change=(key,value)=>setDraft(d=>({...d,[key]:value}));return <section className="workspace-card"><h2>Campaigns</h2>{draft?<form onSubmit={async e=>{e.preventDefault();setBusy(true);try{const r=await fetch(endpoint,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({...draft,action:'save',adAccountId:account.adAccountId})});const d=await r.json();if(!r.ok)throw Error(d.error);setDraft(null);await load()}catch(e){setError(e.message)}finally{setBusy(false)}}}><label>Campaign name<input required value={draft.title} onChange={e=>change('title',e.target.value)}/></label><label>Objective<select value={draft.objective} onChange={e=>change('objective',e.target.value)}>{['AWARENESS','TRAFFIC','ENGAGEMENT','LEADS','APP_PROMOTION','SALES'].map(v=><option key={v} value={'OUTCOME_'+v}>{v.replace('_',' ')}</option>)}</select></label><label>Budget ({account.currency})<input required type="number" min=".01" step=".01" value={draft.budget} onChange={e=>change('budget',e.target.value)}/></label><button className="button primary" disabled={busy}>Save draft</button><button className="button quiet" type="button" onClick={()=>setDraft(null)}>Cancel</button></form>:<><button className="button primary" onClick={()=>setDraft({title:'',objective:'OUTCOME_LEADS',budget:'',budgetType:'Lifetime',placements:['facebook','instagram']})}>Create campaign</button>{drafts.map(d=><div className="platform-setting" key={d.id}><div><strong>{d.title}</strong><p>{d.currency} {d.budget} · Draft</p></div><button className="button quiet" onClick={()=>setDraft(d)}>Edit</button></div>)}</>}<p className="muted">Drafts are saved privately. Customer ad activation is not open yet.</p>{error&&<p role="alert">{error}</p>}</section>}


function CustomerYouTubeWorkspace(){
 const [data,setData]=useState(null),[busy,setBusy]=useState(false),[error,setError]=useState('');
 async function api(method='GET',payload){const r=await fetch('/api/customer/youtube',{method,...(payload?{headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)}:{})});const d=await r.json();if(!r.ok)throw Error(d.error||'YouTube unavailable');return d;}
 async function refresh(){try{setData(await api())}catch(e){setError(e.message)}}
 useEffect(()=>{refresh()},[]);
 async function action(name){setBusy(true);setError('');try{const d=await api('POST',{action:name});if(d.authorizationUrl){window.location.assign(d.authorizationUrl);return}setData(d);await refresh()}catch(e){setError(e.message)}finally{setBusy(false)}}
 return <div className="platform-workspace"><section className="workspace-card platform-intro"><BrandLogo id="youtube" className="platform-icon"/><div><h2>YouTube</h2><p>Connect your channel with Google to schedule videos and Shorts.</p></div><span className="platform-badge">{data?.status==='connected'?'Active':data?.status==='reconnect'?'Reconnect required':'Not connected'}</span></section>
 {data?.status==='connected'?<><section className="workspace-card"><h2>{data.channel?.name}</h2><p>Your YouTube channel is connected.</p><button className="button quiet" onClick={()=>refresh()}>Refresh</button> <button className="button quiet" disabled={busy} onClick={()=>action('disconnect')}>Disconnect</button></section><section className="workspace-card"><h2>Scheduled videos</h2>{data.posts?.length?data.posts.map(p=><div className="platform-setting" key={p.id}><div><strong>{p.title}</strong><p>{new Date(p.due).toLocaleString()} · {p.status}</p></div></div>):<p>No videos scheduled yet.</p>}</section></>:<section className="workspace-card"><h2>Connect YouTube</h2><p>Sign in with Google and approve access. No API tokens or developer credentials needed.</p><button className="button primary" disabled={busy||data?.configured===false} onClick={()=>action('connect')}>{busy?'Connecting…':'Connect with Google'}</button>{data?.configured===false&&<p>Google connection setup is pending.</p>}</section>}
 {error&&<p role="alert">{error}</p>}</div>;
}
export function PlatformWorkspace({platform,independent=false,independentContent}) {
  const item = platforms.find(p => p.id === platform);
  if (!item) return null;
  if(independentContent)return <div className="platform-workspace">{independentContent}</div>;
  if(!independent&&platform==='meta-ads')return <MetaAdsWorkspace/>;
  if(!independent&&platform==='youtube')return <CustomerYouTubeWorkspace/>;
  return <div className="platform-workspace">
    <section className="workspace-card platform-intro">
      <BrandLogo id={item.id} className="platform-icon"/>
      <div><h2>{item.name}</h2><p>{item.detail}</p></div>
      <span className="platform-badge">Coming soon</span>
    </section>
    {platform === 'whatsapp' ? <>
      <div className="platform-feature-grid">
        <section className="workspace-card"><h2>WhatsApp Status</h2><p>Manual publishing only. WhatsApp does not currently offer an official API for posting Status updates.</p><span className="platform-badge">Automatic scheduling unavailable</span></section>
        <section className="workspace-card"><h2>Inbox</h2><p>Receive and reply to customer messages from your connected business number.</p><span className="platform-badge">Coming soon</span></section>
        <section className="workspace-card"><h2>Contacts</h2><p>Manage contacts saved inside After Dark, separate from your phone address book.</p><span className="platform-badge">Coming soon</span></section>
        <section className="workspace-card"><h2>Business connection</h2><p>Connect a WhatsApp Business account to enable messaging.</p><button className="button quiet" disabled>Connect WhatsApp · Coming soon</button></section>
      </div>
      <section className="workspace-card">
        <h2>WhatsApp settings</h2>
        <div className="platform-setting"><div><strong>Automatic chatbot replies</strong><p>Reply to incoming customer messages when connected.</p></div><input type="checkbox" role="switch" aria-label="Automatic chatbot replies" disabled/></div>
        <div className="platform-setting"><div><strong>Save new contacts</strong><p>Save an inbound customer's name and number in After Dark, with appropriate consent.</p></div><input type="checkbox" role="switch" aria-label="Save new contacts" disabled/></div>
        <p className="muted">Both switches unlock after the business connection is implemented.</p>
      </section>
    </> : <div className="platform-feature-grid">{features[platform].map(name => <section className="workspace-card" key={name}><h2>{name}</h2><p>Connect this platform when its integration is ready.</p><span className="platform-badge">Coming soon</span></section>)}</div>}
  </div>;
}
