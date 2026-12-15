const express = require('express');

const jsonBody = express.json({ limit: '2mb' });
const legacyJsonBody = express.json({ limit: '2mb', type: '*/*' });

module.exports = { jsonBody, legacyJsonBody };
