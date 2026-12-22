# Finish-cycle report — pipeline-reporting-e2-year-grid

**Date:** 2026-12-22
**Branch:** pipeline-reporting-e2-year-grid → main
**Execution started:** 2026-12-22 02:19
**Merged at:** 2026-12-22 12:01
**Gate durations:** Gate 1 17m · Gate 2 58m · Gate 3 89m · Gate 4 27m · Gate 5 (to report) 4m — total 598m
**Cycle counters:** subagent dispatches 26 · review rounds 4 · full test-suite runs unknown (coordinator: `npm test` ×3, one of them ended by vitest pool timeouts; `api` `npm test` ×4; `scripts/run-tests.sh` ×2; implementers' own full runs not counted)
**Gate 5 tests:** docs-only → `npx vitest run scripts/ js/lib/test-cases-parse.test.js` ×1 (green on first run)
**Risk class:** high-risk (`docs/superpowers/plans/2026-12-22-pipeline-reporting-e2-year-grid.md`) · review effort high
**Claims pre-check:** Gate 1 step 0 grepped every symbol, route and method cited by the branch's markdown and regenerated the `Api.pipelineReporting` enumeration from `js/api.js`, in about 4 minutes, and found nothing; the Gate 3 re-checks over each round's `*.md` fixes cost a few minutes in all and found nothing; of round 1's 14 findings none fell in the four mechanical classes (M9, counts in prose, was left out as a judgement call).
**Security review:** ran — `security-scope` review, triggered by `api/src/lib/pipeline-year-grid.js`, `api/src/routes/pipeline-snapshots.js`, `api/src/services/pipeline-snapshots.js`, `js/api.js`, `js/lib/pipeline-year-grid.js`, `js/pages/pipeline-reporting.js` and the HTML pages · 0 findings at 94af5f22; the commits after it were checked for security defects inside each scoped `/code-review` round (none found).
**Acceptance:** Spec criteria 1-12 and TEST_CASES PRO-29..40 · pre-ticked: 8 URL (`npm test`, `js/lib/pipeline-reporting-view.test.js`), 9 Route (`scripts/run-tests.sh`, SNP-24) · verified by hand on the branch stack with a positive outcome: criteria 1-7, 10-12, PRO-29..39, then the Gate 2 changes A (Baseline column, PRO-40/PRO-31) and B (blank cells, PRO-30) and the "Baseline" label · not verifiable here: none.

## What was done

13 commits:

- `d20e9c4d` feat(pipeline-reporting): year grid pivot of month-end snapshots
- `0d1e855b` feat(pipeline-reporting): year grid rows, sort and filters
- `53d49c4a` feat(pipeline-reporting): year grid read route
- `2751a760` feat(pipeline-reporting): Movements view parameter in the URL
- `b124285f` feat(pipeline-reporting): Movements over the year grid
- `7d343246` fix(pipeline-reporting): year grid fee and cell alignment
- `4bf89f43` feat(pipeline-reporting): year grid sort, filters and small screens
- `94af5f22` fix(pipeline-reporting): E2 visual verification
- `b0d3e009` fix(pipeline-reporting): year grid baseline for an upcoming year and blank cells before a deal appears
- `0cb1bd0f` fix(pipeline-reporting): year grid baseline column reads Baseline
- `0702c317` fix(pipeline-reporting): Gate 3 round 1 findings
- `a109fa91` fix(pipeline-reporting): Gate 3 round 2 findings
- `9801904f` fix(pipeline-reporting): Gate 3 round 3 — year source wording of the grid sentences

## Gate outcomes

- Gate 1: passed — claims pre-check clean, `npm test` green, `scripts/run-tests.sh` green at 94af5f22 (Task 2's earlier green run did not record `git status --porcelain` + HEAD, so it did not count), site-export tests not needed, audit none.
- Gate 2: ordinary path, branch stack reused from Task 7; acceptance checklist all ticked; the user then decided two behaviour changes (A: live "Baseline" column before January for an Upcoming year; B: blank cells before a deal's first appearance) — Gate 2 stopped as *fix now*, fixed in `b0d3e009` and `0cb1bd0f` (branch api container restarted only), re-verified by the user, browser question answered yes, branch stack torn down.
- Gate 3: round 1 = final whole-branch review at 94af5f22 (1 Important I1, 9 Minor) + security review (0) + scoped review of the Gate 2 commits (4 Minor); disposition by target: none; user rule "Fix everything now" → `0702c317`; round 2 (3 Minor) and round 3 (1 Minor, wording) fixed under the same rule (`a109fa91`, `9801904f`); cap reached, user chose (a) one more round; round 4 clean. Backend re-run: `scripts/run-tests.sh` green at a109fa91 (1481/1481); `9801904f` touched no backend path. A visual check of the M6 fix on a fresh branch stack found no defect.
- Gate 4: merged (`9876c85a`, `--no-ff`; main had not diverged), pushed; `scripts/backup-db.sh` snapshot `backups/pdash-backup-2026-12-22-120002.dump`; no migration; pdash-api restarted and healthy at 2026-12-22T11:02:39Z; branch stack torn down on the user's answer; worktree removed by git and branch deleted — the empty worktree directory could not be removed (held by another process).
- Gate 5: `/sync-docs` updated `handbook/restricted/ARCHITECTURE.md` (route row and page entry); see below.

## Code review follow-ups

None — every finding of the four rounds was fixed.

## Roadmap notes

- **Next cycle, decided by the user at Gate 2:** a Baseline (T0) for an **Upcoming year only** in the Evolution chart (a column 0 "Baseline" before January with the live situation) and in Movements · Between dates (every deal of the year with its current stage and fee, no change column). Separate cycle with its own Spec: it changes E1's series/chart/table and the compare logic.
- Spec decisions superseded at Gate 2 (Spec frozen, not edited): Spec §3/§4 "Today only in the current year" (coordinator ruling R6) — an Upcoming year now has a live Baseline column; Spec §4 "—" for every month the deal was absent — now blank before the first appearance. Spec §3's cell shape now carries `currency` (finding I1). Spec §5 still shows `monthsInStage(cells, months)`; the code follows the Plan's `(deal, months)` (ruling R1).
- Test hygiene to watch: one `api` `npm test` run during the round-1 fix printed an assertion trace that five later runs did not reproduce (test not identified); one full `npm test` run ended with vitest "Timeout terminating forks worker" on many files while the host was loaded, the rerun was green.
- Process: Task 4's implementer edited the main checkout's `pipeline-reporting.html` by path for a moment and reverted it (main verified clean); Task 2 bumped `js/api.js?v=` with a literal sed on the tag (verified no BOM, one line per file).
- The empty directory `.claude/worktrees/pipeline-reporting-e2-year-grid` is left on disk (held open by another process, likely the editor); remove it once released.

### Rulings made by the coordinator (SDD ledger)

- R1 — `monthsInStage(deal, months)` as the Plan says — cost if wrong: a one-line signature change.
- R2 — cell `title` stage word SIP/Expected/Anticipated/Committed/Lost (Canceled) — cost if wrong: wording.
- R3 — Spec over mock-up: one column per month, the Today month's own column labelled "Today" — cost if wrong: a layout change.
- R4 — implementer order 1, 3, 2, 4, 5, 6, 7, never two implementers at once — cost if wrong: none.
- R5 — later content changes to `css/pipeline-reporting.css` (and the page script) inside the branch keep the branch's own bump — cost if wrong: none in production.
- R6 — a future year showed no rows (Spec) — superseded by the user's Gate 2 decision A.
- Gate 3 round 2, N2 — the Evolution card's empty-state sentence keeps the browser year like its chart and year pill; only the grid's sentences take the year of the live reading (Europe/Rome) — cost if wrong: a one-line year source.

## Sync-docs outcome

- §1 ARCHITECTURE.md: yes — §5 route row already on branch; updated the row (baseline column, currency per column) and the `pipeline-reporting.html` tree entry (`year-grid` route, `pipeline-year-grid.js`).
- §2 CLAUDE.md: no — no file-structure entry or page purpose changed beyond the Pages table summary, which stays accurate.
- §3 TEST_CASES.md: already on branch (PRO-29..40), checked against the code.
- §4 test-api.js: already on branch (SNP-24).
- §5 PRD: evaluated — `docs/prd/pipeline.md` §4.10 already on branch, accurate; `PRD.md` unchanged (no page added or removed).
- §5c handbook: manual already on branch; production checklist checked against the ARCHITECTURE change — no migration, worker or deploy step changed, no edit.
- §6 PROCESS.md gate: none of the three conditions — not touched.
- §7 Memory: updated (see below).

## Memory outcome

- `project_pipeline_reporting_redesign.md`: description "…cycle E1 … MERGED (`f4de4c2e`); next E2 Movements over the year;" → "…; cycle E2 Movements over the year MERGED 2026-12-22 (`9876c85a`); next decided by the user: an upcoming-year Baseline cycle (Evolution chart column 0 + Between dates), then cycles 6/7 or the assistant privacy cycle;"; "Spec decision 8 … still to confirm" → "confirmed by the user before execution"; added the "Cycle E2 … MERGED" paragraph with the Gate 2 decisions and the next cycle; the Draft rule now says a month before the first appearance is blank and a later Draft/other-year month shows "—".
- `MEMORY.md`: the Pipeline reporting line "next: E2 … not executed yet" → "cycle E2 … MERGED 2026-12-22 (`9876c85a`) …; next decided by the user: an upcoming-year Baseline cycle …".
