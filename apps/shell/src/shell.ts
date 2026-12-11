// LAB 4 · Micro-frontends: a shell that composes independently deployed UIs and survives any one of them failing.
// Reference solution. Contract: labs/lab4-micro-frontends.md
import type { EventBus } from "./bus.js";

export interface MfeManifestEntry { name: string; url: string; slot: string; contract: string; owner: string }
export interface SlotElement { innerHTML: string }
export type Unmount = () => void;
export interface MfeModule { contract: string; mount(el: SlotElement, ctx: { bus: EventBus }): void | Unmount | Promise<void | Unmount> }
export type MfeStatus = "MOUNTED" | "FAILED" | "INCOMPATIBLE";

export interface ShellDeps {
  manifest: MfeManifestEntry[];
  load: (url: string) => Promise<MfeModule>;
  slots: Record<string, SlotElement | undefined>;
  bus: EventBus;
  shellContract: string;
  timeoutMs?: number;
}

const major = (v: string) => String(v).split(".")[0];
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

export function fallback(name: string, owner: string, why: string) {
  return `<div class="mfe-fallback" data-mfe-fallback="${esc(name)}"><strong>${esc(name)} is unavailable</strong> <small>${esc(why)} · owner: ${esc(owner)}</small></div>`;
}

function timeout<T>(p: Promise<T>, ms: number, what: string): Promise<T> {
  let t: NodeJS.Timeout;
  return Promise.race([p, new Promise<never>((_, rej) => { t = setTimeout(() => rej(new Error(`${what} timed out after ${ms} ms`)), ms); })])
    .finally(() => clearTimeout(t));
}

export function createShell(deps: ShellDeps) {
  const unmounts: { name: string; fn: Unmount }[] = [];
  const ms = deps.timeoutMs ?? 3000;

  async function startOne(m: MfeManifestEntry): Promise<MfeStatus> {
    const slot = deps.slots[m.slot];
    if (!slot) return "FAILED";                       // nowhere to render: report, don't crash
    try {
      const mod = await timeout(Promise.resolve().then(() => deps.load(m.url)), ms, `load ${m.name}`);
      if (major(mod.contract) !== major(deps.shellContract) || major(m.contract) !== major(deps.shellContract)) {
        slot.innerHTML = fallback(m.name, m.owner, `contract ${mod.contract} does not match shell ${deps.shellContract}`);
        return "INCOMPATIBLE";                         // never mount a remote that speaks a different contract
      }
      const un = await timeout(Promise.resolve().then(() => mod.mount(slot, { bus: deps.bus })), ms, `mount ${m.name}`);
      if (typeof un === "function") unmounts.push({ name: m.name, fn: un });
      return "MOUNTED";
    } catch (err) {
      console.error(`[shell] ${m.name} failed:`, (err as Error)?.message ?? err);
      slot.innerHTML = fallback(m.name, m.owner, "failed to load");
      return "FAILED";
    }
  }

  return {
    async start(): Promise<Record<string, MfeStatus>> {
      const results = await Promise.all(deps.manifest.map(startOne)); // in parallel: page time = slowest MFE, not the sum
      return Object.fromEntries(deps.manifest.map((m, i) => [m.name, results[i]]));
    },
    stop(): void {
      for (const u of unmounts.splice(0)) {
        try { u.fn(); } catch (err) { console.error(`[shell] unmount ${u.name} threw:`, err); }
      }
    },
  };
}
