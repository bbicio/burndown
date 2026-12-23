# Finish-cycle report — pipeline-reporting-c6a-clients

**Date:** 2026-12-23
**Branch:** pipeline-reporting-c6a-clients → main
**Execution started:** 2026-12-23 01:36
**Merged at:** 2026-12-23 10:08
**Gate durations:** Gate 1 11m · Gate 2 484m · Gate 3 11m · Gate 4 6m · Gate 5 (to report) 2m — total 515m
**Cycle counters:** subagent dispatches 20 · review rounds 2 · full test-suite runs 9 (`npm test` 2 at Gate 1, the first red; per the subagents' reports, `cd api && npm test` 4 and `scripts/run-tests.sh` 2 in Tasks 1-2; Gate 5's run 1)
**Gate 5 tests:** docs-only → `npx vitest run scripts/ js/lib/test-cases-parse.test.js` ×1 (green on first run)
**Risk class:** high-risk (`docs/superpowers/plans/2026-12-23-pipeline-reporting-c6a-clients.md`) · review effort high
**Claims pre-check:** Gate 1 took about 5 minutes over the nine `*.md` the branch changed and caught nothing; the Gate 3 re-checks (round-1 fix commit `cbe3dbb0`, then `0fc8cce0`) took about 2 minutes and caught nothing; of round 1's six findings none was in the four mechanical classes — round 2's one nit (a sentence narrower than the code) was judgement prose, not counted.
**Security review:** ran — `security-scope` review, triggered by the new route and the rendered user data (`api/src/routes/pipeline-snapshots.js`, `api/src/services/pipeline-snapshots.js`, `js/api.js`, `pipeline-reporting.html`, `js/pages/pipeline-reporting.js`, `js/lib/pipeline-clients.js` and the pages carrying `js/api.js`) · 0 findings (one note, not a vulnerability: like its sibling routes, the snapshot is not checked against the requested year)
**Acceptance:** 13 criteria and 11 test cases listed · pre-ticked from automated runs: criteria 1, 4, 5, 6, 7, 8, 11 and PRO-48, PRO-53, PRO-54 (`npm test` green at `f23e520a`, 4187/4187), criteria 9, 10 and SNP-25 (`scripts/run-tests.sh` green at `05d9873d`, 1492/1492) · verified by hand with a positive outcome: criteria 2, 3, 12, 13 and PRO-49, PRO-50, PRO-51, PRO-52, PRO-55, PRO-56 · none left unverified

## What was done

13 commits:

- `e20d125c` feat(pipeline-reporting): POT target at a date
- `7c0096e5` feat(pipeline-reporting): POT reading at a date
- `f99be614` test(pipeline-reporting): SNP-25 uses a special POT label the route accepts
- `0917bf35` test(pipeline-reporting): POT target at the Rome day boundary of Nov 30
- `0ac79a13` feat(pipeline-reporting): Clients tab rows
- `05d9873d` test(pipeline-years): PTR day helpers use the Europe/Rome day
- `434a13f4` feat(pipeline-reporting): Clients tab, By client view
- `3ad6e232` fix(pipeline-reporting): Clients tab read starts when the tab opens during a load
- `f8393c39` feat(pipeline-reporting): Clients tab, By owner, filters and phone cards
- `d3ea710e` fix(pipeline-reporting): Clients tab visual verification
- `f23e520a` test(pipeline-reporting): Api.pipelineReporting pin includes pots
- `cbe3dbb0` fix(pipeline-reporting): Gate 3 round 1 fixes for the Clients tab
- `0fc8cce0` docs(pipeline-reporting): Clients filters are pruned after each load

## Gate outcomes

- Gate 1: red at step 1 (`js/lib/api-pipeline-reporting.test.js` pinned the `Api.pipelineReporting` block without `pots`), fixed in `f23e520a`, re-entered, then passed (frontend 4187/4187); `run-tests.sh` skipped — green at `05d9873d`, no backend or harness change since; audit none.
- Gate 2: branch stack reused from Task 6; acceptance list verified (pre-ticks plus every manual item positive); browser question answered yes; branch stack torn down.
- Gate 3: round 1 = the plan's final review at `d3ea710e` (F1 Important, F2 pre-existing, F3-F6 nits, plus the TEST_CASES Auto marks), the scoped review of `f23e520a` (no findings) and `/security-review` (no findings); the user chose "Fix everything now", fixed in `cbe3dbb0`; round 2 scoped to `f23e520a..cbe3dbb0`: one doc nit, fixed under the same rule in `0fc8cce0`, round closed by the text-only rule; no finding on Spec or Plan, none on pre-existing prose; backend re-run not needed (no backend change after `05d9873d`).
- Gate 4: merged (`7b46e497`, merge commit); backup `backups/pdash-backup-2026-12-23-100740.dump`; no migration; pdash-api restarted and healthy at 2026-12-23T09:08:42Z; worktree removed (with `--force`: untracked scratch only — shots, SDD folder, `.env`, `node_modules`; SDD ledger and final review copied to `.superpowers/cycle-log/` first); local branch deleted.
- Gate 5: sync-docs touched `CLAUDE.md` (Pages row of `pipeline-reporting.html`); every other document already on branch.

## Code review follow-ups

None.

## Roadmap notes

- Gate 1 red: Task 2's implementer searched for tests pinning `js/api.js?v=` but not for tests pinning the `Api.pipelineReporting` block itself.
- `test-api.js` PTR block failed between 00:00 and 01:00/02:00 Rome: its `day()` helpers took the UTC date while the server checks against today in Europe/Rome; fixed on the branch (`05d9873d`, test-only). The re-review noted a residual edge: within about an hour of Rome midnight on DST switch days, a 24 h step can land one calendar day off (test helper only).
- A queued `DELETE` of a pipeline year in `test-api.js` cleanup answers 409 before its proposals are deleted and 200 on a later retry; not a failure, left as is.
- Task 6 back-dated the verification snapshot's `as_of` on the branch DB: a POT target changed on the snapshot's own day shows in that snapshot's reading (end-of-day rule of Spec §3), recorded as an accepted difference in `docs/pages/pipeline-reporting.md`.
- Pre-existing, Vue dev build only: `toggleMenu` throws `this.$el.querySelector is not a function` (same code on main; the production build works).
- A group POT's sub line lists every client of the group today, including one with its own POT (per Spec §4), while its deals count only in the client's row — may read as double counting; a candidate for cycle 6b.
- By owner with several owners was never rendered on the branch stack (one deal owner in the data).
- Rulings taken by the coordinator during execution (SDD ledger, the final review agreed with all of them): P1 `potTargetAt` decides the Rome day with `todayInRome(new Date(ts))`; P2 Task 4 also ran the architecture and doc-paths guards; P3 implementers strictly in order, never two at once; P4 the PTR `day()` fix inside a Task 2 fix round; P5 Task 4 uses its own `_clientsCounter` and a `clExpanded` map; P6 the No POT row shows only with deals.

## Sync-docs outcome

- Scope: ARCHITECTURE.md yes (already on branch — §5 route and page entry, checked); CLAUDE.md yes (updated); TEST_CASES.md yes (already on branch, SNP-25 and PRO-48..56); test-api.js yes (already on branch, SNP-25); PRD yes (already on branch, `docs/prd/pipeline.md` §4.10; `PRD.md` §3 unchanged, no page added or removed); handbook yes (manual already on branch; `handbook/restricted/production-checklist.md` checked, no migration or deploy step added, unchanged); PROCESS.md no; memory yes.
- `CLAUDE.md`: the Purpose of the `pipeline-reporting.html` row now names the Clients tab (POTs, owners).
- PROCESS.md gate: none of the three conditions applied.

## Memory outcome

- `project_pipeline_reporting_redesign.md`: description "…Baseline cycle MERGED 2026-12-22 (`3dd15c39`); next: cycles 6/7 or the assistant privacy cycle — ask" → "…; cycle 6a Clients tab MERGED 2026-12-23 (`7b46e497`); next: cycle 6b, then 7 or the assistant privacy cycle — ask"; 6a "not executed yet" → "MERGED 2026-12-23 (see below)"; new paragraph "Cycle 6a (Clients tab) MERGED 2026-12-23" with hash, report, what shipped, Gate 3 choice and next step (6b).
- `MEMORY.md`: the pipeline reporting line "6a Clients tab prepared … not executed yet" → "6a Clients tab MERGED 2026-12-23 (`7b46e497`, api restarted); next 6b (POT details, Linked projects, days in stage, proposal link)".
