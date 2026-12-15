const express = require('express');
const { getAdminProfile, updateAdminProfile, confirmAdminEmail } = require('../controllers/adminProfileController');
const { authenticateToken } = require('../middleware/auth');
const { createRateLimiter } = require('../middleware/rateLimit');

const router = express.Router();
router.use(authenticateToken);
router.get('/', getAdminProfile);
router.put('/', createRateLimiter({ message: 'Too many profile changes. Please try again later.' }), updateAdminProfile);
router.post('/confirm-email', createRateLimiter({ message: 'Too many verification attempts. Please try again later.' }), confirmAdminEmail);

module.exports = router;
