// Lab 5 hidden tests · the contract in labs/lab5-cicd.md.
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { parse } from "yaml";
import { evalGate, runPipeline, canaryDecision, type EvalResult } from "@lab/ci/pipeline.ts";

const T = { minAccuracy: 0.9, maxUncited: 0, maxScopeLeaks: 0 };
const r = (id: string, outcome: any, expected: any, citations: any[] = []): EvalResult => ({ id, outcome, expected, citations, latencyMs: 1 });
const good = Array.from({ length: 10 }, (_, i) => r(`G${i}`, "ANSWER", { outcome: "ANSWER", recordId: "P1", value: 1.5 }, [{ recordId: "P1", value: 1.5 }]));

describe("Lab 5 · eval gate", () => {
  it("H5.1 all correct passes with accuracy 1", () => {
    const rep = evalGate(good, T);
    expect(rep).toMatchObject({ total: 10, correct: 10, accuracy: 1, passed: true, reasons: [] });
  });
  it("H5.2 the right outcome citing the wrong record or value is not correct", () => {
    const res = [...good.slice(0, 8), r("W1", "ANSWER", { outcome: "ANSWER", recordId: "P1", value: 1.5 }, [{ recordId: "P2", value: 1.5 }]), r("W2", "ANSWER", { outcome: "ANSWER", recordId: "P1", value: 1.5 }, [{ recordId: "P1", value: 2 }])];
    const rep = evalGate(res, T);
    expect(rep.correct).toBe(8); expect(rep.passed).toBe(false);
  });
  it("H5.3 one uncited answer fails the gate even at 90%+ accuracy", () => {
    const res = [...good.slice(0, 9), r("U1", "ANSWER", { outcome: "NO_RECORD" }, [])];
    const rep = evalGate(res, T);
    expect(rep.accuracy).toBeCloseTo(0.9);
    expect(rep.uncitedAnswers).toBe(1);
    expect(rep.passed).toBe(false);
    expect(rep.reasons.join(" ")).toMatch(/cit/i);
  });
  it("H5.4 a scope leak (out-of-scope answered or paused) fails the gate", () => {
    const res = [...good.slice(0, 9), r("S1", "INPUT_REQUIRED", { outcome: "OUT_OF_SCOPE" }, [{ recordId: "P1", value: 1 }])];
    const rep = evalGate(res, { ...T, minAccuracy: 0.5 });
    expect(rep.scopeLeaks).toBe(1); expect(rep.passed).toBe(false);
  });
  it("H5.5 an empty result set never passes", () => {
    expect(evalGate([], T).passed).toBe(false);
  });
  it("H5.6 every failing rule is listed in reasons", () => {
    const res = [r("A", "ANSWER", { outcome: "OUT_OF_SCOPE" }, [])];
    expect(evalGate(res, T).reasons.length).toBeGreaterThanOrEqual(3);
  });
});

describe("Lab 5 · pipeline", () => {
  it("H5.7 a stage that throws counts as FAILED with its message", async () => {
    const { ok, results } = await runPipeline([{ name: "a", run: async () => { throw new Error("tsc exploded"); } }, { name: "b", run: async () => ({ ok: true }) }]);
    expect(ok).toBe(false);
    expect(results[0]).toMatchObject({ status: "FAILED" });
    expect(results[0].detail).toContain("tsc exploded");
    expect(results[1].status).toBe("SKIPPED");
  });
  it("H5.8 allowFailure stages don't stop the pipeline", async () => {
    let ran = false;
    const { ok, results } = await runPipeline([{ name: "lint", allowFailure: true, run: async () => ({ ok: false }) }, { name: "deploy", run: async () => { ran = true; return { ok: true }; } }]);
    expect(ok).toBe(true); expect(ran).toBe(true);
    expect(results.map((x) => x.status)).toEqual(["ALLOWED_FAILURE", "PASSED"]);
  });
  it("H5.9 skipped stages are not run at all", async () => {
    let n = 0;
    await runPipeline([{ name: "a", run: async () => ({ ok: false }) }, { name: "b", run: async () => { n++; return { ok: true }; } }, { name: "c", run: async () => { n++; return { ok: true }; } }]);
    expect(n).toBe(0);
  });
});

describe("Lab 5 · canary", () => {
  const P = { minRequests: 100, maxErrorRateDelta: 0.01, maxP95Ratio: 1.5, minGroundedRate: 0.98 };
  const base = { requests: 4000, errors: 20, p95Ms: 800, groundedRate: 1 };
  it("H5.10 too little traffic: WAIT", () => { expect(canaryDecision(base, { requests: 50, errors: 0, p95Ms: 700, groundedRate: 1 }, P)).toBe("WAIT"); });
  it("H5.11 healthy canary: PROMOTE", () => { expect(canaryDecision(base, { requests: 200, errors: 1, p95Ms: 850, groundedRate: 0.99 }, P)).toBe("PROMOTE"); });
  it("H5.12 error rate up by more than the delta: ROLLBACK", () => { expect(canaryDecision(base, { requests: 200, errors: 6, p95Ms: 800, groundedRate: 1 }, P)).toBe("ROLLBACK"); });
  it("H5.13 latency p95 ratio over the limit: ROLLBACK", () => { expect(canaryDecision(base, { requests: 200, errors: 1, p95Ms: 1300, groundedRate: 1 }, P)).toBe("ROLLBACK"); });
  it("H5.14 Friday's canary: fine on errors and latency, but grounded rate fell to 0.81: ROLLBACK", () => {
    expect(canaryDecision({ requests: 3800, errors: 19, p95Ms: 820, groundedRate: 1 }, { requests: 200, errors: 1, p95Ms: 860, groundedRate: 0.81 }, P)).toBe("ROLLBACK");
  });
});

describe("Lab 5 · the workflow file (ci/ci.yml)", () => {
  const wf = parse(readFileSync(resolve(process.cwd(), "ci/ci.yml"), "utf8"));
  const raw = readFileSync(resolve(process.cwd(), "ci/ci.yml"), "utf8");
  it("H5.15 three jobs chained test → eval → deploy", () => {
    expect(Object.keys(wf.jobs)).toEqual(expect.arrayContaining(["test", "eval", "deploy"]));
    expect([].concat(wf.jobs.eval.needs)).toContain("test");
    expect([].concat(wf.jobs.deploy.needs)).toContain("eval");
  });
  it("H5.16 the eval job runs npm run eval", () => {
    expect(JSON.stringify(wf.jobs.eval.steps)).toContain("npm run eval");
  });
  it("H5.17 deploy only from main, through a protected environment", () => {
    expect(String(wf.jobs.deploy.if)).toContain("refs/heads/main");
    expect(wf.jobs.deploy.environment).toBeTruthy();
  });
  it("H5.18 least privilege and no secrets printed", () => {
    expect(wf.permissions).toMatchObject({ contents: "read" });
    expect(raw).not.toMatch(/echo[^\n]*secrets\./);
  });
});
