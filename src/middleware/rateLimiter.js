const { resolveTier, validateAndResolveUserId } = require('../validators/rateLimitInputValidator');
const { config } = require('../config');
const { metrics } = require('../metrics/metrics');
const { ValidationError } = require('../errors/typedErrors');

function setRouteEndpointType(req, endpointType) {
  req.__rateLimitRouteMeta = { endpointType };
}

function createRateLimiter(store) {
  return async function rateLimiter(req, res, next) {
    const meta = req.__rateLimitRouteMeta;
    const endpointType = (meta && meta.endpointType) ? meta.endpointType : 'read';

    const tierHeader = req.header('X-User-Tier');
    const tier = resolveTier(tierHeader);

    const userIdHeader = req.header('X-User-Id');
    const safeUserId = validateAndResolveUserId(userIdHeader);

    // Header length protection. If value is too large, treat as anonymous.
    // validateAndResolveUserId already covers maxHeaderLength.

    try {
      const result = await store.checkAndIncrement({ userId: safeUserId, tier, endpointType });

      if (!result.allowed) {
        return res.status(429).json({
          error: 'rate_limit_exceeded',
          limit: result.limit,
          window_seconds: result.windowSeconds,
          retry_after_seconds: result.retryAfterSeconds
        });
      }

      // Keep metrics consistent.
      if (metrics && metrics.isEnabled && metrics.isEnabled()) metrics.incCounter('allowed', 1);
      return next();
    } catch (e) {
      // Never throw uncaught. Central error handler will format response.
      if (e instanceof ValidationError) return next(e);
      return next(e);
    }
  };
}

module.exports = {
  setRouteEndpointType,
  createRateLimiter
};


