// Answer micro-frontend (Panel team), served from :4301. Talks to the gateway; tells others what happened via the bus only.
import type { EventBus } from "../../shell/src/bus.js";
export const contract = "1.2.0";
const GATEWAY = "http://localhost:4400";
const esc = (s: unknown) => String(s ?? "").replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

export function mount(el: { innerHTML: string } & Partial<HTMLElement>, { bus }: { bus: EventBus }) {
  el.innerHTML = `<form id="ask"><input name="q" size="50" value="How much data on the 599 plan?" /> <button>Ask</button></form><div id="out"></div>`;
  const form = (el as HTMLElement).querySelector("#ask") as HTMLFormElement, out = (el as HTMLElement).querySelector("#out")!;
  const onSubmit = async (ev: Event) => {
    ev.preventDefault();
    const question = String(new FormData(form).get("q"));
    out.innerHTML = "…";
    const res = await fetch(`${GATEWAY}/ask`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ question }) });
    const r = await res.json();
    if (!res.ok) { out.innerHTML = `<p style="color:#b3261e">${res.status} · ${esc(r.error)} ${r.fallback ? "· " + esc(r.fallback) : ""} <small>(${r.ms ?? "?"} ms, breaker ${esc(r.breaker)})</small></p>`; return; }
    out.innerHTML = `<p><b>${esc(r.state)}</b> ${esc(r.text ?? r.reason)}</p><p><small>${r.citations.map((c: any) => `${esc(c.recordId)} v${c.version} · ${esc(c.field)} = ${esc(c.value)}`).join("<br>")}</small></p><p><small>cache ${r.cache} · ${r.ms} ms · breaker ${esc(r.breaker)} · catalogue ${esc(r.catalogVersion)}</small></p>`;
    bus.emit("answer:shown", { taskId: r.taskId, state: r.state, question });
    if (r.state === "INPUT_REQUIRED") bus.emit("approval:needed", { taskId: r.taskId, question, text: r.text });
  };
  form.addEventListener("submit", onSubmit);
  return () => form.removeEventListener("submit", onSubmit);
}
