import { useEffect } from 'react';
import PublicLayout from '../components/PublicLayout';
import GuestQuestionPreview from '../components/GuestQuestionPreview';
import StudentSignInForm from '../components/StudentSignInForm';
import { portal, studentSignInUrl } from '../utils/portals';

export default function QuestionBankPage() {
  useEffect(() => {
    if (window.location.hash === '#student-login') {
      document.getElementById('student-login')?.focus();
    }
  }, []);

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
            <a className="question-bank-sign-in" href={portal === 'public' ? studentSignInUrl() : '#student-login'}>Student sign-in</a>
          </div>
        </div>
      </section>
      <GuestQuestionPreview />
      {portal !== 'public' && (
        <section aria-label="Student sign-in" className="student-login-card" id="student-login" tabIndex={-1}>
          <StudentSignInForm />
        </section>
      )}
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
        <dl className="question-bank-modes">
          <div><dt>Practice Mode</dt><dd>Get a rationale after each answer.</dd></div>
          <div><dt>Test Mode</dt><dd>Review results when you finish.</dd></div>
        </dl>
        <a className="assessment-text-link" href="/diagnostic">Take the readiness assessment</a>
      </section>
    </PublicLayout>
  );
}
