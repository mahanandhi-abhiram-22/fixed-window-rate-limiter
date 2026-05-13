const DEFAULTS = {
  port: 3000,

  // Store/cardinality protection
  maxKeys: 100000,
  maxUserIdLength: 64,
  maxHeaderLength: 256,
  // Allowed characters for userId. Keep conservative to avoid delimiter/encoding issues.
  // Regex must be anchored.
  userIdAllowedPattern: '^[a-zA-Z0-9_\.\-]+$',

  // Max distinct keys per userId to prevent cardinality explosions
  maxKeysPerUser: 1000,

  // Concurrency/locking
  maxQueueSizePerKey: 1000,

  // Cleanup scheduler
  cleanupIntervalMs: 1000,
  maxCleanupRemovalsPerCycle: 5000,

  // Metrics/logging
  metricsEnabled: true,
  logsEnabled: true
};


function envNumber(name, fallback) {
  const raw = process.env[name];
  if (raw === undefined) return fallback;
  const n = Number(raw);
  return Number.isFinite(n) ? n : fallback;
}

function envBool(name, fallback) {
  const raw = process.env[name];
  if (raw === undefined) return fallback;
  return raw === 'true' || raw === '1' || raw === 'yes';
}

function envString(name, fallback) {
  const raw = process.env[name];
  if (raw === undefined) return fallback;
  return String(raw);
}

function validateInt(name, val, min, max) {
  if (!Number.isInteger(val)) throw new Error(`${name} must be an integer`);
  if (val < min || val > max) throw new Error(`${name} must be in [${min}..${max}]`);
}

function validateConfig(cfg) {
  validateInt('maxKeys', cfg.maxKeys, 1000, 10_000_000);
  validateInt('maxKeysPerUser', cfg.maxKeysPerUser, 1, 1_000_000);
  validateInt('maxUserIdLength', cfg.maxUserIdLength, 1, 256);
  validateInt('maxHeaderLength', cfg.maxHeaderLength, 1, 4096);
  validateInt('maxQueueSizePerKey', cfg.maxQueueSizePerKey, 1, 50_000);

  validateInt('cleanupIntervalMs', cfg.cleanupIntervalMs, 50, 60_000);
  validateInt('maxCleanupRemovalsPerCycle', cfg.maxCleanupRemovalsPerCycle, 1, 1_000_000);
}

function loadConfig() {
  const cfg = {
    port: envNumber('PORT', DEFAULTS.port),

    maxKeys: envNumber('RATE_LIMIT_MAX_KEYS', DEFAULTS.maxKeys),
    maxKeysPerUser: envNumber('RATE_LIMIT_MAX_KEYS_PER_USER', DEFAULTS.maxKeysPerUser),
    maxUserIdLength: envNumber('RATE_LIMIT_MAX_USER_ID_LENGTH', DEFAULTS.maxUserIdLength),
    maxHeaderLength: envNumber('RATE_LIMIT_MAX_HEADER_LENGTH', DEFAULTS.maxHeaderLength),
    userIdAllowedPattern: envString('RATE_LIMIT_USER_ID_ALLOWED_PATTERN', DEFAULTS.userIdAllowedPattern),

    maxQueueSizePerKey: envNumber('RATE_LIMIT_MAX_QUEUE_SIZE_PER_KEY', DEFAULTS.maxQueueSizePerKey),

    cleanupIntervalMs: envNumber('RATE_LIMIT_CLEANUP_INTERVAL_MS', DEFAULTS.cleanupIntervalMs),
    maxCleanupRemovalsPerCycle: envNumber('RATE_LIMIT_MAX_CLEANUP_REMOVALS_PER_CYCLE', DEFAULTS.maxCleanupRemovalsPerCycle),

    metricsEnabled: envBool('RATE_LIMIT_METRICS_ENABLED', DEFAULTS.metricsEnabled),
    logsEnabled: envBool('RATE_LIMIT_LOGS_ENABLED', DEFAULTS.logsEnabled)
  };

  validateConfig(cfg);
  // Validate regex early to fail fast.
  // eslint-disable-next-line no-new
  new RegExp(cfg.userIdAllowedPattern);

  return cfg;
}

const config = loadConfig();

module.exports = { config, loadConfig };

