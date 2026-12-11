// LAB 1 · Microservices: calling another service safely. Reference solution.
// Contract: labs/lab1-microservices.md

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
  private _state: BreakerState = "CLOSED";
  private trialInFlight = false;
  private now: () => number;
  constructor(private opts: BreakerOptions) { this.now = opts.now ?? Date.now; }

  get state(): BreakerState {
    if (this._state === "OPEN" && this.now() - this.openedAt >= this.opts.cooldownMs) { this._state = "HALF_OPEN"; this.trialInFlight = false; }
    return this._state;
  }
  canRequest(): boolean {
    const s = this.state;
    if (s === "CLOSED") return true;
    if (s === "HALF_OPEN" && !this.trialInFlight) { this.trialInFlight = true; return true; } // exactly one trial
    return false;
  }
  onSuccess(): void { this.failures = 0; this._state = "CLOSED"; this.trialInFlight = false; }
  onFailure(): void {
    if (this.state === "HALF_OPEN") return this.trip();
    this.failures += 1;
    if (this.failures >= this.opts.failureThreshold) this.trip();
  }
  private trip() { this._state = "OPEN"; this.openedAt = this.now(); this.failures = 0; this.trialInFlight = false; }
}

export interface ResilienceOptions {
  timeoutMs: number;
  maxRetries: number;
  baseDelayMs: number;
  maxDelayMs?: number;
  deadlineMs?: number;
  breaker?: CircuitBreaker;
  sleep?: (ms: number) => Promise<void>;
  random?: () => number;
}

/** Timeouts, 5xx and 429 are transient: try again. 4xx means the request itself is wrong: retrying can't help. */
export function isRetryable(err: unknown): boolean {
  if (err instanceof TimeoutError) return true;
  if (err instanceof HttpError) return err.status >= 500 || err.status === 429;
  if (err && typeof err === "object" && (err as any).retryable === true) return true;
  const code = (err as any)?.code ?? (err as any)?.cause?.code;
  return code === "ECONNREFUSED" || code === "ECONNRESET" || code === "UND_ERR_SOCKET";
}

/** Exponential backoff with full jitter: random between 0 and min(cap, base * 2^retry). */
export function backoffDelay(retry: number, baseMs: number, maxMs = 2000, random: () => number = Math.random): number {
  return Math.floor(random() * Math.min(maxMs, baseMs * 2 ** retry));
}

const realSleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

function withTimeout<T>(fn: (signal: AbortSignal) => Promise<T>, ms: number): Promise<T> {
  const ac = new AbortController();
  let timer: NodeJS.Timeout;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => { ac.abort(); reject(new TimeoutError(ms)); }, ms);
  });
  return Promise.race([fn(ac.signal), timeout]).finally(() => clearTimeout(timer));
}

export async function callWithResilience<T>(fn: (signal: AbortSignal) => Promise<T>, opts: ResilienceOptions): Promise<T> {
  const sleep = opts.sleep ?? realSleep, random = opts.random ?? Math.random, maxDelay = opts.maxDelayMs ?? 2000;
  const start = Date.now();
  let lastErr: unknown;
  for (let attempt = 0; attempt <= opts.maxRetries; attempt++) {
    if (opts.breaker && !opts.breaker.canRequest()) throw new CircuitOpenError();
    let budget = opts.timeoutMs;
    if (opts.deadlineMs !== undefined) budget = Math.min(budget, opts.deadlineMs - (Date.now() - start));
    if (budget <= 0) break;
    try {
      const value = await withTimeout(fn, budget);
      opts.breaker?.onSuccess();
      return value;
    } catch (err) {
      lastErr = err;
      const retryable = isRetryable(err);
      if (retryable) opts.breaker?.onFailure(); else opts.breaker?.onSuccess(); // a 4xx means the service answered: it's healthy
      if (!retryable || attempt === opts.maxRetries) throw err;
      const ra = err instanceof HttpError && err.status === 429 && err.retryAfterSec !== undefined ? err.retryAfterSec * 1000 : undefined;
      const delay = ra ?? backoffDelay(attempt, opts.baseDelayMs, maxDelay, random);
      if (opts.deadlineMs !== undefined && Date.now() - start + delay >= opts.deadlineMs) throw err;
      await sleep(delay);
    }
  }
  throw lastErr ?? new TimeoutError(opts.timeoutMs);
}
