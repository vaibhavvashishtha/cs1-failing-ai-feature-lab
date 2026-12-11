// Lab 2 hidden tests · the contract in labs/lab2-message-broker.md.
import { describe, it, expect } from "vitest";
import { MemoryBroker, MemoryKV, type Delivery } from "@lab/packages/platform/src/index.ts";
import { processBatch, parseApproval, type ApprovalEvent } from "@lab/apps/supervisor-worker/src/consumer.ts";

const ev = (eventId: string, taskId = "task-1"): ApprovalEvent => ({ eventId, taskId, decision: "APPROVE", supervisor: "kiran" });
const base = (over: Partial<Parameters<typeof processBatch>[0]> = {}) => {
  const broker = new MemoryBroker(), store = new MemoryKV(), applied: string[] = [];
  return { broker, store, applied, deps: { broker, store, apply: async (e: ApprovalEvent) => { applied.push(e.eventId); }, topic: "approvals", group: "w", maxAttempts: 3, ...over } };
};

describe("Lab 2 · validation", () => {
  it("H2.1 parseApproval accepts a valid event and rejects broken ones", () => {
    expect(parseApproval(ev("e1"))).toEqual(ev("e1"));
    expect(parseApproval({ ...ev("e1"), decision: "MAYBE" })).toBeNull();
    expect(parseApproval({ taskId: "t", decision: "APPROVE", supervisor: "k" })).toBeNull();
    expect(parseApproval("APPROVE")).toBeNull();
    expect(parseApproval(null)).toBeNull();
  });
  it("H2.2 a poison message goes straight to approvals.dlq (no retries) and is acked", async () => {
    const t = base();
    await t.broker.publish("approvals", { hello: "world" });
    const r = await processBatch(t.deps);
    expect(r.deadLettered).toBe(1);
    const dlq = await t.broker.peek("approvals.dlq");
    expect(dlq).toHaveLength(1);
    expect((dlq[0].payload as any).reason).toBe("INVALID_PAYLOAD");
    expect(await t.broker.depth("approvals", "w")).toBe(0);
  });
});

describe("Lab 2 · at-least-once, effectively once", () => {
  it("H2.3 ack happens after apply, never before", async () => {
    const t = base();
    const order: string[] = [];
    const realAck = t.broker.ack.bind(t.broker);
    t.broker.ack = async (d: Delivery) => { order.push("ack"); return realAck(d); };
    t.deps.apply = async () => { order.push("apply"); };
    await t.broker.publish("approvals", ev("e1"));
    await processBatch(t.deps);
    expect(order).toEqual(["apply", "ack"]);
  });
  it("H2.4 dedupe survives a restart: a new consumer with the same shared store skips a redelivered event", async () => {
    let now = 0;
    const broker = new MemoryBroker(() => now, 1000), store = new MemoryKV(() => now), applied: string[] = [];
    await broker.publish("approvals", ev("e1"));
    // worker A applies, then crashes before it can ack
    const crashingAck = Object.create(broker); crashingAck.ack = async () => { throw new Error("pod killed"); };
    await processBatch({ broker: crashingAck, store, apply: async (e) => { applied.push("A:" + e.eventId); }, topic: "approvals", group: "w", maxAttempts: 3 }).catch(() => {});
    now = 5000; // visibility timeout passed: the broker redelivers to worker B
    const r = await processBatch({ broker, store, apply: async (e) => { applied.push("B:" + e.eventId); }, topic: "approvals", group: "w", maxAttempts: 3 });
    expect(applied).toEqual(["A:e1"]);
    expect(r.duplicates).toBe(1);
    expect(await broker.depth("approvals", "w")).toBe(0);
  });
  it("H2.5 the dedupe marker expires (TTL), so the store doesn't grow forever", async () => {
    const t = base({ dedupeTtlSec: 3600 });
    await t.broker.publish("approvals", ev("e9"));
    await processBatch(t.deps);
    const keys = t.store.log.filter((l) => l.startsWith("SET "));
    expect(keys.length).toBeGreaterThan(0);
    expect(keys.some((k) => k.includes("e9") && k.includes("EX 3600"))).toBe(true);
  });
  it("H2.6 different events for the same task are each applied", async () => {
    const t = base();
    await t.broker.publish("approvals", ev("e1"));
    await t.broker.publish("approvals", ev("e2"));
    const r = await processBatch(t.deps);
    expect(t.applied).toEqual(["e1", "e2"]);
    expect(r.processed).toBe(2);
  });
});

describe("Lab 2 · retries and the dead-letter queue", () => {
  it("H2.7 a failing apply is nacked (retried), not acked", async () => {
    const t = base({ apply: async () => { throw new Error("SMS down"); } });
    await t.broker.publish("approvals", ev("e1"));
    const r = await processBatch(t.deps);
    expect(r.retried).toBe(1);
    expect(await t.broker.depth("approvals", "w")).toBe(1);
    expect((await t.broker.peek("approvals.dlq")).length).toBe(0);
  });
  it("H2.8 after maxAttempts it goes to approvals.dlq with the reason, error and attempts", async () => {
    const t = base({ apply: async () => { throw new Error("SMS down"); }, maxAttempts: 3 });
    await t.broker.publish("approvals", ev("e1"), { key: "task-1" });
    const totals = { retried: 0, deadLettered: 0 };
    for (let i = 0; i < 4; i++) { const r = await processBatch(t.deps); totals.retried += r.retried; totals.deadLettered += r.deadLettered; }
    expect(totals).toEqual({ retried: 2, deadLettered: 1 });
    const [d] = await t.broker.peek("approvals.dlq");
    expect(d.payload).toMatchObject({ reason: "MAX_ATTEMPTS", attempts: 3, error: "SMS down", original: ev("e1") });
    expect(await t.broker.depth("approvals", "w")).toBe(0);
  });
  it("H2.9 one bad message doesn't stop the rest of the batch", async () => {
    const t = base();
    t.deps.apply = async (e) => { if (e.eventId === "bad") throw new Error("boom"); t.applied.push(e.eventId); };
    await t.broker.publish("approvals", ev("e1"));
    await t.broker.publish("approvals", ev("bad"));
    await t.broker.publish("approvals", ev("e3"));
    const r = await processBatch(t.deps);
    expect(t.applied).toEqual(["e1", "e3"]);
    expect(r).toMatchObject({ processed: 2, retried: 1 });
  });
});
