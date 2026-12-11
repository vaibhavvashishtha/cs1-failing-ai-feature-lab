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
  constructor(private opts: BreakerOptions) {}
  get state(): BreakerState { return "CLOSED"; }      // TODO Lab 1
  canRequest(): boolean { return true; }              // TODO Lab 1
  onSuccess(): void {}                                // TODO Lab 1
  onFailure(): void {}                                // TODO Lab 1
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
  return false; // TODO Lab 1
}

/** Delay before retry number `retry` (0 = first retry). */
export function backoffDelay(retry: number, baseMs: number, maxMs = 2000, random: () => number = Math.random): number {
  return 0; // TODO Lab 1
}

export async function callWithResilience<T>(fn: (signal: AbortSignal) => Promise<T>, opts: ResilienceOptions): Promise<T> {
  // Today: one call, no timeout, no retry, no breaker. This is why the care floor froze on Friday.
  return fn(new AbortController().signal);
}
