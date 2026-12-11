// Lab 1 · Incident INC-1 (day 1, 18:05): the model provider slowed to 30 s per answer. The gateway waited, every care agent's
// panel froze, and when the provider came back the retries made it worse. These tests replay it. Red on main.
import { describe, it, expect } from "vitest";
import { callWithResilience, CircuitBreaker, CircuitOpenError, HttpError, TimeoutError } from "@lab/apps/gateway/src/resilience.ts";

const never = () => new Promise<never>(() => {});

describe("INC-1 · a slow model must not freeze the care floor", () => {
  it("gives up on a hung call within its time budget", async () => {
    const t = Date.now();
    await expect(callWithResilience(never, { timeoutMs: 100, maxRetries: 1, baseDelayMs: 10 })).rejects.toBeInstanceOf(TimeoutError);
    expect(Date.now() - t).toBeLessThan(1000);
  });

  it("recovers from one transient 503 without the agent noticing", async () => {
    let calls = 0;
    const flaky = async () => { calls++; if (calls === 1) throw new HttpError(503, "upstream 503"); return "answer"; };
    await expect(callWithResilience(flaky, { timeoutMs: 200, maxRetries: 2, baseDelayMs: 5 })).resolves.toBe("answer");
    expect(calls).toBe(2);
  });

  it("stops calling a provider that is down (fails fast instead of piling up)", async () => {
    const breaker = new CircuitBreaker({ failureThreshold: 3, cooldownMs: 60_000 });
    let calls = 0;
    const down = async () => { calls++; throw new HttpError(503, "down"); };
    for (let i = 0; i < 3; i++) await callWithResilience(down, { timeoutMs: 100, maxRetries: 0, baseDelayMs: 1, breaker }).catch(() => {});
    await expect(callWithResilience(down, { timeoutMs: 100, maxRetries: 0, baseDelayMs: 1, breaker })).rejects.toBeInstanceOf(CircuitOpenError);
    expect(calls).toBe(3);
  });
});
