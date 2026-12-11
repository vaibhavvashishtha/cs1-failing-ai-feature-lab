// LAB 3 · Redis (part 2): a per-client rate limit, shared by every gateway instance.
// Contract (the hidden tests check every line of it): labs/lab3-redis.md
import type { KeyValueStore } from "../../../packages/platform/src/index.js";

export interface RateLimiterDeps { kv: KeyValueStore; limit: number; windowSec: number; now?: () => number }
export interface RateDecision { allowed: boolean; remaining: number; retryAfterSec: number }

export function createRateLimiter(deps: RateLimiterDeps) {
  return {
    async check(clientId: string): Promise<RateDecision> {
      return { allowed: true, remaining: deps.limit, retryAfterSec: 0 }; // TODO Lab 3
    },
  };
}
