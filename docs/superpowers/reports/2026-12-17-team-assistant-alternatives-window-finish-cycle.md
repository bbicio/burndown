# Finish-cycle report — team-assistant-alternatives-window

**Date:** 2026-12-17
**Branch:** team-assistant-alternatives-window → main
**Execution started:** 2026-12-17 17:41
**Merged at:** 2026-12-17 18:39
**Gate durations:** Gate 1 12m · Gate 2 27m · Gate 3 17m · Gate 4 2m · Gate 5 (to report) 1m — total 61m
**Cycle counters:** subagent dispatches 4 · review rounds 3 · full test-suite runs 14
**Gate 5 tests:** docs-only → `npx vitest run scripts/ js/lib/test-cases-parse.test.js` ×1 (green on first run)
**Risk class:** high-risk (`docs/superpowers/plans/2026-12-17-team-assistant-alternatives-window.md`) · review effort high
**Claims pre-check:** Gate 1 step 0 took about 3 minutes over the 10 changed `*.md` files and caught nothing; the Gate 3 re-checks of the round-1 doc fixes took about 3 minutes and caught one incomplete enumeration (`docs/api/services.md`'s list of `saved-entities.js` types lacked `team_assistant_settings`, left out by Task 1), fixed in `f657f296`; of round 1's 5 findings none fell in the four mechanical classes.
**Security review:** ran — `security-scope` review, triggered by the new routes in `api/src/routes/app-settings.js`, migration 040, `saved-entities.js`, `planning-assistant.js`, the master-roles page and `js/api.js` · 0 findings; rounds 2 and 3 also checked their ranges for security defects, none.
**Acceptance:** Spec criteria 1-7 and 9 and TW-01..TW-06 pre-ticked from automated runs at `793dfdc4` (`npm test` 3635/3635, `scripts/run-tests.sh` 1319/1319 with the backend unit tests 778/778, and the grep of criterion 9); criterion 8 (page) verified by hand on the branch stack with a positive outcome; criterion 10 and PA-M12 (before/after on real data) not verifiable here — the user chose to skip the comparison at pre-flight.

## What was done

9 commits:

- `913c2801` feat(team): seniority window as a stored setting, default 2 below 1 above
- `a574549e` feat(team): configurable seniority window and seniority tie-break in the three tables
- `bd43a652` feat(team): team assistant settings route (TW-01..06)
- `4ce9fb9a` test(api): build the ReDoS payload before timing the concurrent xlsx read
- `7f8e6c1e` feat(master-roles): team assistant alternatives window
- `6b810418` feat(team): before/after dump of the alternative tables
- `793dfdc4` test(test-cases): pin 1118 cases (TW-01..06, PA-M12)
- `f657f296` fix(team): review round 1 — keep unsaved window edits, Reload on a lost answer, tolerate a missing table
- `6de3b3a0` fix(master-roles): a failed read of the window offers Reload (review round 2)

## Gate outcomes

- Gate 1: red at step 1 (`js/lib/test-cases-parse.test.js` pins the case count, 1111 → 1118 for TW-01..06 and PA-M12), fixed in `793dfdc4`, re-entered, then passed — `npm test` 3635/3635, `scripts/run-tests.sh` 1319/1319 at `793dfdc4`; site-export tests not needed; audit none (`audit: none`).
- Gate 2: ordinary path; branch stack reused (started in Task 4, migration 040 applied by hand); acceptance checklist as above; browser question answered yes; branch stack torn down.
- Gate 3: round 1 = whole-branch review + security review launched at Gate 2 step 0 — 5 Minor findings, 0 security findings, all fixed under the user's "fix everything now" (`f657f296`); round 2 (scoped `793dfdc4..f657f296`) — 1 Minor finding, fixed (`6de3b3a0`); round 3 (scoped `f657f296..6de3b3a0`) — no findings. Disposition by target: 0 findings on frozen spec/plan, 0 on pre-existing prose. Backend re-run: `scripts/run-tests.sh` green at `6de3b3a0` (1319/1319); an earlier run at `f657f296` was red on 2 cases unrelated to this branch (see Roadmap notes).
- Gate 4: merged (`--no-ff`, main had not diverged) as `6a1c375b` and pushed; backup `backups/pdash-backup-2026-12-17-183936.dump`; migration 040 applied; pdash-api restarted and healthy at 2026-12-17T17:40:30Z; worktree removed, branch deleted.
- Gate 5: sync-docs changed no repo file (every document was already updated on the branch); memory updated.

## Code review follow-ups

None.

## Roadmap notes

- Task 5's before/after comparison on real data (Spec criterion 10, PA-M12) was not run: the user chose to skip it. `api/src/scripts/team-alternatives-dump.js` is committed and documented (`docs/api/planning-assistant.md`) for a later run.
- The plan's final whole-branch review (PROCESS.md §6.4) was not launched at the last task's commit: execution stopped there at the user's request to switch model; Gate 2 step 0 launched the whole-branch review instead.
- The plan's Docs lines for Tasks 3 and 5 did not mention the case-count pin of `js/lib/test-cases-parse.test.js`, which caused the Gate 1 red.
- Executor rulings (native execution): the existing `team-ranking.test.js` seniority case was updated in Task 1 rather than Task 2 so each task left `npm test` green; the seniority tie-break went into the alternative and available sorts only (Best rows all share the role, distance 0); TW-06 runs inside `testPlanningAssistant` via `testAlternativesWindowLive` (plan decision 1); `js/lib/master-data-guard.test.js` allowlist gained `appSettings`, and the page guard pins `this.adoptTeamAssistant(res.data)` instead of the plan's literal `res.data.seniorityBelow`.
- An unrelated flaky test, `api/src/lib/xlsx-advisories.test.js` "a concurrent request is answered during the read", failed `scripts/run-tests.sh` in Task 3 because it timed the ReDoS payload build together with the read; fixed in `4ce9fb9a`.
- `scripts/run-tests.sh` at `f657f296` had two red cases unrelated to the branch: `TS-20 setup` after a `FETCH ERROR POST /api/auth/login: fetch failed` (seen once in five runs), and a cleanup `DELETE /api/pipeline-years/<id> → 409` — the latter appears in every run of this session, green ones included, and is not counted in the result line.
- The migration-ordering risk the round-1 review raised is now softened, not removed: without migration 040 the Team assistant and the Roles & rates page keep working on the default window, but `PUT /api/app-settings/team-assistant` still fails until the migration is applied (`docs/api/app-settings.md`).

## Sync-docs outcome

Scope pass over `git diff --stat 6a1c375b^1 6a1c375b`: (1) ARCHITECTURE.md yes — already on branch (§5 table, ER diagram, §6 routes), checked against the code; (2) CLAUDE.md yes — the `app-settings.js` entry ("App-wide settings routes, incl. …") stays true, no edit; (3) TEST_CASES.md yes — already on branch (TW-01..TW-06, PA-M12); (4) test-api.js yes — already on branch; (5) PRD evaluated — already on branch (`docs/prd/master-data.md`, `docs/prd/notifications.md`), no page added so `PRD.md` §3 untouched; (5c) user manual already on branch, production checklist checked (generic "every migration applied"), no edit; (6) PROCESS.md gate: none of the three conditions applies, untouched; (7) memory yes. No repo file was changed by /sync-docs.

## Memory outcome

- `project_alternatives_window_and_roles_layout.md`: description "Order fixed 2026-12-17 — (1) Team assistant alternatives cycle, …" → "Alternatives window cycle MERGED 2026-12-17 (6a1c375b, migration 040 applied); next: PA-M2/PA-M10/PA-M12 …"; added the merge line (hash, report, migration, table deviation from `app_settings`, PA-M12 still open); "1) alternatives cycle (start now)" → "(DONE)"; How to apply now points to the layout cycle and asks the user what is next.
- `MEMORY.md`: the "Alternatives window + Roles layout" line "alternatives cycle NOW …" → "alternatives window cycle MERGED 2026-12-17 (`6a1c375b`, migration 040 applied; PA-M12 real-data comparison still to run) …".
