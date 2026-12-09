/** Sliding-window rate limiter per client key (IP). Protects the AI quota from abuse. */
export class RateLimiter {
  private readonly hits = new Map<string, number[]>();

  constructor(
    private readonly limit = 8,
    private readonly windowMs = 60_000,
    private readonly now: () => number = Date.now,
  ) {}

  /** Returns true if the request is allowed. */
  allow(key: string): boolean {
    const time = this.now();
    const recent = (this.hits.get(key) ?? []).filter((t) => time - t < this.windowMs);
    if (recent.length >= this.limit) {
      this.hits.set(key, recent);
      return false;
    }
    recent.push(time);
    this.hits.set(key, recent);
    if (this.hits.size > 5_000) this.prune(time);
    return true;
  }

  private prune(time: number): void {
    for (const [key, list] of this.hits) {
      if (list.every((t) => time - t >= this.windowMs)) this.hits.delete(key);
    }
  }
}

/** Best-effort client IP from proxy headers (Cloud Run and Vercel set x-forwarded-for). */
export function clientKey(headers: Headers): string {
  return headers.get("x-forwarded-for")?.split(",")[0]?.trim() || headers.get("x-real-ip") || "unknown";
}
