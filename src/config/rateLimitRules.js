const RULES = [
  { endpointType: 'ai', userTier: 'free', limit: 5, windowSeconds: 60 },
  { endpointType: 'read', userTier: 'free', limit: 30, windowSeconds: 60 },
  { endpointType: 'ai', userTier: 'paid', limit: 30, windowSeconds: 60 },
  { endpointType: 'read', userTier: 'paid', limit: 120, windowSeconds: 60 }
];

const rateLimitRules = {
  getRule(tier, endpointType) {
    const rule = RULES.find(r => r.userTier === tier && r.endpointType === endpointType);
    if (!rule) {
      throw new Error(`Rate limit rule missing for tier=${tier}, endpointType=${endpointType}`);
    }
    return rule;
  }
};

module.exports = { rateLimitRules };

