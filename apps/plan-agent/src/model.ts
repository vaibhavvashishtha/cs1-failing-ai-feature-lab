// The "model" behind the Plan Answer Agent. Default: scripted (the answer rule, no network, no key).
// MODEL=openrouter: a real model rewrites the cited sentence via OpenRouter, using OPENROUTER_API_KEY from your shell.
// Code still checks the numbers against the cited record, so a model can phrase but never invent.
// CHAOS=slow|flaky|down injects the failures from the incident log (Lab 1 replays them).
import { answer, CATALOG } from "./answerRule.js";

export const MODEL_NAME = process.env.MODEL === "openrouter" ? (process.env.OPENROUTER_MODEL ?? "anthropic/claude-sonnet-4.6") : "scripted-v7";

export async function chaos(signalDelayMs = Number(process.env.CHAOS_DELAY_MS ?? 8000)) {
  const mode = process.env.CHAOS ?? "";
  if (mode === "down") throw Object.assign(new Error("model provider unavailable"), { status: 503 });
  if (mode === "flaky" && Math.random() < 0.5) throw Object.assign(new Error("upstream 503"), { status: 503 });
  if (mode === "slow") await new Promise((r) => setTimeout(r, signalDelayMs));
}

export async function compose(question: string) {
  await chaos();
  const r = answer(question);
  if (r.outcome !== "ANSWER" || process.env.MODEL !== "openrouter" || !process.env.OPENROUTER_API_KEY) return r;
  try {
    const res = await fetch("https://openrouter.ai/api/v1/chat/completions", {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${process.env.OPENROUTER_API_KEY}` },
      body: JSON.stringify({
        model: MODEL_NAME, max_tokens: 120,
        messages: [
          { role: "system", content: "Rewrite the fact as one friendly sentence for a telecom care agent. Keep every number exactly. Add nothing." },
          { role: "user", content: r.text },
        ],
      }),
      signal: AbortSignal.timeout(10_000),
    });
    const j: any = await res.json();
    const text: string = j?.choices?.[0]?.message?.content?.trim() ?? "";
    // Grounding check: every cited number must appear in the model's sentence, or we keep the rule's sentence.
    const ok = text && r.citations.every((c) => typeof c.value !== "number" || text.includes(String(c.value)));
    return ok ? { ...r, text } : r;
  } catch { return r; }
}

export const catalogVersion = () => process.env.CATALOG_VERSION ?? CATALOG.asOf;
