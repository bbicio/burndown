# Finish-cycle report — pipeline-reporting-c5-chart-drawer-snapshots

**Date:** 2026-12-21
**Branch:** pipeline-reporting-c5-chart-drawer-snapshots → main
**Execution started:** 2026-12-21 19:25
**Merged at:** 2026-12-21 21:28
**Gate durations:** Gate 1 12m · Gate 2 52m · Gate 3 23m · Gate 4 4m · Gate 5 (to report) 2m — total 126m
**Cycle counters:** subagent dispatches 27 · review rounds 3 · full test-suite runs 9
**Gate 5 tests:** docs-only → `npx vitest run scripts/ js/lib/test-cases-parse.test.js` ×1 (green on first run)
**Risk class:** high-risk (`docs/superpowers/plans/2026-12-21-pipeline-reporting-c5-chart-drawer-snapshots.md`) · review effort high
**Claims pre-check:** at Gate 1 about three minutes, four defects fixed in `9b9ea0b5` (a stale sentence on the chart's units, a wrong name `state.targets`, two numbers in prose); the scoped re-check of the Gate 1 fix found nothing; at Gate 3 the re-checks of the round fixes found one whole-file line-ending change in `docs/api/lib.md` (restored in `1ba6df3e`) and no false sentence; of round 1's eleven findings two (M-8 false statements, M-9 numbers in prose) fall in the mechanical classes.
**Security review:** ran — `security-scope` review (new admin route, rate limit, `api/` and page writes) · 0 findings; the later ranges were checked by the scoped `/code-review` rounds.
**Acceptance:** fifteen Spec criteria and eight `TEST_CASES.md` cases (PRO-10, PRO-13..19) listed · pre-ticked: 8 Limite, 11 Tab accessibili, 12 Permessi (`scripts/run-tests.sh` green at `1088a471`, `npm test` green at `a7811d1b`) · all the others verified by hand on the branch stack with a positive outcome · none left unverifiable.

## What was done

18 commits:

- `0cc5df6c` feat(pipeline-reporting): deal history rules (fee from structure, stage events)
- `9d892bce` feat(pipeline-reporting): evolution chart model
- `4990474f` feat(pipeline-reporting): deal history view model
- `d0d877d1` fix(pipeline-reporting): deal history days in Europe/Rome, in-stage-since from timestamp
- `5d2eea44` feat(pipeline-reporting): snapshots tab state, table rows, deal history API method
- `792be551` docs(pipeline-reporting): deal history days are Europe/Rome days
- `b7fcf600` feat(master-data): open a pipeline year in Pipeline reporting
- `1088a471` feat(pipeline-reporting): deal history route, stage totals in snapshot list, snapshot rate limit
- `af728931` feat(pipeline-reporting): Snapshots tab, target history, failed month-end banner
- `e5155273` feat(pipeline-reporting): evolution chart and Take snapshot
- `0bd4e8f0` feat(pipeline-reporting): deal history drawer
- `46cbb237` fix(pipeline-reporting): visual verification against boards
- `9b9ea0b5` docs: claims pre-check fixes for pipeline reporting cycle 5
- `a7811d1b` fix(pipeline-reporting): Gate 1 — deal-history route in ARCHITECTURE.md, Master Data link tests follow the live link
- `e22d7226` fix(pipeline-reporting): Gate 3 round 1 — drawer header, event order by instant, limiter refund, chart observer, reduced history read, stale targets
- `1ba6df3e` docs: restore LF line endings of docs/api/lib.md
- `d2b1f8c2` fix(pipeline-reporting): Gate 3 round 2 — POT query, retry of a failed first load, SNP-23 note
- `3e7fa273` fix(pipeline-reporting): Gate 3 round 3 — a tab picked before the first load succeeds survives Retry

## Gate outcomes

- Gate 1: red at step 1 (`scripts/architecture-guard.test.js`: the deal-history route missing from ARCHITECTURE.md §6; `master-pipelines-target-ui.test.js` still pinned the disabled link; `master-pipelines-reporting-link.test.js` did not follow Task 10's button), fixed in `a7811d1b`, re-entered, then passed (`npm test` 3887/3887); site-export tests not needed; audit none; `run-tests.sh` skipped — green at `1088a471`, no backend or harness change since.
- Gate 2: ordinary path; branch stack reused from Task 10 (prepared data on its DB); acceptance checklist all verified; browser verification yes; stack torn down.
- Gate 3: round 1 = the plan's final review at `46cbb237` (1 Important, 10 Minor) + scoped review of `46cbb237..a7811d1b` (none) + security review (none); the user chose "Fix everything now" (M-10 ruled to keep the all-or-nothing load of Spec §3, only its stale cache fixed); round 2 on `a7811d1b..1ba6df3e`: 1 Critical (an `ORDER BY` expression on a `UNION ALL`, which `scripts/run-tests.sh` confirmed as a 500 on SNP-21/22) + 2 Minor, all fixed; round 3 on `1ba6df3e..d2b1f8c2`: 1 Minor, fixed in `3e7fa273`; at the round cap the user chose (b); `scripts/run-tests.sh` green at `d2b1f8c2` (1474/1474), no backend change after it. No finding targeted the Spec or the Plan, none pre-existing prose.
- Gate 4: merged `1fdcbb4a` (`--no-ff`, main had not diverged), pushed; `scripts/backup-db.sh` wrote `backups/pdash-backup-2026-12-21-212750.dump`; no migration; pdash-api restarted and healthy at 2026-12-21T20:28:44Z; worktree removed, local branch deleted.
- Gate 5: `/sync-docs` touched `docs/prd/pipeline.md`, `CLAUDE.md`, `handbook/restricted/ARCHITECTURE.md`, `handbook/restricted/TEST_CASES.md`.

## Code review follow-ups

None — every finding of the three rounds was fixed.

## Roadmap notes

- Rulings taken during plan execution (SDD ledger, `.superpowers/cycle-log/pipeline-reporting-c5-ledger.md`): Draft → any non-Draft stage is `published`; the plan's label literals are illustrative; the limiter refunds a slot only for a failed write; no diamond for a target revision dated before the oldest drawn column; Task 6's Review Focus 5 test carried into Task 7; the chart drawn one unit per pixel from the card width instead of the plan's fixed 1000×300 viewBox; M-10 keeps the all-or-nothing load.
- Task 9's brief said no test pinned "Not available yet."; `js/lib/master-pipelines-target-ui.test.js` did. The Plan stays as written (frozen).
- The plan's Task 3 interface (`viewBox 0 0 1000 300`, `CHART_BOX`) is superseded by `chartBox(width)`.
- The final review's triage put the remaining deferred task minors (ledger) in the backlog bucket; they were not raised as Gate 3 findings: unthrottled-resize items are closed by M-4; the rest are cosmetic or unreachable on real data.
- The visual-verification data used synthetic change_log rows, so the drawer's fee line in the PNGs is flat.
- New cycle requested by the user at Gate 3 (not in this branch): an Evolution cycle — per-stage values (popover on hover/focus, detail pinned on click), a Chart | Table switch, an "Include on-request snapshots" check, and a stage-mix view (A 100% columns recommended; C small multiples and D flows between stages also wanted, D over the whole year, desktop only acceptable).

## Sync-docs outcome

Scope pass: 1 ARCHITECTURE yes (already on branch for §6; the page's tree entry updated: deal-history route, apiSave writes, the two new modules) · 2 CLAUDE.md yes (Pages row purpose of `pipeline-reporting.html`) · 3 TEST_CASES yes (already on branch for PRO-*; PTU-07 still described the disabled link, rewritten) · 4 test-api.js already on branch · 5 PRD yes — `docs/prd/pipeline.md` §4.10 updated (Take snapshot, tabs, Evolution, deal history, Snapshots tab; the purpose line no longer says nothing writes); `docs/prd/master-data.md` already on branch · 5c manual already on branch, production checklist checked, no change (no migration, no worker) · 6 PROCESS.md gate: none of the three conditions · 7 memory yes.

## Memory outcome

- `project_pipeline_reporting_redesign.md`: "Cycle 5 spec + plan committed … Not yet executed" → "Cycle 5 … MERGED 2026-12-21 (`1fdcbb4a`)", plus the user's Evolution-cycle requests as next; description line updated the same way.
- `MEMORY.md`: the Pipeline reporting line "cycle 5 spec+plan committed … not executed yet" → "cycle 5 … MERGED 2026-12-21 (`1fdcbb4a`, api restarted); next: an Evolution cycle …".
