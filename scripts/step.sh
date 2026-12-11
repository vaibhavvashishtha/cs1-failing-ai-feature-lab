#!/usr/bin/env bash
# npm run step -- lab2-done : take a finished lab when you're stuck or the class has moved on.
# Your own work is kept in git stash ("git stash list"; "git stash pop" brings it back).
cd "$(dirname "$0")/.." || exit 1
name="${1:-}"
if [ -z "$name" ]; then
  echo "Checkpoint branches:"; git branch -a --list '*cs1/*' --format='%(refname:short)' | sed 's#^origin/##' | grep -v hidden | sort -u | sed 's/^/  /'
  echo "Usage: npm run step -- lab2-done"; exit 0
fi
branch="cs1/${name#cs1/}"
git rev-parse -q --verify "origin/$branch" >/dev/null || git rev-parse -q --verify "$branch" >/dev/null || { echo "✗ no branch $branch yet (npm run step lists them)"; exit 1; }
if [ -n "$(git status --porcelain)" ]; then
  git stash push -u -q -m "my work before $branch ($(date +%H:%M))" && echo "  ✓ your changes are saved in git stash"
fi
if git rev-parse -q --verify "$branch" >/dev/null; then git switch -q "$branch"; else git switch -q -c "$branch" --track "origin/$branch"; fi
echo "  ✓ on $branch · restart what changed: Ctrl+C, then npm run up"
