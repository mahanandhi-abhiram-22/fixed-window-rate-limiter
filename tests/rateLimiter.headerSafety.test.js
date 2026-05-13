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

describe('Rate limiter adversarial verification - header safety', () => {
  test('oversized/invalid headers never crash and produce safe responses', async () => {
    const store = new InMemoryRateLimitStore({ cleanupEveryNUpdates: 1 });
    const app = buildApp(store);

    try {
      const hugeId = 'a'.repeat(10000);
      const malformedTier = '%%not-a-tier%%';

      const cases = [
        { name: 'missing tier', headers: { 'X-User-Id': 'u-safe' } },
        { name: 'missing user id', headers: { 'X-User-Tier': 'free' } },
        { name: 'undefined tier (emulates invalid tier)', headers: { 'X-User-Tier': 'undefined', 'X-User-Id': 'u2' } },

        { name: 'oversized user id', headers: { 'X-User-Tier': 'free', 'X-User-Id': hugeId } },

        { name: 'malformed tier', headers: { 'X-User-Tier': malformedTier, 'X-User-Id': 'u3' } },
        { name: 'empty user id', headers: { 'X-User-Tier': 'free', 'X-User-Id': '   ' } },
        { name: 'special chars user id', headers: { 'X-User-Tier': 'paid', 'X-User-Id': 'bad|id:thing/..' } }
      ];

      for (const c of cases) {
        const r = await request(app)
          .post('/ai/generate')
          .set(c.headers);

        // The key contract: server does not crash; response is either 200 or 429.
        expect([200, 429]).toContain(r.status);

        if (r.status === 429) {
          expect(r.body).toBeTruthy();
          expect(r.body.error).toBe('rate_limit_exceeded');
          expect(r.body.retry_after_seconds).toBeGreaterThanOrEqual(0);
          expect(r.body.retry_after_seconds).toBeLessThanOrEqual(60);
        }
      }

      // Also ensure read endpoints work with malformed headers.
      const r2 = await request(app)
        .get('/data/list')
        .set('X-User-Tier', 'paid')
        .set('X-User-Id', '');

      expect([200, 429]).toContain(r2.status);
    } finally {
      store.stop();
    }
  });
});

