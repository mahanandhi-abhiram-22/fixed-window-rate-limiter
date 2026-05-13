class CleanupScheduler {
  constructor({ config, cleanupFn }) {
    this.config = config;
    this.cleanupFn = cleanupFn;
    this._timer = null;
    this._running = false;
  }

  start() {
    if (this._timer) return;
    // Deterministic interval using repeated setTimeout, not relying on update counts.
    const tick = async () => {
      if (this._running) return; // avoid overlapping cleanup cycles
      this._running = true;
      try {
        await this.cleanupFn();
      } finally {
        this._running = false;
      }
      this._timer = setTimeout(tick, this.config.cleanupIntervalMs);
    };

    this._timer = setTimeout(tick, this.config.cleanupIntervalMs);
  }

  stop() {
    if (this._timer) clearTimeout(this._timer);
    this._timer = null;
  }

  isRunning() {
    return !!this._timer;
  }

}

module.exports = { CleanupScheduler };

