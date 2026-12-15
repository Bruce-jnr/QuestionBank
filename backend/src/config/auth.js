const jwt = require('jsonwebtoken');
const bcrypt = require('bcryptjs');
const { z } = require('zod');

const JWT_SECRET = process.env.JWT_SECRET;
if (!JWT_SECRET || JWT_SECRET.length < 32) {
  throw new Error('JWT_SECRET must be set in .env and contain at least 32 characters');
}
const JWT_EXPIRES_IN = '24h';
const newPasswordSchema = z.string().min(8).refine(
  (password) => Buffer.byteLength(password, 'utf8') <= 72,
  'Passwords must be 72 bytes or fewer',
);
function generateToken(userId, username, sessionVersion) {
  return jwt.sign(
    { userId, username, role: 'admin', sessionVersion },
    JWT_SECRET,
    { expiresIn: JWT_EXPIRES_IN }
  );
}

function generateStudentToken(studentId, email, sessionVersion) {
  return jwt.sign(
    { userId: studentId, email, role: 'student', sessionVersion },
    JWT_SECRET,
    { expiresIn: JWT_EXPIRES_IN }
  );
}
function verifyToken(token) {
  try {
    return jwt.verify(token, JWT_SECRET, { algorithms: ['HS256'] });
  } catch (error) {
    return null;
  }
}
async function hashPassword(password) {
  const saltRounds = 10;
  return await bcrypt.hash(password, saltRounds);
}
async function comparePassword(password, hash) {
  return await bcrypt.compare(password, hash);
}

module.exports = {
  generateToken,
  generateStudentToken,
  verifyToken,
  hashPassword,
  newPasswordSchema,
  comparePassword
};

