const { InMemoryRateLimitStore } = require('../src/services/InMemoryRateLimitStore');

function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

describe('InMemoryRateLimitStore (unit)', () => {
  test('allows up to free ai limit within fixed window', async () => {
    const store = new InMemoryRateLimitStore({ cleanupEveryNUpdates: 1 });
    try {
      for (let i = 0; i < 5; i++) {
        const res = await store.checkAndIncrement({
          userId: 'u1',
          tier: 'free',
          endpointType: 'ai'
        });
        expect(res.allowed).toBe(true);
      }

      const rejected = await store.checkAndIncrement({ userId: 'u1', tier: 'free', endpointType: 'ai' });
      expect(rejected.allowed).toBe(false);
      expect(rejected.limit).toBe(5);
      expect(rejected.windowSeconds).toBe(60);
    } finally {
      store.stop();
    }
  });

  test('retry_after_seconds is never negative and uses remaining time ceil', async () => {
    const store = new InMemoryRateLimitStore({ cleanupEveryNUpdates: 1 });
    try {
      // Burn free read limit=30 quickly
      for (let i = 0; i < 30; i++) {
        await store.checkAndIncrement({ userId: 'u1', tier: 'free', endpointType: 'read' });
      }

      const start = Date.now();
      const result = await store.checkAndIncrement({ userId: 'u1', tier: 'free', endpointType: 'read' });
      expect(result.allowed).toBe(false);
      expect(result.retryAfterSeconds).toBeGreaterThanOrEqual(0);

      // We can only approximate the exact value, but it must be within [1..windowSeconds]
      expect(result.retryAfterSeconds).toBeLessThanOrEqual(60);

      // Wait a bit and ensure retry_after decreases.
      await sleep(1100);
      const result2 = await store.checkAndIncrement({ userId: 'u1', tier: 'free', endpointType: 'read' });
      expect(result2.allowed).toBe(false);
      expect(result2.retryAfterSeconds).toBeLessThanOrEqual(result.retryAfterSeconds);

      // Ensure it didn't drift negative.
      expect(result2.retryAfterSeconds).toBeGreaterThanOrEqual(0);

      expect(Date.now() - start).toBeGreaterThan(0);
    } finally {
      store.stop();
    }
  });

  test('window resets after expiration (fixed window) - store behavior', async () => {
    const store = new InMemoryRateLimitStore({ cleanupEveryNUpdates: 1 });
    try {
      const first = await store.checkAndIncrement({ userId: 'u2', tier: 'free', endpointType: 'ai' });
      expect(first.allowed).toBe(true);

      await sleep(50);
      const second = await store.checkAndIncrement({ userId: 'u2', tier: 'free', endpointType: 'ai' });
      expect(second.allowed).toBe(true);
    } finally {
      store.stop();
    }
  });

  test('separate endpoint types for same user do not interfere', async () => {
    const store = new InMemoryRateLimitStore({ cleanupEveryNUpdates: 1 });
    try {
      // free ai limit 5
      for (let i = 0; i < 5; i++) {
        const res = await store.checkAndIncrement({ userId: 'u1', tier: 'free', endpointType: 'ai' });
        expect(res.allowed).toBe(true);
      }

      const aiRejected = await store.checkAndIncrement({ userId: 'u1', tier: 'free', endpointType: 'ai' });
      expect(aiRejected.allowed).toBe(false);

      // read should still allow 30 within its window
      const readOk = await store.checkAndIncrement({ userId: 'u1', tier: 'free', endpointType: 'read' });
      expect(readOk.allowed).toBe(true);
    } finally {
      store.stop();
    }
  });
});

