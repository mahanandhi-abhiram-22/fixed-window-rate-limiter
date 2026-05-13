class RateLimiterError extends Error {
  constructor(message, { statusCode, code, details } = {}) {
    super(message);
    this.name = this.constructor.name;
    this.statusCode = statusCode || 500;
    this.code = code || 'rate_limiter_error';
    this.details = details;
  }
}

class ValidationError extends RateLimiterError {
  constructor(message, details) {
    super(message, { statusCode: 400, code: 'validation_error', details });
  }
}

class RuleMissingError extends RateLimiterError {
  constructor(message, details) {
    super(message, { statusCode: 500, code: 'rule_missing', details });
  }
}

class StoreError extends RateLimiterError {
  constructor(message, details) {
    super(message, { statusCode: 500, code: 'store_error', details });
  }
}

module.exports = { RateLimiterError, ValidationError, RuleMissingError, StoreError };

