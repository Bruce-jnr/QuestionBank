import { useState } from 'react';
import ButtonLoader from '../components/ButtonLoader';
import PublicLayout from '../components/PublicLayout';
import PasswordResetForm from '../components/PasswordResetForm';
import GuestQuestionPreview from '../components/GuestQuestionPreview';
import { studentLogin } from '../services/api';

export default function QuestionBankPage() {
  const [credentials, setCredentials] = useState({ email: '', password: '' });
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [resettingPassword, setResettingPassword] = useState(false);

  async function submit(event) {
    event.preventDefault();
    setError('');
    setLoading(true);
    try {
      const data = await studentLogin(credentials);
      localStorage.setItem('studentToken', data.token);
      localStorage.setItem('student', JSON.stringify(data.student));
      window.location.assign('/student-area');
    } catch (requestError) {
      setError(requestError.message);
      setLoading(false);
    }
  }

  return (
    <PublicLayout>
      <section className="question-bank-hero">
        <div className="question-bank-copy">
          <h1>NCLEX Question Bank</h1>
          <p>
            Build clinical judgment with focused NCLEX questions, detailed
            rationales, and test sessions.
          </p>
          <div className="question-bank-actions">
            <a className="primary-button" href="#guest-practice">Try free questions</a>
            <a className="assessment-text-link" href="/diagnostic">Take the readiness assessment</a>
          </div>
          <dl className="question-bank-modes">
            <div><dt>Practice Mode</dt><dd>Get a rationale after each answer.</dd></div>
            <div><dt>Test Mode</dt><dd>Review results when you finish.</dd></div>
          </dl>
        </div>
        <div className="student-login-card" id="student-login">
          {resettingPassword ? (
            <PasswordResetForm accountType="student" onCancel={() => setResettingPassword(false)} />
          ) : (
            <form className="stacked-form" onSubmit={submit}>
              <div>
                <h2>Sign in to study</h2>
                <p>Use the account provided by your administrator.</p>
              </div>
              <label>
                Email address
                <input
                  required
                  autoComplete="username"
                  name="email"
                  type="email"
                  value={credentials.email}
                  onChange={(event) => setCredentials({ ...credentials, email: event.target.value })}
                />
              </label>
              <label>
                Password
                <input
                  required
                  autoComplete="current-password"
                  name="password"
                  type="password"
                  value={credentials.password}
                  onChange={(event) => setCredentials({ ...credentials, password: event.target.value })}
                />
              </label>
              {error && <p className="error-text" role="alert">{error}</p>}
              <button aria-busy={loading} disabled={loading} type="submit">
                <ButtonLoader loading={loading} loadingText="Signing in…">Open Student Area</ButtonLoader>
              </button>
              <button
                className="text-button"
                onClick={() => {
                  setError('');
                  setResettingPassword(true);
                }}
                type="button"
              >
                Forgot password?
              </button>
              <p className="student-help">Need access? Contact your CBRUCENCLEX administrator.</p>
            </form>
          )}
        </div>
      </section>
      <GuestQuestionPreview />
      <section className="page-section question-features">
        <div className="centered-heading">
          <h2>A focused study experience</h2>
        </div>
        <div className="three-column">
          <article>
            <strong>Topic-based review</strong>
            <p>
              Choose nursing categories and focus on the subjects that need
              attention.
            </p>
          </article>
          <article>
            <strong>Clear rationales</strong>
            <p>
              Understand why each answer is correct and learn from every
              attempt.
            </p>
          </article>
          <article>
            <strong>Progress tracking</strong>
            <p>
              Monitor performance, accuracy, completed sessions, and
              improvement.
            </p>
          </article>
        </div>
      </section>
    </PublicLayout>
  );
}
