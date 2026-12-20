const bcrypt = require('bcryptjs');
const { z } = require('zod');

const JWT_SECRET = process.env.JWT_SECRET;
if (!JWT_SECRET || JWT_SECRET.length < 32) {
  throw new Error('JWT_SECRET must be set in .env and contain at least 32 characters');
}
const loginPasswordSchema = z.string().min(1).refine((password) => Buffer.byteLength(password, 'utf8') <= 72);
const emailSchema = z.string().trim().email().max(255).transform((email) => email.toLowerCase());
const newPasswordSchema = z.string().min(8).refine(
  (password) => Buffer.byteLength(password, 'utf8') <= 72,
  'Passwords must be 72 bytes or fewer',
);
async function hashPassword(password) {
  const saltRounds = 10;
  return await bcrypt.hash(password, saltRounds);
}
async function comparePassword(password, hash) {
  return await bcrypt.compare(password, hash);
}

module.exports = {
  emailSchema,
  loginPasswordSchema,
  hashPassword,
  newPasswordSchema,
  comparePassword
};

