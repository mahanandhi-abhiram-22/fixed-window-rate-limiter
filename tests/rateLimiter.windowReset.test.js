const request = require('supertest');
const { createApp } = require('../src/app');

function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

describe('Rate limiter window reset (integration)', () => {
  test('window reset after expiration does not allow immediate reset within <window', async () => {
    const { app, store } = createApp();

    const userId = 'wr2';
    const tier = 'free';




    // free ai limit 5; exceed immediately
    for (let i = 0; i < 5; i++) {
      const res = await request(app)
        .post('/ai/generate')
        .set('X-User-Tier', tier)
        .set('X-User-Id', userId);
      expect(res.status).toBe(200);
    }

    const rejected = await request(app)
      .post('/ai/generate')
      .set('X-User-Tier', tier)
      .set('X-User-Id', userId);

    expect(rejected.status).toBe(429);

    const afterShortWait = await sleep(20).then(() =>
      request(app)
        .post('/ai/generate')
        .set('X-User-Tier', tier)
        .set('X-User-Id', userId)
    );

    expect(afterShortWait.status).toBe(429);
    expect(afterShortWait.body.retry_after_seconds).toBeGreaterThanOrEqual(0);
    store.stop();
  });
});


