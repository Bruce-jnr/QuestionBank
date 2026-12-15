const prisma = require('../src/config/database');
const { verifyToken } = require('../src/config/auth');
const { hasPremiumAccess } = require('../utils/studentAccess');

function authenticate(role) {
  const student = role === 'student';
  return async function authenticateSession(req, res, next) {
    const token = req.headers.authorization?.match(/^Bearer (\S+)$/i)?.[1];
    if (!token) return res.status(401).json({ error: 'Access token required' });

    const decoded = verifyToken(token);
    if (decoded?.role !== role || !Number.isSafeInteger(decoded.sessionVersion)) {
      return res.status(403).json({ error: 'Invalid or expired token' });
    }

    try {
      const account = student
        ? await prisma.student.findUnique({
          where: { id: decoded.userId },
          select: { session_version: true, status: true, access_tier: true, premium_until: true },
        })
        : await prisma.admin.findUnique({
          where: { id: decoded.userId },
          select: { session_version: true },
        });
      if (!account || account.session_version !== decoded.sessionVersion || (student && account.status !== 'ACTIVE')) {
        return res.status(403).json({ error: 'Invalid or expired token' });
      }
      const { sessionVersion, ...user } = decoded;
      req.user = user;
      req.sessionVersion = sessionVersion;
      if (student) req.hasPremiumAccess = hasPremiumAccess(account);
    } catch (error) {
      console.error('Session verification error:', error);
      return res.status(500).json({ error: 'Unable to verify session' });
    }
    return next();
  };
}

module.exports = {
  authenticateToken: authenticate('admin'),
  authenticateStudent: authenticate('student'),
};

