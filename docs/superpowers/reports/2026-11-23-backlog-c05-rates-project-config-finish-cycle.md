# Finish-cycle report — backlog-c05-rates-project-config

**Date:** 2026-11-23
**Branch:** backlog-c05-rates-project-config → main
**Execution started:** 2026-11-23 13:12
**Merged at:** 2026-11-23 14:36
**Gate durations:** Gate 1 7m · Gate 2 17m · Gate 3 9m · Gate 4 2m · Gate 5 (to report) 5m — total 90m
**Cycle counters:** subagent dispatches 16 · review rounds 2 · full test-suite runs 8 (7 reported by the implementers, 1 at Gate 1; Gate 5 not counted)
**Gate 5 tests:** docs-only → `npx vitest run scripts/ js/lib/test-cases-parse.test.js` ×1 (green on first run)
**Risk class:** high-risk (`docs/superpowers/plans/2026-11-20-backlog-c05-rates-project-config.md`) · review effort high
**Claims pre-check:** Gate 1 step 0 took about 3 minutes over the 7 changed `*.md` files and caught 1 defect (an incomplete enumeration: the pages that load `dates.js` in `docs/js/lib.md`, fixed in `cd78608b` by pointing at `js/lib/dates-guard.test.js`); the Gate 3 re-check of the round-1 `*.md` fixes (TEST_CASES CG-105/CG-108, `manual.md`, `docs/pages/costgrid.md`) took about 2 minutes and found nothing; of round 1's 7 findings, 1 was mechanical (F7, rows left `open` — an enumeration of the rows the cycle closed).
**Security review:** ran — `security-scope` review (frontend money inputs, export, HTML pages) · 0 findings, at `e13168b3`; the later commits were covered by the round-2 `/code-review`.
**Acceptance:** 8 criteria of the Spec plus TEST_CASES P-83; 1-7 and P-83 pre-ticked from automated runs (`npm test` green at `cd78608b`, 156 files / 3570 tests, with the named vitest files per criterion); 8 verified by hand on the branch stack with a positive outcome as three checks (no "Format" while typing `1.` / `1.234`; an invalid text stays marked and blocks Save; a click on Tags keeps Tags active at the end of the scroll).
<!-- Wall-clock, human wait time included. Gate 5 tests: filled in by step 3. -->

## What was done

9 commits:
- `f042fdc0` feat(costgrid): rate and PTC cells commit on blur, invalid text blocks Save (B-201, B-218)
- `09a441ae` fix(costgrid): prune invalid marks of removed cells; save-first gates also honour the Save block
- `e9148817` fix(costgrid): Rate Card export reads rateIsCustom and the version baseline; refresh-rate text (B-228, B-227)
- `35c65b16` fix(project-config): split warning counts fixable tasks, section click lock, billable balance (B-240, B-241, B-244)
- `4bfc0a30` fix(reporting): actual dates are local calendar days (B-083)
- `82510743` fix(cache): bump the modules that import dates.js?v=8 (B-083 follow-up)
- `e13168b3` docs(backlog): close nine rows superseded or unreachable (backlog-c05)
- `cd78608b` docs: dates.js page list points at its guard instead of an incomplete enumeration
- `d6755384` fix(costgrid): Change role drops the invalid mark; block shown after an in-flight Save; leave guards honour the block (round 1 F1-F6)

## Gate outcomes

- Gate 1: claims pre-check fixed 1 defect (`cd78608b`); `npm test` passed (156 files, 3570 tests); site-export tests not needed; audit none (`security-scope`: `audit: none`); `run-tests.sh` not needed (no backend or harness path).
- Gate 2: ordinary cycle; branch stack started at pre-flight and torn down after the user's "yes"; acceptance checklist 8/8 + P-83 (1-7 and P-83 automated, 8 by hand).
- Gate 3: round 1 = the plan's final review (0 Critical, 1 Important, 6 Minor) + security review (0); the user chose "Fix everything now"; F1-F6 fixed in `d6755384`, F7 handled at Gate 5 step 2b; disposition by target: 0 on specs/plans, 0 on pre-existing prose; round 2 (scoped `e13168b3..d6755384`, high) clean; the docs-only commit `cd78608b` was classified no-code and not reviewed on its own; no backend re-run needed.
- Gate 4: merged (`7dd58e14`, `--no-ff`; main had not diverged), pushed; no backup, migration or restart (no `api/` path); worktree removed, branch deleted; Gate 5 push pre-authorised.
- Gate 5: `/sync-docs` touched `docs/prd/pipeline.md`, `docs/prd/project-config.md`, `handbook/restricted/ARCHITECTURE.md`, `handbook/restricted/TEST_CASES.md` (+5 cases, PC-38 updated, count pin 1089 → 1094 in `js/lib/test-cases-parse.test.js`); `docs/BACKLOG.md` closed B-083/201/218/227/228/240/241/244.

## Code review follow-ups

None.

## Roadmap notes

- Execution was subagent-driven (the plan declares the tasks independent, §6.1). Task 1's first implementer stopped on a Sonnet weekly-limit error before doing anything; it was re-dispatched on the user's "riprova" after a three-day gap (2026-11-20 → 2026-11-23).
- `scripts/decision-ledger-guard.test.js` failed once inside a full `npm test` during Task 1, then passed alone and in the re-run (likely its 60 s git timeout under load); not investigated. If it recurs, it gets its own row.
- Minors from the task reviews, triaged "can wait" by the final review and not shown as Gate 3 findings: `syncSaveBlock` is not re-run on a currency change (the block message names the old currency); `cgSetSaveBlock` replaces a reloadable STALE state while a block is active; the "Save first?" question on a blocked clean draft still says "You have unsaved changes"; `js/lib/costgrid-rate-card-export.test.js` slices the source by a comment anchor; `cgExportXls` repeats `cgSyncRoleRatesToBaseline`'s `resolveRoleRate` call; `beforeUnmount` of project-config does not release `_sectionClickLock`; the click lock is pinned by source text only; `js/lib/dates-guard.test.js` does not pin the `?v=` agreement of the modules that import `dates.js` (the gap behind Task 4's review finding and F2).
- Plan ruling: the cost grid Save-block message uses the plan's text ("Fix the highlighted amounts before saving: enter amounts in <code>, e.g. <example>.") instead of the Spec §2.1 wording ("Some hourly rates are not valid amounts"); if wrong, one string and its test change.

## Sync-docs outcome

- Section 1 (ARCHITECTURE.md): yes — `program.html`'s tree entry now lists `dates.js`; `cg-rates.js` belongs to `docs/js/lib.md`, already on branch.
- Section 2 (CLAUDE.md): no — no file added to the File Structure block's own entries (the `js/lib/` index is `docs/js/lib.md`), no cross-cutting rule changed.
- Section 3 (TEST_CASES.md): yes — CG-105/CG-108/P-83 already on branch; added CG-120 (Rate Card export), CG-121 (invalid cell and leaving / role change), R-79 (actual dates), PC-49 (split warning), PC-50 (billable balance); PC-38 updated for the click lock; count pin raised to 1094.
- Section 4 (test-api.js): no — no endpoint or auth change.
- Section 5 (PRD): yes, user-visible — `docs/prd/pipeline.md` §4 (rate and PTC cells: read on blur, invalid text kept and Save held) and `docs/prd/project-config.md` §7.1 (index click holds the entry; the split warning and the dot count only fixable tasks). `PRD.md` untouched (no page added or removed).
- Section 5c: manual already on branch (`handbook/public/manual.md`, cost grid rates); production checklist checked against the changed ARCHITECTURE/PRD lines (`grep -n -i "program.html\|dates.js\|rate\|PTC\|split\|section index" handbook/restricted/production-checklist.md` → only the auth rate-limit items), no change.
- Section 6 (PROCESS.md): no — none of the three conditions.
- Section 7 (memory): yes — see below.

## Memory outcome

- `project_backlog_cycles_2026_11_10.md`: added the line "Cycle 5 (rates and project-config …) MERGED 2026-11-23 (`7dd58e14`, report …) … NEXT: unverified — ask the user (earlier plan: cycle 4 after the B-319/B-320 decision)".
- `MEMORY.md`: "next: cycle 5;" → "cycle 5 rates/project-config MERGED 2026-11-23 (`7dd58e14`); next: not chosen — ask;".
- Unverified: which cycle comes next — needs the user.
