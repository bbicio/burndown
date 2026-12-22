# Finish-cycle report — pipeline-reporting-e1-evolution-views

**Date:** 2026-12-22
**Branch:** pipeline-reporting-e1-evolution-views → main
**Execution started:** 2026-12-22 00:09
**Merged at:** 2026-12-22 01:03
**Gate durations:** Gate 1 5m · Gate 2 17m · Gate 3 30m · Gate 4 1m · Gate 5 (to report) 2m — total 56m
**Cycle counters:** subagent dispatches 27 · review rounds 5 · full test-suite runs 1
**Gate 5 tests:** docs-only → `npx vitest run scripts/ js/lib/test-cases-parse.test.js` ×1 (green on first run)
**Risk class:** standard (`docs/superpowers/plans/2026-12-21-pipeline-reporting-e1-evolution-views.md`) · review effort medium
**Claims pre-check:** Gate 1 step 0 took about two minutes over the five changed `.md` files and caught five stale predicates left by the Task 8 fixes (on-request placement and the tick count in `docs/js/lib.md`, table rows as `role="button"` in `docs/pages/pipeline-reporting.md`, PRO-21 and PRO-22 wording), fixed in `2c0feefa`; of round 1's eight findings, four were mechanical (three already fixed by that commit, plus the `todayX` wording); the Gate 3 re-checks over each round's `*.md` fixes cost about a minute each and found nothing, while rounds 2 and 5 each reported one false doc sentence written by the previous round's fix.
**Security review:** ran — `security-scope` review, triggered by `js/lib/pipeline-evolution-chart.js`, `pipeline-evolution-lines.js`, `pipeline-evolution-series.js`, `pipeline-reporting-view.js`, `js/pages/pipeline-reporting.js`, `pipeline-reporting.html` · 0 findings
**Acceptance:** 14 Spec criteria and PRO-20..PRO-28 · pre-ticked from automated runs: 1 axis and 2 Today (`pipeline-evolution-series.test.js`, `pipeline-evolution-chart.test.js`), 10 URL and 11 pill (`pipeline-reporting-view.test.js`), green in Gate 1's `npm test` · verified by hand with a positive outcome on the branch stack: A–L (views and reload, Mix, on-request, Show Lost, popover, pinned detail, phone sheet, years, no page scroll, no Draft, markup label, shots) · none left unverifiable

## What was done

19 commits:

- `baed60e0` feat(pipeline-reporting): Upcoming year pill, Evolution view parameters in the URL
- `29cd7401` feat(pipeline-reporting): Evolution series of the twelve months
- `b1db7159` feat(pipeline-reporting): stacked Evolution on the twelve-month axis, Mix and on-request columns
- `e011320f` feat(pipeline-reporting): Evolution table rows
- `e44364eb` feat(pipeline-reporting): Evolution lines model
- `c5b300cf` refactor(pipeline-reporting): Lines shares the chart scale helpers
- `d242628a` feat(pipeline-reporting): Evolution views Stacked, Lines, Table with Mix, on-request and Lost
- `abf76031` fix(pipeline-reporting): table row button, past-year empty text, Lines titles and on-request selection
- `cebf1c34` feat(pipeline-reporting): Evolution column detail — popover, pinned detail, bottom sheet
- `0111da0c` fix(pipeline-reporting): detail region name, phone flip focus, stale pin, tests
- `5b1541a9` fix(pipeline-reporting): E1 visual verification
- `cd528385` fix(pipeline-reporting): E1 visual verification — on-request columns
- `2c0feefa` docs: E1 claims pre-check — on-request placement, ticks, table row button
- `ce6e6e9d` fix(pipeline-reporting): Gate 3 round 1 — in-year scheduled target, Lines dot spacing, popover height clamp, same-day Table order
- `b8cff5f3` fix(pipeline-reporting): Gate 3 round 2 — dot edge margin, scheduled label anchor, target end label, Today's step
- `ef960737` fix(pipeline-reporting): Gate 3 round 3 — target end label in the margin
- `fc59b65e` fix(pipeline-reporting): bump pipeline-evolution-lines.js to v7 after its chart import changed
- `28e0718c` fix(pipeline-reporting): Gate 3 round 4 — target end label fits the margin
- `7f217fe1` docs: compact end label title only for an in-year scheduled revision

## Gate outcomes

- Pre-flight: ordinary cycle; the branch stack, started by the controller during Task 7, was reused at the user's answer.
- Gate 1: claims pre-check fixed five doc predicates (`2c0feefa`); `npm test` passed; site-export tests not needed; dependency audit none; `run-tests.sh` not needed (no backend or harness path).
- Gate 2: the plan's final review (Opus, medium) and `/security-review` had been launched at the last task's commit `cd528385` and were adopted as round 1; acceptance checklist all verified by hand; browser verification confirmed; branch stack torn down.
- Gate 3: 5 rounds. Round 1: 1 Important + 7 nits (3 already fixed by `2c0feefa`), user chose "Fix everything now", applied as a rule to later rounds. Round 2: 4 nits, fixed. Round 3: 1 Important (regression from round 2's end-label fix) + 1 nit; at the cap the user chose (a) continue; fixed by a controller rule for the end label. Round 4: 1 Important (the round-3 label overflowed the margin) + 1 nit, fixed. Round 5: 1 doc nit, fixed (`7f217fe1`); the round closed by the text-only rule. Disposition by target: no finding on specs/plans, none on pre-existing prose. The commit after round 1's HEAD (`2c0feefa`) was classified no-code and not reviewed. Backend re-run: nothing to run.
- Gate 4: merged with `--no-ff` (`f4de4c2e`), main had not diverged; no backup, migration or `pdash-api` restart (no `api/` path); worktree removed, local branch deleted.
- Gate 5: `/sync-docs` touched `handbook/restricted/ARCHITECTURE.md` only (the rest was already on the branch).

## Code review follow-ups

None.

## Roadmap notes

- Rulings taken during plan execution (SDD ledger), each with its cost if wrong:
  - Between the Task 3 and Task 6 commits the page called the old chart signature (accepted; Task 6 adapted it) — intermediate commits not runnable in a browser.
  - An ES import between `js/lib` modules carries the page tag's `?v=N` — a duplicate module load if wrong.
  - Task 7 updated the pinned test-case count (it existed: 1195 → 1204).
  - Task 2 was dispatched while Task 1 was under review (explicit-path staging).
  - One target-in-force rule: `targetInForce` exported by the series module, imported by the chart.
  - Mix aria-label: the four shares and the Total amount, no target.
  - Mix Table: the Total/Weighted cell stays an amount.
  - Same-day order month end vs on-request: first ruled on-request first; reconsidered at Gate 3 round 1 and replaced by (`asOf`, `takenAt`) with the month's own `takenAt`.
  - `currentYear` is the browser's year and `todayIso` the live reading's `asOf` (no Europe/Rome helper exists in `js/lib/dates.js`) — a few hours around New Year could disagree for a browser outside Rome's offset.
  - Table rows carry a real `<button>` in the first cell instead of `<tr role="button">` (Plan Task 6 said role=button).
  - An empty past year reads "No month-end snapshot of <year>." (Spec §7 names only Current and Upcoming).
  - Accepted visual differences: Lines end labels carry the stage name only; no share numbers inside Mix segments; each on-request dot in Lines is a tab stop; on a phone Stacked shows only the Today and selected-month dates.
  - Deviation from Spec §4.1: on-request columns stand beside a narrowed month column in day order, not at their exact day position (at the exact position they covered the month's value label).
- Gate 3 controller rule for the Stacked target end label with an in-year scheduled revision: it stays in the right margin at the dashed scheduled level, "Target <amount>" over "from <date>" on wide charts, the compact amount with the full text in a `<title>` on compact widths; not applied when the scheduled month is Today's December.
- Task 8 data preparation: only one account was in `.env`, so one real on-request snapshot was taken through the API and the rest cloned by SQL on the branch database; the verification PNGs lived in the worktree's untracked `shots/` folder and were removed with the worktree.
- Deferred minors from the task reviews, triaged acceptable by the final review: series month matched by the month of `asOf` rather than strictly its last day; per-stage `shareText` rounding can sum to 99/101%; a snapshot missing a weight key would give NaN; `columnDetail` accepts `mix` and ignores it; three or more on-request columns in one month on a phone may exceed the band; on-request hit target about 5.5px on a phone; page template tests are mostly source-string matches; `_onPhoneChange` focus move untested.
- The per-task flow re-dispatched a fresh reviewer per task and per fix round (Sonnet); the Gate 3 loop on the target end label took four fix rounds, three of them caused by the previous round's fix.

## Sync-docs outcome

- §1 ARCHITECTURE.md — yes: the `pipeline-reporting.html` entry of the directory tree now lists `pipeline-evolution-series.js` and `pipeline-evolution-lines.js` among the modules the page loads.
- §2 CLAUDE.md — no: the Pages row's purpose did not change and the `js/lib/` entry points at `docs/js/lib.md`, already updated on the branch.
- §3 TEST_CASES.md — already on branch (PRO-20..PRO-28), checked against the code at Gate 1 and Gate 3.
- §4 test-api.js — no: no endpoint or auth change.
- §5 PRD — already on branch: `docs/prd/pipeline.md` §4.10; `PRD.md` not necessary (no page added or removed).
- §5c Handbook — user manual already on branch (`handbook/public/manual.md`); production checklist not necessary (`PRD.md` unchanged, ARCHITECTURE change is a module list).
- §6 PROCESS.md gate — none of the three conditions applied; not touched.
- §7 Memory — yes (below).

## Memory outcome

- `project_pipeline_reporting_redesign.md`: description "next an Evolution cycle (stage values, table view, on-request check, stage-mix view)" → "cycle E1 Evolution views MERGED 2026-12-22 (`f4de4c2e`); next E2 Movements over the year"; added a "Cycle E1 MERGED" paragraph (hash, report path, scope, the Gate 3 end-label rule, the accepted Spec §4.1 deviation, next E2).
- `MEMORY.md`: the Pipeline reporting line "next: cycle E1 … not executed yet; then E2" → "cycle E1 Evolution views MERGED 2026-12-22 (`f4de4c2e`, frontend only); next: E2 Movements over the year".
