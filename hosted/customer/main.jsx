import {createRoot} from 'react-dom/client';
import {AccountEntry} from './components/AccountEntry.jsx';
import {Landing} from './components/Landing.jsx';
import {Workspace} from './components/Workspace.jsx';
import {AuthReturn} from './components/AuthReturn.jsx';
import {SocialReturn} from './components/SocialReturn.jsx';
import './styles.css';

const screens = {
  '/app': <Workspace independent={location.hostname.endsWith('.vercel.app')}/>,
  '/signin': <AccountEntry create={false}/>,
  '/create-account': <AccountEntry create/>,
  '/auth/confirm': <AuthReturn mode="confirm"/>,
  '/auth/callback': <AuthReturn mode="oauth"/>,
  '/auth/social-complete': <SocialReturn/>,
};
const pathname=location.pathname.replace(/\/$/,'')||'/';
const view=location.hostname.endsWith('.vercel.app')&&pathname==='/'?new URLSearchParams(location.search).get('view'):null;
// Supabase may return to the configured Site URL if an exact route is absent.
// Handle a return on the canonical origin without forwarding codes elsewhere.
const rootReturn=pathname==='/'&&location.hostname==='afterdark-virid-seven.vercel.app';
const query=new URLSearchParams(location.search),fragment=new URLSearchParams(location.hash.slice(1));
const route=rootReturn&&query.has('code')?'/auth/callback':rootReturn&&fragment.get('type')==='signup'?'/auth/confirm':view==='signin'?'/signin':view==='create-account'?'/create-account':pathname;
createRoot(document.getElementById('root')).render(screens[route] ?? <Landing/>);
if ('serviceWorker' in navigator) {
  let controlled=Boolean(navigator.serviceWorker.controller),reloading=false;
  navigator.serviceWorker.addEventListener('controllerchange',()=>{
    if(controlled&&!reloading&&navigator.onLine){reloading=true;location.reload();}
    controlled=true;
  });
  navigator.serviceWorker.register('/sw.js',{updateViaCache:'none'}).then(registration=>{
    const check=()=>{if(navigator.onLine)registration.update().catch(()=>{});};
    window.addEventListener('online',check);
    document.addEventListener('visibilitychange',()=>{if(!document.hidden)check();});
    window.setInterval(check,60_000);
    check();
  }).catch(()=>{});
}
