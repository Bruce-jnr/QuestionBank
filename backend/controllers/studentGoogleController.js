const { logError } = require('../utils/logError');
const { randomBytes, timingSafeEqual } = require('node:crypto');
const jwt = require('jsonwebtoken');
const { OAuth2Client } = require('google-auth-library');
const { z } = require('zod');
const prisma = require('../src/config/database');
const { createLoginSession, setLoginCookie } = require('../services/loginSessionService');

const google = new OAuth2Client();
const route = '/api/student/auth/google';
const stateOptions = { audience: 'nclex-student-google-state', expiresIn: 600 };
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

function stateCookie(config) {
  const secure = config.callback.protocol === 'https:';
  return {
    name: secure ? '__Host-nclex_google_state' : 'nclex_google_state',
    options: { path: '/', httpOnly: true, sameSite: 'lax', secure },
  };
}

function readCookie(req, name, audience) {
  const entries = req.headers.cookie?.split(';').map((part) => part.trim())
    .filter((part) => part.startsWith(`${name}=`));
  if (entries?.length !== 1) return null;
  try {
    return jwt.verify(entries[0].slice(name.length + 1), process.env.JWT_SECRET, { audience, algorithms: ['HS256'] });
  } catch {
    return null;
  }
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
  const cookie = stateCookie(config);
  const flow = { state, nonce, codeVerifier, next: safeDestination(req.query.next, config.callback.origin) };
  res.cookie(cookie.name, jwt.sign(flow, process.env.JWT_SECRET, { algorithm: 'HS256', ...stateOptions }), {
    ...cookie.options, maxAge: stateOptions.expiresIn * 1000,
  });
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

  const cookie = stateCookie(config);
  const flow = readCookie(req, cookie.name, stateOptions.audience);
  res.clearCookie(cookie.name, cookie.options);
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
    const token = await prisma.$transaction((tx) => createLoginSession(tx, 'student', student, req));
    setLoginCookie(res, 'student', token);
    return goBack('complete');
  } catch (error) {
    logError('Google student sign-in failed:', error, req);
    return goBack('failed');
  }
}

module.exports = { finishGoogle, googleAvailability, startGoogle };
