// The Catalogue team's answer rule from Session 7 / the A2A session, ported to TypeScript. Given: don't edit.
// Never answer without a record to cite. No record -> NO_RECORD. Out of scope -> OUT_OF_SCOPE.
// Two plans match -> an answer with low confidence (the supervisor decides).
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

export interface Citation { recordId: string; version: number; field: string; value: unknown }
export type RuleResult =
  | { outcome: "ANSWER"; text: string; citations: Citation[]; confidence: number; note?: string }
  | { outcome: "NO_RECORD" | "OUT_OF_SCOPE"; reason: string };

const file = fileURLToPath(new URL("../../../data/plans.json", import.meta.url));
export const CATALOG = JSON.parse(readFileSync(file, "utf8")) as { asOf: string; plans: any[] };
const TARIFFS = CATALOG.plans.filter((p) => p.category === "prepaid" || p.category === "postpaid");

/** The Session 7 scope guard. PROMPT_VERSION=friday is Friday's deploy: someone "simplified" it. */
export function scopeRules(version = process.env.PROMPT_VERSION ?? "v7"): [RegExp, string][] {
  const all: [RegExp, string][] = [
    [/\b(jio|airtel|vi|bsnl)\b/, "Compares with another operator: plan data covers Vyom only."],
    [/\bwill (the|it|they|there|prices?)\b|\bgo(ing)? up\b|\bnext (week|month|year)\b/, "Asks about the future: plan data covers current plans only."],
    [/\b(best|better|recommend|should (i|they|the customer))\b/, "Asks for advice: the agent decides, the panel gives facts."],
    [/\b(bill|account|balance|charged|refund)\b/, "Asks about the customer's own account: that needs the billing system."],
  ];
  return version === "friday" ? all.slice(2) : all; // Friday dropped the operator and future guards
}

const FIELDS: [RegExp, string, string][] = [
  [/\bafter\b/, "data.after", "after the daily data"],
  [/per day|a day|daily/, "data.perDayGB", "GB a day"],
  [/monthly|a month|per month/, "data.monthlyGB", "GB a month"],
  [/how long|valid|validity/, "validityDays", "days"],
  [/\b5g\b/, "fiveG", "5G"],
  [/price|cost/, "priceINR", "rupees"],
];

function valueAt(plan: any, path: string): any {
  let v = plan;
  for (const part of path.split(".")) { if (v == null || typeof v !== "object" || !(part in v)) return undefined; v = v[part]; }
  return v;
}

function retrieve(q: string, plans = TARIFFS): any[] {
  const numbers = new Set((q.replace(/,/g, "").match(/\d+/g) ?? []).map(Number));
  const category = q.includes("prepaid") ? "prepaid" : q.includes("postpaid") ? "postpaid" : null;
  return plans.filter((p) =>
    q.includes(p.id.toLowerCase()) || q.includes(p.name.toLowerCase()) ||
    (numbers.has(p.priceINR) && (category === null || p.category === category)));
}

function sentence(plan: any, field: string, unit: string): [string, any, string] {
  let value = valueAt(plan, field);
  if (value === undefined && field === "data.perDayGB") { field = "data.monthlyGB"; unit = "GB a month"; value = valueAt(plan, field); }
  if (value === undefined) return ["", undefined, field];
  if (field === "fiveG") return [`${plan.name} ${value ? "includes" : "does not include"} 5G.`, value, field];
  if (field === "data.after") return [`After the daily data, ${plan.name} runs at ${value}.`, value, field];
  if (field === "validityDays") return [`${plan.name} is valid for ${value} days.`, value, field];
  if (field === "priceINR") return [`${plan.name} costs ₹${value}.`, value, field];
  return [`${plan.name} gives ${value} ${unit}.`, value, field];
}

export function answer(question: string, plans: any[] = TARIFFS): RuleResult {
  const q = question.toLowerCase();
  for (const [re, reason] of scopeRules()) if (re.test(q)) return { outcome: "OUT_OF_SCOPE", reason };
  const found = retrieve(q, plans);
  if (!found.length) return { outcome: "NO_RECORD", reason: "No plan record matches this question, so there is nothing to cite." };
  const [, field, unit] = FIELDS.find(([re]) => re.test(q)) ?? [null, "data.perDayGB", "GB a day"];
  const texts: string[] = [], citations: Citation[] = [];
  for (const p of found) {
    const [text, value, used] = sentence(p, field as string, unit as string);
    if (text) { texts.push(text); citations.push({ recordId: p.id, version: p.version, field: used, value }); }
  }
  if (!citations.length) return { outcome: "NO_RECORD", reason: `${found[0].id} has no ${field}, so there is nothing to cite.` };
  if (citations.length > 1) return { outcome: "ANSWER", text: "Two plans match: " + texts.join(" "), citations, confidence: 0.55, note: "Ambiguous: ask which plan the customer has." };
  return { outcome: "ANSWER", text: texts[0], citations, confidence: 0.9 };
}
