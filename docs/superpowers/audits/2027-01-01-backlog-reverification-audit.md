# Backlog re-verification audit

**Date:** 2027-01-01
**Scope (agreed with the user before any code was read):** every `open` row of `docs/BACKLOG.md` at `main` `eed7c68a` — 352 of 583 rows. Each row is re-verified against the code, not against the report that raised it, and gets one outcome: **closed** (a command shows it is resolved), **obsolete** (the code or feature it names is gone), **open** (reconfirmed today), **unverifiable** (needs a browser, a screen reader, the main database or a judgement), **decide** (a design choice for the user). Three flags ride along: duplicate rows to merge, a revised priority, and a `Verified how` command that no longer runs as written.
**Priorities:** P1 security, privacy or a user-facing bug (double submit, lost data); P2 wrong numbers; P3 a missing feature or a product decision; P4 cleanup, performance, tests, documents.
**Ground truth:** the code at `eed7c68a`, read with grep, sed and git only. No test run, no browser, no stack, no database query.
**Out of bounds:** looking for new defects. What surfaced anyway is in the last section.
**This audit changes nothing.** The edits to `docs/BACKLOG.md` and the new cycle index belong to the closeout cycle that follows it, as the 2026-11-10 triage did (`docs/superpowers/briefs/2026-11-10-backlog-c00-triage-closeout-brief.md`).

## Method

- `docs/BACKLOG.md`'s `Items` table parsed by a script that anchors on the `State` cell, since code spans in the `What` column carry unescaped pipes. 583 rows, 352 `open`, 231 `closed`, none malformed.
- Rows read in batches of 20, in table order. For each: the row's own `Verified how` command re-run where it still applied, otherwise a new grep on the same construct; the outcome and the evidence written to a working ledger before the next batch.
- Line numbers are cited as found at `eed7c68a`. A row whose construct moved (page scripts went from `*.html` to `js/pages/*.js` with the CSP cycle, `TEST_CASES.md` to `handbook/restricted/`) is flagged as a broken command even when the defect itself is unchanged.
- The appendix carries one line per row with its evidence. It is the input of the closeout cycle, because the working ledger is not committed.

## Summary

| Outcome | Rows |
|---|---|
| open (reconfirmed) | 279 |
| decide | 30 |
| unverifiable | 29 |
| closed | 10 |
| obsolete | 4 |
| **total** | **352** |

Open, decide and unverifiable rows by priority: P1 13, P2 21, P3 21, P4 283. 91 rows carry a `Verified how` command that no longer runs as written. 6 rows duplicate another row. 12 rows are suggested for dropping.

## Findings

### F1 — 14 rows are already resolved
**Type:** stale state · **Severity:** low (noise in the tracker) · **Location:** `docs/BACKLOG.md` · **Evidence:** appendix lines marked `CLOSED` or `OBSOLETE`.

Closed: B-060, B-061, B-123, B-251, B-275, B-389, B-391, B-433, B-563, B-573. Obsolete: B-120, B-224, B-349, B-353.
**Root cause:** the later cycles that resolved them (save contract, CSP and page scripts, handbook move, assistant tuning) closed their own findings but did not look for rows of earlier cycles touching the same code; `/finish-cycle` Gate 5 step 2b closes rows "this cycle closed", and nobody searched the open rows for the ones a cycle closed by side effect.
Four of the closed rows (B-251, B-433, B-573, and B-120 among the obsolete) rest on a grep whose absence is suggestive rather than conclusive; the closeout cycle re-checks them before writing `closed`.

### F2 — 13 rows deserve P1
**Type:** priority drift · **Severity:** high · **Location:** see list · **Evidence:** appendix.

- **Security and privacy:** B-489 (reset-password timing reveals whether an address exists), B-490 (reset/activate token checked and consumed in two statements), B-510 (change-password limiter has no per-account ceiling; it was Important at its own review), B-505 (the Terms sanitizer admits `/\evil.com`), B-556 (renaming a program returns its share list to a non-admin), B-444 (an SSE stream outlives the JWT expiry), B-560 (project codes are not unique and actuals join on the code; unverified), B-496 (no nginx rate limit on the auth endpoints; waits for the production topology).
- **Bugs a user can hit:** B-303 (Enter during a POT save sends a duplicate), B-384 (double click on Delete resource sends two DELETEs), B-367 (double click on Disable/Anonymize; unverified in a browser), B-270 (moving a client between groups is two client requests with a best-effort rollback).
- **B-024, raised from "the report says it runs nothing":** `api/src/db/migrate.js`, behind `npm run migrate` in `api/package.json`, runs **every** migration in order, including the apply-once backfills `023` and `027`. That contradicts `CLAUDE.md` ("applied by hand — nothing in the running app applies them") and is one command away from re-running a backfill on the real database. Decide: delete the script, or make it refuse.
**Root cause:** each row kept the "Minor/Low" grade of the review round that raised it; no later pass re-graded them by effect.

### F3 — 91 `Verified how` commands no longer run as written
**Type:** broken evidence · **Severity:** medium (a row's state is worth its command, per the file's own rule) · **Location:** rows flagged `CMD` in the appendix.

**Root cause:** two moves of code, not drift row by row. `security-c8-csp-script-src` moved every page's script from the `.html` file to `js/pages/<page>.js`, so a command that greps `portfolio.html`, `master-clients.html`, `admin.html`, `team.html` … for a method now finds nothing, or finds the template only; and the handbook cycle moved `TEST_CASES.md` under `handbook/restricted/`. The rest are line numbers shifted by later edits of the same file. The appendix gives the current location of each; the closeout cycle rewrites the cell with it and today's date.

### F4 — 6 duplicate rows
**Type:** duplication · **Severity:** low · **Location:** `docs/BACKLOG.md`.

B-064 → B-056 (the same line citation), B-144 → B-030 (global listeners per picker, extended to project-config), B-291 → B-304 (no focus trap in the POT drawer), B-316 → B-082 (`findRate` vs whitespace collapse), B-356 → B-355 (reads joining an open save), B-577 → B-582 (private Rome-day helpers).
**Root cause:** rows were appended per cycle without a search for an existing row on the same construct.

### F5 — 30 rows are decisions, not defects
**Type:** pending decision · **Severity:** varies · **Location:** appendix lines marked `DECIDE`.

The ones that block work: **B-319 and B-320** (the reforecast carry; they block the whole reforecast cycle, N1), **B-024** (F2), **B-496** (the rate limit, tied to the production topology), **B-497** (CSP `unsafe-eval`, tied to the Vue build-step evaluation). The others are product choices to settle one at a time, as the old cycle 14 intended: B-093, B-235, B-262, B-293, B-294, B-298, B-305, B-327, B-338, B-363, B-377, B-379, B-408, B-438, B-462, B-465, B-466, B-468, B-487, B-492, B-522, B-543, B-545, B-574, B-578, B-023 (part 1).

### F6 — 29 rows cannot be settled without a browser, the database or a reading
**Type:** unverifiable · **Severity:** mostly low · **Location:** appendix lines marked `UNVERIFIABLE`.

Two matter: B-560 (P1, above) and B-548 (P2: roles with no saved rate priced on open; needs a count of `task_roles.rate_override IS NULL` on the main database). Twelve rows are suggested for dropping because they are cosmetic, about performance at sizes that do not occur, or about process nits whose source reports would have to be re-read: B-021, B-026, B-027, B-028, B-032, B-055, B-079, B-119, B-126, B-206, B-467, B-469.

### F7 — the November cycle briefs no longer match the backlog
**Type:** stale plan · **Severity:** medium · **Location:** `docs/superpowers/briefs/2026-11-10-backlog-c04…c14-*.md`, `…-backlog-cycles-index.md`.

The nine unrun briefs (cycles 4, 6–13) cite about 200 rows; 128 open rows sit in no brief at all, among them every row raised after 2026-11-10 (the save contract, security, pipeline reporting, assistant tuning and Smartsheet follow-ups). **Root cause:** the index was a one-time grouping; new rows went to `docs/BACKLOG.md` but nothing assigned them to a cycle.

**Proposed replacement** (every surviving row in exactly one group; priorities first, then the old cycle themes re-cut by area):

| Group | Rows | IDs | Of which decide | Of which unverifiable |
|---|---|---|---|---|
| S1 Security and privacy | 9 | B-024, B-444, B-489, B-490, B-496, B-505, B-510, B-556, B-560 | B-024, B-496 | B-560 |
| S2 Double submit, races and data integrity | 17 | B-125, B-270, B-276, B-279, B-302, B-303, B-328, B-329, B-343, B-352, B-364, B-367, B-384, B-394, B-532, B-533, B-565 | — | B-367 |
| N1 Reforecast engine (was cycle 4) | 17 | B-082, B-084, B-152, B-239, B-313, B-314, B-315, B-317, B-318, B-319, B-320, B-321, B-323, B-324, B-325, B-326, B-487 | B-319, B-320, B-487 | — |
| N2 Reporting and pipeline numbers | 10 | B-013, B-031, B-049, B-050, B-180, B-235, B-287, B-288, B-548, B-578 | B-235, B-578 | B-049, B-548 |
| A1 Team assistant correctness | 8 | B-566, B-567, B-568, B-570, B-572, B-574, B-575, B-576 | B-574 | B-570 |
| P1 Planning follow-ups | 5 | B-245, B-246, B-248, B-249, B-250 | — | — |
| U1 Accessibility and focus (was cycle 9) | 13 | B-040, B-243, B-304, B-305, B-309, B-335, B-347, B-351, B-368, B-386, B-388, B-390, B-518 | B-305 | B-309 |
| U2 CSS, tokens and badges (was cycle 12) | 20 | B-038, B-053, B-104, B-113, B-121, B-139, B-142, B-143, B-173, B-265, B-266, B-307, B-308, B-346, B-359, B-376, B-379, B-380, B-381, B-408 | B-379, B-408 | B-139 |
| U3 Master Data pages | 30 | B-181, B-203, B-263, B-264, B-268, B-271, B-272, B-273, B-274, B-277, B-278, B-283, B-285, B-289, B-290, B-294, B-296, B-300, B-301, B-306, B-311, B-312, B-327, B-330, B-331, B-332, B-333, B-344, B-442, B-527 | B-294, B-327 | B-203, B-278 |
| U4 Admin, team, profile and auth pages | 41 | B-337, B-338, B-339, B-340, B-341, B-342, B-363, B-365, B-366, B-370, B-371, B-372, B-373, B-374, B-377, B-383, B-385, B-387, B-393, B-395, B-402, B-405, B-426, B-430, B-431, B-435, B-440, B-445, B-446, B-447, B-491, B-493, B-502, B-511, B-512, B-516, B-504, B-529, B-530, B-531, B-564 | B-338, B-363, B-377 | B-374, B-395, B-405, B-435 |
| U5 Portfolio, program and project-config | 19 | B-014, B-068, B-069, B-078, B-094, B-145, B-247, B-252, B-253, B-254, B-255, B-256, B-257, B-258, B-259, B-260, B-261, B-262, B-438 | B-262, B-438 | B-145 |
| U6 Cost grid, pipeline board and save services | 33 | B-033, B-036, B-037, B-041, B-093, B-095, B-134, B-184, B-200, B-293, B-298, B-299, B-437, B-439, B-528, B-537, B-539, B-540, B-541, B-542, B-543, B-545, B-546, B-547, B-549, B-550, B-552, B-553, B-554, B-557, B-558, B-559, B-582 | B-093, B-293, B-298, B-543, B-545 | B-036, B-184, B-540, B-552, B-559 |
| U7 Shared libraries (nav, api, core, controls, money, dates, handbook) | 31 | B-015, B-023, B-025, B-030, B-054, B-098, B-103, B-198, B-219, B-221, B-322, B-348, B-350, B-355, B-357, B-358, B-378, B-392, B-399, B-436, B-452, B-458, B-462, B-488, B-497, B-506, B-515, B-534, B-536, B-538, B-583 | B-462, B-497 | B-583 |
| H1 Process, documents and guards (was cycle 13) | 47 | B-008, B-009, B-056, B-057, B-058, B-059, B-065, B-127, B-199, B-211, B-310, B-336, B-362, B-382, B-413, B-453, B-454, B-455, B-459, B-460, B-461, B-463, B-464, B-465, B-466, B-468, B-470, B-471, B-472, B-473, B-474, B-475, B-492, B-494, B-495, B-508, B-514, B-517, B-520, B-521, B-522, B-523, B-524, B-525, B-526, B-535, B-544 | B-465, B-466, B-468, B-492, B-522 | — |
| H2 Test hygiene | 20 | B-011, B-034, B-035, B-039, B-052, B-172, B-231, B-269, B-427, B-428, B-429, B-434, B-451, B-501, B-503, B-507, B-513, B-519, B-551, B-555 | — | B-427, B-428 |
| Merge into their duplicate (closeout cycle) | 6 | B-064, B-144, B-291, B-316, B-356, B-577 | — | — |
| Suggested drops (user decides in the closeout cycle) | 12 | B-021, B-026, B-027, B-028, B-032, B-055, B-079, B-119, B-126, B-206, B-467, B-469 | — | B-021, B-026, B-027, B-079, B-119, B-206, B-469 |

Suggested order: S1, S2, then the B-319/B-320 decision and N1, N2, A1, P1; then U1–U7 and H1–H2 as capacity allows. The closeout cycle (applying F1, F3, F4 and the user's drop decisions to `docs/BACKLOG.md`, and writing the new index in place of the November one) comes before all of them and is no-code. The privacy-and-purpose cycle of the Team assistant (queued before this audit) is not a backlog row and keeps its own place next to S1.

## Ruled out

- The 279 rows reconfirmed open are not findings of this audit: their defect is unchanged at `eed7c68a`, with the current location in the appendix.
- No row is malformed; the 6 rows whose `What` cell contains `||` parse correctly once the `State` cell is the anchor.

## Out of scope / roadmap notes

- **`docs/BACKLOG.md` documents itself wrongly in four open rows** (B-057, B-058, B-059, and B-064's citation): the closeout cycle edits that file anyway and can fix them there.
- **Doc-only rows the closeout cycle could fix at no cost:** B-336 (`docs/pages/config.md` heading about a modal that no longer exists), B-362 (PRD §9 still titled "Settings"), B-382 (counts in prose in `docs/pages/team.md`), B-454 (bare `TEST_CASES.md` citations), B-475 (`handbook/public/manual.md` says viewers cannot upload actuals — user-facing), B-544 (`docs/api/lib.md` still cites the removed structure `PUT`).
- **B-555 explains the cleanup line `✗ DELETE /api/pipeline-years/<id> → 409`** seen in both `scripts/run-tests.sh` runs of `md-phasing-removal`: `test-api.js` uses year 2093 for both SV-40's `hidYear` and PYP's `TEST_YEAR_D`.
- **B-200 has a sibling found in `md-phasing-removal`:** a versioned ES-module import (`js/lib/pipeline-clients.js` importing `./master-pipelines.js?v=N`) is outside what `js/lib/foundations-guard.test.js` and the other `?v=` guards check; a guard over import specifiers would cover both.
- The `Triage coverage` derivation of `docs/BACKLOG.md` still runs October only (B-057/B-058); this audit covered every open row regardless.

## Appendix — one line per open row

`ID | outcome | priority | evidence at eed7c68a | note` (priority — for closed and obsolete rows).

| ID | Outcome | Priority | Evidence | Note |
|---|---|---|---|---|
| B-008 | OPEN | P4 | grep "more specific one wins" sync-docs SKILL.md line 42 unchanged; cg-controls row (line 34) still a split named row | process doc |
| B-009 | OPEN | P4 | scripts/claude-md-guard.test.js lines 246, 276 still `{3,120}` | guard limit |
| B-011 | OPEN | P4 | test-api.js TNA-01 (line ~5983) asserts only a code without actuals → [] ; no admin-with-actuals check | CMD-BROKEN (was unverified) |
| B-013 | OPEN | P2 | js/lib/portfolio-calc.js line 259 commonCurrency still present; mixed-currency program totals | currency cycle |
| B-014 | OPEN | P4 | portfolio.html lines 133-134 formatMoney(pinnedSummary.*[ym]) unguarded; money.js line 40 formats non-finite as 0 → "€ 0" not "—" | cosmetic |
| B-015 | OPEN | P4 | js/core.js line 145 `.nav-main-tab` query still there (dead) \| |  |
| B-021 | UNVERIFIABLE | P4 | judgement doc gap (object shapes); needs a read of docs/js/lib.md + docs/prd/planning.md | suggest drop |
| B-023 | OPEN | P4 | js/lib/test-cases-parse.js comments stripped before split (line ~45, documented as deliberate), readAuto vitest/api only (line 38), help.html line 122 v-html fc(c.id) | part 1 DECIDE (deliberate) |
| B-024 | DECIDE | P1 | api/src/db/migrate.js runs EVERY migration in order (incl. apply-once 023/027), `npm run migrate` in api/package.json line 9 — the row's "runs nothing" is false; a real footgun vs CLAUDE.md "applied by hand" | SEV up; remove script? |
| B-025 | OPEN | P4 | handbook/restricted/ARCHITECTURE.md line 1517+ still lists migration files (31 `.sql` mentions), duplicate of docs/db/migrations.md | doc dup |
| B-026 | UNVERIFIABLE | P4 | process nits; needs re-reading the 2026-10-12 report against current finish-cycle.md | suggest drop |
| B-027 | UNVERIFIABLE | P4 | process nits round 4; needs report re-read | suggest drop |
| B-028 | OPEN | P4 | partly settled 2026-11-10 (M4 done); M1-M3, M5-M6 test/cmd nits remain | suggest drop or cycle 13 |
| B-030 | OPEN | P4 | js/cg-controls.js lines 80-83 four global listeners per instance; lines 410-411 Home/End preventDefault in onListKey | third part closed |
| B-031 | OPEN | P3 | js/lib/pipeline-calc.js line 132 ptcText has no "from <cur>" sub-line; only fee gets `from` (line 139) \| |  |
| B-032 | OPEN | P4 | perf shape, still (pipeline.html cardAmount recompute) | suggest drop |
| B-033 | OPEN | P4 | js/lib/pipeline-calc.js pbAggregate (line 152) and pbSearchSuggestions (line 212) still separate from pbComputeColumnTotals (36) / pbCardMatchesFilters (58) \| |  |
| B-034 | OPEN | P4 | js/lib/pipeline-calc.test.js line 275 asserts only no Infinity/NaN \| |  |
| B-035 | OPEN | P4 | test-api.js lines 1143/1145 two checks labelled PY-13 (setup + check) | test hygiene |
| B-036 | UNVERIFIABLE | P4 | needs browser (Filters sheet on rotation) \| |  |
| B-037 | OPEN | P4 | js/lib/pipeline-calc.js lines 225, 245 filter the literal name 'Unassigned' \| |  |
| B-038 | OPEN | P4 | css/pipeline.css lines 308, 310, 325 z-index 10/20/1040 literals | CSS cycle; token choice = DECIDE |
| B-039 | OPEN | P4 | test-api.js POT-08..11 block (from line 3085): no Canceled assertion | test gap |
| B-040 | OPEN | P4 | pipeline.html lines 284-286 role=tab, no aria-controls pairing (1 aria-controls in file) | a11y |
| B-041 | OPEN | P4 | js/lib/pipeline-calc.js line 256 regex still accepts `2026-0501`; pbComputePotPercentages (line 104) only bridged, no caller \| |  |
| B-049 | UNVERIFIABLE | P2 | program burndown shape; needs reading computeBurndownPoints against the chart | numbers |
| B-050 | OPEN | P4 | js/lib/program-calc.js needsAttention flagged vsTime ?? -1 sentinel (line ~133) can equal a real -1 | sort only |
| B-052 | OPEN | P4 | js/nav.js line 241 navWireGroups, css/style.css lines 293-294 z-index 1050 literal \| |  |
| B-053 | OPEN | P4 | css/portfolio.css lines 251-254 `.pf-list-actions` still `overflow: hidden` \| |  |
| B-054 | OPEN | P4 | js/lib/test-cases-parse.js line 24 lookbehind; js/pages/help.js line 88 dotClass \| |  |
| B-055 | OPEN | P4 | harmless (scrim @click, spinner flash) | suggest drop |
| B-056 | OPEN | P4 | scripts/claude-md-guard.test.js line 207 bare existsSync (row cites 158) | CMD-BROKEN (line moved) |
| B-057 | OPEN | P4 | docs/BACKLOG.md line 36 fence still carries a literal `\n` | fix inside the closeout cycle (it edits BACKLOG.md) |
| B-058 | OPEN | P4 | docs/BACKLOG.md line 36 still globs `2026-10-*.md` | same |
| B-059 | OPEN | P4 | grep -c "real top-level directory" docs/BACKLOG.md → 2 (rule 2 + this row) | same |
| B-060 | CLOSED | — | grep -n "three bundling\|23 items" docs/BACKLOG.md → only the row itself; the correction paragraph is gone \| |  |
| B-061 | CLOSED | — | grep -n "now states a number" docs/BACKLOG.md → only the row itself; paragraph gone \| |  |
| B-064 | OPEN | P4 | B-056 still cites line 158, the call is now line 207 | DUP(B-056) → merge |
| B-065 | OPEN | P4 | .claude/commands/finish-cycle.md line 282 step 2b: still no branch for rows written earlier in the cycle | process |
| B-068 | OPEN | P4 | portfolio.html line 773 roleSubRows(...) template-called; js/pages/portfolio.js line 896 | perf; row path should add js/pages/portfolio.js |
| B-069 | OPEN | P4 | js/lib/project-report-calc.js line 82 roleSubtitle still a full filter per call | perf |
| B-078 | OPEN | P4 | findRate applied by hand in js/pages/portfolio.js lines 363, 486, 704, 917 (not portfolio.html any more) | CMD-BROKEN (page script moved to js/pages/portfolio.js) |
| B-079 | UNVERIFIABLE | P4 | markup now in portfolio.html, not re-read | suggest drop |
| B-082 | OPEN | P2 | js/core.js line 192 billableData norm collapses whitespace; findRate/summaryByTask compare lower-case only | numbers (rare data) |
| B-084 | OPEN | P2 | js/lib/portfolio-calc.js line 93 filteredTask cfg.tasks.find by lower-case name | numbers (duplicate task names) |
| B-093 | DECIDE | P3 | js/core.js line 278 headerBadge returns '' for an unmapped value (Draft) | design: muted DRAFT pill or nothing |
| B-094 | OPEN | P4 | js/core.js line 278 same: unknown status → '' \| |  |
| B-095 | OPEN | P4 | js/pages/costgrid.js line 129 headerStageDotColor builds var(--pipeline-…) by hand | CMD-BROKEN (moved out of costgrid.html) |
| B-098 | OPEN | P4 | js/lib/icons.js lines 23/42 chevronLeft + 'chevron-left', 29/41 gear + configure duplicates \| |  |
| B-103 | OPEN | P4 | grep -rn "iconSvg(" js/*.js js/pages/*.js *.html (no tests) → none; js/nav.js line 50 navIcon rebuilds the wrapper \| |  |
| B-104 | OPEN | P4 | css/tokens.css line 125 `--status-completed-soft-text: #0b1840` literal \| |  |
| B-113 | OPEN | P4 | --kpi-purple now used by css/pipeline-reporting.css lines 55, 854, 859; green/teal/red still only defined | row text stale (purple has consumers) |
| B-119 | UNVERIFIABLE | P4 | not reproduced at 375px 2026-10-20; needs browser | suggest drop |
| B-120 | OBSOLETE | — | js/lib/page-head-guard.test.js: the `[...css.matchAll(...)][0][1]` index is no longer at line 307; CTA test now in the describe at line 337 (no [0][1] found) | verify once more in closeout |
| B-121 | OPEN | P4 | _db-reset.html lines 30-31, 40-41 `font-weight: 700`/`.875rem`, line 127 inline style \| |  |
| B-123 | CLOSED | — | docs/superpowers/PROCESS.md guard table row (line ~105) now reads "una Spec o un Piano datato dal 2026-10-12 …"; the "o un Piano senza Spec" wording is gone \| |  |
| B-125 | OPEN | P4 | js/pages/pipeline.js lines 492, 508 setTimeout(PB_PROPOSAL_FALLBACK_MS) still re-enable | CMD-BROKEN (moved to js/pages/pipeline.js); browser to reproduce |
| B-126 | OPEN | P4 | js/lib/costgrid-calc.js line 6 cgIsTaskAssigned linear `some` | perf negligible, suggest drop |
| B-127 | OPEN | P4 | scripts/lib/extract-source.mjs lines 3-13 raw brace count, no `)` check \| |  |
| B-134 | OPEN | P4 | js/lib/cg-controls-calc.js lines 13, 17, 21 isYm/isIso/daysInMonth; js/costgrid.js line 67 toYYYYMM lambda \| |  |
| B-139 | UNVERIFIABLE | P4 | css/costgrid.css line 817 still 92px; needs shoot.mjs --eval measurement | CMD-BROKEN (line 859 → 817) |
| B-142 | OPEN | P4 | css/controls.css lines 3-6 still say popovers are Teleported to <body> \| |  |
| B-143 | OPEN | P4 | css/controls.css lines 221-223 272/252px duplicate cgPopWidth by hand \| |  |
| B-144 | OPEN | P4 | js/cg-controls.js lines 163, 179 _cgInlineKeys window capture listener per picker | DUP(B-030) → merge |
| B-145 | UNVERIFIABLE | P4 | needs browser (Esc inside portfolio Period dropdown) \| |  |
| B-152 | OPEN | P2 | js/lib/config-form-calc.js line 58 comment: outside part counted only for tasks without a valid monthlyDistribution | numbers |
| B-172 | OPEN | P4 | test-api.js PUT /api/projects/:id/tasks calls (lines 2773, 2971, 2974) are array bodies; no `{ tasks }` object without period found | test gap |
| B-173 | OPEN | P4 | css/style.css line 562 and css/pipeline.css line 168 both declare .pb-col-body | CMD line moved |
| B-180 | OPEN | P3 | master-pipelines.html lines 401, 414, 543 still gate on pot_total > 0 | CMD line moved |
| B-181 | OPEN | P4 | master-pipelines.html line 935 stage pill builds var(--pipeline-…) by hand (drawer) | CMD line moved |
| B-184 | UNVERIFIABLE | P4 | needs the SQL count on main DB (no stack access in this audit) | was 0 rows on 2026-10 |
| B-198 | OPEN | P4 | js/lib/money.js line 17 new Intl.NumberFormat per currencyInfo call | perf |
| B-199 | OPEN | P4 | js/lib/money-guard.test.js line 54 `<input[^>]*>` regex | CMD line moved (60 → 54) |
| B-200 | OPEN | P4 | js/lib/costgrid-calc.js line 1 imports './money.js?v=8' (pages all ?v=8) — versioned ES import, same hazard class as pipeline-clients.js in md-phasing-removal | P4, consider a guard |
| B-203 | UNVERIFIABLE | P4 | amountText now js/pages/master-roles.js line 254; cosmetic, needs browser | CMD-BROKEN |
| B-206 | UNVERIFIABLE | P4 | grouped cosmetic/test items | suggest drop |
| B-211 | OPEN | P4 | test-api.js ensureTestCurrencies at lines 2667, 8443; "RC-05 skipped" line 2703 | CMD lines moved |
| B-219 | OPEN | P4 | js/lib/money.js lines 76, 96 separators() rebuilt per call, no cache | perf |
| B-221 | OPEN | P4 | js/lib/money.js line 73 fallback to 3, untested \| |  |
| B-224 | OBSOLETE | — | api/src/routes/cost-grids.js: no structure PUT, grep -c "taskLabel(tk)" → 0; the save moved to api/src/services/cost-grid-save.js (save contract) | re-raise only if wanted |
| B-231 | OPEN | P4 | test-api.js lines 6954/6956 "New version is a full copy" comment still above testRateIsCustom | CMD lines moved |
| B-235 | DECIDE | P3 | api/src/routes/pots.js line 206 scopeFilter on client_id/client_group_id only; special POTs never count a proposal | design: how special POTs count |
| B-239 | OPEN | P4 | js/lib/config-form-calc.js line 230 splitState in-range sum and `<= 0.5` \| |  |
| B-243 | OPEN | P4 | project-config.html line 165 role="button" on `<tr class="pc-task-row">` | a11y, screen reader to confirm |
| B-245 | OPEN | P3 | api/src/lib/planning-model.js line 117 childKey `${projLabel}::${task.name}` (no owner) | planning follow-up |
| B-246 | OPEN | P3 | planning.html lines 164, 185 Clear → js/pages/planning.js line 481 resetProjectFilters = new Set() (= Select all) | planning follow-up; CMD lines moved |
| B-247 | OPEN | P4 | portfolio.html line 104 native `<select class="form-select form-select-sm" v-model="portfolioSort">` \| |  |
| B-248 | OPEN | P4 | js/pages/planning.js line 711 period part unconditional in cardHeadLabel | CMD moved |
| B-249 | OPEN | P4 | js/pages/planning.js lines 848-849 isPhone set by matchMedia; no watcher resets periodMenuOpen/legendOpen \| |  |
| B-250 | OPEN | P4 | planning.html lines 94, 416 pl-sheet-close v-else buttons \| |  |
| B-251 | CLOSED | — | grep -c "rest.indexOf(' \| ')" portfolio.html js/pages/portfolio.js → 0 and 0; no split on ' \| ' left in js/pages/portfolio.js | confirm in closeout |
| B-252 | OPEN | P4 | js/pages/portfolio.js line 605 areaTaskColumns per area | perf |
| B-253 | OPEN | P4 | portfolio.html line 789 :entries="blockEntries(it.blockKey)" | perf |
| B-254 | OPEN | P4 | js/pages/portfolio.js lines 76, 868, 975 the reset rule three times \| |  |
| B-255 | OPEN | P4 | js/pages/portfolio.js lines 49, 1067 two monthLabelLong \| |  |
| B-256 | OPEN | P4 | portfolio.html line 712 `:is="it.blockKey ? 'button' : 'div'"` \| |  |
| B-257 | OPEN | P4 | js/pages/portfolio.js line 809 entriesState[key] assigned during render \| |  |
| B-258 | OPEN | P4 | js/lib/project-report-calc.js line 240 areaEntryClaims still a forwarder \| |  |
| B-259 | OPEN | P4 | js/pages/portfolio.js line 54 whoText; js/lib/report-entries.js line 42 whoOf \| |  |
| B-260 | OPEN | P4 | js/lib/project-report-calc.js line 89 groupSubtitle exported + bridged (line 287), no production caller \| |  |
| B-261 | OPEN | P4 | portfolio.html line 729 area-task row copies the row markup | CMD line moved |
| B-262 | DECIDE | P3 | structural: flat string-keyed entriesState registry; js/pages/portfolio.js still builds 'area:' + keys (2 hits) | design change = own cycle |
| B-263 | OPEN | P4 | master-clients.html line 253 empty `<nav class="md-subnav">` | CMD line moved |
| B-264 | OPEN | P4 | js/lib/md-subnav.js line 45 escHtml duplicates esc() | CMD line moved |
| B-265 | OPEN | P4 | css/style.css lines 158, 185 | CMD lines moved |
| B-266 | OPEN | P4 | css/style.css line 216 .md-subnav-select-group copies .md-subnav-group | CMD line moved |
| B-268 | OPEN | P4 | js/pages/master-clients.js lines 98, 393 breadcrumb Master Data → /master-clients.html | CMD-BROKEN (moved to js/pages) |
| B-269 | OPEN | P4 | js/lib/md-subnav.test.js "does not stack listeners" counts no listeners |  |
| B-270 | OPEN | P1 | js/lib/master-clients.js line 102 moveClient = two client requests with best-effort rollback | data integrity; server-side move would close it |
| B-271 | OPEN | P4 | js/pages/master-clients.js line 465 resetRcRow clears texts only; hidden overrides (lines 547-549) kept | CMD-BROKEN |
| B-272 | OPEN | P4 | master-clients.html line 356 ref="ceName" desktop input only | CMD line moved |
| B-273 | OPEN | P4 | master-clients.html line 407 cg-mobile duplicate markup | CMD line moved |
| B-274 | OPEN | P4 | js/pages/master-clients.js line 72 rcCustomRowCount re-parses per keystroke | perf |
| B-275 | CLOSED | — | api/src/routes/config.js lines 469-473: POST /ratecards locks the client row and returns the existing card (concurrent opens converge); js/pages/master-clients.js line 512 POST is find-or-create | the "POST on open" part is by design now |
| B-276 | OPEN | P4 | js/pages/master-clients.js line 156 reloadGroups in finally | CMD-BROKEN |
| B-277 | OPEN | P4 | js/pages/master-clients.js line 175-177 countLabel counts all clients of the group (ignores search) \| |  |
| B-278 | UNVERIFIABLE | P4 | js/pages/master-clients.js lines 109, 433 applyUrl; failure path needs reading the created() error branch | CMD-BROKEN |
| B-279 | OPEN | P4 | js/pages/master-clients.js line 223 clients.push(client) then groupId mutation \| |  |
| B-283 | OPEN | P4 | js/pages/master-pipelines.js lines 642, 657 pipelineSummary = [] on failure, no message | CMD-BROKEN |
| B-285 | OPEN | P4 | js/pages/master-pipelines.js lines 202, 268 Api.pots.list() unfiltered for counts | perf |
| B-287 | OPEN | P4 | js/lib/master-pipelines.js line 41 achievement Math.round | CMD line moved |
| B-288 | OPEN | P2 | js/pages/master-pipelines.js line 113 outsideCommitted from two independent loads; double count client+group POT | numbers |
| B-289 | OPEN | P4 | js/pages/master-pipelines.js lines 18, 196, 288 potHistory declared/deleted/reset, never written | CMD-BROKEN |
| B-290 | OPEN | P4 | master-pipelines.html line 763 row @click go() with inner buttons also calling go() \| |  |
| B-291 | OPEN | P4 | master-pipelines.html line 845 drawer, no focus trap (grep -c "inert\|focus trap" → 0) | DUP(B-304) → merge |
| B-293 | DECIDE | P3 | api/src/routes/cost-grids.js line 599 publish COALESCE(pipeline_year, …) keeps a deactivated year | design: refuse or reassign |
| B-294 | DECIDE | P4 | js/lib/pipeline-year.js line 10 resolvePipelineYear; admin may keep a closed year (matches spec §3.2) | accept as design? |
| B-296 | OPEN | P4 | 2000–2100 in api/src/routes/pipeline-years.js, api/src/lib/pipeline-year.js, js/lib/master-pipelines.js, js/pages/master-pipelines.js \| |  |
| B-298 | DECIDE | P3 | js/pages/costgrid.js line 1135 cgCloneGrid(this.cgId, this.verId) without year; js/costgrid.js line 1042 accepts `year` | design: Clone year |
| B-299 | OPEN | P4 | js/pages/pipeline.js: expression written twice (grep -c → 2) | CMD-BROKEN (moved) |
| B-300 | OPEN | P4 | js/pages/master-roles.js line 390 formatMoney with symbol after blur | CMD-BROKEN |
| B-301 | OPEN | P4 | js/pages/master-roles.js line 304 e.detail > 1 only in onScrimClick | CMD-BROKEN |
| B-302 | OPEN | P4 | js/pages/master-pipelines.js lines 225-227 applyState closes the form without a loading check \| |  |
| B-303 | OPEN | P1 | master-pipelines.html line 1017 @keydown.enter="savePot"; savePot (js/pages/master-pipelines.js) no loading guard found | duplicate request (double submit) |
| B-304 | OPEN | P4 | no focus trap / inert in master-pipelines.html or its script \| |  |
| B-305 | DECIDE | P4 | js/pages/master-pipelines.js line 546 focuses potfAmount (Spec §3 chose it) | design |
| B-306 | OPEN | P4 | js/pages/master-pipelines.js lines 52, 677 drawerLabel / editFromDrawer \| |  |
| B-307 | OPEN | P4 | master-pipelines.html line 149 page-wide .cg-pop z-index override (the "Phasing filters" mention is stale: view removed) | row text update |
| B-308 | OPEN | P4 | css/controls.css line 68 .cg-pop at --z-fixed + 1 below drawers | root cause of B-307 |
| B-309 | UNVERIFIABLE | P4 | js/cg-controls.js line 291 Teleport to body; needs a screen reader \| |  |
| B-310 | OPEN | P4 | js/lib/master-data-guard.test.js pins the z-notification rule text (1 match) \| |  |
| B-311 | OPEN | P4 | grep -c ':disabled="potf.loading' master-pipelines.html → 2 \| |  |
| B-312 | OPEN | P4 | master-pipelines.html line 144 .mdp-drawer 100vh, no 100dvh | phone |
| B-313 | OPEN | P2 | js/lib/config-form-calc.js line 172 net / futureMonths.length (unchanged) | reforecast cycle 4 |
| B-314 | OPEN | P2 | js/lib/config-form-calc.js line 187 (unchanged) | cycle 4 |
| B-315 | OPEN | P2 | js/lib/config-form-calc.js line 152 consumed[norm(task.name)] (unchanged) | cycle 4 |
| B-316 | OPEN | P2 | js/core.js lines 173-177 findRate lower-case only vs reforecast whitespace collapse | DUP(B-082) → merge |
| B-317 | OPEN | P2 | js/lib/config-form-calc.js line 116 (unchanged) | cycle 4 |
| B-318 | OPEN | P4 | js/pages/project-config.js line 945 result.distError check still | CMD-BROKEN (moved) |
| B-319 | DECIDE | P2 | js/lib/config-form-calc.js line 122 carry moves hours and money separately (unchanged) | the pending B-319/B-320 decision |
| B-320 | DECIDE | P2 | js/lib/config-form-calc.js line 142 Math.max(0, soldHours - consumedHours) (unchanged) | same decision |
| B-321 | OPEN | P2 | js/lib/config-form-calc.js line 117 `+ hours;` unrounded (unchanged) | cycle 4 |
| B-322 | OPEN | P4 | handbook/restricted/TEST_CASES.md line 456 PC-46 states no assumed month | CMD-BROKEN (TEST_CASES.md moved to handbook/restricted/) |
| B-323 | OPEN | P4 | js/pages/project-config.js line 950 distTaskCount repeats the 100% check | CMD-BROKEN |
| B-324 | OPEN | P2 | js/lib/config-form-calc.js line 176 (unchanged) | cycle 4 |
| B-325 | OPEN | P2 | js/lib/config-form-calc.js line 179 per-month rounding, no remainder (unchanged) | cycle 4 |
| B-326 | OPEN | P2 | js/lib/config-form-calc.js line 99 (unchanged) | cycle 4 |
| B-327 | DECIDE | P4 | js/lib/master-currencies.js line 62 refuses `.85` | accept leading separator? |
| B-328 | OPEN | P4 | js/pages/master-currencies.js line 102 unconditional write after await | CMD-BROKEN |
| B-329 | OPEN | P4 | master-currencies.html line 445 scrim @click="closeConfirm" (double click) | double submit class |
| B-330 | OPEN | P4 | js/lib/master-currencies.js line 104 toFixed(4) \| |  |
| B-331 | OPEN | P4 | js/pages/master-currencies.js line 51 awaits Api.currencies.active() into window.__currencies | CMD-BROKEN |
| B-332 | OPEN | P4 | master-currencies.html line 72 page-local combobox (.mdc-combo-trigger) \| |  |
| B-333 | OPEN | P4 | js/lib/master-currencies.js line 97 list.length < 100 | perf |
| B-335 | OPEN | P4 | master-currencies.html lines 396, 446, 465 aria-modal without focus management | a11y |
| B-336 | OPEN | P4 | docs/pages/config.md line 32 "Rate-update confirmation modal (2026-09)" heading still | doc (fix in closeout cycle?) |
| B-337 | OPEN | P4 | profile-jobs.html line 284 time-only next/last run | CMD line moved |
| B-338 | DECIDE | P4 | grep -c "numeric" js/lib/timesheets-list.js → 0 (text sort, pinned by test) | choose sort |
| B-339 | OPEN | P4 | timesheets.html line 200, profile-jobs.html line 230 duplicated media query \| |  |
| B-340 | OPEN | P4 | js/pages/profile-jobs.js line 79 pillKind re-implements jobStatusClass | CMD-BROKEN |
| B-341 | OPEN | P4 | timesheets.html line 153 .ts-reset hidden on phone \| |  |
| B-342 | OPEN | P4 | timesheets.html lines 378-379 formatMoney(…, modal.currency \|\| 'EUR') default | CMD line moved |
| B-343 | OPEN | P4 | js/pages/timesheets.js line 146 modal.rows = flat, no sequence check | CMD-BROKEN |
| B-344 | OPEN | P4 | master-currencies.html lines 18, 51 `ph-icon` selectors (dead) \| |  |
| B-346 | OPEN | P4 | costgrid.html line 750, pipeline.html line 502 toast-container z-index 9999 above --z-blocking | CMD lines moved |
| B-347 | OPEN | P4 | js/nav.js line 325 setCopy before unhide | a11y |
| B-348 | OPEN | P4 | js/nav.js line 330 inert applied once in show() \| |  |
| B-349 | OBSOLETE | — | grep -c "background: opts?.background" js/api.js → 0; the Api write methods went to apiSave (save contract) \| |  |
| B-350 | OPEN | P4 | js/api.js line 18 `let _pdShown` still \| |  |
| B-351 | OPEN | P4 | js/nav.js line 356 prevFocus.focus() without preventScroll | CMD line moved |
| B-352 | OPEN | P2 | js/nav.js line 332 inert blurs the focused field mid-save (save-on-blur on half-typed text) | data entry correctness |
| B-353 | OBSOLETE | — | grep cgAutoSave js/pages/costgrid.js → none; js/costgrid.js line 701 CG_AUTOSAVE_ENABLED = false (Save-only editor) \| |  |
| B-355 | OPEN | P4 | js/api.js line 37 counts reads while a save is open; background ignored on reads \| |  |
| B-356 | OPEN | P4 | js/api.js line 37 same | DUP(B-355) → merge |
| B-357 | OPEN | P4 | js/nav.js line 354 hidden set in the same tick | CMD line moved |
| B-358 | OPEN | P4 | js/core.js lines 315, 362 zIndex 1200 modals inert under the overlay \| |  |
| B-359 | OPEN | P4 | css/style.css line 789 body.pd-save-locked overflow hidden, no scrollbar compensation | CMD line moved |
| B-362 | OPEN | P4 | docs/prd/notifications.md line 5 "## 9. Settings" | doc (fix in closeout?) |
| B-363 | DECIDE | P3 | js/lib/user-admin-rules.js lines 36-41 primaryAction null for locked rows (no Resend for a pending sysadmin) | design |
| B-364 | OPEN | P4 | js/pages/admin.js lines 126, 324, 383 loadUsers replaces users mid-PATCH | CMD-BROKEN |
| B-365 | OPEN | P4 | admin.html line 514 empty-state text, no load-error flag | CMD line moved |
| B-366 | OPEN | P4 | js/pages/admin.js line 180 menu placement estimate | CMD-BROKEN |
| B-367 | UNVERIFIABLE | P1 | js/pages/admin.js lines 250-253 confirmDisable hides the modal then calls setStatus, no _loading guard; double-click reach needs a browser | double submit |
| B-368 | OPEN | P4 | js/pages/admin.js line 202 closeMenu(false) | a11y, CMD-BROKEN |
| B-370 | OPEN | P4 | js/lib/user-admin-rules.js lines 106, 131 rawName in search/sort \| |  |
| B-371 | OPEN | P4 | grep -c 'class="ua-mi"' admin.html → 2 \| |  |
| B-372 | OPEN | P4 | js/pages/admin.js line 191 onMenuKey | CMD-BROKEN |
| B-373 | OPEN | P4 | admin.html line 282 local .ph override \| |  |
| B-374 | UNVERIFIABLE | P4 | the busy-row binding is not in admin.html/js/pages/admin.js by that name; needs reading the row class binding \| |  |
| B-376 | OPEN | P3 | grep -c "pd-drawer" admin.html → 0; admin.html line 18 .ua-banner | planned shared-components follow-up |
| B-377 | DECIDE | P3 | grep -c "Undo" team.html → 0 (excluded by the user, pinned) | feature request: keep or drop |
| B-378 | OPEN | P3 | api/src/routes/resources.js lines 48, 68 aliases route returns no per-alias hours | feature (needs API fields) |
| B-379 | DECIDE | P3 | phone design of team.html (board 13aa-2), second cycle never run | feature: schedule or drop |
| B-380 | OPEN | P4 | css/team.css line 396 `.tm-um-table { display: block; overflow-x: auto; }` | CMD line moved |
| B-381 | OPEN | P4 | css/team.css line 367 `.tm-table thead { display: none; }` | CMD line moved |
| B-382 | OPEN | P4 | docs/pages/team.md lines 68, 70 counts in prose | doc (fix in closeout?) |
| B-383 | OPEN | P4 | team.html line 60 callout only when unmatched.length \| |  |
| B-384 | OPEN | P1 | js/pages/team.js lines 630-633 confirmDelete: no busy guard | double submit; CMD-BROKEN |
| B-385 | OPEN | P4 | js/pages/team.js line 417 resolvedThisSession++ before reload | CMD-BROKEN |
| B-386 | OPEN | P4 | grep -c "focusout" team.html js/pages/team.js → 0, 0 \| |  |
| B-387 | OPEN | P4 | js/pages/team.js line 148 topTopicIds re-sort | CMD-BROKEN |
| B-388 | OPEN | P4 | js/pages/team.js line 200 deleteOpener.focus | CMD-BROKEN |
| B-389 | CLOSED | — | js/pages/profile-jobs.js line 153 writes go through apiSave (overlay + errors); line 94 fetch is GET only per its comment line 90 \| |  |
| B-390 | OPEN | P4 | grep -c "_focustrap" attribute-lists.html js/pages/attribute-lists.js → 0 | a11y |
| B-391 | CLOSED | — | js/pages/attribute-lists.js line 135 reads via apiFetch, lines 246, 275 writes via apiSave; no bare fetch \| |  |
| B-392 | OPEN | P4 | js/combo-select.js line 22 window.filterComboOptions dependency (documented line 5) \| |  |
| B-393 | OPEN | P4 | grep -c "topicsLoaded\|topicsError" attribute-lists page → 0 \| |  |
| B-394 | OPEN | P4 | no request counter in the attribute-lists page (grep Seq → 0) | race |
| B-395 | UNVERIFIABLE | P4 | needs reading submitListForm/submitTopicForm/submitMerge \| |  |
| B-399 | OPEN | P4 | js/nav.js line 279 navRefreshAccount, no caller | CMD line moved |
| B-402 | OPEN | P4 | js/pages/profile.js line 14 day = formatDayText(String(ts).slice(0, 10)) — UTC day | CMD-BROKEN (moved) |
| B-405 | UNVERIFIABLE | P4 | js/pages/admin.js line 98 detailsValid / line 219 submit; lower-casing path needs reading | CMD-BROKEN |
| B-408 | DECIDE | P4 | css/profile.css line 120 phone .mp-avatar 40px (board 15ap-2 has none) | board conformance |
| B-413 | OPEN | P4 | .claude/commands/finish-cycle.md line 141 justification clause | process doc |
| B-426 | OPEN | P4 | api/src/middleware/auth.js line 21 }).catch(next) | CMD line moved |
| B-427 | UNVERIFIABLE | P4 | api/src/middleware/auth.test.js now 4 tests (was 2); whether a throwing 401/403 wrapper is covered needs reading \| |  |
| B-428 | UNVERIFIABLE | P4 | api/src/routes/auth.test.js now 6 tests (was 3); refund paths need reading | CMD-BROKEN (grep "test('" → 0) |
| B-429 | OPEN | P4 | test-api.js lines 5047-5048 two comments | CMD lines moved |
| B-430 | OPEN | P4 | api/src/middleware/auth.js lines 28-30 re-reads status, role, pwd — no email \| |  |
| B-431 | OPEN | P4 | api/src/routes/auth.js line 625 sessionClaims({ … }) built by hand (login/verify lines 265, 331 use sessionClaims(user)) | CMD line moved |
| B-433 | CLOSED | — | awk testMailFailures block in test-api.js → 16 "notifications" mentions (was 0) | confirm MAIL-02..04/07 in closeout |
| B-434 | OPEN | P4 | test-api.js line 7287 MAIL-08 status only \| |  |
| B-435 | UNVERIFIABLE | P4 | catch-all around send*() in several routes; a design judgement on which errors to let through | suggest DECIDE |
| B-436 | OPEN | P4 | scripts/test-branch.sh line 103: only the Mailpit port binds 127.0.0.1 | dev machine exposure |
| B-437 | OPEN | P4 | UUID regex copies in js/lib/costgrid-calc.js and js/lib/project-draft.js (js/api-sync.js no longer) | row path update |
| B-438 | DECIDE | P4 | api/src/routes/reporting.js lines 46, 100 tr.days * 8; no client caller of reporting.pipeline/portfolio | remove dead routes? |
| B-439 | OPEN | P4 | api/src/services/cost-grid-save.js line 222 rateIsCustom true with rateOverride null on the tk.roles[] shape | CMD-BROKEN (moved from cost-grids.js) |
| B-440 | OPEN | P4 | api/src/routes/config.js lines 532-533 knownIds case-sensitive after isUuid | CMD lines moved |
| B-442 | OPEN | P4 | js/pages/master-pipelines.js line 494 "… proposals" no singular | CMD-BROKEN |
| B-444 | OPEN | P1 | api/src/routes/notifications.js: no JWT exp check in the SSE heartbeat (no `exp` use) | security-adjacent |
| B-445 | OPEN | P4 | api/src/routes/notifications.js line 68 `if (checking) return` before any heartbeat write | CMD line moved |
| B-446 | OPEN | P4 | api/src/routes/notifications.js line 70 sessionRowError per connection per tick | perf |
| B-447 | OPEN | P4 | api/src/middleware/auth.js lines 30, 62 two reads of the users row \| |  |
| B-451 | OPEN | P4 | js/lib/handbook.js line 43 fenceBlocks (indented fences) \| |  |
| B-452 | OPEN | P4 | js/lib/handbook.js line 111 unknown-diagram check \| |  |
| B-453 | OPEN | P4 | scripts/handbook-guard.test.js toHaveLength(1) ×8 \| |  |
| B-454 | OPEN | P4 | bare `TEST_CASES.md` in docs/pages/{config,costgrid,planning,profile,project-config}.md and docs/api/profile-engine.md | doc (fix in closeout?) |
| B-455 | OPEN | P4 | scripts/nginx-serve.test.js line 26 ALWAYS_404, no `.MD` variant (grep -c → 0) \| |  |
| B-458 | OPEN | P4 | help.html line 116 :key="c.id" \| |  |
| B-459 | OPEN | P4 | scripts/handbook-guard.test.js line 60 posix.join; js/pages/help.js line 139 marked.parse with no base rewrite | CMD-BROKEN (help.html → js/pages/help.js) |
| B-460 | OPEN | P4 | scripts/handbook-guard.test.js lines 69-72 mentions() boundaries \| |  |
| B-461 | OPEN | P4 | scripts/handbook-guard.test.js line 60 \| |  |
| B-462 | DECIDE | P4 | js/lib/handbook.js line 6 accepts flowchart-elk; no layout-elk loaded | drop the type or load elk |
| B-463 | OPEN | P4 | scripts/classify-cycle.mjs line 56 JSDoc \| |  |
| B-464 | OPEN | P4 | scripts/classify-cycle.mjs line 95 same-basename heuristic \| |  |
| B-465 | DECIDE | P4 | scripts/site-export.mjs line 299 warns on untracked deletes (decision 7) | accept as design? |
| B-466 | DECIDE | P4 | scripts/site-export.mjs line 59 REGULAR_MODES only 100644 | refuse vs drop the bit |
| B-467 | OPEN | P4 | scripts/site-export.mjs line 142 full read | perf, suggest drop |
| B-468 | DECIDE | P4 | scripts/lib/site-export.mjs line 75 "Known limit" accepted in plan | accept as design → close? |
| B-469 | UNVERIFIABLE | P4 | needs a scoped /code-review of f924e51 | suggest drop |
| B-470 | OPEN | P4 | scripts/site-export.mjs lines 149-152 dirtyTrackedFiles bare catch \| |  |
| B-471 | OPEN | P4 | scripts/site-export.mjs lines 147-148 two JSDoc blocks stacked \| |  |
| B-472 | OPEN | P4 | scripts/site-export.mjs line 304 overwritten excludes plan.added \| |  |
| B-473 | OPEN | P4 | scripts/site-export.mjs line 319 refusal after a second copy | CMD text changed |
| B-474 | OPEN | P4 | grep -rc -i "staged\|no HEAD" scripts/site-export/ → 0 in every file \| |  |
| B-475 | OPEN | P3 | handbook/public/manual.md line 562 still says viewers cannot use the upload | manual is user-facing: fix in closeout? CMD line moved |
| B-487 | DECIDE | P3 | js/pages/project-config.js lines 197-198 sumWithinMonths; out-of-period keys stay stored | design: purge or keep |
| B-488 | OPEN | P4 | api/src/lib/dates.js lines 105, 209 two statements of the inverted-period rule \| |  |
| B-489 | OPEN | P1 | api/src/routes/auth.js line 542 awaits sendPasswordReset for an existing address → timing oracle | security (account enumeration) |
| B-490 | OPEN | P1 | api/src/routes/auth.js lines 556 (SELECT) and 583 (UPDATE) check and consume the reset token separately | security (token race) |
| B-491 | OPEN | P4 | api/src/routes/auth.js line 535 cooldown keeps the new hash after an SMTP refusal | CMD line moved |
| B-492 | DECIDE | P4 | js/pages/help.js line 11 loadMermaid (moved out of help.html); guard reads it with regexes/tokeniser | structural: simplify the loader or the guard |
| B-493 | OPEN | P4 | no MulterError/LIMIT_FILE_SIZE handling in api/src/index.js or api/src/routes/timesheets.js → 500 not 413 \| |  |
| B-494 | OPEN | P4 | scripts/lib/cdn-urls.mjs lines 20-21 \| |  |
| B-495 | OPEN | P4 | scripts/lib/js-code.mjs line 83 JS_TYPE \| |  |
| B-496 | DECIDE | P1 | grep -c "limit_req\|real_ip" nginx.conf → 0 | waits for the production topology |
| B-497 | DECIDE | P3 | nginx.conf: script-src 'unsafe-eval', style-src 'unsafe-inline' | tied to the Vue build-step evaluation |
| B-501 | OPEN | P4 | api/src/routes/cost-grids.js line 777 /:id/shares no UUID check; test-api.js line 1014 SEC-20 relies on it | fixing it needs a new SEC-20 trigger |
| B-502 | OPEN | P4 | api/src/routes/config.js line 140 POST /programs/:id/share: no isUuid in its first lines | CMD line moved |
| B-503 | OPEN | P4 | test-api.js line 1011 UV-08 `empty.status !== 400` | CMD line moved |
| B-505 | OPEN | P1 | js/lib/terms-html.js line 8 ALLOWED_URI_REGEXP `\/(?!\/)` admits `/\evil.com` | security (off-site link by a sysadmin) |
| B-506 | OPEN | P4 | api/src/index.js line 42 express.json() default 100 kB | CMD line moved |
| B-507 | OPEN | P4 | grep -c "x09" js/lib/terms-html.test.js → 0 | test gap |
| B-508 | OPEN | P4 | scripts/security-headers-guard.test.js line 401 HANDLER_IN_TAG regex scanners \| |  |
| B-510 | OPEN | P1 | api/src/routes/auth.js lines 39, 603 change-password limiter keyed user+address, no per-account ceiling | security (Important at its review) |
| B-511 | OPEN | P4 | grep -c 'changePasswordLimiter.reset' api/src/routes/auth.js → 0 \| |  |
| B-512 | OPEN | P4 | grep -c 'retryIn\|RATE_LIMITED' js/pages/profile.js → 0 \| |  |
| B-513 | OPEN | P4 | api/src/routes/auth.test.js change('cp2', CURRENT) → 1 | test speed |
| B-514 | OPEN | P4 | handbook/restricted/production-checklist.md restates limiter names (grep → 1) | doc |
| B-515 | OPEN | P4 | js/pages/reset-password.js passwordError(this.password, {}) → 1 \| |  |
| B-516 | OPEN | P4 | api/src/services/passwords.js `!== 'off'` and readFileSync(COMMON_FILE) → 1, 1 \| |  |
| B-517 | OPEN | P4 | scripts/password-policy-guard.test.js and test-api.js both parse common-passwords.txt \| |  |
| B-518 | OPEN | P4 | activate.html, reset-password.html role="alert" on the rule error (1, 1) | a11y |
| B-519 | OPEN | P4 | api/src/create-admin.js firstName = 'Admin' → 1 \| |  |
| B-520 | OPEN | P4 | .claude/commands/finish-cycle.md: security-reviewed-sha now 3 mentions; Gate 3's foreground rerun still sets none | process; row count stale |
| B-521 | OPEN | P4 | finish-cycle.md `^2\. If it passes, run` → 1 | process |
| B-522 | DECIDE | P4 | finish-cycle.md: the only exit of a high advisory is fix-and-re-enter (grep → 1) | process: add an accept-as-follow-up exit? |
| B-523 | OPEN | P4 | finish-cycle.md npm audit → 2 (Gate 1 only) | process |
| B-524 | OPEN | P4 | scripts/security-scope.test.js header claim (grep → 1) \| |  |
| B-504 | OPEN | P4 | js/pages/project-config.js lines 450, 647, 671 '/portfolio.html?projectId=' + this.project.id unencoded | CMD-BROKEN (moved) |
| B-525 | OPEN | P4 | .claude/commands/finish-cycle.md line 73 | process |
| B-526 | OPEN | P4 | docs/superpowers/PROCESS.md line 217 "Gira una volta per ciclo" | process |
| B-527 | OPEN | P4 | grep -c "res.status === 404" js/pages/master-clients.js → 0 \| |  |
| B-528 | OPEN | P4 | api/src/services/versioned-write.js line 24 isPool heuristic | CMD line moved |
| B-529 | OPEN | P4 | api/src/routes/config.js line 410 one versionedWrite per card | perf; CMD line moved |
| B-530 | OPEN | P4 | api/src/routes/config.js line 265 local badRequest | save series done; reuse question |
| B-531 | OPEN | P4 | api/src/routes/config.js line 512 bare-array body accepted | CMD line moved |
| B-532 | OPEN | P4 | api/src/routes/config.js line 397 card set read before the role lock | race; CMD line moved |
| B-533 | OPEN | P4 | master-roles.html line 578 Reload now offered (del.reloadable); line 582 Delete still enabled after STALE | partly done |
| B-534 | OPEN | P4 | js/api.js line 89 res.text() outside try \| |  |
| B-535 | OPEN | P4 | finish-cycle.md: grep "accepted red" → 0 | process |
| B-536 | OPEN | P4 | js/api-sync.js line 202 pending flag deleted on any ok | CMD line moved |
| B-537 | OPEN | P4 | js/costgrid.js line 738 | CMD line moved |
| B-538 | OPEN | P4 | js/api-sync.js line 205 | CMD line moved |
| B-539 | OPEN | P4 | js/pages/costgrid.js line 825 | CMD line moved |
| B-540 | UNVERIFIABLE | P4 | needs a failing structure reload after Clone \| |  |
| B-541 | OPEN | P4 | api/src/services/saved-entities.js line 50 structureOf nested queries | perf; CMD line moved |
| B-542 | OPEN | P4 | api/src/services/cost-grid-save.js line 65 own copy of "version has projects" \| |  |
| B-543 | DECIDE | P4 | js/lib/costgrid-calc.js line 185 saveStructure; costgrid.html cgAutoSaveToast still present; autosave off | remove the autosave path or keep the switch |
| B-544 | OPEN | P4 | docs/api/lib.md lines 94, 97 still cite the structure PUT (removed) | doc (fix in closeout?) |
| B-545 | DECIDE | P3 | api/src/services/cost-grid-save.js line 237 propagateStage without project permission (intended rule) | accept as design? |
| B-546 | OPEN | P4 | js/pages/costgrid.js line 553 \| |  |
| B-547 | OPEN | P4 | js/pages/costgrid.js line 543 early return before replaceState \| |  |
| B-548 | UNVERIFIABLE | P2 | needs a DB count of NULL rate_override (no stack in this audit) | numbers |
| B-549 | OPEN | P4 | js/pages/costgrid.js line 664 cancelVersionLabelEdit, no refresh | CMD line moved |
| B-550 | OPEN | P4 | api/src/services/cost-grid-save.js line 45 ruleError without code \| |  |
| B-551 | OPEN | P4 | test-api.js line 208 patchVersion shim publishes first | CMD line moved |
| B-552 | UNVERIFIABLE | P4 | js/costgrid.js line 826 cgNeedsSaveFirst; the viewer exclusion moved; needs reading | CMD-BROKEN |
| B-553 | OPEN | P4 | js/pages/costgrid.js line 1269 page-wide input listener | perf |
| B-554 | OPEN | P4 | api/src/services/cost-grid-save.js line 14 PIPELINE_STAGES copy \| |  |
| B-555 | OPEN | P4 | test-api.js line 2847 hidYear = 2093 and line 32 TEST_YEAR_D = 2093 — the uncounted `DELETE pipeline-years → 409` seen in both md-phasing-removal runs | CMD lines moved |
| B-556 | OPEN | P1 | api/src/routes/config.js line 132 PATCH /programs/:id answers the full snapshot, shares included, to a non-admin | privacy (who has access) |
| B-557 | OPEN | P4 | api/src/services/project-save.js lines 234, 298 trim() \|\| null, no existence/blank check → 500 \| |  |
| B-558 | OPEN | P4 | js/shares.js lines 330, 334 "kept their higher access" wording | CMD line moved |
| B-559 | UNVERIFIABLE | P4 | save-first prompt location; needs reading the Generate/Add tasks entry points \| |  |
| B-560 | UNVERIFIABLE | P1 | project code not unique; actuals join on code — needs tracing the joins and a branch-stack try | security/privacy candidate |
| B-563 | CLOSED | — | grep -nF 'projects/${proj.id}/tasks' api/src/scripts/seed-smoke.js → none; the seed now goes through PUT …/:vId and Generate (comments lines 19, 22) \| |  |
| B-564 | OPEN | P4 | scripts/test-branch.sh line 239 create-admin.js, MSYS_NO_PATHCONV count → 0 \| |  |
| B-565 | OPEN | P4 | js/pages/master-clients.js line 292 `_moving) return` \| |  |
| B-566 | OPEN | P4 | api/src/eval/assistant-faithfulness.js: no ordinal handling (grep → 0) | eval tool |
| B-567 | OPEN | P4 | api/src/eval/assistant-faithfulness.js line 71 comma-only thousands form | CMD line moved |
| B-568 | OPEN | P4 | grep -c realpathSync api/src/scripts/assistant-eval-live.js → 0 \| |  |
| B-570 | UNVERIFIABLE | P3 | PA-M2/PA-M10 on the main site need the user | manual runs |
| B-573 | CLOSED | — | api/src/lib/team-ranking.js line 93 now flags 'experience only on this project' when hoursOnProject > 0 instead of 'no relevant experience' | confirm the score part in closeout |
| B-572 | OPEN | P4 | js/pages/planning.js line 431 starter prompts use r.code \| |  |
| B-574 | DECIDE | P3 | api/src/lib/team-load.js line 7 WEEKLY_TARGET_HOURS = 32 for everybody | per-person capacity = feature |
| B-575 | OPEN | P2 | api/src/lib/assistant-chat.js line 30 challenge instruction; PA-M10 failed | assistant correctness; CMD line moved |
| B-576 | OPEN | P2 | api/src/lib/team-scoring.js line 122 alternatives scored without the role component | assistant ranking |
| B-577 | OPEN | P4 | js/lib/pipeline-clients.js line 253 private romeDay | DUP(B-582) → merge |
| B-578 | DECIDE | P3 | api/src/services/pipeline-snapshots.js line 268 days in stage from the current version | design |
| B-582 | OPEN | P4 | Europe/Rome copies: pipeline-deal-history.js 2, pipeline-clients.js 1, pipeline-reporting-view.js 1 \| |  |
| B-583 | UNVERIFIABLE | P4 | no concurrent-Link test found near the SS cases | needs writing the test |

Report ready. Next step: audit-to-brief to translate the findings into fix cycles, or stop here if the audit doesn't call for immediate fixes.
