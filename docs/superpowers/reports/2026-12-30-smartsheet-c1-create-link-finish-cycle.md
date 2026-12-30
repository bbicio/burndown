# Finish-cycle report — smartsheet-c1-create-link

**Date:** 2026-12-30
**Branch:** smartsheet-c1-create-link → main
**Execution started:** 2026-12-30 17:32
**Merged at:** 2026-12-30 21:44
**Gate durations:** Gate 1 14m · Gate 2 72m · Gate 3 21m · Gate 4 5m · Gate 5 (to report) 2m — total 258m
**Cycle counters:** subagent dispatches 18 · review rounds 2 · full test-suite runs 6 (`npm test` ×3, `api` `npm test` ×3), plus `scripts/run-tests.sh` ×2
**Gate 5 tests:** docs-only → `npx vitest run scripts/ js/lib/test-cases-parse.test.js` ×1 (green on first run)
**Risk class:** high-risk (`docs/superpowers/plans/2026-12-30-smartsheet-c1-create-link.md`) · review effort high
**Claims pre-check:** at Gate 1 about 2 minutes over the branch's markdown, 4 defects (a false "any failure after the copy → 502", a count "a second stub", two descriptions of the status line left behind by a fix round); at the Gate 3 re-check about 2 minutes over the round 1 fixes, nothing found; of round 1's six findings one was mechanical (the false 502 sentence, already fixed at Gate 1).
**Security review:** ran — `security-scope` review, triggered by the new routes, the service and the pages it lists · 0 findings; the commits after it (`6360dbc3..a7f946c2`) were checked for security defects by the round 2 scoped review, 0 findings.
**Acceptance:** 14 criteria and 14 TEST_CASES cases (SS-11..SS-13 were added at Gate 3) · pre-ticked from an automated run: 1, 2, 3, 5, 6, 9, 10, 11, 12 and SS-01..SS-10 (`npm test` 4488/4488 at `3b61b47b`, `scripts/run-tests.sh` 1546/1546 at `4a4dab23`, `cd api && npm test`) · verified by hand with a positive outcome: SS-M1..SS-M4, 7, 8, 13 (a real Create and a real Link on the US developer account), 14 · not verifiable here: 4 (needs a Smartsheet failure during Create; covered afterwards by SS-11..SS-13 at Gate 3, `scripts/run-tests.sh` 1554/1554 at `a7f946c2`).

## What was done

12 commits:

- `cf828bac` docs: Smartsheet C1 probe report
- `c425d49a` feat(smartsheet): pure sheet rules
- `e05a8cdd` feat(smartsheet): service client
- `5aee7e2c` fix(smartsheet): keep copied sheet id on errors, timeout covers body
- `4d16c42b` feat(smartsheet): migration 045, link entity and routes
- `4a4dab23` test(smartsheet): test-api SS cases with a Smartsheet stub
- `7d8dd24b` feat(smartsheet): portfolio project-view menu
- `a8f9eb9d` fix(smartsheet): surface Smartsheet 5xx texts, Rome day, nowrap
- `6360dbc3` fix(smartsheet): status line wrap, link modal after unknown
- `8614b927` docs: Smartsheet docs — 409 after copy, no stub count, status line wrap
- `3b61b47b` test: pin TEST_CASES counts to the SS cases
- `a7f946c2` fix(smartsheet): Gate 3 round 1 — route cleanup cases, adopt guard, dates export

## Gate outcomes

- Gate 1: step 0 fixed 4 doc defects (`8614b927`); first `npm test` red on the TEST_CASES count pin (fixed `3b61b47b`) and one other file that passed on the rerun; second run 4488/4488; site-export not needed; audit none; `run-tests.sh` skipped — green at `4a4dab23`, no backend or harness change since.
- Gate 2: branch stack reused (started during Task 6, migration 045 applied by hand); acceptance list answered; browser verified yes; stack torn down.
- Gate 3: round 1 = the plan's final review at `6360dbc3` (6 nits) + `/security-review` (0) + a scoped review of `6360dbc3..3b61b47b` (0); user chose "Fix everything now"; fixes in `a7f946c2`, `run-tests.sh` 1554/1554 at `a7f946c2`; round 2 scoped review of `3b61b47b..a7f946c2`: no findings; backend re-run not needed (green at HEAD).
- Gate 4: merged `d0276868` (no divergence), pushed; `scripts/backup-db.sh` wrote `backups/pdash-backup-2026-12-30-214409.dump`; migration 045 applied; `pdash-api` restarted, healthy at 2026-12-30T20:45:06Z; then, on the user's explicit yes, recreated with `docker compose up -d api` (healthy at 2026-12-30T20:47:55Z, the five `SMARTSHEET_*` variables set); worktree unregistered, its empty directory left locked by a process; local branch deleted.
- Gate 5: `/sync-docs` added the Smartsheet item and the two tables to `handbook/restricted/production-checklist.md`; two rows in `docs/BACKLOG.md`.

## Code review follow-ups

- Round 1, finding 4, narrowed by a ruling: the three older private Europe/Rome day helpers in the pipeline reporting files stay outside `js/lib/dates.js` → B-582.

## Roadmap notes

- Gate 1's first `npm test` run had a second red file besides the count pin; it passed on the rerun and its name was not captured (output truncated). An unidentified intermittent failure.
- `scripts/run-tests.sh` at `a7f946c2` logged one ✗ outside the totals on a post-test cleanup line, `DELETE /api/pipeline-years/<id> → 409`; not related to Smartsheet, not investigated.
- The plan's Review Focus 5 (concurrent Link) is verified by reading only → B-583.
- Smaller items the final review triaged "can follow up", not written to the backlog: `toIso` checks the shape only; `sheetName` can split a surrogate pair; `parseSheetRef` host match is case-sensitive; Smartsheet requests log at `warn` level on success; an empty `SMARTSHEET_SERVICE_ACCOUNT` gives "Share it with  and try again"; `Number(SMARTSHEET_WORKSPACE_ID)` is not validated; the `CLAUDE.md` route-name list and the services index lack `smartsheet` / `project-access.js`; a fallback "already linked to another project" text outside the exact set; a permalink stored as `''` when Smartsheet omits it; SS-07 asserts a substring; the Link modal's Reload leaves no message when no link is found.
- Task 1 probe findings (read after copy can 404, Finish sent as `T23:59:59`, milestone as Start + Duration `0`, one row location per request): `docs/superpowers/reports/2026-12-30-smartsheet-c1-probe.md`.
- The real Create at Gate 2 left a sheet in the developer account's workspace "Primo Progetto"; Unlink leaves sheets in Smartsheet by design.
- Rulings taken during execution (SDD ledger), each with its cost if wrong:
  - milestone rows write `Duration: "0"` (probe variant a) — cost: switch to Start = Finish, a one-day bar instead of a diamond;
  - Finish sent as `<date>T23:59:59` — cost: one day off in a different working calendar;
  - the read after a copy retries a 404 up to 5 times 1 s apart — cost: a failing Create waits up to about 5 s more;
  - one rows request for the phases, one per phase for children — cost: more requests on large projects;
  - the stub mirrors the probe shapes and refuses mixed row locations — cost: a stricter stub;
  - Tasks 4 and 6 also ran `scripts/save-contract-guard.test.js` — cost: one test run;
  - Task 3 RED skipped, a mutation spot-check required instead (Task 6 too) — cost: a test that never failed for its reason;
  - Task 3 timeout extended to the body read — cost: a few lines;
  - Create uses the columns `copyTemplate` returns — cost: none;
  - Review Focus 5 parked to the final review — cost: a 500 on a real race, until B-583;
  - Task 6 date via `formatDayText` (`Dec 30, 2026`) — cost: a format string;
  - `apiSave`'s `unknown` also carries `status` and `data`, `save.js` bumped on every page — cost: a mechanical cache-bust diff and one more field in a shared contract;
  - Task 6 minors folded into its fix round — cost: a larger fix diff;
  - Gate 3 finding 4 fixed by a `dates.js` export, the older copies left → B-582.

## Sync-docs outcome

- Scope: 1 ARCHITECTURE yes — already on branch, checked; 2 CLAUDE.md yes — already on branch; 3 TEST_CASES yes — already on branch (SS-01..SS-13, SS-M1..SS-M4); 4 test-api.js yes — already on branch; 5 PRD yes — `docs/prd/reporting.md` already on branch, `PRD.md` §3 not needed (no navigation change); 5c handbook yes — `handbook/public/manual.md` already on branch, `handbook/restricted/production-checklist.md` updated (Smartsheet configuration and `api` recreation item; the two new tables in the migrations check); 6 PROCESS.md no — none of the three conditions; 7 memory yes.
- PRD evaluated: updated on the branch (`docs/prd/reporting.md`).
- PROCESS.md gate: no condition applies.

## Memory outcome

- `project_smartsheet_integration_poc.md`: description "… no cycle started" → "3 cycles; C1 … MERGED 2026-12-30 (d0276868, migration 045, api recreated with SMARTSHEET_* vars); C2 Gantt tab next, then C3"; added the C1 merge line (main `.env` ids, probe facts, the sheet left by the real Create); "How to apply" → C2 next, then C3, privacy cycle after the Smartsheet integration (after C1 or C3: unverified — needs the user).
- `MEMORY.md`: the Smartsheet line's hook "C1 spec committed (`b1f06bbf`)" → "C1 create/link MERGED 2026-12-30 (`d0276868`, migration 045, api recreated with SMARTSHEET_* vars); C2 Gantt tab next".
