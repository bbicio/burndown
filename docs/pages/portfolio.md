# portfolio.html

Project reporting dashboard (portfolio overview + per-project dashboard), Vue 3 (CDN, no build step, same pattern as `project-config.html`).

This file holds the full implementation narrative for this page — cycle-by-cycle detail, methods involved, first-attempt bugs, and report references. `CLAUDE.md`'s Pages table keeps only a one-line purpose description; when working on this page, read this file, not that row, for the detail. See `/sync-docs`'s routing rule for where future changes to this page should be written.

## Base state

Folds in the former `js/portfolio.js` + `js/dashboard.js` (both now unloaded by this page — `js/dashboard.js` was exclusive to `portfolio.html`, was left fully orphaned by this change and has since been deleted, on 2026-07-27, `2d4446f`; `js/portfolio.js` remains loaded elsewhere, see its own entry in `CLAUDE.md`'s File Structure section). No longer loads `js/roles.js` (confirmed unused) or `js/config-form.js` (only needed for the now-removed, previously-unreachable `#configModal` + nested clients/programs/roles CRUD modals). Adds `js/lib/portfolio-calc.js`. `cardData(cfg)` hoisted into a `cardDataMap` computed (was called ~29x/row per project card). Includes the shared `#confirmModal` markup (2026-07 fix — it was missing from this page even though `js/ai.js`'s `openAiAnalysis()` no-API-key dialog, loaded here at the time, depended on it; `showConfirm()`/`showInfo()` calls from this page silently threw before this fix).

## List-view project cards restructured (2026-09)

The user, using the product as an actual analyst, reported never reading the per-project monthly Estimated/Spent/Variance table shown in each card, always clicking through to the detail page instead; went through a full Brief → brainstorming (with a visual-companion mockup session) → design spec → 4-task plan → subagent-driven-development cycle (`docs/superpowers/specs/2026-09-08-portfolio-list-view-card-restructure-design.md` / `docs/superpowers/plans/2026-09-08-portfolio-list-view-card-restructure.md`).

Each card (grouped-program-child and ungrouped) now shows only identity (title, code, pipeline/status badges, an actuals-availability badge relabeled `No actuals available`, was `no XLS data`) plus a compact stats row — Duration (`monthLabel(cfg.startDate) + ' – ' + monthLabel(cfg.endDate)`), Sold (`cardDataMap[cfg.id].totalPhasing`), Spent (`totalSpent`), Variance (`totalVar`, colored via the unchanged `varColor()`) — no monthly breakdown, no PTC column.

The single remaining button, `Project Dashboard` (was `📊 View Report →`, then `Open project →` until a 2026-09 rename), is now always enabled (previously `:disabled="!hasData"`), since at the time it was the only path into the detail page, which also hosts `📂 Load Actuals` and `＋/✓ Summary` (both added to the detail header's existing Configure/Planning/Share row (the AI Analysis button was removed in Cycle B), `portfolio.html:205-214`, neither gated on `hasData`).

**`⚙️ Configure` returned to the list cards in a later 2026-09 cycle** (see "List-view search/Status filter + Configure button" below) — the original "detail-only, deliberately not kept" decision was explicitly reversed on user request; treat that decision as superseded, not as a description of current behavior.

Cards render in a 2-column Bootstrap grid (`row g-3`/`col-md-6`/`col-12` — no new CSS class introduced anywhere in this change) — a program group spans the full row width and its own children render in a nested `row g-3` of their own; render order is unchanged (`visibleProgramGroups` then `ungroupedProjects`), CSS grid auto-flow handles the full-width/half-width mix without any reordering logic.

`kpiLeftColor()` (detail-view `Hours Left`/`Budget Left` KPI cards) gained an explicit `var(--color-success)` branch for a positive residual — previously fell through to a neutral color, unlike the list view's own `varColor()`, which was already green/red — aligning the two views' variance-color convention.

A whole-branch code review (post per-task reviews, which don't see cross-task integration) caught two further fixes folded into the same cycle: the Chart.js burndown chart on the detail page is now explicitly redrawn (`this.$nextTick(() => this.renderBurndownChart())`) after an actuals upload that happens while already on that page — previously stale, a path that didn't exist before Load Actuals moved there; and the detail page's own project-switcher dropdown (`dashboardSiblings`) no longer disables (`hasActuals`-gated) siblings with no actuals — the same restriction this whole redesign was removing elsewhere — with its label falling back to the project's own code (e.g. `HITA...`) before the raw DB UUID (`{{ s.name || s.code || s.id }}`) rather than ever surfacing the UUID to a user.

`cardData()`'s returned object is now trimmed to only what the new card markup reads (`hasData`, `hasDuration`, `hasBudget`, `totalSold`, `totalSpent`, `totalVar`, `budgetBadgeHtml` — the phasing fields were replaced by the task-based amounts of `projectMoney`, 2026-12-30) — `months`/`monthSpend`/`totalPtc` dropped as dead (still computed as internal locals where still needed); `varCellStyle`/`varCellText` (the old table cells' per-month color/text helpers) deleted outright, fully unreferenced.

## Cold-review follow-up (2026-09-09)

3 issues found by the user's own manual testing of the merged redesign, fixed in the same style:

1. The program-group header row (e.g. "Menarini Ricerche") kept its old per-month Program Summary table — originally an explicit excluded-scope decision from brainstorming, extended on request to match the individual cards' Duration/Sold/Spent/Variance stats row, aggregated across all children via `programSummary()` (now trimmed to `{ grandEst, grandSpent, grandVar }`, same dead-field pattern as `cardData()`) and a new `programDuration(cfgs)` helper (min start / max end across children's `startDate`/`endDate`, lexicographic-sort-safe since `YYYYMM` is fixed-width); the "N projects" badge stays exactly where it already was, in the header row itself, untouched by the table's removal. Both `programSummary(prog.children)`/`programDuration(prog.children)` were initially called directly from the template (up to 4x/3x per program per render) — a follow-up review flagged this against the file's own `cardDataMap` precedent, so they're now hoisted into a `programStatsMap` computed, keyed by `prog.id`.
2. `showDashboard(pid)`/`showOverview()` — this page's own in-app navigation, used by the card's `Open project →` and the sibling-switcher dropdown — never touched the URL, unlike every other entry point into this same detail view (`pipeline.html`/`costgrid.html`/`planning.html`/`project-config.html`'s save-redirect, all of which navigate via `window.location.href = '/portfolio.html?projectId=...'`); now calls `history.replaceState(null, '', '/portfolio.html?projectId=' + encodeURIComponent(pid))` / bare `'/portfolio.html'` (matching this codebase's one existing precedent for the pattern, `js/costgrid.js:1006`; `replaceState` not `pushState` since there's no `popstate` handler anywhere in this codebase and a full back/forward SPA router was judged out of scope).
3. The detail page's title area still showed the raw DB UUID (`{{ dashboardProject?.name ? dashboardProjectId : '' }}`) whenever the project had a name — the same bug already fixed for the sibling dropdown in the prior cycle, missed here; now reads `dashboardProject?.code`, same `v-if="code && name"` guard as the dropdown.

Also removed 3 now-dead CSS tokens (`--portfolio-violet-totals-bg`/`-row-bg`/`-row2-bg`, `css/tokens.css`) whose only consumer was the removed program table — `--portfolio-violet-tint-bg` (the "N projects" badge) stays, still live.

## List-view search/Status filter + Configure button (2026-09)

The list view's filter row (`Sort`/`Client`, `portfolio.html:41-71`) gained, in this order, a free-text search input (`portfolioSearch`, first in the row — matches project name, project code, and client name case-insensitively; skips the client-name term entirely for an unassigned client rather than matching every such project on the literal word "Unassigned") and a Status multi-select checkbox dropdown (`portfolioStatusFilter`, same UI idiom as `pipeline.html`'s Owner/Client/Currency/Value filter-bar dropdowns — `data-bs-auto-close="outside"`, count badge; a fixed `statusFilterOptions` computed returns all 5 `project.status` values verbatim from `js/lib/status-rules.js`, not derived from live data since the enum is fixed).

Both feed two more `.filter()` clauses on the existing `sortedFilteredProjects` computed (AND with the pre-existing Client filter; multiple checked Status values combine via OR; an empty/missing `p.status` matches "Not started yet", mirroring `statusBadgeLarge()`'s own default in `js/core.js` — matching the *badge shown on the card*, not the raw stored value, was the one real bug caught by code review here).

A `portfolioFiltersActive` computed (search/Client/Status only — deliberately excludes Sort, a display-order control) gates a "✕ Clear filters" link (`clearPortfolioFilters()`) and an empty-state alert ("No projects match the current filters.") shown when `visibleProgramGroups`/`ungroupedProjects` are both empty.

Program groups now auto-expand (`v-if="expandedPrograms.has(prog.id) || portfolioFiltersActive"` on the children block) whenever any filter is active, so a matching child project is never hidden behind a manual "Show Child Projects" click — the manual toggle button itself is hidden (`v-if="!portfolioFiltersActive"`) and replaced by a non-interactive "▼ Shown (filtered)" badge while a filter is active, since a first attempt left the toggle clickable-but-inert in that state, and the click still silently mutated `expandedPrograms`, so clearing filters afterward could leave a group's manual expand/collapse state flipped from what the user last clicked.

Each card (grouped-child and ungrouped) also gained a `⚙️ Configure` button next to `Project Dashboard`, reusing the pre-existing `goConfigure(id)` method unchanged (navigates to `/project-config.html?projectId=<id>`), gated `v-if="cfg.my_permission !== 'viewer'"` — identical gating to the detail view's own pre-existing Configure button one section below. No `js/*.js`/`js/lib/*.js` files touched; no cache-bust bump needed.

## Summary by task/role/functional area — task-precise reconciliation (2026-09)

The per-project detail page's timesheet summary cards (`summaryByTask()`/`summaryByRole()`/`summaryByGroup()`, plus `buildSummaryCols()`, extracted to `js/lib/portfolio-calc.js`, vitest-covered) reconcile role-level tariffs correctly now that a role's `hourlyRate` is configured per `(task, role)` pair (`task_roles.rate_override`), not globally per role — verified against the real Bayer AG "BERMITS Maintenance 2026" project, where role "HWGACCSVS - DIRECTOR" resolves to 168/h on task "Overall Coordination" and 130/h on "Project Management" (via `findRate()`'s task-scoped matching with a fallback-to-first-resource behavior when the raw uploaded timesheet's role text doesn't exactly match a task's configured resource).

"Summary by task" (unchanged, groups by task alone) and "Task detail" (unchanged, per-task role breakdown) were already correct. "Summary by role" now keys by a composite `role|task` string — one column per (role, task) pair actually present, so a role billed at two different tariffs on two different tasks gets two separate, internally-consistent columns instead of one blended one.

"Summary by functional area" (`cfg.groups[]`) took a different path after a first attempt (also splitting by task) turned out to make it collapse to nearly the same column count as "Summary by role" whenever a group had only one active member-role per task — losing its value as a coarser rollup: each group's `roles: string[]` (a flat role-name list, matched against *any* task using that role) became `entries: [{role, task}]` (`normalizeGroupEntries()`/`entryMatchesRow()`, `js/lib/portfolio-calc.js`), where `task === ''` is a wildcard preserving the old "any task" behavior — a group can now claim a role's hours on one specific task while leaving that same role's hours on a different task (billed at a different rate) out entirely, so the card stays **one column per area** while still being precise.

No DB migration: a group with only legacy `roles: string[]` and no `entries` normalizes to all-wildcard entries transparently, in both `project-config.html` (on load, `resolveProject()`) and `portfolio.html` (in `summaryByGroup()` itself) — existing group definitions keep working unchanged until re-edited. `project-config.html`'s "7. Functional Groups" form (previously a single role-name-per-line textarea) is now per-role rows: a role text input plus a task `<select>` (options = the project's own tasks, plus "— any task —" for the wildcard); `onSave()` drops any row left with a blank/whitespace-only role before saving.

Cache-bust: `js/lib/portfolio-calc.js?v=1` → `?v=3` across this cycle.

## Symmetric back-navigation (2026-09)

The detail view's top `← Portfolio` button (`showOverview`) is now duplicated at the bottom of the page too, after Task detail — both call the same unchanged method; the bottom one carries `mt-4 mb-4` so it isn't flush against the footer. A first attempt placed the new bottom button *after* the dashboard's own `<template v-else>` closing tag instead of before it, making it an unconditional sibling of both view templates (rendered on the list view too, not just the dashboard) — caught during manual verification, not by any automated check, and fixed by moving it inside the block.

## AI Analysis removed (Planning team assistant cycle, 2026-09-30)

The detail page's "AI Analysis" button, its `js/ai.js` dependency (`openAiAnalysis()`, `buildProjectSummary()`) and the related markup/methods were removed together with the personal API keys (the browser-side AI no longer exists; the only LLM features are server-side, see `docs/api/planning-assistant.md`). `js/ai.js` is no longer loaded by this page. No other behaviour of the page changed.

## Currency of the list view (2026-10-01, money centralization cycle)

Money formatting (wrapper cleanup, 2026-10): the page calls `formatMoney(amount, code, currencies)` directly (the instance exposes `formatMoney` and `currencies`); the `fmtMoney` wrapper and the `currentCfg` global are gone. The detail view uses a `dashCurrency` computed (the open dashboard's project currency) and the pinned summary uses EUR explicitly. Historical note (2026-10-01): the per-project cards of the list view (Sold / Spent / Variance and the budget badge) used to call `fmtMoney(x)` without a currency, so they fell back to the global `currentCfg` (empty in a list -> EUR) and showed every project's amounts, which are in the project's own currency, as euro. They now pass `cfg.currency` (`cardData` carries `cur` for the badge, `fmtVar(v, cur)`); program-level totals use `commonCurrency(cfgs)` from `js/lib/portfolio-calc.js` (the shared code when all the program's projects have one currency, else `EUR`; the sums are still raw, unconverted numbers — known limitation). The page loads `loadCurrenciesFromApi()` before rendering. `portfolio-calc.js?v=4`.
## New project disabled (2026-10-01, project currency lock cycle)

`＋ New project` is disabled (`directCreationEnabled` from `window.DIRECT_PROJECT_CREATION_ENABLED`), wrapped in a `<span>` that carries the tooltip (a disabled button does not always show its own title), and the empty-state text no longer invites to use it. A `?notice=direct-creation-disabled` query (set by the `project-config.html` redirect) shows the same message in an info alert at the top and is removed from the URL. `goNewProject()` keeps the navigation for the re-enabled case.
## Burndown chart colours (2026-10-02, design foundations)

The burndown chart's three lines no longer carry hex literals: `renderBurndownChart()` calls the page-local `chartColor(name, fallback)` method, which reads the token's computed value (`getComputedStyle(document.documentElement)`) because Chart.js cannot resolve `var()` — actual hours `--chart-actual`, estimated hours `--chart-committed`, phasing line `--chart-phasing`, the "Ideal Trend" fallback `--text-disabled`. An empty token (a stale cached `tokens.css`) falls back to `'gray'` rather than an invisible line. The translucent fill under the actual line (`rgba(13,110,253,0.07)`) stays a literal (no token form for an alpha variant). Pinned by `js/lib/foundations-guard.test.js`. The project-status badges shown in the cards come from `js/core.js` and now use the `--status-*` tokens (see `docs/js/core.md`).

## Overview redesign, Cycle 1 — Card and List views (2026-10-08)

Replaced the `overview` view's old 2-column Bootstrap grid (purple-bordered `section-card`s, emoji, a single-select Client `<select>`) with two layouts from the design boards: a uniform Card grid with a full-width children panel, and a tree-like List view — both driven by one ordered row list (`portfolioRows` computed) so Card and List can never diverge in sort order. The `dashboard` (per-project detail) view is untouched. Spec: `docs/superpowers/specs/2026-10-08-portfolio-overview-cycle1-views-design.md`; plan: `docs/superpowers/plans/2026-10-08-portfolio-overview-cycle1-views.md`.

**New state and pure helpers.** `portfolioLayout` (`'card'`/`'list'`, persisted to `localStorage['PDash_portfolioLayout']`, added to `js/core.js`'s `keep` Set so `cleanLegacyStorage()` doesn't wipe it on the next load — the same class of bug that previously hit `PDash_cgCompactHeader`), `portfolioStageFilter` (new Stage multi-select, same checkbox-dropdown idiom as the pre-existing Status filter), `portfolioClientFilter` converted from a single-select string to an array (multi-select, extension beyond the brief), `expandedProgramId` (Card: one program open at a time, replacing the old `expandedPrograms` Set), `listExpandedPrograms` (List: a multi-open Set), `gridColumns` (Card: kept in sync by a `ResizeObserver` on the grid container, not a viewport media query — see below). Nine new pure functions in `js/lib/portfolio-calc.js` (vitest-covered): `buildPortfolioRows`, `spentPercent`, `spentBarState`, `programAtRisk`, `readLayoutPreference`, `columnsForWidth`, `resolveExpandedProgramId`, `toggleCardExpansion`, `syncExpansionOnLayoutChange`.

**Expansion is shared between the two views** (2026-10-08, changed on user request during manual verification — the spec's §5 had made the two states deliberately independent, and in use that read as a bug: a program opened in Card looked closed in List). The mapping is asymmetric, because the Card shows one program at a time and the List several:

- `toggleCardExpansion(id, expandedProgramId, listExpandedIds)` — the Card's expand/collapse. Opening moves the id to the **end** of the list's order; collapsing removes it, which is what makes a close propagate. Both the footer toggle and the children panel's `Close` go through it: routing only one of them through it left the other silently re-opening the panel on the next layout switch.
- `syncExpansionOnLayoutChange(layout, expandedProgramId, listExpandedIds)` — applied by the `portfolioLayout` watcher. To List: moves the Card's open program to the end of the order (moving, not merely inserting, is what makes the round trip honour the latest choice). To Card: adopts whatever is last. The List's set is never pruned, so switching back and forth never closes the other programs.

**`cardData()` no longer returns `null`.** A project with no `startDate`/`endDate` now renders with `hasDuration: false` and `—` in place of every date-derived value (Duration/Sold/Spent/Variance), instead of being silently filtered out of the grid entirely by the old `v-if="cardDataMap[cfg.id]"` guard — this is what lets a brand-new SIP-stage proposal with dates but no phasing show up as a normal card with "No budget" under an empty progress bar, rather than vanishing.

**Card view.** `portfolioRows` is chunked into `gridColumns`-sized groups (`cardChunks` computed) so the full-width children panel (`grid-column: 1 / -1`) can be inserted after the complete grid row containing the open program, not mid-row — CSS Grid auto-flow alone can't guarantee that without the explicit chunking. The "stacked" program-card effect is two absolutely-positioned `::before`/`::after` pseudo-elements offset 4px/8px behind the real card (approximate — not measured pixel-for-pixel from the board). The spent-percent bar: `spentBarState()` thresholds are 85%/100% (amber at 85–100%, red above, navy below); `spentPercent(spent, sold)` returns `null` (rendered as "No budget") only when `sold` is missing, never when `spent` is 0 with a real `sold` — a project that's sold but hasn't started billing shows "0% spent" with an empty bar, not "No budget".

**List view.** A CSS-grid "table" (not a real `<table>`), one program-or-project row plus optional indented child rows. Per D6 (brainstorming decision, overriding the brief's own §4), the program row's `N at risk`/`N projects` status text renders in dark navy, never red — confirmed against the board. Child rows leave the Stage and Duration cells blank (the board does) and never show `Configure` (List has no Configure button anywhere, unlike Card). Unlike Card, a missing `sold` renders a plain `—` with no bar track at all (not a "No budget" label with an empty track) — confirmed against the board's "Field Force Enable…"/"TEST PROPOSAL" rows. Below 1024px (adjusted for the open/collapsed sidebar width, same `html[data-sidebar="collapsed"]` pattern as the Pipeline cycle's detail panel) the Duration and Spent columns hide.

**`PfIcon` component** (prop `name`, inline SVG, `stroke="currentColor"`) replaces every emoji in this view: `search`, `chevron-right`, `chevron-down`, `grid`, `list`, `gear`, `arrow-right`, `close`.

**Accepted deviations from the boards (with reason — spec §18):**

| Point | Board shows | Implemented | Reason |
|---|---|---|---|
| `+ New Project` | enabled | disabled, with tooltip | `DIRECT_PROJECT_CREATION_ENABLED` is `false` (project currency lock cycle) |
| Program `Dashboard` (Card footer + children-panel header) | enabled | disabled, tooltip "Program Dashboard — coming soon" | no Program Dashboard page exists yet |
| Program `Share` | a popover (Card board) | the existing `openShareModal('program', …)` modal | explicit brief decision; Ciclo 2 redesigns the modal itself |
| Client filter | single-select, like Stage/Status | multi-select | D4, a deliberate extension beyond the brief |
| Card grid column breakpoints | — | measured by `ResizeObserver` on the actual grid container, not a viewport media query | D9 — the grid can be narrower than the viewport when the sidebar is open |
| Toolbar filter-button label | `"Client: All"` style, exact wording at other states unverified | `"Client: N selected"` when active | the board only shows the unfiltered "All" state; this is a reasonable interpolation, not confirmed against a filtered screenshot |
| Program row `Share` (List) | present on some program rows, absent on others at the board's resolution | present unconditionally on every program row | spec §8 states Share unconditionally with no caveat; the apparent inconsistency in the board image could not be resolved by re-reading it, and no other document describes a conditional rule |

**Known gap, not in this cycle's scope:** the initial `cardData()` percent calc (`spentPercent`) rounds with `Math.round` per spec §6.3 — the plan's own Step-1 test assertions happened to only use exact-integer inputs, so this was caught only by reading the spec text, not by the plan's tests failing.

Cache-bust: `js/lib/portfolio-calc.js?v=4` → `?v=5` (sole reference, this page); `js/core.js?v=12` → `?v=13` (all 18 pages that load it, plus the hardcoded `?v=12` expectation in `js/lib/nav-shell-guard.test.js`, which the plan's own cache-busting step did not call out and had to be found by running the suite); new `css/portfolio.css?v=1` (this page only).

## Program Dashboard cycle (2026-10-08)

The three "Program Dashboard — coming soon" entries listed above as an accepted deviation are now live, landing on the new `program.html?programId=<uid>` page (see `docs/pages/program.md`). No change to this page's own layout or data — only entry/exit wiring:

- **Card footer** (program card) and the **full-width children panel header**: the `Dashboard`/`Program Dashboard →` buttons lose `disabled` and their "coming soon" `title`; both call a new `goProgramDashboard(uid)` method (`window.location.href = '/program.html?programId=' + encodeURIComponent(uid)`, the programme's uid), the same pattern as `goConfigure`/`goPlanningForProject`.
- **List view** program row's `Dashboard →` action: same activation, same method.
- **`pf-shown-filtered`** (List view's "Shown (filtered)" badge, shown instead of the expand toggle while a filter is active): only the stale "coming soon" `title` is removed — the text itself is unchanged.
- **Project reporting view breadcrumb**: `Portfolio / <Project>` becomes `Portfolio / <Program> / <Project>` when the project has a `programId` — a new computed, `dashboardProgram()`, resolves the program object once (`getPrograms().find(p => p.id === cfg.programId)`) and is reused by both the breadcrumb's middle crumb and `dashboardProgramRow`, so there is a single source of the program lookup, not two.
- **`dashboardProgramRow`** (the "Client — Program" line above the project title): appends `· Program Dashboard →` as a plain `<a href="/program.html?programId=<uid>">` once a program is resolved — it can't be a Vue `@click` method since the whole string is rendered via `v-html`, so it's a real anchor instead (no JS handler needed, consistent with how every other v-html'd badge/link on this page already works).

**`css/portfolio.css` is no longer exclusive to this page** (D11 of the Program Dashboard spec): `program.html` links it too (bumped to `?v=2` on both pages), and its `.pg-*` classes at the bottom of the file belong to `program.html`, not this one — see `docs/pages/program.md` for that half of the sheet.

No endpoint, no SQL, no `pdash-api` restart for this cycle.

## Project reporting redesign (7.4)

Spec `docs/superpowers/specs/2026-10-15-project-reporting-redesign-design.md`, boards in `docs/superpowers/design/reporting-project/`.

The Progress and Breakdown cards replace the Period filter, "Summary by task/role/functional area", "Task detail", burndown, Monthly Summary and PTC cards described in the sections above, and the header replaces `dashboardProgramRow`; those sections are history. Cache-bust: `css/portfolio.css` `?v=2` → `?v=3` and `js/lib/portfolio-calc.js` `?v=5` → `?v=6` on both pages; `js/lib/program-calc.js` `?v=1` → `?v=2` on `program.html`, and `portfolio.html` now loads it too, at `?v=2`.

### Deviations from the boards

Fixed in the visual pass:
- The in-page breadcrumb is gone; the global breadcrumb is the only one, as on the boards.
- The Breakdown hides Remaining (total) below 1280px, not below 1024px: with the sidebar open a 1024px viewport leaves too little width for five columns.
- A KPI figure never breaks inside itself; "of …" wraps to its own line as a whole.

Accepted:
- Stage and status pills are the shared solid `pipelineBadge()`/`statusBadgeLarge()`, not the boards' light pills: changing them would change every other page that uses them. (Superseded 2026-10-16 for the header: see "Header unification" below.)
- The chart has the Today pill but no vertical dashed Today line, like `program.html`.
- Chart lines use the shared `--chart-actual`/`--chart-phasing` tokens, not the boards' navy and magenta, so the burndown matches the Program Dashboard.
- The 85–100% consumption bar is the shared `--color-warning` (`.pf-spent-warning`), not the boards' amber.
- Entry dates use the shared `fmtDate()` format, not the boards' `dd/mm/yyyy`.
- Negative amounts are formatted by `formatMoney()`, not as on the boards.
- "Whole project" in the Period menu shows the project's start–end range, not start to today.
- Project tags are neutral pills: no colour token exists per attribute list.
- By role has one row per (role, task), not one per role across tasks: a role sold at two rates would give a total that does not reconcile.

## Reporting calculations fix (2026-10-15)

Spec `docs/superpowers/specs/2026-10-15-project-reporting-calculations-fix-design.md`, plan `docs/superpowers/plans/2026-10-15-project-reporting-calculations-fix.md`; backlog items B-071…B-077 from the 7.4 cycle's review.

- **Burndown Today (B-071):** `burndownSeries` passes `reportToday` to `computeBurndownPoints()`, whose `todayIndex`/`todayValue` drive the point and the pill; the line stops at today. With no task filter the pill equals the Hours tile's `left`, except for an over-sold project (the line clamps at 0) and for entries dated after today (the pill counts up to today, the tile everything — since the follow-ups cycle below the tile shows them in a note).
- **Budget tile (B-072):** fees only (`feesOnly`, `feesLeft`, `spentPercent(consumedEur, feesOnly)`); PTC moved to a `+ X PTC` note outside the budget branches, so it also shows under "No budget".
- **Breakdown Totals (B-073):** `summaryByRole`/`summaryByGroup` call `roleColumns()`/`areaColumns()` (`js/lib/project-report-calc.js`); the By area Total comes from `areaTotalColumn()`, the overlap note from `breakdownAreaOverlap`. The three Totals now agree.
- **Tooltip (B-074):** `Planned` = the dashed line's value (and the cumulative phasing € when the plan comes from phasing); after today the `filter` switches to dataset 1, so only the Planned lines show.
- **Monthly summary (B-075):** the hours column is "Planned hours (resource plan)" (still `cfg.planning`); `exportMonthlyXls()` builds the sheet from `monthlySummary` with `aoa_to_sheet`, replacing `exportTableXls()`/`table_to_book`.
- **CSS (B-076):** `--weight-normal` → `--weight-regular` in `css/portfolio.css`.
- Cache-bust: `portfolio-calc.js?v=7`, `program-calc.js?v=3`, `project-report-calc.js?v=2`, `chart-today.js?v=2`, `css/portfolio.css?v=4`.
- Report: `docs/superpowers/reports/2026-10-15-project-reporting-calc-fix-finish-cycle.md`.

## Reporting calculations follow-ups (2026-10-15)

Spec `docs/superpowers/specs/2026-10-15-reporting-calc-followups-design.md`, plan `docs/superpowers/plans/2026-10-15-reporting-calc-followups.md`; backlog items B-080, B-081.

- **Hours dated after today (B-080):** the `kpis` computed passes `reportToday` to `computeKpis()`, whose `futureHours` drives a `.pr-kpi-note` under the Hours tile, `incl. <N>h dated after today`, shown only when `futureHours > 0`. Tile and pill keep their values: the pill equals `max(0, left + futureHours)`.
- **Tooltip budget with a task filter (B-081):** `totalBudgetEur` is the filtered task's own fees, so the tooltip's Budget Remaining is that task's budget minus its consumption.
- `reportToday` is fixed when the view opens and the chart is not redrawn when it changes; to see the note on data without future entries, set it from the console and switch interval.
- Cache-bust: `portfolio-calc.js?v=8`, `program-calc.js?v=4`, `project-report-calc.js?v=3` (and `pipeline-calc.js?v=8` on `pipeline.html`).

## Header unification (2026-10-16)

Spec `docs/superpowers/specs/2026-10-16-header-unification-design.md`, report `docs/superpowers/reports/2026-10-16-header-unification-finish-cycle.md`. Both views use the shared page head (`.ph-*`, [docs/css/stylesheets.md](../css/stylesheets.md) → `css/style.css`). **Overview:** `.pf-header*`/`.pf-toolbar` became `.ph` + `.ph-toolbar` (search, filters, Sort, Card/List); "+ New Project" is a `.ph-btn-primary`, disabled as before with its `title`. **Project dashboard:** `.pr-head*` became a `.ph` with the `.ph-back` "Project Portfolio", the program row as `.ph-eyebrow` (`.pr-program-row`), the title with its project-switch menu, and light stage + status pills from `headerBadge()` — status still defaults to "Not started yet" when empty; Configure, Load Actuals, Planning and Share are `.ph-btn`. The page's own `pf-icon` component and `PF_ICON_PATHS` were replaced by `<ph-icon>` and `js/lib/icons.js`. `.app-container` sets `--app-pad: 12px` inline, which the band cancels. Accepted follow-ups: a status outside the five known values shows no pill, and the band's 24px side padding does not line up with the 12px content.

## Backlog quick wins (2026-10-20)

Plan `docs/superpowers/plans/2026-10-19-backlog-quickwins.md`, report `docs/superpowers/reports/2026-10-20-backlog-quickwins-finish-cycle.md`. The overview title and the detail view's back link read "Portfolio", matching the menu (B-016). `kpiLeftColor()` returns `var(--kpi-orange)` instead of a hex literal, pinned by `js/lib/portfolio-guard.test.js` (B-070).

## Custom range date pickers (2026-10-24, dates C2)

Spec `docs/superpowers/specs/2026-10-24-dates-c2-datepickers-design.md`, plan `docs/superpowers/plans/2026-10-24-dates-c2-datepickers.md`, report `docs/superpowers/reports/2026-10-26-dates-c2-datepickers-finish-cycle.md`. The Period menu's Custom range uses two `<cg-date-picker mode="day" inline-popover>` on `filterStart`/`filterEnd` (ISO); each update clears `filterMonth`, From is capped by To and To floored by From. The calendar renders inside the dropdown (see the inline mode in [docs/js/cg-controls.md](../js/cg-controls.md)), so picking a day keeps the menu open; `css/portfolio.css` anchors the From calendar to its field's left so it stays inside the menu. The filter logic did not change. The page loads `js/lib/dates.js`, `js/lib/cg-controls-calc.js`, `js/cg-controls.js` and `css/controls.css`.

## Breakdown v2 (2026-11-03)

Spec `docs/superpowers/specs/2026-11-03-breakdown-v2-design.md`, plan `docs/superpowers/plans/2026-11-03-breakdown-v2.md`, boards `docs/superpowers/design/project-reporting/7.4e.jpg` … `7.4j.jpg`.

- One Entries block, the Vue component `pr-entries` (template `#pr-entries-tpl`, outside the mount root), is mounted under every expanded Breakdown row of the three views; its logic is pure in `js/lib/report-entries.js`.
- By task opens the task's entries with the Role filter; By role opens one role's entries on one task with the Resource filter; By functional area opens an area's tasks, and a task opens the entries its area claims, with the Role filter.
- `entriesState` replaces `taskDetailState`, keyed `task:<name>`, `role:<role>|<task>`, `area:<index|ungrouped>` and `area:<index|ungrouped>|<task>`. It survives collapsing and changing view, and `showDashboard()` empties it.
- Without a filter one month is open; with one every matching month is open and closes on its own. A filter and sort never change the main rows or the export.
- A Period change or a data reload (`refreshTick`) prunes each filter to the options that remain, compared without case; a filter left empty returns the block to one open month.
- Each block's export covers its whole Period, oldest first, as `task_`, `role_` and `area_` files.
- `areaTaskColumns` and `areaEntryClaims` (`js/lib/project-report-calc.js`) give an area's task columns, which add up to the area row; the area subtitle lists the same columns.
- The Period and filter menus are Vue popovers (`toggleMenu`, `closeMenu`), closed by a click outside and by Esc; the Period menu is no longer a Bootstrap dropdown. A filter menu also closes when its block collapses or sits under a collapsed area, on a view change and on a project switch.
- Expandable rows and months are `<button>`s with `aria-expanded` and `aria-controls`; sortable headers are buttons with `aria-sort`.
- Tablet is `max-width: 1279.98px` (Note on a second line); smartphone is `max-width: 767.98px`, mirrored by `isPhone` (`matchMedia`): card rows, filter, sort and Period as bottom sheets (`#prFilterSheet`, `#prSortSheet`, `#prPeriodSheet`).
- Accepted deviation from board 7.4h: at tablet width the Remaining column stays hidden, as before this cycle, while the board shows it.
- On desktop the Entries tables of all open months share the same fixed column widths.
- `.pr-sheet` sets `--bs-offcanvas-height: auto`: a sheet is as tall as its content, up to its `max-height`.
- Accepted deviations from boards 7.4f and 7.4i: the filter menu title is in sentence case, the checkboxes are native, the desktop "All" row shows no hours, the filter sheet has no "All" row, and the sheets close with a "Close" text button, as `.pb-sheet` does.
- Accepted deviation from board 7.4j: on a smartphone the breakdown export icon and the Period button share a row under the segmented control, instead of Period sitting beside the "Breakdown" title.
- Icons `filter`, `arrow-up` and `arrow-down` were added to `js/lib/icons.js`.

## Smartsheet menu (2026-12-30)

Spec `docs/superpowers/specs/2026-12-30-smartsheet-c1-create-link-design.md`, route contract [docs/api/smartsheet.md](../api/smartsheet.md).

- The project view's `ph-actions` row carries a `Smartsheet` dropdown, and a status line under the project meta, for admin and sysadmin only. `showDashboard` calls `loadSmartsheet(pid)`, which reads `GET /api/projects/:id/smartsheet` into `ssStatus`; a failed read leaves `ssStatus` null and the button absent.
- The menu and the status line come from the pure `smartsheetMenu` / `smartsheetStatusLine` of `js/lib/smartsheet-view.js`: not linked offers `Create in Smartsheet` and `Link existing sheet…`, linked offers `Open in Smartsheet` and `Unlink`, not configured shows the button disabled with the title `Smartsheet is not configured`. Dates in the status line come from `formatDayText`.
- Open is an `<a target="_blank" rel="noopener">` and renders only when `safePermalink` accepts the permalink. The sheet name and every other Smartsheet text are text bindings, never `v-html`.
- The three writes go through `apiSave`: Create (spinner in the button), Link (modal `#smartsheetLinkModal`, the refusal is shown inline), Unlink (`showConfirm`, then `DELETE` with the link's `version`; `409 STALE` shows `Reload`). After an `ok` the page adopts `data.link`.
- A refusal is shown through `smartsheetFailure`: the `502`/`503` texts of the Smartsheet routes (`SMARTSHEET_UNAVAILABLE`, `SMARTSHEET_NOT_CONFIGURED`, which `apiSave` answers as `unknown` with `data`) are shown as they are, Create with `Try again`; any other `unknown` shows the lost-answer text with `Reload` and re-reads the status; a `409` re-reads the status without `Try again`. The status line shows `linked_at` as its Europe/Rome day (`toRomeDay`, `js/lib/dates.js`), and its last part (`created|linked <date> by <name>`) does not wrap.

## Schedule card (2026-12-31, Smartsheet C2)

Spec `docs/superpowers/specs/2026-12-30-smartsheet-c2-schedule-design.md`, route contract [docs/api/smartsheet.md](../api/smartsheet.md).

- The card sits between Progress and Breakdown. It shows for a project linked to a sheet (every role with access) and, for admin and sysadmin, also for an unlinked project (`Not connected to Smartsheet` with the Create and Link actions of the Smartsheet menu). `scheduleVisible` decides.
- `showDashboard` resets the state and calls `loadSchedule` (`apiFetch` on `…/smartsheet/schedule`, for every role); a failed read leaves `schedule` null and the card absent. The answer carries the sheet name, permalink, service account and `hasBaseline`, so a plain user needs no read of the C1 status.
- A linked project without a reading gets one automatic Refresh (`scheduleAutoTried` holds the last project tried, so it runs again only after another project was opened, or after Link or Unlink; after a Create `scheduleNoAuto` holds it back in that view, the card says `The sheet has not been read yet.`, and the next opening of the project reads once). A `schedule` change hides the tooltip. `Refresh` is `apiSave('POST', …/refresh)`: `ok` adopts the answer; `429` starts the cooldown from `retryAfter` (`Try again in N s`, one interval, cleared on project change); `409` re-reads; `503` disables Refresh; any other failure shows `Could not reach Smartsheet.` with the date of the last reading.
- Create, Link and Unlink of the Smartsheet menu reload the card through `ssAdopt`.
- From 768px the names column is fixed, indented by `level`, with an arrow on parents (`scheduleCollapsed`), and the timeline scrolls inside `.pr-sched-scroll`. The header shows `schedule.sheetName`. Bars (a row with children is a thin bar, `.pr-sched-bar--group`), diamonds (only `milestone` rows; a milestone's baseline is a hollow diamond, `.pr-sched-ghost-diamond`), baseline bars, month header and Today line come from `js/lib/schedule-view.js`; the completion fill follows `percent`. Below 768px a CSS media query swaps it for the `phoneGroups` list with a slip chip and a diamond mark before a milestone's name. A broken link shows the banner (Unlink for admin and sysadmin) and a dimmed last reading.
- A bar, a diamond or a baseline bar shows one HTML tooltip per card (`scheduleTip`, `.pr-sched-tip`, `position: fixed` under the hovered element, measured hidden at the top-left corner first and then clamped inside the viewport on both sides): the row name, `Sheet dates`, `PDash baseline` with the slip badge (`late`, `early`, `on baseline`) and `N% complete`, from `barTip`. It opens on `mouseenter`/`focus`, closes on `mouseleave`/`blur`, scroll and project change; bars and diamonds take `tabindex="0"` and carry `barTitle` as `aria-label`, there is no `title`.
- Sheet text is a text binding only. Styles are in `css/portfolio.css` under "Schedule card"; guard `js/lib/portfolio-schedule.test.js`.

## Sold, Spent and Variance from the tasks (2026-12-30, portfolio-sold-from-tasks)

- Cards and rows take Sold, Spent and Variance from `projectMoney()` (`js/lib/portfolio-calc.js`), the definition the project Dashboard's Budget tile and the Program Dashboard use: Sold = Σ sold hours × rate of the billable tasks, Spent = Σ hours × rate of the billable actuals, with no limit on months or dates. These three figures read no phasing and no proposal fee.
- `cardData(cfg)` returns `{ hasData, hasDuration, hasBudget, totalSold, totalSpent, totalVar, budgetBadgeHtml }`; `hasBudget` is `totalSold > 0`. Sold reads `—` without `hasBudget` and no longer depends on the project having dates; Spent reads `—` without actuals; Variance shows when `hasBudget && hasData`. The bar is `cardSpentPct(card)` = `spentPercent(totalSpent, totalSold)`, `No budget` without sold.
- `programSummary(cfgs)` returns `{ grandSold, grandSpent, grandVar, hasBudget, currency }` from `sumProjectMoney()`: a child without sold hours still adds its spend, as in `programTotals` of the Program Dashboard, so the program card and the dashboard's Budget tile show the same totals. Sold and Variance read `—` without `hasBudget`.
- The Summary table (`pinnedSummary`) and the burndown's planned line still read the phasing; `budgetBadgeHtml` is unchanged.

## Pipeline year, Show all and stage from the proposal (2027-01-01, portfolio-year-active-program-uid)

- The overview lists the projects of one pipeline year, the year of the proposal each was generated from (`pipelineYear` on the local project). The toolbar's `Pipeline <year>` menu (`selectedYear`, a Number; `pipelineYears` from `Api.pipelineYears.list()`) is a listbox like the year menu of `pipeline-reporting.html`: it opens through `toggleMenu('year')`, closes on a click outside, on Esc and on a choice, and lists the years most recent first. A failed or empty list leaves no menu entries and the year resolves to the current one.
- The year is resolved as on the Pipeline page (`resolvePipelineYear`): `?year=`, then the remembered `PDash_pipelineYear`, then the current year, then the first available year. `selectYear(y)` stores it with `storePipelineYear` (so Pipeline opens on it too) and puts `?year=` in the address, keeping the other parameters. The year is always a Number: `inPortfolioScope` compares it strictly.
- A project without a programme is listed when `inPortfolioScope` (`js/lib/portfolio-scope.js`) says so: its year is the selected one, it is not Completed and its stage is not Canceled. Choosing Completed in the Status filter or Canceled in the Stage filter shows them without `Show all`. The **Show all** checkbox (`portfolioShowAll`, not remembered) lists every project, including the completed, the canceled and those without a year. The search and the Client, Stage and Status filters apply on top in both cases.
- **Clear filters** turns `Show all` off and never touches the year, which is a context shared with the other pages.
- The stage shown on cards, rows and the project header, and the one the Stage filter tests, is `projectStage(cfg)`: the linked proposal version's stage, else the project's own. Programme groups come from `groupPrograms`, fed by `scopeProjects`: a programme is listed when at least one of its children of the selected year is in scope by the active rule, and then it lists and totals all its children of that year, Completed and Canceled included; one whose children of the year are all Completed or Canceled is absent (Show all lists it with every child). Without Show all, a child of another year is never listed. The search and the Client, Stage and Status filters still apply child by child. `program.html` applies neither the year nor the active rule.
- Guard: `js/lib/portfolio-guard.test.js`.
