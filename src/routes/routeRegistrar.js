const { createRateLimiter, setRouteEndpointType } = require('../middleware/rateLimiter');

function registerRateLimitedRoute(app, args) {
  const { method, path, endpointType, handler, store } = args;

  const setMeta = (req, _res, next) => {
    // Keep metadata on request; middleware validates/sanitizes headers defensively.
    setRouteEndpointType(req, endpointType);
    next();
  };

  const limiter = createRateLimiter(store);

  if (method === 'get') {
    app.get(path, setMeta, limiter, handler);
    return;
  }

  app.post(path, setMeta, limiter, handler);
}

module.exports = {
  registerRateLimitedRoute
};


