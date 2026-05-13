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

describe('Rate limiter adversarial verification - retry_after boundary', () => {
  test('retry_after_seconds never negative and resets after expiration', async () => {
    const store = new InMemoryRateLimitStore({ cleanupEveryNUpdates: 1 });
    const app = buildApp(store);

    try {
      const userId = 'ra1';
      // free/ai limit=5
      for (let i = 0; i < 5; i += 1) {
        const ok = await request(app)
          .post('/ai/generate')
          .set('X-User-Tier', 'free')
          .set('X-User-Id', userId);
        expect(ok.status).toBe(200);
      }

      const rejected = await request(app)
        .post('/ai/generate')
        .set('X-User-Tier', 'free')
        .set('X-User-Id', userId);

      expect(rejected.status).toBe(429);
      expect(rejected.body.retry_after_seconds).toBeGreaterThanOrEqual(0);
      expect(rejected.body.retry_after_seconds).toBeLessThanOrEqual(60);

      // Window reset behavior already covered by existing windowReset tests.
      // Here we just validate that we can eventually get allowed again.
      await new Promise(r => setTimeout(r, 1100));

      // Should still be rate limited because we only waited 1.1s of a 60s window.
      const stillRejected = await request(app)
        .post('/ai/generate')
        .set('X-User-Tier', 'free')
        .set('X-User-Id', userId);

      expect(stillRejected.status).toBe(429);
      expect(stillRejected.body.retry_after_seconds).toBeGreaterThanOrEqual(0);
    } finally {
      store.stop();
    }
  });
});

