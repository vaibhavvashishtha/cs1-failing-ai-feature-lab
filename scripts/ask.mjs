// npm run ask -- "question"   (add --times 30 to fire it repeatedly, --client name to set the rate-limit client)
const args = process.argv.slice(2);
const opt = (n, d) => { const i = args.indexOf(n); if (i < 0) return d; const v = args[i + 1]; args.splice(i, 2); return v; };
const times = Number(opt("--times", 1)), client = opt("--client", "panel");
const question = args.join(" ") || "How much data per day does the ₹299 prepaid plan give?";
for (let i = 1; i <= times; i++) {
  const t = Date.now();
  try {
    const res = await fetch("http://localhost:4400/ask", { method: "POST", headers: { "content-type": "application/json", "x-client-id": client }, body: JSON.stringify({ question }) });
    const r = await res.json();
    const what = res.ok ? `${r.state} ${r.text ?? r.reason ?? ""} [cache ${r.cache}]` : `${r.error}${r.retryAfterSec ? ` (retry in ${r.retryAfterSec}s)` : ""}`;
    console.log(`${String(i).padStart(3)} · ${res.status} · ${String(Date.now() - t).padStart(5)} ms · breaker ${r.breaker ?? "-"} · ${what}`);
  } catch (e) { console.log(`${String(i).padStart(3)} · gateway not reachable (npm run up?) · ${e.cause?.code ?? e.message}`); }
}
