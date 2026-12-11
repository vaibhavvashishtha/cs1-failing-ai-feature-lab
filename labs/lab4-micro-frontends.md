# Lab 4 · Micro-frontends: three teams, one panel, no single point of failure

**Incident INC-4, day 4, 09:30.** Marketing added an "offers" widget to the shell's manifest before deploying it. The shell loaded
remotes one after another and awaited each; the missing one threw, and the whole care panel went blank for 40 minutes.
The answer and approvals panes were fine the whole time.

## Replay it (5 min)

```
npm run up                     # T1 (the gateway)
npm run ui                     # T0, open http://localhost:4300 → "SHELL CRASHED", blank panel
npm run lab -- 4
```

## Think first, without AI (5 min)

In `NOTES.md`: (1) what the shell should show when one remote fails, (2) how a shell knows a remote speaks the same contract,
(3) why remotes must talk through the bus, never by importing each other.

## The contract (`apps/shell/src/shell.ts`)

1. Load and mount every manifest entry **in parallel**; one failure never affects another.
2. Load (or mount) that rejects, throws, or takes longer than `timeoutMs` (default 3000) → status `FAILED`, and the slot shows a
   fallback containing `data-mfe-fallback="<name>"`, the name and the owner.
3. A remote whose `contract` major version differs from `shellContract`'s major → `INCOMPATIBLE`, fallback shown, `mount`
   **never called**. Minor and patch differences are fine.
4. A manifest entry whose slot doesn't exist → `FAILED`, no crash.
5. `start()` returns `{ [name]: "MOUNTED" | "FAILED" | "INCOMPATIBLE" }`.
6. `stop()` calls every unmount function that `mount` returned; one throwing doesn't stop the others.

## Build it

```
npm run lab -- 4
npm run ui                     # answer and approvals render; offers shows its fallback
npm run grade -- 4             # hidden tests, once released (10)
```

## System design angle

Micro-frontends are microservices for the UI: independent deploys per team, composed at runtime (Module Federation, import
maps, single-spa, or this hand-rolled shell). The price is a contract between shell and remotes (mount API, events, versions)
and the duty to isolate failures. For AI features this matters: the AI pane is the newest, least stable part of the page, so it
must be the part that can fail alone.

Stuck? `npm run step -- lab4-done`.
