import {createRoot} from 'react-dom/client';
import {AccountEntry} from './components/AccountEntry.jsx';
import {Landing} from './components/Landing.jsx';
import {Workspace} from './components/Workspace.jsx';
import './styles.css';

const screens = {
  '/app': <Workspace/>,
  '/signin': <AccountEntry create={false}/>,
  '/create-account': <AccountEntry create/>,
};
createRoot(document.getElementById('root')).render(screens[location.pathname] ?? <Landing/>);
if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => {});
