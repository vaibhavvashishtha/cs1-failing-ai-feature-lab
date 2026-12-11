// Key-value store port. Two adapters: MemoryKV (default, zero install) and RedisKV (when REDIS_URL is set).
// The lab code only ever sees this interface, so the same code runs against both. That is the point:
// Redis is an infrastructure choice, not something your business logic should know about.
import { Redis } from "ioredis";

export interface SetOptions { ttlSec?: number; onlyIfAbsent?: boolean }

export interface KeyValueStore {
  get(key: string): Promise<string | null>;
  /** Returns false only when onlyIfAbsent is set and the key already exists (Redis SET NX). */
  set(key: string, value: string, opts?: SetOptions): Promise<boolean>;
  /** Atomic increment (Redis INCR). Missing keys start at 0. */
  incr(key: string): Promise<number>;
  expire(key: string, ttlSec: number): Promise<void>;
  /** Seconds left: -1 when the key has no expiry, -2 when it doesn't exist (same as Redis TTL). */
  ttl(key: string): Promise<number>;
  del(key: string): Promise<void>;
  close(): Promise<void>;
}

export type Clock = () => number;
export const systemClock: Clock = () => Date.now();

export class MemoryKV implements KeyValueStore {
  private data = new Map<string, { value: string; expiresAt?: number }>();
  /** Every command, in order. Tests and the incident replays read it. */
  readonly log: string[] = [];
  constructor(private now: Clock = systemClock) {}

  private live(key: string) {
    const e = this.data.get(key);
    if (e && e.expiresAt !== undefined && e.expiresAt <= this.now()) { this.data.delete(key); return undefined; }
    return e;
  }
  async get(key: string) { this.log.push(`GET ${key}`); return this.live(key)?.value ?? null; }
  async set(key: string, value: string, opts: SetOptions = {}) {
    this.log.push(`SET ${key}${opts.ttlSec ? ` EX ${opts.ttlSec}` : ""}${opts.onlyIfAbsent ? " NX" : ""}`);
    if (opts.onlyIfAbsent && this.live(key)) return false;
    this.data.set(key, { value, expiresAt: opts.ttlSec ? this.now() + opts.ttlSec * 1000 : undefined });
    return true;
  }
  async incr(key: string) {
    this.log.push(`INCR ${key}`);
    const e = this.live(key);
    const n = (e ? Number(e.value) : 0) + 1;
    this.data.set(key, { value: String(n), expiresAt: e?.expiresAt });
    return n;
  }
  async expire(key: string, ttlSec: number) {
    this.log.push(`EXPIRE ${key} ${ttlSec}`);
    const e = this.live(key);
    if (e) e.expiresAt = this.now() + ttlSec * 1000;
  }
  async ttl(key: string) {
    const e = this.live(key);
    if (!e) return -2;
    if (e.expiresAt === undefined) return -1;
    return Math.ceil((e.expiresAt - this.now()) / 1000);
  }
  async del(key: string) { this.log.push(`DEL ${key}`); this.data.delete(key); }
  async close() {}
}

export class RedisKV implements KeyValueStore {
  readonly client: Redis;
  constructor(url: string, private prefix = "") {
    this.client = new Redis(url, { lazyConnect: false, maxRetriesPerRequest: 2 });
  }
  private k(key: string) { return this.prefix + key; }
  async get(key: string) { return this.client.get(this.k(key)); }
  async set(key: string, value: string, opts: SetOptions = {}) {
    const args: (string | number)[] = [];
    if (opts.ttlSec) args.push("EX", opts.ttlSec);
    if (opts.onlyIfAbsent) args.push("NX");
    // ioredis accepts the flags as extra arguments
    const r = await (this.client as any).set(this.k(key), value, ...args);
    return r === "OK";
  }
  async incr(key: string) { return this.client.incr(this.k(key)); }
  async expire(key: string, ttlSec: number) { await this.client.expire(this.k(key), ttlSec); }
  async ttl(key: string) { return this.client.ttl(this.k(key)); }
  async del(key: string) { await this.client.del(this.k(key)); }
  async close() { await this.client.quit(); }
}
