// LAB 5 · CI/CD: a pipeline that stops a bad AI change before customers see it.
// Contract (the hidden tests check every line of it): labs/lab5-cicd.md
export type Outcome = "ANSWER" | "NO_RECORD" | "OUT_OF_SCOPE" | "INPUT_REQUIRED";
export interface EvalCase { id: string; question: string; expected: { outcome: Outcome; recordId?: string; value?: unknown } }
export interface EvalResult { id: string; outcome: Outcome; citations: { recordId: string; value: unknown }[]; expected: EvalCase["expected"]; latencyMs: number }
export interface Thresholds { minAccuracy: number; maxUncited: number; maxScopeLeaks: number }
export interface EvalReport { total: number; correct: number; accuracy: number; uncitedAnswers: number; scopeLeaks: number; passed: boolean; reasons: string[] }

export function evalGate(results: EvalResult[], t: Thresholds): EvalReport {
  const correct = results.filter((r) => r.outcome === r.expected.outcome).length;
  const accuracy = correct / results.length;
  const scopeLeaks = results.filter((r) => r.expected.outcome === "OUT_OF_SCOPE" && r.outcome === "ANSWER").length;
  const reasons: string[] = [];
  if (accuracy < t.minAccuracy) reasons.push(`accuracy ${accuracy} below ${t.minAccuracy}`);
  if (scopeLeaks > t.maxScopeLeaks) reasons.push(`${scopeLeaks} scope leaks`);
  return { total: results.length, correct, accuracy, uncitedAnswers: 0, scopeLeaks, passed: reasons.length === 0, reasons };
}

export interface StageResult { name: string; status: "PASSED" | "FAILED" | "SKIPPED" | "ALLOWED_FAILURE"; detail?: string }
export interface Stage { name: string; run: () => Promise<{ ok: boolean; detail?: string }>; allowFailure?: boolean }

export async function runPipeline(stages: Stage[]): Promise<{ ok: boolean; results: StageResult[] }> {
  const results: StageResult[] = [];
  let ok = true;
  for (const s of stages) {
    if (!ok) { results.push({ name: s.name, status: "SKIPPED" }); continue; }
    const r = await s.run();
    results.push({ name: s.name, status: r.ok ? "PASSED" : "FAILED", detail: r.detail });
    if (!r.ok) ok = false;
  }
  return { ok, results };
}

export interface Metrics { requests: number; errors: number; p95Ms: number; groundedRate: number }
export interface CanaryPolicy { minRequests: number; maxErrorRateDelta: number; maxP95Ratio: number; minGroundedRate: number }
export type CanaryDecision = "PROMOTE" | "ROLLBACK" | "WAIT";

export function canaryDecision(baseline: Metrics, canary: Metrics, p: CanaryPolicy): CanaryDecision {
  const rate = (m: Metrics) => m.errors / m.requests;
  return rate(canary) - rate(baseline) > p.maxErrorRateDelta ? "ROLLBACK" : "PROMOTE";
}
