# Finish-cycle report — pipeline-reporting-c4-overview

**Date:** 2026-12-21
**Branch:** pipeline-reporting-c4-overview → main
**Execution started:** 2026-12-21 13:24
**Merged at:** 2026-12-21 15:49
**Gate durations:** Gate 1 39m · Gate 2 19m · Gate 3 21m · Gate 4 28m · Gate 5 (to report) 5m — total 151m
**Cycle counters:** subagent dispatches 22 · review rounds 2 · full test-suite runs 3
**Gate 5 tests:** docs-and-script-tests → `npx vitest run scripts/ js/lib/test-cases-parse.test.js` ×3 (red, then green) (first: docs-only → same command)
**Risk class:** high-risk (`docs/superpowers/plans/2026-12-21-pipeline-reporting-c4-overview.md`) · review effort high
**Claims pre-check:** at Gate 1 it took about two minutes over the branch's `*.md` and caught two defects in `docs/js/nav.md`, a false predicate ("the three destinations from `NAV_MAIN`") and an incomplete enumeration (the page-name list without Pipeline reporting), fixed in `34ace9d3`; the Gate 3 re-check over round 1's two doc edits took about a minute and caught nothing; of round 1's five findings two were mechanical (the same false predicate, already fixed, and the incomplete ARCHITECTURE.md tree).
**Security review:** ran — `security-scope` review (pages, `js/nav.js`, `js/api.js` and the other shared files) · 0 findings; the commits after it were classified `skip` by `security-scope`.
**Acceptance:** 15 criteria and 12 TEST_CASES cases (PRO-01..PRO-12); pre-ticked from the green `npm test` at `d6e37f74`: 1 Voce di menu (`js/lib/nav-model.test.js`), 2 Accesso / PRO-02 (`js/lib/pipeline-reporting-page.test.js`), 7 Tessere models (`js/lib/pipeline-reporting-view.test.js`), 10 Movimenti classification and reconciliation (`js/lib/pipeline-movements.test.js`); verified by hand with a positive outcome on the branch stack: the other 11 criteria and PRO-01, PRO-03..PRO-12 (grouped as items A–N); nothing left unverified.

## What was done

16 commits:

- `afbb4279` feat(money): formatMoneyCompact for compact EUR amounts
- `163ee46f` fix(money): bump ?v= of money.js importers
- `f9bad177` feat(pipeline-reporting): movement classification
- `8e7c1167` feat(pipeline-reporting): URL state, compare default and year pill
- `6f76ed12` feat(pipeline-reporting): tile and stage bar models
- `24638d95` feat(nav): admin-only Pipeline reporting entry
- `d3faf24c` feat(pipeline-reporting): page shell, header and data loading
- `e7e5881d` feat(pipeline-reporting): Overview tiles, stage bar and movements
- `6d1f9897` fix(pipeline-reporting): visual verification against boards
- `34ace9d3` docs: nav.md names the role-filtered NAV_MAIN entries
- `9daa6d2b` test: proposal-modals guard pins costgrid-calc.js v=17
- `39f05383` test: icons page-wiring count includes pipeline-reporting.html
- `d6e37f74` test: cycle-report CLI test timeout for full-suite load
- `b2e32316` fix(pipeline-reporting): sub-euro deltas read as no change
- `a57ec77c` fix(pipeline-reporting): reconciliation totals from the deal lists
- `6217d43d` fix(money): formatMoneyCompact always groups thousands

## Gate outcomes

- Gate 1: claims pre-check fixed 2 doc defects (`34ace9d3`); `npm test` red at step 1 twice — `js/lib/proposal-modals-guard.test.js` pinned `costgrid-calc.js` v=16 (`9daa6d2b`), `js/lib/icons.test.js` pinned 20 `initNav` pages (`39f05383`), and `scripts/cycle-report.test.js` timed out at 60 s inside the full suite while passing alone (timeout raised, `d6e37f74`); then passed (frontend only, no backend path, `run-tests.sh` not needed); site-export tests not needed; audit none.
- Gate 2: ordinary path, branch stack reused from Task 8; 4 criteria pre-ticked, 14 manual items verified with a positive outcome; browser verification confirmed; branch stack torn down.
- Gate 3: round 1 = the plan's final review at `6d1f9897` (5 nits) + a scoped review of `6d1f9897..d6e37f74` (none) + the security review (none); disposition: 1 already fixed by Gate 1, 1 on pre-existing prose outside the diff (no action, then covered by `/sync-docs`); the user chose "Fix everything now" for the other 3 (`b2e32316`, `a57ec77c`, `6217d43d`); round 2 scoped to `d6e37f74..6217d43d`: no findings. No backend re-run (no backend path).
- Gate 4: merged with a merge commit (`8ead2fbb`; main had advanced one docs commit), pushed; no migration, no `api/` change, so no backup and no restart; worktree removed, local branch deleted.
- Gate 5: `/sync-docs` updated `PRD.md`, `docs/prd/pipeline.md`, `handbook/restricted/ARCHITECTURE.md`, `handbook/public/manual.md`; step 3 red on the first run (`scripts/decision-ledger-guard.test.js`, its two live-repo tests timing out under the `scripts/` run, passing alone and on a second run), fixed with an explicit 60 s timeout on those two tests like the file's other git-bound tests, then green; the red voided the pre-authorisation, so the commit was asked.

## Code review follow-ups

None.

## Roadmap notes

- **Master Data's "Open in Pipeline reporting" buttons are still disabled** ("Not available yet.", `master-pipelines.html`) although the page now exists; `docs/prd/master-data.md` still says "shown disabled until that page exists". A small follow-up cycle (or cycle 5) enables them.
- Task 8's visual verification found a real defect the unit tests could not: the API's `reading.weights` keys are lowercase, the view read capitalised keys because the Task 4 fixture had the wrong shape (fixed in `6d1f9897`).
- Gate 3 F4 was fixed on the frontend only: the Total reconciliation line takes both ends from the deal lists, so it adds up by construction; the tiles still come from the readings, which for Today are a separate request from the deals. One combined live endpoint would need backend work (out of scope this cycle).
- The user asked at Gate 3 where a deal's whole pipeline history can be seen: Movements are the net change between two dates; the history is the cycle-5 deal drawer, read from `change_log`.
- The transitive `?v=` bump of importers is still unguarded (B-200 open); this cycle bumped `cg-rates`, `costgrid-calc`, `master-clients`, `master-roles`, `pipeline-targets` and `md-subnav` by hand twice.
- Open cosmetic differences from Task 8: achievement-label wrap and "Back to today" banner height at 390px, header wrap at 1024px; PR-25a and PR-25g not shot; `shots/pipeline-reporting/today-total` predates the weights fix.
- At Gate 1 one extra full-suite run was started by mistake and stopped (not counted).
- Task 8's commit trailer reads "Claude Sonnet 5.5" instead of the session attribution; history not rewritten.
- SDD rulings, in the order made, each with its cost if wrong: (1) `formatMoneyCompact` formats millions from the raw amount, the thousands-rounded value only picks M or K — one-line change; (2) Task 8 dispatched to a Sonnet implementer, the coordinator re-read the PNGs — one more capture round; (3) `buildStageBar(now, reading, currencies)` takes a third argument — a signature tweak; (4) the page's own script, stylesheet and new modules stay `?v=1` across Tasks 6-8 and the Gate 3 fixes (never released before this merge) — a bump; (5) Task 1's implementer concern accepted as a gap: the money.js importers' own `?v=` bumped transitively.

## Sync-docs outcome

Scope pass over `8ead2fbb^1..8ead2fbb`: 1 ARCHITECTURE.md yes — §7 directory tree gained `pipeline-reporting.html` and `css/pipeline-reporting.css`, §3.2 permission matrix a "View pipeline reporting" row; 2 CLAUDE.md yes — already on branch (Pages row), checked, no change; 3 TEST_CASES.md — already on branch (section 36, PRO-01..PRO-12); 4 test-api.js no — no API change; 5 PRD yes — new page is user-visible by definition: `docs/prd/pipeline.md` §4.10 "Pipeline Reporting" added, `PRD.md` §3 menu table row, the "three primary views" and sidebar sentences and the Index row for §4 updated; 5c yes — `handbook/public/manual.md` "Pipeline reporting (admin)" section in the Pipeline chapter (the menu row was already on branch), production checklist checked, no change (no migration); 6 PROCESS.md no — none of the three conditions (the cycle-report timeout is a test fix); 7 memory yes.

## Memory outcome

- `project_pipeline_reporting_redesign.md`: description "…cycle 3 … MERGED 2026-12-21 (`73b2e0f4`), next cycle 4 page shell + Overview" → "…cycle 4 page shell + Overview MERGED 2026-12-21 (`8ead2fbb`), next cycle 5 chart + deal drawer + Snapshots tab"; added the "Cycle 4 MERGED" paragraph (report path, F4 decision, the deal-history question, the disabled Master Data buttons, next cycle 5).
- `MEMORY.md`: the Pipeline reporting line "next cycle 4 page shell + Overview" → "cycle 4 … MERGED 2026-12-21 (`8ead2fbb`, frontend only); next cycle 5 chart + deal drawer + Snapshots tab".
