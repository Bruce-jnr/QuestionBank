const express = require('express');
const { getPosts, getPost, createPost, updatePost, deletePost } = require('../controllers/postController');
const { authenticateToken } = require('../middleware/auth');
const { legacyJsonBody: json } = require('../middleware/jsonBody');

const router = express.Router();
const itemPath = /^\/(\d+)$/;
router.get('/', authenticateToken, getPosts);
router.post('/', authenticateToken, json, createPost);
router.get(itemPath, authenticateToken, getPost);
router.put(itemPath, authenticateToken, json, updatePost);
router.patch(itemPath, authenticateToken, json, updatePost);
router.delete(itemPath, authenticateToken, deletePost);

module.exports = router;

