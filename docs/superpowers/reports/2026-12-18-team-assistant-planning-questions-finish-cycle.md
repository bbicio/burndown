# Finish-cycle report — team-assistant-planning-questions

**Date:** 2026-12-18
**Branch:** team-assistant-planning-questions → main
**Execution started:** 2026-12-18 10:06  (pre-flight step 6)
**Merged at:** 2026-12-18 11:40  (Gate 4's merge commit)
**Gate durations:** Gate 1 42m · Gate 2 32m · Gate 3 16m · Gate 4 3m · Gate 5 (to report) 2m — total 97m
**Cycle counters:** subagent dispatches unknown (this session: 2) · review rounds 2 · full test-suite runs unknown (this session: npm test ×3, run-tests.sh ×3, backend unit suite ×1)
**Gate 5 tests:** docs-only → `npx vitest run scripts/ js/lib/test-cases-parse.test.js` ×1 (green on first run)
**Risk class:** high-risk (`docs/superpowers/plans/2026-12-17-team-assistant-planning-questions.md`) · review effort high
**Claims pre-check:** at Gate 1 it took about 4 minutes and caught 2 defects, both incomplete enumerations (the branch-edited `api/src/services/` lists in `CLAUDE.md` and `ARCHITECTURE.md`); its fix then turned `claude-md-guard` red and cost a re-entry (`3d2bfb8a`, later squashed into `ee8f6a0a`). The Gate 3 re-checks took about 2 minutes and caught 2 false predicates in my own round-1 doc fixes (the project filter stated for `project_plan` too, and `eligibleProjects` without its pipeline filter), fixed before committing. Of round 1's 4 findings, none was in the four mechanical classes.
**Security review:** ran — `security-scope` review, triggered by `api/src/lib/assistant-chat.js`, `api/src/lib/planning-questions.js`, `api/src/routes/planning-assistant.js`, `api/src/services/planning-questions.js`, `js/lib/team-assistant-ui.js`, `js/pages/planning.js`, `planning.html` · 0 findings (run at `d0e1f1b` in the executor session, adopted as Gate 3's security half). The commits after it were `skip` for `security-scope`.
**Acceptance:** 9 Spec criteria plus the `TEST_CASES.md` cases · pre-ticked from automated runs: criteria 2, 5, 6, 7 and the automated halves of 1, 3, 4, 8 (`scripts/run-tests.sh` 1337/1337 at `7eec657f`, `npm test` 3678/3678 at `3d2bfb8a`), PA-16..PA-20 (same `run-tests.sh` run) · verified by hand with a positive outcome: PA-M7, the panel without a project with PA-M15, criterion 9 (documents), PA-M13 and PA-M14 (the last two on the branch stack, with `ANTHROPIC_API_KEY` enabled for its `api` container at the user's choice) · not verifiable here: none.

## What was done

8 commits:

- `3fb8d79f` feat(planning-questions): period, name resolution, person_load and load_overview
- `29712033` feat(planning-questions): project_plan and role_demand
- `90e48240` feat(assistant-chat): common/team/planning rules and planning tools
- `39e5cd46` feat(planning-assistant): general planning questions on /chat without a project
- `d0e1f1b9` feat(planning): Team assistant chat without a project
- `ee8f6a0a` docs: point the CLAUDE.md services entry at its index; complete the ARCHITECTURE.md list
- `59fc0d62` fix(planning-questions): leave out Canceled/Completed projects, keep long plans on asOf, skip ignored names
- `5674bc5d` docs(planning-questions): project_plan covers the tasks that overlap its period; one home for the project filter

## Gate outcomes

- Gate 1: passed (frontend + backend) after one red re-entry. `claude-md-guard` was red from my own claims pre-check fix (`7eec657f`); fixed in `3d2bfb8a`, re-entered, then passed. `npm test` 3678/3678 at `3d2bfb8a`; `run-tests.sh` 1337/1337 at `7eec657f`. Dependency audit: none (`audit: none`); site-export tests not needed.
- Gate 2: ordinary path. Branch stack reused from the executor session; `ANTHROPIC_API_KEY` enabled on its `api` container only, for the LLM cases. Acceptance checklist all positive; browser question answered yes; stack torn down.
- Gate 3: round 1 had 4 findings (final review at `d0e1f1b`: 1 Important + 2 Minor; scoped review of `d0e1f1b9..3d2bfb8a`: 1 Minor; security: 0). The user chose "Fix everything now": three fixed in `59fc0d62`, the fourth (an intermediate red commit) closed by squashing the two docs commits into `ee8f6a0a` (same tree as `3d2bfb8a`). Round 2 (scoped `ee8f6a0a..59fc0d62`) found 2 Minor, both fixed in `5674bc5d` under the same rule; the round closed under the text-only rule (both Minor, `no-code`). Disposition by target: 0 frozen-file findings, 0 out-of-diff prose. Backend re-run: `run-tests.sh` 1337/1337 at `5674bc5d`.
- Gate 4: merged as `c4848c14`, plain `--no-ff` (main had not moved), pushed. Backup `backups/pdash-backup-2026-12-18-114033.dump` taken; no migration; pdash-api restarted and healthy at 2026-12-18T10:41:16Z. Worktree and branch removed. Out-of-scope check: the Plan has no "File Structure" section, so I compared against its tasks' **Files** lines; `docs/js/lib.md` and `scripts/claude-md-guard.test.js` are not listed there.
- Gate 5: `/sync-docs` changed no repo file (everything was already on the branch); memory updated.

## Code review follow-ups

None.

## Roadmap notes

- Round 1 of Gate 3 (the plan's final review and `/security-review` at `d0e1f1b`) ran in the executor session, not this one. It was adopted as round 1 on the user's explicit handoff; the command's "in this session" condition was not met literally.
- The first `run-tests.sh` ran alongside `npm test` and had 14 `fetch failed` failures in the two-step/auth section (TS-14, SSE-00, RR-07, PP-03, NU-04, NU-08 …). Re-run alone: 1337/1337. They were caused by load: the two suites must not run concurrently on this host.
- Under full-suite load, `npm test` once failed `scripts/cycle-report.test.js` › "mark from a worktree writes once into the main checkout log; render finds the merge". It passes alone (that test takes 17 s, under a 60 s timeout) and did not fail on the next full run. The error text was not captured, so it is an unreproduced flake.
- The branch stack blanks `ANTHROPIC_API_KEY` by design (`TEST_BRANCH_ALLOW_LLM=1` is the opt-in). For this cycle's LLM cases it was enabled on the branch `api` container only, at the user's choice.
- No two active resources share a first name in the DEMO data. PA-M14 was verified with a fragment ("Gall" / "Ferr") that matches two people.
- Executor ledger, Task 3 note: `api/src/scripts/assistant-eval-live.js` now offers the planning tools but answers them `Unknown tool`.
- Executor ledger, final review: the reviewer declined to judge same-name projects sharing a `role_demand` row (Task 2 ruling), and live LLM behaviour.
- Plan ledger rulings (from `.superpowers/sdd/2026-12-17-team-assistant-planning-questions/progress.md`, removed with the worktree):
  - partial name = every normalised token is a substring of the name;
  - monthly `free` = the sum of the weekly free hours of the non-past weeks;
  - `overloadedWeeks` is a count, plus `morePeople`;
  - project candidates are `{ code, name }`;
  - `role_demand` splits hours per project by the role projection's cell labels;
  - `<planning_data>` needs `loadValuesInUse()` before any tool call;
  - PA-20 counts the whole `change_log`;
  - a reply is dropped when a new chat started meanwhile (`taChatSeq`);
  - the starter chips show whenever the chat is empty.

## Sync-docs outcome

Scope pass:

| § | Section | Outcome |
|---|---|---|
| 1 | ARCHITECTURE.md | yes, already on branch (§5 row, services tree); checked against the code |
| 2 | CLAUDE.md | yes, already on branch (route entry, services pointer) |
| 3 | TEST_CASES.md | yes, already on branch (PA-16..PA-20, PA-M13..PA-M15, PA-M7) |
| 4 | test-api.js | no new endpoint; already on branch |
| 5 | PRD | evaluated; already on branch (`docs/prd/notifications.md`); no page added, so `PRD.md` §3 unchanged |
| 5c | Handbook | manual already on branch; production checklist checked, no change (no new env var, no migration) |
| 6 | PROCESS.md gate | no condition applies |
| 7 | Memory | yes, see below |

No repo file updated by `/sync-docs`.

## Memory outcome

- `project_assistant_general_dataset_chat.md`: (none) → added "2026-12-18 — planning questions MERGED (`c4848c14`) …; still open: economic / criticality questions, not started".
- `project_alternatives_window_and_roles_layout.md`: "the next one is the planning-question tools Brief" → "…MERGED 2026-12-18 (`c4848c14`); the next cycle is not chosen — ask the user".
- `project_team_assistant_tuning_series.md`: "After the series: planning-question tools" → "…MERGED 2026-12-18 (`c4848c14`)".
- `feedback_run_tests_precheck.md`: added the rule "never run it at the same time as `npm test`", and its description line.
- `MEMORY.md`: the three matching index lines updated.
