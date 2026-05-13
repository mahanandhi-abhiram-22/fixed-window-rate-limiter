# TODO (Rate Limiter Assignment - Hardening & Compliance)

- [x] Fix `package.json` scripts (`start`, `dev`, `test`) to match required rubric.

- [ ] Rewrite `README.md` with accurate, reviewer-trustworthy documentation.
- [x] Add adversarial concurrency tests (saturation + multi-user + endpoint isolation + queue saturation verification).
- [x] Add `retry_after_seconds` boundary tests (non-negative, monotonic-ish near boundary, rollover correctness).
- [x] Add cleanup/memory churn validation tests (stale removal eventual, active preserved, scheduler stable).
- [x] Add header safety tests (oversized/empty/malformed tiers + undefined + special chars; no crashes; predictable behavior).

- [ ] Review core store logic and apply minimal corrections only if new tests reveal real issues.
- [ ] Final validation: run `npm test`, sanity-check `npm start` and `npm run dev`.

