const express = require('express');
const {
  getPostComments, createComment, upvoteComment, getAllComments, updateCommentStatus, deleteComment,
} = require('../controllers/commentController');
const { authenticateToken } = require('../middleware/auth');
const { legacyJsonBody } = require('../middleware/jsonBody');
const { createRateLimiter } = require('../middleware/rateLimit');

const publicRouter = express.Router();
const adminRouter = express.Router();
const commentRateLimit = createRateLimiter({ message: 'Too many comment actions. Please try again in 15 minutes.' });

publicRouter.get(/^\/post\/(\d+)$/, getPostComments);
publicRouter.post('/', commentRateLimit, express.json({ limit: '16kb', inflate: false, type: '*/*' }), createComment);
publicRouter.post(/^\/(\d+)\/upvote$/, commentRateLimit, upvoteComment);

adminRouter.get('/', authenticateToken, getAllComments);
adminRouter.put(/^\/(\d+)\/status$/, authenticateToken, legacyJsonBody, updateCommentStatus);
adminRouter.delete(/^\/(\d+)$/, authenticateToken, deleteComment);

module.exports = { adminRouter, publicRouter };

