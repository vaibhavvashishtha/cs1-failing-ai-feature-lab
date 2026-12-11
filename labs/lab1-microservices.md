# Lab 1 · Microservices: call another service without letting it take you down

**Incident INC-1, rollout day 1 (a Friday), 18:05.** The model provider behind the Plan Answer Agent slowed to 30 s per answer. The Answer Gateway
waited on every call. Within four minutes every care agent's panel was frozen, and when the provider came back, the pile of
waiting calls hit it at once and knocked it over again.

## Replay it (5 min)

```
CHAOS=slow npm run up          # T1: plan agent answers in 8 s
npm run ask -- --times 3       # T2: each ask waits the full 8 s (the gateway has no timeout)
npm run lab -- 1               # the incident as tests: red
```

## Think first, without AI (5 min)

Write three lines in `NOTES.md`: (1) what the gateway should do when a call is slow, (2) which failures deserve a retry and
which never do, (3) what "stop calling a service that is down" means and how you'd know it's back.

## The contract (`apps/gateway/src/resilience.ts`, the only file you need)

1. **Timeout per attempt.** Each attempt gets its own `AbortSignal`; after `timeoutMs` abort it and fail with `TimeoutError`.
   Don't wait for the hung call to finish.
2. **Retry only what is transient.** `isRetryable`: `TimeoutError`, `HttpError` 5xx and 429 → yes; other 4xx → no (also errors
   with `retryable: true` or network codes `ECONNREFUSED` / `ECONNRESET`).
3. **Attempts.** At most `1 + maxRetries`. Throw the last attempt's error.
4. **Backoff with full jitter.** `backoffDelay(retry, base, max, random)` = `floor(random() × min(max, base × 2^retry))`.
   Use `opts.sleep` and `opts.random` when given. A 429 with `retryAfterSec` waits exactly that long instead.
5. **Deadline.** With `deadlineMs`, never start a wait or an attempt that would overrun the total budget.
6. **Circuit breaker.** `CLOSED` → `OPEN` after `failureThreshold` consecutive failures (a success resets the count).
   `OPEN` → `canRequest()` is false until `cooldownMs` has passed, then `HALF_OPEN` lets **exactly one** trial through.
   Trial success → `CLOSED`; trial failure → `OPEN` with a fresh cooldown. Use `opts.now` when given.
7. **Wiring.** `callWithResilience` checks `breaker.canRequest()` before every attempt (`CircuitOpenError` if not, without
   calling the service). Retryable failures count as breaker failures; a 4xx is a healthy service saying no, so it doesn't.

## Build it

Commit what you have first. Then use Claude Code if you want (`claude`), but give it this file, not "make it resilient".
House rule: one concern, at most 3 production files, at most 300 changed lines (`npm run scope`).

```
npm run lab -- 1               # visible tests green
CHAOS=slow npm run up ; npm run ask -- --times 8    # 504 after ~3 s (twice), then 503 in a few ms: the breaker is open
npm run grade -- 1             # hidden tests, once released (14)
```

## System design angle

This is what a service mesh (Istio, Linkerd) or a library (resilience4j, Polly, cockatiel) gives you: timeouts, retries with
backoff and jitter, circuit breakers, bulkheads. In AI systems the slow hop is almost always the model call, so these
settings decide whether a provider brown-out becomes your outage. Retrying a non-idempotent call can do the work twice:
Lab 2 is about that.

Stuck? `npm run step -- lab1-done` keeps your work in `git stash` and gives you the reference.
