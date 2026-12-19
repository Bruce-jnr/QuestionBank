const { logError } = require('../utils/logError');
const crypto = require('crypto');
const { z } = require('zod');
const prisma = require('../src/config/database');
const { hashPassword, newPasswordSchema } = require('../src/config/auth');
const { sendEmail } = require('./emailService');
const { recordAdminEvent } = require('./adminAuditService');
const { clearLoginFailures } = require('./loginAttempts');

const OTP_LIFETIME_MS = 10 * 60 * 1000;
const MAX_OTP_ATTEMPTS = 5;
const emailSchema = z.string().trim().email().max(255).transform((email) => email.toLowerCase());
const codeSchema = z.string().trim().regex(/^\d{6}$/, 'Enter the six-digit code');
const requestSchema = z.object({ email: emailSchema });
const resetSchema = z.object({
  email: emailSchema,
  code: codeSchema,
  password: newPasswordSchema,
});
const invalidCode = 'This code is invalid or has expired';
class StaleChallenge extends Error {}

function codeHash(code, { account_type, account_id, session_version, email }) {
  return crypto
    .createHmac('sha256', process.env.JWT_SECRET)
    .update(JSON.stringify([account_type, account_id, session_version, email, code]))
    .digest('hex');
}

function safeEqual(first, second) {
  const a = Buffer.from(first);
  const b = Buffer.from(second);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

async function findAccount(accountType, email) {
  const select = { id: true, session_version: true };
  if (accountType === 'student') {
    return prisma.student.findFirst({ where: { email, status: 'ACTIVE', google_subject: null, password: { not: null } }, select });
  }
  const admins = await prisma.admin.findMany({
    where: { email: { equals: email, mode: 'insensitive' } },
    select: { ...select, username: true },
    take: 2,
  });
  return admins.length === 1 ? admins[0] : null;
}

async function issueChallenge(accountType, account, email) {
  const code = crypto.randomInt(0, 1000000).toString().padStart(6, '0');
  const scope = { account_type: accountType, account_id: String(account.id) };
  const data = { ...scope, email, session_version: account.session_version };
  const now = new Date();

  await prisma.$transaction([
    prisma.passwordResetOtp.updateMany({
      where: { ...scope, session_version: account.session_version, used_at: null },
      data: { used_at: now },
    }),
    prisma.passwordResetOtp.create({
      data: { ...data, code_hash: codeHash(code, data), expires_at: new Date(now.getTime() + OTP_LIFETIME_MS) },
    }),
  ], { isolationLevel: 'Serializable' });
  return code;
}

function eligibleChallenge(id) {
  return { id, used_at: null, expires_at: { gt: new Date() }, attempts: { lt: MAX_OTP_ATTEMPTS } };
}

async function checkChallenge(accountType, account, email, code) {
  const otp = await prisma.passwordResetOtp.findFirst({
    where: {
      account_type: accountType, account_id: String(account.id),
      session_version: account.session_version, email,
    },
    orderBy: [{ created_at: 'desc' }, { id: 'desc' }],
  });
  if (!otp || otp.used_at || otp.expires_at <= new Date()) return { status: 400, error: invalidCode };
  if (otp.attempts >= MAX_OTP_ATTEMPTS) {
    return { status: 429, error: 'Too many incorrect attempts. Request a new code.' };
  }
  if (!safeEqual(codeHash(code, otp), otp.code_hash)) {
    await prisma.passwordResetOtp.updateMany({
      where: eligibleChallenge(otp.id),
      data: { attempts: { increment: 1 } },
    });
    return { status: 400, error: invalidCode };
  }
  return { otp };
}

async function consumeChallenge(tx, otp) {
  const claimed = await tx.passwordResetOtp.updateMany({
    where: eligibleChallenge(otp.id),
    data: { used_at: new Date() },
  });
  if (claimed.count !== 1) throw new StaleChallenge(invalidCode);
}

async function sendPasswordResetCode(accountType, account, email) {
  const code = await issueChallenge(accountType, account, email);
  await sendEmail({
    category: 'Password Reset',
    to: email,
    subject: 'Your CBRUCENCLEX password reset code',
    text: `Your CBRUCENCLEX password reset code is ${code}. It expires in 10 minutes. If you did not request this, you can ignore this email.`,
    html: `<div style="font-family:Arial,sans-serif;line-height:1.6;color:#17202a;max-width:560px"><h2>Reset your password</h2><p>Use this code to reset your CBRUCENCLEX ${accountType} password:</p><div style="font-size:32px;font-weight:800;letter-spacing:8px;padding:18px 22px;background:#f1f6fb;border-radius:10px;text-align:center">${code}</div><p>This code expires in 10 minutes. If you did not request a reset, you can safely ignore this email.</p></div>`,
  });
}

async function requestPasswordReset(accountType, req, res) {
  const result = requestSchema.safeParse(req.body);
  if (!result.success) return res.status(400).json({ error: 'Enter a valid email address' });
  const { email } = result.data;
  const neutralResponse = { message: 'If an account matches that email, a reset code has been sent.' };

  try {
    const account = await findAccount(accountType, email);
    if (account) await sendPasswordResetCode(accountType, account, email);
    return res.json(neutralResponse);
  } catch (error) {
    if (error.code !== 'P2034') {
      logError(`${accountType} password reset request failed:`, error, req);
    }
    return res.json(neutralResponse);
  }
}

async function completePasswordReset(accountType, req, res) {
  const result = resetSchema.safeParse(req.body);
  if (!result.success) return res.status(400).json({ error: result.error.issues[0]?.message || 'Invalid reset details' });
  const { email, code } = result.data;

  try {
    const account = await findAccount(accountType, email);
    if (!account) return res.status(400).json({ error: invalidCode });
    const challenge = await checkChallenge(accountType, account, email, code);
    if (challenge.error) return res.status(challenge.status).json({ error: challenge.error });
    const password = await hashPassword(result.data.password);
    await prisma.$transaction(async (tx) => {
      await consumeChallenge(tx, challenge.otp);
      const where = { id: account.id, session_version: account.session_version };
      const data = { ...clearLoginFailures, password, session_version: { increment: 1 } };
      const updated = accountType === 'student'
        ? await tx.student.updateMany({ where: { ...where, email, status: 'ACTIVE', google_subject: null, password: { not: null } }, data: { ...data, must_change_password: false } })
        : await tx.admin.updateMany({ where: { ...where, email: { equals: email, mode: 'insensitive' } }, data });
      if (updated.count !== 1) throw new StaleChallenge(invalidCode);
      if (accountType === 'admin') {
        await recordAdminEvent(tx, { userId: account.id, username: account.username }, {
          action: 'password_reset', resource: 'account', targetId: account.id,
        });
      }
    });
    return res.json({ message: 'Your password has been reset. You can now sign in.' });
  } catch (error) {
    if (error instanceof StaleChallenge) return res.status(400).json({ error: invalidCode });
    logError(`${accountType} password reset error:`, error, req);
    return res.status(500).json({ error: 'Unable to reset your password right now' });
  }
}

module.exports = {
  checkChallenge, codeSchema, completePasswordReset, consumeChallenge, emailSchema,
  issueChallenge, requestPasswordReset, sendPasswordResetCode, StaleChallenge,
};
