// Approvals micro-frontend (Care Operations), served from :4302. Listens on the bus; posts decisions to the gateway.
import type { EventBus } from "../../shell/src/bus.js";
export const contract = "1.0.3";
const GATEWAY = "http://localhost:4400";
const esc = (s: unknown) => String(s ?? "").replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

export function mount(el: { innerHTML: string } & Partial<HTMLElement>, { bus }: { bus: EventBus }) {
  const root = el as HTMLElement;
  root.innerHTML = `<p><small>Waiting for answers that need a supervisor.</small></p><ul id="q"></ul>`;
  const list = root.querySelector("#q")!;
  const off = bus.on("approval:needed", ({ taskId, question, text }) => {
    const li = document.createElement("li");
    li.innerHTML = `<b>${esc(question)}</b><br><small>${esc(text)}</small><br><button data-d="APPROVE">Approve</button> <button data-d="REJECT">Reject</button> <span class="st"></span>`;
    li.addEventListener("click", async (ev) => {
      const d = (ev.target as HTMLElement).dataset?.d; if (!d) return;
      const eventId = crypto.randomUUID();
      // Fire it twice, like a flaky network retry would. Lab 2 makes the second one harmless.
      for (let i = 0; i < 2; i++) await fetch(`${GATEWAY}/approvals`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ taskId, decision: d, supervisor: "kiran", eventId }) });
      bus.emit("approval:decided", { taskId, decision: d as "APPROVE" | "REJECT" });
      setTimeout(async () => { const t = await (await fetch(`${GATEWAY}/tasks/${taskId}`)).json(); li.querySelector(".st")!.textContent = `→ ${t.state} · SMS sent ${t.sms}×`; }, 1500);
    });
    list.prepend(li);
  });
  return () => off();
}
