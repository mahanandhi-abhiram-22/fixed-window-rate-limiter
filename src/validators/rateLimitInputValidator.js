const { config } = require('../config');
const { ValidationError } = require('../errors/typedErrors');

function maxLenCheck(raw, maxLen) {
  if (raw === undefined || raw === null) return true;
  if (typeof raw !== 'string') raw = String(raw);
  return raw.length <= maxLen;
}

function sanitizeHeaderValue(raw) {
  if (typeof raw !== 'string') return '';
  return raw.trim();
}

function resolveTier(raw) {
  if (typeof raw !== 'string') return 'free';
  const v = raw.trim().toLowerCase();
  if (v === 'free' || v === 'paid') return v;
  return 'free';
}

function validateAndResolveUserId(raw) {
  // Safe fallback: normalize invalid/malformed to 'anonymous'.
  if (typeof raw !== 'string') return 'anonymous';

  const trimmed = raw.trim();
  if (trimmed.length === 0) return 'anonymous';
  if (trimmed.length > config.maxUserIdLength) return 'anonymous';
  if (trimmed.length > config.maxHeaderLength) return 'anonymous';

  // Basic allowed charset guard (prevents delimiter and weird unicode explosions).
  const re = new RegExp(config.userIdAllowedPattern);
  if (!re.test(trimmed)) return 'anonymous';

  return trimmed;
}

module.exports = { resolveTier, validateAndResolveUserId, sanitizeHeaderValue, maxLenCheck };

