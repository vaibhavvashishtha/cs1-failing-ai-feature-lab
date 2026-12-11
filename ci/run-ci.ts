// npm run ci: the same pipeline as ci/ci.yml, on your laptop. npm run ci -- --canary adds the canary decision.
import { execSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { runPipeline, canaryDecision, type Stage } from "./pipeline.js";

const sh = (cmd: string) => async () => {
  try { execSync(cmd, { stdio: "pipe", env: process.env }); return { ok: true }; }
  catch (e: any) { return { ok: false, detail: String(e.stdout ?? "").trim().split("\n").slice(-3).join(" | ") }; }
};
const stages: Stage[] = [
  { name: "typecheck", run: sh("npx tsc --noEmit") },
  { name: "unit tests", run: sh("npx vitest run tests/visible/lab1.test.ts tests/visible/lab2.test.ts tests/visible/lab3.test.ts tests/visible/lab4.test.ts") },
  { name: "eval gate", run: sh("npx tsx ci/run-eval.ts") },
  { name: "deploy canary", run: async () => ({ ok: true, detail: "canary at 5% of the care floor" }) },
];
const { ok, results } = await runPipeline(stages);
for (const r of results) console.log(`  ${{ PASSED: "✓", FAILED: "✗", SKIPPED: "·", ALLOWED_FAILURE: "!" }[r.status]} ${r.name.padEnd(14)} ${r.status}${r.detail ? "  " + r.detail : ""}`);
if (process.argv.includes("--canary") && ok) {
  const m = JSON.parse(readFileSync(new URL("../evals/canary-metrics.json", import.meta.url), "utf8"));
  console.log(`  canary decision: ${canaryDecision(m.baseline, m.canary, m.policy)}`);
}
console.log(ok ? "PIPELINE: PASSED" : "PIPELINE: FAILED");
process.exit(ok ? 0 : 1);
