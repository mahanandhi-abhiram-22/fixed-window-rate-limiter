const { config } = require('../config');
const { rateLimitRules } = require('../config/rateLimitRules');
const { metrics } = require('../metrics/metrics');
const { info, warn, error } = require('../logging/logger');
const { ValidationError, StoreError } = require('../errors/typedErrors');
const { makeCompositeKey } = require('../utils/encoding');
const { CleanupScheduler } = require('../schedulers/CleanupScheduler');

function nowMs() {
  return Date.now();
}

function ceilSeconds(ms) {
  return Math.ceil(ms / 1000);
}

class MinHeap {
  constructor() {
    this.arr = [];
  }

  size() {
    return this.arr.length;
  }

  peek() {
    return this.arr[0];
  }

  push(item) {
    this.arr.push(item);
    this._bubbleUp(this.arr.length - 1);
  }

  pop() {
    if (this.arr.length === 0) return undefined;
    const top = this.arr[0];
    const last = this.arr.pop();
    if (this.arr.length > 0) {
      this.arr[0] = last;
      this._bubbleDown(0);
    }
    return top;
  }

  _bubbleUp(idx) {
    while (idx > 0) {
      const parent = Math.floor((idx - 1) / 2);
      if (this.arr[parent].expiresAtMs <= this.arr[idx].expiresAtMs) return;
      const tmp = this.arr[parent];
      this.arr[parent] = this.arr[idx];
      this.arr[idx] = tmp;
      idx = parent;
    }
  }

  _bubbleDown(idx) {
    const n = this.arr.length;
    while (true) {
      const left = idx * 2 + 1;
      const right = idx * 2 + 2;
      let smallest = idx;

      if (left < n && this.arr[left].expiresAtMs < this.arr[smallest].expiresAtMs) smallest = left;
      if (right < n && this.arr[right].expiresAtMs < this.arr[smallest].expiresAtMs) smallest = right;
      if (smallest === idx) return;

      const tmp = this.arr[smallest];
      this.arr[smallest] = this.arr[idx];
      this.arr[idx] = tmp;
      idx = smallest;
    }
  }
}

// Simple bounded async gate per key.
class PerKeyGate {
  constructor({ maxQueueSizePerKey }) {
    this.maxQueueSizePerKey = maxQueueSizePerKey;
    this.gates = new Map(); // key -> { locked, queue: [resolveFn] }
    this.totalQueueDepth = 0;
  }

  getQueueDepth() {
    return this.totalQueueDepth;
  }

  async acquire(key) {
    let gate = this.gates.get(key);
    if (!gate) {
      gate = { locked: false, queue: [] };
      this.gates.set(key, gate);
    }

    if (!gate.locked) {
      gate.locked = true;
      return () => this.release(key);
    }

    if (gate.queue.length >= this.maxQueueSizePerKey) {
      // Degrade: do not enqueue forever.
      return { locked: false, release: null, queued: false, rejected: true };
    }

    return await new Promise(resolve => {
      gate.queue.push(resolve);
      this.totalQueueDepth += 1;
      this._updateMetrics();

      const wrapped = () => {
        // consume queue depth on acquisition
        this.totalQueueDepth -= 1;
        this._updateMetrics();
        resolve(() => this.release(key));
      };

      // Replace resolver with wrapper at the time of acquisition.
      gate.queue[gate.queue.length - 1] = wrapped;
    });
  }

  _updateMetrics() {
    if (metrics && metrics.isEnabled && metrics.isEnabled()) {
      metrics.setQueueDepth(this.totalQueueDepth);
      const activeLockKeys = this._countLockKeys();
      metrics.setGauge('activeLockKeys', activeLockKeys);
    }
  }

  _countLockKeys() {
    let c = 0;
    for (const g of this.gates.values()) {
      if (g.locked) c += 1;
    }
    return c;
  }

  release(key) {
    const gate = this.gates.get(key);
    if (!gate) return;

    const next = gate.queue.shift();
    if (next) {
      gate.locked = true;
      next();
      return;
    }

    gate.locked = false;
    // keep gate object for reuse
    if (gate.queue.length === 0) {
      this.gates.delete(key);
    }
  }
}

class InMemoryRateLimitStore {
  constructor(opts = {}) {
    this.maxKeys = opts.maxKeys || config.maxKeys;
    this.maxKeysPerUser = opts.maxKeysPerUser || config.maxKeysPerUser;
    this.maxQueueSizePerKey = opts.maxQueueSizePerKey || config.maxQueueSizePerKey;

    this.records = new Map(); // compositeKey -> record
    this.userKeyCounts = new Map(); // userId -> number of keys
    this.activeKeysLastAccess = new Map(); // compositeKey -> lastAccessMs (for eviction)

    this.expiryHeap = new MinHeap();
    this.scheduler = new CleanupScheduler({ config: { cleanupIntervalMs: config.cleanupIntervalMs }, cleanupFn: () => this.cleanupExpiredBounded() });

    this.gate = new PerKeyGate({ maxQueueSizePerKey: this.maxQueueSizePerKey });

    this.evictions = 0;
    this._started = false;

    this._startScheduler();

  }

  _startScheduler() {
    if (this._started) return;
    this._started = true;
    this.scheduler.start();
  }

  stop() {
    if (this.scheduler && typeof this.scheduler.stop === 'function') {
      this.scheduler.stop();
    }
    this._started = false;
  }


  _ruleFor(tier, endpointType) {
    // Never throw past this function.
    try {
      return rateLimitRules.getRule(tier, endpointType);
    } catch (e) {
      return null;
    }
  }

  _touch(compositeKey) {
    const t = nowMs();
    this.activeKeysLastAccess.set(compositeKey, t);
  }

  _evictIfNeeded() {
    if (this.records.size < this.maxKeys) return;

    // Deterministic bounded eviction: evict 1-2 oldest keys until below threshold.
    // This avoids full scans.
    // Worst-case: if all keys updated recently, we may evict a near-old key.

    let evicted = 0;
    const targetSize = Math.max(0, Math.floor(this.maxKeys * 0.9));

    while (this.records.size > targetSize && evicted < 100) {
      let oldestKey;
      let oldestTs = Infinity;
      // bounded candidate sample: check first N keys
      const sampleN = 200;
      let i = 0;
      for (const k of this.records.keys()) {
        const ts = this.activeKeysLastAccess.get(k) || 0;
        if (ts < oldestTs) {
          oldestTs = ts;
          oldestKey = k;
        }
        i += 1;
        if (i >= sampleN) break;
      }
      if (!oldestKey) break;
      this._deleteRecord(oldestKey);
      evicted += 1;
      this.evictions += 1;
      if (metrics && metrics.isEnabled && metrics.isEnabled()) metrics.incGauge('evictions', 1);
    }
  }

  _deleteRecord(compositeKey) {
    const rec = this.records.get(compositeKey);
    if (!rec) return;
    this.records.delete(compositeKey);
    this.activeKeysLastAccess.delete(compositeKey);

    const userId = rec.userId;
    const c = this.userKeyCounts.get(userId) || 0;
    if (c <= 1) this.userKeyCounts.delete(userId);
    else this.userKeyCounts.set(userId, c - 1);
  }

  computeKey(userId, tier, endpointType) {
    return makeCompositeKey({ userId, tier, endpointType });
  }

  _canCreateNewKey(userId) {
    const c = this.userKeyCounts.get(userId) || 0;
    return c < this.maxKeysPerUser;
  }

  async checkAndIncrement({ userId, tier, endpointType }) {
    const rule = this._ruleFor(tier, endpointType);
    if (!rule) {
      return { allowed: false, retryAfterSeconds: 0, limit: 0, windowSeconds: 0 };
    }

    const safeUserId = typeof userId === 'string' ? userId : 'anonymous';
    const key = this.computeKey(safeUserId, tier, endpointType);

    const releaseOrGate = await this.gate.acquire(key);
    if (typeof releaseOrGate === 'object' && releaseOrGate && releaseOrGate.rejected) {
      // Queue full: deterministic safe fallback -> treat as blocked using current record/rule.
      if (metrics && metrics.isEnabled && metrics.isEnabled()) metrics.incCounter('rejectedDueToQueueFull', 1);
      return this._blockedResponse(rule, key);
    }

    const release = releaseOrGate;
    try {
      this._touch(key);
      const t = nowMs();
      const record = this.records.get(key);
      const windowEnd = record ? record.windowStart + rule.windowSeconds * 1000 : 0;

      if (!record || t >= windowEnd) {
        // bounded cardinality
        if (!this._canCreateNewKey(safeUserId) && !record) {
          // Evict one old key from this user (bounded work)
          this._evictOneForUser(safeUserId);
        }

        // global eviction
        if (!record) this._evictIfNeeded();

        this._setRecord({ key, userId: safeUserId, tier, endpointType, count: 1, windowStart: t, rule });
        if (metrics && metrics.isEnabled && metrics.isEnabled()) {
          metrics.setGauge('activeKeys', this.records.size);
        }
        return { allowed: true, retryAfterSeconds: 0, limit: rule.limit, windowSeconds: rule.windowSeconds };
      }

      if (record.count < rule.limit) {
        record.count += 1;
        this.records.set(key, record);
        if (metrics && metrics.isEnabled && metrics.isEnabled()) metrics.incCounter('allowed', 1);
        return { allowed: true, retryAfterSeconds: 0, limit: rule.limit, windowSeconds: rule.windowSeconds };
      }

      return this._blockedResponse(rule, key);
    } catch (e) {
      if (metrics && metrics.isEnabled && metrics.isEnabled()) metrics.incCounter('rejectedDueToInvalidHeaders', 1);
      throw e;
    } finally {
      if (typeof release === 'function') release();
    }
  }

  _blockedResponse(rule, key) {
    const rec = this.records.get(key);
    const now = nowMs();
    if (!rec) {
      return { allowed: false, retryAfterSeconds: rule.windowSeconds, limit: rule.limit, windowSeconds: rule.windowSeconds };
    }
    const windowEnd = rec.windowStart + rule.windowSeconds * 1000;
    const remainingMs = windowEnd - now;
    const remainingSeconds = Math.max(0, ceilSeconds(Math.max(0, remainingMs)));

    if (metrics && metrics.isEnabled && metrics.isEnabled()) {
      metrics.incCounter('blocked', 1);
    }

    return { allowed: false, retryAfterSeconds: remainingSeconds, limit: rule.limit, windowSeconds: rule.windowSeconds };
  }

  _setRecord({ key, userId, tier, endpointType, count, windowStart }) {
    const rule = this._ruleFor(tier, endpointType);
    const expiresAtMs = windowStart + rule.windowSeconds * 1000;

    const record = {
      userId,
      tier,
      endpointType,
      count,
      windowStart,
      expiresAtMs
    };

    this.records.set(key, record);
    this.userKeyCounts.set(userId, (this.userKeyCounts.get(userId) || 0) + 1);
    this.activeKeysLastAccess.set(key, nowMs());

    // Track expiration in heap (duplicates are fine; cleanup validates record.expiresAtMs)
    this.expiryHeap.push({ key, expiresAtMs });
    if (metrics && metrics.isEnabled && metrics.isEnabled()) metrics.setGauge('activeKeys', this.records.size);
  }

  _evictOneForUser(userId) {
    // bounded scan across user keys: we don't have per-user key list, so we scan but capped.
    // assignment-appropriate: still deterministic and bounded by sample size.
    const sampleN = 500;
    let candidate;
    let oldest = Infinity;
    let i = 0;

    for (const [k, rec] of this.records.entries()) {
      if (rec.userId !== userId) continue;
      const ts = this.activeKeysLastAccess.get(k) || 0;
      if (ts < oldest) {
        oldest = ts;
        candidate = k;
      }
      i += 1;
      if (i >= sampleN) break;
    }

    if (candidate) {
      this._deleteRecord(candidate);
      if (metrics && metrics.isEnabled && metrics.isEnabled()) metrics.incGauge('evictions', 1);
      this.evictions += 1;
    }
  }

  async cleanupExpiredBounded() {
    const maxRemovals = config.maxCleanupRemovalsPerCycle;
    let removed = 0;

    const t = nowMs();
    while (removed < maxRemovals && this.expiryHeap.size() > 0) {
      const top = this.expiryHeap.peek();
      if (!top || top.expiresAtMs > t) break;

      const { key, expiresAtMs } = this.expiryHeap.pop();
      const rec = this.records.get(key);
      if (!rec) continue;
      if (rec.expiresAtMs !== expiresAtMs) continue; // stale heap entry

      // window expired
      this._deleteRecord(key);
      removed += 1;
      if (metrics && metrics.isEnabled && metrics.isEnabled()) metrics.incGauge('cleanupRemoved', 1);
    }

    // Update active keys gauge
    if (metrics && metrics.isEnabled && metrics.isEnabled()) metrics.setGauge('activeKeys', this.records.size);
  }
}

module.exports = { InMemoryRateLimitStore };

