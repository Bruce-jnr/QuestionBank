const express = require('express');
const { getAdminProfile, updateAdminProfile, confirmAdminEmail } = require('../controllers/adminProfileController');
const { authenticateToken } = require('../middleware/auth');
const { createRateLimiter } = require('../middleware/rateLimit');

const router = express.Router();
router.get('/', authenticateToken, getAdminProfile);
router.put('/', authenticateToken, createRateLimiter({ message: 'Too many profile changes. Please try again later.' }), updateAdminProfile);
router.post('/confirm-email', authenticateToken, createRateLimiter({ message: 'Too many verification attempts. Please try again later.' }), confirmAdminEmail);

module.exports = router;
