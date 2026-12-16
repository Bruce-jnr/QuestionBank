const adminPaths = new Set(['/admin', '/dashboard']);
const studentPaths = new Set(['/student-sign-in', '/student-area', '/study-session']);
const adminApi = new Set([
  'admin', 'auth', 'categories', 'comments', 'posts', 'question-images',
  'questions', 'settings', 'students', 'study-content', 'upload',
]);
const studentPublicApi = new Set(['categories', 'study-guide']);
const sharedAssets = /^\/(?:assets|images|uploads)\/|^\/(?:favicon\.(?:ico|svg)|icons\.svg|robots\.txt)$/;

function apiAvailable(portal, pathname) {
  const [, , group, resource] = pathname.toLowerCase().split('/');
  if (portal === 'public') return group === 'public';
  if (portal === 'admin') return adminApi.has(group);
  return group === 'student' || group === 'exam-sessions'
    || (group === 'public' && studentPublicApi.has(resource));
}

function pagePortal(portal, pathname) {
  if (adminPaths.has(pathname)) return 'admin';
  if (studentPaths.has(pathname)) return 'student';
  if (pathname === '/' || (portal === 'student' && pathname === '/question-bank')) return portal;
  return 'public';
}

function notFound(res, api = false) {
  res.statusCode = 404;
  res.setHeader('Content-Type', api ? 'application/json; charset=utf-8' : 'text/plain; charset=utf-8');
  res.end(api ? '{"error":"API route not found on this host"}' : 'Site not found');
}

function routePortals(value, { development = false } = {}) {
  const domain = value?.trim().toLowerCase();
  if (!domain) return (_req, _res, next) => next();
  if (domain !== 'localhost' && !/^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(domain)) {
    throw new Error('VITE_PORTAL_DOMAIN must be a hostname such as cbrucenclex.com or localhost');
  }

  const hosts = { public: domain, admin: `admin.${domain}`, student: `student.${domain}` };
  const portals = new Map(Object.entries(hosts).map(([portal, host]) => [host, portal]));
  const publicAlias = domain !== 'localhost' ? `www.${domain}` : null;
  if (publicAlias) portals.set(publicAlias, 'public');

  return function portalRouting(req, res, next) {
    const host = req.headers.host?.toLowerCase().match(/^([a-z0-9.-]+)(?::([0-9]{1,5}))?$/);
    const portal = portals.get(host?.[1]);
    if (!portal) {
      if (development && ['localhost', '127.0.0.1'].includes(host?.[1])) return next();
      return notFound(res);
    }

    const isLocal = domain === 'localhost';
    const port = isLocal && host[2] ? `:${host[2]}` : '';
    const scheme = isLocal ? 'http' : 'https';
    req.portalOrigin = `${scheme}://${host[1]}${port}`;
    const queryIndex = req.url.indexOf('?');
    const rawPath = queryIndex === -1 ? req.url : req.url.slice(0, queryIndex);
    const query = queryIndex === -1 ? '' : req.url.slice(queryIndex);

    if (!rawPath.startsWith('/') || rawPath.startsWith('//') || rawPath.includes('\\')) {
      return notFound(res);
    }
    const canonicalPath = new URL(rawPath, req.portalOrigin).pathname;
    if (/^\/api(?:\/|$)/i.test(canonicalPath)) {
      return apiAvailable(portal, canonicalPath) ? next() : notFound(res, true);
    }
    if (sharedAssets.test(canonicalPath)) return next();
    if (req.method !== 'GET' && req.method !== 'HEAD') return next();

    const pathname = canonicalPath.replace(/\/+$/, '').replace(/\.html$/, '') || '/';
    const target = pagePortal(portal, pathname);
    const destination = ((target === 'admin' && pathname === '/admin')
      || (target === 'student' && ['/student-sign-in', '/question-bank'].includes(pathname))) ? '/' : pathname;
    if (target === portal && destination === pathname) return next();

    const url = new URL(`${scheme}://${hosts[target]}${port}`);
    url.pathname = destination;
    url.search = query;
    res.statusCode = 302;
    res.setHeader('Location', url.href);
    res.setHeader('Cache-Control', 'no-store');
    return res.end();
  };
}

module.exports = { routePortals };
