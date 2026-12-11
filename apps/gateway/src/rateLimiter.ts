// LAB 3 · Redis (part 2): a per-client rate limit, shared by every gateway instance.
// Contract (the hidden tests check every line of it): labs/lab3-redis.md
import type { KeyValueStore } from "../../../packages/platform/src/index.js";

export interface RateLimiterDeps { kv: KeyValueStore; limit: number; windowSec: number; now?: () => number }
export interface RateDecision { allowed: boolean; remaining: number; retryAfterSec: number }

export function createRateLimiter(deps: RateLimiterDeps) {
  const counts = new Map<string, { window: number; count: number }>();
  const now = deps.now ?? Date.now;
  return {
    async check(clientId: string): Promise<RateDecision> {
      const window = Math.floor(now() / 1000 / deps.windowSec);
      const c = counts.get(clientId);
      const count = c && c.window === window ? c.count + 1 : 1;
      counts.set(clientId, { window, count });
      const allowed = count <= deps.limit;
      return { allowed, remaining: Math.max(0, deps.limit - count), retryAfterSec: allowed ? 0 : deps.windowSec };
    },
  };
}
