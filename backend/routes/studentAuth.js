const express = require('express');
const { loginStudent, verifyStudent } = require('../controllers/studentController');
const { finishGoogle, googleAvailability, startGoogle } = require('../controllers/studentGoogleController');
const { authenticateStudent, requireSessionOrigin } = require('../middleware/auth');
const { logout } = require('../services/loginSessionService');
const { createRateLimiter } = require('../middleware/rateLimit');
const { completePasswordReset, requestPasswordReset } = require('../services/passwordResetService');

const router = express.Router();
const studentLoginRateLimit = createRateLimiter();

router.use(requireSessionOrigin);
router.post('/login', studentLoginRateLimit, loginStudent);
router.post('/logout', logout('student'));
router.get('/google', googleAvailability);
router.get('/google/start', createRateLimiter({ maxAttempts: 30, message: 'Too many Google sign-in attempts. Try again in 15 minutes.' }), startGoogle);
router.get('/google/callback', finishGoogle);
router.post('/password-reset/request', createRateLimiter(), (req, res) => requestPasswordReset('student', req, res));
router.post('/password-reset/complete', createRateLimiter(), (req, res) => completePasswordReset('student', req, res));
router.get('/verify', authenticateStudent, verifyStudent);

module.exports = router;
