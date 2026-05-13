const { registerRateLimitedRoute } = require('./routeRegistrar');

function registerAiRoutes(router, store) {
  registerRateLimitedRoute(router, {
    method: 'post',
    path: '/ai/generate',
    endpointType: 'ai',
    store,
    handler: (_req, res) => {
      res.json({ ok: true });
    }
  });

  registerRateLimitedRoute(router, {
    method: 'post',
    path: '/ai/summarise',
    endpointType: 'ai',
    store,
    handler: (_req, res) => {
      res.json({ ok: true });
    }
  });
}

module.exports = { registerAiRoutes };


