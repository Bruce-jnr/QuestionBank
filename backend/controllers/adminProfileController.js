const { logError } = require('../utils/logError');
const { z } = require('zod');
const prisma = require('../src/config/database');
const { auditChange, recordAdminEvent } = require('../services/adminAuditService');
const Admin = require('../models/Admin');
const { comparePassword, emailSchema, hashPassword, newPasswordSchema } = require('../src/config/auth');
const { sendEmail } = require('../services/emailService');
const {
  checkChallenge, codeSchema, consumeChallenge, issueChallenge, StaleChallenge,
} = require('../services/passwordResetService');

const challengeType = 'admin-email';
const currentPasswordSchema = z.string().min(1, 'Enter your current password');
const profileSchema = z.object({
  email: emailSchema.optional(),
  currentPassword: currentPasswordSchema,
  newPassword: newPasswordSchema.optional(),
});
const confirmSchema = z.object({ email: emailSchema, code: codeSchema, currentPassword: currentPasswordSchema });

async function reauthenticate(req, res, password) {
  const admin = await Admin.findByUsername(req.user.username);
  if (admin?.id !== req.user.userId || admin.session_version !== req.sessionVersion
      || !(await comparePassword(password, admin.password))) {
    res.status(401).json({ error: 'Current password is incorrect or your session expired' });
    return null;
  }
  return admin;
}

function otherAdminWithEmail(database, userId, email) {
  return database.admin.findFirst({
    where: { id: { not: userId }, email: { equals: email, mode: 'insensitive' } },
    select: { id: true },
  });
}

async function getAdminProfile(req, res) {
  const admin = await Admin.findById(req.user.userId);
  if (!admin) return res.status(404).json({ error: 'Admin not found' });
  return res.json({ admin });
}

async function updateAdminProfile(req, res) {
  const input = profileSchema.safeParse(req.body);
  if (!input.success) return res.status(400).json({ error: input.error.issues[0].message });
  const { email, currentPassword, newPassword } = input.data;
  const admin = await reauthenticate(req, res, currentPassword);
  if (!admin) return;

  if (email && email !== admin.email?.toLowerCase()) {
    if (newPassword) return res.status(400).json({ error: 'Change your password and recovery email separately' });
    if (await otherAdminWithEmail(prisma, admin.id, email)) {
      return res.status(409).json({ error: 'This recovery email is already in use' });
    }
    try {
      const code = await issueChallenge(challengeType, admin, email);
      await sendEmail({
        category: 'Account Recovery',
        to: email,
        subject: 'Verify your CBRUCENCLEX recovery email',
        text: `Your recovery email verification code is ${code}. It expires in 10 minutes.`,
      });
      return res.json({ verificationRequired: true, message: 'Check your new email address for a verification code.' });
    } catch (error) {
      logError('Recovery email verification delivery failed', error, req);
      return res.status(503).json({ error: 'Unable to send a verification code. Please try again.' });
    }
  }

  if (!newPassword) return res.status(400).json({ error: 'Enter a new password or recovery email' });
  const password = await hashPassword(newPassword);
  const updated = await auditChange(req.user, { action: 'password_changed', resource: 'account', targetId: admin.id }, async (tx) => {
    const result = await tx.admin.updateMany({
      where: { id: admin.id, session_version: admin.session_version },
      data: { password, session_version: { increment: 1 } },
    });
    return result.count === 1;
  });
  if (!updated) return res.status(409).json({ error: 'Your account changed. Sign in and try again.' });
  return res.json({ message: 'Password updated. Sign in again with your new password.' });
}

async function confirmAdminEmail(req, res) {
  const input = confirmSchema.safeParse(req.body);
  if (!input.success) return res.status(400).json({ error: input.error.issues[0].message });
  const { email, code, currentPassword } = input.data;
  const admin = await reauthenticate(req, res, currentPassword);
  if (!admin) return;

  const challenge = await checkChallenge(challengeType, admin, email, code);
  if (challenge.error) return res.status(challenge.status).json({ error: challenge.error });
  try {
    await prisma.$transaction(async (tx) => {
      if (await otherAdminWithEmail(tx, admin.id, email)) {
        throw new StaleChallenge('This recovery email is already in use');
      }
      await consumeChallenge(tx, challenge.otp);
      const updated = await tx.admin.updateMany({
        where: { id: admin.id, session_version: admin.session_version },
        data: { email, session_version: { increment: 1 } },
      });
      if (updated.count !== 1) throw new StaleChallenge('Your account changed. Sign in and try again.');
      await recordAdminEvent(tx, req.user, { action: 'recovery_email_changed', resource: 'account', targetId: admin.id });
    }, { isolationLevel: 'Serializable' });
  } catch (error) {
    if (error instanceof StaleChallenge) return res.status(409).json({ error: error.message });
    if (error.code === 'P2034') return res.status(409).json({ error: 'Your account changed. Try again.' });
    throw error;
  }

  if (admin.email) {
    try {
      await sendEmail({
        category: 'Account Recovery',
        to: admin.email,
        subject: 'Your CBRUCENCLEX recovery email changed',
        text: 'The recovery email for your administrator account changed. Contact site support immediately if you did not make this change.',
      });
    } catch (error) {
      logError('Recovery email change notification failed', error, req);
    }
  }
  return res.json({ message: 'Recovery email updated. Please sign in again.' });
}

module.exports = { getAdminProfile, updateAdminProfile, confirmAdminEmail };
