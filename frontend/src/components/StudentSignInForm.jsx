import { useEffect, useRef, useState } from 'react';
import ButtonLoader from './ButtonLoader';
import PasswordField from './PasswordField';
import PasswordResetForm from './PasswordResetForm';
import { claimStudentGoogleSession, getStudentGoogleAvailability, studentLogin, verifyStudentSession } from '../services/api';
import { studentDestination } from '../utils/portals';

const googleMessages = {
  pending: 'Your sign-up is awaiting approval. Continue with Google again after an administrator approves your account.',
  rejected: 'Your sign-up was declined. Contact support if you have questions.',
  disabled: 'Your student account is disabled. Contact support for help.',
  existing: 'An account already uses this email address. Use your existing password to sign in or contact support.',
  cancelled: 'Google sign-in was cancelled. You can try again.',
  expired: 'Your Google sign-in expired. Try again.',
  failed: 'Google could not verify your sign-in. Try again.',
};

function storeSession(data) {
  localStorage.setItem('studentToken', data.token);
  localStorage.setItem('student', JSON.stringify(data.student));
}

export default function StudentSignInForm() {
  const [googleStatus] = useState(() => new URLSearchParams(window.location.search).get('google'));
  const [googleAvailable, setGoogleAvailable] = useState(null);
  const [googleError, setGoogleError] = useState('');
  const [claiming, setClaiming] = useState(googleStatus === 'complete');
  const claim = useRef(null);
  const [credentials, setCredentials] = useState({ email: '', password: '' });
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [resettingPassword, setResettingPassword] = useState(false);

  useEffect(() => {
    let active = true;
    getStudentGoogleAvailability()
      .then(({ available }) => { if (active) setGoogleAvailable(available); })
      .catch(() => { if (active) setGoogleAvailable(false); });

    if (googleStatus === 'complete') {
      claim.current ??= claimStudentGoogleSession();
      claim.current.then((data) => {
        if (!active) return;
        storeSession(data);
        window.location.replace(data.next);
      }).catch((failure) => {
        if (!active) return;
        setGoogleError(failure.message);
        setClaiming(false);
      });
    } else if (localStorage.getItem('studentToken') && !googleStatus) {
      verifyStudentSession()
        .then(() => { if (active) window.location.replace(studentDestination()); })
        .catch(() => {
          if (active) {
            localStorage.removeItem('studentToken');
            localStorage.removeItem('student');
          }
        });
    }
    return () => { active = false; };
  }, [googleStatus]);

  async function submit(event) {
    event.preventDefault();
    setError('');
    setLoading(true);
    try {
      const data = await studentLogin(credentials);
      storeSession(data);
      window.location.assign(studentDestination());
    } catch (requestError) {
      setError(requestError.message);
      setLoading(false);
    }
  }

  if (resettingPassword) {
    return <PasswordResetForm accountType="student" onCancel={() => setResettingPassword(false)} />;
  }

  const message = Object.hasOwn(googleMessages, googleStatus) ? googleMessages[googleStatus] : googleError;
  const googleUrl = `/api/student/auth/google/start?${new URLSearchParams({ next: studentDestination() })}`;

  return (
    <div className="student-auth-options">
      <div>
        <h1>Sign in to study</h1>
        <p>Use Google to sign in or request a student account. New accounts require admin approval.</p>
      </div>
      {message && <p className="student-auth-notice" role="status">{message}</p>}
      {claiming ? <p role="status">Signing in…</p> : googleAvailable ? (
        <a className="google-auth-link" href={googleUrl}>
          <img src="/images/google-g.png" alt="" width="18" height="18" />
          Continue with Google
        </a>
      ) : googleAvailable === false && <p role="status">Google sign-up is currently unavailable.</p>}
      {!claiming && (
        <form aria-labelledby="student-password-heading" className="student-password-option stacked-form" onSubmit={submit}>
          <h2 id="student-password-heading">Sign in with an existing password</h2>
          <label>
            Email address
            <input required autoComplete="username" name="email" type="email" value={credentials.email}
              onChange={(event) => setCredentials({ ...credentials, email: event.target.value })} />
          </label>
          <PasswordField
            autoComplete="current-password"
            name="password"
            onChange={(event) => setCredentials({ ...credentials, password: event.target.value })}
            required
            value={credentials.password}
          />
          {error && <p className="error-text" role="alert">{error}</p>}
          <button aria-busy={loading} disabled={loading} type="submit">
            <ButtonLoader loading={loading} loadingText="Signing in…">Open Student Area</ButtonLoader>
          </button>
          <button className="text-button" onClick={() => { setError(''); setResettingPassword(true); }} type="button">
            Forgot password?
          </button>
        </form>
      )}
    </div>
  );
}
