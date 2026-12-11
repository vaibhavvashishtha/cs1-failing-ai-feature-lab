// Supervisor worker: drains the "approvals" topic with Lab 2's consumer and applies each decision.
import { getKV, getBroker, infraMode } from "../../../packages/platform/src/index.js";
import { processBatch, type ApprovalEvent } from "./consumer.js";

const kv = getKV(), broker = getBroker();

/** The side effect: resume the paused task and SMS the customer. Not idempotent on purpose: that's the consumer's job. */
export async function applyDecision(e: ApprovalEvent) {
  if (process.env.SMS_DOWN === "1") throw new Error("SMS gateway timeout");
  const raw = await kv.get(`task:${e.taskId}`);
  const task = raw ? JSON.parse(raw) : { question: "(unknown task)" };
  task.state = e.decision === "APPROVE" ? "COMPLETED" : "REJECTED";
  task.decidedBy = e.supervisor;
  await kv.set(`task:${e.taskId}`, JSON.stringify(task), { ttlSec: 86_400 });
  const sms = await kv.incr(`sms:${e.taskId}`);
  console.log(`[worker] ${e.taskId.slice(0, 8)} → ${task.state} by ${e.supervisor} · SMS #${sms} sent`);
}

const deps = { broker, store: kv, apply: applyDecision, topic: "approvals", group: "supervisor-worker", maxAttempts: 3 };
let busy = false;
setInterval(async () => {
  if (busy) return; busy = true;
  try {
    const r = await processBatch(deps);
    if (r.processed + r.duplicates + r.retried + r.deadLettered) console.log(`[worker] batch`, r);
  } catch (e) { console.error("[worker] batch crashed:", (e as Error).message); }
  finally { busy = false; }
}, 500);
console.log(`Supervisor worker polling "approvals" · infra=${infraMode()}`);
