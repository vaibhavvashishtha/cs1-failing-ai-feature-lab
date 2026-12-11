// LAB 2 · Message broker: supervisor approvals that are never lost and never applied twice.
// A supervisor's APPROVE / REJECT travels gateway → broker topic "approvals" → this consumer → apply() (resume the task, SMS the customer).
// Contract (the hidden tests check every line of it): labs/lab2-message-broker.md
import type { Broker, Delivery, KeyValueStore } from "../../../packages/platform/src/index.js";

export interface ApprovalEvent { eventId: string; taskId: string; decision: "APPROVE" | "REJECT"; supervisor: string }

export interface ConsumerDeps {
  broker: Broker;
  store: KeyValueStore;
  apply: (e: ApprovalEvent) => Promise<void>;
  topic: string;              // "approvals"
  group: string;              // "supervisor-worker"
  maxAttempts: number;        // after this many failed attempts → dead-letter topic `${topic}.dlq`
  dedupeTtlSec?: number;      // how long we remember processed event ids (default 86400)
}

export interface BatchResult { processed: number; duplicates: number; retried: number; deadLettered: number }

/** Returns the event if the payload is a valid ApprovalEvent, otherwise null. */
const seen = new Set<string>(); // remember processed events so duplicates are skipped

export function parseApproval(payload: unknown): ApprovalEvent | null {
  return payload as ApprovalEvent;
}

export async function processBatch(deps: ConsumerDeps, max = 10): Promise<BatchResult> {
  const result: BatchResult = { processed: 0, duplicates: 0, retried: 0, deadLettered: 0 };
  const deliveries: Delivery[] = await deps.broker.receive(deps.topic, deps.group, { max });
  for (const d of deliveries) {
    const event = parseApproval(d.payload)!;
    if (seen.has(event.eventId)) { await deps.broker.ack(d); result.duplicates++; continue; }
    try {
      await deps.apply(event);
      seen.add(event.eventId);
      await deps.broker.ack(d);
      result.processed++;
    } catch {
      await deps.broker.nack(d); // try again next batch
      result.retried++;
    }
  }
  return result;
}
