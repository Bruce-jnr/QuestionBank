import { useEffect } from 'react';
import PublicLayout from '../components/PublicLayout';
import GuestQuestionPreview from '../components/GuestQuestionPreview';
import { studentSignInUrl } from '../utils/portals';

export default function QuestionBankPage() {
  useEffect(() => {
    const { hash } = window.location;
    if (hash === '#student-login') {
      const next = new URLSearchParams(window.location.search).get('next');
      window.location.replace(studentSignInUrl(next));
    } else if (hash === '#guest-practice') {
      document.getElementById('guest-practice')?.scrollIntoView({ behavior: 'instant' });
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
            <a className="question-bank-sign-in" href={studentSignInUrl()}>Student sign-in</a>
          </div>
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
        <dl className="question-bank-modes">
          <div><dt>Practice Mode</dt><dd>Get a rationale after each answer.</dd></div>
          <div><dt>Test Mode</dt><dd>Review results when you finish.</dd></div>
        </dl>
      </section>
    </PublicLayout>
  );
}
