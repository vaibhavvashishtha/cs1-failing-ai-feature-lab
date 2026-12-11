// Lab 2 · Incident INC-2 (day 1, 18:40): Kiran approved a paused answer once; the customer got the plan change SMS twice.
// Another approval vanished when the SMS gateway timed out. These tests replay both. Red on main.
import { describe, it, expect } from "vitest";
import { MemoryBroker, MemoryKV } from "@lab/packages/platform/src/index.ts";
import { processBatch, type ApprovalEvent } from "@lab/apps/supervisor-worker/src/consumer.ts";

const approval = (eventId: string): ApprovalEvent => ({ eventId, taskId: "task-D7", decision: "APPROVE", supervisor: "kiran" });

describe("INC-2 · approvals: never twice, never lost", () => {
  it("a producer retry (same eventId twice) sends one SMS, not two", async () => {
    const broker = new MemoryBroker(), store = new MemoryKV(), applied: string[] = [];
    await broker.publish("approvals", approval("evt-1"), { key: "task-D7" });
    await broker.publish("approvals", approval("evt-1"), { key: "task-D7" }); // the network retried
    await processBatch({ broker, store, apply: async (e) => { applied.push(e.eventId); }, topic: "approvals", group: "w", maxAttempts: 3 });
    expect(applied).toEqual(["evt-1"]);
  });

  it("an SMS gateway blip delays the approval; it doesn't lose it", async () => {
    const broker = new MemoryBroker(), store = new MemoryKV(), applied: string[] = [];
    let fail = true;
    const apply = async (e: ApprovalEvent) => { if (fail) { fail = false; throw new Error("SMS gateway timeout"); } applied.push(e.eventId); };
    await broker.publish("approvals", approval("evt-2"), { key: "task-D7" });
    const deps = { broker, store, apply, topic: "approvals", group: "w", maxAttempts: 3 };
    await processBatch(deps).catch(() => {});
    await processBatch(deps).catch(() => {});
    expect(applied).toEqual(["evt-2"]);
  });
});
