// Answer Gateway (the panel's backend-for-frontend), port 4400. Wires the five labs together:
// rate limit (Lab 3) → answer cache (Lab 3) → Plan Answer Agent call (Lab 1) → task state in the KV store,
// supervisor approvals published to the broker (Lab 2), consumed by the supervisor worker.
import Fastify from "fastify";
import { randomUUID } from "node:crypto";
import { getKV, getBroker, infraMode } from "../../../packages/platform/src/index.js";
import { askPlanAgent, breaker } from "./planClient.js";
import { createAnswerCache } from "./answerCache.js";
import { createRateLimiter } from "./rateLimiter.js";
import { CircuitOpenError, TimeoutError } from "./resilience.js";
import { CATALOG } from "../../plan-agent/src/answerRule.js";

const port = Number(process.env.GATEWAY_PORT ?? 4400);
const kv = getKV(), broker = getBroker();
const cache = createAnswerCache({ kv, ttlSec: 3600, getCatalogVersion: async () => (await kv.get("catalog:version")) ?? CATALOG.asOf });
const limiter = createRateLimiter({ kv, limit: Number(process.env.RATE_LIMIT ?? 20), windowSec: 60 });
const app = Fastify({ logger: false });

app.addHook("onRequest", async (req, reply) => {
  reply.header("access-control-allow-origin", "*").header("access-control-allow-headers", "content-type,x-client-id").header("access-control-allow-methods", "GET,POST,OPTIONS");
  if (req.method === "OPTIONS") return reply.code(204).send();
});

app.post("/ask", async (req, reply) => {
  const { question } = (req.body ?? {}) as { question?: string };
  const clientId = String(req.headers["x-client-id"] ?? "panel");
  if (!question) return reply.code(422).send({ error: "question is required" });
  const rl = await limiter.check(clientId);
  if (!rl.allowed) return reply.code(429).header("retry-after", String(rl.retryAfterSec)).send({ error: "rate limited", retryAfterSec: rl.retryAfterSec });
  const t = Date.now();
  try {
    const { result, cache: c } = await cache.getOrCompute(question, () => askPlanAgent(question));
    if (result.state === "INPUT_REQUIRED") await kv.set(`task:${result.taskId}`, JSON.stringify({ state: "INPUT_REQUIRED", question, text: result.text }), { ttlSec: 86_400 });
    return { ...result, cache: c, ms: Date.now() - t, breaker: breaker.state };
  } catch (e) {
    if (e instanceof CircuitOpenError) return reply.code(503).send({ error: "answer service unavailable: failing fast", fallback: "Use the plan sheet while we recover.", breaker: breaker.state, ms: Date.now() - t });
    if (e instanceof TimeoutError) return reply.code(504).send({ error: String(e.message), breaker: breaker.state, ms: Date.now() - t });
    return reply.code(502).send({ error: String((e as Error)?.message ?? e), breaker: breaker.state, ms: Date.now() - t });
  }
});

app.post("/approvals", async (req, reply) => {
  const b = (req.body ?? {}) as Record<string, unknown>;
  const event = { eventId: String(b.eventId ?? randomUUID()), taskId: b.taskId, decision: b.decision, supervisor: b.supervisor ?? "kiran" };
  const id = await broker.publish("approvals", event, { key: String(b.taskId) });
  return reply.code(202).send({ accepted: true, messageId: id, eventId: event.eventId });
});

app.get("/tasks/:id", async (req, reply) => {
  const id = (req.params as any).id;
  const t = await kv.get(`task:${id}`);
  if (!t) return reply.code(404).send({ error: "no such task" });
  return { taskId: id, ...JSON.parse(t), sms: Number((await kv.get(`sms:${id}`)) ?? 0) };
});

app.post("/catalog/version", async (req) => {
  const v = String(((req.body ?? {}) as any).version ?? new Date().toISOString().slice(0, 10));
  await kv.set("catalog:version", v);
  return { catalogVersion: v };
});

app.get("/stats", async () => ({
  infra: infraMode(), breaker: breaker.state,
  approvalsPending: await broker.depth("approvals", "supervisor-worker"),
  deadLetters: (await broker.peek("approvals.dlq")).length,
}));

if (!process.env.REDIS_URL || process.env.WORKER_INPROC === "1") {
  // In-memory mode: the broker lives in this process, so the worker must too (a modular monolith).
  // With REDIS_URL the worker runs as its own process: npm run up starts it.
  await import("../../supervisor-worker/src/worker.js");
}

app.listen({ port, host: "127.0.0.1" }).then(() => console.log(`Answer Gateway on http://localhost:${port}  infra=${infraMode()}`));
