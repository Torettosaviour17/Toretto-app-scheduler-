import {useState} from 'react';

export function ProfileForm({account, onSaved, enrolling = false}) {
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState(false);

  async function save(event) {
    event.preventDefault();
    const {firstName, lastName} = Object.fromEntries(new FormData(event.currentTarget));
    setSaving(true);
    setMessage('');
    setError(false);
    try {
      const response = await fetch('/api/customer/waitlist', {
        method:'POST', headers:{'Content-Type':'application/json'},
        body:JSON.stringify({firstName, lastName}),
      });
      if (response.status === 401) return window.location.assign('/app');
      const data = await response.json();
      if (!response.ok) throw new Error(data.error);
      onSaved(data);
      setMessage('Profile saved.');
    } catch (failure) {
      setError(true);
      setMessage(failure.message || 'Couldn’t save your profile. Try again.');
    } finally {
      setSaving(false);
    }
  }

  return <form className="profile-form" onSubmit={save}>
    <div className="name-fields">
      <label>First name<input name="firstName" autoComplete="given-name" defaultValue={account.firstName} required maxLength={60}/></label>
      <label>Last name<input name="lastName" autoComplete="family-name" defaultValue={account.lastName} required maxLength={60}/></label>
    </div>
    <p className="muted">Signed in as {account.email}</p>
    <button className="button primary" disabled={saving}>{saving ? 'Saving…' : enrolling ? 'Join the waitlist' : 'Save profile'}</button>
    {message && <p className={error ? 'profile-error' : undefined} role={error ? 'alert' : 'status'}>{message}</p>}
  </form>;
}
