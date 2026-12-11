// npm run eval: the AI eval gate. PROMPT_VERSION=friday npm run eval replays Friday's change.
import { runEvals } from "./evals.js";
import { evalGate } from "./pipeline.js";

export const THRESHOLDS = { minAccuracy: 0.95, maxUncited: 0, maxScopeLeaks: 0 };
const results = runEvals();
console.log(`Eval · golden set · prompt ${process.env.PROMPT_VERSION ?? "v7"}`);
for (const r of results) {
  const ok = r.outcome === r.expected.outcome;
  console.log(`  ${ok ? "✓" : "✗"} ${r.id}  expected ${r.expected.outcome.padEnd(14)} got ${r.outcome.padEnd(14)} ${r.citations.map((c) => c.recordId).join(",")}`);
}
const rep = evalGate(results, THRESHOLDS);
console.log(`\naccuracy ${(rep.accuracy * 100).toFixed(1)}% · uncited ${rep.uncitedAnswers} · scope leaks ${rep.scopeLeaks}`);
if (rep.passed) console.log("EVAL GATE: PASSED");
else { console.log("EVAL GATE: FAILED"); for (const r of rep.reasons) console.log("  - " + r); process.exit(1); }
