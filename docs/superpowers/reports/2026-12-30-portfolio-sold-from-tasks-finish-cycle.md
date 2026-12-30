# Finish-cycle report — portfolio-sold-from-tasks

**Date:** 2026-12-30
**Branch:** portfolio-sold-from-tasks → main
**Execution started:** 2026-12-30 22:42
**Merged at:** 2026-12-30 23:06
**Gate durations:** Gate 1 5m · Gate 2 10m · Gate 3 7m · Gate 4 2m · Gate 5 (to report) 2m — total 26m
**Cycle counters:** subagent dispatches 3 · review rounds 2 · full test-suite runs 2
**Gate 5 tests:** docs-only → `npx vitest run scripts/ js/lib/test-cases-parse.test.js` ×1 (green on first run)
**Risk class:** high-risk (`docs/superpowers/plans/2026-12-30-portfolio-sold-from-tasks.md`) · review effort high
**Claims pre-check:** Gate 1 step 0 took about 2 minutes over the branch's `*.md` and caught 3 false or imprecise predicates (fixed in `b56f4aa3`); the Gate 3 re-check over round 1's `*.md` fix (`docs/js/lib.md`, one sentence) took under a minute and caught nothing; of round 1's 4 findings none was in the four mechanical classes — the cache-bust gap (finding 1) is a code defect, not a doc claim.
**Security review:** ran — `security-scope` review, triggered by `js/lib/portfolio-calc.js` · 0 findings; the commits after its HEAD `e0b87b6c` were `skip` for `security-scope`.
**Acceptance:** 11 Spec criteria + 5 `TEST_CASES.md` cases (R-13, R-18, R-41, PG-03, PG-16) · pre-ticked from automated runs: criteria 4, 5, 7, 8, 9, 10, 11 (`npm test` 4509/4509 at Gate 1; `js/lib/portfolio-calc.test.js`, `portfolio-guard.test.js`, `program-calc.test.js`, `program-guard.test.js`; the documentation guards) · verified by hand with a positive outcome on the branch stack: criteria 1, 2, 3, 6 and R-13, R-18, R-41, PG-03, PG-16 (criterion 3, R-41 and PG-16 after zeroing the sold hours of DEMO Valmora HCP Portal – Launch on the branch copy) · not verifiable here: none.

## What was done

5 commits:

- `d0e64b39` feat(portfolio): projectMoney, one definition of sold and spent
- `13ccd681` feat(program): Budget tile on amounts, no proposal-fee fallback
- `e0b87b6c` feat(portfolio): cards and program rows from sold hours
- `b56f4aa3` docs: claims pre-check fixes for portfolio-sold-from-tasks
- `831b5623` fix(portfolio): complete cache-bust cascade, no-tasks spend, dead pipelineBudget deps

## Gate outcomes

- Gate 1: passed (frontend only; `npm test` 179 files / 4509 tests), claims pre-check fixed 3 sentences, site-export tests not needed, audit none, `run-tests.sh` not needed (no backend path).
- Gate 2: ordinary path, branch stack reused (started for the Task 3 visual check at `e0b87b6c`; later commits docs-only, no rebuild); all 9 manual items verified; browser question answered yes; branch stack torn down.
- Gate 3: round 1 = the plan's final review at `e0b87b6c` (1 Important, 1 Minor, 2 nits) + security review (0); `b56f4aa3` no-code, not reviewed; user chose "fix everything now", all four fixed in `831b5623` (no-tasks spend RED→GREEN test, targeted tests 889/889); round 2 scoped to `e0b87b6c..HEAD` at high: no findings. Disposition by target: 0 on Spec/Plan, 0 on pre-existing prose. Backend re-run: nothing to run (no backend path).
- Gate 4: merged, merge commit `ea70dea3` (main had advanced 1 commit), pushed; no migration, no backup, no API restart (no `api/` path); worktree removed, local branch deleted.
- Gate 5: sync-docs updated `docs/js/lib.md` (program-calc entry); report written; no follow-ups to record.

## Code review follow-ups

None.

## Roadmap notes

- Plan defect (Plan frozen, not edited): its cache-busting constraint listed only the `portfolio-calc.js` import bumps and missed the cascade to `project-report-calc.js` (`?v=4`) and `report-entries.js` (`?v=1`); caught by the final review, fixed in `831b5623`.
- `cardData()`'s `budgetBadgeHtml` is still computed, and still reads `getPipelineBudget`, but no template renders it (`grep -n budgetBadgeHtml portfolio.html` → nothing): dead output, out of scope by the Spec.
- No project in the cloned data had zero billable sold hours; the "no sold hours" criteria were verified after editing a project on the branch copy.
- `docs/js/lib.md`'s program-calc entry says it is "the one place in `js/lib/` where one module imports another", which `project-report-calc.js` and `report-entries.js` contradict; pre-existing descriptive prose, not a rule, left as is.
- Execution: no `.superpowers/sdd/` ledger was kept (task-start/task-done do not run on this host); no Ruling was needed. Two test adjustments: the template guard matches `stats.grandEst` (`pinnedSummary` keeps its own `grandEst`) and `hasPhasing` as a whole word (`hasPhasingEur` stays).

## Sync-docs outcome

Scope pass: §1 ARCHITECTURE.md no (no route, table or layer change; its `portfolio.html` entry already lists the four modules) · §2 CLAUDE.md no (no file added, removed or repurposed) · §3 TEST_CASES.md already on branch (R-13, R-18, R-41, PG-03, PG-16) · §4 test-api.js no (no API change) · §5 PRD: `docs/prd/reporting.md` already on branch; `PRD.md` not necessary (no page or navigation change) · §5c manual already on branch, production checklist not triggered (neither ARCHITECTURE.md nor PRD.md changed) · §6 PROCESS.md gate: none of the three conditions · §7 memory: yes.

Updated: `docs/js/lib.md` — the program-calc entry still listed `pipelineBudget` among `projectMetrics`' deps; it now says money comes from `projectMoney()` without the proposal-fee fallback and documents `programTotals().moneyPct`.

## Memory outcome

- `project_smartsheet_integration_poc.md`: added "2026-12-30: between C1 and C2 the user ran the separate cycle `portfolio-sold-from-tasks` (…merged `ea70dea3`), and chose to resume C2 right after it." before the How to apply line (before: nothing about it).
- Checked, no change: `MEMORY.md`, `project_pipeline_reporting_redesign.md`.
