import {useEffect,useState} from 'react';
import {Shell} from './Shell.jsx';
import {startGoogleLogin} from './AuthReturn.jsx';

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
 const [social,setSocial]=useState(null),[consent,setConsent]=useState(''),[connecting,setConnecting]=useState(''),[connectionMessage,setConnectionMessage]=useState('');
 async function refreshSocial(accessToken=token){try{const r=await fetch(api+'/api/v1/social/status',{headers:{Authorization:'Bearer '+accessToken}});if(!r.ok)throw Error('Connection status unavailable (HTTP '+r.status+')');setSocial((await r.json()).connections);}catch(e){setConnectionMessage(e.message);}}
 async function beginSocial(provider){
  setConsent('');setConnectionMessage('Preparing official authorization…');setConnecting(provider);
  let popup=null;
  try{
   if(!social?.[provider]?.configured)throw Error('Provider configuration incomplete. '+(social?.[provider]?.missingConfiguration?.join(', ')||'Refresh connection status or check Render configuration.'));
   popup=window.open('about:blank','_blank');if(popup)popup.opener=null;
   const r=await fetch(api+'/api/v1/social/start/'+provider,{method:'POST',headers:{Authorization:'Bearer '+token},signal:AbortSignal.timeout(20000)});const data=await r.json();
   if(!r.ok)throw Error('Connection failed (HTTP '+r.status+'): '+(data.error||'Try again'));
   const url=new URL(data.authorizationUrl);if(url.protocol!=='https:'||url.hostname!==(provider==='meta'?'www.facebook.com':'accounts.google.com'))throw Error('Invalid authorization URL');
   setConsent(url.href);if(popup){popup.location.replace(url.href);setConnectionMessage('Authorization opened. Complete consent, then return here and refresh status.');}else setConnectionMessage('Your browser blocked the new tab. Tap Open official authorization screen below.');
  }catch(e){if(popup)popup.close();setConnectionMessage(e.message);}finally{setConnecting('');}
 }
 const [token,setToken]=useState(''),[caption,setCaption]=useState(''),[channel,setChannel]=useState('facebook'),[at,setAt]=useState(''),[media,setMedia]=useState(''),[queue,setQueue]=useState([]);
 useEffect(()=>{if(create)return;let saved;try{saved=JSON.parse(sessionStorage.getItem('after_dark_staging_session')||'null');}catch{}if(!saved?.access_token||saved.expires_at<=Date.now()/1000)return;verifyBackend(saved.access_token).then(async verified=>{setToken(saved.access_token);setRole(verified.role);if(verified.role==='admin'){const r=await fetch(api+'/api/v1/admin/migration',{headers:{Authorization:'Bearer '+saved.access_token}});if(r.ok)setArchive(await r.json());await refreshSocial(saved.access_token);}await refreshQueue(saved.access_token);}).catch(()=>sessionStorage.removeItem('after_dark_staging_session'));},[create]);
 async function refreshQueue(accessToken=token){if(!accessToken)return;const response=await fetch(api+'/api/v1/queue',{headers:{Authorization:'Bearer '+accessToken}});const result=await response.json();if(!response.ok)throw Error(result.error||'Queue unavailable');setQueue(result.items||[]);}
 async function saveSchedule(event){event.preventDefault();setBusy(true);setError('');try{const response=await fetch(api+'/api/v1/queue',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+token},body:JSON.stringify({caption,channel,at:new Date(at).toISOString(),...(media?{media}: {})})});const result=await response.json();if(!response.ok)throw Error(result.error||'Could not save');await refreshQueue();setNotice('Saved to staging queue only. This will NOT publish to social media.');setCaption('');}catch(e){setError(e.message)}finally{setBusy(false)}}
 async function submit(event){
  event.preventDefault();setBusy(true);setError('');setNotice('');
  try{
   const payload=create?{email,password,data:{full_name:name}}:{email,password};
   const result=await authRequest(create?'signup?redirect_to='+encodeURIComponent(location.origin+'/auth/confirm'):'token?grant_type=password',payload);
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
 async function oauth(provider){
  if(!configured)return;
  if(provider==='Google'){setBusy(true);setError('');try{await startGoogleLogin();}catch(e){setError('Google sign-in is not available: '+e.message);setBusy(false);}return;}
  if(provider==='ChatGPT'){location.assign('https://toretto-post-desk.cloudlesspoppy8.chatgpt.site/signin-with-chatgpt?return_to=%2Fapp');return;}
  setNotice('Facebook account login requires separate provider configuration.');
 }
 return <Shell navigation={<nav><a href="/">Home</a></nav>}>
  <section className="account-entry workspace-card" aria-labelledby="auth-title">
   <h1 id="auth-title">{token?'After Dark account':create?'Create your account':'Welcome back'}</h1>
   {!token&&<>
   <p>{create?'Choose how you want to join After Dark.':'Sign in using the same account you registered with.'}</p>
   <div className="auth-provider-list">
    <button type="button" className="button quiet" disabled={busy||!configured} onClick={()=>oauth('Google')}>Continue with Google</button>
    <button type="button" className="button quiet" onClick={()=>oauth('Facebook')}>Continue with Facebook <small>Setup pending</small></button>
    <button type="button" className="button quiet" onClick={()=>oauth('ChatGPT')}>Continue with ChatGPT <small>Existing After Dark</small></button>
   </div>
   <p className="muted">Or use your email and password</p>
   <form onSubmit={submit} className="auth-email-form">
    {create&&<label>Full name<input required autoComplete="name" value={name} onChange={e=>setName(e.target.value)}/></label>}
    <label>Email address<input type="email" required autoComplete="email" value={email} onChange={e=>setEmail(e.target.value)}/></label>
    <label>Password<input type="password" required minLength={6} autoComplete={create?'new-password':'current-password'} value={password} onChange={e=>setPassword(e.target.value)}/></label>
    <button className="button primary" disabled={!configured||busy}>{busy?'Please wait…':create?'Create account':'Sign in'}</button>
   </form>
   {!configured&&<p role="status" className="muted">Account registration will be available when the staging authentication configuration is connected.</p>}
   </>}
   {notice&&<p role="status">{notice}</p>}{error&&<p role="alert">{error}</p>}
   {role==='admin'&&<section className="workspace-card" aria-label="Migration inventory"><h2>Migration inventory</h2><p>Read-only archive. Original publishing remains active.</p>{archive?<><p>{archive.total} imported records</p><ul>{Object.entries(archive.archive).map(([platform,count])=><li key={platform}>{platform}: {count}</li>)}</ul></>:<p>Inventory unavailable. Refresh after the staging backend is deployed.</p>}<p>Publishing and cutover remain disabled.</p></section>}
   {role==='admin'&&<section className="workspace-card" aria-label="Social connections"><h2>Authorize staging accounts</h2><p>Connect through the official provider consent screens. The original publisher stays active.</p>{['meta','youtube'].map(provider=><div key={provider}><h3>{provider==='meta'?'Facebook and Instagram':'YouTube'}</h3><p>{social?.[provider]?.connection?'Connected and verified':social?.[provider]?.configured?'Ready for authorization':'Awaiting provider configuration'}</p>{social?.[provider]?.missingConfiguration?.length>0&&<p role="status">Missing in Render: {social[provider].missingConfiguration.join(', ')}</p>}<button type="button" className="button primary" disabled={Boolean(connecting)} onClick={()=>beginSocial(provider)}>{connecting===provider?'Connecting…':social?.[provider]?.connection?'Reconnect':'Connect'}</button></div>)}{connectionMessage&&<p role="status" aria-live="polite">{connectionMessage}</p>}{consent&&<p><a href={consent} target="_blank" rel="noopener noreferrer">Open official authorization screen</a></p>}<button type="button" className="button quiet" onClick={()=>refreshSocial()}>Refresh connection status</button></section>}
   {token&&<section className="workspace-card" aria-label="Staging scheduling test"><h2>Test scheduling (not live publishing)</h2><p>Posts saved here will not go to Facebook, Instagram or YouTube.</p><form onSubmit={saveSchedule}><label>Platform<select value={channel} onChange={e=>setChannel(e.target.value)}><option value="facebook">Facebook</option><option value="instagram">Instagram</option><option value="youtube">YouTube</option></select></label><label>Caption<textarea required maxLength={2200} value={caption} onChange={e=>setCaption(e.target.value)}/></label><label>Future date and time<input type="datetime-local" required value={at} onChange={e=>setAt(e.target.value)}/></label><label>HTTPS media URL (optional)<input type="url" value={media} onChange={e=>setMedia(e.target.value)}/></label><button className="button primary" disabled={busy}>Save staging schedule</button></form><h3>Saved test posts ({queue.length})</h3><ul>{queue.slice(-10).map(item=><li key={item.id}>{item.channel}: {item.caption.slice(0,80)} — {item.status}</li>)}</ul></section>}
   <p className="muted">{create?<>Already registered? <a href="/signin">Sign in</a>.</>:<>New here? <a href="/create-account">Create an account</a>.</>}</p>
  </section>
 </Shell>;
}
