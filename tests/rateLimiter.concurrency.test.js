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

describe('Rate limiter concurrency (integration)', () => {
  test('concurrent burst does not exceed fixed window for free ai', async () => {
    const store = new InMemoryRateLimitStore({ cleanupEveryNUpdates: 1 });
    const app = buildApp(store);
    try {
      const userId = 'cb1';
      const tier = 'free';
      const burst = 50;
      const promises = [];

      for (let i = 0; i < burst; i++) {
        promises.push(
          request(app)
            .post('/ai/generate')
            .set('X-User-Tier', tier)
            .set('X-User-Id', userId)
        );
      }

      const results = await Promise.all(promises);
      const okCount = results.filter(r => r.status === 200).length;
      const rejectCount = results.filter(r => r.status === 429).length;

      expect(okCount).toBeLessThanOrEqual(5);
      expect(okCount + rejectCount).toBe(burst);
    } finally {
      store.stop();
    }
  });

  test('separate endpoint types in same burst remain isolated', async () => {
    const store = new InMemoryRateLimitStore({ cleanupEveryNUpdates: 1 });
    const app = buildApp(store);
    try {
      const userId = 'iso1';
      const burstAi = 12;
      const burstRead = 40;

      const aiPromises = [];
      const readPromises = [];

      for (let i = 0; i < burstAi; i++) {
        aiPromises.push(
          request(app)
            .post('/ai/generate')
            .set('X-User-Tier', 'free')
            .set('X-User-Id', userId)
        );
      }

      for (let i = 0; i < burstRead; i++) {
        readPromises.push(
          request(app)
            .get('/data/list')
            .set('X-User-Tier', 'free')
            .set('X-User-Id', userId)
        );
      }

      const [aiResults, readResults] = await Promise.all([Promise.all(aiPromises), Promise.all(readPromises)]);

      const aiOk = aiResults.filter(r => r.status === 200).length;
      const readOk = readResults.filter(r => r.status === 200).length;

      expect(aiOk).toBeLessThanOrEqual(5);
      expect(readOk).toBeLessThanOrEqual(30);
    } finally {
      store.stop();
    }
  });

  test('separate users in same burst do not interfere', async () => {
    const store = new InMemoryRateLimitStore({ cleanupEveryNUpdates: 1 });
    const app = buildApp(store);
    try {
      const users = ['u1', 'u2', 'u3'];
      const burstPerUser = 8;

      const promises = [];
      for (const u of users) {
        for (let i = 0; i < burstPerUser; i++) {
          promises.push(
            request(app)
              .post('/ai/generate')
              .set('X-User-Tier', 'free')
              .set('X-User-Id', u)
          );
        }
      }

      const results = await Promise.all(promises);

      for (const u of users) {
        const userResults = results.filter((_, idx) => {
          const userIndex = Math.floor(idx / burstPerUser);
          return users[userIndex] === u;
        });
        const okCount = userResults.filter(r => r.status === 200).length;
        expect(okCount).toBeLessThanOrEqual(5);
      }
    } finally {
      store.stop();
    }
  });
});

