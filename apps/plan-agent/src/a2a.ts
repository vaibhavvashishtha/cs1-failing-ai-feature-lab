// The A2A shapes this lab uses (protocol v1.0 names, trimmed to what we need). Shared contract, given.
export type TaskState = "SUBMITTED" | "WORKING" | "COMPLETED" | "REJECTED" | "FAILED" | "INPUT_REQUIRED";
export interface AgentResult {
  taskId: string;
  state: TaskState;
  outcome: "ANSWER" | "NO_RECORD" | "OUT_OF_SCOPE";
  text?: string;
  reason?: string;
  citations: { recordId: string; version: number; field: string; value: unknown }[];
  confidence?: number;
  catalogVersion: string;
  model: string;
}
export const AGENT_CARD = {
  name: "Plan Answer Agent",
  version: "2.0.0",
  description: "Answers care-floor questions about Vyom plans, citing the plan record. Never answers without a record.",
  protocolVersion: "1.0",
  url: "http://localhost:4201/",
  skills: [{ id: "answer-plan-question", name: "Answer a plan question", inputModes: ["text/plain"], outputModes: ["application/json"] }],
};
