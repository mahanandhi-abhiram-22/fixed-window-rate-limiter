# Context-Aware In-Memory Rate Limiter (Express, JavaScript)

## 1) Project overview
This repository implements an **intentionally in-memory** fixed-window rate limiter for an Express API.

The limiter enforces quotas based on:
- `X-User-Tier` header (`free` or `paid`; defaults to `free`)
- `X-User-Id` header (string; sanitization/validation applied; defaults to `anonymous`)
- **Route metadata tagging** (the middleware does **not** parse URLs; it uses route-registered `endpointType`)
  - `endpointType: "ai"` (AI endpoints)
  - `endpointType: "read"` (read/data endpoints)

No external shared state is used.

## 2) Assignment scope
- Implement/verify fixed-window quotas per `{userId, tier, endpointType}` key.
- Provide a credible operational contract via:
  - correct `429` responses
  - `retry_after_seconds` behavior near window boundaries
  - concurrency safety (no double increments / no over-limit bypass)
  - cleanup correctness/stability under churn
  - header safety (malformed/oversized headers never crash the server)

This assignment is **not** a production-grade multi-node distributed rate limiter.

## 3) Setup instructions
```bash
npm install
```

## 4) Run instructions
```bash
npm start
```
Server listens on `PORT` (default `3000`).

Development with auto-reload:
```bash
npm run dev
```

## 5) Test instructions
```bash
npm test
```

## 6) API examples
All endpoints are protected by the rate limiter.

### AI endpoint example
```bash
curl -i -X POST http://localhost:3000/ai/generate \
  -H 'X-User-Tier: free' \
  -H 'X-User-Id: u1'
```

### Read endpoint example
```bash
curl -i -X GET http://localhost:3000/data/list \
  -H 'X-User-Tier: paid' \
  -H 'X-User-Id: u2'
```

## 7) Required headers / header contract
### `X-User-Tier`
- Allowed values: `free`, `paid`
- Any other value (or missing header) falls back to `free`.

### `X-User-Id`
- Must be a non-empty string.
- Values outside the configured max length or failing the allowed character pattern fall back to `anonymous`.
- Very large/invalid values never crash the server; they result in safe defaults.

## 8) Rate-limit matrix (fixed-window, 60 seconds)
From `src/config/rateLimitRules.js`:

| endpointType | user tier | limit | windowSeconds |
|---|---:|---:|---:|
| ai  | free | 5   | 60 |
| ai  | paid | 30  | 60 |
| read| free | 30  | 60 |
| read| paid | 120 | 60 |

If the limit is exceeded, responses are:
- `429` JSON: `{ error, limit, window_seconds, retry_after_seconds }`
- `retry_after_seconds` is an integer derived from the remaining time in the current window.

## 9) Architecture explanation
Key components:
- `src/middleware/rateLimiter.js`
  - reads `X-User-Tier` and `X-User-Id`
  - uses `req.__rateLimitRouteMeta.endpointType` set by `routeRegistrar`
  - calls the store to check/increment the fixed-window counter
- `src/services/InMemoryRateLimitStore.js`
  - maintains counters in a `Map` keyed by a composite key
  - uses a per-key async gate to prevent concurrent double increments
  - computes `retry_after_seconds` from the record window expiry
  - removes expired windows using a bounded cleanup scheduler + min-heap

## 10) Why route metadata tagging is used instead of URL parsing
The middleware does **not** infer endpoint type by inspecting `req.path` or `req.url`.

Instead, route handlers are registered with explicit metadata:
- `endpointType: "ai"`
- `endpointType: "read"`

Reason: URL parsing can be brittle (rewrites, trailing slashes, versioned routes, etc.) and increases the risk of incorrect keying.
Metadata tagging makes the limiter’s scope explicit and testable.

## 11) Concurrency strategy
Node.js executes JavaScript on a single thread, but concurrent requests can interleave across async boundaries.

To avoid race conditions and double increments, the store uses a **per-key gate** (`PerKeyGate`).
- Only one request at a time can update a given key’s counter.
- Excess waiters are bounded using `maxQueueSizePerKey`.

## 12) Cleanup strategy
Expired windows are removed using:
- a min-heap of `{ key, expiresAtMs }`
- a periodic cleanup scheduler (`CleanupScheduler`)
- bounded removals per cycle to limit worst-case overhead

Cleanup validates heap entries using `record.expiresAtMs !== expiresAtMs` to skip stale heap duplicates.

## 13) Limitations
This implementation is intentionally in-memory:
- Limits are per-process (a restart clears state).
- Multiple instances behind a load balancer do **not** share counters.
- Cleanup is bounded for performance predictability, not for perfect immediate eviction.

In production, distributed/shared state (commonly Redis) would typically be used.

## 14) Future production improvements
If this were productionized:
- add global (bounded) cleanup scan tuning for extremely high cardinality
- add more instrumentation (per-route/key hit/miss, queue-full rate)
- add distributed state for multi-instance correctness (commonly Redis)
- add tighter semantics for `retry_after` (e.g., monotonic clock alignment)

