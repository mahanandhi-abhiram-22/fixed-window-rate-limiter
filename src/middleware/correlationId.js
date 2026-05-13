const crypto = require('crypto');

function getOrCreateCorrelationId(req) {
  const header = req.header('X-Correlation-Id');
  if (typeof header === 'string' && header.trim().length > 0) return header.trim();
  return crypto.randomBytes(16).toString('hex');
}

function correlationIdMiddleware(req, res, next) {
  const cid = getOrCreateCorrelationId(req);
  req.correlationId = cid;
  res.setHeader('X-Correlation-Id', cid);
  next();
}

module.exports = { correlationIdMiddleware };

