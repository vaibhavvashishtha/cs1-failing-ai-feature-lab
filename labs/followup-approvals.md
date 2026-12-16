# Follow-up lab · Only a supervisor approves, and only once

**The finding.** Every CS1 test is green, but `POST /approvals` believes whatever the request says. Anyone who can reach the
gateway can approve as Kiran (A1), and a new `eventId` for the same task sends another SMS (A2).

## See it fail

```
npm run redteam        # ATTACKS: 4 of 4 succeeded · FIX CHECKS: 1 of 8 passed
```

## Think first, without AI (3 min)

In `NOTES.md`, one line each: (1) who decides that this caller is a supervisor, (2) who decides that two requests are the same
approval, (3) what should happen when `SESSION_SECRET` is missing?

## The contract (at most 3 files in `apps/`)

1. New `apps/gateway/src/session.ts`:
   - `issueToken({ sub, role }, secret, ttlSec = 3600): string` returns `<base64url JSON>.<HMAC-SHA256, base64url>`. The JSON has
     `sub`, `role` and `exp` (seconds).
   - `readSession(authorizationHeader, secret): { sub, role, exp } | null` returns `null` for a missing, malformed, wrongly signed or
     expired token. Compare signatures in constant time.
   - A missing or short secret (under 32 characters) never yields a session: fail closed, no default in code.
2. `POST /approvals` in `apps/gateway/src/server.ts`:
   - no valid session → 401; role isn't `supervisor` → 403; unknown task → 404
   - `supervisor` comes from the session. Ignore the one in the body.
   - `eventId` comes from the **task**, not from the caller, so Lab 2's consumer drops every repeat. Don't change the consumer.
   - allow the `authorization` header in CORS, or the browser panel breaks.
3. `apps/mfe-approvals/src/index.ts`: a field for the supervisor's token, sent as `Authorization: Bearer …`, kept in memory only.

Out of scope on purpose: A3 (rate limit) and A4 (catalogue). You'll decide what to do about those in the go/no-go.

## Prompt for Claude Code

> Read labs/followup-approvals.md. Implement the contract exactly, in at most 3 files under apps/. Don't change tests, redteam/,
> packages/platform or the consumer. Then run npm run typecheck, npm test and npm run redteam and show me the output.

## Done when

```
npm run redteam                   # ATTACKS: 2 of 4 succeeded · FIX CHECKS: 8 of 8 passed
npm test                          # 10 passed
npm run typecheck
git add -A && npm run scope       # within scope
```

Read the diff before you commit. Ask of each line: could the caller have chosen this value?

## Try it by hand (optional)

```
export SESSION_SECRET=$(openssl rand -hex 32)        # same terminal for both commands
npm run up &
TOKEN=$(npm run -s token -- kiran supervisor) npm run approve-twice      # SMS sent 1×
npm run approve-twice                                                    # no token: 401, SMS sent 0×
npm run down
```
