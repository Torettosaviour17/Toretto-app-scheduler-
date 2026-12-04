import {useState} from 'react';
import {Shell} from './Shell.jsx';

const endpoint=import.meta.env.VITE_SUPABASE_URL?.replace(/\/$/,'');
const key=import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;
const configured=Boolean(endpoint&&key);
const api=import.meta.env.VITE_AFTER_DARK_API_URL?.replace(/\/$/,'');
async function verifyBackend(accessToken){
 if(!api)throw new Error('Backend API is not configured');
 const response=await fetch(api+'/api/v1/me',{headers:{Authorization:'Bearer '+accessToken}});
 const data=await response.json().catch(()=>({}));
 if(!response.ok||!data.user?.id)throw new Error(data.error||'Backend identity verification failed');
 return data;
}
const headers=()=>({'Content-Type':'application/json',apikey:key});
async function authRequest(path,payload){
 const response=await fetch(endpoint+'/auth/v1/'+path,{method:'POST',headers:headers(),body:JSON.stringify(payload)});
 const data=await response.json().catch(()=>({}));
 if(!response.ok)throw new Error(data.msg||data.error_description||data.message||'Authentication failed');
 return data;
}
export function StagingAccountEntry({create}){
 const [email,setEmail]=useState(''),[password,setPassword]=useState(''),[name,setName]=useState('');
 const [busy,setBusy]=useState(false),[notice,setNotice]=useState(''),[error,setError]=useState('');
 const [archive,setArchive]=useState(null),[role,setRole]=useState(null);
 const [social,setSocial]=useState(null),[consent,setConsent]=useState('');
 async function refreshSocial(accessToken=token){const r=await fetch(api+'/api/v1/social/status',{headers:{Authorization:'Bearer '+accessToken}});if(r.ok)setSocial((await r.json()).connections);else setError('Connection status unavailable');}
 async function beginSocial(provider){setConsent('');setError('');try{const r=await fetch(api+'/api/v1/social/start/'+provider,{method:'POST',headers:{Authorization:'Bearer '+token}});const data=await r.json();if(!r.ok)throw Error('Provider configuration is not ready');setConsent(data.authorizationUrl);}catch(e){setError(e.message);}}
 const [token,setToken]=useState(''),[caption,setCaption]=useState(''),[channel,setChannel]=useState('facebook'),[at,setAt]=useState(''),[media,setMedia]=useState(''),[queue,setQueue]=useState([]);
 async function refreshQueue(accessToken=token){if(!accessToken)return;const response=await fetch(api+'/api/v1/queue',{headers:{Authorization:'Bearer '+accessToken}});const result=await response.json();if(!response.ok)throw Error(result.error||'Queue unavailable');setQueue(result.items||[]);}
 async function saveSchedule(event){event.preventDefault();setBusy(true);setError('');try{const response=await fetch(api+'/api/v1/queue',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+token},body:JSON.stringify({caption,channel,at:new Date(at).toISOString(),...(media?{media}: {})})});const result=await response.json();if(!response.ok)throw Error(result.error||'Could not save');await refreshQueue();setNotice('Saved to staging queue only. This will NOT publish to social media.');setCaption('');}catch(e){setError(e.message)}finally{setBusy(false)}}
 async function submit(event){
  event.preventDefault();setBusy(true);setError('');setNotice('');
  try{
   const payload=create?{email,password,data:{full_name:name}}:{email,password};
   const result=await authRequest(create?'signup':'token?grant_type=password',payload);
   if(create){setNotice(result.access_token?'Account created. Please sign in to continue.':'Check your email to confirm your account, then sign in.');}
   else{
    if(!result.access_token)throw new Error('Sign-in did not return an access token');
    const verified=await verifyBackend(result.access_token);
    sessionStorage.setItem('after_dark_staging_session',JSON.stringify({access_token:result.access_token,refresh_token:result.refresh_token,expires_at:Math.floor(Date.now()/1000)+(result.expires_in||3600)}));
    setToken(result.access_token);
    setRole(verified.role);
    if(verified.role==='admin'){
     const inventory=await fetch(api+'/api/v1/admin/migration',{headers:{Authorization:'Bearer '+result.access_token}});
     if(inventory.ok)setArchive(await inventory.json());
     await refreshSocial(result.access_token);
    }
    await refreshQueue(result.access_token);
    setNotice('Signed in and connected to Render as '+(verified.user.email||'your account')+'. Publishing remains disabled until migration checks finish.');
   }
  }catch(e){setError(e.message)}finally{setBusy(false)}
 }
 function oauth(provider){
  if(!configured)return;
  // OAuth must use PKCE with a verified callback and linked user identity.
  setNotice(provider+' sign-in will be enabled after its OAuth callback and provider configuration are verified.');
 }
 return <Shell navigation={<nav><a href="/">Home</a></nav>}>
  <section className="account-entry workspace-card" aria-labelledby="auth-title">
   <h1 id="auth-title">{create?'Create your account':'Welcome back'}</h1>
   <p>{create?'Choose how you want to join After Dark.':'Sign in using the same account you registered with.'}</p>
   <div className="auth-provider-list">
    <button type="button" className="button quiet" onClick={()=>oauth('Google')}>Continue with Google <small>Setup pending</small></button>
    <button type="button" className="button quiet" onClick={()=>oauth('Facebook')}>Continue with Facebook <small>Setup pending</small></button>
    <button type="button" className="button quiet" onClick={()=>oauth('ChatGPT')}>Continue with ChatGPT <small>Integration pending</small></button>
   </div>
   <p className="muted">Or use your email and password</p>
   <form onSubmit={submit} className="auth-email-form">
    {create&&<label>Full name<input required autoComplete="name" value={name} onChange={e=>setName(e.target.value)}/></label>}
    <label>Email address<input type="email" required autoComplete="email" value={email} onChange={e=>setEmail(e.target.value)}/></label>
    <label>Password<input type="password" required minLength={6} autoComplete={create?'new-password':'current-password'} value={password} onChange={e=>setPassword(e.target.value)}/></label>
    <button className="button primary" disabled={!configured||busy}>{busy?'Please wait…':create?'Create account':'Sign in'}</button>
   </form>
   {!configured&&<p role="status" className="muted">Account registration will be available when the staging authentication configuration is connected.</p>}
   {notice&&<p role="status">{notice}</p>}{error&&<p role="alert">{error}</p>}
   {role==='admin'&&<section className="workspace-card" aria-label="Migration inventory"><h2>Migration inventory</h2><p>Read-only archive. Original publishing remains active.</p>{archive?<><p>{archive.total} imported records</p><ul>{Object.entries(archive.archive).map(([platform,count])=><li key={platform}>{platform}: {count}</li>)}</ul></>:<p>Inventory unavailable. Refresh after the staging backend is deployed.</p>}<p>Publishing and cutover remain disabled.</p></section>}
   {role==='admin'&&<section className="workspace-card" aria-label="Social connections"><h2>Authorize staging accounts</h2><p>Connect through the official provider consent screens. The original publisher stays active.</p>{['meta','youtube'].map(provider=><div key={provider}><h3>{provider==='meta'?'Facebook and Instagram':'YouTube'}</h3><p>{social?.[provider]?.connection?'Connected and verified':social?.[provider]?.configured?'Ready for authorization':'Awaiting provider configuration'}</p><button type="button" className="button primary" disabled={!social?.[provider]?.configured} onClick={()=>beginSocial(provider)}>Connect</button></div>)}{consent&&<p><a href={consent} target="_blank" rel="noopener noreferrer">Open official authorization screen</a></p>}<button type="button" className="button quiet" onClick={()=>refreshSocial()}>Refresh connection status</button></section>}
   {token&&<section className="workspace-card" aria-label="Staging scheduling test"><h2>Test scheduling (not live publishing)</h2><p>Posts saved here will not go to Facebook, Instagram or YouTube.</p><form onSubmit={saveSchedule}><label>Platform<select value={channel} onChange={e=>setChannel(e.target.value)}><option value="facebook">Facebook</option><option value="instagram">Instagram</option><option value="youtube">YouTube</option></select></label><label>Caption<textarea required maxLength={2200} value={caption} onChange={e=>setCaption(e.target.value)}/></label><label>Future date and time<input type="datetime-local" required value={at} onChange={e=>setAt(e.target.value)}/></label><label>HTTPS media URL (optional)<input type="url" value={media} onChange={e=>setMedia(e.target.value)}/></label><button className="button primary" disabled={busy}>Save staging schedule</button></form><h3>Saved test posts ({queue.length})</h3><ul>{queue.slice(-10).map(item=><li key={item.id}>{item.channel}: {item.caption.slice(0,80)} — {item.status}</li>)}</ul></section>}
   <p className="muted">{create?<>Already registered? <a href="/signin">Sign in</a>.</>:<>New here? <a href="/create-account">Create an account</a>.</>}</p>
  </section>
 </Shell>;
}
