# CS1 lab sheet · one page

Timebox per lab: replay 5 · think without AI 5 · build 20 · hidden tests and debrief 5.

1. `git switch -c my-cs1` (your own branch), `npm test` → 10 red.
2. For each lab N = 1..5:
   - Read `labs/labN-*.md`. Replay the incident with the commands at the top.
   - Write three lines in `NOTES.md` before you open Claude Code.
   - Build to the contract. With Claude Code, paste: *"Implement the contract in labs/labN-…md in <file>. Don't change tests,
     exported names or signatures. Run npm run lab -- N and npm run typecheck."* Then read the diff before you accept it.
   - `npm run lab -- N` green → `npm run scope` → `git commit -am "Lab N: …"`.
   - When the instructor says "hidden N is out": `npm run grade -- N`. Fix what fails; note why it failed in `NOTES.md`.
3. Finish: `npm test` → 10 green, `npm run ci` → PIPELINE: PASSED, `npm run ci -- --canary` → ROLLBACK (it should).

Stuck or behind: `npm run step -- labN-done`, then `git stash pop` later to get your own work back.
