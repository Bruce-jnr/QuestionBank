import { useEffect, useState } from 'react';
import { confirmAdminEmail, getAdminProfile, updateAdminProfile } from '../services/api';
import ButtonLoader from './ButtonLoader';
import PasswordField from './PasswordField';

export default function AdminAccountPanel({ onSignOut }) {
  const [profile, setProfile] = useState(null);
  const [email, setEmail] = useState('');
  const [pendingEmail, setPendingEmail] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    getAdminProfile(controller.signal)
      .then(({ admin }) => {
        setProfile(admin);
        setEmail(admin.email || '');
      })
      .catch((requestError) => {
        if (!controller.signal.aborted) setError(requestError.message);
      });
    return () => controller.abort();
  }, []);

  async function save(event) {
    event.preventDefault();
    const form = event.currentTarget;
    const values = new FormData(form);
    const currentPassword = values.get('currentPassword');
    const newPassword = values.get('newPassword');
    setBusy(true);
    setError('');
    try {
      if (newPassword) {
        await updateAdminProfile({ currentPassword, newPassword });
      } else if (pendingEmail) {
        await confirmAdminEmail({ email: pendingEmail, currentPassword, code: values.get('code') });
      } else {
        const address = email.trim().toLowerCase();
        await updateAdminProfile({ email: address, currentPassword });
        form.reset();
        setPendingEmail(address);
        return;
      }
      onSignOut();
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section>
      <div className="dashboard-heading"><h1>Account</h1></div>
      {error && <p className="error-text" role="alert">{error}</p>}
      {profile ? (
        <div className="account-forms">
          <form key={pendingEmail ? 'confirm' : 'email'} className="dashboard-panel stacked-form" onSubmit={save}>
            <h2>Sign-in and recovery email</h2>
            {pendingEmail ? (
              <>
                <p role="status">Enter the code sent to {pendingEmail}.</p>
                <label>Verification code<input autoComplete="one-time-code" inputMode="numeric" name="code" pattern="[0-9]{6}" required /></label>
              </>
            ) : (
              <label>Email address<input autoComplete="email" maxLength={255} onChange={(event) => setEmail(event.target.value)} required type="email" value={email} /></label>
            )}
            <PasswordField autoComplete="current-password" label="Current password" name="currentPassword" required />
            <button disabled={busy} type="submit"><ButtonLoader loading={busy} loadingText="Saving…">{pendingEmail ? 'Confirm email' : 'Send verification code'}</ButtonLoader></button>
            {pendingEmail && <button className="text-button" disabled={busy} onClick={() => setPendingEmail('')} type="button">Use a different email</button>}
          </form>
          <form className="dashboard-panel stacked-form" onSubmit={save}>
            <h2>Change password</h2>
            <PasswordField autoComplete="current-password" label="Current password" name="currentPassword" required />
            <PasswordField autoComplete="new-password" label="New password" minLength={8} name="newPassword" required />
            <button disabled={busy} type="submit"><ButtonLoader loading={busy} loadingText="Saving…">Change password</ButtonLoader></button>
          </form>
        </div>
      ) : !error && <p role="status">Loading account…</p>}
    </section>
  );
}
