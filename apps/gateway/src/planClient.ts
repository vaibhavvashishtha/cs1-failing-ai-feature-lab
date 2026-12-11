// The gateway's client for the Plan Answer Agent: one A2A message/send over HTTP, wrapped in Lab 1's resilience.
import { randomUUID } from "node:crypto";
import type { AgentResult } from "../../plan-agent/src/a2a.js";
import { callWithResilience, CircuitBreaker, HttpError } from "./resilience.js";

const URL_ = process.env.PLAN_AGENT_URL ?? "http://localhost:4201/";
export const breaker = new CircuitBreaker({ failureThreshold: 5, cooldownMs: 10_000 });

export async function askPlanAgent(question: string): Promise<AgentResult> {
  return callWithResilience(async (signal) => {
    const res = await fetch(URL_, {
      method: "POST", signal, headers: { "content-type": "application/json" },
      body: JSON.stringify({ jsonrpc: "2.0", id: randomUUID(), method: "message/send", params: { message: { role: "user", parts: [{ kind: "text", text: question }] } } }),
    });
    const body: any = await res.json().catch(() => ({}));
    if (!res.ok) {
      const ra = res.headers.get("retry-after");
      throw new HttpError(res.status, body?.error?.message ?? `HTTP ${res.status}`, ra ? Number(ra) : undefined);
    }
    return body.result as AgentResult;
  }, { timeoutMs: Number(process.env.PLAN_TIMEOUT_MS ?? 2000), maxRetries: 1, baseDelayMs: 200, deadlineMs: 3000, breaker });
}
