# CLAUDE.md

Lab repo for upGrad AI-Native Full-Stack, Case Study 1: "Debugging a Failing AI Feature". Vyom Telecom's grounded answer panel
(every answer cites a plan record; three teams' agents talk over A2A) went national and failed on a Friday. Five incidents, five labs, one engineering fix each.

Stack: Node 22, TypeScript (tsx), Fastify, vitest. Redis and the broker are behind ports in `packages/platform`
(in-memory by default, real Redis when REDIS_URL is set). The model is scripted (no key, no network) unless MODEL=openrouter.

- Work on one lab at a time. Its contract is `labs/labN-*.md`; implement exactly that, keep exported names and signatures.
- Never edit tests, `data/`, `evals/`, `packages/platform/` or `apps/plan-agent/src/answerRule.ts`: they are the case facts
  and the grader's ground. Make the code pass the tests; never change a test to pass.
- House rule: one concern, at most 3 production files, at most 300 changed lines (`npm run scope`).
- Never answer without a citation. Never cache INPUT_REQUIRED. Keys only from the environment; never print or log one.
- Before you finish: `npm run typecheck` and `npm run lab -- N`.
- Never `git push`. The instructor pushes.
