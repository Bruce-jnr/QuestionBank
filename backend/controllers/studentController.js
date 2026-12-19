const { logError } = require('../utils/logError');
const { z } = require('zod');
const prisma = require('../src/config/database');
const { auditChange, recordAdminEvent } = require('../services/adminAuditService');
const { sendPasswordResetCode } = require('../services/passwordResetService');
const { reserveLoginAttempt, clearLoginFailures, dummyPasswordHash } = require('../services/loginAttempts');
const { createLoginSession, setLoginCookie } = require('../services/loginSessionService');
const { hasPremiumAccess } = require('../utils/studentAccess');
const {
  comparePassword,
  loginPasswordSchema,
} = require('../src/config/auth');

const updateStudentSchema = z.object({
  name: z.string().trim().min(2).max(255).optional(),
  email: z.string().trim().email().max(255).optional(),
  status: z.enum(['ACTIVE', 'DISABLED']).optional(),
  accessTier: z.enum(['FREE', 'PREMIUM']).optional(),
  premiumUntil: z.string().datetime().nullable().optional(),
}).refine((data) => Object.keys(data).length > 0, 'At least one field is required');

const approvalSchema = z.object({ decision: z.enum(['approve', 'reject']) });
const loginSchema = z.object({
  email: z.string().trim().email().max(255),
  password: loginPasswordSchema,
});

function validationError(res, result) {
  return res.status(400).json({
    error: result.error.issues[0]?.message || 'Invalid request',
  });
}

function publicStudent(student) {
  return {
    id: student.id,
    name: student.full_name,
    email: student.email,
    status: student.status,
    signInMethod: student.google_subject ? 'google' : 'password',
    mustChangePassword: student.must_change_password,
    accessTier: hasPremiumAccess(student) ? 'PREMIUM' : 'FREE',
    configuredAccessTier: student.access_tier,
    premiumUntil: student.premium_until,
    created_at: student.created_at,
    updated_at: student.updated_at,
    sessionCount: student._count?.exam_sessions,
  };
}

async function loginStudent(req, res) {
  const result = loginSchema.safeParse(req.body);
  if (!result.success) return validationError(res, result);

  try {
    const student = await prisma.student.findUnique({
      where: { email: result.data.email.toLowerCase() },
    });

    if (student?.password && !student.google_subject && !await reserveLoginAttempt('student', student)) {
      return res.status(429).json({ error: 'Too many sign-in attempts. Wait a few minutes and try again.' });
    }
    const valid = await comparePassword(result.data.password, student?.password || dummyPasswordHash);
    if (!student?.password || student.google_subject || !valid) {
      return res.status(401).json({ error: 'Invalid email or password' });
    }

    if (student.status !== 'ACTIVE') {
      return res
        .status(403)
        .json({ error: 'This student account is disabled' });
    }

    if (student.must_change_password) {
      return res.status(403).json({ error: 'Set a new password using Forgot password before signing in.' });
    }
    const token = await prisma.$transaction(async (tx) => {
      const { count } = await tx.student.updateMany({
        where: {
          id: student.id, session_version: student.session_version,
          status: 'ACTIVE', must_change_password: false, google_subject: null,
        },
        data: clearLoginFailures,
      });
      return count ? createLoginSession(tx, 'student', student, req) : null;
    });
    if (!token) return res.status(401).json({ error: 'Sign in again' });
    setLoginCookie(res, 'student', token);
    return res.json({ student: publicStudent(student) });
  } catch (error) {
    logError('Student login error:', error, req);
    return res.status(500).json({ error: 'Unable to sign in' });
  }
}

async function verifyStudent(req, res) {
  try {
    const student = await prisma.student.findUnique({
      where: { id: req.user.userId },
    });
    if (!student || student.status !== 'ACTIVE') {
      return res.status(403).json({ error: 'Student account is unavailable' });
    }
    return res.json({ valid: true, student: publicStudent(student) });
  } catch (error) {
    logError('Student verification error:', error, req);
    return res.status(500).json({ error: 'Unable to verify student session' });
  }
}

async function listStudents(req, res) {
  try {
    const students = await prisma.student.findMany({
      include: { _count: { select: { exam_sessions: true } } },
      orderBy: { created_at: 'desc' },
    });
    return res.json({ students: students.map(publicStudent) });
  } catch (error) {
    logError('List students error:', error, req);
    return res.status(500).json({ error: 'Unable to load students' });
  }
}

async function reviewStudentSignup(req, res) {
  const result = approvalSchema.safeParse(req.body);
  if (!result.success) return validationError(res, result);
  if (!z.uuid().safeParse(req.params.id).success) return res.status(400).json({ error: 'Invalid student ID' });
  const approved = result.data.decision === 'approve';

  try {
    const reviewed = await auditChange(req.user, {
      action: approved ? 'approved' : 'rejected', resource: 'student', targetId: req.params.id,
    }, async (tx) => {
      const { count } = await tx.student.updateMany({
        where: { id: req.params.id, status: 'PENDING', google_subject: { not: null } },
        data: { status: approved ? 'ACTIVE' : 'REJECTED' },
      });
      return count === 1;
    });
    if (!reviewed) return res.status(409).json({ error: 'This sign-up request is no longer pending' });
    return res.json({ success: true });
  } catch (error) {
    logError('Student sign-up review error:', error, req);
    return res.status(500).json({ error: 'Unable to review the student sign-up' });
  }
}

async function updateStudent(req, res) {
  const result = updateStudentSchema.safeParse(req.body);
  if (!result.success) return validationError(res, result);

  try {
    const action = { DISABLED: 'disabled', ACTIVE: 'enabled' }[result.data.status] || 'updated';
    const student = await auditChange(req.user, { action, resource: 'student' }, (tx) => tx.student.update({
      where: {
        id: req.params.id,
        ...(result.data.status ? { status: { in: ['ACTIVE', 'DISABLED'] } } : {}),
        ...(result.data.email ? { google_subject: null } : {}),
      },
      data: {
        ...(result.data.name ? { full_name: result.data.name } : {}),
        ...(result.data.email ? { email: result.data.email.toLowerCase() } : {}),
        ...(result.data.status ? { status: result.data.status } : {}),
        ...(result.data.email || result.data.status === 'DISABLED'
          ? { session_version: { increment: 1 } }
          : {}),
        ...(result.data.accessTier ? { access_tier: result.data.accessTier } : {}),
        ...(result.data.premiumUntil !== undefined
          ? { premium_until: result.data.premiumUntil ? new Date(result.data.premiumUntil) : null }
          : {}),
        ...(result.data.accessTier === 'FREE' ? { premium_until: null } : {}),
      },
    }));
    return res.json({ student: publicStudent(student) });
  } catch (error) {
    if (error.code === 'P2002') {
      return res
        .status(409)
        .json({ error: 'A student with this email already exists' });
    }
    if (error.code === 'P2025')
      return res.status(404).json({ error: 'Student not found' });
    logError('Update student error:', error, req);
    return res.status(500).json({ error: 'Unable to update student' });
  }
}

async function resetStudentPassword(req, res) {
  if (!z.uuid().safeParse(req.params.id).success) return res.status(400).json({ error: 'Invalid student ID' });

  try {
    const student = await prisma.student.findFirst({
      where: { id: req.params.id, status: 'ACTIVE', google_subject: null, password: { not: null } },
      select: { id: true, email: true, session_version: true },
    });
    if (!student) return res.status(404).json({ error: 'Active password-based student account not found' });
    await sendPasswordResetCode('student', student, student.email);
    await recordAdminEvent(prisma, req.user, {
      action: 'password_reset_requested', resource: 'student', targetId: student.id,
    });
    return res.json({ success: true });
  } catch (error) {
    if (error.code === 'P2034') return res.status(429).json({ error: 'A reset code was requested recently. Try again shortly.' });
    logError('Reset student password error:', error, req);
    return res.status(500).json({ error: 'Unable to send a reset code' });
  }
}

async function deleteStudent(req, res) {
  try {
    await auditChange(
      req.user,
      { action: 'deleted', resource: 'student' },
      (tx) => tx.student.delete({ where: { id: req.params.id } }),
    );
    return res.json({ success: true });
  } catch (error) {
    if (error.code === 'P2025')
      return res.status(404).json({ error: 'Student not found' });
    logError('Delete student error:', error, req);
    return res.status(500).json({ error: 'Unable to remove student' });
  }
}

module.exports = {
  deleteStudent,
  listStudents,
  loginStudent,
  resetStudentPassword,
  reviewStudentSignup,
  updateStudent,
  verifyStudent,
};
