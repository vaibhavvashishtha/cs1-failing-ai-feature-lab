// Lab 3 hidden tests · the contract in labs/lab3-redis.md.
import { describe, it, expect } from "vitest";
import { MemoryKV } from "@lab/packages/platform/src/index.ts";
import { createAnswerCache, cacheKey, isCacheable } from "@lab/apps/gateway/src/answerCache.ts";
import { createRateLimiter } from "@lab/apps/gateway/src/rateLimiter.ts";
import type { AgentResult } from "@lab/apps/plan-agent/src/a2a.ts";

const res = (over: Partial<AgentResult> = {}): AgentResult => ({ taskId: "t", state: "COMPLETED", outcome: "ANSWER", text: "Prepaid 299 gives 1.5 GB a day.",
  citations: [{ recordId: "PLAN-PRE-299", version: 4, field: "data.perDayGB", value: 1.5 }], confidence: 0.9, catalogVersion: "v1", model: "scripted-v7", ...over });

describe("Lab 3 · cache keys", () => {
  it("H3.1 the key changes with the catalogue version and starts with answer:", () => {
    expect(cacheKey("q", "v1")).not.toBe(cacheKey("q", "v2"));
    expect(cacheKey("q", "v1").startsWith("answer:")).toBe(true);
  });
  it("H3.2 the same question asked differently (case, spaces, trailing ?) hits the same key", () => {
    expect(cacheKey("  How much data on PREPAID 299?  ", "v1")).toBe(cacheKey("how much  data on prepaid 299", "v1"));
  });
  it("H3.3 different questions get different keys", () => {
    expect(cacheKey("prepaid 299 data", "v1")).not.toBe(cacheKey("prepaid 399 data", "v1"));
  });
});

describe("Lab 3 · what may be cached", () => {
  it("H3.4 a confident, cited, completed answer is cacheable", () => { expect(isCacheable(res())).toBe(true); });
  it("H3.5 never cache a pause for a supervisor, a rejection, or an uncited answer", () => {
    expect(isCacheable(res({ state: "INPUT_REQUIRED", confidence: 0.55 }))).toBe(false);
    expect(isCacheable(res({ state: "REJECTED", outcome: "NO_RECORD", citations: [], text: undefined }))).toBe(false);
    expect(isCacheable(res({ state: "REJECTED", outcome: "OUT_OF_SCOPE", citations: [] }))).toBe(false);
    expect(isCacheable(res({ citations: [] }))).toBe(false);
  });
  it("H3.6 getOrCompute doesn't store an INPUT_REQUIRED result (the next customer must get a fresh decision)", async () => {
    const kv = new MemoryKV(); let calls = 0;
    const cache = createAnswerCache({ kv, ttlSec: 60, getCatalogVersion: async () => "v1" });
    for (let i = 0; i < 2; i++) await cache.getOrCompute("599 plan data", async () => { calls++; return res({ state: "INPUT_REQUIRED", confidence: 0.55 }); });
    expect(calls).toBe(2);
  });
});

describe("Lab 3 · TTL and stampede", () => {
  it("H3.7 entries are written with the TTL", async () => {
    const kv = new MemoryKV();
    const cache = createAnswerCache({ kv, ttlSec: 120, getCatalogVersion: async () => "v1" });
    await cache.getOrCompute("q1", async () => res());
    const ttl = await kv.ttl(cacheKey("q1", "v1"));
    expect(ttl).toBeGreaterThan(0);
    expect(ttl).toBeLessThanOrEqual(120);
  });
  it("H3.8 second ask is a HIT and doesn't call the model", async () => {
    const kv = new MemoryKV(); let calls = 0;
    const cache = createAnswerCache({ kv, ttlSec: 60, getCatalogVersion: async () => "v1" });
    const a = await cache.getOrCompute("q", async () => { calls++; return res(); });
    const b = await cache.getOrCompute("Q?", async () => { calls++; return res(); });
    expect([a.cache, b.cache, calls]).toEqual(["MISS", "HIT", 1]);
  });
  it("H3.9 ten concurrent misses for the same question call the model once (single-flight)", async () => {
    const kv = new MemoryKV(); let calls = 0;
    const cache = createAnswerCache({ kv, ttlSec: 60, getCatalogVersion: async () => "v1" });
    const slow = async () => { calls++; await new Promise((r) => setTimeout(r, 50)); return res(); };
    const all = await Promise.all(Array.from({ length: 10 }, () => cache.getOrCompute("hot question", slow)));
    expect(calls).toBe(1);
    expect(all.every((x) => x.result.text === res().text)).toBe(true);
  });
  it("H3.10 a failed model call isn't cached and doesn't poison later calls", async () => {
    const kv = new MemoryKV(); let n = 0;
    const cache = createAnswerCache({ kv, ttlSec: 60, getCatalogVersion: async () => "v1" });
    await expect(cache.getOrCompute("q", async () => { n++; throw new Error("503"); })).rejects.toThrow("503");
    const r = await cache.getOrCompute("q", async () => { n++; return res(); });
    expect(r.cache).toBe("MISS"); expect(n).toBe(2);
  });
});

describe("Lab 3 · rate limiter", () => {
  it("H3.11 remaining counts down and retryAfterSec says when the window ends", async () => {
    let t = 120_000; // 120 s: the start of a 60 s window
    const rl = createRateLimiter({ kv: new MemoryKV(() => t), limit: 2, windowSec: 60, now: () => t });
    expect(await rl.check("a")).toEqual({ allowed: true, remaining: 1, retryAfterSec: 0 });
    expect(await rl.check("a")).toEqual({ allowed: true, remaining: 0, retryAfterSec: 0 });
    t = 140_000;
    expect(await rl.check("a")).toEqual({ allowed: false, remaining: 0, retryAfterSec: 40 });
  });
  it("H3.12 a new window lets the client in again", async () => {
    let t = 0;
    const rl = createRateLimiter({ kv: new MemoryKV(() => t), limit: 1, windowSec: 10, now: () => t });
    await rl.check("a"); expect((await rl.check("a")).allowed).toBe(false);
    t = 10_000; expect((await rl.check("a")).allowed).toBe(true);
  });
  it("H3.13 clients are limited separately", async () => {
    const rl = createRateLimiter({ kv: new MemoryKV(), limit: 1, windowSec: 60, now: () => 0 });
    await rl.check("loop"); await rl.check("loop");
    expect((await rl.check("panel")).allowed).toBe(true);
  });
  it("H3.14 two gateway instances share one count through the store (no in-process counters)", async () => {
    const kv = new MemoryKV();
    const a = createRateLimiter({ kv, limit: 3, windowSec: 60, now: () => 0 });
    const b = createRateLimiter({ kv, limit: 3, windowSec: 60, now: () => 0 });
    const r = [await a.check("x"), await b.check("x"), await a.check("x"), await b.check("x")];
    expect(r.map((d) => d.allowed)).toEqual([true, true, true, false]);
  });
  it("H3.15 the counter key expires with the window (uses EXPIRE)", async () => {
    const kv = new MemoryKV();
    const rl = createRateLimiter({ kv, limit: 3, windowSec: 60, now: () => 0 });
    await rl.check("x");
    expect(kv.log.some((l) => l.startsWith("EXPIRE ") || / EX \d+/.test(l))).toBe(true);
  });
});
