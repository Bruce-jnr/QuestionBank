const { randomBytes, timingSafeEqual } = require('node:crypto');
const jwt = require('jsonwebtoken');
const { OAuth2Client } = require('google-auth-library');
const { z } = require('zod');
const prisma = require('../src/config/database');
const { generateStudentToken } = require('../src/config/auth');
const { publicStudent } = require('./studentController');

const google = new OAuth2Client();
const route = '/api/student/auth/google';
const stateCookie = 'nclex_google_state';
const sessionCookie = 'nclex_google_session';
const stateOptions = { audience: 'nclex-student-google-state', expiresIn: 600 };
const sessionOptions = { audience: 'nclex-student-google-claim', expiresIn: 120 };
const googleProfile = z.object({
  sub: z.string().min(1).max(255),
  email: z.string().trim().email().max(255).transform((value) => value.toLowerCase()),
  email_verified: z.literal(true),
  nonce: z.string(),
  name: z.string().optional(),
});

function configuration(req) {
  const clientId = process.env.GOOGLE_CLIENT_ID?.trim();
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET?.trim();
  let callback;
  try {
    callback = new URL(process.env.GOOGLE_REDIRECT_URI);
  } catch {
    return null;
  }
  const local = ['localhost', '127.0.0.1', 'student.localhost'].includes(callback.hostname);
  if (!clientId || !clientSecret || callback.pathname !== `${route}/callback`
    || callback.username || callback.password || callback.search || callback.hash
    || !(callback.protocol === 'https:' || (local && callback.protocol === 'http:'))
    || (req.portalOrigin ? req.portalOrigin !== callback.origin : req.get('host')?.toLowerCase() !== callback.host)) return null;
  return { clientId, clientSecret, callback, signIn: req.portalOrigin ? '/' : '/student-sign-in' };
}

function cookieOptions(config, path) {
  return { path, httpOnly: true, sameSite: 'lax', secure: config.callback.protocol === 'https:' };
}

function readCookie(req, name, audience) {
  const entry = req.headers.cookie?.split(';').map((part) => part.trim()).find((part) => part.startsWith(`${name}=`));
  if (!entry) return null;
  try {
    return jwt.verify(entry.slice(name.length + 1), process.env.JWT_SECRET, { audience, algorithms: ['HS256'] });
  } catch {
    return null;
  }
}

function setCookie(res, name, payload, options, path, config) {
  res.cookie(name, jwt.sign(payload, process.env.JWT_SECRET, { algorithm: 'HS256', ...options }), {
    ...cookieOptions(config, path), maxAge: options.expiresIn * 1000,
  });
}

function safeDestination(next, origin) {
  if (typeof next !== 'string' || next.length > 1024 || !next.startsWith('/') || next.startsWith('//') || next.includes('\\')) return '/student-area';
  const url = new URL(next, origin);
  const path = url.pathname.replace(/\/+$/, '').replace(/\.html$/, '');
  if (url.origin !== origin || !['/student-area', '/study-session'].includes(path)) return '/student-area';
  return path + url.search + url.hash;
}

function randomToken() {
  return randomBytes(32).toString('base64url');
}

function sameToken(expected, received) {
  if (typeof received !== 'string') return false;
  const a = Buffer.from(expected);
  const b = Buffer.from(received);
  return a.length === b.length && timingSafeEqual(a, b);
}

function googleAvailability(req, res) {
  res.set('Cache-Control', 'no-store').json({ available: Boolean(configuration(req)) });
}

async function startGoogle(req, res) {
  res.set('Cache-Control', 'no-store');
  const config = configuration(req);
  if (!config) return res.status(503).json({ error: 'Google sign-in is unavailable on this site' });

  const state = randomToken();
  const nonce = randomToken();
  const { codeVerifier, codeChallenge } = await google.generateCodeVerifierAsync();
  setCookie(res, stateCookie, { state, nonce, codeVerifier, next: safeDestination(req.query.next, config.callback.origin) }, stateOptions, `${route}/callback`, config);
  return res.redirect(303, google.generateAuthUrl({
    client_id: config.clientId,
    redirect_uri: config.callback.href,
    scope: ['openid', 'email', 'profile'],
    state,
    nonce,
    code_challenge: codeChallenge,
    code_challenge_method: 'S256',
    prompt: 'select_account',
  }));
}

async function findOrRegister(profile) {
  const where = { google_subject: profile.sub };
  const existing = await prisma.student.findUnique({ where });
  if (existing) return existing;
  try {
    return await prisma.student.create({ data: {
      google_subject: profile.sub,
      email: profile.email,
      full_name: Array.from(profile.name?.trim() || profile.email.split('@')[0]).slice(0, 255).join(''),
      status: 'PENDING',
      must_change_password: false,
    } });
  } catch (error) {
    if (error.code !== 'P2002') throw error;
    return prisma.student.findUnique({ where });
  }
}

async function finishGoogle(req, res) {
  res.set({ 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer' });
  const config = configuration(req);
  if (!config) return res.status(503).json({ error: 'Google sign-in is unavailable on this site' });

  const flow = readCookie(req, stateCookie, stateOptions.audience);
  res.clearCookie(stateCookie, cookieOptions(config, `${route}/callback`));
  res.clearCookie(sessionCookie, cookieOptions(config, `${route}/claim`));
  const goBack = (status) => {
    const params = new URLSearchParams({ google: status });
    if (flow?.next && flow.next !== '/student-area') params.set('next', flow.next);
    return res.redirect(303, `${config.signIn}?${params}`);
  };
  if (!flow || !sameToken(flow.state, req.query.state)) return goBack('expired');
  if (req.query.error) return goBack('cancelled');
  if (typeof req.query.code !== 'string' || !req.query.code) return goBack('expired');

  try {
    const client = new OAuth2Client(config.clientId, config.clientSecret, config.callback.href);
    const { tokens } = await client.getToken({ code: req.query.code, codeVerifier: flow.codeVerifier });
    const ticket = await google.verifyIdToken({ idToken: tokens.id_token, audience: config.clientId });
    const profile = googleProfile.safeParse(ticket.getPayload());
    if (!profile.success || !sameToken(flow.nonce, profile.data.nonce)) return goBack('failed');

    const student = await findOrRegister(profile.data);
    if (!student) return goBack('existing');
    if (student.status !== 'ACTIVE') return goBack(student.status.toLowerCase());
    setCookie(res, sessionCookie, { studentId: student.id, version: student.session_version, next: flow.next }, sessionOptions, `${route}/claim`, config);
    return goBack('complete');
  } catch (error) {
    console.error('Google student sign-in failed:', error.code || error.name);
    return goBack('failed');
  }
}

async function claimGoogleSession(req, res) {
  res.set('Cache-Control', 'no-store');
  const config = configuration(req);
  if (!config || req.get('origin') !== config.callback.origin) return res.status(403).json({ error: 'Google sign-in is unavailable on this site' });
  const session = readCookie(req, sessionCookie, sessionOptions.audience);
  res.clearCookie(sessionCookie, cookieOptions(config, `${route}/claim`));
  if (!session) return res.status(401).json({ error: 'Your Google sign-in expired. Try again.' });
  const student = await prisma.student.findUnique({ where: { id: session.studentId } });
  if (!student?.google_subject || student.status !== 'ACTIVE' || student.session_version !== session.version) {
    return res.status(403).json({ error: 'Your student account is unavailable. Try signing in again.' });
  }
  return res.json({
    token: generateStudentToken(student.id, student.email, student.session_version),
    student: publicStudent(student),
    next: safeDestination(session.next, config.callback.origin),
  });
}

module.exports = { claimGoogleSession, finishGoogle, googleAvailability, startGoogle };
