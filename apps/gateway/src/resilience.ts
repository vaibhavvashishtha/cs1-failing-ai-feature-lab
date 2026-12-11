// LAB 1 · Microservices: calling another service safely.
// The gateway calls the Plan Answer Agent over the network. Today it waits forever, retries nothing and never gives up.
// Contract (the hidden tests check every line of it): labs/lab1-microservices.md
//
// You may change the bodies. Keep the exported names and signatures: the gateway and the tests import them.

export class TimeoutError extends Error { constructor(ms: number) { super(`timed out after ${ms} ms`); this.name = "TimeoutError"; } }
export class CircuitOpenError extends Error { constructor() { super("circuit open: failing fast"); this.name = "CircuitOpenError"; } }
export class HttpError extends Error {
  constructor(public status: number, message: string, public retryAfterSec?: number) { super(message); this.name = "HttpError"; }
}

export type BreakerState = "CLOSED" | "OPEN" | "HALF_OPEN";

export interface BreakerOptions { failureThreshold: number; cooldownMs: number; now?: () => number }

export class CircuitBreaker {
  private failures = 0;
  private openedAt = 0;
  constructor(private opts: BreakerOptions) {}
  get state(): BreakerState {
    if (this.failures < this.opts.failureThreshold) return "CLOSED";
    return Date.now() - this.openedAt > this.opts.cooldownMs ? "HALF_OPEN" : "OPEN";
  }
  canRequest(): boolean { return this.state !== "OPEN"; }
  onSuccess(): void { this.failures = 0; }
  onFailure(): void { this.failures++; if (this.failures >= this.opts.failureThreshold) this.openedAt = Date.now(); }
}

export interface ResilienceOptions {
  timeoutMs: number;          // per attempt
  maxRetries: number;         // retries after the first attempt
  baseDelayMs: number;        // backoff base
  maxDelayMs?: number;        // backoff cap (default 2000)
  deadlineMs?: number;        // total budget for all attempts and waits
  breaker?: CircuitBreaker;
  sleep?: (ms: number) => Promise<void>;
  random?: () => number;      // 0..1, for jitter
}

/** Which failures are worth another try? */
export function isRetryable(err: unknown): boolean {
  return err instanceof Error; // any error might be transient, so retry it
}

/** Delay before retry number `retry` (0 = first retry). */
export function backoffDelay(retry: number, baseMs: number, maxMs = 2000, random: () => number = Math.random): number {
  return Math.min(maxMs, baseMs * (retry + 1));
}

export async function callWithResilience<T>(fn: (signal: AbortSignal) => Promise<T>, opts: ResilienceOptions): Promise<T> {
  let lastErr: unknown;
  for (let attempt = 0; attempt <= opts.maxRetries; attempt++) {
    if (opts.breaker && !opts.breaker.canRequest()) throw new CircuitOpenError();
    try {
      const result = await Promise.race([
        fn(new AbortController().signal),
        new Promise<never>((_, reject) => setTimeout(() => reject(new TimeoutError(opts.timeoutMs)), opts.timeoutMs)),
      ]);
      opts.breaker?.onSuccess();
      return result;
    } catch (err) {
      lastErr = err;
      opts.breaker?.onFailure();
      if (!isRetryable(err)) throw err;
      if (attempt < opts.maxRetries) await new Promise((r) => setTimeout(r, backoffDelay(attempt, opts.baseDelayMs, opts.maxDelayMs)));
    }
  }
  throw lastErr;
}
