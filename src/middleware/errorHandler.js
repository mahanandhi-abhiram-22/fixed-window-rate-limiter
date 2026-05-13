const { RateLimiterError } = require('../errors/typedErrors');
const { config } = require('../config');
const { error: logError } = require('../logging/logger');

function errorHandler(err, req, res, _next) {
  const correlationId = req && req.correlationId ? req.correlationId : 'unknown';

  const statusCode = err && typeof err.statusCode === 'number' ? err.statusCode : 500;
  const code = err && typeof err.code === 'string' ? err.code : 'internal_error';

  if (config.logsEnabled) {
    logError('request_error', {
      correlationId,
      code,
      statusCode,
      msg: err && err.message ? err.message : String(err)
    });
  }

  // No uncaught exceptions; always respond with a safe JSON.
  res.status(statusCode).json({
    error: code,
    correlation_id: correlationId,
    ...(err && err.details ? { details: err.details } : {})
  });
}

module.exports = { errorHandler };

