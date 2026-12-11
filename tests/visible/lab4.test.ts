// Lab 4 · Incident INC-4 (day 4, 09:30): Marketing's offers widget wasn't deployed yet; its URL was in the manifest.
// The shell failed to load it and the whole care panel went blank for 40 minutes. Red on main.
import { describe, it, expect } from "vitest";
import { createBus } from "@lab/apps/shell/src/bus.ts";
import { createShell, type MfeModule } from "@lab/apps/shell/src/shell.ts";

const ok = (html: string): MfeModule => ({ contract: "1.0.0", mount: (el) => { el.innerHTML = html; } });

describe("INC-4 · one broken micro-frontend must not blank the panel", () => {
  it("the answer and approvals panes render even when offers is missing", async () => {
    const slots = { answer: { innerHTML: "" }, approvals: { innerHTML: "" }, offers: { innerHTML: "" } };
    const remotes: Record<string, () => Promise<MfeModule>> = {
      "/answer.js": async () => ok("<form>ask</form>"),
      "/approvals.js": async () => ok("<ul>queue</ul>"),
      "/offers.js": async () => { throw new TypeError("Failed to fetch dynamically imported module"); },
    };
    const shell = createShell({
      manifest: [
        { name: "answer", url: "/answer.js", slot: "answer", contract: "1", owner: "Panel team" },
        { name: "offers", url: "/offers.js", slot: "offers", contract: "1", owner: "Marketing" },
        { name: "approvals", url: "/approvals.js", slot: "approvals", contract: "1", owner: "Care Operations" },
      ],
      load: (url) => remotes[url](), slots, bus: createBus(), shellContract: "1.4.0",
    });
    const status = await shell.start();
    expect(status).toMatchObject({ answer: "MOUNTED", approvals: "MOUNTED", offers: "FAILED" });
    expect(slots.answer.innerHTML).toContain("ask");
    expect(slots.approvals.innerHTML).toContain("queue");
  });
});
