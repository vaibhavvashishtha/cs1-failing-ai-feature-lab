#!/usr/bin/env bash
# npm run verify [repo-url-or-bundle]: clones fresh and checks every branch and every command the class uses.
# Default: the GitHub repo. Run after you push, and on the lab VM before class.
set -u
REPO="${1:-https://github.com/vaibhavvashishtha/cs1-failing-ai-feature-lab.git}"
WORK="$(mktemp -d)/cs1-failing-ai-feature-lab"
pass=0; fail=0
ok()  { pass=$((pass + 1)); echo "  ✓ $1"; }
bad() { fail=$((fail + 1)); echo "  ✗ $1"; }
has() { if grep -qF -- "$2" <<<"$3"; then ok "$1"; else bad "$1 (wanted: $2)"; echo "$3" | tail -8 | sed 's/^/      /'; fi; }
tests() { npx vitest run "$@" 2>&1 | sed -n 's/^ *Tests  *//p' | tail -1; }
wait_port() { for _ in $(seq 1 30); do (exec 3<>/dev/tcp/127.0.0.1/$1) 2>/dev/null && return 0; sleep 0.5; done; return 1; }
stop_all() { pkill -f "scripts/up.mjs" 2>/dev/null; pkill -f "scripts/serve-mfe.mjs" 2>/dev/null; bash scripts/down.sh >/dev/null 2>&1; sleep 1; }

echo "Cloning $REPO"
git clone -q "$REPO" "$WORK" || { echo "✗ clone failed"; exit 1; }
cd "$WORK"
for b in demo-0-start lab1-done lab2-done lab3-done lab4-done lab5-done solution sample-ai-draft hidden-1 hidden-2 hidden-3 hidden-4 hidden-5; do
  if git rev-parse -q --verify "origin/cs1/$b" >/dev/null; then ok "origin/cs1/$b"
  elif [[ "$b" == hidden-* ]]; then echo "  · origin/cs1/$b not pushed yet (released in class)"
  else bad "origin/cs1/$b missing"; fi
done
[ "$(git rev-parse -q 'cs1-solution^{commit}')" = "$(git rev-parse -q origin/cs1/solution)" ] && ok "tag cs1-solution = cs1/solution" || echo "  · tag cs1-solution not pushed yet (after class)"
stop_all

echo "Setup (main)"
npm ci --silent >/dev/null 2>&1 && ok "npm ci" || bad "npm ci"
has "npm run doctor" "ALL GOOD" "$(npm run -s doctor 2>&1)"
npm run -s typecheck >/dev/null 2>&1 && ok "typecheck on main" || bad "typecheck on main"
has "main: npm test shows the five incidents (10 red)" "10 failed (10)" "$(tests tests/visible)"
has "main: Friday's prompt passes the empty eval gate (the incident)" "EVAL GATE: PASSED" "$(PROMPT_VERSION=friday npm run -s eval 2>&1)"
has "main: npm run step lists checkpoints" "cs1/lab2-done" "$(npm run -s step 2>&1)"
has "main: grade without release says not released" "" "$(npm run -s grade -- 9 2>&1)"
echo "# my notes" >> NOTES.md
has "step keeps your work in stash" "saved in git stash" "$(npm run -s step -- lab1-done 2>&1)"
git stash drop -q 2>/dev/null

echo "Live services (main): the incidents are real"
git switch -q main
(npm run -s up >/tmp/v-up.log 2>&1 &); wait_port 4400 || bad "gateway did not start"; wait_port 4201 || bad "plan agent did not start"
has "ask: grounded answer" "COMPLETED Prepaid 299 gives 1.5 GB a day" "$(npm run -s ask 2>&1)"
has "main: npm run approve-twice replays INC-2" "SMS sent 2×" "$(npm run -s approve-twice 2>&1)"
r=$(curl -s -XPOST localhost:4400/ask -H 'content-type: application/json' -d '{"question":"How much data on the 599 plan?"}')
tid=$(node -pe 'JSON.parse(process.argv[1]).taskId' "$r")
for i in 1 2; do curl -s -XPOST localhost:4400/approvals -H 'content-type: application/json' -d "{\"taskId\":\"$tid\",\"decision\":\"APPROVE\",\"supervisor\":\"kiran\",\"eventId\":\"evt2-$tid\"}" >/dev/null; done; sleep 2
has "main: INPUT_REQUIRED was cached, so a second approval hits the same task again (INC-3 hint)" '"sms":4' "$(curl -s localhost:4400/tasks/$tid)"
stop_all

for n in 1 2 3 4 5; do
  echo "Lab $n (cs1/lab$n-done)"
  git switch -q -c "cs1/lab$n-done" --track "origin/cs1/lab$n-done" 2>/dev/null || git switch -q "cs1/lab$n-done"
  files=""; for k in $(seq 1 $n); do files="$files tests/visible/lab$k.test.ts"; done
  has "labs 1-$n visible tests pass" "passed" "$(tests $files)"
  npm run -s typecheck >/dev/null 2>&1 && ok "typecheck" || bad "typecheck"
  if git rev-parse -q --verify "origin/cs1/hidden-$n" >/dev/null; then
    out=$(npm run -s grade -- $n 2>&1 | sed -n 's/^ *Tests  *//p' | tail -1); if grep -q "failed" <<<"$out"; then bad "lab $n hidden tests: $out"; else has "lab $n hidden tests" "passed" "$out"; fi
  fi
done

echo "Solution (cs1/solution)"
git switch -q -c cs1/solution --track origin/cs1/solution 2>/dev/null || git switch -q cs1/solution
has "all visible tests pass" "10 passed (10)" "$(tests tests/visible)"
has "eval gate passes on v7" "EVAL GATE: PASSED" "$(npm run -s eval 2>&1)"
has "eval gate stops Friday's prompt" "EVAL GATE: FAILED" "$(PROMPT_VERSION=friday npm run -s eval 2>&1)"
has "pipeline stops Friday at the eval gate" "PIPELINE: FAILED" "$(PROMPT_VERSION=friday npm run -s ci 2>&1)"
has "canary decision on Friday's metrics" "canary decision: ROLLBACK" "$(npm run -s ci -- --canary 2>&1)"
[ -f .github/workflows/ci.yml ] && ok ".github/workflows/ci.yml present" || bad ".github/workflows/ci.yml missing"
(CHAOS=slow npm run -s up >/tmp/v-up.log 2>&1 &); wait_port 4400; wait_port 4201
has "CHAOS=slow: timeouts then the breaker opens and fails fast" "breaker OPEN" "$(npm run -s ask -- --times 4 2>&1)"
stop_all
(npm run -s up >/tmp/v-up.log 2>&1 &); wait_port 4400; wait_port 4201
has "cache HIT on the second ask" "cache HIT" "$(npm run -s ask 2>&1; npm run -s ask 2>&1)"
has "rate limit after 20 a minute" "429" "$(npm run -s ask -- --times 22 --client loop 2>&1)"
r=$(curl -s -XPOST localhost:4400/ask -H 'content-type: application/json' -d '{"question":"How much data on the 599 plan?"}')
tid=$(node -pe 'JSON.parse(process.argv[1]).taskId' "$r")
for i in 1 2; do curl -s -XPOST localhost:4400/approvals -H 'content-type: application/json' -d "{\"taskId\":\"$tid\",\"decision\":\"APPROVE\",\"supervisor\":\"kiran\",\"eventId\":\"evt-$tid\"}" >/dev/null; done; sleep 2
has "one approval, one SMS" '"sms":1' "$(curl -s localhost:4400/tasks/$tid)"
has "npm run approve-twice: SMS sent once" "SMS sent 1×" "$(npm run -s approve-twice 2>&1)"
(npm run -s ui >/tmp/v-ui.log 2>&1 &); wait_port 4300; wait_port 4302
has "UI: shell serves the manifest" '"shellContract"' "$(curl -s localhost:4300/manifest.json)"
has "UI: answer MFE served from its own origin" "function mount" "$(curl -s localhost:4301/src/index.ts)"
stop_all

echo "Sample AI draft (cs1/sample-ai-draft)"
git switch -q -c cs1/sample-ai-draft --track origin/cs1/sample-ai-draft 2>/dev/null || git switch -q cs1/sample-ai-draft
has "draft passes every visible test" "10 passed (10)" "$(tests tests/visible)"
if git rev-parse -q --verify origin/cs1/hidden-5 >/dev/null; then
  for n in 1 2 3 4 5; do has "draft fails lab $n hidden tests" "failed" "$(npm run -s grade -- $n 2>&1 | sed -n 's/^ *Tests  *//p' | tail -1)"; done
fi

echo "Hygiene"
git switch -q main
has "deny rules: git push" "git push" "$(cat .claude/settings.json)"
has "deny rules: tests protected" "Edit(./tests/**)" "$(cat .claude/settings.json)"
if git grep -nIE 'sk-or-v1-[A-Za-z0-9]{8,}|sk-ant-[A-Za-z0-9]{8,}|AKIA[0-9A-Z]{16}|BEGIN [A-Z ]*PRIVATE KEY' $(git rev-list --all) -- . >/dev/null 2>&1; then bad "secret scan found something"; else ok "secret scan: clean in all history"; fi
[ -z "$(git ls-files | grep ' ')" ] && ok "no spaces in file names" || bad "file names with spaces"
if command -v redis-server >/dev/null 2>&1; then
  redis-server --port 6399 --daemonize yes --save '' >/dev/null 2>&1; sleep 1
  git switch -q cs1/solution
  has "Redis adapters match the in-memory ones" "4 passed (4)" "$(REDIS_URL=redis://localhost:6399 tests tests/platform)"
  redis-cli -p 6399 shutdown nosave >/dev/null 2>&1
else echo "  · redis-server not installed: skipped the real-Redis adapter check"; fi

echo
echo "Result: $pass passed, $fail failed"
[ "$fail" -eq 0 ] && echo "✓ CS1 LAB READY" || exit 1
