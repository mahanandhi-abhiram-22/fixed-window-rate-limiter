const { registerRateLimitedRoute } = require('./routeRegistrar');

function registerReadRoutes(router, store) {
  registerRateLimitedRoute(router, {
    method: 'get',
    path: '/data/list',
    endpointType: 'read',
    store,
    handler: (_req, res) => {
      res.json({ ok: true });
    }
  });

  registerRateLimitedRoute(router, {
    method: 'get',
    path: '/data/export',
    endpointType: 'read',
    store,
    handler: (_req, res) => {
      res.json({ ok: true });
    }
  });
}

module.exports = { registerReadRoutes };


