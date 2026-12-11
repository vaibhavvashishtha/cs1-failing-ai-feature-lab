// Lab 3 · Incident INC-3 (day 3, 10:15): Prepaid 299 went from ₹299 to ₹319 on day 1. Two days later the panel still said ₹299.
// Same day: one looping script called /ask 40,000 times and burned the month's model budget. Red on main.
import { describe, it, expect } from "vitest";
import { MemoryKV } from "@lab/packages/platform/src/index.ts";
import { createAnswerCache } from "@lab/apps/gateway/src/answerCache.ts";
import { createRateLimiter } from "@lab/apps/gateway/src/rateLimiter.ts";
import type { AgentResult } from "@lab/apps/plan-agent/src/a2a.ts";

const priced = (inr: number, v: string): AgentResult => ({ taskId: "t", state: "COMPLETED", outcome: "ANSWER", text: `Prepaid 299 costs ₹${inr}.`,
  citations: [{ recordId: "PLAN-PRE-299", version: 5, field: "priceINR", value: inr }], confidence: 0.9, catalogVersion: v, model: "scripted-v7" });

describe("INC-3 · stale answers and runaway cost", () => {
  it("a catalogue change reaches the panel at once", async () => {
    const kv = new MemoryKV();
    let version = "2026-12-01";
    const cache = createAnswerCache({ kv, ttlSec: 3600, getCatalogVersion: async () => version });
    await cache.getOrCompute("What does prepaid 299 cost?", async () => priced(299, version));
    version = "2026-12-10"; // the catalogue team published the new price
    const r = await cache.getOrCompute("What does prepaid 299 cost?", async () => priced(319, version));
    expect(r.result.text).toContain("₹319");
  });

  it("a looping client is cut off after its limit", async () => {
    const limiter = createRateLimiter({ kv: new MemoryKV(), limit: 5, windowSec: 60, now: () => 1_000_000 });
    const decisions = [];
    for (let i = 0; i < 7; i++) decisions.push(await limiter.check("looping-script"));
    expect(decisions.map((d) => d.allowed)).toEqual([true, true, true, true, true, false, false]);
  });
});
