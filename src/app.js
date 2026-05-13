const express = require('express');
const { InMemoryRateLimitStore } = require('./services/InMemoryRateLimitStore');
const { registerAiRoutes } = require('./routes/aiRoutes');
const { registerReadRoutes } = require('./routes/readRoutes');
const { correlationIdMiddleware } = require('./middleware/correlationId');
const { errorHandler } = require('./middleware/errorHandler');
const { metrics } = require('./metrics/metrics');

function createApp() {
  const app = express();
  app.use(express.json());
  app.use(correlationIdMiddleware);

  const store = new InMemoryRateLimitStore();

  const router = express.Router();



  registerAiRoutes(router, store);
  registerReadRoutes(router, store);

  // Operational endpoints (kept in app-level router)
  router.get('/health', (_req, res) => {
    res.json({ ok: true });
  });

  router.get('/limiter/stats', (_req, res) => {
    res.json({ ok: true, metrics: metrics.snapshot() });
  });

  router.get('/metrics', (_req, res) => {
    res.json(metrics.snapshot());
  });

  app.use(router);

  // Centralized error handler
  app.use(errorHandler);

  return { app, store };
}

module.exports = { createApp };



