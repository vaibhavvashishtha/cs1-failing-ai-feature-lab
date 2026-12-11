// Adapter contract tests: the in-memory stand-ins and real Redis behave the same. Runs against Redis only when REDIS_URL is set.
import { describe, it, expect, afterAll } from "vitest";
import { MemoryKV, RedisKV, MemoryBroker, RedisStreamsBroker, type KeyValueStore, type Broker } from "@lab/packages/platform/src/index.ts";

const url = process.env.REDIS_URL;
const run = `t${Date.now()}:`;
const kvs: [string, () => KeyValueStore][] = [["memory", () => new MemoryKV()]];
const brokers: [string, () => Broker][] = [["memory", () => new MemoryBroker(Date.now, 200)]];
if (url) { kvs.push(["redis", () => new RedisKV(url, run)]); brokers.push(["redis", () => new RedisStreamsBroker(url, run)]); }
const open: { close(): Promise<void> }[] = [];
afterAll(async () => { for (const o of open) await o.close(); });

describe.each(kvs)("KV contract · %s", (_n, make) => {
  it("set/get/ttl/incr/expire/NX", async () => {
    const kv = make(); open.push(kv);
    expect(await kv.get("a")).toBeNull();
    expect(await kv.set("a", "1", { ttlSec: 30 })).toBe(true);
    expect(await kv.set("a", "2", { onlyIfAbsent: true })).toBe(false);
    expect(await kv.get("a")).toBe("1");
    const ttl = await kv.ttl("a"); expect(ttl).toBeGreaterThan(0); expect(ttl).toBeLessThanOrEqual(30);
    expect(await kv.incr("n")).toBe(1); expect(await kv.incr("n")).toBe(2);
    expect(await kv.ttl("n")).toBe(-1); await kv.expire("n", 10); expect(await kv.ttl("n")).toBeGreaterThan(0);
    expect(await kv.ttl("missing")).toBe(-2);
  });
});

describe.each(brokers)("Broker contract · %s", (_n, make) => {
  it("publish/receive/ack/nack/redelivery counts attempts", async () => {
    const b = make(); open.push(b);
    await b.publish("approvals", { eventId: "e1" }, { key: "t1" });
    const [d1] = await b.receive("approvals", "g", { visibilityMs: 200 });
    expect(d1).toMatchObject({ attempt: 1, key: "t1", payload: { eventId: "e1" } });
    await b.nack(d1);
    const [d2] = await b.receive("approvals", "g", { visibilityMs: 200 });
    expect(d2.attempt).toBe(2);
    // crash: never acked → comes back after the visibility timeout
    await new Promise((r) => setTimeout(r, 300));
    const [d3] = await b.receive("approvals", "g", { visibilityMs: 200 });
    expect(d3.attempt).toBe(3);
    await b.ack(d3);
    expect(await b.receive("approvals", "g", { visibilityMs: 200 })).toHaveLength(0);
    expect(await b.depth("approvals", "g")).toBe(0);
  });
});
