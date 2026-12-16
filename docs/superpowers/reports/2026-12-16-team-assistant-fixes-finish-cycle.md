# Finish-cycle report — team-assistant-fixes

**Date:** 2026-12-16
**Branch:** team-assistant-fixes → main
**Execution started:** 2026-12-16 16:43
**Merged at:** 2026-12-16 23:08
**Gate durations:** Gate 1 5m · Gate 2 21m · Gate 3 15m · Gate 4 2m · Gate 5 (to report) 2m — total 388m
**Cycle counters:** subagent dispatches 3 · review rounds 2 · full test-suite runs 9
**Gate 5 tests:** docs-only → `npx vitest run scripts/ js/lib/test-cases-parse.test.js` ×1 (green on first run)
**Risk class:** standard (`docs/superpowers/plans/2026-12-16-team-assistant-fixes.md`) · review effort medium
**Claims pre-check:** Gate 1 step 0 took about 3 minutes over the five `*.md` the branch changed and caught one false predicate (`handbook/public/manual.md` said roles appear by name everywhere; the starter prompts still show codes — fixed in `ce609d05`); the Gate 3 re-check over the round-1 doc fixes took about 1 minute and caught nothing ("Rebuild all" verified in `profile-jobs.html`); none of round 1's 5 findings was mechanical.
**Security review:** ran — `security-scope` review (the new `api/src/` files), at `9bd7e8fe` alongside the plan's final review · 0 findings; round 2's scoped review also checked `9bd7e8fe..2c1a4739` for security: none.
**Acceptance:** 12 criteria plus PA-13 and PA-M10. Pre-ticked from automated runs: 1 (`team-scoring.test.js`), 2 and 3 (`team-target.test.js`, `team-ranking.test.js`), 4 (`team-ranking.test.js`), 5 (`team-ranking`, `assistant-chat`, `team-assistant-ui` tests; drawer and phone screenshots read by the executor), 7 (`assistant-chat.test.js`), 8 (golden set 8/8, known 0), 9 (`node --test src/eval/*.test.js` 38/38), 11 (`npm test` 3614/3614, `scripts/run-tests.sh` 710 unit and 1270/1270 integration at `2c1a4739`), 12 (`doc-paths-guard`), PA-13 (`scripts/run-tests.sh`, tagged case included). Verified by hand with a positive outcome: 6 (the no-tags line and the role names in the full-screen panel, branch stack). Not verifiable here: 10 + PA-M10 — before the merge the branch stack has no Anthropic key and the main site runs the old code; to be done on the main site after the merge (B-570).
<!-- Cycle counters: subagent dispatches = final review, security review, round-2 scoped review; full suite runs = npm test ×3, scripts/run-tests.sh ×6 (one stopped at the unit eval failures of the Task 2 ruling, one with transient fetch failures under load, one with the xlsx timing flake under load). -->

## What was done

10 commits:

- `8c68b10c` feat(team): a profile without the target project
- `c8d711ec` feat(team): the topic component grows with the hours
- `da654d13` feat(team): one score in explain_resource, role labels in the tables
- `b5e5ef98` feat(team): the target project out of the score, role labels and the no-tags note
- `9688fc88` feat(team): a tighter prompt with labels and the no-tags sentence
- `e8ed45b3` feat(eval): measure the cycle 2a scoring; negations are per sentence
- `a450b06f` test(team): PA-13 tags the project with an item read from its list
- `9bd7e8fe` feat(planning): role labels and the no-tags note in the Team assistant
- `ce609d05` docs: the manual's label sentence covers the tables and the Excel only
- `2c1a4739` fix(team): Gate 3 round 1 — required role in the rationale, merged topics, stale profiles, label case, one ranking

## Gate outcomes

- Gate 1: claims pre-check fixed one false sentence (`ce609d05`); `npm test` 3614/3614; site-export tests not needed; audit none; `scripts/run-tests.sh` skipped — green at `9bd7e8fe`, no backend or harness change since.
- Gate 2: ordinary cycle; branch stack reused (started during Task 7 for `scripts/shoot.mjs`); acceptance as above; browser question answered yes; branch stack torn down.
- Gate 3: round 1 = the plan's final review at `9bd7e8fe` (1 Important, 4 Minor) + the security review (0); `ce609d05` not reviewed (no-code). The user chose "fix everything now": all five fixed in `2c1a4739` with tests that failed first. Round 2 (scoped to `9bd7e8fe..2c1a4739`, with a security check): no findings. Disposition by target: 0 on Spec/Plan, 0 on pre-existing prose. Backend re-run at exit: `scripts/run-tests.sh` green at `2c1a4739` (710 unit, 1270/1270 integration) on its second run; the first failed only `xlsx-advisories` "a concurrent request is answered during the read" (2103 ms > 2000) while the round-2 reviewer was running tests (B-571).
- Gate 4: merged `c2209b52` (no divergence; the local Spec and Plan commits of 2a went out with it), pushed; backup `backups/pdash-backup-2026-12-16-230842.dump`; no migration; `pdash-api` restarted and healthy at 2026-12-16T22:09:18Z; worktree removed; local branch deleted.
- Gate 5: `/sync-docs` updated `docs/prd/notifications.md` §11.1; memory updated; `docs/BACKLOG.md`: B-569 closed, B-570..B-572 added.

## Code review follow-ups

None — every round-1 finding was fixed in `2c1a4739` (user's choice "fix everything now"):
- Round 1, Important: an alternative's rationale credited the required role's hours to the person's own job title (`api/src/lib/team-ranking.js`) — fixed, `requiredRoleLabel`.
- Round 1, Minor: merged raw topics subtracted once (`api/src/lib/team-target.js`) — fixed, subtraction per raw `topicIds` with `finalTopicId`.
- Round 1, Minor: stale profiles (v1 topic only on the target; v2 profiles without task `topicIds`) — v1 fixed, v2 documented (rebuild).
- Round 1, Minor: role labels looked up by exact code — fixed, lower-case keys.
- Round 1, Minor: `explainResource` ranked Best twice — fixed, `positionInBest` from the table.

## Roadmap notes

- **Spec correction while planning** (`03ce3fda`): G-02 already passes in 2a, because the synthetic Director (like the real one) owed his writer experience to the target project. Cycle 2b must add a golden case with writing experience outside the target, which only the discipline filter can exclude.
- **Effect on the DEMO data:** on DEMO Kestrel the only Medical Writer (Francesca Rinaldi) now scores 0 — all her 224 h are on Kestrel; she still appears in Best (same job title), with "224 h already on this project".
- **Starter prompts** still name roles by code (B-572).
- **`scripts/run-tests.sh` under concurrent load:** transient `fetch failed` in the two-step section (Task 8, run concurrent with `npm test`) and the `xlsx-advisories` timing assertion (Gate 3 exit) — both green when run alone at the same HEAD; the `DELETE /api/pipeline-years/... → 409` cleanup line appears in every run, outside the count.
- **Visual check:** a one-day trusted device was minted on the branch stack for `scripts/shoot.mjs`; the `.env` `SHOOT_DEVICE` does not log in there.
- **Plan ledger rulings (executor):**
  - Task 1: a topic left with no direct hours keeps `direct: { hours: 0, projectCodes: [] }` (the context shape), not a missing `direct`.
  - Task 2: the `api/src/eval` tests stayed red from Task 2 to Task 6, which owned the world and fixtures.
  - Task 3: `explainResource` derives `usedInTable`/`availableRank` from `rankTeam` on that role (`topN: Infinity`); reason "alternatives are switched off" added; `evidenceStems` reads `resourceRole { code, label }`.
  - Task 4: the target is removed in `prepare()`; `scripts/run-tests.sh` ran once after Task 6 for Tasks 4-6.
  - Task 5: the no-tags sentence travels inside the data block as `notes`.
  - Task 6: the rationale names the job title by label (round 1 then made it the required role's); the world test pinning the Kestrel defect was inverted.
  - Task 7: the no-tags line reuses `.ta-note`.

## Sync-docs outcome

Scope pass: ARCHITECTURE.md no (no route, table or layer; `team-target.js` is indexed in `docs/api/lib.md`); CLAUDE.md no (the File structure block points to `docs/api/lib.md` for `api/src/lib/`); TEST_CASES.md yes, already on branch (PA-13 added, PA-M10 updated); test-api.js yes, already on branch (PA-13); PRD yes — `docs/prd/notifications.md` §11.1 updated (experience outside the project, role names, the no-tags line, answers to a challenge); handbook: manual already on branch, production checklist checked (no Team assistant entry), no change; PROCESS.md gate: none of the three conditions; memory yes. Already on branch: `docs/api/lib.md`, `docs/api/planning-assistant.md`, `docs/pages/planning.md`, `handbook/public/manual.md`, `handbook/restricted/TEST_CASES.md`, checked against the code.

## Memory outcome

- `project_team_assistant_tuning_series.md`: "NEXT: cycle 2 (fixes + role attributes), then cycle 3." → cycle 2 split into 2a/2b; 2a MERGED 2026-12-16 (`c2209b52`, this report) with what it changed, the G-02 note for 2b, the DEMO effect, PA-M2/PA-M10 to do on the main site, NEXT: cycle 2b then 3. Earlier the same day: "Still open: HWGDEV seniority, HWGINTERN - MEDICAL discipline" → decided (HWGDEV junior; HWGINTERN - MEDICAL discipline Science, Medical Writer family).
- `MEMORY.md`: the tuning-series line → "cycle 1 measure MERGED (`53f5eb26`), cycle 2a fixes MERGED (`c2209b52`) 2026-12-16, NEXT cycle 2b (role attributes)".
