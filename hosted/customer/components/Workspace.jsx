import {useEffect, useLayoutEffect, useRef, useState} from 'react';
import {Calendar} from './Calendar.jsx';
import {Plans} from './LandingDetails.jsx';
import {ProfileForm} from './ProfileForm.jsx';
import {Roadmap} from './Roadmap.jsx';
import {InstallButton, Shell} from './Shell.jsx';
import {platforms, PlatformSelector, PlatformWorkspace} from './Platforms.jsx';

const tabs = [
  {id:'home', label:'Home', icon:'M3 10.5 12 3l9 7.5V21h-6v-7H9v7H3z'},
  {id:'calendar', label:'Calendar', icon:'M5 5h14a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2zm2-2v4m10-4v4M3 10h18'},
  {id:'posts', label:'Posts', icon:'M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01'},
  {id:'coming-soon', label:'Coming soon', icon:'M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20zm0-15v5l3 2'},
  {id:'profile', label:'Profile', icon:'M16 8a4 4 0 1 1-8 0 4 4 0 0 1 8 0zm-12 12a8 5 0 0 1 16 0'},
];
const themes = {system:'System', light:'Light', dark:'Dark'};
const themeKey = 'after-dark-workspace-theme';
const planNames = {free:'Free', go:'Go', plus:'Plus', pro:'Pro'};
const membershipDate = value => new Intl.DateTimeFormat('en-GB',{dateStyle:'medium',timeZone:'Africa/Lagos'}).format(new Date(value));

function DailyUsage({account}) {
  const {plan, used, dailyLimit, remaining} = account;
  return <section className="workspace-card daily-usage" aria-labelledby="usage-heading">
    <div className="usage-heading">
      <h2 id="usage-heading">Daily usage</h2>
      <span className="usage-plan">{planNames[plan]} plan</span>
    </div>
    {dailyLimit === null ? <p>{used} activities today · Daily limit pending</p> : <>
      <div className="usage-totals">
        <span><strong>{remaining.toLocaleString()}</strong> left today</span>
        <span>{used.toLocaleString()} of {dailyLimit.toLocaleString()} used</span>
      </div>
      {dailyLimit > 0 && <progress aria-label="Daily activities used" value={Math.min(used, dailyLimit)} max={dailyLimit}/>}
    </>}
    <p className="muted">One allowance across all connected platforms. Resets at midnight Lagos time.</p>
    {account.membershipExpiresAt&&<p className="muted">Membership expires {membershipDate(account.membershipExpiresAt)} · {account.membershipDaysRemaining} day{account.membershipDaysRemaining===1?'':'s'} remaining.</p>}
  </section>;
}

function currentTab() {
  const hash = location.hash.slice(1);
  if (platforms.some(p => p.id !== 'facebook' && hash === 'platform-' + p.id)) return hash;
  if (hash === 'settings') return 'profile';
  if (hash === 'upgrade') return 'upgrade';
  if (hash === 'connections') return 'connections';
  return tabs.find(tab => tab.id === hash)?.id ?? 'home';
}

function savedTheme() {
  try {
    const theme = localStorage.getItem(themeKey);
    if (Object.hasOwn(themes, theme)) return theme;
  } catch {
    // Appearance can still be changed when browser storage is unavailable.
  }
  return 'system';
}

export function Workspace() {
  const [tab, setTab] = useState(currentTab);
  const [theme, setTheme] = useState(savedTheme);
  const [account, setAccount] = useState(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const accessDialog = useRef(null);
  const upgradeDialog = useRef(null);
  const expiryDialog = useRef(null);

  useEffect(() => {
    const updateTab = () => {
      setTab(currentTab());
      window.scrollTo(0, 0);
    };
    window.addEventListener('hashchange', updateTab);
    return () => window.removeEventListener('hashchange', updateTab);
  }, []);

  useLayoutEffect(() => {
    const system = window.matchMedia('(prefers-color-scheme: light)');
    const applyTheme = () => {
      document.documentElement.dataset.theme = theme === 'system'
        ? (system.matches ? 'light' : 'dark')
        : theme;
    };
    applyTheme();
    if (theme === 'system') system.addEventListener('change', applyTheme);
    return () => system.removeEventListener('change', applyTheme);
  }, [theme]);

  function changeTheme(event) {
    const preference = event.target.value;
    setTheme(preference);
    try {
      localStorage.setItem(themeKey, preference);
    } catch {
      // The current choice remains active for this visit.
    }
  }

  useEffect(() => {
    const controller = new AbortController();
    async function loadProfile(usageOnly = false) {
      try {
        const response = await fetch('/api/customer/waitlist', {signal:controller.signal});
        if (response.status === 401) {
          window.location.assign('/app');
          return;
        }
        if (!response.ok) throw new Error('Profile unavailable');
        const next = await response.json();
        if (usageOnly) {
          const {plan, planSource, used, dailyLimit, remaining, day,membershipExpiresAt,membershipDaysRemaining,membershipExpiringSoon} = next;
          setAccount(current => current && {...current, plan, planSource, used, dailyLimit, remaining, day,membershipExpiresAt,membershipDaysRemaining,membershipExpiringSoon});
        } else {
          setAccount(next);
        }
      } catch (error) {
        if (!usageOnly && error.name !== 'AbortError') setFailed(true);
      }
    }
    loadProfile();
    function refreshUsage() {
      if (!document.hidden) loadProfile(true);
    }
    const refreshTimer = window.setInterval(refreshUsage, 60_000);
    document.addEventListener('visibilitychange', refreshUsage);
    return () => {
      controller.abort();
      window.clearInterval(refreshTimer);
      document.removeEventListener('visibilitychange', refreshUsage);
    };
  }, [attempt]);

  useEffect(() => {
    if(!account?.profileComplete||!account.membershipExpiringSoon||document.hidden||tab==='upgrade')return;
    const key='after-dark-expiry-reminder:'+account.membershipExpiresAt+':'+account.day;
    try{if(localStorage.getItem(key)||accessDialog.current?.open||upgradeDialog.current?.open||expiryDialog.current?.open)return;expiryDialog.current?.showModal();localStorage.setItem(key,'1');}catch{}
  },[account?.day,account?.membershipExpiresAt,account?.membershipExpiringSoon,account?.profileComplete,tab]);

  useEffect(() => {
    if(account?.membershipExpiringSoon)return;
    if (!account?.profileComplete || account.plan === 'pro' || tab === 'upgrade' || document.hidden) return;
    const weekday = new Date(account.day + 'T12:00:00Z').getUTCDay();
    if (![1, 3, 5].includes(weekday)) return;
    const key = 'after-dark-upgrade-reminder';
    try {
      if (localStorage.getItem(key) === account.day) return;
      if (accessDialog.current?.open) return;
      upgradeDialog.current?.showModal();
      localStorage.setItem(key, account.day);
    } catch {
      // A browser without local storage cannot reliably limit reminders.
    }
  }, [account?.day, account?.plan, account?.profileComplete, account?.membershipExpiringSoon, tab]);

  const signOut = <a className="button quiet sign-out" href="/signout-with-chatgpt?return_to=%2Fwelcome" target="_top">Sign out</a>;
  const joined = account?.status === 'waitlisted';
  const selectedPlatform = tab.startsWith('platform-') ? tab.slice(9) : 'facebook';
  const platformView = selectedPlatform !== 'facebook';
  return <Shell hasWorkspaceNav={account?.profileComplete} navigation={account?.profileComplete &&
    <nav aria-label="Membership"><a className="button quiet upgrade-link" href="#upgrade" aria-current={tab === 'upgrade' ? 'page' : undefined}>Upgrade your plan</a></nav>}>
    {!account ? <section className="workspace-card">
      <h1>Open your workspace</h1>
      {failed ? <><p role="alert">We couldn’t load your profile. Please try again.</p>
        <button className="button primary" onClick={() => {setFailed(false); setAttempt(attempt + 1);}}>Try again</button></> :
        <p role="status">Loading your profile…</p>}
    </section> : !account.profileComplete ? <section className="account-entry workspace-card">
      <h1>{joined ? 'Complete your profile' : 'Create your profile'}</h1>
      {joined && <p>Your waitlist place is saved.</p>}
      <ProfileForm account={account} onSaved={setAccount} enrolling={!joined}/>
      {signOut}
    </section> : <div className="workspace">
      <PlatformSelector value={selectedPlatform} onChange={id => {location.hash = id === 'facebook' ? 'home' : 'platform-' + id;}}/>
      <div className="workspace-heading">
        <div><h1>{platformView ? platforms.find(p => p.id === selectedPlatform).name : tab === 'home' ? `Welcome, ${account.firstName}` : tab === 'upgrade' ? 'Upgrade your plan' : tab === 'connections' ? 'Connections' : tabs.find(item => item.id === tab).label}</h1>
          {tab === 'home' && <span className="status">On the waitlist</span>}</div>
        {['home', 'calendar', 'posts'].includes(tab) && <button className="button primary" onClick={() => accessDialog.current.showModal()}>Create post</button>}
      </div>
      <nav className="workspace-nav" aria-label="Workspace" hidden={platformView}>
        {tabs.map(({id,label,icon}) => <a key={id} href={'#' + id} className="workspace-nav-link" aria-current={tab === id ? 'page' : undefined}>
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={icon}/></svg>
          <span>{label}</span>
        </a>)}
      </nav>
      {account.membershipExpiringSoon&&<section className="workspace-card" role="status"><h2>Membership expiring soon</h2><p>Your {planNames[account.plan]} plan expires in {account.membershipDaysRemaining} day{account.membershipDaysRemaining===1?'':'s'}. Your account will return to Free unless renewed or another active membership applies.</p><a className="button quiet" href="#upgrade">View plans</a></section>}
      {platformView && <><DailyUsage account={account}/><PlatformWorkspace platform={selectedPlatform}/><a className="button quiet" href="#profile">Account settings</a></>}
      {(tab === 'home' || tab === 'profile') && <DailyUsage account={account}/>}
      {tab === 'calendar' && <Calendar/>}
      {tab === 'posts' && <section className="workspace-card"><p>Scheduling opens at launch.</p></section>}
      {tab === 'coming-soon' && <Roadmap workspace/>}
      {tab === 'connections' && <iframe src="/connections" title="ChatGPT connection settings" style={{width:'100%',height:780,border:0,borderRadius:16}}/>}
      {tab === 'upgrade' && <Plans currentPlan={account.plan} planSource={account.planSource}/>}
      {tab === 'profile' && <section className="workspace-card" aria-labelledby="profile-heading">
        <h2 id="profile-heading">Personal details</h2>
        <ProfileForm account={account} onSaved={setAccount}/>
      </section>}
      <section className="workspace-card workspace-settings" aria-labelledby="settings-heading" hidden={tab !== 'profile'}>
        <h2 id="settings-heading">Settings</h2>
        <div className="settings-row">
          <label htmlFor="appearance">Appearance</label>
          <select id="appearance" value={theme} onChange={changeTheme}>
            {Object.entries(themes).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
        </div>
        <div className="settings-row"><span>Connections</span><a className="button quiet" href="#connections">Manage</a></div>
        <div className="settings-row settings-install">
          <span>After Dark app</span>
          <InstallButton/>
        </div>
        <div className="settings-row">
          <span>Account session</span>
          {signOut}
        </div>
      </section>
      <dialog ref={accessDialog} aria-labelledby="access-title"><form method="dialog">
        <h2 id="access-title">Scheduling opens at launch</h2>
        <p>Your {planNames[account.plan]} plan will be available when customer scheduling opens.</p>
        <button className="button primary">Got it</button>
      </form></dialog>
      <dialog ref={upgradeDialog} aria-labelledby="upgrade-title"><form method="dialog">
        <h2 id="upgrade-title">Explore an upgrade</h2>
        <p>Compare plans for higher daily limits and planned content tools.</p>
        <div className="actions">
          <a className="button primary" href="#upgrade" onClick={() => upgradeDialog.current.close()}>View plans</a>
          <button className="button quiet">Maybe later</button>
        </div>
      </form></dialog>
      <dialog ref={expiryDialog} aria-labelledby="expiry-title"><form method="dialog"><h2 id="expiry-title">Your membership is almost over</h2><p>Your {planNames[account.plan]} plan expires in {account.membershipDaysRemaining} day{account.membershipDaysRemaining===1?'':'s'}{account.membershipExpiresAt?' ('+membershipDate(account.membershipExpiresAt)+')':''}. Renew to keep your benefits.</p><div className="actions"><a className="button primary" href="#upgrade" onClick={()=>expiryDialog.current.close()}>View plans</a><button className="button quiet">Dismiss</button></div></form></dialog>
    </div>}
  </Shell>;
}
