// LAB 3 · Redis (part 1): cache model answers. Reference solution.
// Contract: labs/lab3-redis.md
import { createHash } from "node:crypto";
import type { KeyValueStore } from "../../../packages/platform/src/index.js";
import type { AgentResult } from "../../plan-agent/src/a2a.js";

export interface AnswerCacheDeps { kv: KeyValueStore; ttlSec: number; getCatalogVersion: () => Promise<string> }
export type CacheStatus = "HIT" | "MISS";

export const normalize = (q: string) => q.toLowerCase().trim().replace(/\s+/g, " ").replace(/[?!.]+$/, "").trim();

export function cacheKey(question: string, catalogVersion: string): string {
  const h = createHash("sha256").update(normalize(question)).digest("hex").slice(0, 16);
  return `answer:${catalogVersion}:${h}`; // version in the key: a catalogue change makes every old entry unreachable
}

/** Only grounded, confident, finished answers. Never a pause for a supervisor, a rejection or an error. */
export function isCacheable(r: AgentResult): boolean {
  return r.state === "COMPLETED" && r.outcome === "ANSWER" && (r.confidence ?? 0) >= 0.7 && r.citations.length > 0;
}

export function createAnswerCache(deps: AnswerCacheDeps) {
  const inflight = new Map<string, Promise<AgentResult>>(); // single-flight: one model call per key at a time
  return {
    async getOrCompute(question: string, compute: () => Promise<AgentResult>): Promise<{ result: AgentResult; cache: CacheStatus }> {
      const key = cacheKey(question, await deps.getCatalogVersion());
      const hit = await deps.kv.get(key);
      if (hit) return { result: JSON.parse(hit), cache: "HIT" };
      let p = inflight.get(key);
      if (!p) {
        p = (async () => {
          const result = await compute();
          if (isCacheable(result)) await deps.kv.set(key, JSON.stringify(result), { ttlSec: deps.ttlSec });
          return result;
        })().finally(() => inflight.delete(key));
        inflight.set(key, p);
      }
      return { result: await p, cache: "MISS" };
    },
  };
}
