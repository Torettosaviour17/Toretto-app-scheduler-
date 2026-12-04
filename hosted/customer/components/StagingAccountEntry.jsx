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
 async function submit(event){
  event.preventDefault();setBusy(true);setError('');setNotice('');
  try{
   const payload=create?{email,password,options:{data:{full_name:name}}}:{email,password};
   const result=await authRequest(create?'signup':'token?grant_type=password',payload);
   if(create){setNotice(result.session?'Account created. Please sign in to continue.':'Check your email to confirm your account, then sign in.');}
   else{
    if(!result.access_token)throw new Error('Sign-in did not return an access token');
    const verified=await verifyBackend(result.access_token);
    sessionStorage.setItem('after_dark_staging_session',JSON.stringify({access_token:result.access_token,refresh_token:result.refresh_token,expires_at:Math.floor(Date.now()/1000)+(result.expires_in||3600)}));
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
   <p className="muted">{create?<>Already registered? <a href="/signin">Sign in</a>.</>:<>New here? <a href="/create-account">Create an account</a>.</>}</p>
  </section>
 </Shell>;
}
