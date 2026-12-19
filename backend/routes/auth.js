const express = require('express');
const { login, verifySession } = require('../controllers/authController');
const { createRateLimiter } = require('../middleware/rateLimit');
const { authenticateToken, requireSessionOrigin } = require('../middleware/auth');
const { logout } = require('../services/loginSessionService');
const { completePasswordReset, requestPasswordReset } = require('../services/passwordResetService');
const adminLoginRateLimit = createRateLimiter();

const router = express.Router();
router.use(requireSessionOrigin);
router.post('/login', adminLoginRateLimit, login);
router.post('/logout', logout('admin'));
router.post('/password-reset/request', createRateLimiter(), (req, res) => requestPasswordReset('admin', req, res));
router.post('/password-reset/complete', createRateLimiter(), (req, res) => completePasswordReset('admin', req, res));
router.get('/verify', authenticateToken, verifySession);

module.exports = router;

