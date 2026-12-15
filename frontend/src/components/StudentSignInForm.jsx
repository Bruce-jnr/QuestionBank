import { useEffect, useState } from 'react';
import ButtonLoader from './ButtonLoader';
import PasswordResetForm from './PasswordResetForm';
import { studentLogin, verifyStudentSession } from '../services/api';
import { studentDestination } from '../utils/portals';

export default function StudentSignInForm({ standalone = false }) {
  const [credentials, setCredentials] = useState({ email: '', password: '' });
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [resettingPassword, setResettingPassword] = useState(false);
  const Heading = standalone ? 'h1' : 'h2';

  useEffect(() => {
    if (!standalone || !localStorage.getItem('studentToken')) return;
    let active = true;
    verifyStudentSession()
      .then(() => {
        if (active) window.location.replace(studentDestination());
      })
      .catch(() => {
        if (active) {
          localStorage.removeItem('studentToken');
          localStorage.removeItem('student');
        }
      });
    return () => { active = false; };
  }, [standalone]);

  async function submit(event) {
    event.preventDefault();
    setError('');
    setLoading(true);
    try {
      const data = await studentLogin(credentials);
      localStorage.setItem('studentToken', data.token);
      localStorage.setItem('student', JSON.stringify(data.student));
      window.location.assign(studentDestination());
    } catch (requestError) {
      setError(requestError.message);
      setLoading(false);
    }
  }

  if (resettingPassword) {
    return <PasswordResetForm accountType="student" onCancel={() => setResettingPassword(false)} />;
  }

  return (
    <form className="stacked-form" onSubmit={submit}>
      <div>
        <Heading>Sign in to study</Heading>
        <p>Use the account provided by your administrator.</p>
      </div>
      <label>
        Email address
        <input required autoComplete="username" name="email" type="email" value={credentials.email}
          onChange={(event) => setCredentials({ ...credentials, email: event.target.value })} />
      </label>
      <label>
        Password
        <input required autoComplete="current-password" name="password" type="password" value={credentials.password}
          onChange={(event) => setCredentials({ ...credentials, password: event.target.value })} />
      </label>
      {error && <p className="error-text" role="alert">{error}</p>}
      <button aria-busy={loading} disabled={loading} type="submit">
        <ButtonLoader loading={loading} loadingText="Signing in…">Open Student Area</ButtonLoader>
      </button>
      <button className="text-button" onClick={() => { setError(''); setResettingPassword(true); }} type="button">
        Forgot password?
      </button>
      <p className="student-help">Need access? Contact your CBRUCENCLEX administrator.</p>
    </form>
  );
}
