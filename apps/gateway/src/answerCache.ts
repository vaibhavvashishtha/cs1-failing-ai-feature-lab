// LAB 3 · Redis (part 1): cache model answers. Model calls are the slowest, most expensive hop in the system.
// Contract (the hidden tests check every line of it): labs/lab3-redis.md
import { createHash } from "node:crypto";
import type { KeyValueStore } from "../../../packages/platform/src/index.js";
import type { AgentResult } from "../../plan-agent/src/a2a.js";

export interface AnswerCacheDeps { kv: KeyValueStore; ttlSec: number; getCatalogVersion: () => Promise<string> }
export type CacheStatus = "HIT" | "MISS";

/** Same question → same key. Must change when the plan catalogue changes. */
export function cacheKey(question: string, catalogVersion: string): string {
  return `answer:${catalogVersion}:` + createHash("sha256").update(question).digest("hex").slice(0, 16);
}

/** Which results may be reused for other customers? */
export function isCacheable(r: AgentResult): boolean {
  return r.outcome === "ANSWER";
}

export function createAnswerCache(deps: AnswerCacheDeps) {
  return {
    async getOrCompute(question: string, compute: () => Promise<AgentResult>): Promise<{ result: AgentResult; cache: CacheStatus }> {
      const key = cacheKey(question, await deps.getCatalogVersion());
      const hit = await deps.kv.get(key);
      if (hit) return { result: JSON.parse(hit), cache: "HIT" };
      const result = await compute();
      if (isCacheable(result)) await deps.kv.set(key, JSON.stringify(result), { ttlSec: deps.ttlSec });
      return { result, cache: "MISS" };
    },
  };
}
