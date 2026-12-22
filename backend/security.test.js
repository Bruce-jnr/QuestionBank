const assert = require('node:assert/strict');
const { once } = require('node:events');
const { test, mock } = require('node:test');
const express = require('express');

process.env.JWT_SECRET = 'unit-test-secret-for-session-version-verification';
const prisma = {
  admin: { findUnique: mock.fn(), findFirst: mock.fn(), findMany: mock.fn(), updateMany: mock.fn() },
  adminAuditLog: { create: mock.fn(), findMany: mock.fn(async () => []) },
  student: { findUnique: mock.fn() },
  loginSession: { findUnique: mock.fn(), create: mock.fn(), deleteMany: mock.fn(async () => ({ count: 0 })) },
  category: { findMany: mock.fn(), findFirst: mock.fn(), count: mock.fn() },
  question: { findMany: mock.fn(), findFirst: mock.fn(), findUnique: mock.fn(), findUniqueOrThrow: mock.fn(), create: mock.fn(), update: mock.fn(), count: mock.fn(), groupBy: mock.fn() },
  comment: { findMany: mock.fn(), update: mock.fn(), updateMany: mock.fn(), findUnique: mock.fn() },
  passwordResetOtp: { updateMany: mock.fn(), create: mock.fn(), findFirst: mock.fn() },
  $transaction: mock.fn(),
  userAnswer: { findMany: mock.fn(async () => []), upsert: mock.fn() },
  examSession: { count: mock.fn(async () => 0), create: mock.fn(), findFirst: mock.fn(), update: mock.fn() },
  examSessionQuestion: { findUnique: mock.fn() },
};
const databaseModule = require.resolve('./src/config/database');
require.cache[databaseModule] = { id: databaseModule, loaded: true, exports: prisma };
const emailModule = require.resolve('./services/emailService');
const sendEmail = mock.fn();
require.cache[emailModule] = { id: emailModule, loaded: true, exports: { sendEmail } };

const { readLoginSession } = require('./services/loginSessionService');
const { createRateLimiter } = require('./middleware/rateLimit');
const { hashPassword } = require('./src/config/auth');
const { checkChallenge, consumeChallenge, StaleChallenge } = require('./services/passwordResetService');
const { updateAdminProfile, confirmAdminEmail } = require('./controllers/adminProfileController');
const { getCategories } = require('./controllers/categoryController');
const { publicStudyGuide } = require('./controllers/studyContentController');
const { finalizeSession, getAvailability, getPerformance, getSession, startSession, submitAnswer } = require('./controllers/examController');
const { createQuestion, importQuestions, updateQuestion } = require('./controllers/questionController');
const { startPreview, submitAnswer: submitPreviewAnswer } = require('./controllers/guestQuestionController');
const { calculateScore } = require('./utils/scoringEngine');
const { numericQuestionType } = require('./utils/numericAnswer');
const { rationaleForStorage, rationaleWithMedia } = require('./utils/questionMedia');
const Comment = require('./models/Comment');
const { mountExpressRoutes } = require('./routes/express');
const { login } = require('./controllers/authController');
const { generateSecret, generateSync } = require('otplib');
const { S3Client } = require('@aws-sdk/client-s3');

function response() {
  return {
    statusCode: 200,
    status(code) { this.statusCode = code; return this; },
    json(body) { this.body = body; return this; },
  };
}

const adminCookie = `nclex_admin_session=${'x'.repeat(43)}`;
const studentCookie = `nclex_student_session=${'y'.repeat(43)}`;

function validSession(version, accounts) {
  return {
    session_version: version,
    expires_at: new Date(Date.now() + 60_000),
    idle_expires_at: new Date(Date.now() + 60_000),
    ...accounts,
  };
}

test('admin sessions require the current stored version and a valid expiry', async () => {
  const req = { headers: { cookie: adminCookie } };
  const admin = { id: 1, session_version: 1 };
  const session = validSession(1, { admin });
  prisma.loginSession.findUnique.mock.mockImplementation(async () => session);
  assert.equal((await readLoginSession(req, 'admin')).id, 1);
  admin.session_version = 2;
  assert.equal(await readLoginSession(req, 'admin'), null);
  admin.session_version = 1;
  session.idle_expires_at = new Date(0);
  assert.equal(await readLoginSession(req, 'admin'), null);
});

test('student authorization requires an active account', async () => {
  const student = { session_version: 1, status: 'DISABLED' };
  prisma.loginSession.findUnique.mock.mockImplementation(async () => validSession(1, { student }));
  const req = { headers: { cookie: studentCookie } };
  assert.equal(await readLoginSession(req, 'student'), null);
  student.status = 'ACTIVE';
  student.must_change_password = true;
  assert.equal(await readLoginSession(req, 'student'), null);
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
  assert.deepEqual(query.where.OR, [
    { domain_id: null },
    { domain: { is_published: true } },
  ]);
  assert.equal(query.select.distribution, true);
  assert.equal(query.include, undefined);
  assert.equal(query.select.modules, undefined);
  assert.equal(result.body.categories[0].name, 'Care');
});

test('the flat study guide groups only the Client Needs represented in each clinical topic', async () => {
  const adaptation = 'PHYSIOLOGICAL_ADAPTATION';
  const safety = 'SAFETY_AND_INFECTION_CONTROL';
  prisma.category.findMany.mock.mockImplementation(async () => [
    { id: 7, name: 'Respiratory', client_need: null, modules: [] },
    { id: 8, name: 'Cardiac', client_need: null, modules: [] },
    { id: 9, name: 'Physiological Adaptation', client_need: adaptation, modules: [] },
  ]);
  prisma.question.groupBy.mock.mockImplementation(async () => [
    { topic_id: 7, client_need: adaptation, access_tier: 'FREE', _count: { id: 3 } },
    { topic_id: 7, client_need: safety, access_tier: 'PREMIUM', _count: { id: 1 } },
    { topic_id: 8, client_need: adaptation, access_tier: 'FREE', _count: { id: 2 } },
    { topic_id: null, client_need: adaptation, access_tier: 'FREE', _count: { id: 1 } },
  ]);
  const res = response();
  await publicStudyGuide({}, res);
  assert.equal(res.statusCode, 200);
  assert.equal(res.body.domains, undefined);
  const [respiratory, cardiac, clientNeed] = res.body.topics;
  assert.deepEqual(respiratory.client_needs, [adaptation, safety]);
  assert.deepEqual(cardiac.client_needs, [adaptation]);
  assert.equal(respiratory.question_count, 4);
  assert.equal(clientNeed.question_count, 6);
  assert.equal(prisma.question.groupBy.mock.calls.at(-1).arguments[0].where.status, 'PUBLISHED');
});

test('clinical topic practice combines the topic, Client Need, question type, and access tier', async () => {
  const topicId = 34;
  const clientNeed = 'PHYSIOLOGICAL_ADAPTATION';
  const questionType = 'MULTIPLE_CHOICE';
  const request = { user: { userId: 'student' }, hasPremiumAccess: false };
  const visibleTopic = { type: 'STUDY', client_need: null, is_published: true, OR: [{ domain_id: null }, { domain: { is_published: true } }] };

  prisma.question.groupBy.mock.mockImplementation(async () => [
    { client_need: clientNeed, question_type: questionType, access_tier: 'FREE', _count: { id: 1 } },
    { client_need: clientNeed, question_type: questionType, access_tier: 'PREMIUM', _count: { id: 2 } },
  ]);
  const availability = response();
  await getAvailability({ ...request, query: { topicId: String(topicId) } }, availability);
  assert.deepEqual(prisma.question.groupBy.mock.calls.at(-1).arguments[0].where, {
    status: 'PUBLISHED', topic_id: topicId, topic: visibleTopic,
  });
  assert.deepEqual(availability.body.filters[clientNeed][questionType], {
    free: 1, premium: 2, total: 3, available: 1, locked: 2,
  });

  const sessionRequest = { ...request, body: { mode: 'PRACTICE', topicId, clientNeed, questionType, questionCount: 5 } };
  prisma.category.findFirst.mock.mockImplementation(async () => null);
  const unavailable = response();
  await startSession(sessionRequest, unavailable);
  assert.equal(unavailable.statusCode, 404);

  prisma.category.findFirst.mock.mockImplementation(async () => ({ name: 'Respiratory System' }));
  prisma.question.findMany.mock.mockImplementation(async () => [{ id: 'respiratory-question' }]);
  prisma.examSession.create.mock.mockImplementation(async ({ data }) => ({ ...data, id: 'session' }));
  const started = response();
  await startSession(sessionRequest, started);
  assert.equal(started.statusCode, 201);
  assert.deepEqual(prisma.question.findMany.mock.calls.at(-1).arguments[0].where, {
    status: 'PUBLISHED', access_tier: 'FREE', client_need: clientNeed, question_type: questionType,
    topic_id: topicId, topic: visibleTopic,
  });
  const { data } = prisma.examSession.create.mock.calls.at(-1).arguments[0];
  assert.equal(data.topic_name, 'Respiratory System');
  assert.equal(data.question_count, 1);
});

test('guest practice limits set size to the current matching free question count', async (context) => {
  const question = {
    id: 'c0df0121-d159-4a16-b06c-298d5fac56a9',
    client_need: 'MANAGEMENT_OF_CARE', question_type: 'MULTIPLE_CHOICE',
    correct_answers: ['a'], scoring_method: 'ZERO_ONE', rationale: 'Test rationale',
  };
  prisma.question.groupBy.mock.mockImplementation(async () => [
    { client_need: question.client_need, question_type: question.question_type, _count: { id: 1000 } },
  ]);
  prisma.question.findMany.mock.mockImplementation(async ({ where }) => Array.from({ length: where.question_type ? 20 : 1000 }, () => question));
  prisma.question.findFirst.mock.mockImplementation(async () => question);

  const app = express();
  mountExpressRoutes(app);
  const server = app.listen(0, '127.0.0.1');
  context.after(() => new Promise((resolve) => server.close(resolve)));
  await once(server, 'listening');
  const base = `http://127.0.0.1:${server.address().port}/api/public/question-preview`;
  const request = (route, body) => fetch(`${base}/${route}`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
  });

  const availability = await (await fetch(`${base}/availability`)).json();
  assert.equal(availability.total, 1000);
  assert.equal(availability.maxQuestions, 1000);
  const preview = await request('start', { questionCount: availability.maxQuestions, clientNeed: question.client_need });
  assert.equal(preview.status, 200);
  const { questions } = await preview.json();
  assert.equal(questions.length, availability.maxQuestions);
  assert.equal(questions[0].rationale, undefined);
  assert.deepEqual(prisma.question.findMany.mock.calls.at(-1).arguments[0].where, {
    status: 'PUBLISHED', access_tier: 'FREE', client_need: question.client_need,
  });
  for (const { id } of questions.slice(0, 90)) {
    const answer = await request('answer', { questionId: id, selected: ['a'] });
    assert.equal(answer.status, 200);
    assert.equal((await answer.json()).isCorrect, true);
  }
  const tooLarge = await request('start', { questionCount: availability.maxQuestions + 1 });
  assert.equal(tooLarge.status, 409);
  assert.match((await tooLarge.json()).error, /1 to 1000/);
  const filtered = await request('start', { questionCount: 21, questionType: question.question_type });
  assert.equal(filtered.status, 409);
  assert.match((await filtered.json()).error, /1 to 20/);
  for (const questionCount of [0, 3.5, true]) {
    const invalid = await request('start', { questionCount });
    assert.equal(invalid.status, 400);
    await invalid.arrayBuffer();
  }
});

test('bulk import rejects a Client Need category used as a clinical topic', async () => {
  prisma.category.count.mock.mockImplementation(async () => 0);
  const result = response();
  await importQuestions({ body: { questions: [{
    stem: 'Study question', prompt: 'Select an option',
    options: [{ id: 'a', text: 'A' }, { id: 'b', text: 'B' }], correctAnswers: ['a'], rationale: 'Review',
    clientNeed: 'PHYSIOLOGICAL_ADAPTATION', questionType: 'MULTIPLE_CHOICE', scoringMethod: 'ZERO_ONE', topicId: 12,
  }] } }, result);
  assert.equal(result.statusCode, 400);
  assert.equal(result.body.error, 'Select an existing Clinical Topic');
  assert.deepEqual(prisma.category.count.mock.calls.at(-1).arguments[0].where, {
    id: { in: [12] }, type: 'STUDY', client_need: null,
  });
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

  const unauthenticated = await fetch(`${base}/api/comments/31/status`, { method: 'PUT', headers: { Origin: base } });
  assert.equal(unauthenticated.status, 401);
  await unauthenticated.arrayBuffer();

  prisma.loginSession.findUnique.mock.mockImplementation(async () => validSession(3, {
    admin: { id: 1, username: 'test-admin', session_version: 3 },
  }));
  prisma.comment.updateMany.mock.mockImplementation(async () => ({ count: 1 }));
  prisma.comment.findUnique.mock.mockImplementation(async () => ({ id: 31, status: 'approved' }));
  const blocked = await fetch(`${base}/api/comments/31/status`, {
    method: 'PUT', headers: { Cookie: adminCookie, Origin: 'https://student.example.test' },
  });
  assert.equal(blocked.status, 403);
  await blocked.arrayBuffer();
  const moderation = await fetch(`${base}/api/comments/31/status`, {
    method: 'PUT',
    headers: { Cookie: adminCookie, Origin: base, 'Content-Type': 'application/json' },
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
  const student = await fetch(auditUrl, { headers: { Cookie: studentCookie } });
  assert.equal(student.status, 401);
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
  const audit = await fetch(auditUrl, { headers: { Cookie: adminCookie } });
  assert.equal(audit.status, 200);
  assert.equal(audit.headers.get('cache-control'), 'no-store');
  const auditBody = await audit.json();
  assert.equal(auditBody.entries.length, 25);
  assert.equal(auditBody.nextCursor, 75);
  const [query] = prisma.adminAuditLog.findMany.mock.calls.at(-1).arguments;
  assert.deepEqual(query.where, { id: { lt: 100 }, resource: 'comment' });
  assert.equal(query.take, 26);

  const invalid = await fetch(`${base}/api/admin/audit-log?before=invalid`, { headers: { Cookie: adminCookie } });
  assert.equal(invalid.status, 400);
  await invalid.arrayBuffer();

  const unsupported = await fetch(`${base}/api/comments/31/status`, { headers: { Cookie: adminCookie } });
  assert.equal(unsupported.status, 404);
  await unsupported.arrayBuffer();
});

test('the admin question list slices rows and loads question details separately', async (context) => {
  const app = express();
  mountExpressRoutes(app);
  const server = app.listen(0, '127.0.0.1');
  context.after(() => new Promise((resolve) => server.close(resolve)));
  await once(server, 'listening');
  const url = `http://127.0.0.1:${server.address().port}/api/questions`;
  const id = 'c0df0121-d159-4a16-b06c-298d5fac56a9';
  const rows = [{ id, stem: 'Question stem', prompt: 'Question prompt' }];
  prisma.loginSession.findUnique.mock.mockImplementation(async () => validSession(3, {
    admin: { id: 1, session_version: 3 },
  }));
  prisma.question.groupBy.mock.mockImplementation(async () => [
    { status: 'PUBLISHED', access_tier: 'FREE', _count: { _all: 8 } },
    { status: 'DRAFT', access_tier: 'PREMIUM', _count: { _all: 3 } },
  ]);
  prisma.question.findMany.mock.mockImplementation(async () => rows);
  prisma.question.count.mock.mockImplementation(async () => 11);
  prisma.question.findUnique.mock.mockImplementation(async () => ({ ...rows[0], rationale: 'Key rationale' }));
  prisma.$transaction.mock.mockImplementation(async (operations) => Promise.all(operations));
  const initialListCalls = prisma.question.findMany.mock.callCount();
  const initialDetailCalls = prisma.question.findUnique.mock.callCount();
  const headers = { Cookie: adminCookie };

  for (const path of ['?view=list', '/summary', `/${id}`]) {
    assert.equal((await fetch(url + path)).status, 401);
  }
  const summary = await fetch(url + '/summary', { headers });
  assert.deepEqual(await summary.json(), { total: 11, published: 8, premium: 3 });
  assert.equal(prisma.question.findMany.mock.callCount(), initialListCalls);

  const list = await fetch(url + '?page=2&view=list&status=PUBLISHED', { headers });
  assert.deepEqual(await list.json(), {
    questions: rows,
    pagination: { page: 2, limit: 10, total: 11, totalPages: 2 },
  });
  const [query] = prisma.question.findMany.mock.calls.at(-1).arguments;
  assert.equal(query.take, 10);
  assert.equal(query.skip, 10);
  assert.deepEqual(query.where, { status: 'PUBLISHED' });
  assert.equal(query.select.rationale, undefined);
  assert.equal(prisma.question.findUnique.mock.callCount(), initialDetailCalls);

  const detail = await fetch(`${url}/${id}`, { headers });
  assert.equal((await detail.json()).question.rationale, 'Key rationale');
  assert.equal(prisma.question.findUnique.mock.callCount(), initialDetailCalls + 1);
});

test('blog image uploads use the configured S3 delivery URL', async (context) => {
  const config = {
    AWS_REGION: 'us-east-1',
    AWS_MEDIA_BASE_URL: 'https://media.example.test',
    AWS_S3_BUCKET_NAME: 'test-images',
    AWS_S3_IMAGE_PREFIX: 'test-prefix',
  };
  for (const [key, value] of Object.entries(config)) {
    const previous = process.env[key];
    process.env[key] = value;
    context.after(() => {
      if (previous === undefined) delete process.env[key];
      else process.env[key] = previous;
    });
  }
  const send = context.mock.method(S3Client.prototype, 'send', async () => ({}));
  const app = express();
  mountExpressRoutes(app);
  const server = app.listen(0, '127.0.0.1');
  context.after(() => new Promise((resolve) => server.close(resolve)));
  await once(server, 'listening');
  const origin = `http://127.0.0.1:${server.address().port}`;
  prisma.loginSession.findUnique.mock.mockImplementation(async () => validSession(3, {
    admin: { id: 1, session_version: 3 },
  }));
  const image = Buffer.from('R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7', 'base64');
  const body = new FormData();
  body.append('file', new Blob([image], { type: 'image/gif' }), 'blog.gif');
  const upload = await fetch(origin + '/api/upload', {
    method: 'POST',
    headers: { Cookie: adminCookie, Origin: origin },
    body,
  });
  assert.equal(upload.status, 200);
  const [command] = send.mock.calls[0].arguments;
  assert.equal(command.input.Bucket, config.AWS_S3_BUCKET_NAME);
  assert.equal(command.input.ContentType, 'image/gif');
  assert.deepEqual(command.input.Body, image);
  const { file } = await upload.json();
  assert.equal(file.path, `${config.AWS_MEDIA_BASE_URL}/${command.input.Key}`);
  assert.equal(file.originalName, 'blog.gif');
  assert.match(file.path, /^https:\/\/media\.example\.test\/test-prefix\/[a-f0-9-]+\.gif$/);
});

test('admin email sign-in requires an unambiguous email and a fresh authenticator code', async (context) => {
  const secret = generateSecret();
  const password = 'fixture-password-only';
  const account = {
    id: 1, username: 'test-admin', email: 'Admin@Example.test', password: await hashPassword(password),
    session_version: 1, login_failures: 0, login_retry_at: null, last_totp_step: null,
  };
  const previousSecrets = process.env.ADMIN_TOTP_SECRETS;
  process.env.ADMIN_TOTP_SECRETS = JSON.stringify({ [account.username]: secret });
  context.after(() => {
    if (previousSecrets === undefined) delete process.env.ADMIN_TOTP_SECRETS;
    else process.env.ADMIN_TOTP_SECRETS = previousSecrets;
  });
  let duplicate = false;
  prisma.admin.findMany.mock.mockImplementation(async ({ where, take }) => {
    assert.equal(take, 2);
    assert.equal(where.email.mode, 'insensitive');
    if (where.email.equals !== account.email.toLowerCase()) return [];
    return duplicate ? [account, { ...account, id: 2 }] : [{ ...account }];
  });
  prisma.admin.updateMany.mock.mockImplementation(async ({ where, data }) => {
    if (where.OR && account.last_totp_step >= data.last_totp_step) return { count: 0 };
    Object.assign(account, data);
    return { count: 1 };
  });
  prisma.$transaction.mock.mockImplementation(async (operation) => operation(prisma));
  const request = (code, email = '  ADMIN@example.test  ') => ({ headers: {}, body: { email, password, code } });
  const cookie = mock.fn();
  const code = generateSync({ secret });
  const missing = response();
  await login(request(), missing);
  assert.equal(missing.statusCode, 400);
  const usingUsername = response();
  await login(request(code, account.username), usingUsername);
  assert.equal(usingUsername.statusCode, 400);
  const unknownEmail = response();
  await login(request(code, 'other@example.test'), unknownEmail);
  assert.equal(unknownEmail.statusCode, 401);
  duplicate = true;
  const ambiguous = response();
  await login(request(code), ambiguous);
  assert.equal(ambiguous.statusCode, 401);
  assert.equal(ambiguous.body.error, unknownEmail.body.error);
  duplicate = false;
  const accepted = { ...response(), cookie };
  await login(request(code), accepted);
  assert.equal(accepted.statusCode, 200);
  assert.equal(accepted.body.user.username, account.username);
  assert.equal(prisma.adminAuditLog.create.mock.calls.at(-1).arguments[0].data.admin_username, account.username);
  assert.equal(accepted.body.token, undefined);
  assert.equal(cookie.mock.calls[0].arguments[2].httpOnly, true);
  assert.equal(prisma.loginSession.create.mock.callCount(), 1);

  const repeated = response();
  await login(request(code), repeated);
  assert.equal(repeated.statusCode, 401);
  assert.equal(prisma.loginSession.create.mock.callCount(), 1);
});

test('numeric answers are graded exactly at the required precision', () => {
  const grade = (selected, correct = '2.50') => calculateScore('ZERO_ONE', selected, [correct], numericQuestionType);
  assert.deepEqual(grade(['002.50']), { isCorrect: true, pointsEarned: 1, pointsPossible: 1 });
  for (const selected of [[], ['2.5'], ['2.500'], ['2.49'], ['2.50 mL'], ['2.50e0'], ['2.50', '2.50']]) {
    assert.deepEqual(grade(selected), { isCorrect: false, pointsEarned: 0, pointsPossible: 1 });
  }
  assert.equal(grade(['08'], '8').isCorrect, true);
  assert.equal(grade(['-0.0'], '0.0').isCorrect, true);
});

const numericFixture = {
  id: 'c0df0121-d159-4a16-b06c-298d5fac56a9',
  stem: 'A practice syringe holds 5 mL and is half full.',
  prompt: 'How much liquid is in the syringe?',
  options: [],
  content: { numeric: { unit: 'mL', decimalPlaces: 2 } },
  correct_answers: ['2.50'],
  rationale: 'Divide 5 by 2 and record the result to two decimal places.',
  client_need: 'PHARMACOLOGICAL_AND_PARENTERAL_THERAPIES',
  question_type: numericQuestionType,
  scoring_method: 'ZERO_ONE',
};

test('creating, importing, and editing numeric questions validate the entire answer format', async () => {
  prisma.$transaction.mock.mockImplementation(async (operation) => Array.isArray(operation)
    ? Promise.all(operation) : operation(prisma));
  prisma.question.findMany.mock.mockImplementation(async () => []);
  prisma.question.create.mock.mockImplementation(async ({ data }) => ({ id: numericFixture.id, ...data }));
  prisma.question.findUniqueOrThrow.mock.mockImplementation(async () => ({ ...numericFixture }));
  prisma.question.update.mock.mockImplementation(async ({ data }) => ({ ...numericFixture, ...data }));
  const user = { userId: 1, username: 'admin' };
  const body = {
    stem: numericFixture.stem,
    prompt: numericFixture.prompt,
    options: [],
    content: numericFixture.content,
    correctAnswers: ['2.50'],
    rationale: numericFixture.rationale,
    clientNeed: numericFixture.client_need,
    questionType: numericQuestionType,
    scoringMethod: 'ZERO_ONE',
  };
  const creation = response();
  await createQuestion({ user, body }, creation);
  assert.equal(creation.statusCode, 201);
  assert.deepEqual(creation.body.question.correct_answers, ['2.50']);
  const imported = response();
  await importQuestions({ user, body: { questions: [body] } }, imported);
  assert.equal(imported.statusCode, 201);
  assert.equal(imported.body.imported, 1);
  const invalid = response();
  await importQuestions({ user, body: { questions: [body, { ...body, correctAnswers: ['2.5'] }] } }, invalid);
  assert.equal(invalid.statusCode, 400);
  assert.match(invalid.body.error, /^Question 2: .*decimal places/);
  const edit = response();
  await updateQuestion({ user, params: { id: numericFixture.id }, body: { scoringMethod: 'PLUS_MINUS' } }, edit);
  assert.equal(edit.statusCode, 400);
  assert.match(edit.body.error, /zero\/one/);
  const validEdit = response();
  await updateQuestion({
    user, params: { id: numericFixture.id },
    body: { content: { numeric: { decimalPlaces: 1 } }, correctAnswers: ['2.5'] },
  }, validEdit);
  assert.equal(validEdit.statusCode, 200);
  assert.deepEqual(validEdit.body.question.correct_answers, ['2.5']);
  assert.equal(prisma.$transaction.mock.calls.at(-1).arguments[1].isolationLevel, 'Serializable');
});

test('rationale image URLs are derived from bucket keys', (context) => {
  const previous = process.env.AWS_MEDIA_BASE_URL;
  process.env.AWS_MEDIA_BASE_URL = 'https://media.example.test/previous/';
  context.after(() => {
    if (previous === undefined) delete process.env.AWS_MEDIA_BASE_URL;
    else process.env.AWS_MEDIA_BASE_URL = previous;
  });
  const key = 'questions/teaching images/c0df0121-d159-4a16-b06c-298d5fac56a9.webp';
  const rationale = JSON.stringify({
    format: 'nclex-rich-text-v1',
    doc: { type: 'doc', content: [
      { type: 'rationaleImage', attrs: { key, src: 'https://outside.example.test/image', alt: ' Reference image ', caption: 'Figure 1' } },
      { type: 'rationaleImage', attrs: { key: '../' + key, src: 'https://outside.example.test/image' } },
    ] },
  });
  const stored = rationaleForStorage(rationale);
  const [valid, invalid] = JSON.parse(stored).doc.content.map((node) => node.attrs);
  assert.deepEqual(valid, { key, alt: 'Reference image', caption: 'Figure 1' });
  assert.equal(invalid.key, '');
  assert.ok(!stored.includes('outside.example.test'));
  process.env.AWS_MEDIA_BASE_URL = 'https://media.example.test/current/';
  const [resolved, skipped] = JSON.parse(rationaleWithMedia(stored)).doc.content.map((node) => node.attrs);
  assert.equal(resolved.src, `https://media.example.test/current/${key.replace(' ', '%20')}`);
  assert.equal(skipped.src, '');
  assert.equal(rationaleWithMedia('A plain-text rationale'), 'A plain-text rationale');
});

test('numeric practice, test, and guest routes share scoring and reveal answers at the right time', async (context) => {
  const previous = process.env.AWS_MEDIA_BASE_URL;
  process.env.AWS_MEDIA_BASE_URL = 'https://media.example.test';
  context.after(() => {
    if (previous === undefined) delete process.env.AWS_MEDIA_BASE_URL;
    else process.env.AWS_MEDIA_BASE_URL = previous;
  });
  const key = 'question-images/c0df0121-d159-4a16-b06c-298d5fac56a9.png';
  const question = { ...numericFixture, rationale: JSON.stringify({
    format: 'nclex-rich-text-v1',
    doc: { type: 'doc', content: [{ type: 'rationaleImage', attrs: { key, alt: 'Reference image' } }] },
  }) };
  function assertRationaleImage(rationale) {
    assert.equal(JSON.parse(rationale).doc.content[0].attrs.src, `https://media.example.test/${key}`);
  }
  const sessionQuestion = { question_id: question.id, position: 1, question };
  const session = { id: 'test-session', mode: 'TEST', answers: [], session_questions: [sessionQuestion] };
  prisma.question.findMany.mock.mockImplementation(async ({ where }) => {
    assert.equal(where.question_type, numericQuestionType);
    return [question];
  });
  prisma.question.findFirst.mock.mockImplementation(async () => question);
  prisma.examSession.findFirst.mock.mockImplementation(async () => session);
  prisma.examSessionQuestion.findUnique.mock.mockImplementation(async () => sessionQuestion);
  prisma.userAnswer.upsert.mock.mockImplementation(async ({ create }) => {
    session.answers = [create];
    return create;
  });
  prisma.examSession.update.mock.mockImplementation(async ({ data }) => Object.assign(session, data));
  const body = { questionId: question.id, selected: ['2.50'] };
  const req = { user: { userId: 'student' }, params: { id: session.id }, body };

  const preview = response();
  await startPreview({ body: { questionType: numericQuestionType, questionCount: 1 } }, preview);
  assert.equal(preview.statusCode, 200);
  assert.deepEqual(preview.body.questions[0].content.numeric, { unit: 'mL', decimalPlaces: 2 });
  assert.equal(preview.body.questions[0].correctAnswers, undefined);
  assert.equal(preview.body.questions[0].rationale, undefined);
  const guest = response();
  await submitPreviewAnswer({ body: { ...body, selected: ['2.5'] } }, guest);
  assert.equal(guest.body.isCorrect, false);
  assert.deepEqual(guest.body.correctAnswers, ['2.50']);
  assertRationaleImage(guest.body.rationale);
  const invalidGuest = response();
  await submitPreviewAnswer({ body: { ...body, selected: ['2.50 mL'] } }, invalidGuest);
  assert.equal(invalidGuest.statusCode, 400);

  const testSubmission = response();
  await submitAnswer(req, testSubmission);
  assert.deepEqual(testSubmission.body.answer, { selected: ['2.50'], saved: true });
  const resumed = response();
  await getSession(req, resumed);
  assert.equal(resumed.body.session.questions[0].correctAnswers, undefined);
  assert.equal(resumed.body.session.questions[0].rationale, undefined);
  assert.deepEqual(resumed.body.session.questions[0].answer.selected, ['2.50']);
  const completed = response();
  await finalizeSession(req, completed);
  assert.equal(completed.body.session.score, 1);
  assert.equal(completed.body.session.maxScore, 1);
  assert.deepEqual(completed.body.session.questions[0].correctAnswers, ['2.50']);
  assertRationaleImage(completed.body.session.questions[0].rationale);

  session.mode = 'PRACTICE';
  session.is_completed = false;
  const practice = response();
  await submitAnswer(req, practice);
  assert.equal(practice.body.answer.isCorrect, true);
  assertRationaleImage(practice.body.answer.rationale);
});
