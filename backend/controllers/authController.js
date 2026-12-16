const Admin = require('../models/Admin');
const { generateToken, comparePassword } = require('../src/config/auth');
const prisma = require('../src/config/database');
const { recordAdminEvent } = require('../services/adminAuditService');
async function login(req, res) {
  try {
        const { username, password } = req.body || {};
        if (!username || !password) {
          return res.status(400).json({ error: 'Username and password are required' });
        }
        const user = await Admin.findByUsername(username);

        if (!user) {
          return res.status(401).json({ error: 'Invalid username or password' });
        }
        const isPasswordValid = await comparePassword(password, user.password);
        if (!isPasswordValid) {
          return res.status(401).json({ error: 'Invalid username or password' });
        }
        const token = generateToken(user.id, user.username, user.session_version);
        await recordAdminEvent(prisma, { userId: user.id, username: user.username }, { action: 'signed_in', resource: 'account' });
        return res.json({
          success: true,
          token,
          user: {
            id: user.id,
            username: user.username
          }
        });
  } catch (error) {
    console.error('Login error:', error);
    return res.status(500).json({ error: 'Internal server error' });
  }
}
function verifyToken(req, res) {
  return res.json({ valid: true, user: req.user });
}

module.exports = {
  login,
  verifyToken
};

