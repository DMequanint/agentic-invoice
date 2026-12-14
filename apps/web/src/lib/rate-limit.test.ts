import { describe, expect, it } from "vitest";
import { FixedWindowRateLimiter, clientKey } from "./rate-limit";

function limiter(max: number, windowMs = 60_000, now?: () => number) {
  return new FixedWindowRateLimiter({ max, windowMs, now });
}

describe("FixedWindowRateLimiter", () => {
  it("allows requests up to the limit and then blocks", () => {
    const fixed = limiter(2);
    expect(fixed.check("tenant:a")).toMatchObject({ allowed: true, remaining: 1 });
    expect(fixed.check("tenant:a")).toMatchObject({ allowed: true, remaining: 0 });
    const blocked = fixed.check("tenant:a");
    expect(blocked.allowed).toBe(false);
    expect(blocked.retryAfterSeconds).toBeGreaterThan(0);
  });

  it("keeps keys independent", () => {
    const fixed = limiter(1);
    expect(fixed.check("a").allowed).toBe(true);
    expect(fixed.check("b").allowed).toBe(true);
    expect(fixed.check("a").allowed).toBe(false);
  });

  it("resets after the window elapses", () => {
    let timestamp = 1_000;
    const fixed = limiter(1, 1_000, () => timestamp);
    expect(fixed.check("a").allowed).toBe(true);
    expect(fixed.check("a").allowed).toBe(false);
    timestamp += 1_000;
    expect(fixed.check("a").allowed).toBe(true);
  });

  it("reports retry-after within the window", () => {
    let timestamp = 0;
    const fixed = limiter(1, 30_000, () => timestamp);
    fixed.check("a");
    timestamp = 10_000;
    expect(fixed.check("a").retryAfterSeconds).toBe(20);
  });

  it("bounds the number of tracked keys", () => {
    const fixed = new FixedWindowRateLimiter({ max: 5, windowMs: 60_000, maxKeys: 3 });
    for (const key of ["a", "b", "c", "d", "e"]) fixed.check(key);
    expect(fixed.size).toBeLessThanOrEqual(3);
  });
});

describe("clientKey", () => {
  const request = (headers: Record<string, string>) =>
    new Request("http://localhost/api/v1/cases", { headers });

  it("uses the first forwarded address", () => {
    expect(clientKey(request({ "x-forwarded-for": "203.0.113.7, 10.0.0.1" }))).toBe("203.0.113.7");
  });

  it("falls back to x-real-ip and then unknown", () => {
    expect(clientKey(request({ "x-real-ip": "198.51.100.4" }))).toBe("198.51.100.4");
    expect(clientKey(request({}))).toBe("unknown");
  });
});
