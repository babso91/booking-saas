import { describe, expect, it } from "vitest";

import { createIpRateLimiter } from "./rate-limit";

describe("createIpRateLimiter", () => {
  it("allows up to maxRequests in window and blocks excess with retryAfter", () => {
    const limiter = createIpRateLimiter({ maxRequests: 3, windowMs: 60_000 });
    const t0 = 1_700_000_000_000;

    expect(limiter.check("203.0.113.10", t0).allowed).toBe(true);
    expect(limiter.check("203.0.113.10", t0 + 1_000).allowed).toBe(true);
    expect(limiter.check("203.0.113.10", t0 + 2_000).allowed).toBe(true);

    const blocked = limiter.check("203.0.113.10", t0 + 3_000);
    expect(blocked.allowed).toBe(false);
    expect(blocked.retryAfterSeconds).toBe(57);

    // Other IP is unaffected.
    expect(limiter.check("203.0.113.11", t0 + 3_000).allowed).toBe(true);

    // After window slides past t0, allowed again.
    expect(limiter.check("203.0.113.10", t0 + 60_001).allowed).toBe(true);
  });
});
