// Safe encoding for composite keys.
// We never parse stored keys back into components; we store/track expiration by key string.

function encodePart(s) {
  // base64url to avoid ':' delimiter issues and keep it safe for Map keys.
  const buf = Buffer.from(String(s), 'utf8');
  return buf.toString('base64url');
}

function makeCompositeKey({ userId, tier, endpointType }) {
  return `${encodePart(userId)}|${encodePart(tier)}|${encodePart(endpointType)}`;
}

module.exports = { encodePart, makeCompositeKey };

