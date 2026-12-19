const DEFAULT_ORIGINS = [
  'http://localhost:5173',
  'http://127.0.0.1:5173',
];

function configuredOrigins(value = process.env.CORS_ORIGINS) {
  if (!value) return new Set(DEFAULT_ORIGINS);
  return new Set(value.split(',').map((origin) => origin.trim()).filter(Boolean));
}

function cors({ origins, railwayDomain = process.env.RAILWAY_PUBLIC_DOMAIN } = {}) {
  const allowedOrigins = configuredOrigins(origins);
  const railwayHost = railwayDomain?.trim().toLowerCase();
  const railwayOrigin = /^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.up\.railway\.app$/.test(railwayHost)
    ? 'https://' + railwayHost
    : null;

  return function corsMiddleware(req, res, next) {
    const origin = req.headers.origin;
    const isRailwayOrigin = origin === railwayOrigin && req.headers.host?.toLowerCase() === railwayHost;
    res.vary('Origin');

    if (origin && origin !== req.portalOrigin && !isRailwayOrigin && !allowedOrigins.has(origin)) {
      return res.status(403).json({ error: 'Origin is not allowed by CORS' });
    }

    if (origin) {
      res.setHeader('Access-Control-Allow-Origin', origin);
    }

    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PATCH, PUT, DELETE, OPTIONS');
    res.setHeader('Access-Control-Max-Age', '86400');

    if (req.method === 'OPTIONS') return res.sendStatus(204);
    return next();
  };
}

module.exports = { cors, configuredOrigins, DEFAULT_ORIGINS };
