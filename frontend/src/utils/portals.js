const portalDomain = import.meta.env.VITE_PORTAL_DOMAIN?.trim().toLowerCase();
const { hostname, port, origin } = window.location;

export const portal = portalDomain && hostname === `admin.${portalDomain}` ? 'admin'
  : portalDomain && hostname === `student.${portalDomain}` ? 'student'
    : portalDomain && [portalDomain, `www.${portalDomain}`].includes(hostname) ? 'public' : null;

function portalUrl(target, path) {
  if (!portal) return path;
  const host = target === 'public' ? portalDomain : `${target}.${portalDomain}`;
  const authority = portalDomain === 'localhost' ? `http://${host}${port ? `:${port}` : ''}` : `https://${host}`;
  return authority === origin ? path : new URL(path, authority).href;
}

export const publicUrl = (path = '/') => portalUrl('public', path);
export const studentUrl = (path = '/student-area') => portalUrl('student', path);
export const adminSignInUrl = () => portalUrl('admin', portal ? '/' : '/admin');

export function studentSignInUrl(next) {
  const query = next ? `?${new URLSearchParams({ next })}` : '';
  return studentUrl(portal ? `/${query}` : `/question-bank${query}#student-login`);
}

export function studentDestination() {
  const next = new URLSearchParams(window.location.search).get('next');
  if (!next || !next.startsWith('/') || next.startsWith('//') || next.includes('\\')) return '/student-area';
  const url = new URL(next, origin);
  const path = url.pathname.replace(/\/+$/, '').replace(/\.html$/, '');
  if (url.origin !== origin || !['/student-area', '/study-session'].includes(path)) return '/student-area';
  return path + url.search + url.hash;
}
