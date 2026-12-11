# cs1-failing-ai-feature-lab

upGrad AI-Native Full-Stack · **Case Study 1: Debugging a Failing AI Feature** (Sat 12 Dec 2026).

Vyom Telecom's care agents use a grounded AI answer panel: every answer cites a plan record, and low-confidence answers wait
for a supervisor. Three teams own the parts, and their agents talk over A2A (JSON messages over HTTP). No earlier session is
needed. The panel went national. In its first four days it froze, sent customers two
SMS for one approval, quoted an old price, blanked the whole panel and started answering questions it should refuse. None of
that was the model's fault. Each failure is a missing piece of engineering around the model. You fix one per lab:

| Lab | Topic | Incident | File(s) you change | Visible / hidden tests |
|---|---|---|---|---|
| 1 | Microservices | INC-1 a slow model froze every panel | `apps/gateway/src/resilience.ts` | 3 / 14 |
| 2 | Message broker | INC-2 two SMS for one approval; one approval lost | `apps/supervisor-worker/src/consumer.ts` | 2 / 9 |
| 3 | Redis | INC-3 two days of a stale price; a runaway client | `apps/gateway/src/answerCache.ts`, `rateLimiter.ts` | 2 / 15 |
| 4 | Micro-frontends | INC-4 one missing widget blanked the panel | `apps/shell/src/shell.ts` | 1 / 10 |
| 5 | CI/CD | INC-5 a prompt change shipped with no eval | `ci/pipeline.ts`, `ci/ci.yml` | 2 / 18 |

Every lab: replay the incident, think 5 minutes without AI, build to the contract in `labs/`, then the hidden tests.

## Setup (Ubuntu, about 5 minutes)

```
git clone https://github.com/vaibhavvashishtha/cs1-failing-ai-feature-lab.git
cd cs1-failing-ai-feature-lab
npm ci
npm run pin-sonnet        # Claude Code on Sonnet via OpenRouter, auto-update off
npm run doctor            # ends with ALL GOOD
npm test                  # 10 failing tests: the five incidents. That's the starting point.
```

Nothing else to install. Redis and the broker run in-memory by default. Optional real Redis: `npm run infra:up` (Docker) or
`sudo apt install -y redis-server`, then `export REDIS_URL=redis://localhost:6379`.

## Commands

| Command | What it does |
|---|---|
| `npm run up` | Plan Answer Agent (:4201) + Answer Gateway (:4400) (+ worker as its own process with REDIS_URL). `CHAOS=slow\|flaky\|down`, `SMS_DOWN=1`, `PROMPT_VERSION=friday`, `MODEL=openrouter` |
| `npm run ui` | Shell (:4300) + micro-frontends (:4301, :4302). Open http://localhost:4300 |
| `npm run ask -- "question" [--times N] [--client id]` | Ask through the gateway |
| `npm run approve-twice` | Replay INC-2: one approval posted twice |
| `npm run lab -- N` | Lab N's visible tests (the incident) |
| `npm run grade -- N` | Lab N's hidden tests, once the instructor releases them |
| `npm run eval` / `npm run ci [-- --canary]` | Eval gate on the golden set / the whole pipeline locally |
| `npm run step -- labN-done` | Jump to a finished lab; your work goes to `git stash` |
| `npm run scope` | House rule check: ≤3 production files, ≤300 lines |
| `npm run down` | Free the ports |

Architecture and the design review: `docs/architecture.md`. Lab contracts: `labs/`.
