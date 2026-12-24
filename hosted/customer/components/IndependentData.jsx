import {useEffect,useState} from 'react';
import {BrandLogo,platforms} from './Platforms.jsx';

const api=import.meta.env.VITE_AFTER_DARK_API_URL?.replace(/\/$/,'');
export function session(){try{return JSON.parse(sessionStorage.getItem('after_dark_staging_session')||'null');}catch{return null;}}
export async function independentRequest(path,options={}){
  const saved=session();if(!saved?.access_token||saved.expires_at<=Date.now()/1000){const error=new Error('Session expired');error.status=401;throw error;}
  if(!api)throw Error('Backend configuration unavailable');
  const response=await fetch(api+path,{...options,headers:{...options.headers,Authorization:'Bearer '+saved.access_token},cache:'no-store'});
  const data=await response.json().catch(()=>({}));if(!response.ok){const error=new Error(data.message||data.error||'Request unavailable');error.status=response.status;throw error;}return data;
}
export function IndependentConnections({account,platform}){
  const [connections,setConnections]=useState(null),[busy,setBusy]=useState(false),[error,setError]=useState(''),[consent,setConsent]=useState('');
  async function refresh(){if(account.role!=='admin')return;try{setConnections((await independentRequest('/api/v1/social/status')).connections);setError('');}catch(e){setError(e.message);}}
  useEffect(()=>{refresh();const update=()=>{if(!document.hidden)refresh();};window.addEventListener('focus',update);document.addEventListener('visibilitychange',update);return()=>{window.removeEventListener('focus',update);document.removeEventListener('visibilitychange',update);};},[account.role]);
  async function connect(provider){setBusy(true);setError('');setConsent('');let popup=null;try{popup=window.open('about:blank','_blank');if(popup)popup.opener=null;const {authorizationUrl}=await independentRequest('/api/v1/social/start/'+provider,{method:'POST'});const url=new URL(authorizationUrl);if(url.protocol!=='https:'||url.hostname!==(provider==='meta'?'www.facebook.com':'accounts.google.com'))throw Error('Invalid authorization URL');setConsent(url.href);if(popup)popup.location.replace(url.href);}catch(e){if(popup)popup.close();setError(e.message);}finally{setBusy(false);}}
  const selected=platform?platforms.filter(p=>p.id===platform):platforms.filter(p=>['facebook','instagram','youtube'].includes(p.id));
  return <div className="platform-workspace">{selected.map(item=>{const provider=item.id==='youtube'?'youtube':'meta',status=connections?.[provider],connected=Boolean(status?.connection);return <section className="workspace-card platform-intro" key={item.id}><BrandLogo id={item.id} className="platform-icon"/><div><h2>{item.name}</h2><p>{item.detail}</p><span className="platform-badge">{account.role==='admin'&&connected?'Connected and verified':account.role==='admin'?'Not verified':'Customer authorization not yet open'}</span></div>{account.role==='admin'&&<button className="button primary" disabled={busy||!status?.configured} onClick={()=>connect(provider)}>{busy?'Connecting…':connected?'Reconnect':'Connect'}</button>}</section>;})}{account.role==='admin'?<><button className="button quiet" onClick={refresh}>Refresh connections</button>{consent&&<a className="button quiet" href={consent} target="_blank" rel="noopener noreferrer">Open authorization in browser</a>}</>:<p className="muted">Customer connections require a separate provider authorization. Owner accounts are not shared.</p>}{error&&<p role="alert">{error}</p>}</div>;
}
export function IndependentPosts({posts,refresh,initialChannel='facebook'}){
  const [channel,setChannel]=useState(initialChannel),[caption,setCaption]=useState(''),[at,setAt]=useState(''),[media,setMedia]=useState(''),[busy,setBusy]=useState(false),[notice,setNotice]=useState('');
  async function save(e){e.preventDefault();setBusy(true);setNotice('');try{await independentRequest('/api/v1/queue',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({channel,caption,at:new Date(at).toISOString(),...(media?{media}:{})})});setCaption('');setNotice('Draft saved. Live publishing is not yet available.');await refresh();}catch(e){setNotice(e.message);}finally{setBusy(false);}}
  return <><section className="workspace-card"><h2>Create post</h2><p className="muted">Prepare a draft. Live publishing remains in the original scheduler.</p><form onSubmit={save} className="profile-form"><label>Platform<select value={channel} onChange={e=>setChannel(e.target.value)}>{['facebook','instagram','youtube'].map(p=><option key={p}>{p}</option>)}</select></label><label>Caption<textarea required maxLength={2200} value={caption} onChange={e=>setCaption(e.target.value)}/></label><label>Date and time<input required type="datetime-local" value={at} onChange={e=>setAt(e.target.value)}/></label><label>Media URL<input type="url" value={media} onChange={e=>setMedia(e.target.value)}/></label><button className="button primary" disabled={busy}>{busy?'Saving…':'Save draft'}</button></form>{notice&&<p role="status">{notice}</p>}</section><section className="workspace-card"><h2>Posts</h2>{posts.length?posts.map(p=><div className="platform-setting" key={p.id}><div><strong>{p.caption}</strong><p>{p.channel} · {new Date(p.at).toLocaleString()} · Draft</p></div></div>):<p>No drafts saved in this version yet.</p>}</section></>;
}

export function IndependentMediaMigration({account}){
  const [busy,setBusy]=useState(false),[preview,setPreview]=useState(null),[progress,setProgress]=useState(null),[result,setResult]=useState(null),[error,setError]=useState('');
  if(account?.role!=='admin')return null;
  async function run(apply){
    if(apply&&!window.confirm('Copy the archived media into the independent storage and update the imported post URLs? The original files will remain untouched.'))return;
    setBusy(true);setError('');setResult(null);setProgress({apply,scanned:0,planned:0,migrated:0,external:0,failed:0});
    const totals={scanned:0,planned:0,migrated:0,stored:0,alreadyStored:0,alreadyMigrated:0,external:0,failed:0};
    let cursor=null,pages=0;
    try{
      do{
        const batch=await independentRequest('/api/v1/admin/migrate-media',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({apply,cursor,limit:10})});
        for(const key of ['scanned','planned','migrated','stored','alreadyStored','alreadyMigrated','external'])totals[key]+=(batch[key]||0);
        totals.failed+=(batch.failed?.length||0);
        cursor=batch.nextCursor||null;
        setProgress({...totals,apply});
        pages++;
        if(pages>30)throw Error('Migration stopped because the page limit was reached. Resume from the next batch.');
      }while(cursor);
      setResult({...totals,apply});
      if(apply)setPreview(null);else setPreview({...totals});
    }catch(e){setError(e.message||'Media migration could not complete.');if(!apply)setPreview(null);}
    finally{setBusy(false);}
  }
  return <section className="workspace-card" aria-labelledby="media-migration-heading">
    <h2 id="media-migration-heading">Archive media migration</h2>
    <p className="muted">Move archived images and videos from the old host into this app's storage. A dry run checks every imported post first; the original files are never deleted.</p>
    <div className="actions">
      <button className="button quiet" disabled={busy} onClick={()=>run(false)}>{busy?'Working…':'Check archived media'}</button>
      <button className="button primary" disabled={busy||!preview||preview.failed>0||preview.planned===0} onClick={()=>run(true)}>Copy {preview?.planned||0} media files</button>
    </div>
    {progress&&<p role="status" className="muted">Scanned {progress.scanned} records · {progress.apply?'':'Ready to copy '}{progress.migrated} copied · {progress.external} external links · {progress.failed} failures</p>}
    {result&&<p role="status">Finished: {result.apply?result.migrated+' files copied':'dry run found '+result.planned+' files to copy'}; {result.external} external links left unchanged; {result.failed} failures.</p>}
    {error&&<p role="alert">{error}</p>}
  </section>;
}
