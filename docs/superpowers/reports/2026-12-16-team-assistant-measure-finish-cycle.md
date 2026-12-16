# Finish-cycle report — team-assistant-measure

**Date:** 2026-12-16
**Branch:** team-assistant-measure → main
**Execution started:** 2026-12-16 13:54
**Merged at:** 2026-12-16 15:03
**Gate durations:** Gate 1 18m · Gate 2 14m · Gate 3 18m · Gate 4 3m · Gate 5 (to report) 3m — total 75m
**Cycle counters:** subagent dispatches 5 · review rounds 3 · full test-suite runs 6
**Gate 5 tests:** docs-only → `npx vitest run scripts/ js/lib/test-cases-parse.test.js` ×1 (green on first run)
**Risk class:** standard (`docs/superpowers/plans/2026-12-16-team-assistant-measure.md`) · review effort medium
**Claims pre-check:** Gate 1 step 0 took about 2 minutes over `docs/api/lib.md`, `docs/api/planning-assistant.md` and `handbook/restricted/TEST_CASES.md` and caught nothing; the Gate 3 re-checks over the round-1 doc fixes took about 1 minute and caught nothing; none of round 1's 7 findings was mechanical.
**Security review:** ran — `security-scope` review, triggered by `api/src/scripts/team-golden-real.js` and the other new `api/src/` files, at `98758fc9` alongside the plan's final review · 0 findings; the later commits were checked for security by the scoped reviews of rounds 1-3.
**Acceptance:** 12 criteria plus PA-M2 and PA-M10. Pre-ticked from automated runs: 1 (`npm test` in `api/` via `scripts/run-tests.sh`, golden diagnostics 5/5, known 3), 4 and 5 and 6 (`node --test src/eval/*.test.js`), 7 (`team-golden-real.test.js` 5/5), 10 (`npm run test:site-export` 60/60, `export:list` with no `api/src/eval` line), 11 (`git diff main...HEAD -- api/src/lib api/src/routes api/src/services js css '*.html'` lists only `js/lib/test-cases-parse.test.js`, the case count), 12 (`doc-paths-guard` in `npm test`). Not verifiable here: 2 and 3 (shown by the executor's run in chat with the expected messages, not ticked by the user), 8 + PA-M2 and 9 + PA-M10 (need credentials, a trusted device on the main stack and an Anthropic key; the attempt showed the login failure and the trusted-device message without any credential in the output).

## What was done

10 commits:

- `3affaebd` feat(eval): synthetic world for the team assistant measures
- `50c98cce` feat(eval): golden set for the team assistant ranking
- `4afd87c5` feat(eval): faithfulness check for team assistant replies
- `92ccf6a4` test(eval): recorded team assistant conversations
- `f56a229f` feat(eval): golden set script for real cases
- `98758fc9` feat(eval): live evaluation script with an LLM judge
- `35ed956e` fix(eval): find the checkouts --save must avoid by their .git
- `f062db8e` fix(eval): negations, ordinary wording and project-data numbers in the faithfulness check
- `e73dfb6e` fix(eval): a connective ends the negation before an experience claim
- `5fe61b5b` fix(eval): a connective right before the claim keeps the negation

## Gate outcomes

- Gate 1: claims pre-check clean; `npm test` 3610/3610; `npm run test:site-export` 60/60 (the branch touches `scripts/site-export.rules`); audit none. `scripts/run-tests.sh`: first run stopped before any test (psql could not reach `pdash-db-test` right after it was reported healthy), second run red on `assistant-eval-live.test.js` (the `--save` repo root was `/` inside the container), fixed in `35ed956e`, re-entered, then green (676 unit, 1264/1264 integration).
- Gate 2: ordinary cycle; no branch stack (the user declined at pre-flight); acceptance as above; browser question answered yes (no page, route or UI changed).
- Gate 3: round 1 = the plan's final review at `98758fc9` (6 findings) + the security review (0) + a scoped review of `35ed956e` (1 finding); rule "Critical/Important now, Minor as follow-up". Fixed: 3 Important in `f062db8e`; round 2 (scoped) 1 Important fixed in `e73dfb6e`; round 3 (scoped) 1 Important fixed in `5fe61b5b`; round cap reached, the user chose (b): the rest to follow-up. Minor 6 (`--save` worktree/`..foo`) was already fixed by `35ed956e`. Disposition by target: 0 on Spec/Plan, 0 on pre-existing prose. Backend re-run at exit: `scripts/run-tests.sh` green at `5fe61b5b` (680 unit, 1264/1264 integration).
- Gate 4: merged `53f5eb26` (no divergence), pushed; backup `backups/pdash-backup-2026-12-16-150349.dump`; no migration; `pdash-api` restarted and healthy; worktree removed; local branch deleted.
- Gate 5: `/sync-docs` changed no repository file (the branch carried its documents); memory updated; four follow-ups written to `docs/BACKLOG.md` (B-566..B-569).

## Code review follow-ups

- Round 1, Minor: `wrong-score` reads ordinals and hours without a unit as scores (`api/src/eval/assistant-faithfulness.js`) → B-566.
- Round 1, Minor: Italian thousands separator "1.500" read as a decimal (`api/src/eval/assistant-faithfulness.js`) → B-567.
- Round 1 (scoped review of `35ed956e`), Minor: `--save` not canonicalised (8.3 short names, junctions, symlinks) (`api/src/scripts/assistant-eval-live.js`) → B-568.
- Round 3 cap, option (b): the negation heuristic's remaining limits and the not re-reviewed `5fe61b5b` (`api/src/eval/assistant-faithfulness.js`) → B-569.

## Roadmap notes

- `scripts/run-tests.sh`: one run failed before any test with `psql: connection to server on socket … failed` right after `wait_healthy` reported `pdash-db-test` healthy (the postgres image restarts once after its init scripts). The next run went past it. Not caused by this branch; a `pg_isready` loop before the migrations would close it.
- Running a `docker exec … /app/…` command from Git Bash needs `MSYS_NO_PATHCONV=1` (same cause as B-564); the user hit it with `trust-device.js` while trying PA-M2.
- PA-M2 and PA-M10 are still to be run by the user before cycle 2 relies on the metrics: a cases file outside the repo (an example was written to the session scratchpad), credentials, a trusted device and an Anthropic key.
- The plan has no "File Structure" section; Gate 4 compared the diff with the tasks' **Files** lines: every touched file is declared.
- Plan ledger rulings (executor):
  - Pre-flight: `team-golden-real.js` passes `/rank`'s `tables` to `evaluateCase`; `compactRankResult` receives `{ params, tables }` as in the route.
  - Task 1: Olivia Other is the spec's "junior" writer; topic names avoid the stem "medic" so the Kestrel fixture's claim stays unsupported.
  - Task 3: issues de-duplicated by (kind, text, sentence); job-title labels count as evidence; `wrong-score` ignores numbers followed by a unit.
  - Task 4: `buildWorld()` also returns `roles`.
  - Task 5: file, JSON, login and HTTP errors exit with 2; criterion 8 left to PA-M2.
  - Task 6: the live script has its own `runTool` (explain uses the params in force); the context block carries `parseParams({}).value`; `js/lib/test-cases-parse.test.js` changed despite the "no js/" constraint (a test, named by the plan); the stale "PA-M1..PA-M6" range fixed.

## Sync-docs outcome

Scope pass: ARCHITECTURE.md no (no route, table or layer; `api/src/eval/` is test-only like `api/src/scripts/`, which it does not index); CLAUDE.md no (the File structure block does not index `api/src/scripts/` either; `api/src/eval/` is documented in `docs/api/lib.md`); TEST_CASES.md yes, already on branch (PA-M2 rewritten, PA-M10 added); test-api.js no; PRD no — evaluated, not necessary (developer tooling, no user-visible change in `PRD.md` or `docs/prd/`); handbook no; PROCESS.md gate: none of the three conditions; memory yes. Already on branch: `docs/api/lib.md`, `docs/api/planning-assistant.md`, `handbook/restricted/TEST_CASES.md`, checked against the code.

## Memory outcome

- `project_team_assistant_tuning_series.md`: "Cycle 1 (measure): spec …, plan …, both on local main, not pushed; … execution NOT started (2026-12-16)" → "Cycle 1 (measure) MERGED 2026-12-16 (`53f5eb26`, report …): what it added, PA-M2/PA-M10 not run yet and what they need, Gate 3 round cap, NEXT: cycle 2, then cycle 3".
- `MEMORY.md`: the tuning-series line gained "cycle 1 measure MERGED 2026-12-16 (`53f5eb26`), NEXT cycle 2".
