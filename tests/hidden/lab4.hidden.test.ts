// Lab 4 hidden tests · the contract in labs/lab4-micro-frontends.md.
import { describe, it, expect } from "vitest";
import { createBus } from "@lab/apps/shell/src/bus.ts";
import { createShell, type MfeModule, type MfeManifestEntry } from "@lab/apps/shell/src/shell.ts";

const entry = (name: string, contract = "1"): MfeManifestEntry => ({ name, url: `/${name}.js`, slot: name, contract, owner: `${name}-team` });
const mod = (contract: string, mount: MfeModule["mount"]): MfeModule => ({ contract, mount });
const setup = (remotes: Record<string, () => Promise<MfeModule>>, extra: { timeoutMs?: number; shellContract?: string; slots?: any } = {}) => {
  const names = Object.keys(remotes);
  const slots = extra.slots ?? Object.fromEntries(names.map((n) => [n, { innerHTML: "" }]));
  const bus = createBus();
  const shell = createShell({ manifest: names.map((n) => entry(n)), load: (u) => remotes[u.slice(1, -3)](), slots, bus, shellContract: extra.shellContract ?? "1.4.0", timeoutMs: extra.timeoutMs });
  return { shell, slots, bus };
};

describe("Lab 4 · isolation", () => {
  it("H4.1 a mount that throws is FAILED; the others mount", async () => {
    const { shell, slots } = setup({ a: async () => mod("1.0.0", () => { throw new Error("v2 bug"); }), b: async () => mod("1.0.0", (el) => { el.innerHTML = "B"; }) });
    expect(await shell.start()).toEqual({ a: "FAILED", b: "MOUNTED" });
    expect(slots.b.innerHTML).toBe("B");
  });
  it("H4.2 a failed slot shows a fallback marked data-mfe-fallback with the MFE's name", async () => {
    const { shell, slots } = setup({ offers: async () => { throw new Error("404"); } });
    await shell.start();
    expect(slots.offers.innerHTML).toContain("data-mfe-fallback");
    expect(slots.offers.innerHTML).toContain("offers");
  });
  it("H4.3 a remote that never loads is FAILED after timeoutMs, and doesn't hold the others back", async () => {
    const t = Date.now();
    const { shell } = setup({ hung: () => new Promise(() => {}), ok: async () => mod("1.0.0", (el) => { el.innerHTML = "ok"; }) }, { timeoutMs: 150 });
    expect(await shell.start()).toEqual({ hung: "FAILED", ok: "MOUNTED" });
    expect(Date.now() - t).toBeLessThan(1000);
  });
  it("H4.4 remotes load in parallel (page time ≈ slowest, not the sum)", async () => {
    const slow = (ms: number) => () => new Promise<MfeModule>((r) => setTimeout(() => r(mod("1.0.0", () => {})), ms));
    const t = Date.now();
    const { shell } = setup({ a: slow(150), b: slow(150), c: slow(150) });
    await shell.start();
    expect(Date.now() - t).toBeLessThan(400);
  });
  it("H4.5 a manifest entry whose slot doesn't exist is FAILED, not a crash", async () => {
    const { shell } = setup({ a: async () => mod("1.0.0", () => {}) }, { slots: {} });
    expect(await shell.start()).toEqual({ a: "FAILED" });
  });
});

describe("Lab 4 · contracts", () => {
  it("H4.6 a remote built for contract 2.x is INCOMPATIBLE and never mounted", async () => {
    let mounted = false;
    const { shell, slots } = setup({ a: async () => mod("2.0.0", () => { mounted = true; }) });
    expect(await shell.start()).toEqual({ a: "INCOMPATIBLE" });
    expect(mounted).toBe(false);
    expect(slots.a.innerHTML).toContain("data-mfe-fallback");
  });
  it("H4.7 minor and patch differences are fine", async () => {
    const { shell } = setup({ a: async () => mod("1.9.3", () => {}) });
    expect(await shell.start()).toEqual({ a: "MOUNTED" });
  });
});

describe("Lab 4 · lifecycle", () => {
  it("H4.8 stop() calls every unmount, so bus listeners don't leak", async () => {
    const { shell, bus } = setup({
      a: async () => mod("1.0.0", (_el, { bus }) => bus.on("approval:needed", () => {})),
      b: async () => mod("1.0.0", (_el, { bus }) => bus.on("answer:shown", () => {})),
    });
    await shell.start();
    expect(bus.listenerCount()).toBe(2);
    shell.stop();
    expect(bus.listenerCount()).toBe(0);
  });
  it("H4.9 one unmount throwing doesn't stop the others", async () => {
    let bDone = false;
    const { shell } = setup({ a: async () => mod("1.0.0", () => () => { throw new Error("x"); }), b: async () => mod("1.0.0", () => () => { bDone = true; }) });
    await shell.start();
    expect(() => shell.stop()).not.toThrow();
    expect(bDone).toBe(true);
  });
  it("H4.10 an async mount that rejects is FAILED too", async () => {
    const { shell } = setup({ a: async () => mod("1.0.0", async () => { throw new Error("fetch failed"); }) });
    expect(await shell.start()).toEqual({ a: "FAILED" });
  });
});
