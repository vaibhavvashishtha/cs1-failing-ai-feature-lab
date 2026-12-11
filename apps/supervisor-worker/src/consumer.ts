// LAB 2 · Message broker: supervisor approvals that are never lost and never applied twice. Reference solution.
// Contract: labs/lab2-message-broker.md
import type { Broker, Delivery, KeyValueStore } from "../../../packages/platform/src/index.js";

export interface ApprovalEvent { eventId: string; taskId: string; decision: "APPROVE" | "REJECT"; supervisor: string }

export interface ConsumerDeps {
  broker: Broker;
  store: KeyValueStore;
  apply: (e: ApprovalEvent) => Promise<void>;
  topic: string;
  group: string;
  maxAttempts: number;
  dedupeTtlSec?: number;
}

export interface BatchResult { processed: number; duplicates: number; retried: number; deadLettered: number }

const str = (v: unknown) => typeof v === "string" && v.trim().length > 0;

export function parseApproval(payload: unknown): ApprovalEvent | null {
  if (!payload || typeof payload !== "object") return null;
  const p = payload as Record<string, unknown>;
  if (!str(p.eventId) || !str(p.taskId) || !str(p.supervisor)) return null;
  if (p.decision !== "APPROVE" && p.decision !== "REJECT") return null;
  return { eventId: p.eventId as string, taskId: p.taskId as string, decision: p.decision, supervisor: p.supervisor as string };
}

export async function processBatch(deps: ConsumerDeps, max = 10): Promise<BatchResult> {
  const result: BatchResult = { processed: 0, duplicates: 0, retried: 0, deadLettered: 0 };
  const dlq = `${deps.topic}.dlq`;
  const deliveries: Delivery[] = await deps.broker.receive(deps.topic, deps.group, { max });
  for (const d of deliveries) {
    const event = parseApproval(d.payload);
    if (!event) {                                   // poison message: retrying can never fix it
      await deps.broker.publish(dlq, { reason: "INVALID_PAYLOAD", attempts: d.attempt, original: d.payload }, { key: d.key });
      await deps.broker.ack(d);
      result.deadLettered++;
      continue;
    }
    const marker = `processed:${event.eventId}`;
    if (await deps.store.get(marker)) {             // seen before (producer retry or redelivery): ack, do nothing
      await deps.broker.ack(d);
      result.duplicates++;
      continue;
    }
    try {
      await deps.apply(event);                                         // 1. side effect
      await deps.store.set(marker, "1", { ttlSec: deps.dedupeTtlSec ?? 86_400 }); // 2. remember it (shared store)
      await deps.broker.ack(d);                                        // 3. only now tell the broker we're done
      result.processed++;
    } catch (err) {
      if (d.attempt >= deps.maxAttempts) {
        await deps.broker.publish(dlq, { reason: "MAX_ATTEMPTS", error: String((err as Error)?.message ?? err), attempts: d.attempt, original: d.payload }, { key: d.key });
        await deps.broker.ack(d);
        result.deadLettered++;
      } else {
        await deps.broker.nack(d);
        result.retried++;
      }
    }
  }
  return result;
}
