# Finish-cycle report — pipeline-reporting-c2-snapshot-engine

**Date:** 2026-12-18
**Branch:** pipeline-reporting-c2-snapshot-engine → main
**Execution started:** 2026-12-18 22:34
**Merged at:** 2026-12-18 22:52
**Gate durations:** Gate 1 4m · Gate 2 1m · Gate 3 9m · Gate 4 2m · Gate 5 (to report) 3m — total 21m
**Cycle counters:** subagent dispatches 3 · review rounds 2 · full test-suite runs unknown
**Gate 5 tests:** docs-only → `npx vitest run scripts/ js/lib/test-cases-parse.test.js` ×1 (green on first run)
**Risk class:** high-risk (`docs/superpowers/plans/2026-12-18-pipeline-reporting-c2-snapshot-engine.md`) · review effort high
**Claims pre-check:** Gate 1 cost a few minutes and caught 1 false predicate (snapshot parity with pipeline-summary claimed exact, it is to the cent per deal); the Gate 3 re-check over the round-1 fixes found nothing; of round 1's 3 findings, 1 was mechanical (the same false predicate, in the frozen Spec).
**Security review:** ran — `security-scope` review, triggered by `api/` routes and services · 0 findings (three optional hardening notes, in Roadmap notes)
**Acceptance:** the Spec's 11 criteria and SNP-01..12 all pre-ticked from automated runs — `scripts/run-tests.sh` 1427/1427 at `ccddddee`, api `npm test` 853/853, `npm test` 3709/3709; nothing asked by hand.

## What was done

10 commits:

- `d911c373` feat(pipeline-reporting): migration 042, snapshot tables
- `425143c0` feat(pipeline-reporting): snapshot rules and date helpers
- `0a4a72c4` feat(pipeline-reporting): snapshot service and routes
- `36c30527` docs(pipeline-reporting): snapshot routes documented, guard pins
- `1871696a` feat(pipeline-reporting): month-end snapshot worker
- `2f79146d` test(pipeline-reporting): SNP setup adds the second version by duplicate
- `f41be533` test(pipeline-reporting): SNP second version added by the sysadmin
- `138921cc` test(pipeline-reporting): SNP-02 list totals, SNP-05 deletion by the sysadmin
- `2fc55660` docs: snapshot parity with pipeline-summary is to the cent per deal
- `ccddddee` fix(pipeline-reporting): /deals reads the snapshot header once; one-statement capture documented

## Gate outcomes

- Gate 1: passed — claims pre-check fixed 1 false predicate (`2fc55660`); `npm test` 3709/3709 (160 files); site-export tests not needed; security scope review, audit none; `run-tests.sh` skipped — green at `138921cc`, no backend or harness change since.
- Gate 2: ordinary path, no branch stack (user's choice); acceptance all pre-ticked; browser question answered yes.
- Gate 3: round 1 = the plan's final review (0 Critical, 0 Important, 3 Minor) plus the security review (0 findings); user chose "Fix everything now": #2 and #3 fixed in `ccddddee`, #1 is on the frozen Spec → Roadmap notes; round 2 scoped to the fix: no findings; Backend re-run: `run-tests.sh` 1427/1427 at `ccddddee`.
- Gate 4: merged `721f5c6f` (no-ff), pushed; backup `backups/pdash-backup-2026-12-18-225155.dump`; migration 042 applied (three tables present); pdash-api restarted and healthy at 2026-12-18T21:52:42Z, both workers logged "started"; worktree removed, local branch deleted.
- Gate 5: sync-docs found every repo document already updated on the branch; this report added; no BACKLOG change.

## Code review follow-ups

None.

## Roadmap notes

- Plan rulings (ledger):
  - Task 2: cents rounding in `aggregateDeals`, with its own test.
  - Task 3: the router is mounted once on `/api` with full paths, because the architecture guard maps each mount to its whole file.
  - Task 3: the list's `deals` counts the four open stages.
  - Task 3: `toBeIdentified` is null without a target, otherwise `{ total, weighted }` of `{ gap, over, surplus }`.
  - Task 3: a missing `asOf` answers 404.
  - Task 3: SNP-10's deleted-owner case uses a test-only UPDATE.
  - Task 3: SNP setup uses the sysadmin, both for the second version and for deleting the proposal.
  - Task 3: `run-tests.sh` ran more than once.
  - Task 4: an extra Rome-vs-UTC midnight test in the worker.
- Spec §3 says snapshot and pipeline-summary totals "coincidono" (coincide). They match to the cent per deal only, and an aggregate can differ by cents. The Spec is frozen, so this is recorded here.
- Optional security hardening, from the security review:
  - a fixed failure text in `pipeline_snapshot_runs`;
  - a per-user rate limit on `POST /api/pipeline-snapshots`;
  - the page cycle must render the label with a text binding, never `v-html`.
- `scripts/run-tests.sh` ran five times in the cycle (the plan said once). Runs 1-3 failed only on SNP test setup. The teardown line `DELETE /api/pipeline-years/… → 409` is pre-existing.

## Sync-docs outcome

Every repo document the cycle needed was already updated on the branch, so nothing was edited at Gate 5:
- `handbook/restricted/ARCHITECTURE.md`
- `CLAUDE.md`
- `handbook/restricted/TEST_CASES.md`
- `test-api.js`
- `handbook/restricted/production-checklist.md`
- `docs/api/*`
- `docs/db/migrations.md`

The rest:
- PRD: evaluated, not necessary (backend only; the UI arrives in cycle 4).
- User manual: no.
- PROCESS.md gate: none of the three conditions applies.

## Memory outcome

- `project_pipeline_reporting_redesign.md`: the cycle 2 paragraph changed from "next" to "MERGED 2026-12-18 (`721f5c6f`, migration 042 applied, month-end job live)". Next is cycle 3. It also gained the page-cycle notes: label rendered with a text binding, never `v-html`, plus the optional hardening. The description was updated to match.
- `MEMORY.md`: the pipeline line was updated. The index was also compacted from 19.6 KB to 15.5 KB by shortening nine long hooks (CLAUDE.md split, Team UX, Process optimization, Gate 5, Bitbucket, Backlog cycles, Save-contract, Security review, Header unification); their detail stays in the topic files.
