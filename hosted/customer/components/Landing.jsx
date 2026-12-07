import {Faq, Plans, Workflow} from './LandingDetails.jsx';
import {LaunchInfo, TrustInfo} from './LaunchInfo.jsx';
import {LandingFooter} from './LandingFooter.jsx';
import {PlannerDemo} from './PlannerDemo.jsx';
import {InstallButton, Shell} from './Shell.jsx';
import './landing.css';

function JoinButton({children}) {
  return <a className="button primary landing-join" href="/create-account">{children}<span className="join-arrow" aria-hidden="true"/></a>;
}

export function Landing() {
  const navigation = <nav className="landing-nav" aria-label="Main">
    <a href="#how-it-works">How it works</a><a href="#plans">Plans</a><a href="#roadmap">What’s coming</a>
    <a className="button quiet" href="/signin">Sign in</a>
  </nav>;

  return <Shell navigation={navigation} footer={<LandingFooter/>}>
    <div className="landing">
      <section className="landing-hero">
        <div className="landing-intro">
          <span className="status">Early access waitlist open</span>
          <h1>Plan once. <em>Let your posts go out.</em></h1>
          <p>Build a week of content in one sitting. Add your photos, videos, and captions, then let After Dark handle publishing when each post is due. Facebook Pages are first, with more channels planned.</p>
          <div className="actions"><JoinButton>Create account &amp; join</JoinButton><InstallButton/></div>
          <p className="landing-signin-note">Create your free account. Customer publishing is coming soon.</p>
          <div className="landing-platform-icons" aria-label="Social platforms">{['facebook','instagram','youtube','whatsapp','tiktok','x','meta-ads','google-ads'].map(id=><img key={id} src={'/brand/'+id+'.svg'} alt={id}/>)}</div>
        </div>
        <PlannerDemo/>
      </section>
      <Workflow/>
      <LaunchInfo/>
      <Plans/>
      <TrustInfo/>
      <Faq/>
      <section className="landing-close" aria-labelledby="join-title">
        <div><h2 id="join-title">Get your workspace ready.</h2><p>Join the waitlist and take a look around the calendar before publishing opens.</p></div>
        <JoinButton>Join the waitlist</JoinButton>
      </section>
    </div>
  </Shell>;
}
