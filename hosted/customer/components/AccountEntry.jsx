import {Shell} from './Shell.jsx';

export function AccountEntry({create}) {
  const staging = location.hostname.includes('after-dark-migration-staging');
  if (staging) return <Shell navigation={<nav><a href="/">Home</a></nav>}><section className="account-entry workspace-card"><h1>Account sign-in is being connected</h1><p>This is the separate After Dark staging PWA. The original ChatGPT Sites sign-in cannot securely authenticate this Vercel deployment. Login and publishing remain disabled until the new authentication integration is verified.</p><a className="button quiet" href="/">Back to preview</a></section></Shell>;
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
