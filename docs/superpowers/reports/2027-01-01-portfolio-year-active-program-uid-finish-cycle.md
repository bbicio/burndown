# Finish-cycle report — portfolio-year-active-program-uid

**Date:** 2027-01-01
**Branch:** portfolio-year-active-program-uid → main
**Execution started:** 2027-01-01 02:01
**Merged at:** 2027-01-01 02:43
**Gate durations:** Gate 1 12m · Gate 2 21m · Gate 3 7m · Gate 4 2m · Gate 5 (to report) 3m — total 46m
**Cycle counters:** subagent dispatches unknown · review rounds 2 · full test-suite runs unknown
**Gate 5 tests:** other → npm test ×1 (red: 4600/4601, the only failure `scripts/doc-paths-guard.test.js` from the user's untracked `.claude/skills/security-scan/`, outside this commit; the user authorised committing the four cycle files)
**Risk class:** high-risk (`docs/superpowers/plans/2027-01-01-portfolio-year-active-program-uid.md`) · review effort high
**Claims pre-check:** Gate 1: about 2 minutes, 0 defects. Gate 3 re-checks over the round-1 doc fixes: about 1 minute, 0 defects. Round 1 had 1 Important finding and 4 nits. None were counted as mechanical.
**Security review:** ran — `security-scope` review, triggered by the `api/` routes, services and migration · 0 findings
**Acceptance:** Criteria 8 and 9 were pre-ticked from automated runs (`npm test` green; `scripts/run-tests.sh` 1608/1608 green at `30b9771a`, PRG-05/PYL-01/PYL-02 included). Criteria 1–7 and 10 were verified by hand on the branch stack with a positive outcome. Criterion 6 was verified again after the Gate 2 rule change. Nothing was left unverifiable.

## What was done

8 commits:

- `ef1c3410` feat(programs): uid column and uid in GET /api/programs
- `7f5b2cb9` feat(projects): pipeline year and version stage on the project list
- `476eac7c` feat(program): Program Dashboard links by programme uid
- `58291d94` fix(reporting): bump pipeline-phasing.js to v=3 after its import changed
- `0e313057` feat(portfolio): pure scope rules for year, active projects and Show all
- `30b9771a` feat(portfolio): pipeline year menu, Show all and stage from the proposal
- `a8d2764f` fix(portfolio): a programme with an active child keeps all its children of the year
- `1cb2c8c1` fix(program): Share sends the programme code; review round 1 doc fixes

## Gate outcomes

- Gate 1: passed. `npm test` and `scripts/run-tests.sh` were green on the first run once the fixes below were in. The PYL-01 fixture got a pipeline year after an earlier red run during execution. Audit: api clean.
- Gate 2: ordinary path on the branch stack, with migration 047 applied by hand. The user changed spec decision 4: a programme keeps its Completed/Canceled children of the year while at least one child is active. This was fixed in `a8d2764f`. Visual check with `shoot.mjs` at 1440/390 px. Browser question answered "yes", and the stack was torn down.
- Gate 3: round 1 was the plan's final review: 1 Important finding (program.html Share passed the uid, so `/programs/<uid>/share` answered 404) and 4 nits. The user chose "fix everything now", applied in `1cb2c8c1` with a new guard test. Round 2 (scoped): no findings. No backend re-run was needed, since nothing under `api/` changed after `30b9771a`.
- Gate 4: merged (`2f084e14`) and pushed. Backup `backups/pdash-backup-2027-01-01-024327.dump` taken. Migration 047 applied on main. pdash-api restarted and healthy at 2027-01-01T01:44:17Z. Worktree removed and branch deleted.
- Gate 5: sync-docs touched 3 files (CLAUDE.md, handbook/restricted/ARCHITECTURE.md, docs/js/lib.md).

## Code review follow-ups

None.

## Roadmap notes

- Plan Task 5 Step 9 (the `shoot.mjs` visual check) moved to the controller at Gate 2 on the branch stack (ledger ruling).
- Task 2's implementer left two guard pins at api-sync `?v=35` without running the whole suite; Task 3 fixed them.
- Data inconsistencies found in the analysis that started this cycle stay out of scope (the user chose not to fix them):
  - `projects.pipeline` is not aligned with the proposal: empty on DEMO Arden, Anticipated instead of Committed on MEN 26 AURORA;
  - DEMO Arden `status` is null;
  - `POST /api/projects` does not inherit the version stage;
  - an empty status is shown as "Not started yet".
- The spec's decision 4 still states the rule from before Gate 2 (children of a programme shown only when in scope themselves). The spec is frozen. The implemented rule is in `docs/js/lib.md` (`portfolio-scope.js`) and `docs/pages/portfolio.md`.
- Task-review minors left as they are: `cardDataMap` computes more than it needs to; optional unit tests were not added; the empty year listbox shown when the years list fails is documented, not handled.
- Rulings:
  - T3 adds `uid: prog.uid` explicitly to the programme row;
  - test ids PYL-01/PYL-02 replace PY-01/PY-02, which were already taken;
  - the visual check moved to Gate 2.

## Sync-docs outcome

Scope pass:
- §1 ARCHITECTURE: yes. Already on branch; this pass added `pipeline-year.js` and `portfolio-scope.js` to portfolio.html's tree entry and noted that the `PDash_pipelineYear` key is shared with portfolio and pipeline reporting.
- §2 CLAUDE.md: yes. The localStorage note now says `PDash_pipelineYear` is the year of `pipeline.html` and `portfolio.html`. The Pages table purpose is unchanged.
- §3 TEST_CASES: already on branch (R-80..R-86).
- §4 test-api.js: already on branch (PRG-05, PYL-01, PYL-02).
- §5 PRD: evaluated. Updated on branch in `docs/prd/reporting.md`; nothing left.
- §5c: manual already on branch. Production checklist checked, no change.
- §6 PROCESS.md gate: none of the three conditions applies; not touched.
- §7 memory: yes.

Also corrected in `docs/js/lib.md`: `pipeline-year.js` no longer says "on `pipeline.html` only".

## Memory outcome

`project_demo_dataset_main_db.md`:
- before: no note on the data quirks;
- after: a 2027-01-01 paragraph about the known quirks (empty `projects.pipeline` on the Arden projects, legacy MEN 26 AURORA, the empty status shown as "Not started yet"), saying the user declined a fix and that since `2f084e14` the portfolio reads the stage from the version.

Checked with no change: `project_portfolio_redesign_cycles.md`, `feature_state.md`.
