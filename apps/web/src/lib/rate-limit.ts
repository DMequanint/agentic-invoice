export interface RateLimitOptions {
  windowMs: number;
  max: number;
  maxKeys?: number;
  now?: () => number;
}

export interface RateLimitDecision {
  allowed: boolean;
  limit: number;
  remaining: number;
  retryAfterSeconds: number;
}

interface WindowState {
  start: number;
  count: number;
}

export class FixedWindowRateLimiter {
  private readonly windows = new Map<string, WindowState>();
  private readonly windowMs: number;
  private readonly max: number;
  private readonly maxKeys: number;
  private readonly now: () => number;

  constructor(options: RateLimitOptions) {
    this.windowMs = Math.max(1, options.windowMs);
    this.max = Math.max(1, options.max);
    this.maxKeys = Math.max(1, options.maxKeys ?? 10_000);
    this.now = options.now ?? Date.now;
  }

  get size(): number {
    return this.windows.size;
  }

  check(key: string): RateLimitDecision {
    const timestamp = this.now();
    let state = this.windows.get(key);
    if (!state || timestamp - state.start >= this.windowMs) {
      if (!state && this.windows.size >= this.maxKeys) this.makeRoom(timestamp);
      state = { start: timestamp, count: 0 };
      this.windows.set(key, state);
    }
    const retryAfterSeconds = Math.max(
      1,
      Math.ceil((state.start + this.windowMs - timestamp) / 1000),
    );
    if (state.count >= this.max) {
      return { allowed: false, limit: this.max, remaining: 0, retryAfterSeconds };
    }
    state.count += 1;
    return {
      allowed: true,
      limit: this.max,
      remaining: this.max - state.count,
      retryAfterSeconds: 0,
    };
  }

  private makeRoom(timestamp: number): void {
    for (const [key, state] of this.windows) {
      if (timestamp - state.start >= this.windowMs) this.windows.delete(key);
    }
    while (this.windows.size >= this.maxKeys) {
      const oldest = this.windows.keys().next().value;
      if (oldest === undefined) break;
      this.windows.delete(oldest);
    }
  }
}

export function clientKey(request: Request): string {
  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) {
    const first = forwarded.split(",")[0]?.trim();
    if (first) return first;
  }
  const realIp = request.headers.get("x-real-ip")?.trim();
  return realIp && realIp.length > 0 ? realIp : "unknown";
}
