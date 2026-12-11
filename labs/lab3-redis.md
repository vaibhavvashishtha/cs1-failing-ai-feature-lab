# Lab 3 · Redis: cache the model, and cap what one client can spend

**Incident INC-3, day 3, 10:15.** On day 1 the catalogue team moved Prepaid 299 to ₹319 (catalogue version 2026-12-10). Two days later the panel still said ₹299:
answers were cached forever, under a key that didn't know the catalogue had changed. The same morning a looping script called
`/ask` 40,000 times and burned the month's model budget before lunch.

## Replay it (5 min)

```
npm run lab -- 3
npm run up ; npm run ask -- --times 25 --client loop    # all 200: nothing stops it
```

## Think first, without AI (5 min)

In `NOTES.md`: (1) what goes in a cache key so an update can never serve stale data, (2) which AI results must never be shared
with the next customer, (3) why a rate-limit counter in a JavaScript `Map` breaks as soon as you run two gateways.

## The contract

`apps/gateway/src/answerCache.ts`
1. `cacheKey(question, catalogVersion)` starts with `answer:`, includes the catalogue version, and hashes the **normalised**
   question (lower case, trimmed, runs of spaces collapsed, trailing `?`, `!` or `.` removed).
2. `isCacheable(r)`: only `state COMPLETED`, `outcome ANSWER`, `confidence ≥ 0.7`, at least one citation. Never cache
   `INPUT_REQUIRED` (a supervisor must decide each time), rejections or uncited answers.
3. `getOrCompute`: hit → `HIT` without calling the model. Miss → compute; if cacheable, `set` with `{ ttlSec }`; return `MISS`.
   A failed compute is not cached.
4. **Single-flight:** concurrent misses for the same key call the model once and share the result.

`apps/gateway/src/rateLimiter.ts`
5. Fixed window: key `rl:<clientId>:<windowNumber>`, `kv.incr`, and `kv.expire(key, windowSec)` on the first hit. All state in
   the store, none in memory, so every gateway instance shares one count.
6. Returns `{ allowed: count ≤ limit, remaining: max(0, limit − count), retryAfterSec }`; `retryAfterSec` is 0 when allowed,
   otherwise the whole seconds left in the window (at least 1). Use `deps.now` when given.

## Build it

```
npm run lab -- 3
npm run up ; npm run ask -- --times 25 --client loop    # 429 after 20, with retry-after
npm run ask ; npm run ask                               # second one: cache HIT, ~0 ms
curl -s -XPOST localhost:4400/catalog/version -H 'content-type: application/json' -d '{"version":"2026-12-10"}' ; npm run ask   # MISS again
npm run grade -- 3             # hidden tests, once released (15)
```

Real Redis: `export REDIS_URL=redis://localhost:6379` and run the same commands; `redis-cli keys 'cs1:*'` shows your keys and TTLs.

## System design angle

Redis is the Swiss-army knife next to a model: response cache, semantic cache (same idea with an embedding instead of a hash),
rate limits and token budgets, session state, distributed locks, and (Lab 2) a broker. Version the key instead of deleting
entries: invalidation by construction.

Stuck? `npm run step -- lab3-done`.
