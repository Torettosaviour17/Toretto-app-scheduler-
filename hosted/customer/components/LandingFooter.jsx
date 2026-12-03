import {Brand} from './Shell.jsx';

export function LandingFooter() {
  return <footer className="marketing-footer">
    <div className="footer-grid">
      <div className="footer-brand">
        <Brand/>
        <p>Plan your content in one calendar and let After Dark handle scheduled publishing.</p>
      </div>
      <nav aria-label="Product links">
        <h2>Product</h2>
        <a href="#how-it-works">How it works</a>
        <a href="#roadmap">What’s coming</a>
        <a href="#plans">Plans and pricing</a>
        <a href="/signin">Sign in</a>
      </nav>
      <nav aria-label="Privacy and help">
        <h2>Privacy and help</h2>
        <a href="#faq">Common questions</a>
        <a href="/support">Customer support</a>
        <a href="/privacy">Privacy notice</a>
        <a href="/data-deletion">Data deletion</a>
        <a href="/owner">Owner dashboard</a>
      </nav>
      <div className="footer-platforms">
        <h2>Social platforms</h2>
        <a className="footer-social" href="https://www.facebook.com/1308783775658337/posts/122118635859506489/" target="_blank" rel="noopener noreferrer"><img className="platform-brand-logo" src="/brand/facebook.svg" alt=""/>Code After Dark on Facebook</a>
        <p>Read the original After Dark Scheduler announcement.</p>
      </div>
    </div>
    <div className="footer-bottom"><span>After Dark Scheduler</span></div>
  </footer>;
}
