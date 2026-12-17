# Finish-cycle report — team-assistant-proposed-team

**Date:** 2026-12-17
**Branch:** team-assistant-proposed-team → main
**Execution started:** 2026-12-17 13:44
**Merged at:** 2026-12-17 16:01
**Gate durations:** Gate 1 24m · Gate 2 82m · Gate 3 11m · Gate 4 4m · Gate 5 (to report) 2m — total 140m
**Cycle counters:** subagent dispatches unknown · review rounds 3 · full test-suite runs unknown
**Gate 5 tests:** docs-only → `npx vitest run scripts/ js/lib/test-cases-parse.test.js` ×1 (green on first run)
**Risk class:** standard (`docs/superpowers/plans/2026-12-17-team-assistant-proposed-team.md`) · review effort medium
**Claims pre-check:** at Gate 1 about 5 minutes over the six changed `.md` files, no defect in the changed lines; the same pass found three pre-existing sheet lists (PL-61, `docs/pages/planning.md`, `handbook/public/manual.md`) made false by this branch, fixed in `9dc87292`. The Gate 3 re-checks (about 2 minutes) found nothing. Of round 1's two findings, one was mechanical (the PL-61 column count, an incomplete enumeration left by `9dc87292`).
**Security review:** ran — `security-scope` review, triggered by `api/src/eval/*`, `api/src/lib/assistant-chat.js`, `api/src/lib/team-proposal.js`, `api/src/lib/team-ranking.js`, `js/lib/team-assistant-ui.js`, `js/pages/planning.js`, `planning.html` · 0 findings; launched at the last task's commit `9f73b198` (PROCESS.md §6.4); the later commits are `skip` for `security-scope`.
**Acceptance:** 10 criteria + PA-15, PA-M11, PL-61 · pre-ticked: criteria 1-3, 7, 9 (`node --test` in `scripts/run-tests.sh`, 1302/1302 at `b92e6f27`), 5 automated half (`npm test` 3631/3631), 8 + PA-15 (`test-api.js` PA-15 4/4), 10 (both suites green) · verified by hand with a positive outcome on the branch stack: criteria 4, 5 (Excel), 6, PA-M11, PL-61 · nothing left unverifiable.
<!-- Cycle counters: execution ran in an earlier session that was compacted; this session observed the final review and security review at the plan's end plus four scoped reviews in /finish-cycle, and npm test ×2 at Gate 1 (one red), run-tests.sh ×4 (one red on B-571, one stale red on a test file written mid-run, two green). The execution span's totals are not known. -->

## What was done

11 commits:

- `24d659e4` feat(team): proposeTeam — greedy joint proposal under capacity
- `c9095fbd` feat(team): rankTeam returns the proposed team; golden case G-11
- `30bf30da` feat(assistant): the chat gets the proposed team
- `5ecd10ca` test(api): PA-15 — /rank returns the proposed team
- `9f73b198` feat(planning): Proposed team section and sheet
- `621019e7` test: TEST_CASES.md now has PA-15 and PA-M11
- `9f80b3fc` test(api): warm up fetch before timing the concurrent xlsx read (B-571)
- `9dc87292` docs: the XLSX sheet lists name the Proposed team sheet
- `317aae5d` fix(team): capacity-taken names the assignments that used this role's weeks
- `2b8d492c` docs: PL-61 says what the Proposed team sheet holds
- `b92e6f27` fix(team): capacity-taken lists each candidate once

## Gate outcomes

- Gate 1: red at step 1 (`js/lib/test-cases-parse.test.js` case-count pin 1109 → 1111, PA-15 and PA-M11), fixed in `621019e7`; red at step 3 (`xlsx-advisories.test.js` "answered after 2088 ms", B-571), fixed in `9f80b3fc` by warming up `fetch` (2000 ms limit unchanged); then `npm test` 3631/3631 and `run-tests.sh` 1302/1302 at `9dc87292`. Site-export tests not needed; audit none.
- Gate 2: ordinary path; branch stack spun up at pre-flight, not rebuilt (only a test file under `api/` changed since); 5 manual checks positive; browser question answered yes, stack torn down.
- Gate 3: round 1 = the plan's final review at `9f73b198` (1 Minor) + scoped reviews of `621019e7` (none) and `9f80b3fc..9dc87292` (1 Minor); user chose "Fix everything now". Round 2 (scoped `9dc87292..2b8d492c`): 1 Minor caused by the round-1 fix (a person listed twice), fixed under the same rule. Round 3 (scoped `2b8d492c..b92e6f27`): no findings. No finding hit a frozen file or pre-existing prose. Backend re-run: `run-tests.sh` 1302/1302 at `b92e6f27`.
- Gate 4: merged `--no-ff` (`33e5ffaa`, main had not diverged), pushed; backup `backups/pdash-backup-2026-12-17-160120.dump`; no migration; pdash-api restarted and healthy at 2026-12-17T15:02:01Z; worktree removed, branch deleted.
- Gate 5: `/sync-docs` touched `docs/prd/notifications.md` and `handbook/restricted/ARCHITECTURE.md`; B-571 closed in `docs/BACKLOG.md`.

## Code review follow-ups

None.

## Roadmap notes

- Plan execution ran natively on Sonnet; the user switched to Opus for `/finish-cycle`.
- Task 1: implementation and tests were written together; the tests were not seen failing first.
- The plan's Task 4 did not list `js/lib/test-cases-parse.test.js`, whose exact case count every new TEST_CASES.md case moves.
- Rulings from the execution: golden case G-11 in a new Learning family (`LRN - DESIGNER` / `LRN - LEAD`) instead of a new Medical Writer, which broke Kestrel's recorded faithfulness fixtures; the Proposed team help sentence inside "How it works"; panel export test and `?v=` bumps updated.
- A stale `run-tests.sh` red: the integration container reads the working tree, so a test file written while it ran was picked up before its fix existed. Do not edit `api/` while a run is in flight.
- The ✗ cleanup line `DELETE /api/pipeline-years/… → 409` in the `run-tests.sh` log (outside the counted cases) was not investigated.
- `handbook/public/manual.md` says "Download XLSX adds a Proposed team sheet" twice (the new paragraph and the Download XLSX paragraph); both true.

## Sync-docs outcome

- Section 1 ARCHITECTURE.md: yes — `POST /api/planning-assistant/rank` row now names the proposed team.
- Section 2 CLAUDE.md: no — the route entry ("the Team assistant's three team tables") stays true; detail lives in `docs/api/planning-assistant.md` (already on branch).
- Section 3 TEST_CASES.md: already on branch (PA-15, PA-M11, PL-61).
- Section 4 test-api.js: already on branch (PA-15).
- Section 5 PRD: updated `docs/prd/notifications.md` §11.1 (Proposed team bullet; XLSX sheet list).
- Section 5c: manual already on branch; production checklist checked against the ARCHITECTURE change, no change needed.
- Section 6 PROCESS.md gate: none of the three conditions.
- Section 7 memory: see below.

## Memory outcome

- `project_team_assistant_tuning_series.md`: cycle 3 "Spec+Plan committed on local main, NOT pushed … execution NOT started" → "MERGED 2026-12-17 (`33e5ffaa`) … Series complete. Still open: PA-M2/PA-M10 on real data (user), B-574".
- `MEMORY.md`: the tuning-series line, "cycle 3 … Spec+Plan committed … execution not started" → "cycle 3 Proposed team MERGED 2026-12-17 (`33e5ffaa`) — series COMPLETE; open: PA-M2/PA-M10 on real data, B-574".
- Unverified — needs the user: `project_planning_team_assistant_cycle4.md` still lists "weight tuning" as open; the tuning series changed the scoring, but whether that item is closed is the user's call.
