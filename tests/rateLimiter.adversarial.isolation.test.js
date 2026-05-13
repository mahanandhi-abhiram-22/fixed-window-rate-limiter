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

describe('Rate limiter adversarial verification - isolation', () => {
  test('parallel multi-user isolation: different users do not interfere', async () => {
    const store = new InMemoryRateLimitStore({ cleanupEveryNUpdates: 1 });
    const app = buildApp(store);

    try {
      const users = ['mu1', 'mu2', 'mu3', 'mu4', 'mu5'];
      const burstPerUser = 12; // free/ai limit=5 => each user should get at most 5 ok

      const promises = [];
      for (const userId of users) {
        for (let i = 0; i < burstPerUser; i += 1) {
          promises.push(
            request(app)
              .post('/ai/generate')
              .set('X-User-Tier', 'free')
              .set('X-User-Id', userId)
          );
        }
      }

      const results = await Promise.all(promises);

      // Group in same order as loop: burstPerUser requests per user.
      users.forEach((userId, userIndex) => {
        const slice = results.slice(userIndex * burstPerUser, (userIndex + 1) * burstPerUser);
        const ok = slice.filter(r => r.status === 200);
        expect(ok.length).toBeLessThanOrEqual(5);
      });
    } finally {
      store.stop();
    }
  });

  test('parallel endpoint isolation: same user hitting ai + read endpoints are isolated', async () => {
    const store = new InMemoryRateLimitStore({ cleanupEveryNUpdates: 1 });
    const app = buildApp(store);

    try {
      const userId = 'ep-iso';
      const aiBurst = 12; // free/ai => 5 ok
      const readBurst = 40; // free/read => 30 ok

      const aiPromises = [];
      const readPromises = [];

      for (let i = 0; i < aiBurst; i += 1) {
        aiPromises.push(
          request(app)
            .post('/ai/generate')
            .set('X-User-Tier', 'free')
            .set('X-User-Id', userId)
        );
      }

      for (let i = 0; i < readBurst; i += 1) {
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
});

