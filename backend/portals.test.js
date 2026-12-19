const assert = require('node:assert/strict');
const { request } = require('node:http');
const { after, before, test } = require('node:test');
const express = require('express');
const { cors } = require('./middleware/cors');
const { routePortals } = require('./middleware/portals');

const railwayHost = 'preview-production.up.railway.app';
let server;
let previewServer;

function startServer(domain) {
  const app = express();
  app.use(routePortals(domain));
  app.use(cors({ origins: 'https://other.example.com', railwayDomain: railwayHost }));
  app.get('/assets/app.js', (_req, res) => res.type('js').send(''));
  app.get('/assets/app.css', (_req, res) => res.type('css').send(''));
  app.use((_req, res) => res.sendStatus(200));
  return new Promise((resolve, reject) => {
    const listener = app.listen(0, '127.0.0.1', () => resolve(listener));
    listener.once('error', reject);
  });
}

before(async () => {
  server = await startServer('example.com');
  previewServer = await startServer('');
});
after(() => {
  server?.close();
  previewServer?.close();
});

function get(host, path, { method = 'GET', origin, instance = server, includeHeaders = false } = {}) {
  return new Promise((resolve, reject) => {
    const outgoing = request({
      hostname: '127.0.0.1',
      port: instance.address().port,
      headers: { Host: host, ...(origin ? { Origin: origin } : {}) },
      method,
      path,
    }, (response) => {
      response.resume();
      resolve({
        status: response.statusCode,
        location: response.headers.location,
        ...(includeHeaders ? { headers: response.headers } : {}),
      });
    });
    outgoing.on('error', reject);
    outgoing.end();
  });
}

test('legacy portal pages redirect to their hostname and keep query parameters', async () => {
  for (const [host, path, location] of [
    ['www.example.com', '/admin.html', 'https://admin.example.com/'],
    ['example.com', '/dashboard/', 'https://admin.example.com/dashboard'],
    ['example.com', '/student-area?view=flashcards', 'https://student.example.com/student-area?view=flashcards'],
    ['example.com', '/study-session?id=one%2Ftwo', 'https://student.example.com/study-session?id=one%2Ftwo'],
    ['example.com', '/student-sign-in?next=%2Fstudent-area', 'https://student.example.com/?next=%2Fstudent-area'],
    ['student.example.com', '/student-sign-in', 'https://student.example.com/'],
    ['student.example.com', '/question-bank?next=%2Fstudent-area', 'https://student.example.com/?next=%2Fstudent-area'],
    ['admin.example.com', '/blog', 'https://example.com/blog'],
    ['student.example.com', '/pricing', 'https://example.com/pricing'],
  ]) {
    assert.deepEqual(await get(host, path), { status: 302, location });
  }
});

test('portal pages and API namespaces stay on their designated host', async () => {
  for (const [host, path, expected] of [
    ['example.com', '/question-bank', 200],
    ['admin.example.com', '/', 200],
    ['admin.example.com', '/dashboard', 200],
    ['student.example.com', '/', 200],
    ['student.example.com', '/study-session?id=test', 200],
    ['student.example.com', '/images/logo.png', 200],
    ['admin.example.com', '/assets/app.js', 200],
    ['example.com', '/uploads/cover.jpg', 200],
    ['unconfigured.example.com', '/', 404],
    ['example.com', '/api/public/question-preview/availability', 200],
    ['example.com', '/api/auth/login', 404],
    ['example.com', '/uploads/%2e%2e/api/posts', 404],
    ['example.com', '/api/student/auth/login', 404],
    ['admin.example.com', '/api/auth/login', 200],
    ['admin.example.com', '/api/admin/flashcards/decks', 200],
    ['admin.example.com', '/api/exam-sessions/history', 404],
    ['student.example.com', '/api/student/flashcards/decks', 200],
    ['student.example.com', '/api/exam-sessions/history', 200],
    ['student.example.com', '/api/public/study-guide', 200],
    ['student.example.com', '/api/questions', 404],
  ]) {
    assert.equal((await get(host, path)).status, expected, `${host}${path}`);
  }
});

test('same-origin submissions work and unlisted cross-origin requests are rejected', async () => {
  const host = 'student.example.com';
  const endpoint = '/api/student/auth/login';
  assert.equal((await get(host, endpoint, { method: 'POST', origin: 'https://student.example.com' })).status, 200);
  assert.equal((await get(host, endpoint, { method: 'POST', origin: 'https://other.example.com' })).status, 200);
  assert.equal((await get(host, endpoint, { method: 'POST', origin: 'https://example.com' })).status, 403);
});

test('local redirects preserve the development server port', () => {
  const middleware = routePortals('localhost', { development: true });
  const headers = {};
  const response = { setHeader: (name, value) => { headers[name] = value; }, end() {} };
  middleware({ headers: { host: 'localhost:5173' }, url: '/admin', method: 'GET' }, response, assert.fail);
  assert.equal(response.statusCode, 302);
  assert.equal(headers.Location, 'http://admin.localhost:5173/');
});

test('Railway preview serves assets and APIs for its own HTTPS origin', async () => {
  const origin = `https://${railwayHost}`;
  const preview = { instance: previewServer, includeHeaders: true };
  for (const [path, type] of [['/assets/app.js', /javascript/], ['/assets/app.css', /text\/css/]]) {
    const response = await get(railwayHost, path, { ...preview, origin });
    assert.equal(response.status, 200);
    assert.match(response.headers['content-type'], type);
    assert.equal(response.headers['access-control-allow-origin'], origin);
    assert.equal(response.headers.vary, 'Origin');
  }
  const endpoint = '/api/public/contact';
  assert.equal((await get(railwayHost, endpoint, { ...preview, method: 'POST', origin })).status, 200);
  assert.equal((await get(railwayHost, endpoint, { ...preview, method: 'POST', origin: 'https://other.example.com' })).status, 200);
  assert.equal((await get(railwayHost, endpoint, { ...preview, method: 'POST', origin: 'https://different.up.railway.app' })).status, 403);
  assert.equal((await get('different.up.railway.app', endpoint, { ...preview, method: 'POST', origin })).status, 403);
  assert.equal((await get(railwayHost, endpoint, { origin })).status, 404);
});
