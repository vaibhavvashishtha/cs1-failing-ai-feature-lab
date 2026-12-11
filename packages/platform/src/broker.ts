// Message broker port: topics, consumer groups, at-least-once delivery, ack / nack, redelivery after a visibility timeout.
// MemoryBroker is the default (zero install). RedisStreamsBroker is the same contract on Redis Streams
// (XADD, XREADGROUP, XACK, XAUTOCLAIM), used when REDIS_URL is set. Kafka, RabbitMQ and SQS give you the same
// four verbs under different names; the consumer you write in Lab 2 doesn't change.
import { Redis } from "ioredis";
import { randomUUID } from "node:crypto";
import { type Clock, systemClock } from "./kv.js";

export interface Delivery<T = unknown> {
  id: string;            // broker message id
  topic: string;
  group: string;
  key?: string;          // partition / ordering key (here: the task id)
  payload: T;
  attempt: number;       // 1 on first delivery, 2 on the first redelivery, …
}

export interface PublishOptions { key?: string }
export interface ReceiveOptions { max?: number; visibilityMs?: number }

export interface Broker {
  publish(topic: string, payload: unknown, opts?: PublishOptions): Promise<string>;
  /** Pull up to `max` messages for a consumer group. Unacked messages come back after visibilityMs. */
  receive<T = unknown>(topic: string, group: string, opts?: ReceiveOptions): Promise<Delivery<T>[]>;
  ack(d: Delivery): Promise<void>;
  /** Give the message back now (or after delayMs) so it is redelivered with attempt + 1. */
  nack(d: Delivery, opts?: { delayMs?: number }): Promise<void>;
  /** Messages published to the topic that this group has not acked yet. */
  depth(topic: string, group: string): Promise<number>;
  /** Everything ever published to a topic (read-only peek, used for DLQ checks and the UI). */
  peek(topic: string): Promise<{ id: string; key?: string; payload: unknown }[]>;
  close(): Promise<void>;
}

type Msg = { id: string; key?: string; payload: unknown };
type GroupState = { acked: Set<string>; inflight: Map<string, number>; attempts: Map<string, number>; availableAt: Map<string, number> };

export class MemoryBroker implements Broker {
  private topics = new Map<string, Msg[]>();
  private groups = new Map<string, GroupState>();
  readonly log: string[] = [];
  constructor(private now: Clock = systemClock, private defaultVisibilityMs = 30_000) {}

  private g(topic: string, group: string) {
    const k = `${topic}|${group}`;
    let s = this.groups.get(k);
    if (!s) { s = { acked: new Set(), inflight: new Map(), attempts: new Map(), availableAt: new Map() }; this.groups.set(k, s); }
    return s;
  }
  async publish(topic: string, payload: unknown, opts: PublishOptions = {}) {
    const id = randomUUID();
    const list = this.topics.get(topic) ?? [];
    list.push({ id, key: opts.key, payload: structuredClone(payload) });
    this.topics.set(topic, list);
    this.log.push(`PUBLISH ${topic} ${id}`);
    return id;
  }
  async receive<T>(topic: string, group: string, opts: ReceiveOptions = {}) {
    const max = opts.max ?? 10, vis = opts.visibilityMs ?? this.defaultVisibilityMs, t = this.now();
    const s = this.g(topic, group), out: Delivery<T>[] = [];
    for (const m of this.topics.get(topic) ?? []) {
      if (out.length >= max) break;
      if (s.acked.has(m.id)) continue;
      const until = s.inflight.get(m.id);
      if (until !== undefined && until > t) continue;
      if ((s.availableAt.get(m.id) ?? 0) > t) continue;
      const attempt = (s.attempts.get(m.id) ?? 0) + 1;
      s.attempts.set(m.id, attempt);
      s.inflight.set(m.id, t + vis);
      out.push({ id: m.id, topic, group, key: m.key, payload: structuredClone(m.payload) as T, attempt });
      this.log.push(`DELIVER ${topic} ${m.id} attempt=${attempt}`);
    }
    return out;
  }
  async ack(d: Delivery) { const s = this.g(d.topic, d.group); s.acked.add(d.id); s.inflight.delete(d.id); this.log.push(`ACK ${d.topic} ${d.id}`); }
  async nack(d: Delivery, opts: { delayMs?: number } = {}) {
    const s = this.g(d.topic, d.group);
    s.inflight.delete(d.id);
    s.availableAt.set(d.id, this.now() + (opts.delayMs ?? 0));
    this.log.push(`NACK ${d.topic} ${d.id}`);
  }
  async depth(topic: string, group: string) {
    const s = this.g(topic, group);
    return (this.topics.get(topic) ?? []).filter((m) => !s.acked.has(m.id)).length;
  }
  async peek(topic: string) { return structuredClone(this.topics.get(topic) ?? []); }
  async close() {}
}

/** Same contract on Redis Streams. Attempt counts live in a hash so nack + redelivery keeps counting. */
export class RedisStreamsBroker implements Broker {
  readonly client: Redis;
  private consumer = `c-${process.pid}-${randomUUID().slice(0, 6)}`;
  constructor(url: string, private prefix = "cs1:") {
    this.client = new Redis(url, { maxRetriesPerRequest: 2 });
  }
  private s(topic: string) { return `${this.prefix}stream:${topic}`; }
  private async ensureGroup(topic: string, group: string) {
    try { await this.client.xgroup("CREATE", this.s(topic), group, "0", "MKSTREAM"); }
    catch (e: any) { if (!String(e?.message).includes("BUSYGROUP")) throw e; }
  }
  async publish(topic: string, payload: unknown, opts: PublishOptions = {}) {
    const id = await this.client.xadd(this.s(topic), "*", "key", opts.key ?? "", "payload", JSON.stringify(payload));
    return id as string;
  }
  private async attempt(topic: string, group: string, id: string) {
    return this.client.hincrby(`${this.prefix}attempts:${topic}:${group}`, id, 1);
  }
  private async parse(topic: string, group: string, entries: [string, string[]][]) {
    const out: Delivery<any>[] = [];
    for (const [id, fields] of entries) {
      if (!fields) continue;
      const f: Record<string, string> = {};
      for (let i = 0; i < fields.length; i += 2) f[fields[i]] = fields[i + 1];
      out.push({ id, topic, group, key: f.key || undefined, payload: JSON.parse(f.payload), attempt: await this.attempt(topic, group, id) });
    }
    return out;
  }
  async receive<T>(topic: string, group: string, opts: ReceiveOptions = {}) {
    const max = opts.max ?? 10, vis = opts.visibilityMs ?? 30_000;
    await this.ensureGroup(topic, group);
    // 1) messages another consumer took but never acked (crashed): claim them after the visibility timeout
    const claimed: any = await this.client.xautoclaim(this.s(topic), group, this.consumer, vis, "0-0", "COUNT", max);
    let out = await this.parse(topic, group, claimed[1] ?? []);
    // 2) nacked messages: we re-read our own pending list from the start
    const nackKey = `${this.prefix}nacked:${topic}:${group}`;
    const nacked = await this.client.zrangebyscore(nackKey, 0, Date.now());
    for (const id of nacked) {
      if (out.length >= max) break;
      const r = await this.client.xrange(this.s(topic), id, id);
      await this.client.zrem(nackKey, id);
      if (r.length) out.push(...(await this.parse(topic, group, r as any)));
    }
    // 3) new messages
    if (out.length < max) {
      const res: any = await this.client.xreadgroup("GROUP", group, this.consumer, "COUNT", max - out.length, "STREAMS", this.s(topic), ">");
      if (res) out = out.concat(await this.parse(topic, group, res[0][1]));
    }
    return out as Delivery<T>[];
  }
  async ack(d: Delivery) {
    await this.client.xack(this.s(d.topic), d.group, d.id);
    await this.client.hdel(`${this.prefix}attempts:${d.topic}:${d.group}`, d.id);
  }
  async nack(d: Delivery, opts: { delayMs?: number } = {}) {
    // Stays in the pending list (not acked); we schedule it to be re-read.
    await this.client.zadd(`${this.prefix}nacked:${d.topic}:${d.group}`, Date.now() + (opts.delayMs ?? 0), d.id);
  }
  async depth(topic: string, group: string) {
    await this.ensureGroup(topic, group);
    const info: any = await this.client.xinfo("GROUPS", this.s(topic));
    for (const g of info) {
      const o: Record<string, any> = {};
      for (let i = 0; i < g.length; i += 2) o[g[i]] = g[i + 1];
      if (o.name === group) return Number(o.pending ?? 0) + Number(o.lag ?? 0);
    }
    return 0;
  }
  async peek(topic: string) {
    const r: any = await this.client.xrange(this.s(topic), "-", "+");
    return r.map(([id, f]: [string, string[]]) => {
      const o: Record<string, string> = {};
      for (let i = 0; i < f.length; i += 2) o[f[i]] = f[i + 1];
      return { id, key: o.key || undefined, payload: JSON.parse(o.payload) };
    });
  }
  async close() { await this.client.quit(); }
}
