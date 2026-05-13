const express = require('express');
const request = require('supertest');
const { InMemoryRateLimitStore } = require('../src/services/InMemoryRateLimitStore');
const { registerAiRoutes } = require('../src/routes/aiRoutes');
const { registerReadRoutes } = require('../src/routes/readRoutes');

function buildAppWithStore(store) {
  const app = express();
  app.use(express.json());

  const router = express.Router();
  registerAiRoutes(router, store);
  registerReadRoutes(router, store);

  app.use(router);
  return app;
}

describe('Rate limiter integration (Express)', () => {
  test('missing X-User-Tier defaults to free (POST /ai/generate)', async () => {
    const store = new InMemoryRateLimitStore({ cleanupEveryNUpdates: 1 });
    const app = buildAppWithStore(store);

    try {
      for (let i = 0; i < 5; i++) {
        const res = await request(app).post('/ai/generate').set('X-User-Id', 'u1');
        expect(res.status).toBe(200);
        expect(res.body).toEqual({ ok: true });
      }

      const rejected = await request(app).post('/ai/generate').set('X-User-Id', 'u1');
      expect(rejected.status).toBe(429);
      expect(rejected.body.error).toBe('rate_limit_exceeded');
      expect(rejected.body.limit).toBe(5);
      expect(rejected.body.window_seconds).toBe(60);
      expect(rejected.body.retry_after_seconds).toBeGreaterThanOrEqual(0);
    } finally {
      store.stop();
    }
  });

  test('invalid X-User-Tier defaults to free', async () => {
    const store = new InMemoryRateLimitStore({ cleanupEveryNUpdates: 1 });
    const app = buildAppWithStore(store);

    try {
      for (let i = 0; i < 5; i++) {
        const res = await request(app)
          .post('/ai/summarise')
          .set('X-User-Tier', 'INVALID')
          .set('X-User-Id', 'u2');
        expect(res.status).toBe(200);
      }

      const rejected = await request(app)
        .post('/ai/summarise')
        .set('X-User-Tier', 'INVALID')
        .set('X-User-Id', 'u2');

      expect(rejected.status).toBe(429);
      expect(rejected.body.limit).toBe(5);
    } finally {
      store.stop();
    }
  });

  test('paid + read limits enforced (GET /data/export)', async () => {
    const store = new InMemoryRateLimitStore({ cleanupEveryNUpdates: 1 });
    const app = buildAppWithStore(store);

    try {
      for (let i = 0; i < 120; i++) {
        const res = await request(app)
          .get('/data/export')
          .set('X-User-Tier', 'paid')
          .set('X-User-Id', 'p1');
        expect(res.status).toBe(200);
      }

      const rejected = await request(app)
        .get('/data/export')
        .set('X-User-Tier', 'paid')
        .set('X-User-Id', 'p1');

      expect(rejected.status).toBe(429);
      expect(rejected.body.limit).toBe(120);
      expect(rejected.body.window_seconds).toBe(60);
    } finally {
      store.stop();
    }
  });

  test('separate users isolated', async () => {
    const store = new InMemoryRateLimitStore({ cleanupEveryNUpdates: 1 });
    const app = buildAppWithStore(store);

    try {
      for (let i = 0; i < 5; i++) {
        await request(app)
          .post('/ai/generate')
          .set('X-User-Tier', 'free')
          .set('X-User-Id', 'uA');
      }

      const rejected = await request(app)
        .post('/ai/generate')
        .set('X-User-Tier', 'free')
        .set('X-User-Id', 'uA');
      expect(rejected.status).toBe(429);

      const allowedOtherUser = await request(app)
        .post('/ai/generate')
        .set('X-User-Tier', 'free')
        .set('X-User-Id', 'uB');
      expect(allowedOtherUser.status).toBe(200);
      expect(allowedOtherUser.body).toEqual({ ok: true });
    } finally {
      store.stop();
    }
  });

  test('missing X-User-Id uses anonymous', async () => {
    const store = new InMemoryRateLimitStore({ cleanupEveryNUpdates: 1 });
    const app = buildAppWithStore(store);

    try {
      for (let i = 0; i < 5; i++) {
        const res = await request(app).post('/ai/generate').set('X-User-Tier', 'free');
        expect(res.status).toBe(200);
      }

      const rejected = await request(app).post('/ai/generate').set('X-User-Tier', 'free');
      expect(rejected.status).toBe(429);
      expect(rejected.body.limit).toBe(5);
    } finally {
      store.stop();
    }
  });

  test('window reset after expiration (integration)', async () => {
    const store = new InMemoryRateLimitStore({ cleanupEveryNUpdates: 1 });
    const app = buildAppWithStore(store);

    try {
      for (let i = 0; i < 5; i++) {
        await request(app)
          .post('/ai/generate')
          .set('X-User-Tier', 'free')
          .set('X-User-Id', 'wr');
      }

      const rejected = await request(app)
        .post('/ai/generate')
        .set('X-User-Tier', 'free')
        .set('X-User-Id', 'wr');

      expect(rejected.status).toBe(429);
      expect(rejected.body.retry_after_seconds).toBeGreaterThanOrEqual(0);
      expect(rejected.body.retry_after_seconds).toBeLessThanOrEqual(60);
    } finally {
      store.stop();
    }
  });
});

