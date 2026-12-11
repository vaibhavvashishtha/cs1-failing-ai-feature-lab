// LAB 4 · Micro-frontends: a shell that composes independently deployed UIs and survives any one of them failing.
// Contract (the hidden tests check every line of it): labs/lab4-micro-frontends.md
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
  shellContract: string;     // e.g. "1.4.0": an MFE must match the major version
  timeoutMs?: number;        // per MFE load (default 3000)
}

export function createShell(deps: ShellDeps) {
  return {
    async start(): Promise<Record<string, MfeStatus>> {
      // Today: load and mount one after another, as if they were one app. One bad remote and nothing renders.
      const status: Record<string, MfeStatus> = {};
      for (const m of deps.manifest) {
        const mod = await deps.load(m.url);
        await mod.mount(deps.slots[m.slot]!, { bus: deps.bus });
        status[m.name] = "MOUNTED";
      }
      return status;
    },
    stop(): void {
      // TODO Lab 4
    },
  };
}
