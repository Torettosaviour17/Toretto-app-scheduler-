import {Shell} from './Shell.jsx';
import {ProductionAccountEntry} from './ProductionAccountEntry.jsx';

export function AccountEntry({create}) {
  const independent = location.hostname.endsWith('.vercel.app');
  if (independent) return <ProductionAccountEntry create={create}/>;
  const title = create ? 'Create your After Dark account' : 'Sign in to After Dark';
  const description = create
    ? 'Continue with ChatGPT, then enter your first and last names to join the waitlist.'
    : 'Continue with the ChatGPT account you used to join. Your workspace and waitlist place will be there.';
  return <Shell navigation={<nav aria-label="Account navigation"><a className="button quiet" href={create ? '/signin' : '/create-account'}>{create ? 'Sign in' : 'Create account'}</a></nav>}>
    <section className="account-entry workspace-card" aria-labelledby="account-entry-title">
      <h1 id="account-entry-title">{title}</h1>
      <p>{description}</p>
      <a className="button primary" href="/signin-with-chatgpt?return_to=%2Fapp" target="_top">Continue with ChatGPT</a>
      <p className="muted">{create ? <>Already joined? <a href="/signin">Sign in</a>.</> : <>New to After Dark? <a href="/create-account">Create an account</a>.</>}</p>
      <p className="muted"><a href="/privacy">Privacy notice</a></p>
    </section>
  </Shell>;
}
