// Browser entry for the shell: reads the manifest, loads each remote with import(), mounts it with Lab 4's createShell.
import { createBus } from "./bus.js";
import { createShell } from "./shell.js";

const manifest = await (await fetch("/manifest.json")).json();
const slots = Object.fromEntries(["answer", "approvals", "offers"].map((s) => [s, document.getElementById(`slot-${s}`) ?? undefined]));
const shell = createShell({ manifest: manifest.mfes, slots, bus: createBus(), shellContract: manifest.shellContract, load: (url) => import(/* @vite-ignore */ url) });
const status = document.getElementById("status")!;
try {
  const r = await shell.start();
  status.textContent = Object.entries(r).map(([k, v]) => `${k}: ${v}`).join(" · ");
} catch (e) {
  status.textContent = `SHELL CRASHED: ${(e as Error).message}`;
  document.querySelector("main")!.innerHTML = "";   // what the care floor saw on Friday: a blank panel
}
(window as any).shell = shell;
