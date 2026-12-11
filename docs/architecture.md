# Architecture · Vyom answer platform (CS1)

```
 Browser (care agent)                                   Services                                   Infra (ports in packages/platform)
 ┌──────────── shell :4300 (Platform team) ───────┐
 │ mfe-answer :4301 (Panel)  mfe-approvals :4302 │ ── HTTP ──► Answer Gateway :4400 (BFF) ──A2A──► Plan Answer Agent :4201 ──► model
 │ mfe-offers :4303 (Marketing, not deployed)    │             │  Lab 1 resilience (timeout, retry,     (scripted, or OpenRouter)
 │        Lab 4: isolation + contracts + bus      │             │        breaker) on the A2A call
 └───────────────────────────────────────────────┘             │  Lab 3 rate limit + answer cache ──────────────► KV (Redis or memory)
                                                               │  POST /approvals ── publish ──► broker "approvals" (Redis Streams or memory)
                                                               │                                    │
                                                Supervisor worker ◄── consume (Lab 2: ack last, dedupe, retry, DLQ)
                                                               │  apply: resume task, SMS customer ──► KV task:<id>, sms:<id>
 CI/CD (Lab 5): typecheck → unit tests → eval gate (golden set) → deploy canary → promote / rollback on grounded rate
```

## Decisions and why (architecture review)

| Concern | Choice | Best practice it follows | Trade-off we accept |
|---|---|---|---|
| Service boundaries | Plan Answer Agent owned by Catalogue, gateway by Panel, worker by Care Ops; they share only A2A messages and broker events | Bounded contexts, contract-first, no shared code between services | Network calls need Lab 1's resilience |
| Sync vs async | Questions are sync (a care agent is waiting); approvals are async via the broker | Keep the human-in-the-loop step off the request path | Eventual consistency: the task updates a moment later |
| Delivery | At-least-once + idempotent consumer + DLQ | The only honest guarantee most brokers give | Dedupe store must be shared and expire |
| Cache | Cache-aside, versioned keys, TTL, single-flight, only confident cited answers | Invalidation by construction; protect the model from stampedes | A catalogue bump cold-starts the cache |
| Rate limiting | Fixed window in the shared store | Atomic INCR + EXPIRE; works across instances | Bursty at window edges (token bucket is the stretch) |
| Frontend | Runtime-composed micro-frontends with a versioned mount contract and an event bus | Independent deploys, failure isolation | A contract to version and test |
| Delivery pipeline | Eval gate with hard rules + canary on grounded rate | AI changes are tested on behaviour, not just code | Golden set must be curated |
| Infra portability | Ports and adapters: in-memory or Redis behind the same interfaces | Dependency inversion; tests run with zero infrastructure | Two adapters to keep honest (`npm run test:redis`) |
| Secrets | Only from the shell environment; the scripted model needs none | Twelve-factor config; no secrets in repos | Real-model steps are optional |

## What we deliberately left out

Auth between services (mTLS / tokens: CS2), distributed tracing (OpenTelemetry), schema registry for events, Kubernetes.
Each is named on the "what's next" slide.
