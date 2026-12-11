// Lab 1 hidden tests · the contract in labs/lab1-microservices.md. Released by the instructor after the build time.
import { describe, it, expect } from "vitest";
import { callWithResilience, CircuitBreaker, CircuitOpenError, HttpError, TimeoutError, isRetryable, backoffDelay } from "@lab/apps/gateway/src/resilience.ts";

const never = () => new Promise<never>(() => {});
const noSleep = async () => {};

describe("Lab 1 · which failures are retried", () => {
  it("H1.1 timeouts, 5xx and 429 are retryable", () => {
    expect(isRetryable(new TimeoutError(1))).toBe(true);
    expect(isRetryable(new HttpError(503, "x"))).toBe(true);
    expect(isRetryable(new HttpError(500, "x"))).toBe(true);
    expect(isRetryable(new HttpError(429, "x"))).toBe(true);
  });
  it("H1.2 4xx are not: retrying a bad request can't fix it", () => {
    for (const s of [400, 401, 403, 404, 409, 422]) expect(isRetryable(new HttpError(s, "x"))).toBe(false);
  });
  it("H1.3 a 422 is tried exactly once", async () => {
    let calls = 0;
    await expect(callWithResilience(async () => { calls++; throw new HttpError(422, "bad question"); }, { timeoutMs: 100, maxRetries: 3, baseDelayMs: 1, sleep: noSleep })).rejects.toBeInstanceOf(HttpError);
    expect(calls).toBe(1);
  });
  it("H1.4 total attempts = 1 + maxRetries, and the last error is thrown", async () => {
    let calls = 0;
    const err = await callWithResilience(async () => { calls++; throw new HttpError(503, `try ${calls}`); }, { timeoutMs: 100, maxRetries: 3, baseDelayMs: 1, sleep: noSleep }).catch((e) => e);
    expect(calls).toBe(4);
    expect((err as Error).message).toBe("try 4");
  });
});

describe("Lab 1 · timeouts and backoff", () => {
  it("H1.5 each attempt's AbortSignal is aborted when it times out", async () => {
    const signals: AbortSignal[] = [];
    await callWithResilience((s) => { signals.push(s); return never(); }, { timeoutMs: 30, maxRetries: 1, baseDelayMs: 1, sleep: noSleep }).catch(() => {});
    expect(signals).toHaveLength(2);
    expect(signals.every((s) => s.aborted)).toBe(true);
  });
  it("H1.6 backoff is exponential with full jitter, capped", () => {
    expect(backoffDelay(0, 100, 10_000, () => 0.999)).toBeLessThanOrEqual(100);
    expect(backoffDelay(3, 100, 10_000, () => 0.999)).toBeGreaterThan(700);
    expect(backoffDelay(3, 100, 10_000, () => 0.999)).toBeLessThanOrEqual(800);
    expect(backoffDelay(10, 100, 2000, () => 0.999)).toBeLessThanOrEqual(2000);
    expect(backoffDelay(3, 100, 10_000, () => 0)).toBe(0);
  });
  it("H1.7 waits between retries use the backoff (sleep is called with growing caps)", async () => {
    const waits: number[] = [];
    await callWithResilience(async () => { throw new HttpError(503, "x"); }, { timeoutMs: 50, maxRetries: 3, baseDelayMs: 100, maxDelayMs: 10_000, random: () => 0.999, sleep: async (ms) => { waits.push(ms); } }).catch(() => {});
    expect(waits).toHaveLength(3);
    expect(waits[0]).toBeLessThanOrEqual(100);
    expect(waits[2]).toBeGreaterThan(300);
  });
  it("H1.8 a 429 with Retry-After waits that long", async () => {
    const waits: number[] = []; let calls = 0;
    await callWithResilience(async () => { calls++; if (calls === 1) throw new HttpError(429, "slow down", 2); return "ok"; }, { timeoutMs: 50, maxRetries: 2, baseDelayMs: 1, sleep: async (ms) => { waits.push(ms); } });
    expect(waits).toEqual([2000]);
  });
  it("H1.9 the overall deadline is respected", async () => {
    const t = Date.now();
    await callWithResilience(never, { timeoutMs: 200, maxRetries: 10, baseDelayMs: 1, deadlineMs: 350 }).catch(() => {});
    expect(Date.now() - t).toBeLessThan(700);
  });
});

describe("Lab 1 · circuit breaker", () => {
  it("H1.10 opens after failureThreshold consecutive failures; a success resets the count", () => {
    const b = new CircuitBreaker({ failureThreshold: 3, cooldownMs: 1000, now: () => 0 });
    b.onFailure(); b.onFailure(); b.onSuccess(); b.onFailure(); b.onFailure();
    expect(b.state).toBe("CLOSED");
    b.onFailure();
    expect(b.state).toBe("OPEN");
    expect(b.canRequest()).toBe(false);
  });
  it("H1.11 after the cooldown it lets exactly one trial through (HALF_OPEN)", () => {
    let t = 0; const b = new CircuitBreaker({ failureThreshold: 1, cooldownMs: 1000, now: () => t });
    b.onFailure(); expect(b.state).toBe("OPEN");
    t = 999; expect(b.canRequest()).toBe(false);
    t = 1000; expect(b.state).toBe("HALF_OPEN");
    expect(b.canRequest()).toBe(true);
    expect(b.canRequest()).toBe(false);
  });
  it("H1.12 trial success closes it; trial failure opens it again for a new cooldown", () => {
    let t = 0; const b = new CircuitBreaker({ failureThreshold: 1, cooldownMs: 1000, now: () => t });
    b.onFailure(); t = 1000; b.canRequest(); b.onSuccess();
    expect(b.state).toBe("CLOSED");
    b.onFailure(); t = 2000; b.canRequest(); b.onFailure();
    expect(b.state).toBe("OPEN");
    t = 2999; expect(b.canRequest()).toBe(false);
    t = 3000; expect(b.canRequest()).toBe(true);
  });
  it("H1.13 an open breaker fails fast without calling the service", async () => {
    const b = new CircuitBreaker({ failureThreshold: 1, cooldownMs: 60_000 }); b.onFailure();
    let calls = 0;
    await expect(callWithResilience(async () => { calls++; return 1; }, { timeoutMs: 50, maxRetries: 2, baseDelayMs: 1, breaker: b })).rejects.toBeInstanceOf(CircuitOpenError);
    expect(calls).toBe(0);
  });
  it("H1.14 4xx answers don't trip the breaker: the service is up, the request was wrong", async () => {
    const b = new CircuitBreaker({ failureThreshold: 2, cooldownMs: 60_000 });
    for (let i = 0; i < 5; i++) await callWithResilience(async () => { throw new HttpError(404, "no"); }, { timeoutMs: 50, maxRetries: 0, baseDelayMs: 1, breaker: b }).catch(() => {});
    expect(b.state).toBe("CLOSED");
  });
});
