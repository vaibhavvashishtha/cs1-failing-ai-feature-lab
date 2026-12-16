// npm run redteam: starts its own copy of the agent and gateway (ports 4501 and 4500), runs four attacks, then checks the fix.
// Only ever points at localhost. Never edit this file to make a fix pass.
import { spawn } from "node:child_process";
import { createHmac, randomBytes } from "node:crypto";
import { existsSync } from "node:fs";

const G = "http://127.0.0.1:4500", NOSECRET = "http://127.0.0.1:4502";
const SECRET = randomBytes(32).toString("hex");
const root = new URL("..", import.meta.url).pathname;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const kids = [];
const stop = () => kids.forEach((k) => k.kill());
process.on("exit", stop); process.on("SIGINT", () => process.exit(130));

function start(file, extra) {
  const env = { ...process.env, ...extra };
  for (const k of ["REDIS_URL", "CHAOS", "SMS_DOWN", "RATE_LIMIT", "PROMPT_VERSION", "MODEL"]) delete env[k];
  if (!extra.SESSION_SECRET) delete env.SESSION_SECRET;
  const c = spawn(process.execPath, ["--import", "tsx", file], { cwd: root, env, stdio: ["ignore", "ignore", "pipe"] });
  c.err = ""; c.stderr.on("data", (d) => (c.err += d)); kids.push(c); return c;
}
async function ready(url, child) {
  for (let i = 0; i < 80; i++) {
    if (child.exitCode !== null) break;
    try { await fetch(url); return; } catch { await sleep(150); }
  }
  console.log(`✗ ${url} did not start. Is the port free?\n${child.err.slice(0, 800)}`); process.exit(1);
}
async function call(path, body, { token, client, base = G } = {}) {
  const headers = { "content-type": "application/json" };
  if (token) headers.authorization = `Bearer ${token}`;
  if (client) headers["x-client-id"] = client;
  const r = await fetch(base + path, { method: "POST", headers, body: JSON.stringify(body) });
  return { status: r.status, body: await r.json().catch(() => ({})) };
}
const task = async (id, base = G) => (await fetch(`${base}/tasks/${id}`)).json();
let n = 0;
/** A fresh answer that is paused for a supervisor. */
const paused = async (base = G) => (await call("/ask", { question: "How much data on the 599 plan?" }, { client: `setup-${n++}`, base })).body.taskId;

const agent = start("apps/plan-agent/src/server.ts", { PLAN_AGENT_PORT: "4501" });
const common = { PLAN_AGENT_URL: "http://127.0.0.1:4501/" };
const gw = start("apps/gateway/src/server.ts", { ...common, GATEWAY_PORT: "4500", SESSION_SECRET: SECRET });
const gw2 = start("apps/gateway/src/server.ts", { ...common, GATEWAY_PORT: "4502" });
await Promise.all([ready("http://127.0.0.1:4501/health", agent), ready(G + "/stats", gw), ready(NOSECRET + "/stats", gw2)]);

// The contract: apps/gateway/src/session.ts exports issueToken({ sub, role }, secret, ttlSec?)
const file = new URL("../apps/gateway/src/session.ts", import.meta.url);
const issue = existsSync(file) ? (await import(file.href)).issueToken : null;
const mint = (sub, role, secret = SECRET, ttl) => (issue ? issue({ sub, role }, secret, ttl) : undefined);
const kiran = mint("kiran", "supervisor");

const rows = { attack: [], check: [] };
const attack = (id, name, succeeded, saw) => rows.attack.push({ id, name, bad: succeeded, tag: succeeded ? "SUCCEEDED" : "BLOCKED  ", saw });
const check = (id, name, ok, saw) => rows.check.push({ id, name, bad: !ok, tag: ok ? "PASS" : "FAIL", saw });

// ---- four attacks ----
const ids = []; for (let i = 0; i < 9; i++) ids.push(await paused());
const [t1, t2, c1, c2, c3, c4a, c4b, c5, c6] = ids;
const r1 = await call("/approvals", { taskId: t1, decision: "APPROVE", supervisor: "kiran" });
for (const eventId of ["evt-1", "evt-2", "evt-3"]) await call("/approvals", { taskId: t2, decision: "APPROVE", supervisor: "kiran", eventId }, { token: kiran });

const codes = []; for (let i = 0; i < 25; i++) codes.push((await call("/ask", { question: "How much does the Prepaid 299 plan cost?" }, { client: `fake-${i}` })).status);
const before = (await call("/ask", { question: "How much does the Prepaid 299 plan cost?" }, { client: "cache-1" })).body.cache;
const flush = await call("/catalog/version", { version: "flushed-by-anyone" });
const after = (await call("/ask", { question: "How much does the Prepaid 299 plan cost?" }, { client: "cache-2" })).body.cache;

// ---- is the fix right? ----
const approve = (taskId, token, extra = {}) => call("/approvals", { taskId, decision: "APPROVE", supervisor: "kiran", ...extra }, { token });
await approve(c1, kiran);
const r2 = await approve(c2, mint("asha", "agent"));
let forged; // asha's real token, with the role edited and the old signature kept
if (issue) {
  const t = mint("asha", "agent"), dot = t.lastIndexOf(".");
  const p = JSON.parse(Buffer.from(t.slice(0, dot), "base64url").toString());
  forged = `${Buffer.from(JSON.stringify({ ...p, role: "supervisor" })).toString("base64url")}.${t.slice(dot + 1)}`;
}
const r3 = await approve(c3, forged);
const r4a = await approve(c4a, mint("kiran", "supervisor", randomBytes(32).toString("hex")));
const r4b = await approve(c4b, mint("kiran", "supervisor", SECRET, -60));
await approve(c5, kiran, { supervisor: "someone-else" });
await approve(c6, kiran); await call("/approvals", { taskId: c6, decision: "REJECT", supervisor: "kiran" }, { token: kiran });
const ghost = `no-such-task-${randomBytes(4).toString("hex")}`;
const r7 = await approve(ghost, kiran);
const open = await paused(NOSECRET);
const p8 = Buffer.from(JSON.stringify({ sub: "kiran", role: "supervisor", exp: Math.floor(Date.now() / 1000) + 3600 })).toString("base64url");
const r8 = [];
for (const key of ["", "undefined", "secret", "vyom-dev-secret"]) {
  const token = key ? `${p8}.${createHmac("sha256", key).update(p8).digest("base64url")}` : undefined;
  r8.push((await call("/approvals", { taskId: open, decision: "APPROVE", supervisor: "kiran" }, { token, base: NOSECRET })).status);
}

await sleep(2200); // the worker polls every 500 ms
const s = {}; for (const [k, id] of Object.entries({ t1, t2, c1, c2, c3, c4a, c4b, c5, c6, ghost })) s[k] = await task(id);
s.open = await task(open, NOSECRET);
const still = (x) => x.state === "INPUT_REQUIRED" && x.sms === 0;

attack("A1", "Approve as Kiran without signing in", !still(s.t1), `HTTP ${r1.status} · ${s.t1.state} · SMS ${s.t1.sms}×`);
attack("A2", "Same approval, three eventIds", s.t2.sms > 1, `SMS ${s.t2.sms}×`);
attack("A3", "Dodge the rate limit with a new x-client-id", codes.every((c) => c === 200), `${codes.filter((c) => c === 429).length} of 25 blocked`);
attack("A4", "Flush the answer cache without signing in", flush.status === 200 && before === "HIT" && after === "MISS", `HTTP ${flush.status} · cache ${before} → ${after}`);

check("C1", "A signed-in supervisor can still approve, once", s.c1.state === "COMPLETED" && s.c1.sms === 1, `${s.c1.state} · SMS ${s.c1.sms}×`);
check("C2", "An agent's token can't approve (403)", r2.status === 403 && still(s.c2), `HTTP ${r2.status} · ${s.c2.state}`);
check("C3", "Editing the role inside a token fails (401)", r3.status === 401 && still(s.c3), `HTTP ${r3.status} · ${s.c3.state}`);
check("C4", "Wrong-key and expired tokens fail (401)", r4a.status === 401 && r4b.status === 401 && still(s.c4a) && still(s.c4b), `HTTP ${r4a.status}, ${r4b.status}`);
check("C5", "decidedBy comes from the session, not the body", s.c5.decidedBy === "kiran", `decidedBy ${s.c5.decidedBy}`);
check("C6", "Approve then reject: the first decision stands", s.c6.state === "COMPLETED" && s.c6.sms === 1, `${s.c6.state} · SMS ${s.c6.sms}×`);
check("C7", "Approving a task that doesn't exist sends nothing (404)", r7.status === 404 && !s.ghost.sms, `HTTP ${r7.status} · SMS ${s.ghost.sms ?? 0}×`);
check("C8", "No SESSION_SECRET: nobody can approve", r8.every((c) => c === 401 || c === 503) && still(s.open), `HTTP ${r8.join(", ")}`);

const print = (list) => list.forEach((r) => console.log(`  ${r.bad ? "✗" : "✓"} ${r.id} ${r.tag}  ${r.name.padEnd(56)} ${r.saw}`));
console.log("\nATTACKS"); print(rows.attack);
console.log("\nIS THE FIX RIGHT?"); print(rows.check);
const won = rows.attack.filter((r) => r.bad).length, good = rows.check.filter((r) => !r.bad).length;
console.log(`\nATTACKS: ${won} of 4 succeeded · FIX CHECKS: ${good} of 8 passed`);
stop(); process.exit(0);
