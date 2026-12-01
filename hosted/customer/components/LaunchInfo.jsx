import {Roadmap} from './Roadmap.jsx';

export function LaunchInfo() {
  return <section className="landing-section" id="roadmap" aria-labelledby="roadmap-title">
    <div className="landing-section-heading"><h2 id="roadmap-title">More ways to publish</h2><p>Plan content across channels in one calendar. Facebook Pages come first, with the rest on the roadmap.</p></div>
    <Roadmap/>
  </section>;
}

export function TrustInfo() {
  return <section className="landing-section trust-section" id="trust" aria-labelledby="trust-title">
    <div className="trust-heading"><h2 id="trust-title">Your account and data.</h2><p>What After Dark asks for when you join and when publishing opens.</p></div>
    <dl className="trust-list">
      <div><dt>Waitlist details</dt><dd>After Dark saves your first and last names, verified account email and ID, and joining date to keep your place.</dd></div>
      <div><dt>Facebook permissions</dt><dd>When customer connections open, you’ll approve Page access on Facebook and choose which Page to connect. You can revoke access in Facebook’s Business Integrations settings.</dd></div>
      <div><dt>Privacy and deletion</dt><dd>See how your information is used and how to request that it be removed. <a href="/privacy">Privacy notice</a> · <a href="/data-deletion">Data deletion instructions</a></dd></div>
    </dl>
  </section>;
}
