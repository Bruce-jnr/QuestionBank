const express = require('express');
const {
  getAvailability,
  startPreview,
  submitAnswer,
} = require('../controllers/guestQuestionController');
const { createRateLimiter } = require('../middleware/rateLimit');

const router = express.Router();
const startLimiter = createRateLimiter({
  maxAttempts: 30,
  message: 'Too many guest session starts. Please try again in 15 minutes.',
});
const answerLimiter = createRateLimiter({
  windowMs: 60 * 1000,
  maxAttempts: 120,
  message: 'Too many guest answers submitted. Please try again in a minute.',
});

router.get('/availability', getAvailability);
router.post('/start', startLimiter, startPreview);
router.post('/answer', answerLimiter, submitAnswer);

module.exports = router;
