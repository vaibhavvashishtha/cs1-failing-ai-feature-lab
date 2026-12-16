// npm run approve-twice: replays INC-2 without the UI. Asks the ambiguous 599 question (INPUT_REQUIRED),
// then posts Kiran's APPROVE twice with the same eventId, like a retrying network, and shows the task.
const G = "http://localhost:4400";
// After the follow-up fix, approvals need a signed-in supervisor: TOKEN=$(npm run -s token -- kiran supervisor) npm run approve-twice
const auth = process.env.TOKEN ? { authorization: `Bearer ${process.env.TOKEN}` } : {};
const send = (path, body) => fetch(G + path, { method: "POST", headers: { "content-type": "application/json", ...auth }, body: JSON.stringify(body) });
const post = (path, body) => send(path, body).then((r) => r.json());
try {
  const r = await post("/ask", { question: "How much data on the 599 plan?" });
  console.log(`ask → ${r.state}: ${r.text}`);
  const eventId = `evt-${r.taskId}`;
  for (let i = 1; i <= 2; i++) { const a = await send("/approvals", { taskId: r.taskId, decision: "APPROVE", supervisor: "kiran", eventId }); console.log(`POST /approvals #${i} (eventId ${eventId.slice(0, 12)}…) → ${a.status}`); }
  await new Promise((res) => setTimeout(res, 2500));
  const t = await (await fetch(`${G}/tasks/${r.taskId}`)).json();
  const s = await (await fetch(G + "/stats")).json();
  console.log(`task → ${t.state} · SMS sent ${t.sms}×`);
  console.log(`stats → approvalsPending ${s.approvalsPending} · deadLetters ${s.deadLetters} · infra ${s.infra}`);
} catch (e) { console.log("gateway not reachable: run npm run up first"); }
