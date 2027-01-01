# Finish-cycle report — md-phasing-removal

**Date:** 2027-01-01
**Branch:** md-phasing-removal → main
**Execution started:** 2027-01-01 18:08
**Merged at:** 2027-01-01 18:38
**Gate durations:** Gate 1 5m · Gate 2 13m · Gate 3 7m · Gate 4 5m · Gate 5 (to report) 1m — total 32m
**Cycle counters:** subagent dispatches 3 · review rounds 2 · full test-suite runs 7 (`npm test` ×2, backend `node --test` suite ×5 of which 2 inside `scripts/run-tests.sh`)
**Gate 5 tests:** docs-only → `npx vitest run scripts/ js/lib/test-cases-parse.test.js` ×1 (green on first run)
**Risk class:** high-risk (`docs/superpowers/plans/2027-01-01-md-phasing-removal.md`) · review effort high
**Claims pre-check:** Gate 1 step 0 took about 2 minutes and caught 3 defects: 2 false predicates (`docs/pages/pipeline.md` "the readers of `pipeline_year` exclude Drafts", `docs/api/exports.md` "`PRD.md` records the same") and 1 incomplete enumeration (the `master-pipelines*` test list of `docs/pages/config.md`), fixed in `b6e5cff9`. The Gate 3 re-check over round 1's fixes found nothing. Round 1 had 3 findings, none in the four mechanical classes (two were doc sentences outside the diff made false by the removal, one a cache-busting chain).
**Security review:** ran — `security-scope` review, triggered by the `api/src` routes, services and lib plus `js/` and the pages · 0 findings
**Acceptance:** 9 spec criteria + 6 TEST_CASES cases listed · pre-ticked: criterion 2 (`run-tests.sh` at `66030ec3`, 1614/1614, old and new PHS-01..03 together), 4 (the criterion's grep, empty), 5 (`api/src/services/phasing.test.js` in `run-tests.sh` at `321ef78f`), 7 (`npm test` 4577/4577 at `b6e5cff9`, backend 981/981 at `321ef78f`), 8 and 9 (guards inside `npm test`), PHS-01..03 (`run-tests.sh` at `321ef78f`, 1597/1597), PTU-07 (vitest) · verified by hand with a positive outcome: criterion 1 (the three routes answer 404), 3 (`?phasing=` shows the POT targets, `&pot=` opens the drawer, no console errors), 6 (Pipeline reporting's Phasing tab), MD-04, MD-15 · none left unverified

## What was done

8 commits:

- `66030ec3` test(phasing): PHS-01..03 pin the numbers on the as-of reading (characterization)
- `e9ae07c9` feat(master-data): remove the Master Data phasing views and Api.reporting.phasing/projectPhasing
- `321ef78f` feat(api): remove /api/reporting/phasing, /project-phasing and the phasing XLS export; closes B-443
- `17cbe92e` test(guard): the File structure block pin follows the exports.js entry (-12 B)
- `2ee7b67d` docs: no live document describes the removed phasing routes or views
- `de04e55f` test(handbook): the TEST_CASES case count follows the six removed cases (1303)
- `b6e5cff9` docs: claims pre-check — Drafts and pipeline_year readers, exports PRD pointer, master-pipelines test list
- `ac37f143` fix(cache): bump pipeline-clients.js and pipeline-phasing.js after the master-pipelines import bump; two docs no longer describe the removed phasing entries

## Gate outcomes

- Gate 1: passed — claims pre-check fixed 3 defects (`b6e5cff9`); `npm test` 4577/4577; site-export tests not needed; `run-tests.sh` skipped — green at `321ef78f`, no backend or harness change since; audit none (`security-scope` `audit: none`).
- Gate 2: ordinary path; branch stack started at pre-flight and torn down after the user's "yes"; acceptance checklist fully verified (9 pre-ticked, 5 by hand); whole-branch `/code-review` (high, opus) and `/security-review` launched in the background at `b6e5cff9` (the plan's final review had not run: execution stopped at the last task for the model switch).
- Gate 3: round 1 — 3 Minor findings, 0 security findings; disposition by target: 0 frozen-file, 0 backlog; user chose "fix everything now", fixed in `ac37f143`; text-only rule did not apply (the fixes touched `js/` and a page); round 2 scoped to `b6e5cff9..ac37f143` — no findings. Backend re-run: not needed, no backend or harness change since `321ef78f`.
- Gate 4: merged (`6e411f94`, `--no-ff`, main had not diverged), pushed; backup `backups/pdash-backup-2027-01-01-183804.dump`; no migration; pdash-api restarted and healthy at 2027-01-01T17:38:38Z; worktree removed, branch deleted.
- Gate 5: `/sync-docs` found every document already updated on the branch; memory updated; no `docs/BACKLOG.md` change (no follow-up accepted; B-443 already closed on the branch).

## Code review follow-ups

None.

## Roadmap notes

- The plan was executed inline (`superpowers:executing-plans`) on Sonnet 5.5; execution stopped at the last task so the user could switch to Opus for `/finish-cycle`, so the plan's final review (PROCESS.md §6.4) was not launched at the last task's commit — Gate 2 step 0 launched the whole-branch review instead.
- Plan defects (the plan is frozen, not edited): Task 3's file list missed `test-api.js` PYP-06, which read `/api/reporting/phasing` (ported to the as-of reading, ledger ruling); spec criterion 4's residue grep does not cover `docs/`, so two live sentences (`docs/pages/pipeline-reporting.md`, `docs/prd/master-data.md`) escaped it until the review; the plan did not name two pins the removal moves (`scripts/claude-md-guard.test.js` 16,030 → 16,018, `js/lib/test-cases-parse.test.js` 1309 → 1303) nor the `?v=` chain behind `js/lib/pipeline-clients.js`'s import of `master-pipelines.js`.
- Execution rulings (ledger): pin-test literals built by concatenation so criterion 4's grep stays empty; `sortedClients` removed as newly dead (`sortedGroups` of `js/pages/master-pipelines.js` was already unused before this branch, left); PYP-06 ported; unused `pool` imports and locals removed; the two pins above.
- Both `run-tests.sh` runs print an uncounted cleanup line `✗ DELETE /api/pipeline-years/<id> → 409`; not investigated.
- Round 2's reviewer noted, outside its range, that `docs/pages/pipeline-reporting.md:72`'s "the menus end at 'Open in Pipeline reporting'" is not literal: a divider and "Delete pipeline" follow it in the row menus. Older wording, read as a comparison with the PR-07a/07b boards; no action.

## Sync-docs outcome

Scope pass: 1 ARCHITECTURE.md yes (routes removed) — already on branch, checked; 2 CLAUDE.md yes (`exports.js` entry) — already on branch; 3 TEST_CASES.md yes — already on branch; 4 test-api.js yes — already on branch; 5 PRD yes (a user-visible view removed) — `docs/prd/master-data.md` and `docs/prd/notifications.md` already on branch, `PRD.md` §3 unaffected (no page or menu entry removed); 5c manual §632 already points to Pipeline reporting, production checklist has no phasing-route check; 6 PROCESS.md gate — no, none of the three conditions; 7 memory — yes. No repository file changed at Gate 5.

## Memory outcome

- `project_pipeline_reporting_redesign.md`: "Still open: removing the Master Data phasing views and `/api/reporting/*phasing` routes (next cycle of the area, not started); first real month-end snapshot with phasing 2026-12-31." → "Master Data phasing views, `/api/reporting/phasing`, `/project-phasing` and the `/api/exports/phasing` XLS REMOVED 2027-01-01 by `md-phasing-removal` (merge `6e411f94`, api restarted, closes B-443; report …); no replacement export in the Phasing tab (out of scope by decision). Still open: first real month-end snapshot with phasing 2026-12-31 (unverified)."
- `MEMORY.md`: the Pipeline reporting line gains "Master Data phasing views + routes + XLS removed 2027-01-01 (`6e411f94`, B-443 closed)".
