const express = require('express');

const jsonBody = express.json({ limit: '2mb', inflate: false });
const legacyJsonBody = express.json({ limit: '2mb', inflate: false, type: '*/*' });

module.exports = { jsonBody, legacyJsonBody };
