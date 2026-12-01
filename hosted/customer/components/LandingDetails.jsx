import {useEffect, useState} from 'react';
import launchPrices from '../launch-prices.json';

const workflow = [
  {title:'Open your workspace', body:'Sign in with ChatGPT and save your name to join the free waitlist.'},
  {title:'Connect a Facebook Page', body:'When scheduling opens, choose a Page you manage and authorize it through Facebook.'},
  {title:'Schedule and get back to work', body:'Add your captions, photos, or videos and choose when they go out. Check delivery in Posts when you return.'},
];

const plans = [
  {name:'Free', audience:'For getting started', detail:'Start planning content and explore your calendar.', status:'Waitlist open'},
  {name:'Go', audience:'For frequent publishers', detail:'Higher daily limits with manual planning and scheduling.', status:'Planned'},
  {name:'Plus', audience:'For AI-assisted publishing', detail:'Advanced planning tools for your content workflow.', status:'Planned'},
  {name:'Pro', audience:'For video workflows', detail:'ChatGPT access, permission controls and planned video integrations.', status:'Planned'},
];

const questions = [
  {question:'Which currencies will you support?', answer:'The planned monthly prices are shown in Nigerian naira (NGN) and US dollars (USD). Billing opens when paid plans launch.'},
  {question:'What can I use today?', answer:'Join the waitlist, install the app, and explore your Free workspace and calendar. The workspace will show your waitlist status when you sign back in.'},
  {question:'Can I publish to Facebook right away?', answer:'Customer Page connections and publishing are coming at launch. Once available, you’ll authorize a Facebook Page you manage and schedule from the app.'},
  {question:'Do I need to pay to join?', answer:'Joining the waitlist is free. Everyone starts on the Free plan.'},
  {question:'How do I install it on my phone?', answer:'Open this page in Chrome on Android or Safari on iPhone. Use Install app above, or choose Add to Home Screen from your browser menu.'},
];

export function Workflow() {
  return <section className="landing-section" id="how-it-works" aria-labelledby="workflow-title">
    <div className="landing-section-heading"><h2 id="workflow-title">From first sign-in to first scheduled post.</h2><p>Get your workspace today. Connect a Page and start publishing when scheduling opens.</p></div>
    <ol className="workflow-grid">
      {workflow.map(({title,body}) => <li key={title}><h3>{title}</h3><p>{body}</p></li>)}
    </ol>
  </section>;
}

export function Plans({currentPlan, planSource}) {
  const [pricing, setPricing] = useState({prices:launchPrices, freeLimit:5});
  useEffect(() => {
    const controller = new AbortController();
    fetch('/api/public/pricing', {signal:controller.signal})
      .then(response => response.ok ? response.json() : null)
      .then(data => { if (data) setPricing(data); })
      .catch(() => {});
    return () => controller.abort();
  }, []);
  const price = (amount, currency) => new Intl.NumberFormat(currency === 'NGN' ? 'en-NG' : 'en-US', {
    style:'currency', currency, minimumFractionDigits:0,
  }).format(amount / 100);
  return <section className={currentPlan ? 'workspace-card upgrade-plans' : 'landing-section'} id="plans" aria-labelledby="plans-title">
    <div className="landing-section-heading"><h2 id="plans-title">Plans and pricing</h2>
      <p>{currentPlan ? 'Monthly prices in naira and US dollars. Checkout opens when billing goes live.' : 'Monthly launch pricing in naira and US dollars. Joining the waitlist is free. Paid plans open later.'}</p>
    </div>
    <div className="landing-plans">
      {plans.map(({name,audience,detail,status}) => <article className={'landing-plan' + (name === 'Free' ? ' featured' : '')} key={name}>
        <div className="plan-top"><h3>{name}</h3><small>{currentPlan === name.toLowerCase() ? 'Current plan' : status}</small></div>
        <div className="plan-price"><strong>{price(pricing.prices[name.toLowerCase()].NGN, 'NGN')}</strong><span> / month</span>
          <small>{price(pricing.prices[name.toLowerCase()].USD, 'USD')} USD / month</small>
        </div>
        <strong>{audience}</strong><p>{name === 'Free' ? `${pricing.freeLimit} activities per day across connected platforms when publishing opens.` : detail}</p>
      </article>)}
    </div>
    {currentPlan && <div className="billing-status"><h3>Payments</h3><p>{planSource === 'subscription' ? 'Paid membership active.' : planSource === 'grant' ? 'Your plan was granted by an admin.' : 'Your Free plan has no payment due.'}</p></div>}
  </section>;
}

export function Faq() {
  return <section className="landing-section landing-faq" id="faq" aria-labelledby="faq-title">
    <div className="landing-section-heading"><h2 id="faq-title">Good to know before you join.</h2></div>
    <div>{questions.map(({question,answer}) => <details key={question}><summary>{question}</summary><p>{answer}</p></details>)}</div>
  </section>;
}
