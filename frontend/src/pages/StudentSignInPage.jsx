import LogoMark from '../components/LogoMark';
import StudentSignInForm from '../components/StudentSignInForm';
import { publicUrl } from '../utils/portals';

export default function StudentSignInPage() {
  return (
    <main className="auth-page">
      <a className="brand" href={publicUrl('/')}><LogoMark /><span>CBRUCENCLEX</span></a>
      <div className="auth-card"><StudentSignInForm standalone /></div>
      <a href={publicUrl('/question-bank')}>Try the free Question Bank</a>
    </main>
  );
}
