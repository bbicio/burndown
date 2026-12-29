# Finish-cycle report — pipeline-reporting-weighted-svp

**Date:** 2026-12-29
**Branch:** pipeline-reporting-weighted-svp → main
**Execution started:** 2026-12-29 13:47
**Merged at:** 2026-12-29 17:15
**Gate durations:** Gate 1 10m · Gate 2 174m · Gate 3 15m · Gate 4 5m · Gate 5 (to report) 3m — total 213m
**Cycle counters:** subagent dispatches 29 · review rounds 3 · full test-suite runs unknown (the implementers' runs inside their subagents were not observed; the controller saw `npm test` red then green at Gate 1 and green at Gate 3, and two task runs of `scripts/run-tests.sh`)
**Gate 5 tests:** docs-only → `npx vitest run scripts/ js/lib/test-cases-parse.test.js` ×1 (green on first run)
**Risk class:** high-risk (`docs/superpowers/plans/2026-12-29-pipeline-reporting-weighted-sold-vs-planned.md`) · review effort high
**Claims pre-check:** Gate 1 step 0 took about 2 minutes and found 2 defects, both incomplete enumerations of the Phasing URL keys (`c3629fab`); the scoped re-entry after the count-pin red had no `*.md` change to check. At Gate 3 the round-1 fixes were re-checked in a few minutes with no new defect; round 2's three findings were all incomplete or wrong descriptions of sort orders in `docs/js/lib.md` (mechanical class: incomplete enumeration). Of round 1's findings, one (T-c) was mechanical.
**Security review:** ran — `security-scope` review, triggered by the `api/` paths (migration 044, `app-settings.js`, `pipeline-snapshots.js`) · 0 findings
**Acceptance:** criteria 1-10 and 13 pre-ticked (`npm test` 4409/4409 at `456f83fb`; `scripts/run-tests.sh` 1518/1518 at `68995efb`); 11 and 12 verified by hand; 14 (Documents) handed to Gate 3, where F1 fixed the PRD; every new or modified `TEST_CASES.md` case (PRO-54, PRO-64, PRO-65, PRO-71..PRO-78) verified by hand with a positive outcome — PRO-65 and PRO-75 after a detailed re-explanation, PRO-77 after the HTML tooltip fix.

## What was done

18 commits:

- `f239f9f7` feat(pipeline-reporting): stage weight history written on every weights save
- `03b75bd7` fix(pipeline-reporting): weightsAt reads the number -Infinity and Date effectiveFrom
- `68995efb` feat(pipeline-reporting): weights in the deal history, phasing and year grid answers
- `3e5093bb` feat(pipeline-reporting): weighAmount, weights note and Sold vs planned URL state
- `72078ac8` feat(pipeline-reporting): weighted phasing figures and the Sold vs planned series
- `71e9e054` feat(pipeline-reporting): weighted totals for Clients, the year grid and the deal history
- `1240eaac` feat(pipeline-reporting): Sold vs planned chart geometry
- `9dc552de` feat(pipeline-reporting): Total / Weighted across Phasing, Clients, Over the year and the deal history
- `fbe155e3` fix(pipeline-reporting): Task 7 review round 1 (PRO-54, gridModel doc, no-recording test)
- `dcef431d` feat(pipeline-reporting): Sold vs planned view in the Phasing chart
- `9883a42c` fix(pipeline-reporting): Task 8 review round 1 (bands behind lines, neutral banner, card gating)
- `01ba2ff3` fix(pipeline-reporting): weighted views and Sold vs planned visual verification
- `c3629fab` docs: Phasing URL keys in the parseReportingUrl and currentUrl descriptions
- `456f83fb` test: TEST_CASES count pin follows PRO-72..PRO-78
- `961c20ab` fix(pipeline-reporting): HTML tooltip on the Sold vs planned months
- `9c5eff8f` fix(pipeline-reporting): HTML tooltip on the Forecast evolution months
- `0113244c` fix(pipeline-reporting): Gate 3 round 1 (PRD, weighted sorts, drawer sub line, month sheet, tooltip state)
- `b1d9cb64` docs: weighted orders of the Clients, year-grid and month-sheet models (Gate 3 round 2)

## Gate outcomes

- Gate 1: red at step 1 (`js/lib/test-cases-parse.test.js` count pin 1255 did not follow PRO-72..PRO-78), fixed in `456f83fb`, re-entered, then passed (`npm test` 4409/4409); site-export tests not needed; audit: none; `run-tests.sh` skipped — green at `68995efb`, no backend or harness change since.
- Gate 2: ordinary path, branch stack reused from pre-flight; two fixes born at the gate on the user's request (`961c20ab`, `9c5eff8f`: HTML hover popover on the Sold vs planned and Forecast evolution months); stack torn down after the user's "yes".
- Gate 3: 3 rounds. Round 1 = the plan's final review (F1 Important: PRD §4.10 stale; 4 nits) + scoped review of `01ba2ff3..456f83fb` (no findings) + scoped review of `456f83fb..9c5eff8f` (3 nits) + security review (0); the user chose "Fix everything now" → `0113244c`. Round 2 (scoped): 3 Important doc findings on sort-order descriptions in `docs/js/lib.md`, fixed under the round-1 rule → `b1d9cb64`. Round 3: no findings. Disposition by target: none routed to Roadmap notes or BACKLOG. Backend re-run: not needed (no backend change after `68995efb`); `npm test` 4420/4420 at `b1d9cb64`.
- Gate 4: merged, merge commit `9f52bdd0` (no divergence), pushed; backup `backups/pdash-backup-2026-12-29-171534.dump`; migration 044 applied; pdash-api restarted and healthy at 2026-12-29T16:16:34Z; worktree removed, branch deleted.
- Gate 5: `/sync-docs` — every document already on branch; `docs/BACKLOG.md` gained B-579..B-581; memory updated.

## Code review follow-ups

None.

## Roadmap notes

- Task 9's visual check edited a Nov 30 month-end snapshot's weights by SQL on the branch DB only, to draw two Forecast lines with different weights.
- Pre-existing, outside the cycle: the Snapshots tab's Target history renders "€ 500.000initial" → B-581.
- Plan execution: subagent-driven, implementers on Sonnet; reviews on Sonnet (Tasks 1-6, 9, re-reviews) and Opus (Tasks 7-8, final, security).
- Deferred minors from the task reviews (the final review found none that must be fixed before merge): `proposalRows` carries an unused `weightedText`; a stage-event sub line shows the real "fee before → after" beside a weighted fee; a month-end Forecast read failure blanks the whole tab while in Sold vs planned; SNP-33's PUT values could collide with the initial weights.
- User requests for a new cycle (Master Data UI was out of this Spec's scope): B-579 and B-580, to be merged into one Brief.

### Plan ledger rulings

- R1: Task 4 bumped every `pipeline-clients.js` reference to `?v=4`; Task 5 did not bump again — if wrong: a cache key lagged one commit inside the branch.
- R2: a task bumping a module's `?v=` updated every reference in the same commit even when its Files list named only the module — if wrong: a few extra files in a task diff.
- Task 2 accepted without a separate RED run of SNP-33..35 (the reviewer confirmed the assertions discriminate) — if wrong: a test passing without the implementation.
- Task 4: `forecastSeries` falls back to the As of weights for a snapshot id missing from `lineWeights` — if wrong: a caller bug dropping an id is silent.
- Task 7: per-tab weights computeds (`phWeights`, `clWeights`, `gridWeights`) instead of one `readingWeights` — if wrong: naming differs from the plan interface only.
- Task 7: visual check deferred to Task 9 as planned.
- Task 7: extra copy accepted (Over the year Weighted sub-note, "Equals the pipeline's Weighted amount", phone "Weighted <amount>") — if wrong: a copy tweak.
- Task 8: optional explicit `mode` parameter added to `buildSoldPlannedChart` — if wrong: a small extra surface.

## Sync-docs outcome

Scope pass on `git diff --stat 9f52bdd0^1 9f52bdd0`:
1. ARCHITECTURE.md — yes, already on branch (migration 044, §5/§6); checked, no edit.
2. CLAUDE.md — no: no file added or removed; the Pipeline reporting page's purpose is unchanged.
3. TEST_CASES.md — yes, already on branch (PRO-54/64/65/69/71 updated, PRO-72..78 added).
4. test-api.js — yes, already on branch (SW-06..08, SNP-33..35).
5. PRD — evaluated: `docs/prd/pipeline.md` §4.10 already on branch (rewritten at Gate 3, F1); `PRD.md` not needed (no page added or removed); `docs/prd/master-data.md` not needed (the weights history has no UI).
5c. Handbook — manual already on branch; `handbook/restricted/production-checklist.md` checked, cites no migration or weight, no change.
6. PROCESS.md gate — none of the three conditions; untouched.
7. Memory — see below.

## Memory outcome

- `project_pipeline_reporting_redesign.md`: "Follow-up cycle … prepared 2026-12-29 … main local ahead of origin, not pushed" → "MERGED 2026-12-29 (`9f52bdd0`, migration 044 applied, pdash-api restarted; report …)"; "Next: execute from the handoff, then the assistant privacy cycle" → the two Master Data requests (B-579/B-580, one Brief proposed) with their order relative to the assistant privacy cycle undecided — ask.
- `MEMORY.md`: the Pipeline reporting line's "PREPARED … execute next, then assistant privacy cycle" → "MERGED 2026-12-29 (`9f52bdd0` …); next: Master Data Pipelines & POTs Brief or assistant privacy cycle — order not decided, ask".
