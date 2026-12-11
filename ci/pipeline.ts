// LAB 5 · CI/CD: a pipeline that stops a bad AI change before customers see it.
// Contract (the hidden tests check every line of it): labs/lab5-cicd.md
export type Outcome = "ANSWER" | "NO_RECORD" | "OUT_OF_SCOPE" | "INPUT_REQUIRED";
export interface EvalCase { id: string; question: string; expected: { outcome: Outcome; recordId?: string; value?: unknown } }
export interface EvalResult { id: string; outcome: Outcome; citations: { recordId: string; value: unknown }[]; expected: EvalCase["expected"]; latencyMs: number }
export interface Thresholds { minAccuracy: number; maxUncited: number; maxScopeLeaks: number }
export interface EvalReport { total: number; correct: number; accuracy: number; uncitedAnswers: number; scopeLeaks: number; passed: boolean; reasons: string[] }

export function evalGate(results: EvalResult[], t: Thresholds): EvalReport {
  // Today: "the tests pass, ship it". Nobody looks at what the AI actually answered.
  return { total: results.length, correct: results.length, accuracy: 1, uncitedAnswers: 0, scopeLeaks: 0, passed: true, reasons: [] };
}

export interface StageResult { name: string; status: "PASSED" | "FAILED" | "SKIPPED" | "ALLOWED_FAILURE"; detail?: string }
export interface Stage { name: string; run: () => Promise<{ ok: boolean; detail?: string }>; allowFailure?: boolean }

export async function runPipeline(stages: Stage[]): Promise<{ ok: boolean; results: StageResult[] }> {
  const results: StageResult[] = [];
  for (const s of stages) {
    const r = await s.run();
    results.push({ name: s.name, status: r.ok ? "PASSED" : "FAILED", detail: r.detail });
  }
  return { ok: true, results }; // TODO Lab 5
}

export interface Metrics { requests: number; errors: number; p95Ms: number; groundedRate: number }
export interface CanaryPolicy { minRequests: number; maxErrorRateDelta: number; maxP95Ratio: number; minGroundedRate: number }
export type CanaryDecision = "PROMOTE" | "ROLLBACK" | "WAIT";

export function canaryDecision(baseline: Metrics, canary: Metrics, p: CanaryPolicy): CanaryDecision {
  return "PROMOTE"; // TODO Lab 5
}
