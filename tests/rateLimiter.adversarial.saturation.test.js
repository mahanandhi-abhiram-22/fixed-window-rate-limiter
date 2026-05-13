const express = require('express');
const request = require('supertest');
const { InMemoryRateLimitStore } = require('../src/services/InMemoryRateLimitStore');
const { registerAiRoutes } = require('../src/routes/aiRoutes');
const { registerReadRoutes } = require('../src/routes/readRoutes');

function buildApp(store) {
  const app = express();
  app.use(express.json());
  const router = express.Router();
  registerAiRoutes(router, store);
  registerReadRoutes(router, store);
  app.use(router);
  return app;
}

describe('Rate limiter adversarial verification - heavy burst saturation', () => {
  test('100 concurrent requests for same key never exceed fixed-window limit (free/ai=5)', async () => {
    const store = new InMemoryRateLimitStore({ cleanupEveryNUpdates: 1 });
    const app = buildApp(store);

    try {
      const userId = 'burst-user';
      const tier = 'free';
      const endpoint = '/ai/generate';

      const burst = 100;
      const promises = [];

      for (let i = 0; i < burst; i += 1) {
        promises.push(
          request(app)
            .post(endpoint)
            .set('X-User-Tier', tier)
            .set('X-User-Id', userId)
        );
      }

      const results = await Promise.all(promises);

      const ok = results.filter(r => r.status === 200);
      const rejected = results.filter(r => r.status === 429);

      expect(ok.length).toBe(5);
      expect(rejected.length).toBe(burst - 5);

      // Basic safety invariants for rejected responses.
      for (const r of rejected) {
        expect(r.body).toBeTruthy();
        expect(r.body.error).toBe('rate_limit_exceeded');
        expect(r.body.limit).toBe(5);
        expect(r.body.window_seconds).toBe(60);
        expect(typeof r.body.retry_after_seconds).toBe('number');
        expect(r.body.retry_after_seconds).toBeGreaterThanOrEqual(0);
      }
    } finally {
      store.stop();
    }
  });
});

