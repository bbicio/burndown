# Finish-cycle report — smartsheet-c2-schedule

**Date:** 2026-12-31
**Branch:** smartsheet-c2-schedule → main
**Execution started:** 2026-12-31 01:09  (pre-flight step 6)
**Merged at:** 2026-12-31 19:26  (Gate 4's merge commit)
**Gate durations:** Gate 1 6m · Gate 2 1055m · Gate 3 34m · Gate 4 3m · Gate 5 (to report) 3m — total 1101m
**Cycle counters:** subagent dispatches 20 · review rounds 3 · full test-suite runs: `npm test` 2, `scripts/run-tests.sh` 4 (it runs the backend unit tests each time); the subagents' separate `cd api && npm test` runs are not counted here, as this session saw only their reports
**Gate 5 tests:** other → npm test ×2 (red both times, never green: 4541/4542, the one failure is `scripts/doc-paths-guard.test.js` on `scripts/scan.sh` cited by the untracked `.claude/skills/security-scan/SKILL.md` of another session, not part of this commit; the first run also had a `js/lib/nav-tooltip.test.js` failure under load that passed alone and did not recur)
**Risk class:** high-risk (`docs/superpowers/plans/2026-12-30-smartsheet-c2-schedule.md`) · review effort high
**Claims pre-check:** at Gate 1 it took about 5 minutes over the branch's `*.md` and caught 3 false predicates, fixed in `729289cd`: the baseline described as belonging to projects "generated from a proposal" in the manual, the PRD and SS-M6, and the automatic Refresh described as "once per project". The re-checks after Gate 3 rounds 1 and 2 took about 2 minutes each and caught nothing. Of round 1's 8 findings, 2 were mechanical: M-3, a false claim about the cooldown in the manual, and M-4, an incomplete enumeration in `docs/api/lib.md`.
**Security review:** ran — `security-scope` review, triggered by the migration, `api/src/lib/smartsheet-*.js`, the routes and the page · 1 finding (L1 Low, per-user cap on Refresh), fixed in `01448f5e`; its side effect M-R2-1 fixed in `92ce20fa`
**Acceptance:** 14 criteria plus SS-14..SS-22 and SS-M5..SS-M9 · pre-ticked from automated runs: criteria 11, 12 and 13 and SS-14..SS-21 (`scripts/run-tests.sh` 1593/1593 at `c0997bff`; `npm test` 4533/4533 at `729289cd`) · verified by hand with a positive outcome on the branch stack: criteria 1-10 and 14, SS-M5..SS-M9, and the HTML tooltip added at Gate 2 · SS-22 was added at Gate 3 and is green in `scripts/run-tests.sh` (1605/1605 at `92ce20fa`)

## What was done

12 commits:

- `2b5455cc` docs: Smartsheet C2 probe report
- `de481cd3` feat(smartsheet): pure schedule rules
- `70fb6ecc` feat(smartsheet): read a sheet with its rows
- `4180150a` feat(smartsheet): migration 046, schedule and refresh routes
- `c0997bff` test(smartsheet): test-api schedule and refresh cases
- `0024960f` feat(portfolio): pure schedule layout
- `36696aa6` feat(portfolio): Schedule card with the Smartsheet Gantt
- `729289cd` docs: correct the baseline and auto-Refresh claims of the Schedule card
- `56d15ce7` feat(portfolio): HTML tooltip on the Schedule Gantt bars
- `01448f5e` fix(smartsheet): Refresh writes only onto the link it read; per-user Refresh budget
- `3f34cc8b` fix(portfolio): Schedule card visuals, tooltip placement, no auto-read after Create
- `92ce20fa` fix(smartsheet): a Refresh refused by the user budget does not start the project cooldown

## Gate outcomes

- Gate 1: claims pre-check fixed 3 false predicates (`729289cd`), then `npm test` passed (4533/4533). Site-export tests were not needed. `run-tests.sh` was skipped: it was green at `c0997bff` and nothing changed in the backend or the test harness after that. Dependency audit: none (`audit: none`).
- Gate 2: ordinary path; the branch stack from Task 7 was reused. The acceptance checklist came back all positive. The user asked for an HTML tooltip on the Gantt bars and chose to do it now (`56d15ce7`). At first a cached `portfolio.js?v=5` hid it; a hard reload showed it. The browser question was answered "yes" and the branch stack was torn down.
- Gate 3: 3 rounds.
  - Round 1 combined the plan's final review and `/security-review` at `36696aa6` with a scoped review of `36696aa6..56d15ce7`: 2 Important and 6 Minor. The user chose "fix everything now" (`01448f5e`, `3f34cc8b`).
  - Round 2 confirmed all 8 fixes closed and found 1 Minor, M-R2-1, fixed under the same rule in `92ce20fa`.
  - Round 3 was clean.
  - No finding was on a Spec, a Plan or pre-existing prose.
  - The backend re-run was not needed: `run-tests.sh` was green at `92ce20fa`, which is HEAD.
- Gate 4: merged with a merge commit, `b5223d96` (main had advanced by the handoff commit). Backup `backups/pdash-backup-2026-12-31-192559.dump` was written first. Migration 046 was applied to `pdash-db`. `pdash-api` was restarted and was healthy at 2026-12-31T18:26:47Z. The worktree and the local branch were removed.
- Gate 5: `/sync-docs` changed 2 files and 2 memory files (details below).

## Code review follow-ups

None. Every finding was fixed at Gate 3.

## Roadmap notes

- **Rulings made by the plan's executor**, from its ledger:
  - R1: the percent column is the one tagged `GANTT_PERCENT_COMPLETE`, else the one titled `% Complete`; its value is a fraction from 0 to 1.
  - R2: a Smartsheet 403 is treated like a 404 (Link broken). This was not measured.
  - R3: `scheduleRange(rows)` takes no `today`, as the spec says.
  - R4: on the phone, each group lists all the descendants of its phase.
  - R5: `truncated` is also set when `totalRowCount` is larger than the rows received.
  - R6: only a milestone row is drawn as a diamond.
- **Rulings made at Gate 3:**
  - M-2: there is no automatic Refresh in the same view right after a Create; the card says `The sheet has not been read yet.`
  - L1: each user gets a budget of 20 Refreshes per 60 s.
- **Visuals not seen at 768 px or 390 px:** the round-1 fixes in `3f34cc8b` changed the card after the branch stack was torn down. That covers the sheet name in the header, the thin bars for phases, the hollow diamond for a baseline milestone, the milestone mark on the phone and the tooltip held inside the viewport. Only the page guards cover them.
- **Probe gap:** the status Smartsheet returns for a sheet no longer shared with the service account (403 or 404) was not measured on the developer account.
- **Test log line:** every `scripts/run-tests.sh` run prints a teardown line `✗ DELETE /api/pipeline-years/<id> → 409`. It comes from the existing cleanup order and is not counted as a failure. `PP-03` once failed with `fetch failed` and did not recur.
- **DevTools warning:** with DevTools open, the browser reports the CSP blocking `chart.umd.js.map`. This predates the cycle; `connect-src 'self'` was left as is.
- **Developer account clean-up:** Smartsheet sheets created during the Gate 2 checks remain in the developer account.
- **Deferred task-review minors:** the final review triaged them as deferrable. They are left in the code:
  - `DATE_RE` accepts impossible dates;
  - `barBox` gives a negative width when the finish is before the start;
  - `scheduleSynced` formats the time outside `js/lib/dates.js`;
  - `scheduleAutoTried` holds a single project id;
  - several SS test assertions are weaker than they could be.

## Sync-docs outcome

- §1 `handbook/restricted/ARCHITECTURE.md`: yes. Already on the branch (§5, §6 and the API table); checked against the code, no change.
- §2 `CLAUDE.md`: yes. The `routes/smartsheet.js` entry now names the schedule reads that any user with access can make, replacing "writes `requireAdmin`", which had become false. The pin in `scripts/claude-md-guard.test.js` was lowered from 16,035 to 16,030.
- §3 `handbook/restricted/TEST_CASES.md`: already on the branch (SS-14..SS-22, SS-M5..SS-M9).
- §4 `test-api.js`: already on the branch.
- §5 PRD: evaluated. `docs/prd/reporting.md` §6 was already on the branch. `PRD.md` was not needed, since no page was added or removed.
- §5c Handbook: `handbook/public/manual.md` was already on the branch. `handbook/restricted/production-checklist.md` was updated: `project_smartsheet_readings` added to the migrations check, the failure when 046 is missing, and a check that `SMARTSHEET_REFRESH_COOLDOWN_MS` is unset.
- §6 PROCESS.md gate: none of the three conditions applied, so no change.

## Memory outcome

- `project_smartsheet_integration_poc.md`:
  - "worktree … created, `.env` copied, `npm ci` not done; execution not started" → "executed subagent-driven 2026-12-30/31", plus a "C2 MERGED (`b5223d96`, migration 046 …)" bullet;
  - "next Smartsheet cycle is C2 …" → "next Smartsheet cycle is C3 (program Timeline + "milestones late" indicator)";
  - description "C2 Gantt tab next, then C3" → "C2 Schedule card MERGED 2026-12-31 (b5223d96, migration 046); C3 next".
- `MEMORY.md`: "C2 Gantt tab next" → "C2 Schedule card MERGED 2026-12-31 (`b5223d96`, migration 046 applied); C3 program Timeline next".
