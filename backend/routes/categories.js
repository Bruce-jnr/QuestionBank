const express = require('express');
const { getCategories, getAllCategories, getCategory, createCategory, updateCategory, deleteCategory } = require('../controllers/categoryController');
const { authenticateToken } = require('../middleware/auth');
const { legacyJsonBody: json } = require('../middleware/jsonBody');

const adminRouter = express.Router();
const publicRouter = express.Router();
const itemPath = /^\/(\d+)$/;
adminRouter.get('/', authenticateToken, getAllCategories);
adminRouter.post('/', authenticateToken, json, createCategory);
adminRouter.get(itemPath, authenticateToken, getCategory);
adminRouter.put(itemPath, authenticateToken, json, updateCategory);
adminRouter.patch(itemPath, authenticateToken, json, updateCategory);
adminRouter.delete(itemPath, authenticateToken, deleteCategory);
publicRouter.get('/', getCategories);

module.exports = { adminRouter, publicRouter };

