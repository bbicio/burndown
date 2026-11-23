# js/lib/

Pure functions extracted for unit testing (vitest + jsdom), each an ES module (`export function ...`) with a `window.<name> = <name>` bridge for existing classic-script callers; see `CLAUDE.md`'s "Script loading order" section for how these modules fit into page load order.

This file holds the full function-by-function reference and implementation narrative for `js/lib/` — signatures, what each function does, cycle-by-cycle bug history, and which pages load which module. `CLAUDE.md`'s File structure entry keeps only a one-line pointer; when working on any `js/lib/*.js` file, read this file, not that line, for the detail. See `/sync-docs`'s routing rule for where future changes to these modules should be written.

## cfg-parse.js

`cfgParseHours`, `cfgFmtHours`, `roundToQuarterHour` (moved from `config-form.js`), `distributeHoursExact(total, rawValues, grid=0.25)` (largest-remainder rounding: floors every raw value to `grid`, then hands the missing grid-steps to the containers with the largest fractional remainder — ascending key as tie-break — so the returned values always sum to exactly `roundToQuarterHour(total)`; throws on a negative `rawValues` entry or if `Σ rawValues` diverges from `total` by more than 0.05). Used by `cfgDerivePhasing`/`cfgReforecast` in `config-form.js` so the planning-grid total shown in the confirmation modal always matches what gets saved.

## planning-calc.js

`matchesTaskRole(record, taskName, role)`: case-insensitive on both role and task name, null-safe (a missing `taskName` matches on role alone, never throws). `computeResidual(soldH, consumedH)`: `Math.max(0, soldH - consumedH)`, extracted verbatim from three previously-divergent inline implementations. Both are consumed identically by all three grouping views in `planning.html`'s Vue instance (by-role, by-project, by-owner) — previously by-role/by-project crashed on a task with no name and by-owner was case-sensitive on both fields.

**Planning model cycle (2026-09-29, `?v=5`):** the calculation moved to the backend (`api/src/lib/planning-*.js`, `docs/api/planning-model.md`), so this module was trimmed: `distributeFutureResidual`, `redistributeExcludingInactive` and `countFutureTaskWeeks` were removed (their server counterparts live in `api/src/lib/planning-distribution.js` / `planning-calendar.js`). What remains: `matchesTaskRole`, `computeResidual`, `getCalendarWeeks`, `sumChildBreakdownHours`, plus the pre-existing, unused `workingDaysInWeek` and `getPlanningPeriods`. The paragraphs below describing the removed functions are kept as history of the (unchanged) rules.

`distributeFutureResidual(residualH, totalFutureWeeks, weeksByMonth, pulseEnabled)` (removed 2026-09-29, see above): computes `hPerWeek` from the task's canonical remaining-week count (not the currently-visible date window); when `pulseEnabled && hPerWeek < 1`, aggregates each month's weeks into one entry placed on that month's first week with hours proportional to its week count; otherwise returns one entry per week at a flat `hPerWeek`. Consumed identically by all three grouping views — previously by-owner used the visible window's week count for its pulse threshold (so paging could flip it) and split hours equally per month regardless of week count, both since unified with by-role/by-project's already-correct behavior; `countFutureTaskMonths()` (the old by-owner-only helper this replaced) was removed as dead code.

`getCalendarWeeks(startDate, endDate)` / `workingDaysInWeek(week, taskStart, taskEnd)` / `getPlanningPeriods(cfg, interval)` / `countFutureTaskWeeks(tStart, tEnd, todayMidnight)` — week-bucketing and date-range helpers added in the `planning.html` Vue migration, relocated verbatim from the former `js/planning.js`; `getPlanningPeriods` reads `getMonthRangeFromCfg` (a `js/portfolio.js` classic-script global) via `globalThis` rather than importing it, since `js/lib/` modules only import from sibling `js/lib/` modules, never from classic-script globals.

`sumChildBreakdownHours(roleWeekMap, weekKeys, project, task)` (2026-09) — sums, across a set of week keys, only the `breakdown` entries belonging to one (project, task) child; `isPulse` is true only if a week that actually contributed matching hours was itself a pulse week (a pulse week with no matching entry doesn't taint an unrelated child's flag). Feeds `byRoleView()`'s By Role drill-down child rows — see `docs/pages/planning.md`'s "By Role project/task drill-down" section.

`redistributeExcludingInactive(ownerTotals, ownerStatus)` (2026-09-28; removed 2026-09-29, now server-side only) — `ownerTotals: {[name]: actualsHours}`, `ownerStatus: {[name]: 'active'|'inactive'}` (a name absent from `ownerStatus` is treated as `'active'`, fail-open). Returns `{ props: {[name]: proportion}, allInactive: boolean }`: renormalizes each eligible (non-`'inactive'`) owner's proportion over the eligible pool's own total, so an inactive owner's share is redistributed among the rest while preserving their relative ratio; `allInactive: true` (empty pool, or its total ≤0.01) signals the caller to route 100% of future hours to the existing TBD placeholder row instead. Consumed by `byProjectView`/`byOwnerView` in place of their previous raw `ownerTotals[o]/totalOwnerH` proportional split — see `docs/pages/planning.md`'s "Inactive-owner handling" section for the full call-site narrative, including the `displayOwners` all-inactive-TBD-row fix and the By Owner Sold-hours carve-out.

Loaded via `<script type="module">` on `planning.html`, before the inline `Vue.createApp` script.

## planning-model-ui.js (2026-09-29, Planning model cycle)

Client side of `POST /api/planning/model` (`docs/api/planning-model.md`), pure and DOM-free, loaded only by `planning.html` (`?v=1`, `<script type="module">`, `window.*` bridge for each export). `localYmd(date)`: local `YYYY-MM-DD` (what the request sends for `from`/`to`/`asOf`). `buildModelRequest({ view, projectIds, teams, windowStart, windowEnd, today, pulse })`: maps the page's view id (`byrole`/`byproject`/`byowner`) to `role`/`project`/`owner` and builds the request body, teams sorted so the same filter set always yields the same request key. `buildKeyMap(weeks)` / `remapKeys(obj, keyMap)`: the server keys weeks by Monday `YYYY-MM-DD`; the page's render code keys them by `weekStart.toISOString()`, so responses are re-keyed (unknown keys pass through). `adaptRoleModel` / `adaptProjectModel` / `adaptOwnerModel(data, keyMap)`: reshape the three server projections into the structures the existing render code used (`roleMap`/`roleSoldMap`/`roleActualsMap`/`roleChildMap`; the project tree with re-keyed `weekTotals`/`weekData`; `ownerMap`). Vitest cases in `planning-model-ui.test.js`. Page-side use: `docs/pages/planning.md`, "Planning model".

## planning-rows.js (2026-11-02, planning redesign cycle 1)

The row model of `planning.html`'s grid, pure and DOM-free, loaded only by that page (`?v=2`, `<script type="module">`, `window.*` bridge for each export); imports `computeResidual`/`sumChildBreakdownHours` from `planning-calc.js` and `formatDayText` from `dates.js`, each at the `?v=` the page loads it with (`content-surface-guard.test.js`). `buildRoleRows` / `buildProjectRows` / `buildOwnerRows(adapted, periods, opts)` take the shapes of `adaptRoleModel` / `adaptProjectModel` / `adaptOwnerModel` and the page's periods and return `{ rows, total }`: flat rows `{ id, parentId, depth, kind, label, sub, stage, status, client, start, end, owners, inactive, sold, actuals, toPlan, cells }` with `kind` among `role`, `pair`, `project`, `task`, `roleLeaf`, `person`, `tbd`, and `cells[i] = { h, past, current, pulse, load }`. Ids are derived from keys (`role:<role>`, `p:<projectId>|t:<task>|r:<role>`, `o:<owner>|p:<projectId>|t:<task>`…), so they survive a re-fetch. `total` sums the top-level rows, the formula of the export's Total row, and `count` is the number of leaf rows. `opts = { interval, round, ownerStatus, projectInfo(idOrName), taskRoles(projectId, taskName) }`: the project facts and the task roles come from the page's configuration, since the model carries neither. `displayRole` turns `HWGDEV - Developer` into `HWGDEV · Developer`. Cell helpers: `formatCell(h, { pulse, round })`, `loadLevel(h, workingWeeks)` (`'high'` from 24h a week, `'over'` from 30h a week), `workingWeeks(period, interval)` (weekdays / 5; a Monthly period is keyed `Oct 2026`), `isoWeek(date)`, `initials(name)`. Search and expansion: `filterRows(rows, query)` → `{ visibleIds, forcedOpenIds }` (case-insensitive on label and second line; ancestors of a match visible and forced open, descendants of a match visible; `visibleIds` is `null` for an empty query) and `visibleRows(rows, openIds, filter)`; `toggleRowState(id, { open, suppressed, forced })` collapses a row the search forces open through `suppressed` instead of `open`, and `effectiveFilter(filter, suppressed)` drops those rows from the forced set and adds the ones the search still forces open as `closedIds`, which `visibleRows` treats as closed even when they are in `openIds`. In By project a second task of the same name, or a second role of the same name in a task, gets a `~n` suffix on its id. `focusTrapTarget(focusables, active, backwards)`: the element Tab should move to inside a modal panel, or `null`. Period window: `defaultWindow(today)`, `presetWindow(months, today)`, `shiftWindow(window, delta, axis)` (keeps the width, clamps at the axis, returns the axis when the window is wider) and `weeklyWindowLabel(weeks)`. Smartphone helpers (2026-11-03, cycle 2): `countActiveFilters({ pipelineFilters, projectFilters, teamFilters, monthlyPulse, roundHours, search })` (the "Filters {n}" badge, the formula the page used inline), `leafCounts(rows)` → `Map` of leaf descendants for every row with children, `miniBar(cells)` → `[{ kind: empty|past|current|future|high|over, ratio }]` (ratio against the tallest cell, empty below 0.005h like `formatCell`, the load wins over current/future), `defaultPeriodIdx(periods)` (first current, else 0), `clampPeriodIdx(idx, periods)` and `stepperState(periods, idx, interval)` → `{ label, sub, canPrev, canNext }` (Monthly `Oct 2026`, Weekly `19 Oct – 25 Oct · W43`). Vitest cases in `planning-rows.test.js`. Page-side use: `docs/pages/planning.md`, "Planning redesign, cycle 1" and "cycle 2".

## status-rules.js

`getStatusRule(pipeline)`: returns `{ options: string[] | null, disabled: boolean }`, the single source of truth for which project Status values are selectable per pipeline stage (`SIP` → empty + disabled; `Canceled` → `options: null` meaning "leave current value untouched", disabled; `Committed`/`Expected`/`Anticipated` each have their own list, all spelled `'Completed'` — matching `statusBadge()`/`statusBadgeLarge()` and `planning.html`'s Resource Planning filter, never `'Complete'`). Replaces `js/core.js`'s previous inline `allowed`/`allOpts` map, which had `Committed` missing `Started At Risk` (present for `Expected`/`Anticipated`) and used the spelling `'Complete'`, which no other consumer in the codebase recognized.

Loaded via `<script type="module">` on `project-config.html` and `portfolio.html`, before `core.js`.

## costgrid-calc.js

`resolveRoleRate` rounds the converted rate to the decimals of the currency. `cgRatecardMaps(entries)` (currency cycle 3) turns a ratecard's entries into `{ rates, overrides }`: a null EUR rate stays out of `rates` (the role's own rate applies) but its overrides stay in; `js/costgrid.js` reads the selected ratecard through it. `cgRateIsMissing` is the one definition of the editor's "Missing rate" condition.

`distributeTaskHours(hours, taskStart, taskEnd, months)` (2026-10-26, dates C3) — spreads a task's hours evenly over the months it spans (all of `months` when it has no dates) and returns `{ byMonth, outside }`, `outside` being the hours in months beyond the proposal period; `costgrid.html`'s `phasingByMonth` reads it for the Monthly Phasing table and its "fall outside the proposal period" line.

`cgIsTaskAssigned(task, linkedProjects)` (2026-10-23) — the one definition of "this task belongs to a project": linked by id, or by name ignoring case and surrounding spaces (older links carry names only). `cgFreeTasksOf(tasks, linkedProjects)` — the named tasks for which it is false. Every editor caller goes through these two (B-047); linear scans, accepted follow-up.

`versionHasFreeTasks(ver)`: true if any task in `ver.phases[].tasks[]` is absent from every `ver.linkedProjects[].taskIds`/`taskNames`. `isVersionCommittedLocked(ver)`: `ver.pipeline === 'Committed' && !versionHasFreeTasks(ver)` — keyed on the *proposal's own* pipeline field, not any individual linked project's. Used by `cgGetVersionLockState()` (`js/costgrid.js`) for its `committed` lock reason; previously that check read a linked project's own `pipeline` field and locked the whole version (hiding Generate Project, disabling the editor) as soon as *any single* linked project reached Committed, even with other tasks in the same version still unmapped.

Loaded via `<script type="module">` on every page that can render version lock state: `project-config.html`, `portfolio.html`, `planning.html`, `pipeline.html`, `costgrid.html`.

`findExistingProgramForProposal(linkedProjects, projects, cgId, versionId)` (2026-09) — once a proposal's first partial-task-selection Generate Project run establishes a program, every later generation from the same proposal (partial or full) auto-links to it instead of prompting again; this resolves that existing program id from the proposal's `linkedProjects`. Mirrors `pipeline.html`'s `detailLinkedProjects` computed's stale-id resolution exactly: direct `project.id` match, then (scoped to `cgId`/`versionId`) a name match — exact, then prefix — then a single-project-in-scope fallback; `cgId`/`versionId` are optional and simply skip the fallback tiers when omitted. Used by `cgSubmitProjectName()` (`js/costgrid.js`).

`resolveRoleRate(...)` — 3-tier rate resolution: ratecard per-currency override → role per-currency override → EUR baseline × the caller's `currencyRate` (the version's own rate; only `cgPreviewRateChange` passes the target currency's live rate); deduplicates logic previously repeated inline three times. Called from both the Vue role-selector/rate-cell code in `costgrid.html` and from `js/costgrid.js`'s `cgSyncRoleRatesToBaseline`/`cgPreviewRateChange` — see `docs/js/costgrid.md`.

`stripCloneTaskIds(phases)` — strips `taskId`/`phaseId` before a cloned structure is sent to the Save route of a new version — fixes a `duplicate key value violates unique constraint "tasks_pkey"` error: the backend reuses a supplied `taskId` as the new row's PK, correct for a same-version re-save but wrong for Clone, since the source version's tasks still exist in the DB under those exact IDs. Used by `js/costgrid.js`'s `cgCloneGrid()` — see `docs/js/costgrid.md`.

## portfolio-calc.js

`computeKpis(data, cfg, billableData, billableTasks, findRate, today = null)`: extracted from the former `js/dashboard.js`'s `renderKPIs`, returns `{ consumedHours, soldHours, budgetTotal, consumedEur, hoursLeft, budgetLeft, feesOnly, feesLeft, totalPtc, maxDate, futureHours }` (`feesLeft = feesOnly − consumedEur`, 2026-10-15: the Budget tile measures fees only, since `consumedEur` never includes PTC). `futureHours` (2026-10-15, B-080): the billable hours dated after `today`, `null` without it — the hours the Hours tile counts and the Today pill does not. `computeBurndownPoints(data, cfg, taskFilter, interval, billableData, billableTasks, findRate)`: extracted from `renderBurndown`'s data-prep (the largest, highest-risk function in the old file); points sit at the 1st of each period with `date <= point` accumulation, so a period's consumption only appears starting at the *next* point — real, pre-existing production behavior. Since 2026-10-15 (calculations fix, B-071/B-074) an optional eighth parameter `today`: for a project with dates, the point whose interval contains today (`todayIndex()`, now defined in this module) takes the remaining as of today and every later point is `null`, so the line stops at today; with today before the axis every point is `null`. The output gains `todayIndex`/`todayValue` (`null` without `today` or without dates) and no longer carries `planningData`. With a task filter, `totalBudgetEur` (the tooltip's € budget) is that task's own fees since 2026-10-15 (B-081), found by the same lower-case name match as the hours budget (`filteredTask()`); it used to sum every task, non-billable ones included. `remainingAsOf(data, cfg, taskFilter, date, billableData, billableTasks)` is that "remaining as of a date" rule on its own, also used by `programBurndown()`. Both consumed by `portfolio.html`'s Vue `kpis`/burndown-chart computed properties; the chart-drawing (Chart.js) call itself stays a Vue method, not extracted.

`buildSummaryCols(rows, byKeyFn, entries, filterRange, cfg, findRate)` (2026-09): generic pivot builder behind "Summary by task/role" — `entries` is the caller-built `{key, label, soldHours, soldEur}` column list, `byKeyFn(row)` decides which entry a row counts toward (a single dimension for "by task", a composite `role|task` string for "by role"); extracted verbatim from `portfolio.html`'s former Vue method of the same name (`this.filterRange`/`this.dashboardProject` became explicit params). `summaryTotals()` was removed in the project reporting redesign (7.4, 2026-10-15): the Breakdown's Total comes from `breakdownRows()` in `js/lib/project-report-calc.js`.

`normalizeGroupEntries(grp)` / `entryMatchesRow(entries, role, task)` (2026-09): the membership mechanism behind "Summary by functional area" — a group's `entries: [{role, task}]` (`task === ''` = wildcard, "any task") decides whether a given timesheet row's `(role, task)` counts toward that functional area; `normalizeGroupEntries` seeds wildcard entries from a group's legacy `roles: string[]` (no task association) when `entries` is absent, so old group definitions keep working with no DB migration.

`commonCurrency(cfgs)` (2026-10-01, money cycle) — currency code to show a total that sums several projects' amounts (each in its own currency): the shared code when every project has the same one (a missing `currency` counts as `EUR`), else `'EUR'` (no single meaningful currency; the sum itself is still a raw, unconverted one — known limitation, to be solved by the planned currency-conversion/project-currency cycle). Used by `portfolio.html`'s `programSummary()` for the program-level Sold/Spent/Variance; `?v=4`.

Loaded via `<script type="module">` on `portfolio.html`, before the inline `Vue.createApp` script.

## program-calc.js (2026-10-08, Program Dashboard cycle)

Program-level metrics for `program.html`, built on `portfolio-calc.js`'s `spentPercent`/
`spentBarState`/`computeBurndownPoints` (real ES `import`, not the `window` bridge — the one place
in `js/lib/` where one module imports another). `programCurrency(cfgs)`: shared currency code, or
`null` on a mismatch — deliberately not `commonCurrency()`'s EUR-default fallback, since a programme
page showing a silently-wrong EUR total on mixed-currency data is worse than showing
`Mixed currencies` literally. `programRange(cfgs)`: `{ startYm, endYm, startDate, endDate, months[] }`
spanning every dated project, `null` if none are dated. `projectMetrics(cfg, rows, deps)`: one row's
sold/spent/remaining hours+money, `consumptionPct`/`timePct`/`vsTime`, `hasBudget`/`hasActuals`/
`started` — `deps = { findRate, billableTasks, billableData, pipelineBudget, today }`, all injected
(no global reads) so the module stays pure. `programTotals(metrics[])`: Σspent/Σsold, never the mean
of the rows' own percentages; a project with `soldHours === 0` contributes its spend but is excluded
from that ratio's denominator. `timeElapsed(range, metrics[], today)`: `{ pct, startedCount,
totalCount }`. `needsAttention(entries, thresholds)`: `{ ids[], reasons: {[id]: string} }` — status
`Started At Risk`, or consumption ≥85%, or `(consumption − time) > 10pt`. `sortProjectRows(rows,
attentionIds)`: flagged first, then by start date, non-mutating.

`programBurndown(range, projects, deps)`: the one function here that composes another `js/lib/`
export rather than just reusing it — calls `computeBurndownPoints()` once per project, then projects
each project's own series onto the shared programme month axis: a month before a project's own start
holds at that project's first value (full budget, nothing consumed yet); a month after its end takes
the project's remaining at the start of that month (`remainingAsOf`), so hours logged late land in the
month they were logged; the month-indexed values across all projects are then summed. Since 2026-10-15
the line stops at today: today's month is the sum of each project's remaining as of today and later
months are `null`.
Returns `{ labels, actual[], planned[], todayIndex, todayRemaining }`; `planned` is `null` only if no
project produces `idealValues` (in practice `computeBurndownPoints` always does, phasing or not — the
no-phasing case is just its linear-ramp fallback). `todayPosition(range, today)`: `%` position of
`today` on the axis, `null` outside it — drives both the burndown chart's point placement and the
Timeline's vertical line, so the two can never disagree about where "now" is. `timelineBars(range,
rows)`: per-project `{ leftPct, widthPct, fillPct, state, started, consumptionPct }` for the Timeline
view, computed from month *offsets* (`monthDiff` + `clamp`) rather than an `Array.indexOf` lookup
into `range.months`, so a project whose own dates run past the programme's displayed axis doesn't
silently produce `-1`/`NaN` geometry; skips undated projects outright.

Loaded via `<script type="module">` on `program.html` and, since the project reporting redesign (2026-10-15), on `portfolio.html` too (its sibling switch uses `projectMetrics`/`programTotals`), after `portfolio-calc.js`. Full
page-level narrative: `docs/pages/program.md`.

## project-report-calc.js (2026-10-15, project reporting redesign 7.4)

Presentation math for `portfolio.html`'s project reporting view, imports `spentPercent`/`spentBarState`/`normalizeGroupEntries`/`entryMatchesRow` from `portfolio-calc.js` (real ES `import`, same `?v=` as the page's tag). `paceJudgment(vsTime, threshold = 10)`: `'on-track'|'ahead'|'behind'|null`, the same ±10 threshold as `program-calc.js`'s `needsAttention()`. `breakdownRows(cols, hasFilter)`: the Breakdown's rows and Total from `buildSummaryCols()`-shaped columns — Spent follows the period filter, Remaining and the consumption % stay on the whole project, `overSold`/Remaining compared to the cent of an hour, each row carries `soldKnown: true` (the page sets it to `false` where Sold reads "—"). `taskSubtitle`/`roleSubtitle`/`groupSubtitle`: the rows' second line. `entriesByMonth(rows, rateFor)`: entries grouped by month, most recent first, an entry whose `rateFor` is `null` has no amount and the month sums only the known ones. `hoursByMonth(rows)`, `monthState(ym, today)`: `'past'|'current'|'future'`. `todayIndex(points, today, bounds?)`: the Today point; with `bounds` (`{ start, end }`, the burndown's axis) today must fall inside the axis, without it the last point holds for one interval — since 2026-10-15 defined in `portfolio-calc.js` and re-exported here. Calculations fix (2026-10-15): `roleColumns`/`areaColumns` hold the By role / By functional area logic formerly in `portfolio.html`'s computeds; By role adds a column (`soldHours: null`) per logged (role, task) pair that is not configured, By functional area an `Ungrouped` column, `areaTotalColumn` computes that view's Total once and `areaOverlap` says whether a role or entry sits in two areas. Both views count only billable rows whose task By task can match (`reportRows`), so the three Totals agree. `breakdownRows(cols, hasFilter, totalCol?)` takes that Total column, and a column with `soldHours: null` gives a row with `soldKnown: false`, no Over sold. Breakdown v2 (2026-11-03): `areaTaskColumns(data, cfg, filterRange, deps, groupIndex)` gives one column per task an area claims, adding up to the area's column; `areaEntryClaims(cfg, groupIndex)` returns the `(role, task)` predicate that picks the entries an area claims. Pinned by `project-report-calc.test.js`. Full page narrative: `docs/pages/portfolio.md`.

## report-entries.js (2026-11-03, Breakdown v2)

Pure logic of `portfolio.html`'s shared Entries block (the `pr-entries` component); imports `entriesByMonth` from `project-report-calc.js`. `entriesBlock(entries, state, rateFor)`: months most recent first, the filter and sort applied — without a filter one month open (`openMonth`: `null` the most recent, `''` none, a month outside the Period counts as `null`), with one every matching month open except `closedMonths`, the rest counted in `hiddenMonths`. `filterOptions(entries, kind)`: the role or owner values with their hours, values differing only by case merged; `pruneFilter(filter, options)` drops the values no longer offered, case-insensitively. `nextSort`, `defaultSort`, `entryValue`, `filterChipLabel`. Pinned by `report-entries.test.js`.

## chart-today.js (2026-10-15, project reporting redesign 7.4)

`todayLabelPlugin({ id, index, text, bg, fg })`: a Chart.js plugin drawing the navy "Today" pill above point `index` of dataset 0 (below it when there is no room above, and kept inside the canvas on both axes since 2026-10-15, B-077), a no-op when `index` is `null` or has no point. `bg`/`fg` are resolved colours, since Chart.js cannot resolve `var()`. Shared by `program.html`'s and `portfolio.html`'s burndown charts, which previously each drew it inline. Pinned by `chart-today.test.js`.

## pipeline-calc.js

`pbGetVersionBudget(v, cgComputeGrandTotals, getPipelineBudget)` / `pbComputeColumnTotals(cards, cgComputeGrandTotals, getPipelineBudget)`: extracted from the former `js/pipeline-board.js`'s own aggregation logic, with the shared `js/costgrid.js` globals passed in as parameters (dependency injection) rather than read directly, matching `portfolio-calc.js`'s precedent — keeps the module DOM-free and independently testable. `pbFmtDate(iso)` / `pbFmtTaskDate(iso)` / `pbComputePotPercentages(totalBudget, committedTotal, potAmount)`: pure formatting/POT-math helpers, also ported verbatim.

`pbPriceBucketKey(amountEur)` (2026-09) — buckets a EUR-equivalent total into `'0-20k'`/`'20-50k'`/`'50-100k'`/`'100-200k'`/`'200k+'`; lower bound inclusive of the *higher* bucket (exactly 20000 → `'20-50k'`, not `'0-20k'`), a deliberate user decision, not an off-by-one.

`pbCardMatchesFilters(card, filters, cgComputeGrandTotals, getPipelineBudget, getClientName)` (2026-09) — pipeline board's filter-bar matcher: AND across `{search, ownerIds, clientIds, currencies, priceBuckets, includePtc}`, OR within each array's own selected values (empty = no restriction); reuses `pbGetVersionBudget` + the same fee/rate EUR-equivalent division `pbComputeColumnTotals` already does for column footers, so the price-bucket filter and the totals shown today can never silently diverge; `includePtc` toggles the bucketed total between fee-only (default) and fee+ptc; `getClientName` is injected (like the other two callbacks) to keep this module DOM/global-free. See `docs/pages/pipeline.md`'s "Filter bar (2026-09)" subsection, under "Current state", for the Vue-side wiring.

Loaded via `<script type="module">` on `pipeline.html`, before the inline `Vue.createApp` script.

## pipeline-year.js (2026-11-04, pipeline year cycle)

`PIPELINE_YEAR_KEY` (`'PDash_pipelineYear'`), `resolvePipelineYear({ urlYear, storedYear, availableYears, currentYear })`, `readStoredPipelineYear()` and `storePipelineYear(year)`. The resolution order is `urlYear`, `storedYear`, `currentYear`, the first available year; a year outside `availableYears` is skipped. The two storage helpers never throw. Loaded via `<script type="module">` (`?v=1`, `window.*` bridges) on `pipeline.html` only. Tests: `pipeline-year.test.js`.

## money.js (2026-10-01, money centralization cycle)

The single implementation of currency formatting and parsing (`<script type="module">`, `window.*` bridge for each export). Pure: the currency list (`window.__currencies` shape `{ code, symbol, locale, … }[]`, may be `undefined`/`[]`) is always passed in. Loaded by `pipeline`, `portfolio`, `program`, `costgrid`, `project-config`, `timesheets`, `planning` and the `master-*` pages (`master-clients`, `master-pipelines`, `master-roles`, `master-currencies`) (a vitest guard fails if a page that loads `core.js` and uses a money function lacks the tag, or if the `money.js?v=N` references diverge, or if `Intl.NumberFormat` appears outside `money.js`/`api/src/lib/money-format.js`).

- `currencyInfo(code, currencies)` → `{ code, symbol, locale, digits }`. A falsy code means `EUR`; a code not in the list falls back to `{ symbol: code (or '€' for EUR), locale: 'it-IT' }`; `digits` comes from `Intl` (`style: 'currency'`, e.g. JPY 0, most 2) with a `try/catch` defaulting to 2 (Intl throws on a non-ISO code such as a stray `€`).
- `formatMoney(amount, code, currencies, { rounded, symbol })` → `€ 1.234,50` (symbol + space + number in the locale of the currency). `useGrouping: 'always'`: the thousands separator is shown even for 4-digit amounts (some locales — it, es, pl, pt — skip it by default for 4 digits); `rounded` drops the decimals (`€ 1.235`); `symbol: false` (2026-11-04, Pipelines & POTs) returns the bare number, for cells whose currency is stated elsewhere; a non-finite amount renders as zero.
- `formatMoneyInput(amount, code, currencies, { keepZero })` → the bare number in the locale format, without symbol or grouping (`350,28`), `''` for ≤ 0/non-numeric (with `keepZero`, a 0 gives `'0'`): the text shown while a money `<input>` has focus, read back with `readMoneyInput` (this pair is what removed the x100 bug).
- `readMoneyInput(text, code, currencies, { stored })` → `null` for a blank text, `NaN` for an invalid text, else the number: what a Vue money `<input>` calls instead of `parseFloat`. Only the locale's group and decimal separators are accepted, groups have exactly 3 digits after the first (the locale's secondary group size for Indian grouping), at most the currency's decimals, no minus; the symbol or ISO code is accepted only at either end of the text; the space group separators (plain, NBSP, narrow NBSP) are interchangeable. `stored` is the amount the field was opened with: a text equal to it once rounded to the currency decimals returns `stored` unchanged. `moneyFormatExample(code, currencies)` → an example amount in the currency locale, the copy shown beside a refused input.

The former one-line wrappers (`fmtMoney` in `js/core.js`, `cgFmtCurrency` in `js/costgrid.js`, `pbFmtMoney` in `pipeline-calc.js`, the two `fmtAmtC` copies and `fmtAmount` in `config.html`) and the `currentCfg` global were removed (money wrapper cleanup): call sites call `formatMoney(amount, code, currencies)` directly, with the currency explicit (Vue pages expose `formatMoney` and `currencies` on the instance; `portfolio.html` uses a `dashCurrency` computed and EUR for the pinned summary). `pipeline-calc.js` `?v=7`. Tests: `money.test.js` (formatting, input text, round trip for it-IT/en-US/de-CH/sv-SE/hi-IN/ja-JP/ar-EG), `money-characterization.test.js` (pins the old wrappers' output), `money-guard.test.js`, `costgrid-currency-change.test.js` (see `docs/pages/costgrid.md`). Server twin: `docs/api/lib.md`'s `money-format.js`. Spec: `docs/superpowers/specs/2026-10-01-money-centralization-design.md`.

## notif-browser.js

Two pure decision functions behind the browser-notification feature (see `docs/js/notifications.md` for the full feature), both `vitest`-covered, both deliberately trivial so the one non-trivial-looking part of this feature stays testable — the rest (permission prompts, the actual `Notification` constructor, focus/click handling) is DOM/browser-API surface, verified manually instead.

`shouldShowBrowserNotification(permission, isPageVisible, optedOut = false)`: `permission === 'granted' && !isPageVisible && !optedOut` — whether an incoming SSE push should fire a native popup.

`getBrowserNotifBannerState(permission, optedOut)` (2026-09, added in a same-cycle fix after manual testing found the original "Enable" button never updated once permission was granted): returns `{ visible, label }` — `label: 'Enable'` when permission is `default` or the user has locally opted out despite a `granted` permission, `label: 'Disable'` when granted and not opted out, `visible: false` when the browser itself denied permission (nothing this app can do about that).

Loaded via `<script type="module">` on every one of the 10 authenticated pages that also load `js/notifications.js`.

## notification-url.js (2026-11-15, security cycle 1, S-01)

`notificationUrl(value, origin)` returns `value` when it is a valid notification link for `origin` (`location.origin`), otherwise `null`; an absent value (`null`, `undefined`, `''`) is `null` too. Valid: a path on the app (starts with `/`, not `//`), or an absolute `http(s)` URL whose parsed origin equals `origin`. Anything with a control character, a space or a `\`, longer than 2048 characters, or not a string is refused. Bridged as `window.notificationUrl`, read at call time by `js/notifications.js`'s `safeNotifUrl()` and by `terms.html`'s `?next=`. Server twin `api/src/lib/notification-url.js`; `js/lib/notification-url-guard.test.js` pins that the two agree and which consumers go through the rule. Loaded as a module on every page that loads `js/notifications.js`, and on `terms.html`.

## team-ui.js (2026-09-25, Team UX cycle)

Pure helpers for `team.html` (also loaded by `attribute-lists.html` since 2026-11-09, for `filterComboOptions` and `sessionProgress`; `<script type="module" src="js/lib/team-ui.js?v=N">`, each export bridged to `window` and read only inside computeds/methods, never at parse time). Spec `docs/superpowers/specs/2026-09-25-team-ux-design.md`, plan `docs/superpowers/plans/2026-09-25-team-ux.md`; tests in `js/lib/team-ui.test.js`.

`sortResources(list, key, dir = 'asc')`: returns a **new** array (input untouched). Keys: `name` (last name, then first), `email`, `role` (label, then code), `status` (active before anything else); an unknown key falls back to `name`. Comparison is case/accent-insensitive and numeric-aware (`localeCompare` with `sensitivity:'base'`, `numeric:true`); `null`/`undefined` count as `''`. `dir` (`'asc'|'desc'`) flips only the primary comparator — ties always fall back to name ascending, then to the original position, so switching direction never shuffles rows that compare equal.

`filterComboOptions(options, query)`: `options` is `[{ id, label }]`. An option is kept when **every** whitespace-separated token of the query is a substring of its label (case- and accent-insensitive via NFD + `\p{M}`), so "rossi mario" finds "Mario Rossi"; a blank/absent query returns a copy of all options; input order is preserved. Design refinement over the spec's plain "substring" (decided while planning).

### buildProfileTree (2026-09-25, Cycle 3c)

`buildProfileTree(profile, roles = [])` (bridged to `window.buildProfileTree`, `team-ui.js` is `?v=2` in `team.html`): turns a stored `resources.profile` into the tree the Experience profile tab renders, or `null` when the profile is absent or has no `totals`. Output `{ totals, computedAt, dimensions, roles }`: dimensions sorted by name, each with `untaggedHours` and `values[]` (`key`, `label`, `hours`, `share`, `last`, `projectCount`, `projects[]` = `{ code, name, hours, last, tasks[] }`), values and projects sorted by hours desc then name; role nodes carry `label` resolved from the `roles` list by code (fallback: the code) and their own `projects[]`. A code missing from `profile.projects` becomes a zero-hour node named by its code. Pure, never mutates its input; vitest cases in `js/lib/team-ui.test.js`. **2026-09-29 (profile descriptions cycle, `?v=5`):** the output also has `topics: [{ id, name, projectCount, projects[] }]` built from the API's resolved `profile.topics` (`[{ id, name, projectCodes }]`), sorted by project count desc then name; `[]` when the profile has none. See `docs/pages/team.md` and `docs/api/topics.md`.

### paginate, sortUnmatched, fold (Team UX polish cycle, 2026-09-28)

`team-ui.js` is `?v=4` in `team.html` (bumped twice this cycle — once for `paginate`/`sortUnmatched`, again when `fold` was exported mid-cycle after manual verification found the Unmatched search wasn't actually accent-insensitive as documented).

`paginate(items, page, pageSize)` (bridged to `window.paginate`): returns `{ pageItems, totalPages, page }`. `totalPages` is `Math.max(1, Math.ceil(items.length / pageSize))` — an empty list still reports 1 page, never 0; `page` is clamped into `[1, totalPages]` before slicing. Pure, never mutates `items`.

`sortUnmatched(list, key, dir = 'asc')` (bridged to `window.sortUnmatched`): same new-array/stable-tie-break contract as `sortResources`, but over `GET /api/resources/unmatched` rows instead of resources. Keys: `name` (`display_name`, via `fold`), `hours`, `projects` (both numeric, `Number(x) || 0` — not string comparison, so `9` sorts before `10`); an unknown key falls back to `hours`.

`fold(s)` (bridged to `window.foldText`, kept as the internal name `fold` for other functions in this module — already used by `filterComboOptions`): lowercases and strips accents (NFD + `\p{M}` removal) and trims. Exported (was previously a private helper) so `team.html`'s Unmatched-names search can use the same accent-insensitive matching the Team tab's search already had via `filterComboOptions`.

Used by `team.html` for: Team-tab pagination (wraps `sortedResources`, resets to page 1 only on `filterText`/`showInactive`/`sortKey`/`sortDir` changes — not on every list recompute, so editing/deactivating/deleting a row mid-page doesn't bounce the admin back to page 1); Unmatched-names search/sort/pagination (search and sort via `fold`/`sortUnmatched`, pagination resets on filter/sort/list-reload changes, since assign/ignore/rescan can shrink the queue); an expandable per-row project list (`GET /api/resources/unmatched`'s `project_list: [{code, name}]`, rendered "name (CODE)" — see `docs/api/resources.md`).

Spec `docs/superpowers/specs/2026-09-28-team-ux-polish-design.md`, plan `docs/superpowers/plans/2026-09-28-team-ux-polish.md`; vitest cases for all three in `js/lib/team-ui.test.js`.

`buildProfileTree` (2026-09-30, team assistant cycle) also returns `topicGroups: { direct, context, legacy }`: each topic node gains `hasProvenance`, `directHours`, `direct` and `context` (project-name children from `profile.topics[].direct/context.projectCodes`); `direct` holds nodes with provenance and at least one direct project, `context` those with at least one context project (a topic can appear in both), `legacy` those of a version-1 profile without provenance. `topics` (the flat list) is unchanged. Vitest cases in `team-ui.test.js`. Used by the "Direct experience" / "Project context" groups of the Experience tab (`docs/pages/team.md`).

**2026-11-08 (Team redesign):** the module imports `formatMonthText`/`formatDayText` from `./dates.js` and adds, each bridged to `window.<name>`: `resourceCounts(resources)` → `{ total, active, inactive }`; `filterResources(resources, { status, roleId, linked, text })` (status `active|inactive|all`, linked `any|linked|unlinked` on `user_id`, text with the page's former rule: case-insensitive, no accent folding); `sessionProgress(resolved, queueLength)` → `{ resolved, total, pct }`; `hoursBarPct(hours, maxHours)`; `isRecentMonth(ym, today, months)` (counted back from today's month); `profileMonthText(ym)` (`'YYYY-MM'` → `Dec 2025`, `—` otherwise); `profileCalcText(iso)` (local `Nov 4, 2026, 22:30`, `—` otherwise); `aliasRows(aliases, resources, { text, resolves })` (adds the resolved resource's name, role code and status; resolves `any|resource|ignored`); `candidateChips(unmatchedRow, resources)` (skips ids no longer in `resources`); `topTopicIds(directTopics, n)`; `deleteSummary(resource, aliases)` → `{ count, names }`. Spec `docs/superpowers/specs/2026-11-08-team-redesign-design.md`; tests in `js/lib/team-ui.test.js`.

**2026-11-09 (team roles task level):** in `buildProfileTree` every task node carries `topics` (`[{ id, name }]` from the API, `[]` when absent). A role's project node takes `hours` and `tasks` from `r.byProject[code]` (profile version 3, `docs/api/profile-engine.md`); without it (version 2) it is the project node with the project total and `tasks: []`. Role projects are sorted by those hours, desc then name. Vitest cases "v3: role → project…" and "v2: role → project…" in `team-ui.test.js`.

## profile-jobs-ui.js (Cycle 3d, 2026-09-28)

Pure helpers for `profile-jobs.html` (only page that loads it, `<script type="module" src="js/lib/profile-jobs-ui.js?v=2">`, bridged to `window.*`). `filterJobProjects(list, { search, status })` (every whitespace-separated search token matches code or name, case/accent-insensitive), `sortJobProjects(list, key, dir)` (`'code'` numeric-aware, `'status'` by severity order error>queued>unprocessed>updated, `'lastProcessed'` with never-processed rows always last), `jobStatusLabel`/`jobStatusClass`, `describeNextRun(schedule, project?)`, `formatDateTime`, `formatDuration`; since the 2026-11-05 Timesheets redesign also `formatTimeShort` (local `HH:MM`), `describeNextRunShort(schedule, project)` (the "Next HH:MM" / "Next paused" / "Next within 60 s" line, empty for a code not in the queue) and `settingsState(form, saved)` (`{ dirty, valid, canSave }` of the settings drawer; the accepted interval range is pinned by `js/lib/profile-jobs-ui.test.js`). Spec `docs/superpowers/specs/2026-09-26-profile-jobs-console-design.md`, plan `docs/superpowers/plans/2026-09-26-profile-jobs-console.md`; tests in `js/lib/profile-jobs-ui.test.js`.

## timesheets-list.js (2026-11-05, Timesheets redesign)

Pure helpers for `timesheets.html`'s Actuals list, bridged to `window.*`: `filterTimesheetRows(rows, { year, clients, projects, code })` (year `0` = all years, code a case-insensitive substring), `hasActiveFilters(filters)`, `filterOptions(rows, field)` (the Client / Project checklist values, in the groups' case-insensitive order), `nextSortState({ sortBy, sortDir }, field)` (asc → desc → none) and `groupTimesheetRows(rows, { sortBy, sortDir })` (`{ key, label, rows, codes, totalRows }` per client, alphabetical, reversed by a descending client sort, `NO_CLIENT_LABEL` "No client" always last; a project or code sort orders the rows inside each group, an empty value last; no sort keeps the server order). Spec `docs/superpowers/specs/2026-11-05-timesheets-redesign-design.md`; tests in `js/lib/timesheets-list.test.js`.

## team-assistant-ui.js (Planning team assistant cycle, 2026-09-30)

Pure formatting helpers for the Team assistant panel in `planning.html` (only page that loads it, `<script type="module" src="js/lib/team-assistant-ui.js?v=3">`, bridged to `window.*`). `renderChatText(text)` (model text is untrusted: HTML-escapes first, then allows only `**bold**` and line breaks), `rowView(row)` (formats one table row from `/rank`'s `rows[]`: score to one decimal, hours rounded, tags/projects/tasks/topics lists with "—" for empty, free hours as "N avg / M min", current load, hours on the project, flags, rationale), `projectOptions(projects)` (the selector's options: projects with a not-completed task that has a role and sold hours above 0), `starterPrompts(roles)` (five starter sentences, the availability one naming the first required role) and `tableTitle(key)` ("Best team" / "Alternative team" / "Available team"). Two more guard the request/response round trip: `isStaleResponse(requestedProjectId, currentProjectId)` — true when the two differ, so a reply that arrives after the user has switched project is dropped instead of rendered against the wrong project; `chatPayload(messages)` — what `/chat` actually receives, the last 20 non-`local` exchanges reduced to `{ role, content }`, so locally generated error bubbles never travel back to the server. Vitest cases in `team-assistant-ui.test.js`. Backend: `docs/api/planning-assistant.md`; page: `docs/pages/planning.md`.

## project-push-result.js (save-error message) — deleted 2026-11-18

Deleted by save-contract cycle 3 with its test: the project Save and Generate are each one transaction, so there is no partial result left to summarise (`_saveProject`, `_generateProject` in [docs/js/api-sync.md](api-sync.md)). What it did: `summarizePushResult(failed)` (2026-09-30): turns the `failed` list of `_pushProjectToApiDetailed()` (`js/api-sync.js`) into `{ ok, message }` — "Save failed: <parts> (was|were) not saved. Fix the issue and press Save again." with readable labels (project details, tasks, phasing, PTC, monthly planning, role groups; unknown parts fall back to the raw name). When a failed part carries a `code` of `DATE_RULE`, `PROJECT_RULE`, `STRUCTURE_RULE` or `MONEY_RULE` and a `reason`, the message ends with ` Reason: <the server's message>`. `summarizeGenerateResult(projectName, failed)` returns `''` when nothing but `project` failed, else `Project "<name>" was created, but its <parts> (was|were) not saved.` with the same labels, verb agreement and ` Reason: …` suffix (first failure with a listed code); it is called by `cgDoGenerateProject`. `project-config.html`, `costgrid.html` and `pipeline.html` load it (bridged to `window.summarizePushResult` and `window.summarizeGenerateResult`, read only inside handlers). Vitest cases in `project-push-result.test.js`; page: `docs/pages/project-config.md`.

(2026-10-28, dates C4) A lone `project` failure says the other sections were not attempted: "Save failed: project details were not saved, so tasks, phasing, PTC, monthly planning and role groups were not attempted. Fix the issue and press Save again."; a `tasks` failure that carried the project period (`withPeriod`) is labelled "tasks and the project period".

## config-form-calc.js (project-config helpers)

(2026-11-13, backlog cycle 3 follow-up) `sumWithinMonths(values, months)` (bridged to `window.sumWithinMonths`) adds `values[ym]` for each `ym` of `months` whose value is a finite number. `project-config.html`'s `phasingSum` and `planningSum` call it with `projectMonths`, so a month key left outside the project period after it is narrowed is not part of the sums that `phasingBalance` checks; the key stays stored and the server tolerates it. `?v=8`.

`keepDistribution(dist, months, inverted = false)` (2026-10-28, dates C4) is the distribution a task keeps when its dates change (`rebuildTaskDist` in `project-config.html`): only the months still in the range, a single month at 100; an empty month list keeps the distribution only when `inverted` (the caller passes `window.periodError(...) !== null`), so a transient start > end no longer wipes it while a cleared date still resets it. `?v=4`.

`deriveDistribution` (2026-10-26, dates C3) also returns `outsideBudget` and `outsideHours`: the part of the tasks without a valid monthly distribution that lies outside the project months. Day counts are rounded, so a daylight-saving change does not move a fraction.

Derive/Reforecast distribution maths for `project-config.html` (`deriveDistribution`, `reforecastDistribution`) plus, since 2026-09-30, `isProjectDirty(savedJson, project)` — true when `JSON.stringify(project)` differs from the snapshot taken after load/save, false when either is null; drives the leave-page prompt (see `docs/pages/project-config.md`). Only `project-config.html` loads it. `team-assistant-ui.js` gained `selectionStillValid` and `shouldSendOnEnter` the same day (see `docs/pages/planning.md`).

Both `deriveDistribution` and `reforecastDistribution` take a last parameter `digits` (default 2, the currency's decimals; `project-config.html` passes them) and round every monthly value to it, past months of a reforecast included.

`reforecastDistribution` (2026-11-05, reforecast net remaining) writes every actual row of a billable task into its month unreduced and distributes the project's net remaining (`max(0, sold − consumed)`, budget and hours separately) over the months from `currentYm` on, shared among the tasks with an open month in proportion to their own margin. Consumed counts every row at any date; a role missing from the task takes the first resource's rate. A month that nets negative is carried onto the earlier months, then the later ones. It returns, besides the former fields, `consumedBudget`, `consumedHours`, `soldBudget`, `soldHours`, `overBudget`, `overHours` (compared at `digits` and at 0.01 h); `remainingBudget`/`remainingHours` are the net remaining, `distributedRemainingHours` the net remaining as rounded in the open months (0 with none), and `distError` is always `null`. Decisions: `docs/superpowers/specs/2026-11-05-reforecast-net-remaining-design.md`.

`spreadEvenly(months)`, `splitState(distribution, months)` and `phasingBalance(sum, total, decimals)` (2026-11-02, project-config redesign) back the task table and the phasing card: an even split at two decimals with the last month taking the rounding; the state of a split (valid within 0.5 of 100 like the calculations, shown as `100%` within 0.05, label and tone of its pill); whether a phasing series adds up to its total within half a unit of the last decimal shown. `splitNeedsFix(task, months)` is true for a task longer than a month, not completed, whose split is not valid: the one rule behind the split warning, the Tasks dot and Spread all evenly.

## project-rules.js (2026-10-01, project currency lock cycle)

Browser side of the project currency lock (`?v=1`, `<script type="module">`, `window.*` bridges, loaded only by `costgrid.html`, `project-config.html` and `portfolio.html`; a vitest guard checks that the three pages load it and use it). `DIRECT_PROJECT_CREATION_ENABLED` (`false`, the UI's single switch-back point, keep in sync with `api/src/lib/project-rules.js`), `PROJECT_RULE_MESSAGES` (`costgridCurrency`, `projectConfigCurrency`, `directCreation`: the approved texts) and `versionCurrencyLocked(linkedProjects)` (true when a project is linked). The server is the authority (`docs/api/lib.md`); this only drives what the UI shows. Tests: `project-rules.test.js`, `project-rules-guard.test.js`.

## cg-controls-calc.js (2026-10-07, Cost Grid fidelity cycle)

Documented with the components it serves, not here: [docs/js/cg-controls.md](cg-controls.md). It is a module of `js/lib/` like the others (`?v=1`, pure, vitest-covered via `cg-controls-calc.test.js`), so it belongs in this index — the detail just lives next to `js/cg-controls.js`, whose three Vue controls are its only consumer.

## handbook.js (2026-11-11, handbook viewer cycle 1)

The pure logic of `help.html` (document visibility, payload and fence checks, test-case state), bridged to `window.*`. Detail: [docs/pages/help.md](../pages/help.md). `fenceBlocks` is also exported (2026-11-12, handbook-diagrams) for `scripts/lib/mermaid-facts.mjs`, which reads the names written in the Mermaid blocks of `handbook/restricted/ARCHITECTURE.md`; it has no `window` bridge.

## test-cases-parse.js (2026-10-09, TEST_CASES.md as the single source)

Turns `handbook/restricted/TEST_CASES.md` into the data `help.html` renders for the `test-cases` renderer (`js/lib/handbook.js` also imports it). Loaded by that page, as a module (`import { parseTestCases, formatCell } from './js/lib/test-cases-parse.js?v=3'`) — the one `js/lib/` module with **no** `window.` bridge, since its consumers (`help.html`, `js/lib/handbook.js`) are modules.

`parseTestCases(markdown)` returns `{ updated, sections, warnings }`: `updated` is the `**Updated:**` line of the preamble, `sections` is `{ id, title, cases }` with `id` a slug of the title (deduplicated; used only for the sidebar filter and the block's DOM id, never persisted), and each case is `{ id, scenario, steps, expected, auto, sub }`. `auto` is `'api'` for a bare ✓, `'vitest'` for `✓ (vitest)`, `null` for an empty cell — the page renders the two as different badges. A `###` heading is not a section: it sets `case.sub`, which the page turns into a sub-title when it changes. Both table shapes present in the file are accepted, with and without `Steps`, read from the header row rather than assumed. The input is BOM-stripped, split on `/\r?\n/` (CRLF-safe) and cleared of HTML comments, which a Markdown reader never shows.

**Tolerant, never throwing.** A row whose cell count disagrees with its header, a duplicate case id, an unrecognised table header and an orphan `###` each append a line to `warnings` and the parse continues; the page lists them in an amber band above the content. A malformed file degrades the page instead of blanking it.

**Two facts about the consuming page** (`help.html`, see [docs/pages/help.md](../pages/help.md); they were written for its predecessor `test-cases.html`). First: the page judges the `fetch` of `TEST_CASES.md` by its **payload** as well as `res.ok` — nginx's 401 `error_page` redirects to the login page, which the `fetch` follows to a **200 with HTML**, so a "simplification" to `res.ok` silently accepts a login page as the test file and renders an empty checklist. Second: per-case tick state is stored under the single `localStorage` key `pdash_test_state_v1`, keyed by case id — which is why a case id is never renumbered once published (the §29 `PL-01..PL-09` → `PCL-01..PCL-09` rename was a deliberate collision fix, not a precedent).

`formatCell(text)` escapes `&`, `<`, `>` and `"` **first**, and only then turns a backtick span into `<code>` and `**x**` into `<strong>`. That order is the point: every value the page injects through `innerHTML` — case fields, section titles, case ids, warning text — now comes from a file, and that file contains `<aside class="pd-nav">` among other markup. An unbalanced marker is left as literal text.

Tests: `js/lib/test-cases-parse.test.js` — unit cases for each rule above, plus a characterization block that parses the real `handbook/restricted/TEST_CASES.md` and asserts zero warnings, no duplicate id, a non-empty `steps` on every case, and the **exact** case and section counts (read them in the test) — not a floor: a lower bound would let cases disappear while the suite stays green, so a `/sync-docs` run that legitimately adds a case must raise those two numbers on purpose. That block is what fails when a `/sync-docs` run writes Markdown the page cannot render. Spec: `docs/superpowers/specs/2026-10-09-test-cases-from-markdown-design.md`.

## icons.js (2026-10-16, header unification)

`ICON_PATHS` (the sidebar's former `NAV_ICON_PATHS` plus `portfolio.html`'s former `PF_ICON_PATHS` and the page head's icons; `maximize`/`minimize` added 2026-10-19 for planning's toolbar; `building`, `pencil`, `more`, `reset` added 2026-11-04 for Clients & groups), `iconSvg(name, size = 16, cls = '')` (an SVG string, `''` for an unknown name) and the Vue component `PhIcon` (`<ph-icon name size>`, registered by each page that uses it). Bridged as `window.ICON_PATHS`, `window.iconSvg`, `window.PhIcon`. Loaded as a module before `js/nav.js` on every page that calls `initNav`, since `navIcon()` reads `window.ICON_PATHS`; `js/lib/page-head-guard.test.js` pins that order. Some drawings exist under two names (`chevronLeft`/`chevron-left`, `gear`/`configure`), a known follow-up. Tests: `js/lib/icons.test.js`.

## master-clients.js (2026-11-04, Master Data Clients & groups)

Pure helpers of `master-clients.html` (`<script type="module">`, `window.*` bridge for each export). Imports `resolveRoleRate` from `costgrid-calc.js` and `readMoneyInput` from `money.js`.

- `filterClients(clients, groupsById, query)`: trimmed, case-insensitive match on the client's or its group's name, sorted by name. `groupSections(clients, groups)`: groups by name (empty ones too), then `{ group: null }` only when a client has no group.
- `customRateCount(ratecard)`: entries with a EUR rate or a non-null override. `roleFamily(code)` / `sortFamilies(names)`: the code prefix before the first " - ", `Other` last.
- `cellSource({ row, code, currencies })` → `{ value, kind }`, `kind` one of `custom | agency | agency-currency | converted | missing`, resolved through `resolveRoleRate`. `rowIsCustom({ row, codes, currencies, saved })`: `saved` reads the opened/saved texts, so a row being edited keeps its place under "Only customized".
- `buildRatecardEntries(rows, currencies)` → `{ entries }` or `{ error: { code } }`: the body of the rate card save, moved unchanged from the former modal.
- `moveClient({ clientId, fromGroupId, toGroupId }, api)`: remove from the old group, assign to the new one; a failed assign re-assigns the old group and rethrows the original error. `groupNameError(name, groups, selfId)`.
- `readUrlState(search)` / `urlFor({ view, clientId })`: `?view=group` is By group, `?client=<id>` the rate card; both can be present.

Page behaviour: `docs/pages/config.md` "Clients & groups".

## master-pipelines.js (2026-11-04, Master Data Pipelines & POTs)

Pure helpers of `master-pipelines.html` (`<script type="module">`, `window.*` bridge for each export).

- `parseMdpUrl(search)` / `buildMdpUrl(state)`: the URL of the three levels (`?year=`, `&pot=`, `&phasing=proposal|project`); an invalid value reads as absent.
- `resolvePot(pots, id)`, `potCountByYear(pots)`, `potClientIds(pot, groups)`, `availableTargets(...)`: the POT list, its per-year count and the targets still free for a new POT.
- `achievement`, `gapToTarget`, `outsidePotCommitted(summary, pots)`: the summary tiles; the last returns `null` below one cent.
- `rowMonthAmount`, `rowCurrency`, `filterPhasingRows`, `phasingTotals(rows, months, mode)`, `stageCounts`: the phasing table; `eur` mode divides by `currencyRate || 1`, `original` gives one total row per currency.
- `mdpDrawerDismiss({ pyfShow, potfShow, hasDetails, loading, closeAll })` (2026-11-05): what a dismiss does to the side drawer — `'none'` while a save runs or nothing is open, `'close-drawer'` for the close button or the details alone, `'back-to-details'` from a POT form opened over the details, `'close-form'` otherwise.

Page behaviour: `docs/pages/config.md` "Pipelines & POTs".

## master-roles.js (2026-11-04, Master Data Roles & rates)

Pure helpers of `master-roles.html` (`<script type="module">`, `window.*` bridge for each export). Imports `resolveRoleRate` from `costgrid-calc.js`.

- `extractTeam(code)`: the prefix before the first " - ", else the first token (moved unchanged from the page). `isMissingRate(rate)`: `null`, `undefined` and `0` count as missing.
- `rateColumns(currencies)`: EUR first, then each active non-EUR currency in the order received. `filterRoles(roles, { query, missingOnly })` and `groupRoles(roles)` → `[{ team, roles, missing }]`, teams then labels with `localeCompare`.
- `fallbackRate(role, currency)`: the € rate × `current_rate` through `resolveRoleRate`, rounded to the currency's decimals; `null` without a € rate or a positive `current_rate`.
- `splitCode(code)` / `joinCode(team, role)`: Team + Role code over the single `code`; a code without " - " splits as `{ team: '', role: code }`. `teamOptions(roles)`: the distinct teams of `TEAM - ROLE` codes.

Page behaviour: `docs/pages/config.md` "Roles & rates".

## master-currencies.js (2026-11-05, Master Data Currencies)

Pure helpers of `master-currencies.html` (`<script type="module">`, `window.*` bridge for each export). Imports `formatDayText` from `dates.js`. Rates arrive as `pg` NUMERIC strings and are read with `Number()`.

- `formatRate(rate)`: `en`, no grouping, four to six decimals. `inverseRate(rate)`: `1 / rate` with four decimals, `''` for an invalid rate. `editText(rate)`: the text an edit opens with.
- `parseRateText(text)`: `null` for blank, `NaN` unless one optional `,` or `.` separator follows the digits. `isValidRate(n)`: within `RATE_MIN`..`RATE_MAX`, the range of the `DECIMAL(10,6)` rate columns; `rateError(n)`: the message for an invalid one, `null` when valid. `sameRate(a, b)`: equal at six decimals.
- `rateDelta(rows)` / `formatDelta(d)`: the change between the two newest history rows ("▲ 8.3%"), `null` with one row or a negligible change. `historyEntries(rows)` / `formatHistoryDelta(delta)`: the drawer's rows with `delta`, `noChange`, `activated`, `newest`.
- `pickableCurrencies(currencies, query)`: inactive non-EUR currencies, filtered on code, name or symbol. `formatRateDate(ts)` / `formatRateDateTime(ts)`: local date through `formatDayText`, plus `HH:MM`. `sparklinePoints(rows, w, h)`: the chart's polyline points, oldest first.
- `confirmReady(openedAt, now)` with `CONFIRM_DELAY_MS`: whether a Confirm press is a decision rather than the repeat of the press that opened the dialog. `sheetOnResize(isPhone, state)`: the bottom sheet to show after crossing the phone breakpoint.

Page behaviour: `docs/pages/config.md` "Currencies". Tests: `master-currencies.test.js`, `master-currencies-page-guard.test.js`.

## dates.js (2026-10-24, dates C1)

The single implementation of date validation, ordering and typed-text parsing for the browser (`<script type="module">`, `window.*` bridge for each export). Pure. Loaded by `costgrid.html`, `project-config.html`, `pipeline.html`, `portfolio.html` and `program.html` (every page that loads `api-sync.js` loads it too). Rules to keep: `CLAUDE.md`'s "Dates".

- `isMonth(v)`: `YYYYMM` is a real calendar month. `isDay(v)`: `YYYYMMDD` or `YYYY-MM-DD` is a real calendar day.
- `toYmd(v)`, `toIso(v)`: each accepts either day format and returns `YYYYMMDD` / `YYYY-MM-DD`, `null` for an invalid day.
- `monthFirstDay(ym)`, `monthLastDay(ym)`: the first and last day of a month.
- `isOrdered(start, end)`: start is not after end; an empty side is not checked, a non-empty invalid side makes it `false`.
- `periodError(start, end, { kind, label })`: the error message for an invalid or inverted period, `null` when valid.
- `parseDayText(text)`, `formatDayText(iso)`, `parseMonthText(text)`, `formatMonthText(ym)`: the typed text of the date pickers and back. Since 2026-10-24 (dates C2) the text is English with the month in letters — `Dec 1, 2025` (day, no leading zero) and `Dec 2025` — built from a fixed `MONTHS` array, never `Intl`/`toLocale*`. The parsers ignore case and edge spaces, collapse multiple spaces, and accept `Dec 1, 2025`, `Dec 1 2025`, `1 Dec 2025`, full month names and ISO (`2025-12-01`, `2025-12`); any other all-numeric form (`03/04/2026`, `04/2026`) and any non-existent date give `null`.
- `parseDateInput(text, { mode, min, max })`: reads the typed text of a picker and applies the `min`/`max` bounds; its messages are `Enter a date like Dec 1, 2025.`, `Enter a month like Dec 2025.`, `Must be on or after <min>.`, `Must be on or before <max>.`.
- `isWithin(value, min, max)`: bound check.
- (2026-11-23, backlog cycle 5, B-083) `actualDay(v)`: a timesheet (actual) date as a `Date`; `YYYY-MM-DD` is local midnight of that day (`new Date(y, m - 1, d)`), another non-empty value is `new Date(v)`, an empty one `null`. Read by `refreshTimesheetDataFromApi`; bridged as `window.actualDay`. The time-zone cases run in child Node processes with `TZ` set.
- (2026-10-26, dates C3) `taskPeriodError(start, end, periodStart, periodEnd, { label, parent })`: the error for a task date (`YYYYMMDD` or ISO) outside the parent period (`YYYYMM`, from the first day of the start month to the last day of the end month), `null` when inside, when the task has no valid date, or when a side of the period is empty. An invalid or inverted period gives "fix it before setting task dates". `parent` is `version` or `project`.
- (2026-10-26, dates C3) Browser only: `taskDateBounds(periodStart, periodEnd, twin, side)` returns the `{ min, max }` of a task date picker (the period, tightened by the task's other date); a twin that is itself outside the period does not narrow the picker, an inverted period still locks it. `periodBounds(taskDates, side, twin)` returns the `{ min, max }` of a period month picker (it must still contain every task date; the twin month bounds the other side). `outOfPeriodTasks(tasks, periodStart, periodEnd, parent)` returns `{ name, error }` for each `{ name, start, end }` task that leaves the period.

- (2026-11-13, backlog cycle 3) Browser only: `outOfPeriodMessage({ list, start, end, noun })` builds the out-of-period banner of `costgrid.html` and `project-config.html` (`noun` is `'proposal'` or `'project'`; `''` for an empty list, the first error for an invalid or inverted period); `outOfPeriodTasks` returns each task's opaque `ref`, which the pages compare by identity; `periodState(periodStart, periodEnd)` returns `{ invalid, range }` (`invalid`: a side is not a month or the period is inverted; `range`: `2026-04 – 2026-12`, an empty side as `…`), the one place that derives them, read by `taskPeriodError`, `outOfPeriodMessage` and `cgOutOfPeriodNotice`; `taskDateBounds` takes the raw twin in either day format; `parseDayText` also reads `Dec 1,2025`, `Dec 1st, 2025`, `1 Dec, 2025` and `Sept`. Every `?v=` of `dates.js` is 8, including the relative imports of `master-currencies.js`, `planning-rows.js`, `profile-ui.js` and `team-ui.js`.

Server twin: `docs/api/lib.md`'s `dates.js`. Tests: `dates.test.js`, `dates-guard.test.js`.

## profile-ui.js (2026-11, My profile page)

`PROFILE_SECTIONS`, `sectionFromHash(hash)` (a known `#id`, else `details`), `passwordFormState({ current, next, confirm }, context)` → `{ mismatch, ruleError, canSubmit }` (`ruleError` from `password-policy.js`'s `passwordError`, `''` while `next` is empty; 2026-11-17 the page's own `passwordStrength` was removed — the meter reads the twin's), `maskInitials(user)` (`?` without a name), `deviceExpiry(expiresAt, now)` → `{ soon, text }` (`expires in {n} days` under 10 days, else `expires {formatDayText}`; imports `./dates.js?v=4`). `PROFILE_SECTIONS` also holds `two-step` and `devices`. Bridged onto `window`; loaded by `profile.html`. Tests: `profile-ui.test.js`.

## password-policy.js (2026-11-17, password policy cycle)

Browser twin of `api/src/lib/password-policy.js` ([docs/api/lib.md](../api/lib.md)): the same constants, `contextTokens(context)` and `passwordError(password, context)` with the server's checks except the common-password list and the breach check — immediate feedback only, the server decides. Also `passwordStrength(password)` (0 empty, 1 while `passwordError` refuses it, then a level that grows with the length), `STRENGTH_LABELS`, `PASSWORD_HINT` and `PASSWORD_PLACEHOLDER`, the texts every new-password field shows. Bridged onto `window` (the minimum as `PASSWORD_MIN_LENGTH`); loaded by `activate.html`, `reset-password.html` and `profile.html`, and imported by `profile-ui.js`. Tests: `password-policy.test.js` (parity with the server module), `scripts/password-policy-guard.test.js`.

## otp.js (2026-11-10, two-step login)

`OTP_LENGTH` (6), `normalizeDigits(text)` (digits only, at most six), `applyInput(digits, index, text)` → `{ digits, focus }` (typing, paste and autofill fill from the box on, the rest is dropped), `applyKey(digits, index, key)` (Backspace empties the box or the previous one, arrows stay in 0..5, `null` for any other key), `isComplete(digits)`. Bridged onto `window`; used by `js/otp-input.js` on `login.html`. Tests: `otp.test.js`.

## md-subnav.js (2026-11-03, Master Data shell)

`MD_SECTIONS` (the Master Data sections in two groups), `SUBNAV_SETS` (`masterData`; since the 2026-11-05 Timesheets redesign `timesheets`: Actuals / Profile processing; since the 2026-11 My profile page `profile`, whose items link to hashes of `profile.html`, in the groups ACCOUNT, SECURITY and PRIVACY; `setSubnavChip(id, text)` puts a `.md-subnav-chip` pill on an item — a method name or a count — removed for an empty text or `'0'`, none on the phone selector; its CSS is in `css/profile.css`), `mdSubnavHtml(activeId, setId = 'masterData')` (the grouped link list plus the phone selector over a native `<select>` labelled "<set> section"; an unknown id marks nothing, an unknown set renders `masterData`), `mountMdSubnav(root = document)` (fills every `<nav class="md-subnav" data-md-active>` with the set named by its `data-subnav-set`, `masterData` when absent, and navigates on the select's `change`) and `setSubnavBadge(id, count, title)` (a warning pill on the item `id` and "N queued" on the phone selector row, whatever section is current; removed unless `count` is a positive integer); one module-level `pageshow` listener puts every phone select back on its current section. Imports `iconSvg` from `./icons.js` with the same `?v=` as the pages' tag. Runs `mountMdSubnav()` on load; bridged as `window.MD_SECTIONS`, `window.SUBNAV_SETS`, `window.mdSubnavHtml`, `window.mountMdSubnav`, `window.setSubnavBadge`. A group with no items is not rendered. Loaded after `icons.js` by the Master Data pages, `timesheets.html`, `profile-jobs.html` and `profile.html`. Detail of the shell: `docs/pages/config.md`. Tests: `md-subnav.test.js`, `master-data-guard.test.js`.

## user-admin-rules.js (2026-11-06, User Admin redesign)

Pure rules and list transforms behind `admin.html` (`<script type="module">`, bridged as `window.UserAdminRules`). Loaded by `admin.html` only. `rowKind(user, me)` (`self`, `anonymized`, `locked`, `normal`, in that precedence), `primaryAction` (`resend` / `enable` on normal rows), `menuGroups` (the Role / Access / Data items of the row menu — since 2026-11 Access opens with `edit-details` "Edit details…" on every normal row — each with `enabled` and, when not, the `reason` shown in place of the description; `[]` unless the row is normal), `statusCounts`, `filterUsers`, `sortUsers` (stable, `dir: null` keeps the API order), `nextSort`, `filterSummary`, plus `displayName`, `initials`, `isAnonymized` (null-safe on missing names), `isValidEmail` (the invite drawer's check, trimmed). On normal rows the enabled items equal what the page offered before the redesign; self, locked and anonymized rows offer no menu. Tests: `user-admin-rules.test.js` (its `currentActions` oracle transcribes the former template), `admin-page-guard.test.js`.

## slugify.js (2026-11-09, Attribute Lists redesign)

Client twin of `api/src/lib/slugify.js`, used by `attribute-lists.html` for the New list slug preview (`window.slugify`). The two must stay identical: `js/lib/slugify.test.js` compares their output on accents, symbols, spaces, the empty string and a long name.

## attribute-lists-ui.js (2026-11-09, Attribute Lists redesign)

Pure helpers for `attribute-lists.html`, bridged to `window`: `itemCounts(items, text)` and `filterItems(items, { status, text })` (search trimmed, case- and accent-insensitive), `topicCounts`, `filterTopics(topics, { status, text })` (proposed by usage then name, the others by name), `descriptionsText(n)`, `mergeTargetOptions(topics, source)` (combo options: approved, then proposed only for a proposed source; never the source or a rejected topic), `emptyItemsLine(status, text)`. Tests: `js/lib/attribute-lists-ui.test.js`.

## terms-html.js (2026-11-16, security cycle 7, U-01)

`safeTermsHtml(html)`, bridged to `window`: `window.DOMPurify.sanitize(html, CONFIG)` with `ALLOWED_TAGS` limited to text formatting, lists, links and simple tables, `ALLOWED_ATTR: ['href']`, and `ALLOWED_URI_REGEXP` admitting an app path (not `//`), `https:`, `http:` and `mailto:`; without a usable `window.DOMPurify` it returns the text escaped (`& < > "`); a non-string gives `''`. Used by `terms.html` and `privacy-notice.html` ([docs/pages/terms.md](../pages/terms.md)). DOMPurify is a root `devDependency` for the tests only. Tests: `js/lib/terms-html.test.js`, `js/lib/terms-html-guard.test.js`.

## cg-draft.js (2026-11-18, save-contract cycle 2)

The cost grid editor's draft against its base, bridged to `window`. `cgSavableState(draft)` → `{ header, structure }`: `header` has the Save route's fields (`label` from `versionLabel`, `pipeline`, `startDate`, `endDate`, `currency`, `note`, `ratecardId`, `clientId` with `'__unassigned__'` as `null`, `projectName`; a missing string is `''`), `structure` is `{ phases, roles }` with only what the route reads (hours keys sorted). `cgChangedHeader(base, draft)` → the header fields that differ (never `linkedProjects` or `status`); `cgStructureChanged(base, draft)` and `cgIsDirty(base, draft)` → booleans. The base is `cgSavableState` of the draft as opened or as adopted after a Save. Tests: `cg-draft.test.js`.

## project-draft.js (2026-11-18, save-contract cycle 3)

A project as `project-config.html` edits it, against its base, bridged to `window`. `projectSavable(project)` → `{ header, tasks, phasing, ptc, planning, groups }`: `header` has the project Save's fields (`name`, `code`, `programId`, `clientId` with a value that is not a UUID as `null`, `startDate`, `endDate`, `currency`, `pipeline`, `status`, `description`, `cgVersionId` from `costGridRef.versionId`; a missing string is `''`), and group entries without a role are dropped. `projectChanges(base, draft)` → the Save body without `version`: `header` with the changed fields only (so an unchanged stage is never sent), each section only when it changed; `projectIsDirty(base, draft)` → boolean. The base is `projectSavable` of the project as loaded or as adopted after a Save. Tests: `project-draft.test.js`.

## save.js (2026-11-17, save-contract cycle 1)

`apiSave(method, path, body, opts)`, bridged to `window`: writes through `window.apiFetch` (read at call time) and never rejects. It answers one outcome:

| `kind` | When | Fields |
|---|---|---|
| `ok` | a 2xx JSON answer, or an empty body (`data: null`) | `data` |
| `conflict` | `409` with `code: 'STALE'` | `message`, `version` |
| `rule` | an HTTP error whose `code` ends in `_RULE` | `code`, `message` |
| `error` | any other 4xx, JSON or not; a 401 (the redirect is already under way) | `status`, `message`, `data` (the parsed body, `null` when there is none) |
| `unknown` | timeout, network error, any 5xx (the write may have committed), a 2xx that is not JSON | `message`: "The server's answer was lost — the change may have been saved. Reload to check." |

The optional fourth argument `{ background: true }` keeps the write out of the save overlay (`apiFetch`'s `background`); the outcomes do not change. `message` is the server's `error`, else `HTTP <status>`. A `409` without `STALE` (a duplicate role code) is an `error`, not a `conflict`.

`saveAndReload(method, path, body, reload, opts)` and `SAVED_NOT_RELOADED`, both bridged to `window`: `saveAndReload` writes with `apiSave`, then runs `reload()` only after an `ok` or an `unknown` outcome. It answers the outcome plus `reloaded`: `true` when `reload()` does not throw and resolves a value other than `false`; with any other outcome `reload()` is not called and `reloaded` is `false`. A page shows `SAVED_NOT_RELOADED` ("Saved, but the list couldn't be reloaded. Reload the page to see the latest.") for an `ok` that is not `reloaded`, and `message` for an `unknown`.

`js/api.js`'s `apiFetch` tags what it throws: `status` and `data` on every HTTP error, `nonJson: true` (with `data: null` and `HTTP <status>`) for a body that is not JSON — a 2xx included, which is no longer handed back as data —, `timeout: true` on `Request timed out`, `network: true` on a rethrown fetch error. Overlay, 401 redirect and timeout are unchanged. `save.js` is loaded (module, before `js/nav.js`) by every page that calls `initNav` and by `terms.html`; `js/lib/nav-shell-guard.test.js` pins it. Tests: `js/lib/save.test.js`, `js/lib/save-overlay-trigger.test.js`; the rule that `js/` writes only through `apiSave`: `scripts/save-contract-guard.test.js`.

## tag-toggle.js (2026-11-19, save-contract cycle 4)

`tagToggle({ basePath, rows, itemId })`, bridged to `window`: writes one tag through `window.apiSave` in the background — `DELETE <basePath>/<itemId>` when `rows` (the page's current tag rows, each with `item_id`) has the item, `PUT` otherwise. `basePath` is `/projects/<id>/tags` or `/cost-grids/<cgId>/versions/<vId>/tags`. It answers `{ rows }` (the server's full tag list) on success, `{ message }` on any other outcome. Tests: `js/lib/tag-toggle.test.js`.

## cg-rates.js (2026-11-20, backlog cycle 5)

The cost grid's rate and PTC cells commit their text on blur, bridged to `window`. `commitMoneyCell(text, code, currencies, { stored })` → `{ kind: 'empty' }` (blank), `{ kind: 'invalid' }` (not an amount in the currency's locale) or `{ kind: 'value', value }`, over `readMoneyInput`. `invalidCellsMessage(count, code, currencies)` → the Save-block text naming the currency and `moneyFormatExample`, or `null` for 0 cells. `rateCardRow(role, baseline)` → `{ cells: [code, label, baseline | '—', rate, '✎ custom' | ''], isCustom }`, one row of the export's Rate Card sheet; the mark is the role's `rateIsCustom`, never a comparison of the rate with the baseline. Tests: `cg-rates.test.js`.
