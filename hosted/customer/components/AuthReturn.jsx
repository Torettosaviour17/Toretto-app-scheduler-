import {useEffect,useState} from 'react';
import {createClient} from '@supabase/supabase-js';
import {Shell} from './Shell.jsx';

const endpoint=import.meta.env.VITE_SUPABASE_URL?.replace(/\/$/,'');
const key=import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;
const api=import.meta.env.VITE_AFTER_DARK_API_URL?.replace(/\/$/,'');
const oauthKey='after-dark-oauth';
export const productionOrigin=(import.meta.env.VITE_AFTER_DARK_FRONTEND_ORIGIN||'https://afterdark-virid-seven.vercel.app').replace(/\/$/,'');
let client;
function authClient(){if(!endpoint||!key)throw Error('Authentication is not configured.');return client??=createClient(endpoint,key,{auth:{flowType:'pkce',detectSessionInUrl:false,autoRefreshToken:false,persistSession:true,storage:sessionStorage,storageKey:oauthKey}});}
export async function startSocialLogin(provider){if(!['google','facebook'].includes(provider))throw Error('Provider is not supported');if(location.origin!==productionOrigin){location.replace(productionOrigin+'/signin');return;}const {error}=await authClient().auth.signInWithOAuth({provider,options:{redirectTo:productionOrigin+'/auth/callback'}});if(error)throw error;}
let active;
async function handleReturn(mode){
 const query=new URLSearchParams(location.search),fragment=new URLSearchParams(location.hash.slice(1));
 const code=query.get('code'),access=fragment.get('access_token');
 const failed=query.has('error')||fragment.has('error');
 history.replaceState(null,'',location.pathname);
 if(failed)throw Error('The verification link or sign-in request was rejected. Please try again.');
 if(mode==='confirm'){
   if(!access||fragment.get('type')!=='signup')return 'unknown';
   const {data,error}=await authClient().auth.getUser(access);
   if(error||!data.user?.email_confirmed_at)throw Error('Email verification could not be confirmed. Sign in or request a new email.');return 'confirmed';
 }
 if(!code)throw Error('No sign-in authorization was returned. Please start again.');
 const {data,error}=await authClient().auth.exchangeCodeForSession(code);
 if(error||!data.session?.access_token)throw Error('Google sign-in could not be verified. Please try again.');
 const session=data.session;
 const response=await fetch(api+'/api/v1/me',{headers:{Authorization:'Bearer '+session.access_token}});
 if(!response.ok)throw Error('The After Dark backend could not verify your session.');
 sessionStorage.setItem('after_dark_staging_session',JSON.stringify({access_token:session.access_token,refresh_token:session.refresh_token,expires_at:session.expires_at}));sessionStorage.removeItem(oauthKey);
 location.replace('/app');
 return 'signed-in';
}
export function AuthReturn({mode}){
 const [state,setState]=useState('checking'),[message,setMessage]=useState('');
 useEffect(()=>{let mounted=true;active??=handleReturn(mode);active.then(result=>{if(mounted)setState(result);}).catch(error=>{if(mounted){setMessage(error.message);setState('failed');}});return()=>{mounted=false;};},[mode]);
 return <Shell><section className="account-entry workspace-card" aria-live="polite"><h1>{mode==='confirm'?'Email confirmation':'Account sign-in'}</h1>{state==='checking'?<p>Checking your authorization…</p>:state==='confirmed'?<p>Your email has been confirmed successfully. You can now sign in.</p>:state==='signed-in'?<p>Your account has been verified. Opening your workspace.</p>:state==='unknown'?<p>Open the confirmation link sent to your email, or sign in if you have already verified it.</p>:<p role="alert">{message}</p>}{state!=='checking'&&<a className="button primary" href={productionOrigin+(state==='signed-in'?'/app':'/signin')}>{state==='signed-in'?'Continue to After Dark':'Return to login'}</a>}</section></Shell>;
}
