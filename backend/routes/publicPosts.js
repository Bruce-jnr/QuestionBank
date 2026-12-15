const express = require('express');
const { getPublishedPosts, getPostBySlug, getPostById } = require('../controllers/publicPostController');

const router = express.Router();
router.get('/', getPublishedPosts);
router.get('/slug/:slug', getPostBySlug);
router.get(/^\/(\d+)$/, getPostById);

module.exports = router;

