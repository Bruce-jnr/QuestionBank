const test = require('node:test');
const assert = require('node:assert/strict');
const { once } = require('node:events');
const express = require('express');
const { OAuth2Client } = require('google-auth-library');

process.env.JWT_SECRET = 'test-secret-only-for-google-student-approval';
process.env.GOOGLE_CLIENT_ID = 'test-client.apps.googleusercontent.com';
process.env.GOOGLE_CLIENT_SECRET = 'fixture-secret';

const id = 'fb7c69b3-08df-4e4e-8ff2-838863637ccd';
const existingId = '63eef78b-f24a-4de2-a945-d573acb41b04';
const records = [
  {
    id: existingId,
    email: 'legacy@example.test',
    status: 'ACTIVE',
    google_subject: null,
  },
];
const audit = [];
let created = 0;
let nonce;
let tokenExchanges = 0;
let claimProfile = {
  sub: 'google-student-1',
  email: 'student@example.test',
  email_verified: true,
  name: 'Student Example',
};
const database = {
  student: {
    async findUnique({ where }) {
      const [key, value] = Object.entries(where)[0];
      return records.find((student) => student[key] === value) || null;
    },
    async create({ data }) {
      if (
        records.some(
          (student) =>
            student.email === data.email ||
            student.google_subject === data.google_subject,
        )
      ) {
        throw Object.assign(new Error('Duplicate student'), { code: 'P2002' });
      }
      const student = { ...data, id, session_version: 0, access_tier: 'FREE' };
      records.push(student);
      created += 1;
      return student;
    },
    async updateMany({ where, data }) {
      assert.deepEqual(where.google_subject, { not: null });
      const student = records.find(
        (value) =>
          value.id === where.id &&
          value.status === where.status &&
          value.google_subject,
      );
      if (!student) return { count: 0 };
      Object.assign(student, data);
      return { count: 1 };
    },
  },
  admin: { findUnique: async () => ({ session_version: 0 }) },
  adminAuditLog: { create: async ({ data }) => audit.push(data) },
  $transaction: (action) => action(database),
};
const dbModule = require.resolve('./src/config/database');
require.cache[dbModule] = { id: dbModule, loaded: true, exports: database };

const {
  generateToken,
  generateStudentToken,
  verifyToken,
} = require('./src/config/auth');
const { mountExpressRoutes } = require('./routes/express');

test('Google sign-up requires a verified identity and admin approval before issuing a student session', async (context) => {
  context.mock.method(OAuth2Client.prototype, 'getToken', async (options) => {
    tokenExchanges += 1;
    assert.equal(options.code, 'provider-code');
    assert.ok(options.codeVerifier.length >= 43);
    return { tokens: { id_token: 'identity-token' } };
  });
  context.mock.method(
    OAuth2Client.prototype,
    'verifyIdToken',
    async (options) => {
      assert.equal(options.audience, process.env.GOOGLE_CLIENT_ID);
      assert.equal(options.idToken, 'identity-token');
      return { getPayload: () => ({ nonce, ...claimProfile }) };
    },
  );

  const app = express();
  mountExpressRoutes(app);
  const server = app.listen(0, '127.0.0.1');
  context.after(() => new Promise((resolve) => server.close(resolve)));
  await once(server, 'listening');
  const origin = 'http://127.0.0.1:' + server.address().port;
  const google = origin + '/api/student/auth/google';
  process.env.GOOGLE_REDIRECT_URI = google + '/callback';
  const adminToken = generateToken(1, 'admin', 0);
  const next = '/study-session?id=example#question';
  const studentApi = origin + '/api/students/' + id;
  const sessionApi = origin + '/api/student/auth/verify';

  function post(url, body, headers = {}) {
    return fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...headers },
      body: JSON.stringify(body),
    });
  }

  async function start(destination = next) {
    const response = await fetch(
      google + '/start?' + new URLSearchParams({ next: destination }),
      { redirect: 'manual' },
    );
    assert.equal(response.status, 303);
    assert.equal(response.headers.get('cache-control'), 'no-store');
    const target = new URL(response.headers.get('location'));
    assert.equal(target.origin, 'https://accounts.google.com');
    assert.equal(
      target.searchParams.get('redirect_uri'),
      process.env.GOOGLE_REDIRECT_URI,
    );
    assert.equal(target.searchParams.get('code_challenge_method'), 'S256');
    assert.equal(target.searchParams.get('scope'), 'openid email profile');
    nonce = target.searchParams.get('nonce');
    const cookie = response.headers.get('set-cookie');
    assert.match(cookie, /HttpOnly; SameSite=Lax/);
    return {
      cookie: cookie.split(';')[0],
      state: target.searchParams.get('state'),
    };
  }

  async function finish(flow, state = flow.state) {
    const response = await fetch(
      google +
        '/callback?' +
        new URLSearchParams({ state, code: 'provider-code' }),
      {
        redirect: 'manual',
        headers: { Cookie: flow.cookie },
      },
    );
    assert.equal(response.status, 303);
    assert.equal(response.headers.get('referrer-policy'), 'no-referrer');
    const target = new URL(response.headers.get('location'), origin);
    assert.equal(target.pathname, '/student-sign-in');
    const cookies = response.headers.getSetCookie();
    const session = cookies.find((cookie) =>
      /^nclex_google_session=.+; Max-Age=120;/.test(cookie),
    );
    return { target, session: session?.split(';')[0] };
  }

  const broken = await finish(await start(), 'incorrect-state');
  assert.equal(broken.target.searchParams.get('google'), 'expired');
  assert.equal(tokenExchanges, 0);
  claimProfile.email_verified = false;
  assert.equal(
    (await finish(await start())).target.searchParams.get('google'),
    'failed',
  );
  claimProfile.email_verified = true;
  claimProfile.email = 'legacy@example.test';
  assert.equal(
    (await finish(await start())).target.searchParams.get('google'),
    'existing',
  );
  assert.equal(records[0].google_subject, null);

  claimProfile.email = 'student@example.test';
  const pending = await finish(await start());
  assert.equal(pending.target.searchParams.get('google'), 'pending');
  assert.equal(pending.session, undefined);
  assert.equal(
    (await finish(await start())).target.searchParams.get('google'),
    'pending',
  );
  assert.equal(created, 1);
  const spoofedSession = generateStudentToken(id, claimProfile.email, 0);
  const verify = () =>
    fetch(sessionApi, {
      headers: { Authorization: 'Bearer ' + spoofedSession },
    });
  assert.equal((await verify()).status, 403);
  assert.equal(
    (await post(studentApi + '/approval', { decision: 'approve' })).status,
    401,
  );
  assert.equal(
    (
      await post(
        origin + '/api/students',
        {},
        { Authorization: 'Bearer ' + adminToken },
      )
    ).status,
    404,
  );

  const review = (decision) =>
    post(
      studentApi + '/approval',
      { decision },
      { Authorization: 'Bearer ' + adminToken },
    );
  assert.equal((await review('approve')).status, 200);
  assert.equal((await review('reject')).status, 409);
  assert.equal(audit.length, 1);
  assert.equal(audit[0].action, 'approved');
  assert.equal(audit[0].target_id, id);

  const approved = await finish(await start());
  assert.equal(approved.target.searchParams.get('google'), 'complete');
  assert.equal(approved.target.searchParams.get('next'), next);
  assert.ok(approved.session);
  assert(!approved.target.searchParams.has('token'));
  const claim = (session = approved.session, claimOrigin = origin) =>
    post(google + '/claim', {}, { Origin: claimOrigin, Cookie: session });
  assert.equal(
    (await claim(approved.session, 'https://unrelated.example.test')).status,
    403,
  );

  const loggedIn = await claim();
  assert.equal(loggedIn.status, 200);
  assert.match(loggedIn.headers.get('set-cookie'), /nclex_google_session=;/);
  const result = await loggedIn.json();
  assert.equal(verifyToken(result.token).userId, id);
  assert.equal(result.next, next);
  assert.equal(result.student.signInMethod, 'google');
  assert.equal(result.student.google_subject, undefined);
  assert.equal((await verify()).status, 200);
  assert.equal(
    (
      await post(origin + '/api/student/auth/login', {
        email: 'student@example.test',
        password: 'test',
      })
    ).status,
    401,
  );

  const badNext = await finish(await start('https://unrelated.example.test/'));
  assert.equal(badNext.target.searchParams.get('next'), null);
  assert.equal(
    (await (await claim(badNext.session)).json()).next,
    '/student-area',
  );

  records.find((student) => student.id === id).status = 'DISABLED';
  assert.equal((await claim()).status, 403);
  assert.equal(
    (await finish(await start())).target.searchParams.get('google'),
    'disabled',
  );
  records.find((student) => student.id === id).status = 'PENDING';
  assert.equal((await review('reject')).status, 200);
  assert.equal(
    (await finish(await start())).target.searchParams.get('google'),
    'rejected',
  );
  assert.equal(audit.at(-1).action, 'rejected');
});
