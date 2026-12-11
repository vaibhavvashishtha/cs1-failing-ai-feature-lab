#!/usr/bin/env bash
# npm run lab -- 2   → runs Lab 2's visible tests (the incident replay). Red on main, green when you've fixed it.
cd "$(dirname "$0")/.." || exit 1
n="${1:-}"; [ -z "$n" ] && { echo "Usage: npm run lab -- <1-5>"; exit 1; }
exec npx vitest run "tests/visible/lab$n.test.ts"
