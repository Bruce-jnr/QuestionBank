import { useEffect, useState } from 'react';
import LogoMark from '../components/LogoMark';
import ButtonLoader from '../components/ButtonLoader';
import PasswordField from '../components/PasswordField';
import PasswordResetForm from '../components/PasswordResetForm';
import { login, verifySession } from '../services/api';
import { publicUrl } from '../utils/portals';

export default function AdminPage() {
  const [credentials, setCredentials] = useState({
    email: '',
    password: '',
    code: '',
  });
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [resettingPassword, setResettingPassword] = useState(false);

  useEffect(() => {
    let active = true;
    verifySession()
      .then(() => { if (active) window.location.replace('/dashboard'); })
      .catch(() => {});
    return () => { active = false; };
  }, []);

  async function submit(event) {
    event.preventDefault();
    setSubmitting(true);
    setError('');
    try {
      await login(credentials);
      window.location.assign('/dashboard');
    } catch (requestError) {
      setError(requestError.message);
      setSubmitting(false);
    }
  }

  return (
    <div className="auth-page">
      <a className="brand" href={publicUrl()}>
        <LogoMark />
        <span>CBRUCENCLEX</span>
      </a>
      <div className="auth-card">
        {resettingPassword ? (
          <PasswordResetForm
            accountType="admin"
            onCancel={() => setResettingPassword(false)}
          />
        ) : (
          <form className="stacked-form" onSubmit={submit}>
            <div>
              <h1>Admin sign in</h1>
              <p>Sign in to manage NCLEX resources.</p>
            </div>
            <label>
              Email address
              <input
                autoComplete="username"
                disabled={submitting}
                maxLength={255}
                name="email"
                required
                type="email"
                value={credentials.email}
                onChange={(event) =>
                  setCredentials({
                    ...credentials,
                    email: event.target.value,
                  })
                }
              />
            </label>
            <PasswordField
              autoComplete="current-password"
              disabled={submitting}
              name="password"
              onChange={(event) => setCredentials({ ...credentials, password: event.target.value })}
              required
              value={credentials.password}
            />
            <label>
              Authenticator code
              <input
                autoComplete="one-time-code"
                disabled={submitting}
                inputMode="numeric"
                maxLength={6}
                pattern="[0-9]{6}"
                required
                value={credentials.code}
                onChange={(event) => setCredentials({ ...credentials, code: event.target.value })}
              />
            </label>
            <button aria-busy={submitting} disabled={submitting} type="submit">
              <ButtonLoader loading={submitting} loadingText="Signing in...">
                Sign in
              </ButtonLoader>
            </button>
            <button
              className="text-button"
              onClick={() => setResettingPassword(true)}
              type="button"
            >
              Forgot password?
            </button>
            {error && <p className="error-text" role="alert">{error}</p>}
          </form>
        )}
      </div>
    </div>
  );
}
