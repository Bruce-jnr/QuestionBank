const { z } = require('zod');
const { verifySync } = require('otplib');
const { comparePassword, emailSchema, loginPasswordSchema } = require('../src/config/auth');
const Admin = require('../models/Admin');
const prisma = require('../src/config/database');
const { recordAdminEvent } = require('../services/adminAuditService');
const { reserveLoginAttempt, clearLoginFailures, dummyPasswordHash } = require('../services/loginAttempts');
const { createLoginSession, setLoginCookie } = require('../services/loginSessionService');

const loginSchema = z.object({
  email: emailSchema,
  password: loginPasswordSchema,
  code: z.string().regex(/^\d{6}$/),
});

function authenticatorStep(account, code) {
  let secrets;
  try {
    secrets = JSON.parse(process.env.ADMIN_TOTP_SECRETS || '{}');
  } catch {
    throw new Error('Invalid admin authenticator configuration');
  }
  if (!secrets || typeof secrets !== 'object' || Array.isArray(secrets)) return null;
  const secret = Object.hasOwn(secrets, account.username) ? secrets[account.username] : null;
  if (typeof secret !== 'string' || !/^[A-Z2-7]{32}$/.test(secret)) return null;
  const result = verifySync({ secret, token: code, epochTolerance: 30 });
  return result.valid ? result.timeStep : null;
}

async function login(req, res) {
  const input = loginSchema.safeParse(req.body);
  if (!input.success) {
    return res.status(400).json({ error: 'Enter your email address, password, and six-digit authenticator code' });
  }
  const { email, password, code } = input.data;
  const account = await Admin.findByEmail(email);
  if (account && !await reserveLoginAttempt('admin', account)) {
    return res.status(429).json({ error: 'Too many sign-in attempts. Wait a few minutes and try again.' });
  }
  const passwordValid = await comparePassword(password, account?.password || dummyPasswordHash);
  const denied = () => res.status(401).json({ error: 'Invalid email, password, or authenticator code' });
  if (!account || !passwordValid) return denied();

  const step = authenticatorStep(account, code);
  if (step === null) return denied();
  const { username } = account;
  const token = await prisma.$transaction(async (tx) => {
    const { count } = await tx.admin.updateMany({
      where: {
        id: account.id,
        session_version: account.session_version,
        OR: [{ last_totp_step: null }, { last_totp_step: { lt: step } }],
      },
      data: { ...clearLoginFailures, last_totp_step: step },
    });
    if (!count) return null;
    await recordAdminEvent(tx, { userId: account.id, username }, { action: 'signed_in', resource: 'account' });
    return createLoginSession(tx, 'admin', account, req);
  });
  if (!token) return denied();
  setLoginCookie(res, 'admin', token);
  return res.json({ success: true, user: { id: account.id, username } });
}

function verifySession(req, res) {
  return res.json({ valid: true, user: req.user });
}

module.exports = { login, verifySession };

