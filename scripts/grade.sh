#!/usr/bin/env bash
# npm run grade -- 2   → runs Lab 2's HIDDEN tests against your code, once the instructor has released them.
# The tests come from the branch origin/cs1/hidden-<n> into .grader/ (git-ignored). Your files are not touched.
cd "$(dirname "$0")/.." || exit 1
n="${1:-}"; [ -z "$n" ] && { echo "Usage: npm run grade -- <1-5>"; exit 1; }
ref="origin/cs1/hidden-$n"
git fetch -q origin "cs1/hidden-$n:refs/remotes/origin/cs1/hidden-$n" 2>/dev/null
if ! git rev-parse -q --verify "$ref" >/dev/null; then
  git rev-parse -q --verify "cs1/hidden-$n" >/dev/null && ref="cs1/hidden-$n" || { echo "✗ Lab $n's hidden tests aren't released yet. Keep going: npm run lab -- $n"; exit 1; }
fi
rm -rf .grader && mkdir -p .grader
git archive "$ref" tests/hidden | tar -x -C .grader || exit 1
echo "Hidden tests for Lab $n ($ref):"
npx vitest run ".grader/tests/hidden/lab$n.hidden.test.ts"
