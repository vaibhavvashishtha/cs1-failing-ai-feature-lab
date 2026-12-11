// npm run up: starts the Plan Answer Agent (:4201), the Answer Gateway (:4400) and, with REDIS_URL, the worker
// as its own process. Pass env through: CHAOS=slow npm run up replays Friday's slow model.
import { spawn } from "node:child_process";
const procs = [
  ["plan-agent", "apps/plan-agent/src/server.ts"],
  ["gateway   ", "apps/gateway/src/server.ts"],
];
if (process.env.REDIS_URL) procs.push(["worker    ", "apps/supervisor-worker/src/worker.ts"]);
const children = procs.map(([name, file], i) => {
  const env = { ...process.env };
  if (name.trim() === "gateway") delete env.CHAOS;     // chaos belongs to the model provider, not the gateway
  const c = spawn(process.execPath, ["--import", "tsx", file], { env, stdio: ["ignore", "pipe", "pipe"] });
  const tag = `\x1b[3${i + 2}m[${name}]\x1b[0m `;
  c.stdout.on("data", (d) => process.stdout.write(String(d).replace(/^(?=.)/gm, tag)));
  c.stderr.on("data", (d) => process.stderr.write(String(d).replace(/^(?=.)/gm, tag)));
  return c;
});
const stop = () => { children.forEach((c) => c.kill()); process.exit(0); };
process.on("SIGINT", stop); process.on("SIGTERM", stop);
