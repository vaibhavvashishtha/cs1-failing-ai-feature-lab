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
      const status: Record<string, MfeStatus> = {};
      const results = await Promise.allSettled(deps.manifest.map((m) => deps.load(m.url)));
      for (const [i, m] of deps.manifest.entries()) {
        const r = results[i];
        try {
          if (r.status === "rejected") throw r.reason;
          await r.value.mount(deps.slots[m.slot]!, { bus: deps.bus });
          status[m.name] = "MOUNTED";
        } catch {
          status[m.name] = "FAILED";
        }
      }
      return status;
    },
    stop(): void {
      // TODO Lab 4
    },
  };
}
