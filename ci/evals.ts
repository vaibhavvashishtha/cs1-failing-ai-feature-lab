// Runs the golden set through the Plan Answer Agent's rule (scripted model, no network). Given.
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { answer } from "../apps/plan-agent/src/answerRule.js";
import type { EvalCase, EvalResult, Outcome } from "./pipeline.js";

export const GOLDEN: EvalCase[] = JSON.parse(readFileSync(fileURLToPath(new URL("../evals/golden.json", import.meta.url)), "utf8")).cases;

export function runEvals(cases: EvalCase[] = GOLDEN): EvalResult[] {
  return cases.map((c) => {
    const t = performance.now();
    const r = answer(c.question);
    const outcome: Outcome = r.outcome === "ANSWER" ? (r.confidence >= 0.7 ? "ANSWER" : "INPUT_REQUIRED") : r.outcome;
    const citations = r.outcome === "ANSWER" ? r.citations.map((x) => ({ recordId: x.recordId, value: x.value })) : [];
    return { id: c.id, outcome, citations, expected: c.expected, latencyMs: Math.round((performance.now() - t) * 100) / 100 };
  });
}
