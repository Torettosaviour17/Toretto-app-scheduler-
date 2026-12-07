import {useEffect,useState} from 'react';
import {Shell} from './Shell.jsx';
import {startSocialLogin,productionOrigin} from './AuthReturn.jsx';
import {session} from './IndependentData.jsx';

const endpoint=import.meta.env.VITE_SUPABASE_URL?.replace(/\/$/,'');
const key=import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;
const api=import.meta.env.VITE_AFTER_DARK_API_URL?.replace(/\/$/,'');
const configured=Boolean(endpoint&&key&&api);
async function authRequest(path,payload){const response=await fetch(endpoint+'/auth/v1/'+path,{method:'POST',headers:{'Content-Type':'application/json',apikey:key},body:JSON.stringify(payload)});const data=await response.json().catch(()=>({}));if(!response.ok)throw Error(data.msg||data.error_description||data.message||'Authentication failed');return data;}
export function ProductionAccountEntry({create}){
 const [email,setEmail]=useState(''),[password,setPassword]=useState(''),[name,setName]=useState(''),[busy,setBusy]=useState(false),[notice,setNotice]=useState(''),[error,setError]=useState('');
 useEffect(()=>{if(location.origin!==productionOrigin){location.replace(productionOrigin+(create?'/create-account':'/signin'));return;}const saved=session();if(!create&&saved?.access_token&&saved.expires_at>Date.now()/1000)location.replace('/app');},[create]);
 async function submit(event){event.preventDefault();setBusy(true);setNotice('');setError('');try{
   const result=await authRequest(create?'signup?redirect_to='+encodeURIComponent(productionOrigin+'/auth/confirm'):'token?grant_type=password',create?{email,password,data:{full_name:name}}:{email,password});
   if(create){setNotice('Check your email to confirm your account, then sign in.');return;}
   if(!result.access_token)throw Error('Sign-in did not return a session');
   const verified=await fetch(api+'/api/v1/me',{headers:{Authorization:'Bearer '+result.access_token}});if(!verified.ok)throw Error('The backend could not verify your account.');
   sessionStorage.setItem('after_dark_staging_session',JSON.stringify({access_token:result.access_token,refresh_token:result.refresh_token,expires_at:Math.floor(Date.now()/1000)+(result.expires_in||3600)}));location.replace('/app');
 }catch(e){setError(e.message);}finally{setBusy(false);}}
 async function oauth(provider){setBusy(true);setError('');try{await startSocialLogin(provider);}catch(e){setError(e.message);setBusy(false);}}
 return <Shell navigation={<nav aria-label="Account navigation"><a className="button quiet" href={create?'/signin':'/create-account'}>{create?'Sign in':'Create account'}</a></nav>}><section className="account-entry workspace-card" aria-labelledby="auth-title"><h1 id="auth-title">{create?'Create your After Dark account':'Welcome back'}</h1><p>{create?'Choose how to join After Dark.':'Sign in to your After Dark workspace.'}</p><div className="auth-provider-list"><button type="button" className="button quiet" disabled={busy||!configured} onClick={()=>oauth('google')}><img src="/brand/google.svg" alt=""/><span>Continue with Google</span></button><button type="button" className="button quiet" disabled={busy||!configured} onClick={()=>oauth('facebook')}><img src="/brand/facebook.svg" alt=""/><span>Continue with Facebook</span></button><button type="button" className="button quiet" disabled aria-disabled="true"><img src="/brand/chatgpt.svg" alt=""/><span>Continue with ChatGPT</span><small>Not available yet</small></button></div><p className="muted">Or use your email and password</p><form onSubmit={submit} className="auth-email-form">{create&&<label>Full name<input required autoComplete="name" value={name} onChange={e=>setName(e.target.value)}/></label>}<label>Email address<input type="email" required autoComplete="email" value={email} onChange={e=>setEmail(e.target.value)}/></label><label>Password<input type="password" required minLength={6} autoComplete={create?'new-password':'current-password'} value={password} onChange={e=>setPassword(e.target.value)}/></label><button className="button primary" disabled={!configured||busy}>{busy?'Please wait…':create?'Create account':'Sign in'}</button></form>{notice&&<p role="status">{notice}</p>}{error&&<p role="alert">{error}</p>}{!configured&&<p role="status">Authentication is temporarily unavailable.</p>}<p className="muted">{create?<>Already registered? <a href="/signin">Sign in</a>.</>:<>New here? <a href="/create-account">Create an account</a>.</>}</p><p className="muted"><a href="/privacy">Privacy notice</a></p></section></Shell>;
}
