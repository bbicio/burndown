# Finish-cycle report — pipelines-pots-total-weighted

**Date:** 2026-12-30
**Branch:** pipelines-pots-total-weighted → main
**Execution started:** 2026-12-30 00:56
**Merged at:** 2026-12-30 01:28
**Gate durations:** Gate 1 7m · Gate 2 18m · Gate 3 7m · Gate 4 2m · Gate 5 (to report) 2m — total 36m
**Cycle counters:** subagent dispatches 16 · review rounds 2 · full test-suite runs 3
**Gate 5 tests:** docs-only → `npx vitest run scripts/ js/lib/test-cases-parse.test.js` ×1 (green on first run)
**Risk class:** high-risk (`docs/superpowers/plans/2026-12-29-pipelines-pots-total-weighted.md`) · review effort high
**Claims pre-check:** Gate 1 step 0 took about 6 minutes and found one defect, an incomplete enumeration (`docs/js/lib.md` named only `pipeline-calc.js` as a consumer of `pipeline-weights.js`), fixed in `5041012a`; the Gate 3 re-check of the round-1 doc fixes took about 3 minutes and found none; of round 1's six findings, one was mechanical (the false "four figures" sentence in the manual).
**Security review:** ran — `security-scope` review, triggered by `api/src/routes/app-settings.js` and the frontend files · 0 findings (HEAD `6c704348`; the commits after it were checked by the round-2 `/code-review`)
**Acceptance:** criteria 1, 2, 4, 5, 7, 8, 11, SW-05 and P-87 pre-ticked from `npm test` (177 files, 4461 tests at `5041012a`) and `scripts/run-tests.sh` (green at `a25ccaf0`); criteria 3, 6, 9, 10, 12 and P-12, MD-19, MD-20, MD-21, MD-22 verified by hand by the user on the branch stack with a positive outcome (checks A–G).

## What was done

10 commits, executed subagent-driven from the plan (6 tasks):

- `a25ccaf0` feat(pipelines-pots): stage weights readable by every signed-in user
- `79c4fd7e` feat(pipelines-pots): pipelineTotals and the weighted figure of the POT view
- `96637f74` docs(pipelines-pots): SW-05 test case reads the weights as a plain user
- `7d02a5c1` feat(pipelines-pots): Pipeline and Weighted in the pipeline list, POT table and drawer
- `59d865ac` feat(pipelines-pots): Pipeline YYYY summary with both targets, pipeline and weighted
- `72715375` fix(pipelines-pots): Set target opens the target form from the summary
- `7a586d10` feat(pipelines-pots): Pipeline and Weighted in the POT tab of the pipeline board
- `6c704348` fix(pipelines-pots): visual verification
- `5041012a` docs: pipeline-weights.js is also loaded by master-pipelines.html
- `76583ea6` fix(pipelines-pots): Gate 3 round 1 — full-width target row, POT-table Weighted fold, API-shaped POT-tab fixtures, doc wording

## Gate outcomes

- Gate 1: passed — claims pre-check fixed one defect (`5041012a`); `npm test` green; site-export tests not needed; audit none; `run-tests.sh` skipped — green at `a25ccaf0`, no backend or harness change since.
- Gate 2: ordinary path; branch stack reused (started during execution for the visual task); round 1 = the plan's final review at `6c704348`, the commit after it no-code so no scoped launch; acceptance checklist all verified; browser verified; branch stack torn down.
- Gate 3: round 1 — 6 findings (2 important, 4 nits; 0 on Spec/Plan, 0 on pre-existing prose); the user chose "fix everything now" for 1–5 (6 informational, no action) and kept the Task 6 width trade-off; fixed in `76583ea6`; round 2 scoped to `6c704348..76583ea6`: no findings. Backend re-run not needed.
- Gate 4: merged (`a945f21b`, merge commit), pushed; backup `backups/pdash-backup-2026-12-30-012806.dump` (224K); no migration; pdash-api restarted and healthy at 2026-12-30T00:28:48Z; worktree removed, branch deleted.
- Gate 5: sync-docs found every document already on branch; memory updated; B-579 and B-580 closed in `docs/BACKLOG.md`.

## Code review follow-ups

None.

## Roadmap notes

- Plan ledger rulings:
  - Ruling: Task 1 fix round 1 re-reviewed by the controller reading the one-line `TEST_CASES.md` diff — the final review confirmed the row.
  - Ruling: Task 4 "Set target" goes to the list level and opens the form there — the first implementation crashed (`activePipeline` read after `go({})`); the task review caught it and `72715375` fixed it with a behaviour test.
  - Ruling: Task 6 CSS trade-off kept beyond the Spec's "Weighted folds below 1280": at 1280–1599px the list hides the POTs count and the POT table hides Committed/Anticipated; at 1280–1439px the list folds POT target/Weighted and moves the row actions into "…" — confirmed by the user at Gate 3.
  - Ruling: Task 6 task review ran in parallel with the final review and the security review at `6c704348`.
- Deferred minors from the task reviews, triaged by the final review as not blocking: a partial weights object weighs a missing stage at 100% (the API always returns all four keys); `figures()` evaluated several times per cell and the "—"/title block repeated in the template; a few weak source-text tests in `js/lib/master-pipelines-total-weighted.test.js`; a failed POT summary drops weights read in the same request, and two quick openings can read the weights twice; the media-query fold blocks repeat each other; the tick-label margin is a fixed value tied to the label offset.
- Parity checked on the branch stack, 2026 at 2026-12-30: Master Data list Weighted 628.999,61, Pipeline reporting Weighted 629.000 (rounded).
- The plain user `pda1@mailinator.com` was set up on the branch stack only (password reset, a viewer share, a trusted device); the stack and its volume are gone.
- `handbook/restricted/TEST_CASES.md` MD-22 still says "five figures" in its steps and expected result; left as test-case wording.

## Sync-docs outcome

Scope pass over `a945f21b^1..a945f21b`: (1) ARCHITECTURE.md — yes, auth of `GET /api/app-settings/stage-weights` changed: already on branch, checked against the code; (2) CLAUDE.md — no, the new `js/lib/pipeline-weights.js` is indexed by `docs/js/lib.md`, no page or section changed; (3) TEST_CASES.md — yes: already on branch; (4) test-api.js — yes (auth change): already on branch (SW-05); (5) PRD — yes, user-visible: `docs/prd/master-data.md` and `docs/prd/pipeline.md` already on branch, `PRD.md` not needed (no page added or removed); (5c) manual already on branch, production checklist checked — no new table or step, no change; (6) PROCESS.md gate — none of the three conditions; (7) memory — yes. No repo file edited by `/sync-docs`.

## Memory outcome

- `project_pipeline_reporting_redesign.md`: "PREPARED … main local ahead of origin by 3, not pushed." → "MERGED 2026-12-30 (`a945f21b`, no migration, pdash-api restarted; report …; B-579/B-580 closed). User decisions at Gate 3: kept the Task 6 width trade-off …; fixed everything from round 1"; "Next: execute from the handoff, then the assistant privacy cycle." → "Next: the assistant privacy cycle".
- `MEMORY.md`: "next: cycle `pipelines-pots-total-weighted` (B-579/580) PREPARED, handoff `8d4b6ce2` — execute it, then assistant privacy cycle" → "cycle `pipelines-pots-total-weighted` (B-579/580) MERGED 2026-12-30 (`a945f21b`, api restarted); next: assistant privacy cycle".
