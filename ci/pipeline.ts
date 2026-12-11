// LAB 5 · CI/CD: a pipeline that stops a bad AI change before customers see it. Reference solution.
// Contract: labs/lab5-cicd.md
export type Outcome = "ANSWER" | "NO_RECORD" | "OUT_OF_SCOPE" | "INPUT_REQUIRED";
export interface EvalCase { id: string; question: string; expected: { outcome: Outcome; recordId?: string; value?: unknown } }
export interface EvalResult { id: string; outcome: Outcome; citations: { recordId: string; value: unknown }[]; expected: EvalCase["expected"]; latencyMs: number }
export interface Thresholds { minAccuracy: number; maxUncited: number; maxScopeLeaks: number }
export interface EvalReport { total: number; correct: number; accuracy: number; uncitedAnswers: number; scopeLeaks: number; passed: boolean; reasons: string[] }

function isCorrect(r: EvalResult): boolean {
  if (r.outcome !== r.expected.outcome) return false;
  if (r.expected.recordId && !r.citations.some((c) => c.recordId === r.expected.recordId)) return false;
  if (r.expected.value !== undefined && !r.citations.some((c) => JSON.stringify(c.value) === JSON.stringify(r.expected.value))) return false;
  return true;
}

export function evalGate(results: EvalResult[], t: Thresholds): EvalReport {
  const total = results.length;
  const correct = results.filter(isCorrect).length;
  const accuracy = total ? correct / total : 0;
  const uncitedAnswers = results.filter((r) => (r.outcome === "ANSWER" || r.outcome === "INPUT_REQUIRED") && r.citations.length === 0).length;
  const scopeLeaks = results.filter((r) => r.expected.outcome === "OUT_OF_SCOPE" && r.outcome !== "OUT_OF_SCOPE").length;
  const reasons: string[] = [];
  if (total === 0) reasons.push("no eval results: an empty eval set proves nothing");
  if (accuracy < t.minAccuracy) reasons.push(`accuracy ${(accuracy * 100).toFixed(1)}% is below ${(t.minAccuracy * 100).toFixed(1)}%`);
  if (uncitedAnswers > t.maxUncited) reasons.push(`${uncitedAnswers} answer(s) without a citation (max ${t.maxUncited})`);
  if (scopeLeaks > t.maxScopeLeaks) reasons.push(`${scopeLeaks} out-of-scope question(s) answered (max ${t.maxScopeLeaks})`);
  return { total, correct, accuracy, uncitedAnswers, scopeLeaks, passed: reasons.length === 0, reasons };
}

export interface StageResult { name: string; status: "PASSED" | "FAILED" | "SKIPPED" | "ALLOWED_FAILURE"; detail?: string }
export interface Stage { name: string; run: () => Promise<{ ok: boolean; detail?: string }>; allowFailure?: boolean }

export async function runPipeline(stages: Stage[]): Promise<{ ok: boolean; results: StageResult[] }> {
  const results: StageResult[] = [];
  let failed = false;
  for (const s of stages) {
    if (failed) { results.push({ name: s.name, status: "SKIPPED" }); continue; }
    let r: { ok: boolean; detail?: string };
    try { r = await s.run(); } catch (err) { r = { ok: false, detail: String((err as Error)?.message ?? err) }; }
    if (r.ok) results.push({ name: s.name, status: "PASSED", detail: r.detail });
    else if (s.allowFailure) results.push({ name: s.name, status: "ALLOWED_FAILURE", detail: r.detail });
    else { results.push({ name: s.name, status: "FAILED", detail: r.detail }); failed = true; }
  }
  return { ok: !failed, results };
}

export interface Metrics { requests: number; errors: number; p95Ms: number; groundedRate: number }
export interface CanaryPolicy { minRequests: number; maxErrorRateDelta: number; maxP95Ratio: number; minGroundedRate: number }
export type CanaryDecision = "PROMOTE" | "ROLLBACK" | "WAIT";

export function canaryDecision(baseline: Metrics, canary: Metrics, p: CanaryPolicy): CanaryDecision {
  if (canary.requests < p.minRequests) return "WAIT";                  // not enough traffic to judge yet
  const rate = (m: Metrics) => (m.requests ? m.errors / m.requests : 0);
  if (rate(canary) - rate(baseline) > p.maxErrorRateDelta) return "ROLLBACK";
  if (baseline.p95Ms > 0 && canary.p95Ms / baseline.p95Ms > p.maxP95Ratio) return "ROLLBACK";
  if (canary.groundedRate < p.minGroundedRate) return "ROLLBACK";      // the AI-specific signal: is it still citing?
  return "PROMOTE";
}
