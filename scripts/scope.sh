#!/usr/bin/env bash
# npm run scope: the house rule for one lab's change. One concern, at most 3 production files, at most 300 changed lines.
# Compares your uncommitted work with your last commit (commit after each lab). npm run scope -- origin/main compares a branch.
cd "$(dirname "$0")/.." || exit 1
base="${1:-HEAD}"
files=$(git diff --name-only "$base" -- apps packages ci | wc -l)
lines=$(git diff --numstat "$base" -- apps packages ci | awk '{s+=$1+$2} END {print s+0}')
echo "vs $base: $files production file(s), $lines changed line(s)"
git diff --name-only "$base" -- apps packages ci | sed 's/^/  /'
if [ "$files" -le 3 ] && [ "$lines" -le 300 ]; then echo "✓ within scope (≤3 files, ≤300 lines)"; else echo "✗ too big for one change: split it"; exit 1; fi
