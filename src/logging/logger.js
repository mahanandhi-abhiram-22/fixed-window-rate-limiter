const { config } = require('../config');

function safeString(v) {
  if (typeof v !== 'string') return String(v);
  return v;
}

function logger(level, msg, meta) {
  if (!config.logsEnabled) return;
  const payload = {
    level,
    msg,
    ...(meta && typeof meta === 'object' ? meta : {})
  };

  // Keep log lines single-line for production log collectors.
  // eslint-disable-next-line no-console
  console.log(JSON.stringify(payload));
}

function info(msg, meta) {
  logger('info', msg, meta);
}

function warn(msg, meta) {
  logger('warn', msg, meta);
}

function error(msg, meta) {
  logger('error', msg, meta);
}

module.exports = { info, warn, error, safeString };

