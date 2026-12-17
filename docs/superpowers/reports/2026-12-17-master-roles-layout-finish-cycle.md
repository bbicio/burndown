# Finish-cycle report — master-roles-layout

**Date:** 2026-12-17
**Branch:** master-roles-layout → main
**Execution started:** 2026-12-17 22:24
**Merged at:** 2026-12-17 22:49
**Gate durations:** Gate 1 6m · Gate 2 7m · Gate 3 9m · Gate 4 3m · Gate 5 (to report) 2m — total 27m
**Cycle counters:** subagent dispatches 3 · review rounds 2 · full test-suite runs 2
**Gate 5 tests:** docs-only → `npx vitest run scripts/ js/lib/test-cases-parse.test.js` ×1 (green on first run)
**Risk class:** high-risk (`docs/superpowers/plans/2026-12-17-master-roles-layout.md`) · review effort high
**Claims pre-check:** Gate 1, about 3 minutes, 6 defects in the branch's `*.md`, fixed in `6f749db2`: 2 false predicates in new text (info icons "on the Department header", in `docs/pages/config.md` and the manual, when Department is never a column), 1 stale predicate in MD-16 ("appears in its team"), 2 stale pre-existing sentences ("grouped by team", `docs/pages/config.md` and `docs/prd/master-data.md`), 1 incomplete enumeration (the Tests line of `docs/pages/config.md`). The Gate 3 re-check over round 1's docs fix took about a minute and found nothing. None of round 1's 4 findings was in the four mechanical classes.
**Security review:** ran — `security-scope` review, triggered by the frontend pages and `js/` files of the diff · 0 findings; round 2's scoped `/code-review` also checked `6f749db2..df3d26bb` for security defects, none.
**Acceptance:** 10 criteria + MD-16 and MD-18 listed · 5 pre-ticked from an automated run (1, 2, 4, 8, 10 — `npm test` 3663/3663 at `6f749db2`, plus screenshots read back for 1 and 4) · 7 verified by hand with a positive outcome (3, 5, 6, 7, 9, MD-16, MD-18) · none left as not verifiable.

## What was done

6 commits:

- `ed42740f` feat(master-roles): groupRoles by field, readGroupBy, attribute info texts
- `0f11f69f` feat(master-roles): Group by department/family/team, Discipline column, remembered choice
- `3f74f8c3` feat(master-roles): click info popovers on Department, Discipline, Family and Seniority
- `58f5ba32` fix(master-roles): visual review — table fits at 1400px
- `6f749db2` docs: claims pre-check — info icons on the shown headers, group by field
- `df3d26bb` fix(master-roles): review round 1 — Seniority label, popover clamp and tooltip, tablet width

## Gate outcomes

- Gate 1: passed (`npm test` 3663/3663; no backend path, `run-tests.sh` not needed; site-export tests not needed), audit none.
- Gate 2: ordinary path; the branch stack from Task 4 was reused at pre-flight; acceptance checklist all positive; browser verification confirmed; stack torn down.
- Gate 3: round 1 (whole branch at `6f749db2`, effort high) 1 Important + 3 Minor, all fixed in `df3d26bb` by the user's choice "fix everything now"; round 2 (scoped to `6f749db2..df3d26bb`) no findings; security review 0 findings; 0 findings went to Roadmap notes or `docs/BACKLOG.md` by disposition; backend re-run not needed (no backend path).
- Gate 4: merged with `--no-ff` (main had not diverged), merge commit `3ffe5903`, pushed; no migration, no DB backup, no `pdash-api` restart (frontend only); worktree removed (`--force`, only gitignored files left after a check for tracked changes), branch deleted.
- Gate 5: sync-docs added `PDash_rolesGroupBy` to `handbook/restricted/ARCHITECTURE.md` §8; the other documents were already updated on the branch.

## Code review follow-ups

None.

## Roadmap notes

- The plan was executed inline by Sonnet 5.5 (`superpowers:executing-plans`) and `/finish-cycle` by Opus 5.5. The executor did not launch the plan's final whole-branch review at the last task's commit (PROCESS.md §6.4); Gate 2 step 0 launched it instead, at `6f749db2`.
- Executor rulings (plan ledger): (1) the TEST_CASES case-count pin went from 1118 to 1119 for MD-18; (2) the manual-text guard is `scripts/master-roles-manual-guard.test.js` instead of a test in `js/lib/master-roles-page-guard.test.js`, because `scripts/gate5-scope.test.js` forbids a `js/lib` test that reads a `.md`; (3) Esc for the popover is a separate keydown handler `_onInfoKey`, registered before `_onKeydown`, that stops the event, because an existing guard pins the modal check before the Esc branch of `onPanelKeydown`; (4) visual review: role button 230px, text attribute columns 120px with 8px side padding, so the table fits at 1400px with three currencies; (5) `revealGroup(row)` replaces the team-only logic that reopened a saved role's group.
- Known limit: with a fourth active currency the table scrolls sideways at 1400px again.
- Round 2 observation, not a defect: the open button gets `aria-describedby` after it already has focus, and screen readers may not announce a description that changes on a focused element; showing the popover on focus, or an `aria-live` region, would be a design change.
- Out-of-scope check (Gate 4): the Plan has no single "File Structure" section; against its per-task Files lists, `scripts/master-roles-manual-guard.test.js` and `js/lib/test-cases-parse.test.js` were outside, both from rulings (1) and (2).
- The executor's shell heredocs dropped backslashes twice (a regex in a guard test, in Task 3 and again in the round-1 fix): both were caught by the RED run and rewritten with the Edit tool.

## Sync-docs outcome

Scope: 1 ARCHITECTURE yes (§8 lists the localStorage keys) — updated: `PDash_rolesGroupBy` added. 2 CLAUDE.md yes — already on branch (`PDash_rolesGroupBy` in "Data strategy"), checked. 3 TEST_CASES.md yes — already on branch (MD-16, MD-18), checked. 4 test-api.js no — no endpoint. 5 PRD yes — already on branch (`docs/prd/master-data.md`); `PRD.md` §3 not concerned (no page added or removed). 5c handbook: user manual already on branch; production checklist checked against the ARCHITECTURE change, no change needed. 6 PROCESS.md no — none of the three conditions. 7 memory yes, see below.

## Memory outcome

`project_alternatives_window_and_roles_layout.md`: description "…next: PA-M2/PA-M10/PA-M12 by the user, planning-question tools Brief, Roles & rates layout cycle in between or after…" → "…Roles & rates layout cycle MERGED 2026-12-17 (3ffe5903); next: planning-question tools Brief…"; "Layout cycle — PLANNED 2026-12-17, not executed" → "Layout cycle — MERGED 2026-12-17 (`3ffe5903`, report path), round-1 findings fixed, known limit with a 4th currency"; "Next: Roles & rates layout Brief, then planning-question tools" → "Next: planning-question tools"; How to apply → both cycles done, ask before the planning-tools Brief. `MEMORY.md`: its line for that file now says the layout cycle merged and the next is the planning-question tools Brief.
