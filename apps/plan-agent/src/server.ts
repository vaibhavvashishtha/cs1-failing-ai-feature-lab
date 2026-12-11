// Plan Answer Agent service (Catalogue team), port 4201. An A2A-style agent: a card and one JSON-RPC method.
import Fastify from "fastify";
import { randomUUID } from "node:crypto";
import { AGENT_CARD, type AgentResult } from "./a2a.js";
import { compose, catalogVersion, MODEL_NAME } from "./model.js";

const port = Number(process.env.PLAN_AGENT_PORT ?? 4201);
const app = Fastify({ logger: false });

app.get("/.well-known/agent-card.json", async () => AGENT_CARD);
app.get("/health", async () => ({ ok: true, chaos: process.env.CHAOS ?? "none", model: MODEL_NAME }));

app.post("/", async (req, reply) => {
  const body: any = req.body ?? {};
  if (body.method !== "message/send") return reply.code(400).send({ jsonrpc: "2.0", id: body.id, error: { code: -32601, message: "method not found" } });
  const question = String(body.params?.message?.parts?.[0]?.text ?? "").trim();
  if (!question) return reply.code(422).send({ jsonrpc: "2.0", id: body.id, error: { code: -32602, message: "message.parts[0].text is required" } });
  try {
    const r = await compose(question);
    const result: AgentResult = {
      taskId: randomUUID(), catalogVersion: catalogVersion(), model: MODEL_NAME,
      ...(r.outcome === "ANSWER"
        ? { state: r.confidence >= 0.7 ? "COMPLETED" : "INPUT_REQUIRED", outcome: "ANSWER", text: r.text, citations: r.citations, confidence: r.confidence }
        : { state: "REJECTED", outcome: r.outcome, reason: r.reason, citations: [] }),
    };
    return { jsonrpc: "2.0", id: body.id, result };
  } catch (e: any) {
    return reply.code(e?.status ?? 500).send({ jsonrpc: "2.0", id: body.id, error: { code: -32000, message: String(e?.message ?? e) } });
  }
});

app.listen({ port, host: "127.0.0.1" }).then(() =>
  console.log(`Plan Answer Agent on http://localhost:${port}  model=${MODEL_NAME}  chaos=${process.env.CHAOS ?? "none"}`));
