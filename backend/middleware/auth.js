const { readLoginSession } = require('../services/loginSessionService');
const { hasPremiumAccess } = require('../utils/studentAccess');

function requireSessionOrigin(req, res, next) {
  res.setHeader('Cache-Control', 'no-store');
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next();
  const scheme = req.secure || process.env.NODE_ENV === 'production' ? 'https' : 'http';
  const expected = req.portalOrigin || `${scheme}://${req.get('host')?.toLowerCase()}`;
  if (req.get('origin') !== expected) {
    return res.status(403).json({ error: 'Request origin does not match this portal' });
  }
  return next();
}

function authenticate(role) {
  return [requireSessionOrigin, async (req, res, next) => {
    const account = await readLoginSession(req, role);
    if (!account) return res.status(401).json({ error: 'Sign in to continue' });
    req.user = { userId: account.id, role };
    req.sessionVersion = account.session_version;
    if (role === 'student') {
      req.user.email = account.email;
      req.hasPremiumAccess = hasPremiumAccess(account);
    } else {
      req.user.username = account.username;
    }
    return next();
  }];
}

module.exports = {
  authenticateToken: authenticate('admin'),
  authenticateStudent: authenticate('student'),
  requireSessionOrigin,
};

