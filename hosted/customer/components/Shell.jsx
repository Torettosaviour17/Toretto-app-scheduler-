import {useEffect, useRef, useState} from 'react';

export function Brand() {
  return <a className="brand" href="/welcome"><img src="/icon.svg" width="36" height="36" alt=""/>After Dark</a>;
}

export function InstallButton() {
  const dialog = useRef(null);
  const [prompt, setPrompt] = useState(null);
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
    <button className="button quiet" onClick={install}>Install app</button>
    <dialog ref={dialog} aria-labelledby="install-title"><form method="dialog">
      <h2 id="install-title">Install After Dark</h2>
      <p><strong>Android:</strong> In Chrome, open the menu and select <b>Install app</b> or <b>Add to Home screen</b>.</p>
      <p><strong>iPhone:</strong> In Safari, tap Share, then <b>Add to Home Screen</b>.</p>
      <button className="button primary">Done</button>
    </form></dialog>
  </>;
}

export function Shell({navigation, children, footer, hasWorkspaceNav}) {
  return <div className={hasWorkspaceNav ? 'site site-workspace' : 'site'}>
    <header className="topbar"><Brand/>{navigation}</header>
    <main>{children}</main>
    {footer ?? <footer><Brand/><nav aria-label="Footer"><a href="/privacy">Privacy</a></nav></footer>}
  </div>;
}
