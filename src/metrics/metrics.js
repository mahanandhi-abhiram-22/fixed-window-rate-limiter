const { config } = require('../config');

class Metrics {
  constructor() {
    this.counters = {
      allowed: 0,
      blocked: 0,
      rejectedDueToQueueFull: 0,
      rejectedDueToInvalidHeaders: 0
    };

    this.gauges = {
      activeKeys: 0,
      activeLockKeys: 0,
      cleanupRemoved: 0,
      evictions: 0
    };

    this.lockQueueDepth = 0;
  }

  isEnabled() {
    return config.metricsEnabled;
  }

  incCounter(name, by = 1) {
    if (!this.isEnabled()) return;
    if (this.counters[name] === undefined) this.counters[name] = 0;
    this.counters[name] += by;
  }

  setGauge(name, val) {
    if (!this.isEnabled()) return;
    this.gauges[name] = val;
  }

  incGauge(name, by = 1) {
    if (!this.isEnabled()) return;
    if (this.gauges[name] === undefined) this.gauges[name] = 0;
    this.gauges[name] += by;
  }

  setQueueDepth(val) {
    if (!this.isEnabled()) return;
    this.lockQueueDepth = val;
  }

  snapshot() {
    return {
      enabled: this.isEnabled(),
      counters: { ...this.counters },
      gauges: { ...this.gauges },
      lockQueueDepth: this.lockQueueDepth
    };
  }
}

const metrics = new Metrics();

module.exports = { Metrics, metrics };

