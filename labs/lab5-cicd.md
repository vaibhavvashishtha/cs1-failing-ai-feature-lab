# Lab 5 · CI/CD: a pipeline that catches a bad AI change

**Incident INC-5, day 1 (a Friday), 17:00.** A "simplified" scope guard shipped (`PROMPT_VERSION=friday`). Every unit test passed, so it
deployed. The panel began answering "Is Jio's 299 cheaper than Vyom's?" with a Vyom data allowance, and "Will the 349 price go
up?" with today's price. Nothing in the pipeline looked at what the AI actually said. The other four gaps were already in
the code: this deploy was the first of five bad days.

## Replay it (5 min)

```
PROMPT_VERSION=friday npm run eval     # 4 answers wrong, 4 scope leaks… and EVAL GATE: PASSED
PROMPT_VERSION=friday npm run ci       # PIPELINE: PASSED → deploy canary
npm run lab -- 5
```

## Think first, without AI (5 min)

In `NOTES.md`: (1) what a test for an AI feature checks that a unit test can't, (2) which single wrong answer should block a
release on its own, (3) what you'd watch on a 5% canary to decide promote or roll back.

## The contract

`ci/pipeline.ts`
1. `evalGate(results, thresholds)`: a result is correct when the outcome matches **and**, if the case names them, a citation has
   the expected `recordId` and `value`. `uncitedAnswers` = ANSWER or INPUT_REQUIRED with no citations. `scopeLeaks` = expected
   OUT_OF_SCOPE but got anything else. Fail if accuracy < `minAccuracy`, uncited > `maxUncited`, leaks > `maxScopeLeaks`, or there
   are no results. `reasons` lists every failing rule.
2. `runPipeline(stages)`: run in order; a stage that returns `ok: false` or throws is `FAILED` (detail = the message) and every
   later stage is `SKIPPED` and not run. `allowFailure` stages become `ALLOWED_FAILURE` and the pipeline continues.
3. `canaryDecision(baseline, canary, policy)`: fewer than `minRequests` → `WAIT`; error-rate increase > `maxErrorRateDelta`,
   p95 ratio > `maxP95Ratio`, or `groundedRate` < `minGroundedRate` → `ROLLBACK`; otherwise `PROMOTE`.

`ci/ci.yml` (GitHub Actions)
4. Jobs `test` → `eval` (needs test, runs `npm run eval`) → `deploy` (needs eval, `if: github.ref == 'refs/heads/main'`,
   `environment: production`). Top-level `permissions: contents: read`. Never echo a secret. The eval uses the scripted model,
   so it needs no key and fork PRs get the gate too. When it's right, copy it to `.github/workflows/ci.yml`.

## Build it

```
npm run lab -- 5
PROMPT_VERSION=friday npm run ci       # PIPELINE: FAILED at eval gate, deploy SKIPPED
npm run ci -- --canary                 # passes, canary decision: ROLLBACK (Friday's metrics: grounded rate 0.81)
npm run grade -- 5                     # hidden tests, once released (18)
```

## System design angle

For AI features the eval set is the test suite that matters: golden questions with expected outcomes and citations, run on
every change to a prompt, model, retrieval rule or guard. Gate on hard rules (no uncited answers, no scope leaks), not just an
average. Then ship progressively (canary, feature flag) and watch an AI signal (grounded rate) beside errors and latency.

Stuck? `npm run step -- lab5-done`.
