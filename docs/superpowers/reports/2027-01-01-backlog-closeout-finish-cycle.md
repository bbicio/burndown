# Finish-cycle report — backlog-closeout

**Date:** 2027-01-01
**Branch:** backlog-closeout → main
**Execution started:** 2027-01-01 20:26
**Merged at:** 2027-01-01 21:23
**Gate durations:** Gate 1 5m · Gate 2 4m · Gate 3 47m · Gate 4 1m · Gate 5 (to report) 1m — total 59m
**Cycle counters:** subagent dispatches 2 · review rounds 2 · full test-suite runs 1 (`npm test` at Gate 1; the plan's tasks ran targeted guard runs only)
**Gate 5 tests:** docs-only → `npx vitest run scripts/ js/lib/test-cases-parse.test.js` ×2 (green on the first run; re-run after the fix of two blank lines in `docs/BACKLOG.md`'s table, green)
**Risk class:** standard (`docs/superpowers/plans/2027-01-01-backlog-closeout.md`) · review effort medium
**Claims pre-check:** Gate 1 step 0 took about 3 minutes over the prose of the diff (not the 318 open rows, whose paths and first patterns the cycle's check script had verified) and caught 4 defects: 2 false predicates (Triage coverage dated step `2b` to 2026-10-01, it arrived on 2026-10-13 with `398bef09`; `docs/pages/config.md` said projects keep their own `currency_rate`, only cost grid versions do) and 2 over-absolute predicates ("nowhere else" for a row's priority, "l'unico posto" for group membership while the audit also lists the groups), fixed in `b528b5f9`. The Gate 3 re-check over round 1's fixes found nothing. Of round 1's 7 findings, 2 are mechanical (B-057's stale count, B-584's wrong line number).
**Security review:** skipped — `security-scope` skip (documentation-only diff)
**Acceptance:** 9 spec criteria · pre-ticked: 1, 3, 4, 5, 6, 7 (the cycle's check script, 584 rows / 0 defects, and greps: 6 merged, 12 dropped, header and index checks) and 9 (`npm test` 4577/4577) · verified by hand with a positive outcome: 2 (closures and the six rows kept open) and 8 (documents) · none left unverified

## What was done

6 commits:

- `7b4fec33` docs(backlog): Group column, header rules, groups index and the 2027-01-01 reconfirmations
- `4d0582c2` docs(backlog): close resolved rows, merge duplicates, drop the twelve agreed rows
- `5bc6b064` docs: correct the documents the backlog re-verification found false
- `563a2fe6` docs(backlog): groups index order and the cross-reference from the 2026-11-10 index
- `b528b5f9` docs: claims pre-check — triage coverage date, priority and membership wording, version currency_rate
- `55cce702` docs(backlog): reopen B-544, escape pipes, fix B-057/B-584 evidence, B-211 state, index order per spec

## Gate outcomes

- Gate 1: passed — claims pre-check fixed 4 defects (`b528b5f9`); `npm test` 4577/4577; site-export tests not needed; audit none; no backend path, `run-tests.sh` not needed.
- Gate 2: no-code branch, classification confirmed by the user; acceptance checklist fully verified (7 pre-ticked, 2 by hand); whole-branch `/code-review` (medium, opus) launched in the background at `b528b5f9`.
- Gate 3: round 1 — 1 Important, 6 Minor; disposition by target: 0 frozen-file, 0 backlog (the pre-existing unescaped pipes in 15 rows: no action); user chose "fix everything now", fixed in `55cce702`; the round held an Important, so no text-only close; round 2 scoped to `b528b5f9..55cce702` — no findings. Backend re-run: not needed.
- Gate 4: merged (`96e817c9`, `--no-ff`, main had not diverged), pushed; no backup, migration or restart (no `api/` change); worktree removed, branch deleted.
- Gate 5: `/sync-docs` found every document already updated on the branch; memory updated; step 2b changed nothing (no follow-up accepted; the cycle's closures are on the branch).

## Code review follow-ups

None.

## Roadmap notes

- Gate 2 took the no-code branch; the browser question was not asked, and Gate 4's out-of-scope check did not fire.
- The plan was executed inline on Sonnet 5.5; execution stopped at the last task for the model switch, so the plan's final review (PROCESS.md §6.4) was not launched there — Gate 2 step 0 launched the whole-branch review.
- **The 2027-01-01 audit was wrong on 6 of its 14 "resolved" rows** (B-120, B-123, B-224, B-251, B-389, B-433 — its greps looked for the rows' own words, or used " | " with spaces), and on a 15th the review caught after the closeout (B-544, two of its three items still true, reopened). The audit report is a dated record and is not edited; this report is where the correction lives. A closure needs a positive check, not the absence of a grep.
- Plan defects (the plan is frozen): Task 1's new header cites the groups index that Task 4 was to create, so the index moved into Task 1; Task 4's ordering ruling first put N1 before the B-319/B-320 decision, against spec §2.2 — corrected at Gate 3.
- New row B-584 (group S1): `POST /api/timesheets/upload` checks no project permission; split out of B-475 when the manual sentence was corrected.
- The Items table was cut in two places by a blank line (before B-476 and B-487, there since 2026-11-13), so a Markdown preview rendered every later row as plain text; the user saw it in the preview at Gate 5, and the two lines were removed in the Gate 5 commit.
- Pre-existing, not fixed: 15 rows carry unescaped pipes inside code spans (B-012, B-080, B-129, B-131, B-182, B-185, B-186, B-187, B-190, B-193, B-217, B-222, B-233, B-342, B-486), so the rendered table cuts their last cell.
- Execution rulings (ledger): rows to close first got their rule group; groups index created in Task 1; B-024's evidence reworded for `claude-md-guard`; 8 of 14 audit "resolved" rows closed, 6 kept open; B-060 closed by fixing the sentence it names; dropped rows keep their last check; B-475 → new B-584; PRD §9 titled "Privacy Notice" with §9.1's history kept.

## Sync-docs outcome

Scope pass: 1 ARCHITECTURE no (no layer, route or table changed); 2 CLAUDE.md no; 3 TEST_CASES no; 4 test-api.js no; 5 PRD yes — `docs/prd/notifications.md` §9 title, the `PRD.md` index row and the manual's upload sentence already on branch, nothing else; 5c production checklist cites neither "Settings" nor §9, no change; 6 PROCESS.md gate — no, none of the three conditions (the `docs/BACKLOG.md` row shape changed, and Gate 5 step `2b` already defers to that file's header); 7 memory — yes. No repository file changed at Gate 5.

## Memory outcome

- `project_backlog_reverification_2027_01_01.md`: "closeout cycle (no-code) and new cycle index not started" → "audit + no-code closeout MERGED (`96e817c9`)", with the Group column, the audit lesson (6 of 14 closures wrong, plus B-544) and the order S1 → S2 → the B-319/B-320 decision → N1, N2, A1, P1 → U/H.
- `MEMORY.md`: the re-verification line now says the closeout is merged and the next step is the S1 brief; the "Backlog cycles 0-14" line says the rest was superseded on 2027-01-01 by the groups index.
