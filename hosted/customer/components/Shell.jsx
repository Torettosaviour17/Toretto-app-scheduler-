import {useEffect, useRef, useState} from 'react';

export function Brand() {
  const staging = location.hostname.includes('after-dark-migration-staging');
  return <a className="brand" href="/welcome"><img src="/icon-192.png" width="36" height="36" alt=""/>After Dark{staging && <span className="christmas-staging-label" aria-label="Christmas staging version">🎄 Christmas Test</span>}</a>;
}

export function InstallButton() {
  const dialog = useRef(null);
  const [prompt, setPrompt] = useState(null);
  const isiOS = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const isSafari = /Safari/.test(navigator.userAgent) && !/CriOS|FxiOS|EdgiOS|OPiOS/.test(navigator.userAgent);
  const [installed, setInstalled] = useState(
    () => window.matchMedia('(display-mode: standalone)').matches || navigator.standalone
  );
  useEffect(() => {
    function ready(event) {
      event.preventDefault();
      setPrompt(event);
    }
    function complete() {
      setInstalled(true);
      dialog.current?.close();
    }
    window.addEventListener('beforeinstallprompt', ready);
    window.addEventListener('appinstalled', complete);
    return () => {
      window.removeEventListener('beforeinstallprompt', ready);
      window.removeEventListener('appinstalled', complete);
    };
  }, []);

  async function install() {
    if (prompt) {
      try {
        const choice = await prompt.prompt();
        if (choice.outcome === 'accepted') setInstalled(true);
        return;
      } catch {
        // The deferred prompt may have expired. Show browser instructions.
      } finally {
        setPrompt(null);
      }
    }
    dialog.current.showModal();
  }

  if (installed) return null;
  return <>
    <button className="button quiet" onClick={install}>{isiOS ? 'Add to iPhone / iPad' : 'Install app'}</button>
    <dialog ref={dialog} aria-labelledby="install-title"><form method="dialog">
      <h2 id="install-title">Install After Dark</h2>
      <p><strong>Android:</strong> In Chrome, open the menu and select <b>Install app</b> or <b>Add to Home screen</b>.</p>
      <p><strong>iPhone or iPad:</strong> Open this page in Safari, tap <b>Share</b>, select <b>Add to Home Screen</b>, and tap <b>Add</b>. On newer iOS versions, choose <b>Open as Web App</b> if offered.</p>
      {isiOS && !isSafari && <p>For the most reliable installation, open this page in Safari first.</p>}
      <button className="button primary">Done</button>
    </form></dialog>
  </>;
}

export function Shell({navigation, children, footer, hasWorkspaceNav}) {
  const [online,setOnline]=useState(()=>navigator.onLine);
  useEffect(()=>{const update=()=>setOnline(navigator.onLine);window.addEventListener('online',update);window.addEventListener('offline',update);return()=>{window.removeEventListener('online',update);window.removeEventListener('offline',update);};},[]);
  return <div className={hasWorkspaceNav ? 'site site-workspace' : 'site'}>
    <header className="topbar"><Brand/>{navigation}</header>
    {!online&&<div className="offline-banner" role="status">You're offline. Your app is still here; reconnect to sync your data.</div>}
    <main>{children}</main>
    {footer ?? <footer><Brand/><nav aria-label="Footer"><a href="/privacy">Privacy</a></nav></footer>}
  </div>;
}
