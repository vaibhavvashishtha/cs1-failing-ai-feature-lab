# Lab 2 · Message broker: never lose an approval, never apply it twice

**Incident INC-2, day 1, 18:40.** Kiran approved a paused answer (D7, the 599 plan). The network retried the request, both copies
reached the worker, and the customer got the plan change SMS twice. An hour later the SMS gateway timed out during another
approval: the worker had already acked the message, so the approval was simply gone.

## Replay it (5 min)

```
npm run lab -- 2               # red: two SMS for one approval; the approval lost on the SMS blip
npm run up                     # T1; then open the UI (npm run ui, T0): ask "How much data on the 599 plan?", Approve
                               # the approvals pane fires the POST twice, like a retrying network: watch "SMS sent 2×"
```

## Think first, without AI (5 min)

In `NOTES.md`: (1) when exactly should a consumer ack, (2) what makes a duplicate harmless, (3) what to do with a message that
fails every time, and with one that can never be valid.

## The contract (`apps/supervisor-worker/src/consumer.ts`)

The broker is at-least-once: anything not acked comes back (after `nack`, or after the visibility timeout if a worker dies).

1. `parseApproval(payload)` returns the event only if `eventId`, `taskId`, `supervisor` are non-empty strings and
   `decision` is `APPROVE` or `REJECT`; otherwise `null`.
2. Invalid payload → publish `{ reason: "INVALID_PAYLOAD", attempts, original }` to `${topic}.dlq`, ack, count `deadLettered`.
   Never retry a poison message.
3. Duplicate → if the **shared store** has `processed:<eventId>`, ack and count `duplicates`. An in-process `Set` is not enough:
   a restarted or second worker doesn't share it.
4. Otherwise `apply(event)`, then `store.set("processed:<eventId>", "1", { ttlSec: dedupeTtlSec ?? 86400 })`, then ack.
   **Ack last.** Count `processed`.
5. `apply` throws → if `attempt >= maxAttempts` publish `{ reason: "MAX_ATTEMPTS", error, attempts, original }` to the DLQ and
   ack (`deadLettered`); else `nack` (`retried`).
6. One bad message never stops the rest of the batch.

## Build it

```
npm run lab -- 2
SMS_DOWN=1 npm run up          # approvals retry 3 times then land in approvals.dlq: curl localhost:4400/stats
npm run grade -- 2             # hidden tests, once released (9)
```

Optional, real broker: `npm run infra:up` (or `sudo apt install -y redis-server && redis-server --daemonize yes`), then
`export REDIS_URL=redis://localhost:6379` and `npm run up`: the worker becomes its own process reading a Redis Stream
consumer group (`XREADGROUP`, `XACK`, `XAUTOCLAIM`). Your consumer doesn't change.

## System design angle

Kafka, RabbitMQ, SQS and Redis Streams all give at-least-once delivery. "Exactly once" in practice = at-least-once delivery
+ idempotent processing (a dedupe key in a shared store, or a state machine that ignores repeats). In AI systems, queues
decouple slow model and human-in-the-loop steps from the request path: the panel returns at once, the approval flows async.

Stuck? `npm run step -- lab2-done`.
