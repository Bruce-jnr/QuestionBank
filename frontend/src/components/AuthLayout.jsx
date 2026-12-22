import LogoMark from './LogoMark';
import { publicUrl } from '../utils/portals';

export default function AuthLayout({ children, footer, illustration }) {
  return (
    <main className={illustration ? 'auth-page illustrated-auth-page' : 'auth-page'}>
      {illustration && (
        <div className="auth-illustration" aria-hidden="true">
          {illustration}
        </div>
      )}
      <div className="auth-card">
        <a
          className="brand auth-brand"
          href={publicUrl()}
          aria-label="CBRUCENCLEX home"
        >
          <LogoMark />
        </a>
        {children}
        {footer && <div className="auth-footer">{footer}</div>}
      </div>
    </main>
  );
}
