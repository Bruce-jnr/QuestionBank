const assert = require('node:assert/strict');
const { once } = require('node:events');
const { test, mock } = require('node:test');
const express = require('express');

process.env.JWT_SECRET = 'unit-test-secret-for-session-version-verification';
const prisma = {
  admin: { findUnique: mock.fn(), findFirst: mock.fn(), updateMany: mock.fn() },
  adminAuditLog: { create: mock.fn(), findMany: mock.fn(async () => []) },
  student: { findUnique: mock.fn() },
  category: { findMany: mock.fn() },
  comment: { findMany: mock.fn(), update: mock.fn(), updateMany: mock.fn(), findUnique: mock.fn() },
  passwordResetOtp: { updateMany: mock.fn(), create: mock.fn(), findFirst: mock.fn() },
  $transaction: mock.fn(),
  userAnswer: { findMany: mock.fn(async () => []) },
  examSession: { count: mock.fn(async () => 0) },
};
const databaseModule = require.resolve('./src/config/database');
require.cache[databaseModule] = { id: databaseModule, loaded: true, exports: prisma };
const emailModule = require.resolve('./services/emailService');
const sendEmail = mock.fn();
require.cache[emailModule] = { id: emailModule, loaded: true, exports: { sendEmail } };

const { authenticateToken, authenticateStudent } = require('./middleware/auth');
const { createRateLimiter } = require('./middleware/rateLimit');
const { generateToken, generateStudentToken, hashPassword } = require('./src/config/auth');
const { checkChallenge, consumeChallenge, StaleChallenge } = require('./services/passwordResetService');
const { updateAdminProfile, confirmAdminEmail } = require('./controllers/adminProfileController');
const { getCategories } = require('./controllers/categoryController');
const { getPerformance } = require('./controllers/examController');
const Comment = require('./models/Comment');
const { mountExpressRoutes } = require('./routes/express');

function response() {
  return {
    statusCode: 200,
    status(code) { this.statusCode = code; return this; },
    json(body) { this.body = body; return this; },
  };
}

test('admin sessions require the current stored version', async () => {
  const token = generateToken(1, 'test-admin', 1);
  const request = { headers: { authorization: `Bearer ${token}` } };
  const next = mock.fn();
  const res = response();

  prisma.admin.findUnique.mock.mockImplementation(async () => ({ session_version: 1 }));
  await authenticateToken(request, res, next);
  assert.equal(next.mock.callCount(), 1);
  assert.equal(request.user.userId, 1);

  prisma.admin.findUnique.mock.mockImplementation(async () => ({ session_version: 2 }));
  await authenticateToken(request, res, next);
  assert.equal(next.mock.callCount(), 1);
  assert.equal(res.statusCode, 403);
});

test('student authorization requires an active account', async () => {
  prisma.student.findUnique.mock.mockImplementation(async () => ({ session_version: 1, status: 'DISABLED' }));
  const token = generateStudentToken('test-student', 'student@example.com', 1);
  const res = response();
  await authenticateStudent({ headers: { authorization: `Bearer ${token}` } }, res, assert.fail);
  assert.equal(res.statusCode, 403);
});

test('reset codes must be claimed exactly once before changing credentials', async () => {
  const before = Date.now();
  prisma.passwordResetOtp.updateMany.mock.mockImplementation(async () => ({ count: 1 }));
  await consumeChallenge(prisma, { id: 'test-code' });
  const [{ where, data }] = prisma.passwordResetOtp.updateMany.mock.calls[0].arguments;
  assert.equal(where.id, 'test-code');
  assert.equal(where.used_at, null);
  assert.ok(where.expires_at.gt.getTime() >= before);
  assert.equal(where.attempts.lt, 5);
  assert.ok(data.used_at instanceof Date);

  prisma.passwordResetOtp.updateMany.mock.mockImplementation(async () => ({ count: 0 }));
  await assert.rejects(consumeChallenge(prisma, { id: 'test-code' }), StaleChallenge);
});

test('recovery challenges are scoped to an immutable account and current session version', async () => {
  prisma.passwordResetOtp.findFirst.mock.mockImplementation(async () => null);
  const result = await checkChallenge('admin', { id: 32, session_version: 4 }, 'admin@example.com', '000001');
  assert.equal(result.status, 400);
  assert.deepEqual(prisma.passwordResetOtp.findFirst.mock.calls[0].arguments[0].where, {
    account_type: 'admin', account_id: '32', session_version: 4, email: 'admin@example.com',
  });
});

test('recovery email changes require the current password', async () => {
  const missingPassword = response();
  await updateAdminProfile({ body: { email: 'new@example.com' } }, missingPassword);
  assert.equal(missingPassword.statusCode, 400);
});

test('a verified recovery address replaces the old address and revokes existing sessions', async () => {
  const currentPassword = 'test-password';
  const admin = { id: 1, session_version: 3, email: 'old@example.com', password: await hashPassword(currentPassword) };
  prisma.admin.findUnique.mock.mockImplementation(async () => admin);
  prisma.admin.findFirst.mock.mockImplementation(async () => null);
  prisma.admin.updateMany.mock.mockImplementation(async () => ({ count: 1 }));
  prisma.passwordResetOtp.updateMany.mock.mockImplementation(async () => ({ count: 1 }));
  prisma.$transaction.mock.mockImplementation(async (operation) => (
    Array.isArray(operation) ? Promise.all(operation) : operation(prisma)
  ));

  const req = { user: { userId: 1, username: 'test-admin' }, sessionVersion: 3 };
  const email = 'new@example.com';
  const sent = response();
  await updateAdminProfile({ ...req, body: { email, currentPassword } }, sent);
  assert.equal(sent.body.verificationRequired, true);
  assert.equal(prisma.admin.updateMany.mock.callCount(), 0);
  const [verification] = sendEmail.mock.calls[0].arguments;
  assert.equal(verification.to, email);
  const code = verification.text.match(/\b\d{6}\b/)[0];
  const [created] = prisma.passwordResetOtp.create.mock.calls[0].arguments;
  prisma.passwordResetOtp.findFirst.mock.mockImplementation(async () => (
    { ...created.data, id: 'test-code', attempts: 0, used_at: null }
  ));

  const confirmed = response();
  await confirmAdminEmail({ ...req, body: { email, currentPassword, code } }, confirmed);
  assert.equal(confirmed.statusCode, 200);
  const [update] = prisma.admin.updateMany.mock.calls[0].arguments;
  assert.deepEqual(update, {
    where: { id: 1, session_version: 3 },
    data: { email, session_version: { increment: 1 } },
  });
  assert.equal(sendEmail.mock.calls[1].arguments[0].to, admin.email);
  const [auditEntry] = prisma.adminAuditLog.create.mock.calls.at(-1).arguments;
  assert.deepEqual(auditEntry.data, {
    admin_id: admin.id,
    admin_username: req.user.username,
    action: 'recovery_email_changed',
    resource: 'account',
    target_id: String(admin.id),
    item_count: null,
  });
});

test('public study topics select distribution data and respect parent publication', async () => {
  prisma.category.findMany.mock.mockImplementation(async () => [{ id: 1, name: 'Care', distribution: 20 }]);
  const result = response();
  await getCategories({ query: { type: 'STUDY' } }, result);
  const [query] = prisma.category.findMany.mock.calls[0].arguments;
  assert.equal(query.where.is_published, true);
  assert.deepEqual(query.where.OR, [{ domain_id: null }, { domain: { is_published: true } }]);
  assert.equal(query.select.distribution, true);
  assert.equal(query.include, undefined);
  assert.equal(query.select.modules, undefined);
  assert.equal(result.body.categories[0].name, 'Care');
});

test('public comment reads and votes scope publication and omit private email', async () => {
  await Comment.findPublicByPostId(1);
  await Comment.upvote(1);
  const [list] = prisma.comment.findMany.mock.calls[0].arguments;
  const [vote] = prisma.comment.update.mock.calls[0].arguments;
  for (const query of [list, vote]) {
    assert.equal(query.select.author_email, undefined);
    assert.equal(query.where.status, 'approved');
    assert.equal(query.where.post.status, 'published');
  }
});

test('student performance counts practice and completed tests only', async () => {
  const res = response();
  await getPerformance({ user: { userId: 'test-student' } }, res);
  const [query] = prisma.userAnswer.findMany.mock.calls[0].arguments;
  assert.deepEqual(query.where.exam_session.OR, [{ mode: 'PRACTICE' }, { is_completed: true }]);
  assert.equal(res.statusCode, 200);
});

test('Railway rate limits use independent edge addresses when enabled', (context) => {
  const previous = process.env.TRUST_RAILWAY_EDGE;
  process.env.TRUST_RAILWAY_EDGE = 'true';
  context.after(() => {
    if (previous === undefined) delete process.env.TRUST_RAILWAY_EDGE;
    else process.env.TRUST_RAILWAY_EDGE = previous;
  });

  const limiter = createRateLimiter({ maxAttempts: 1 });
  const first = { ip: '192.0.2.10', headers: { 'x-real-ip': '192.0.2.20' } };
  const second = { ip: '192.0.2.10', headers: { 'x-real-ip': '192.0.2.30' } };
  const res = { ...response(), setHeader() {} };
  const next = mock.fn();
  limiter(first, res, next);
  limiter(second, res, next);
  limiter(first, res, next);
  assert.equal(next.mock.callCount(), 2);
  assert.equal(res.statusCode, 429);
});

test('Express protects and paginates the audit log for admin changes', async (context) => {
  const app = express();
  mountExpressRoutes(app);
  app.use((_req, res) => res.sendStatus(404));
  const server = app.listen(0, '127.0.0.1');
  context.after(() => new Promise((resolve, reject) => server.close((error) => {
    if (error) reject(error);
    else resolve();
  })));
  await once(server, 'listening');
  const base = `http://127.0.0.1:${server.address().port}`;

  prisma.category.findMany.mock.mockImplementation(async () => [{ id: 1, name: 'Care', distribution: 20 }]);
  const categories = await fetch(`${base}/api/public/categories?type=STUDY`);
  assert.equal(categories.status, 200);
  assert.deepEqual((await categories.json()).categories, [{ id: 1, name: 'Care', distribution: 20 }]);

  const unauthenticated = await fetch(`${base}/api/comments/31/status`, { method: 'PUT' });
  assert.equal(unauthenticated.status, 401);
  await unauthenticated.arrayBuffer();

  prisma.admin.findUnique.mock.mockImplementation(async () => ({ session_version: 3 }));
  prisma.comment.updateMany.mock.mockImplementation(async () => ({ count: 1 }));
  prisma.comment.findUnique.mock.mockImplementation(async () => ({ id: 31, status: 'approved' }));
  const authorization = `Bearer ${generateToken(1, 'test-admin', 3)}`;
  const moderation = await fetch(`${base}/api/comments/31/status`, {
    method: 'PUT',
    headers: { Authorization: authorization, 'Content-Type': 'application/json' },
    body: JSON.stringify({ status: 'approved' }),
  });
  assert.equal(moderation.status, 200);
  assert.deepEqual((await moderation.json()).comment, { id: 31, status: 'approved' });
  const [update] = prisma.comment.updateMany.mock.calls[0].arguments;
  assert.deepEqual(update, { where: { id: 31 }, data: { status: 'approved' } });
  const [auditEntry] = prisma.adminAuditLog.create.mock.calls.at(-1).arguments;
  assert.deepEqual(auditEntry.data, {
    admin_id: 1,
    admin_username: 'test-admin',
    action: 'approved',
    resource: 'comment',
    target_id: '31',
    item_count: null,
  });

  const auditUrl = `${base}/api/admin/audit-log?resource=comment&before=100`;
  const noSession = await fetch(auditUrl);
  assert.equal(noSession.status, 401);
  await noSession.arrayBuffer();
  const studentAuthorization = `Bearer ${generateStudentToken('student-id', 'student@example.com', 3)}`;
  const student = await fetch(auditUrl, { headers: { Authorization: studentAuthorization } });
  assert.equal(student.status, 403);
  await student.arrayBuffer();

  const rows = Array.from({ length: 26 }, (_, index) => ({
    id: 99 - index,
    admin_username: 'test-admin',
    action: 'approved',
    resource: 'comment',
    target_id: '31',
    item_count: null,
    created_at: new Date('2026-12-01T00:00:00Z'),
  }));
  prisma.adminAuditLog.findMany.mock.mockImplementation(async () => rows);
  const audit = await fetch(auditUrl, { headers: { Authorization: authorization } });
  assert.equal(audit.status, 200);
  assert.equal(audit.headers.get('cache-control'), 'no-store');
  const auditBody = await audit.json();
  assert.equal(auditBody.entries.length, 25);
  assert.equal(auditBody.nextCursor, 75);
  const [query] = prisma.adminAuditLog.findMany.mock.calls.at(-1).arguments;
  assert.deepEqual(query.where, { id: { lt: 100 }, resource: 'comment' });
  assert.equal(query.take, 26);

  const invalid = await fetch(`${base}/api/admin/audit-log?before=invalid`, { headers: { Authorization: authorization } });
  assert.equal(invalid.status, 400);
  await invalid.arrayBuffer();

  const unsupported = await fetch(`${base}/api/comments/31/status`, { headers: { Authorization: authorization } });
  assert.equal(unsupported.status, 404);
  await unsupported.arrayBuffer();
});
