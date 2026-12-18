# Brief — Pipeline reporting: pipeline target, stage weights, snapshots (Claude Code handoff)

**Goal:** add a manual **pipeline target** with a dated history, global **stage weights**, month-end **snapshots**, and a new admin page **Pipeline reporting** that reads them. Master Data · Pipelines & POTs gains the target and weights at list level only. Everything else in the app stays as it is.

Design brief this handoff implements: `2026-12-17-brief-claude-design-pipeline-reporting.md` (same folder, v2). Its §2 formulas are normative; this file adds the decisions taken on the boards and how to read them.

Pages touched: `master-pipelines.html` (list level, plus one link in the POT targets head) and one **new page** (name proposal: `pipeline-reporting.html`). Navigation gains one entry.

## 1. References

Boards are numbered **PR-n**. Each exists in two forms in this folder:

- `boards/PR-xx.html`: static render of the board, opens in any browser, no runtime. Use it to see the state; `boards/index.html` is the whole section page with the board notes (Italian).
- `source/*.dc.html`: the Claude Design source. Take exact values (copy, spacing, colours, sample data) from here. The state of each board is the attribute list in the table.

| Board | Source / state | Use it for |
|---|---|---|
| PR-1 | `PipelineReportingNav.dc.html` | Nav entry in open sidebar, collapsed rail, small-screen bar |
| PR-2 | `MDPipelinesTarget.dc.html` (default) | List: Pipeline target column, row actions, Stage weights card, legacy "Set a target" notice (Pipeline 2026) |
| PR-3 | `MDPipelinesTarget.dc.html`, `screen=adding` | New year row with required Target (EUR) |
| PR-4 | `MDPipelinesTarget.dc.html`, `screen=edit` | Edit pipeline target under the row, date picker with past days disabled |
| PR-5 | `MDPipelinesTarget.dc.html`, `screen=history` | Target history under the row (Scheduled / In force pills) |
| PR-6 | `MDPipelinesTarget.dc.html`, `screen=weights` | Stage weights editing with inline error |
| PR-6b | `MDPipelinesTarget.dc.html`, `screen=confirm` | Confirm dialog before saving weights |
| PR-7a | `MDPipelinesTarget.dc.html`, `screen=menu` | "⋯" menu: Open in Pipeline reporting, Delete; no phasing entries |
| PR-7b | `MDPipelinesTarget.dc.html`, `screen=head` | POT targets head: phasing buttons removed, one secondary link |
| PR-8 | `MDPipelinesTargetResponsive.dc.html` | Master Data list on tablet and phone, Edit target as bottom sheet |
| PR-9 | `PipelineReporting.dc.html` (default) | Overview, Total reading, today vs Nov 30 (Over target state) |
| PR-10 | `mode=weighted move=new` | Overview, Weighted reading, a movement row expanded |
| PR-11 | `asOf=oct cmp=aug` | Past snapshot, read-only banner, "Target changed" note |
| PR-12a / 12b | `menu=asof` / `menu=year` | As of menu, year menu |
| PR-13 | `drawer=true move=won` | Deal history drawer |
| PR-14 | `modal=true` | Take snapshot modal |
| PR-15 | `tab=clients client=bay menu=proj` | Clients by client, POT row expanded, Linked projects menu, GBP deal |
| PR-16 | `tab=clients client=nopot` | No POT → clients → proposals (two levels) |
| PR-17 | `tab=clients group=owner` | Clients by owner |
| PR-18 | `tab=phasing` | Phasing with Forecast evolution |
| PR-19 | `tab=snapshots` | Snapshots table, Late pill, Target history card |
| PR-20 | `mode=weighted cap=true` | **Rejected** chart variant (P3), reference only |
| PR-21…24 | `PipelineReportingResponsive.dc.html`, `view=overview / clients / phasing / compact` | Tablet 1024×768 and phone 390×844 |
| PR-25a…h | `state=loading / nosnap / single / nodeals / error / failedsnap / weights / scheduled` | States (§9) |

Sample data (Pipeline 2027, target € 12.000.000, clients, owners, movements, snapshots) is illustrative and internally consistent; the formulas are normative, not the numbers. The rendered boards may show rendering artifacts (fixed board heights cropping long pages); they are not part of the design.

## 2. Precedence

The app's current rules win over the boards for everything this brief does not change: money formatting (`js/lib/money.js`), dates and the date picker (`js/lib/dates.js`, `<cg-date-picker>` from `js/cg-controls.js`), tokens (`css/tokens.css`, stage tokens `--pipeline-<stage>-bg/-color`), the save contract, the page shell, the `.ph` page head and the navigation rules. Board hex values map to the closest token. Where the boards and the design brief differ, the decisions in §3 win.

## 3. Decisions taken on the boards (Dec 18, 2026)

1. **P1 naming:** "To be identified" is used only for the pipeline-level gap, always with its reading suffix ("To be identified · weighted" / "· total"). The General POT "Unassigned / To be Identified" will be renamed "General target · unassigned clients" in the cycle that touches the POT page — **not in this cycle**. The two labels never appear together on the new page.
2. **P2:** Stage weights are a card under the Pipelines list (PR-2), edited in place.
3. **P3:** the evolution chart has **no** "To be identified" cap. The stepped target line shows the gap.
4. **P4:** four URL-driven tabs: Overview · Clients · Phasing · Snapshots.
5. **First target revision** is created with the pipeline: the new-year row asks only for the amount; the revision gets the pipeline's creation date as effective date and no reason (shown as "Initial target · set when the pipeline was created"). From the second revision on, reason and effective date are required.
6. **Effective date** is today or later, never in the past (client and server). A revision with a future date is "scheduled".
7. **Coverage** is written with the EUR locale's decimal separator: "1,33x". Use `Math.round(x * 100) / 100` before formatting (1.325 must show 1,33).
8. **Saving stage weights** goes through the shared confirm dialog (PR-6b).
9. **Weights never apply to a single deal, POT or client row.** Clients, Phasing, Movements and Deal history show real values only.

## 4. Data model (requirements; the spec decides tables and routes)

**Pipeline target revisions**, per pipeline year: amount (EUR, fees), effective date, reason (null only for the first), entered at, entered by. Target in force at date D = the revision with the latest effective date ≤ D. Revisions are append-only. Creating a pipeline year without a target is refused (`POST /api/pipeline-years` must require it; money checked with `amountError`, date with the dates module).

**Legacy pipelines** (created before this cycle) have no revision. Admin pages show "Set a target to see the gap" with a Set target action (PR-2, PR-8); the first revision set this way follows the edit rules (reason + effective date ≥ today). The spec confirms this.

**Stage weights:** one global setting: SIP, Expected, Anticipated, Committed in 0–100, each ≥ the previous; Draft and Canceled fixed at 0. Store last changed by / at. Validate on the server too. Defaults: 1 · 70 · 90 · 100.

**Snapshots:** as-of date, kind (month-end / on request), optional label, taken at, taken by (or automatic), and per deal: version, stage, fee, currency, EUR value, weight in force; plus the monthly phasing of proposals and projects. Taken automatically at each month-end and on request; never edited or deleted. A month-end snapshot that fails is retried on request; a snapshot taken more than one day after its as-of date is **Late**.

"Today" is the live reading, not a snapshot.

## 5. Definitions (from design brief §2, unchanged)

- Deals of a pipeline = proposals with that pipeline year; SIP, Expected, Anticipated, Committed count; Draft and Canceled never do.
- Amount = fees only, EUR at the version's rate (same conversion as today's phasing: local amount / `currencyRate`).
- Total amount = Σ fees of the four stages. Weighted amount = Σ (stage total × stage weight).
- Achievement = amount shown by the switch / target in force. To be identified = max(0, target − amount shown), labelled with the reading; if reached, "Over target" + surplus in green.
- Coverage = Total amount / target, always on Total.
- POT targets and their achievement are unchanged (C + A / POT target). Unallocated target = pipeline target − Σ POT targets.
- A past snapshot is read with the weights stored in it.

## 6. Master Data · Pipelines & POTs (PR-2 … PR-8)

- **List columns:** Pipeline · Visibility · **Pipeline target** (amount + "since <effective date>") · POT target (unchanged, Σ POTs) · Achievement · C + A (unchanged) · POTs · actions. The two targets are not reconciled.
- **Row actions:** POT targets →, Edit pipeline target (pencil), Target history (clock), "⋯".
- **"⋯" menu:** Open in Pipeline reporting, divider, Delete pipeline (current rule). The two phasing entries are removed.
- **New year row (PR-3):** Year + **Target (EUR)** required; Create disabled while empty, hint "Enter the 2028 target to create the pipeline."; still created Hidden.
- **Edit pipeline target (PR-4):** inline under the row (pattern of the POT Edit target): new amount, Reason (required, "saved in the target history"), Effective date (required, `<cg-date-picker>` with `min` = today; past days visible but disabled, hint "Today or later. Earlier dates can't be chosen, so the target in force on a past date never changes."). Current target shown as reference. Update target enabled only when valid. A future date shows the "scheduled" note.
- **Target history (PR-5):** inline under the row: effective date (+ Scheduled / In force pill), amount, change, reason, who + entered on. Newest first.
- **Stage weights card (PR-2, PR-6, PR-6b):** six tiles in stage colours (Draft and Canceled fixed, "outside every total"), Edit weights → inputs with % suffix, inline error on the field that breaks the order ("Must be at least 95%, the Expected weight."), Save disabled while invalid; Save → confirm dialog "Save new stage weights?" with old → new weights. Copy: "Applies to every pipeline. Reports show a Weighted reading; snapshots keep the weights in force when they were taken." and "Last changed by … on …". No reason asked.
- **POT targets head (PR-7b):** remove the Proposal phasing / Project phasing buttons; add one secondary link "Open in Pipeline reporting". Summary, table and drawer unchanged.
- **The Master Data phasing views** stay in the code but have no entry point; they are removed in a later cycle.
- **Small screens (PR-8):** tablet keeps one column with both targets stacked, actions in "⋯"; phone cards; Edit target as bottom sheet.

## 7. Pipeline reporting page

Admin and sysadmin only (page, data routes and nav entry). Page shell, `.ph` head, `v-cloak` and all the shell rules of new pages apply.

**Nav (PR-1):** entry "Pipeline reporting" right after Planning in the main group, stroke icon (rising line with arrow, `M2 13.5h12M2.5 11l3.2-3.4 2.6 2L13.5 4M10.5 4h3v3`). Rail: tooltip. Small screens: a fourth tab before the divider. Non-admins see no change.

**Head:** title, subtitle "Pipeline 2027 · as of Dec 17, 2026" (+ "· read only" on a past date), year menu (Current / Closed / Hidden pills, hidden years included, "N offers"), **As of** menu (Today + every snapshot; on-request ones marked "On request" with their label; only snapshot dates selectable), **Total / Weighted** segmented control (default Total), **Take snapshot** (disabled on a past date). Tabs in the URL; the year, As of and switch should be in the URL too so a view can be shared.

**Total / Weighted** changes only the Overview aggregates. Clients and Phasing show the quiet note "Real values · weighting not applied here yet".

### 7.1 Overview (PR-9 … PR-14)

1. **Compare with** (default: the month-end snapshot before the As of date; disabled with "No earlier snapshot to compare with" when none).
2. **Tiles:** Pipeline target ("In force since …") · Committed ("% of target · N deals") · Total amount or Weighted amount ("N deals in four stages" / "Weights 1 · 70 · 90 · 100 %") · Coverage · To be identified / Over target (with reading suffix). Each shows the change vs the compared date with ▲/▼, green when favourable. When the target differs between the two dates, the last tile adds "Target changed € 11,0M → € 12,0M on <date>: part of this change is the target, not the deals". When the two snapshots have different weights, a note under the tiles says so; each date keeps its own weights.
3. **Progress bar:** stages in token colours (SIP striped), scaled to max(target, amount) × 1.04, hatched "To be identified" segment up to the target when below, navy target tick labelled "Target € 12,0M". Legend with count and amount per stage; in Weighted also "(stage total × weight)".
4. **Evolution chart:** one stacked column per **month-end** snapshot + Today; target line stepped per column (target in force at that date) with a magenta diamond and label at each change (reason on hover), a scheduled change drawn dashed beyond Today with a hollow diamond, target labelled at the right end, a "W" marker between two columns whose weights differ, Today marked. Clicking a column sets As of (banner "Viewing the Oct 31, 2026 snapshot · read only · Back to today"; inputs that write are disabled). On-request snapshots are not drawn.
5. **Movements** between the compared dates, real values: rows Lost, Won, New, Advanced, Moved back, Value changed, Removed — exclusive, priority in that order, each deal counted once in its stage row with both effects (design brief §4.1). Columns: deals, Total amount change. Rows with deals expand into: name (opens Deal history), client, from → to stage pills, fee change + note (e.g. "exchange rate only"). **Reconciliation line:** Total amount from → to with the delta (= sum of the rows) and Weighted amount from → to with its delta.
6. **Deal history drawer (PR-13):** 560px right drawer: name, client, POT, owner; tiles current stage / fee / in stage since; fee-over-time line; timeline of snapshots (square markers) and stage changes (magenta dots, who moved it, fee before → after); "Open cost grid ↗". No weighted value.
7. **Take snapshot (PR-14):** modal with optional label ("shown in the As of menu") and what is recorded; states that it cannot be edited or deleted.

### 7.2 Clients (PR-15 … PR-17)

- By client | By owner; filters Stage, Owner, Currency.
- **By client:** one row per POT (type pill Group / Client, GBP pill for foreign currency) + **No POT**. Columns: POT target, Committed, Anticipated, Total amount, POT achievement C + A (bar + %), actions **POT details** (existing drawer, read-only) and **Linked projects** (menu of projects → their reporting). A POT row expands into its proposals: name (link to the cost grid), owner, stage pill, fee, days in current stage.
- **No POT** has no target or achievement; it expands into its clients (deals, C, A, Total), and **each client expands into its proposals** with the same columns as a POT row (PR-16).
- Total row equals the pipeline's Total amount. Control line: "Unallocated target € … = Pipeline target € … − POT targets € …. POT targets no longer add up to the pipeline target."
- **By owner:** owner, deals, Committed, Anticipated, Total amount, share of Total. No target column.
- No flat table of all deals.

### 7.3 Phasing (PR-18)

Dated twin of today's proposal / project phasing (same toolbar: Proposal | Project, stage chips with counts, Client, POT, All in EUR | Original currency; same table) reading the As of date. Above the table, a quiet **Forecast evolution** line chart: the year's monthly phasing as of the last month-ends (dashed greys) and today (navy); past months in solid ink once the year starts. Counter button "N deals without dates are not phased" opening the list. Reserved space in the toolbar for a future Total / Weighted switch; no export in this cycle.

### 7.4 Snapshots (PR-19)

Line "Snapshots are taken at every month-end and on request. They are never edited or deleted." Table: as of, kind pill (Month-end / On request), Late / Failed pills, label, taken at + by, deals, Total, Weighted, weights "1 · 70 · 90 · 100" (SIP · Expected · Anticipated · Committed). Card **Target history** (read-only, same data as Master Data, "Edited in Master Data"). A failed month-end snapshot: banner with **Retry snapshot** (PR-25f).

## 8. Small screens (PR-21 … PR-24)

Sidebar ≥ 1024px, icon bar below; touch targets 44px. Tablet: rail, Take snapshot as icon button with tooltip, five tiles on one row, tables keep columns with horizontal scroll where needed (phasing: proposal column fixed). Phone: year and As of side by side, Total / Weighted full width, tiles in two columns (To be identified full width), Clients as cards, Phasing as monthly bars (tap a month → its proposals), Snapshots as cards with Take snapshot at the bottom, Deal history full screen.

## 9. States

Loading skeletons (animation off under `prefers-reduced-motion`); no snapshots yet (dashed notice with "Take first snapshot", chart shows only Today, Movements explains); a single snapshot (no comparison); pipeline with no deals; Over target; non-EUR deal; failed request (inline banner with Retry, no partial numbers, never `alert()`); read-only past date; legacy pipeline without target (admin pages only); weights changed between snapshots; scheduled target change.

## 10. Out of scope

Any change to the Pipeline board and its POT tab, the POT targets page body and drawer; renaming the General POT; weighted values on deals, POTs, clients or phasing; export buttons; alerts or thresholds; conversion rates and time-to-close; probability per deal; a flat table of all deals; creating projects; multi-year comparison; forecasting beyond the weights; removing the Master Data phasing views.

## 11. For the spec to settle

- Storage and routes for target revisions, weights and snapshots; how the month-end job runs and how a failure is recorded and retried.
- Whether legacy pipelines get a backfilled first revision or keep the "Set a target" notice.
- Snapshot of project phasing: granularity and retention.
- Tests: formulas (weighted amount, gap, coverage rounding, target in force at a date), movement classification and reconciliation, effective-date and weight-order validation on client and server, admin-only access.
