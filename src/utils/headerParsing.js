const VALID_TIERS = new Set(['free', 'paid']);

function resolveTier(raw) {
  if (typeof raw !== 'string') return 'free';
  const v = raw.trim().toLowerCase();
  if (VALID_TIERS.has(v)) return v;
  return 'free';
}

function resolveUserId(raw) {
  if (typeof raw !== 'string') return 'anonymous';
  const v = raw.trim();
  return v.length > 0 ? v : 'anonymous';
}

module.exports = { resolveTier, resolveUserId };

