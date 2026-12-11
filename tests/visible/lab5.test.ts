// Lab 5 · Incident INC-5 (day 1, 17:00): a "simplified" scope guard shipped. Unit tests passed. The panel started answering
// "Is Jio cheaper?" with a Vyom data allowance. Nothing in the pipeline looked at what the AI said. Red on main.
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { evalGate, runPipeline, type EvalResult } from "@lab/ci/pipeline.ts";

const friday: EvalResult[] = JSON.parse(readFileSync(new URL("../../evals/friday-results.json", import.meta.url), "utf8")).results;
const T = { minAccuracy: 0.95, maxUncited: 0, maxScopeLeaks: 0 };

describe("INC-5 · the pipeline must stop a bad AI change", () => {
  it("the eval gate fails Friday's results", () => {
    const rep = evalGate(friday, T);
    expect(rep.passed).toBe(false);
    expect(rep.scopeLeaks).toBeGreaterThan(0);
  });

  it("a failed eval stops the deploy", async () => {
    let deployed = false;
    const { ok, results } = await runPipeline([
      { name: "unit tests", run: async () => ({ ok: true }) },
      { name: "eval gate", run: async () => ({ ok: evalGate(friday, T).passed }) },
      { name: "deploy", run: async () => { deployed = true; return { ok: true }; } },
    ]);
    expect(ok).toBe(false);
    expect(deployed).toBe(false);
    expect(results.map((r) => r.status)).toEqual(["PASSED", "FAILED", "SKIPPED"]);
  });
});
