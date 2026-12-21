# Finish-cycle report — pipeline-reporting-c3-snapshot-phasing

**Date:** 2026-12-21
**Branch:** pipeline-reporting-c3-snapshot-phasing → main
**Execution started:** 2026-12-21 10:52  (pre-flight step 6)
**Merged at:** 2026-12-21 11:20  (Gate 4's merge commit)
**Gate durations:** Gate 1 6m · Gate 2 1m · Gate 3 14m · Gate 4 3m · Gate 5 (to report) 1m — total 31m
**Cycle counters:** subagent dispatches 3 · review rounds 2 · full test-suite runs 8 (`npm test` ×1, `cd api && npm test` ×4, `scripts/run-tests.sh` ×3)
**Gate 5 tests:** docs-only → `npx vitest run scripts/ js/lib/test-cases-parse.test.js` ×1 (green on first run)
**Risk class:** high-risk (`docs/superpowers/plans/2026-12-21-pipeline-reporting-c3-snapshot-phasing.md`) · review effort high
**Claims pre-check:** Gate 1 step 0 took about 3 minutes and caught 1 false predicate ("without 043 every snapshot fails" in `docs/db/migrations.md` and `handbook/restricted/production-checklist.md`: a snapshot with no phasing rows skips the INSERT), fixed in `197ac56d`; the Gate 3 re-check over round 1's doc fixes took about 2 minutes and caught nothing; none of round 1's 4 findings is counted as mechanical (finding 1 includes a false doc sentence, but its cause is a Plan/Spec divergence).
**Security review:** ran — `security-scope` review, triggered by `api/src/db/migrations/043_pipeline_snapshot_phasing.sql`, `api/src/lib/phasing.js` and the other `api/` paths · 0 findings, at `6e046b51` alongside the plan's final review.
**Acceptance:** 10 Spec criteria and 13 `TEST_CASES.md` cases listed, all pre-ticked from automated runs (`scripts/run-tests.sh` 1466/1466 at `2a1b3430`, PHS-01..05 also at `73e265d6` before the refactor; `npm test` 3709/3709 at `197ac56d`; `cd api && npm test` 875/875; 001-043 plus 043 again in a throwaway `postgres:16`); criterion 5 (parity) was flagged with round 1's finding 1, resolved at Gate 3 by keeping the Plan's rule; no manual item, no browser check needed (no UI).

## What was done

10 commits:

- `73e265d6` test(phasing): characterization of the live phasing routes
- `f725d735` docs(phasing): PHS cases
- `df5c7ebf` feat(phasing): pure phasing library
- `844cb3d2` feat(pipeline-reporting): migration 043, snapshot phasing table
- `1c85899b` refactor(phasing): one shared phasing calculation for reporting and export
- `2a1b3430` feat(pipeline-reporting): snapshot phasing capture and as-of phasing reading
- `6e046b51` docs(pipeline-reporting): snapshot phasing documented
- `197ac56d` docs: a missing 043 fails only snapshots whose deals have phasing
- `313030be` fix(phasing): Gate 3 round 1 — export converts per row again, projects listed by id, today read in one transaction, project listing documented
- `782fdbbe` docs: drop a justification clause in exports.md

## Gate outcomes

- Gate 1: passed — claims pre-check fixed 1 defect (`197ac56d`); `npm test` 3709/3709; site-export tests not needed; audit none (`audit: none`); `run-tests.sh` skipped — green at `2a1b3430`, no backend or harness change since.
- Gate 2: ordinary path, branch stack declined at pre-flight; all acceptance items pre-ticked, no manual item; browser question answered yes (no UI in this cycle).
- Gate 3: round 1 = the plan's final review at `6e046b51` (1 Important, 3 Minor) + `/security-review` (0); `197ac56d` after it is no-code and was not reviewed; the user chose "Fix everything now" and, for finding 1, to keep the Plan's rule and fix the docs; fixes in `313030be` (2 new unit tests RED→GREEN); round 2 scoped to `6e046b51..313030be` found 1 Minor (justification clause), fixed in `782fdbbe` under the round-1 rule, round closed by the text-only rule; backend re-run `run-tests.sh` 1466/1466 at `313030be`. No finding was on the Spec/Plan or on pre-existing prose.
- Gate 4: merged (`--no-ff`, main had not diverged) as `73b2e0f4` and pushed; backup `backups/pdash-backup-2026-12-21-112035.dump` (216K); migration 043 applied to `pdash-db`; pdash-api restarted and healthy at 2026-12-21T10:21:18Z; worktree removed, local branch deleted.
- Gate 5: `/sync-docs` changed no repo file (every document already on branch); memory updated; no follow-up rows.

## Code review follow-ups

None.

## Roadmap notes

- **Spec divergence (Gate 3, user decision):** Spec §5 says a project of the year's deals with no phasing is listed with `phased: false`; the implementation (and the Plan's Task 2 interface) lists only linked projects that have `projects.phasing`, `phased` always true for a project. `docs/api/pipeline-snapshots.md` documents the implemented rule; the Spec is frozen and was not edited. A later cycle that needs those projects (e.g. the "no dates" counter of cycle 7) has to store them in the snapshot.
- The Plan has no "File Structure" section; Gate 4's out-of-scope check compared against the files named in its tasks — only `docs/BACKLOG.md` (B-441 closed, Task 3 ruling) was outside.
- `test-api.js` cleanup: cycle 2's pipeline year (2081) is registered twice in the cleanup queue (DELETE 409, then 200) — pre-existing, not counted by the suite.
- Plan-ledger rulings (cost if wrong): `phasingReading` takes `kind` (one field at two call sites); `phasing-export.test.js` EUR-conversion cases became "rate carried" cases (an export regression caught only by PHS-04 — the export's per-row order is now also pinned by `phasing.test.js`); Task 4 committed before Task 3 (commit order only); B-441 closed and the removed paths added to `doc-paths-guard`'s `GONE` (one BACKLOG row to reopen); `phasingReading` sorts months (ordering only); `takeOnRequest` opens the REPEATABLE READ transaction (none functional); the TEST_CASES rows went in with the feature commit (granularity only).

## Sync-docs outcome

- 1 ARCHITECTURE: yes — already on branch (§5 `pipeline_snapshot_phasing`, §6 the route); §6 export row checked, still accurate.
- 2 CLAUDE.md: no — no index entry changed, no mention of `phasing-export`.
- 3 TEST_CASES: yes — already on branch (PHS-01..05, SNP-13..19, SNP-02).
- 4 test-api.js: yes — already on branch.
- 5 PRD (`PRD.md` and `docs/prd/`): evaluated, not necessary — internal change plus an admin API route without UI; export output unchanged.
- 5c: production checklist already on branch (043); user manual not needed.
- 6 PROCESS.md gate: none of the three conditions.
- 7 Memory: see below.

## Memory outcome

- `project_pipeline_reporting_redesign.md`: description "…cycle 2 … (`721f5c6f`), next cycle 3 phasing in snapshots" → "…cycle 3 phasing in snapshots MERGED 2026-12-21 (`73b2e0f4`), next cycle 4 page shell + Overview"; added a "Cycle 3 … MERGED" paragraph (shared calculation, capture, route, the Gate 3 decision on projects without phasing, next cycle 4).
- `MEMORY.md`: pipeline line "…next cycle 3 phasing in snapshots" → "…cycle 3 phasing in snapshots MERGED 2026-12-21 (`73b2e0f4`, migration 043 applied); next cycle 4 page shell + Overview".
