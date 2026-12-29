# Finish-cycle report — pipeline-reporting-c7-phasing

**Date:** 2026-12-29
**Branch:** pipeline-reporting-c7-phasing → main
**Execution started:** 2026-12-29 01:46
**Merged at:** 2026-12-29 02:16
**Gate durations:** Gate 1 5m · Gate 2 17m · Gate 3 5m · Gate 4 2m · Gate 5 (to report) 2m — total 33m
**Cycle counters:** subagent dispatches 21 · review rounds 2 · full test-suite runs unknown (1 observed by the coordinator: Gate 1 `npm test`; the implementers' runs were not counted)
**Gate 5 tests:** docs-only → `npx vitest run scripts/ js/lib/test-cases-parse.test.js` ×1 (green on first run: 28 files, 571 tests)
**Risk class:** high-risk (`docs/superpowers/plans/2026-12-29-pipeline-reporting-c7-phasing.md`) · review effort high
**Claims pre-check:** Gate 1 step 0 took about 8 minutes over 6 changed `.md` files and caught 1 false predicate (PRO-65 claimed full row parity with Master Data, false after ruling T7-R1), fixed in `0c213a45`; of round 1's 2 findings, 1 was mechanical (the CLAUDE.md Pages row enumeration missing the Phasing tab); the Gate 3 re-check of the round's fixes took about 2 minutes and found nothing.
**Security review:** ran — `security-scope` review (rendering of user data; `js/api.js` and the pages) at `5edddad0`, launched with the plan's final review · 0 findings; round 2 also checked `5edddad0..5adc5e80` for security defects: none.
**Acceptance:** 12 spec criteria + 13 TEST_CASES cases listed · pre-ticked from an automated run: AC9 No export (`js/lib/pipeline-reporting-page.test.js`), AC11 Test (`npm test` 174 files / 4348 tests green at `0c213a45`), PTU-07 (`js/lib/master-pipelines-reporting-link.test.js`) · verified by hand on the branch stack with a positive outcome: AC1-AC8, AC10, AC12, MD-04, MD-15, PP-39, PP-40, PRO-48, PRO-64..PRO-71 · none left unverified.

## What was done

14 commits:

- `40f98493` feat(pipeline-reporting): phasing reading API method and Phasing tab URL state
- `59cb7964` feat(pipeline-reporting): pure phasing rows, totals and forecast series
- `bedb3700` feat(master-data): hide the phasing entry points behind MD_PHASING_ENTRIES_ENABLED
- `b7dddc21` test(pipeline-reporting): discriminating order tests for the phasing module
- `45ce4458` docs(master-data): manual test cases for the hidden phasing entries
- `715711f6` test(pipeline-reporting): monthProposals order test discriminates amount from name
- `e8b6c66f` feat(pipeline-reporting): Phasing tab table, filters and undated deals
- `369569da` feat(pipeline-reporting): Forecast evolution chart
- `51b5f223` fix(pipeline-reporting): tablet Phasing toolbar and discriminating late-answer test
- `6c67d9ab` feat(pipeline-reporting): Phasing tab on phones
- `1dc6b020` fix(pipeline-reporting): Phasing tab visual verification
- `5edddad0` fix(pipeline-reporting): undated deals only in the popover; Total column visible
- `0c213a45` docs: PRO-65 parity case excludes proposals without dates
- `5adc5e80` fix(pipeline-reporting): a Forecast read running when the width becomes phone cannot replace the bars

## Gate outcomes

- Gate 1: claims pre-check fixed PRO-65 (`0c213a45`); `npm test` passed (174 files, 4348 tests); no backend or harness path, `run-tests.sh` not needed; site-export tests not needed; audit none.
- Gate 2: ordinary cycle; branch stack started by Task 7 and reused at pre-flight; acceptance checklist all verified by the user; browser verification confirmed; branch stack torn down after the user's "yes".
- Gate 3: round 1 = the plan's final review (Opus, effort high, at `5edddad0`) + security review (0); `0c213a45` (no-code) not reviewed; 2 findings (1 Important: phone watcher ignored a running Forecast read; 1 nit: CLAUDE.md Pages row), user chose "Fix everything now", fixed in `5adc5e80` with a test that fails without the fix; round 2 (scoped `5edddad0..5adc5e80`, effort high): no findings; 0 findings disposed by target rules; backend re-run not needed (no backend path).
- Gate 4: merged with `--no-ff` (`6d325f5b`, main had not diverged), pushed; no backup, migration or restart (diff does not touch `api/`); worktree removed, local branch deleted.
- Gate 5: sync-docs touched 3 files (ARCHITECTURE.md page entry, docs/prd/pipeline.md §4.10, docs/prd/master-data.md); no BACKLOG change.

## Code review follow-ups

None.

## Roadmap notes

- Spec AC2 ("rows coincide with Master Data") predates coordinator ruling T7-R1 (proposals without phasing only in the undated popover, spec decision 6); the Spec is frozen — parity now holds for phased rows, as PRO-65 states.
- Rulings taken by the coordinator during execution (ledger `.superpowers/cycle-log/pipeline-reporting-c7-phasing.ledger.md`), all confirmed by the final review: P1 (`filterPhasing`, `phasingStageCounts`, `phasingFilterOptions` to avoid window-name collisions), P2 (master-pipelines.js bump propagated to pipeline-clients.js 2→3), P3 (task order 1, 2, 6, 3, 4, 5, 7), T2-R1 (`phasingFilterOptions(rows, pots)`), T2-R2 (`dashed` set by the chart module), T3-R1 ("Real values" note visible on tablet, AC5 over PR-23), T3-R2 (singular undated copy for N = 1), T3-R3 (desktop two control rows per PR-18), T7-R1 (unphased proposals not table rows).
- Deferred minors from the task reviews (final review: none needed before merge; list in the ledger): forecastSeries rebuilds the POT map per line; option "—" for a deal with clientId and no clientName; `forecastWindow` with undefined As of gives an empty window; orig parity test compares totals, not per month; divider test relies on occurrence index; load()'s Phasing reset untested; filters reset (not pruned) on year/As of change; Y tick labels at 320px; `phUndatedOpen` stays true after resize to phone; phone markup tests are source/CSS-text only; docs do not mention the table scrolling inside the card at ~1280; all proposals unphased → "No proposals in Pipeline <year>." beside the undated button; no test pins column widths.
- Pre-existing: master-pipelines.html POT table wraps the "€" sign at 1440 (seen in Task 7 shots).
- Out of scope, next cycle of the area: remove the Master Data phasing views and the `/api/reporting/phasing` / `project-phasing` routes. First real month-end snapshot with phasing: 2026-12-31 (taken 2027-01-01); until then the main stack's Forecast shows only the As of line.

## Sync-docs outcome

Scope pass: §1 ARCHITECTURE.md yes (page entry: `phasing` route, two new modules) — updated; §2 CLAUDE.md yes — already on branch (Pages row, fixed at Gate 3), checked; §3 TEST_CASES.md yes — already on branch (PRO-64..71, MD-04, MD-15, PP-39/40, PTU-07, PRO-48, PRO-65), checked; §4 test-api.js no (no route changed); §5 PRD yes (user-visible) — updated `docs/prd/pipeline.md` §4.10 (tabs line, new Phasing paragraph) and `docs/prd/master-data.md` (phasing entries hidden, views by address), `PRD.md` unchanged (no page added or removed); §5c handbook: ARCHITECTURE.md updated, production checklist checked (no migration or route change, nothing to add), user manual already on branch; §6 PROCESS.md gate: none of the three conditions — untouched; §7 memory: yes.

## Memory outcome

- `project_pipeline_reporting_redesign.md`: "Cycle 7 … prepared … **Next: execute the plan from the handoff, then /finish-cycle …**" → added "Cycle 7 (Phasing tab) MERGED 2026-12-29 (`6d325f5b`, …) — series complete; still open: removing the Master Data phasing views and routes; next: assistant privacy cycle, ask".
- `MEMORY.md`: "cycle 7 Phasing tab PREPARED 2026-12-29 (…) — execute next" → "cycle 7 Phasing tab MERGED 2026-12-29 (`6d325f5b`, frontend only; MD phasing entries hidden) — SERIES COMPLETE; next: assistant privacy cycle, ask".
