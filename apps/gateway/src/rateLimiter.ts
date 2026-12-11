// LAB 3 · Redis (part 2): a per-client rate limit, shared by every gateway instance. Reference solution.
// Fixed window: INCR rl:<client>:<window> then EXPIRE on the first hit. Atomic in Redis, so N gateways share one count.
import type { KeyValueStore } from "../../../packages/platform/src/index.js";

export interface RateLimiterDeps { kv: KeyValueStore; limit: number; windowSec: number; now?: () => number }
export interface RateDecision { allowed: boolean; remaining: number; retryAfterSec: number }

export function createRateLimiter(deps: RateLimiterDeps) {
  const now = deps.now ?? Date.now;
  return {
    async check(clientId: string): Promise<RateDecision> {
      const t = now() / 1000;
      const window = Math.floor(t / deps.windowSec);
      const key = `rl:${clientId}:${window}`;
      const count = await deps.kv.incr(key);
      if (count === 1) await deps.kv.expire(key, deps.windowSec);
      const allowed = count <= deps.limit;
      const retryAfterSec = allowed ? 0 : Math.max(1, Math.ceil((window + 1) * deps.windowSec - t));
      return { allowed, remaining: Math.max(0, deps.limit - count), retryAfterSec };
    },
  };
}
