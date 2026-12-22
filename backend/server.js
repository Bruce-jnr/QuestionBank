"use strict";

const { randomUUID } = require('node:crypto');
const { logError } = require('./utils/logError');
const fs = require('fs');
const path = require('path');
const express = require('express');

require('dotenv').config({ path: path.resolve(__dirname, '../.env') });
const portalDomain = process.env.VITE_PORTAL_DOMAIN;
require('dotenv').config({ path: path.resolve(__dirname, '.env'), override: true });

const { mountExpressRoutes } = require('./routes/express');
const { cors } = require('./middleware/cors');
const { routePortals } = require('./middleware/portals');
const { securityHeaders } = require('./middleware/securityHeaders');
const prisma = require('./src/config/database');

const app = express();
const port = process.env.PORT || 3000;
const frontendDir = path.resolve(__dirname, '../frontend/dist');
const frontendIndex = path.join(frontendDir, 'index.html');
const uploadsDir = path.resolve(__dirname, 'public/uploads');

app.disable('x-powered-by');
app.use((req, res, next) => {
  req.id = randomUUID();
  res.setHeader('X-Request-Id', req.id);
  next();
});
if (process.env.TRUST_PROXY === 'loopback') app.set('trust proxy', 'loopback');
app.use(securityHeaders);
app.use(routePortals(portalDomain, { development: process.env.NODE_ENV !== 'production' }));
app.use(cors());

mountExpressRoutes(app);

app.use('/uploads', express.static(uploadsDir), (_req, res) => {
  res.set('Cache-Control', 'no-store').sendStatus(404);
});
app.use(express.static(frontendDir));

app.use('/api', (req, res) => {
  res.status(404).json({ error: 'API route not found' });
});

app.use((req, res) => {
  if ((req.method === 'GET' || req.method === 'HEAD') && fs.existsSync(frontendIndex)) {
    return res.sendFile(frontendIndex);
  }
  return res.status(404).send('Not found');
});

app.use((error, req, res, next) => {
  if (res.headersSent) return next(error);
  if (error.type === 'entity.parse.failed') return res.status(400).json({ error: 'Invalid JSON in request body' });
  if (error.type === 'entity.too.large') return res.status(413).json({ error: 'Request body is too large' });
  if (error.type === 'encoding.unsupported') return res.status(415).json({ error: 'Unsupported request encoding' });
  if (error instanceof URIError && error.status === 400) return res.status(400).json({ error: 'Invalid request path' });
  logError('Server error:', error, req);
  return res.status(500).json({ error: 'Internal server error' });
});

async function startServer() {
  try {
    await prisma.$connect();
    await prisma.$queryRaw`SELECT 1`;
    console.log('Database connected successfully.');

    app.listen({ port: Number(port), host: process.env.HOST }, () => {
      console.log(`Server running at http://localhost:${port}`);
    });
  } catch (error) {
    logError('Database connection failed:', error);
    await prisma.$disconnect().catch(() => {});
    process.exit(1);
  }
}

async function shutdown(signal) {
  console.log(`${signal} received. Closing database connection.`);
  await prisma.$disconnect();
  process.exit(0);
}

process.once('SIGINT', () => shutdown('SIGINT'));
process.once('SIGTERM', () => shutdown('SIGTERM'));

startServer();
