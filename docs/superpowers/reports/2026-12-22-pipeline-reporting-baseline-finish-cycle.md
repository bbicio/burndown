# Finish-cycle report — pipeline-reporting-baseline

**Date:** 2026-12-22
**Branch:** pipeline-reporting-baseline → main
**Execution started:** 2026-12-22 15:52
**Merged at:** 2026-12-22 23:24
**Gate durations:** Gate 1 8m · Gate 2 10m · Gate 3 6m · Gate 4 2m · Gate 5 (to report) 1m — total 454m
**Cycle counters:** subagent dispatches 18 · review rounds 3 · full test-suite runs 1
**Gate 5 tests:** docs-only → `npx vitest run scripts/ js/lib/test-cases-parse.test.js` ×1 (green on first run)
**Risk class:** high-risk (`docs/superpowers/plans/2026-12-22-pipeline-reporting-baseline.md`) · review effort high
**Claims pre-check:** Gate 1 cost about 3 minutes and caught 4 false predicates: the Evolution sentences of `handbook/public/manual.md`, `docs/prd/pipeline.md` §4.10 and PRO-28, which still described an upcoming year as empty, and one clause of the accepted differences in `docs/pages/pipeline-reporting.md`; fixed in `089af0d9`. Round 1 had 6 findings; the 2 Important ones were the same false predicates (mechanical, false-predicate class), already fixed by the pre-check; the other 4 were judgement or test findings. The Gate 3 re-checks over the round fixes (`e2624e7d`) cost about 2 minutes and found nothing.
**Security review:** ran — `security-scope` review, triggered by the scoped files `js/lib/pipeline-evolution-chart.js`, `pipeline-evolution-lines.js`, `pipeline-evolution-series.js`, `pipeline-reporting-view.js`, `pipeline-upcoming.js`, `js/pages/pipeline-reporting.js`, `pipeline-reporting.html` · 0 findings. Launched at the last task's commit `3a81e350`; the later commits are docs and tests (`security-scope` skip).
**Acceptance:** 3 criteria pre-ticked from `npm test` green at `089af0d9` (3 started years unchanged, 8 Upcoming rule, 9 Text); 8 criteria and 8 TEST_CASES rows (PRO-28, PRO-41..47) verified by hand on the branch stack with a positive outcome; none left unverifiable.

## What was done

11 commits:

- `7ebf58ab` feat(pipeline-reporting): upcoming year rule and deal list
- `02a02d4d` feat(pipeline-reporting): Baseline item in the Evolution series and table
- `16224e57` feat(pipeline-reporting): Baseline column in the Stacked and Lines views
- `173aa4d8` feat(pipeline-reporting): Baseline column of an upcoming year in the Evolution card
- `a9dc385b` fix(pipeline-reporting): kind of the Baseline column
- `bc89c8fa` feat(pipeline-reporting): deal list of an upcoming year in Between dates
- `3a81e350` fix(pipeline-reporting): Baseline visual verification
- `089af0d9` docs: Baseline column of an upcoming year in the Evolution descriptions
- `e2624e7d` docs: Baseline band in the Evolution views and stopIndex
- `1833e0a7` test(pipeline-reporting): scheduled target with the Baseline; deal list total
- `d91e4d9b` test(pipeline-reporting): drop assertions that could not fail

## Gate outcomes

- Gate 1: passed — claims pre-check fixed 4 false predicates (`089af0d9`), `npm test` 171 files / 4105 tests green, no backend or harness path (run-tests.sh not needed), site-export tests not needed, audit none.
- Gate 2: ordinary path, branch stack from Task 6 reused (HEAD unchanged), acceptance checklist all ticked, browser verification yes, branch stack torn down.
- Gate 3: 3 rounds. Round 1 = the plan's final review (6 findings: 2 Important docs, already fixed by Gate 1 step 0; 4 nits) + the security review (0); the user chose "Fix everything now"; disposition by target: none on frozen specs/plans, none on pre-existing prose. Round 2 (scoped `3a81e350..1833e0a7`): all 6 addressed, 2 new nits on the new tests, fixed under the same rule (`d91e4d9b`). Round 3 (scoped `1833e0a7..d91e4d9b`): both addressed, no new finding. Backend re-run: not needed, no backend path in the diff.
- Gate 4: merged with `--no-ff` (`3dd15c39`, main had not diverged), pushed; no `api/` change, so no backup, no migration, no restart; worktree removed (with `--force`, it held only gitignored shots and SDD scratch; ledger copied to `.superpowers/cycle-log/` first), branch deleted.
- Gate 5: sync-docs touched no repo file (every document was updated on the branch); memory updated.

## Code review follow-ups

None.

## Roadmap notes

- Out-of-scope check (Gate 4): `docs/js/lib.md`, `docs/pages/pipeline-reporting.md`, `docs/prd/pipeline.md`, `handbook/public/manual.md`, `handbook/restricted/ARCHITECTURE.md` are outside the Plan's **Files** lists; each is on the **Docs:** line of its task.
- The Task 6 implementer did not open the boards PR-09/PR-21/PR-24; the Task 6 reviewer did the comparison (the boards have no Baseline column or upcoming-year list, so only the shared idiom was compared).
- Branch DB only (Task 6): an on-request snapshot backdated to 2026-12-01; two 2027 deals' stages changed. Gone with the branch stack.
- Task-level minors left as they are (final-review triage "can stay"): the Baseline popover reads "Target: No target" while the target line is drawn from January (product call, documented as an accepted difference); the separator is hard to tell from the selected band's edge when As of is Today; at 1024 the popover covers the Baseline axis label; Lines end labels near zero touch the axis (as the Today point); the template detects the Baseline by `month === 0` while the models also carry `kind: 'baseline'`; `baseline.weights` is undefined rather than null without weights.
- Rulings taken by the coordinator during execution (all upheld by the final review): P1 — `upcomingDealList(deals, { weighted, currencies }) → { rows, total, totalText, weightedText }` as the Plan says, over the Spec's shorthand; P2 — `columnDetail` titles the Baseline "Baseline · <day>"; P3 — one `?v=` bump per file per branch, chart 12 and lines 9 bumped in Task 2 for their import lines; P4 — architecture and doc-paths guards also run in Task 4; P5 — implementers strictly sequential, reviews overlapping only on disjoint files.

## Sync-docs outcome

Scope pass: §1 ARCHITECTURE yes — already on branch (`pipeline-reporting.html` entry lists `pipeline-upcoming.js`), checked against the page's module tags; no route, table or migration. §2 CLAUDE.md no — the `js/lib/` entry is an index pointing to `docs/js/lib.md`, the Pages purpose of `pipeline-reporting.html` is still accurate. §3 TEST_CASES yes — already on branch (PRO-41..47, PRO-28). §4 test-api.js no — no API change. §5 PRD yes — already on branch (`docs/prd/pipeline.md` §4.10); `PRD.md` §3 unchanged (no page added or removed). §5c yes — `handbook/public/manual.md` already on branch; `handbook/restricted/production-checklist.md` checked, nothing about this page or its modules. §6 PROCESS.md gate: none of the three conditions. §7 memory: yes. No repo file changed by `/sync-docs`.

## Memory outcome

- `project_pipeline_reporting_redesign.md`: description "next decided by the user: an upcoming-year Baseline cycle (Evolution chart column 0 + Between dates), then cycles 6/7 or the assistant privacy cycle" → "upcoming-year Baseline cycle MERGED 2026-12-22 (`3dd15c39`); next: cycles 6/7 or the assistant privacy cycle — ask"; body "Baseline cycle prepared 2026-12-22, not executed yet" → a new "Baseline cycle MERGED 2026-12-22" paragraph (merge, report, accepted minors, next = ask) followed by the preparation paragraph kept as history.
- `MEMORY.md`: the Pipeline reporting line "next: the upcoming-year Baseline cycle — spec …, not executed yet; then cycles 6/7 or privacy — ask" → "upcoming-year Baseline cycle MERGED 2026-12-22 (`3dd15c39`, frontend only); next: cycles 6/7 or privacy — ask".
