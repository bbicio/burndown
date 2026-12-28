# Finish-cycle report — pipeline-reporting-c6b-pot-actions

**Date:** 2026-12-28
**Branch:** pipeline-reporting-c6b-pot-actions → main
**Execution started:** 2026-12-28 22:08
**Merged at:** 2026-12-28 23:35
**Gate durations:** Gate 1 5m · Gate 2 58m · Gate 3 21m · Gate 4 2m · Gate 5 (to report) 3m — total 91m
**Cycle counters:** subagent dispatches unknown · review rounds 2 · full test-suite runs unknown
**Gate 5 tests:** docs-only → `npx vitest run scripts/ js/lib/test-cases-parse.test.js` ×1 (green on first run)
**Risk class:** high-risk (`docs/superpowers/plans/2026-12-28-pipeline-reporting-c6b-pot-actions.md`) · review effort high
**Claims pre-check:** Gate 1 took about 4 minutes and found 2 defects: an incomplete enumeration (the bridges/imports list in `docs/js/lib.md`) and a false predicate (the manual's sentence on Days in stage / Linked projects). Both were fixed in `d6be2ed0`. The Gate 3 re-checks of the round-1 doc fix found nothing. None of round 1's findings was mechanical.
**Security review:** ran — `security-scope` review (the backend read route and the page script) · 0 findings
**Acceptance:** every criterion and every added `TEST_CASES.md` case (SNP-26..32, PRO-57..63) was verified with a positive outcome. PRO-60 was verified after the Gate 2 redesign. The SNP cases are pre-ticked from `scripts/run-tests.sh`; the rest were verified by hand on the branch stack. Nothing was left unverifiable.

## What was done

20 commits on the branch, merged as `4b0c0681`:

- `e40c81ec` feat(pipeline-reporting): days in stage at a date
- `81739289` test(pipeline-reporting): characterize the POT reading before 6b extends it
- `8ea40b4a` test(pipeline-reporting): literal late-evening stage entry
- `8e214dfa` feat(pipeline-reporting): Clients rows with links, days in stage and POT details model
- `b460d515` test(pipeline-reporting): cases for the extended POT reading
- `574a3f88` feat(pipeline-reporting): POT reading with history, projects and days in stage
- `92aab661` test(pipeline-reporting): use pipeline years no other case uses
- `f488e328` fix(pipeline-reporting): architecture row, exclusion at the date, discriminating order check
- `fdce143d` feat(pipeline-reporting): Clients row actions, linked projects and days in stage
- `67b451d6` fix(pipeline-reporting): fixed Linked projects menu, table fits at 1440, stops on the buttons
- `bd545aaa` fix(pipeline-reporting): phone Linked projects list stays open on scroll
- `6464399d` feat(pipeline-reporting): POT details drawer
- `c5c8aa5b` fix(pipeline-reporting): POT actions visual verification
- `d6be2ed0` docs: complete the pipeline-clients bridges and the manual's Clients actions
- `17c349d2` feat(pipeline-reporting): year projects carry their versions and programme
- `9850a17f` feat(pipeline-reporting): projects move from the POT row menu into the POT details drawer
- `a649f0d4` fix(pipeline-reporting): project lines of the POT drawer wrap name and links in two rows
- `168eb1f6` fix(pipeline-reporting): POT drawer projects as a spaced bulleted list, name (code), Program link text
- `057e7537` fix(pipeline-reporting): Gate 3 round 1 - drawer closes on reload and on Esc outside it, projects without a client, no project clients in clientGroups
- `f96d677e` docs(pipeline-reporting): drawers close on load and on the document Esc

## Gate outcomes

- Gate 1: claims pre-check found 2 defects, fixed in `d6be2ed0`. `npm test` passed 4241/4241 and `scripts/run-tests.sh` passed. The site-export tests were not needed. Audit: none.
- Gate 2: ordinary path; the branch stack was reused. PRO-60 (Linked projects popup) was unticked at first, because the user rejected the popup. The redesign (`17c349d2`..`168eb1f6`) lists the projects under each proposal in the POT details drawer and removes the button. It was re-verified over two re-check rounds, and the browser check was confirmed. The stack was torn down after the user's "yes".
- Gate 3, round 1: the final review (F1-F5), plus a scoped review of `c5c8aa5b..168eb1f6` (S1-S4), plus the security review (0 findings).
  - Disposition by target: no finding hit a frozen file or pre-existing prose.
  - F1 had already been fixed by the redesign.
  - S1 was not reachable, so it got no action: a proposal with a project cannot get a new version (`api/src/lib/project-rules.js` line 18).
  - User rule "Fix everything now": F2, F3, S2, S3 and S4 were fixed in `057e7537`. F4 and F5 became follow-ups.
- Gate 3, round 2: one doc nit, fixed in `f96d677e`. The round closed under the text-only rule. Backend re-run: `scripts/run-tests.sh` passed 1508/1508 at `057e7537`; nothing under backend paths has changed since.
- Gate 4: merged as merge commit `4b0c0681` and pushed. Backup `backups/pdash-backup-2026-12-28-233520.dump` (224K). pdash-api was restarted and is healthy (StartedAt 2026-12-28T22:36:09Z). The worktree was removed and the branch deleted.
- Gate 5: sync-docs found every product document already updated on the branch. Two follow-up rows were added to `docs/BACKLOG.md`.

## Code review follow-ups

- Round 1, F4 (nit): `js/lib/pipeline-clients.js` has a private Rome-day helper, `romeDay`, outside `js/lib/dates.js`. Verify: `grep -n "const romeDay" js/lib/pipeline-clients.js`.
- Round 1, F5 (pre-existing): Days in stage counts from when the current version was created, the same rule as the Deal history drawer. A new version restarts it at 0. Location: `api/src/services/pipeline-snapshots.js` `readStageSince`. Verify: `grep -n "inStageSince(events, d.versionId" api/src/services/pipeline-snapshots.js`.

## Roadmap notes

- Docker Desktop was not running when Task 2 started, and the user started it. The main stack came up through its restart policy; the cycle never touched it.
- No API route changes an existing version's `pipeline_year`. SNP-32 therefore moves it with `sql()` on the ephemeral test DB (Ruling T2-R1), so it pins a state the app cannot produce today.
- The handoff said `toggleMenu`'s `this.$el.querySelector` threw only in the Vue dev build. It threw in every build, so the focus-first-option step of every page menu never worked. Fixed in `c5c8aa5b`, and hand-checked with the keyboard at Gate 2.
- The existing comment at `api/src/lib/deal-history.js` line 85 calls the page twin `instantOf`. The page function is actually `keyOf`, in `js/lib/pipeline-deal-history.js`.
- No board draws the POT details drawer. It was built from Spec §5.4, on the Deal history frame.
- The Gate 2 decision supersedes Spec decisions 2, 3 (the projects half), 8 and 10: projects of each proposal's version are listed in the POT drawer with reporting and Program links, and there is no Linked projects button. The Spec and Plan are frozen and keep the old text.
- A project counts in a year if any version it is linked to has that `pipeline_year` (Spec §3, applied literally).
- S1 ruling (user): the scenario "a new version of a converted proposal loses its projects" cannot happen, because a proposal cannot get new versions once one of its versions has been converted into a project.
- Rulings I made during execution:
  - P1: T5 calls `potDetails` with `nowDeals.deals` and `clientsPots.pots/clientGroups/stageSince`.
  - P2: T2's characterization case was committed alone and run once before the service changed.
  - P3: implementers ran in order 1-6, never two at once.
  - T2-R1: as above.
  - T3-R1: the unit test for "the whole POT, whatever the filters" cannot fail, but it was kept; T5's page test is what pins that guarantee.

## Sync-docs outcome

Scope pass, section by section:

- ARCHITECTURE.md: yes, already on the branch (§5 read route, the `readPotsAt` shape), checked against the code.
- CLAUDE.md: no. The page's purpose line still holds and no file was added.
- TEST_CASES.md: yes, already on the branch (SNP-26..32, PRO-57..63; count pinned in `js/lib/test-cases-parse.test.js`).
- test-api.js: yes, already on the branch (SNP-26..32).
- PRD: evaluated. `docs/prd/pipeline.md` was already updated on the branch, and `PRD.md` itself needed nothing (no page added or removed).
- Handbook: `handbook/public/manual.md` was already updated on the branch. `handbook/restricted/production-checklist.md` was checked and needs no change.
- PROCESS.md gate: no. None of the three conditions applies.

No repo file was edited by sync-docs at Gate 5.

## Memory outcome

- `project_pipeline_reporting_redesign.md`: "cycle 6b prepared, not executed" → "Cycle 6b POT actions MERGED 2026-12-28 (`4b0c0681`, api restarted; Gate 2: projects listed under each proposal in the POT drawer, no row popup)". The old paragraph was kept and marked "(history)".
- `MEMORY.md` index line: "6b POT actions spec+plan committed …, not executed yet" → "6b POT actions MERGED 2026-12-28 (`4b0c0681`, api restarted; …); next cycle 7 or assistant privacy — ask".
