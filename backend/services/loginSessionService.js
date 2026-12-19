const { createHash, randomBytes } = require('node:crypto');
const prisma = require('../src/config/database');

const minute = 60_000;
const timeouts = {
  admin: { idle: 15 * minute, absolute: 8 * 60 * minute },
  student: { idle: 60 * minute, absolute: 12 * 60 * minute },
};
const accountFields = {
  admin: { id: true, username: true, session_version: true },
  student: {
    id: true, email: true, status: true, session_version: true, must_change_password: true,
    google_subject: true, access_tier: true, premium_until: true,
  },
};
let nextCleanup = 0;

function cookieName(role) {
  const prefix = process.env.NODE_ENV === 'production' ? '__Host-' : '';
  return `${prefix}nclex_${role}_session`;
}

function cookieOptions() {
  return { path: '/', httpOnly: true, sameSite: 'lax', secure: process.env.NODE_ENV === 'production' };
}

function tokenHash(token) {
  return createHash('sha256').update(token).digest('hex');
}

function sessionHash(req, role) {
  const name = `${cookieName(role)}=`;
  const cookies = req.headers.cookie?.split(';').map((entry) => entry.trim())
    .filter((entry) => entry.startsWith(name)) || [];
  const token = cookies.length === 1 ? cookies[0].slice(name.length) : '';
  return /^[A-Za-z0-9_-]{43}$/.test(token) ? tokenHash(token) : null;
}

async function createLoginSession(db, role, account, req) {
  const token = randomBytes(32).toString('base64url');
  const now = Date.now();
  const previous = req && sessionHash(req, role);
  if (previous) {
    await db.loginSession.deleteMany({
      where: { token_hash: previous, [`${role}_id`]: { not: null } },
    });
  }
  await db.loginSession.create({
    data: {
      token_hash: tokenHash(token),
      [`${role}_id`]: account.id,
      session_version: account.session_version,
      expires_at: new Date(now + timeouts[role].absolute),
      idle_expires_at: new Date(now + timeouts[role].idle),
    },
  });
  return token;
}

function setLoginCookie(res, role, token) {
  res.cookie(cookieName(role), token, { ...cookieOptions(), maxAge: timeouts[role].absolute });
  const now = Date.now();
  if (now < nextCleanup) return;
  nextCleanup = now + 60 * minute;
  prisma.loginSession.deleteMany({ where: { idle_expires_at: { lte: new Date(now) } } })
    .catch(() => console.error('Unable to purge expired login sessions'));
}

async function readLoginSession(req, role) {
  const hash = sessionHash(req, role);
  if (!hash) return null;
  const session = await prisma.loginSession.findUnique({
    where: { token_hash: hash },
    include: { [role]: { select: accountFields[role] } },
  });
  const now = new Date();
  const account = session?.[role];
  if (!account || session.session_version !== account.session_version ||
    session.expires_at <= now || session.idle_expires_at <= now) return null;
  if (role === 'student' && (account.status !== 'ACTIVE' ||
    (!account.google_subject && account.must_change_password))) return null;

  const nextIdle = new Date(Math.min(now.getTime() + timeouts[role].idle, session.expires_at.getTime()));
  if (nextIdle > session.idle_expires_at &&
    (nextIdle - session.idle_expires_at >= minute || nextIdle.getTime() === session.expires_at.getTime())) {
    const { count } = await prisma.loginSession.updateMany({
      where: { token_hash: hash, idle_expires_at: { equals: session.idle_expires_at, gt: now } },
      data: { idle_expires_at: nextIdle },
    });
    if (!count) {
      const current = await prisma.loginSession.findUnique({ where: { token_hash: hash } });
      if (!current || current.idle_expires_at <= now) return null;
    }
  }
  return account;
}

function logout(role) {
  return async (req, res) => {
    const hash = sessionHash(req, role);
    if (hash) {
      await prisma.loginSession.deleteMany({
        where: { token_hash: hash, [`${role}_id`]: { not: null } },
      });
    }
    res.clearCookie(cookieName(role), cookieOptions());
    return res.sendStatus(204);
  };
}

module.exports = { createLoginSession, logout, readLoginSession, setLoginCookie };
