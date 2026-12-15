const express = require('express');
const { getSettings, updateSettings } = require('../controllers/settingController');
const { authenticateToken } = require('../middleware/auth');
const { legacyJsonBody } = require('../middleware/jsonBody');

const router = express.Router();
router.get('/', authenticateToken, getSettings);
router.put('/', authenticateToken, legacyJsonBody, updateSettings);

module.exports = router;

