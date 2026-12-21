# Brief — Pipeline reporting: Evolution views and Movements over the year

**Date:** 2026-12-21
**Scenario:** 2 (evolution of an existing feature), confirmed by the user
**Cycles:** two, in sequence — **E1 Evolution** (the Evolution card) and **E2 Movements over the year** (the Movements card). They share the month axis decision (Open question 1).
**Page:** `pipeline-reporting.html` (admin/sysadmin). Mock-up of the options discussed: https://claude.ai/artifact/Cc9C6GmzAA3QcgJDXasijR (option E = Lines; "Movements over the year" variant 1 = chosen grid).

## Current behavior

- **Evolution columns:** the last 12 `month_end` snapshots by `asOf`, then Today; `on_request` snapshots are filtered out (`js/lib/pipeline-evolution-chart.js:85-90`, `MAX_COLUMNS = 12` at :33). Each column is a stack of the four open stages; Weighted uses each snapshot's own weights (`stageValues`, called at :101).
- **Values shown:** one compact total above each column (`valueText`, :128) and an `aria-label` with date, total and target (:131); no per-stage value is visible. On a compact (phone) chart value labels are hidden (`COMPACT_BELOW`).
- **Click on a column:** `selectAsOf(c.id)` (`pipeline-reporting.html:245`) — As of moves to that snapshot, Compare defaults to the month-end before it, and Movements recompute.
- **No other view:** the Evolution card has no table and no alternative chart (`pipeline-reporting.html:218-260`).
- **Movements:** seven exclusive rows between Compare and As of (`pipeline-reporting.html:281-317`, rows from `js/lib/pipeline-movements.js`); an expanded row lists its deals, each name a button opening the deal history drawer (`:303`). There is no per-month view of a deal's stage outside that drawer.
- **Draft:** a proposal whose reference version is Draft is not a deal row (`api/src/services/pipeline-snapshots.js:23-34`, `dealRowsSql`), so it is in no snapshot, no reading and no total; a deal moved back to Draft is a **Removed** movement (`js/lib/pipeline-movements.js:12`); the drawer shows "Not in the pipeline" for it and never a Draft stage.
- **Snapshot data available:** `pipeline_snapshot_deals` holds, per snapshot, every deal's stage, fee, currency and EUR value; read routes are `GET /api/pipeline-snapshots`, `/api/pipeline-reporting/reading|deals|phasing|deal-history` (`api/src/routes/pipeline-snapshots.js:28-117`). On the main stack no snapshot exists yet; the first automatic one is the 2026-12-31 month end.

## Expected behavior

### E1 — Evolution card

1. **Column detail.** Hovering or focusing a column shows an HTML popover with an enlarged stack: each stage with its amount and share of the column, the weight in Weighted, the total, the target in force and the gap. Clicking a column keeps setting As of (as today) and pins the same detail between the chart and Movements, with a close control. On touch, a tap does what a click does; nothing is hover-only.
2. **Chart | Table.** A switch inside the card. Table: one row per drawn snapshot plus Today, newest first; columns per stage, Total or Weighted (following the head's reading), target in force; a row click does what a column click does.
3. **Include on-request snapshots.** A check, off by default, that adds the on-request snapshots to the chart and the table, drawn distinctly from month-ends.
4. **Lines.** A third view: one line per stage on one chart, same scale, months on the x axis, direct labels at the line ends; SIP dashed (it cannot be striped).

### E2 — Movements over the year

5. **Grid view in the Movements card**, switchable with the current view ("Between dates" | "Over the year"): rows = the deals of the pipeline year; columns = the months of the year plus Today; each cell = the deal's stage at that month end, the stage label **repeated in every month** (mock-up variant 1), in its stage colour; a mark when the fee changed in that month; "—" when the deal was not in the pipeline that month.
6. Leading columns: deal name (stays visible on horizontal scroll), client, current fee.
7. A row click opens the existing deal history drawer.
8. Sort (at least by current stage, fee, months in the current stage) and filter (by stage, by client).
9. A read-only route returning the grid for a year in one request, from `pipeline_snapshot_deals`.

### Both cycles

- **Draft never appears in any report; a deal always starts from SIP.** A month in which the deal was Draft is shown like a month before it existed.
- Values are real (fees), never weighted on a single deal; text from the server is rendered as text only.

## Constraints

- Admin/sysadmin only, like the page; every new route `requireAuth, requireAdmin`.
- No build step; Vue from the CDN; pure models in `js/lib/` with vitest tests; SVG drawn by hand (no chart library), tokens only (`--pipeline-<stage>-*`), money via `js/lib/money.js`, dates via `js/lib/dates.js`.
- Writes: none. Reads only.
- Cache-busting `?v=` on every versioned file changed; Save contract and CSP rules of `CLAUDE.md` unchanged.
- Small screens: tablet and phone layouts as the rest of the page; the grid scrolls inside its card, no page-level horizontal scroll.
- History fills only from the first month-end snapshot onward.
- **Security surface:** yes — route (a new read route in E2), rendering of user data (deal, client names in the grid, table and popover).

## Acceptance criteria

E1
1. Hovering or focusing a column shows the per-stage amounts, shares, total, target and gap of that column; Esc or moving away hides it.
2. Clicking a column sets As of to it and shows the same detail pinned above Movements, with a close control; Movements reflect the new As of.
3. The Table view lists the same snapshots as the chart, newest first, with per-stage values, total (or weighted) and target; a row click sets As of.
4. With "Include on-request snapshots" off, only month-ends (and Today) appear in chart and table; with it on, on-request snapshots appear too, visibly marked.
5. The Lines view draws one line per open stage on one scale over the months, with labels at the line ends.
6. No Draft stage appears in any view.

E2
7. "Over the year" shows one row per deal of the year and one column per month plus Today; each cell shows the stage label of that month end, repeated when unchanged; months without the deal show "—".
8. A fee change in a month is marked in that cell.
9. Clicking a row opens the deal history drawer of that deal.
10. Sorting and stage/client filters change the rows as labelled.
11. The new route answers 401 without a session and 403 for a `user`.
12. At 1024px and 390px the grid scrolls inside its card with the name column visible; the page itself never scrolls horizontally.

## Explicitly excluded scope (confirmed by the user)

- The flows view (Sankey, option D), a separate 100% stacked view (option A) and small multiples with separate scales (option C).
- Rebuilding a month's stage from `change_log` before the first month-end snapshot.
- Exports (XLSX/CSV) of the Evolution table and of the year grid.
- The Clients tab, owner and POT filters (cycle 6 of the series).

## Open questions for /brainstorming

1. **Month axis (shared by Lines and the grid):** January–December of the pipeline year (future months empty) or the last 12 month-ends as the chart does today; and, for a pipeline year whose deals exist in the previous calendar year, whether those months are shown.
2. **Amount | Mix** for the Lines view (lines as share of the total) and an optional **Lost** line (Canceled accumulated): wanted, and in which views.
3. How the view switches combine in the card (Stacked | Lines | Table, plus Amount | Mix) and which ones the URL keeps.
4. With on-request snapshots included: how many columns the 12-column limit counts, and how several on-request snapshots on the same day are drawn.
5. Where the pinned detail sits on a phone, and whether it replaces the chart there.
6. Grid: whether "Today" duplicates the current month's column when today is a month end; and what a "fee changed" mark compares (the previous month end, or any change inside the month).
7. Grid: rows of deals that left the year (Canceled, moved to another year) — kept with "Lost"/"—", or hidden by default.
8. Grid size: expected number of deals per year, and whether paging or a row limit is needed.
