import {createRoot} from 'react-dom/client';
import {AccountEntry} from './components/AccountEntry.jsx';
import {Landing} from './components/Landing.jsx';
import {Workspace} from './components/Workspace.jsx';
import {AuthReturn} from './components/AuthReturn.jsx';
import './styles.css';

const screens = {
  '/app': <Workspace/>,
  '/signin': <AccountEntry create={false}/>,
  '/create-account': <AccountEntry create/>,
  '/auth/confirm': <AuthReturn mode="confirm"/>,
  '/auth/callback': <AuthReturn mode="oauth"/>,
};
const pathname=location.pathname.replace(/\/$/,'')||'/';
const view=location.hostname.endsWith('.vercel.app')&&pathname==='/'?new URLSearchParams(location.search).get('view'):null;
const route=view==='signin'?'/signin':view==='create-account'?'/create-account':pathname;
createRoot(document.getElementById('root')).render(screens[route] ?? <Landing/>);
if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => {});
