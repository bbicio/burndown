# Brief for Claude Design — Pipeline financial reporting (targets, weights, time)

Version 2 (supersedes the first, reduced scope). Deliverable: design boards (desktop 1440, tablet 1024x768, phone 390x844 for the screens marked **R**) plus a short handoff note per board, in the same form as the Master Data · Pipelines & POTs boards (see §9). Sample data in this brief is illustrative; the formulas in §2 are normative.

## 0. What this is

PDash is an internal tool that connects the sales pipeline (proposals priced in a cost grid), project delivery and resource planning. This brief covers the **financial reading of the pipeline** for the people who monitor the business.

**Scope of this round — deliberately small.** The weights and the pipeline target are introduced as configuration, and the new reporting page is the only place where they are used. **Everything else in the app stays as it is today** and will be updated in later, small cycles.

1. **New page: Pipeline reporting**, in the left navigation right after Planning. Admin and sysadmin only.
2. **One existing page, lightly modified:** Master Data · Pipelines & POTs, list level only (§3).
3. **Unchanged, do not redesign:** the Pipeline board (`pipeline.html`) and its POT tab, the Master Data POT targets page and POT drawer, and every other page. The one exception: the two phasing screens of Master Data lose their entry points (§3); the screens themselves are left as they are and are removed in a later cycle.

Three ideas run through the new page: a manual **pipeline target** that no longer equals the sum of the POT targets; **stage weights** that give the page a *Total* and a *Weighted* reading of the pipeline; and **time** (month-end snapshots, so the evolution of the pipeline and each deal's progression can be read back).

**Design for extension.** The Total / Weighted switch, the target history and the "as of" date are meant to be reused later on other pages (board, POT, phasing). Build them as self-contained, reusable pieces.

## 1. Attach these existing boards to the session

They define the current look. Reuse their components; do not redesign what this brief does not mention.

| What | Where in the repo |
|---|---|
| Master Data · Pipelines & POTs boards (list, new year, POT targets, edit target, POT drawer, tablet/phone, the two phasing views) | `docs/superpowers/design/MD-Pipeline-Pots/` (`10.4a` … `10.5b`, `MDPipelines.dc.html`) |
| Program Dashboard (KPI tiles, chart legend, date marker) | `docs/superpowers/design/reporting-dashboard/` (`7.5a`, `7.5b`) |
| Foundations: tokens, buttons, inputs, shell, page head | `docs/superpowers/design/foundation/2026-10-02-foundations-handoff.md` |
| Navigation (sidebar, rail, small screens) | `docs/superpowers/design/foundation/2026-10-02-navigation-handoff.md` |

## 2. The model — definitions that every board must respect

**Pipeline.** One per year. Its deals are the proposals with that pipeline year. Stages: **SIP, Expected, Anticipated, Committed** count in every total. **Draft** and **Canceled** are outside every total (Canceled appears only as "lost" in the movements of §4.1).

**Amount.** Always **fees only** (no pass-through costs), in EUR (a deal in another currency is converted at its own version's rate; the original currency can be shown, as today).

**Stage weights.** One global setting, the same for every year: SIP 1%, Expected 70%, Anticipated 90%, Committed 100%; Draft and Canceled fixed at 0. Each value is between 0 and 100 and **never lower than the stage before it** (setting all four to 100 is allowed and cancels the weighting). **A weight is applied only to the stage totals of the pipeline — never to a single deal or a single POT** — so no weighted value is ever shown on a deal row, a POT row or a client row.

| Term | Formula |
|---|---|
| Total amount | Σ fees of the deals in the four stages |
| Weighted amount | Σ over stages of (stage total × stage weight) |
| Pipeline target | Entered by hand, per pipeline, in orders (fees, EUR), mandatory when the pipeline is created |
| Achievement | Amount shown by the switch (Total or Weighted) / Pipeline target |
| To be identified | max(0, Pipeline target − the amount shown by the switch). With **Weighted** on it is the gap on the weighted amount, with **Total** on the gap on the total amount; the label always says which ("To be identified · weighted"). If the amount reaches the target, show **Over target** with the surplus, in green |
| Coverage | Total amount / Pipeline target, shown as "1.33x" (always on the total, independent of the switch) |

**Pipeline target over time.** A revision has an amount, a mandatory **reason** and a mandatory **effective date**, which can be today or a later date, **never in the past**. The target in force at a date is the revision with the latest effective date on or before it, so a past reading never changes. The pipeline's amounts (Total, Weighted) do not depend on the target at all; only the gap and the achievement do, each read against the target in force at that date. A revision with a future date is shown as a scheduled change until it takes effect. The history lists effective date, amount, change, reason and who.

**POT targets** stay exactly as today: per client, client group or General target, per year, with their history; their achievement is still Committed + Anticipated against the POT target; Expected and SIP are informative. They **no longer add up to the pipeline target**. Clients without a POT are shown together as **No POT**. A control line "Unallocated target = Pipeline target − Σ POT targets" appears where useful.

**Naming.** Use "To be identified" only for the pipeline-level gap above. The existing General POT target called "Unassigned / To be Identified" is a different thing; do not show the two next to each other without a distinguishing label (open point P1).

**Time.** A **snapshot** records every deal (stage, fee, currency, EUR value, weight in force) and the monthly phasing of proposals and projects, as of a date. Snapshots are taken automatically at each month-end and on request (with an optional label); they are never edited or deleted. Everything "over time" reads from them. In Weighted mode each snapshot is read with the weights it was taken with.

### Sample data (use it so the boards agree with each other)

Pipeline 2027, as of Dec 17, 2026. Target **EUR 12,000,000**.

| Stage | Deals | Total amount | Weight | Weighted |
|---|---|---|---|---|
| Committed | 6 | 2,400,000 | 100% | 2,400,000 |
| Anticipated | 9 | 3,000,000 | 90% | 2,700,000 |
| Expected | 14 | 4,500,000 | 70% | 3,150,000 |
| SIP | 22 | 6,000,000 | 1% | 60,000 |
| **Total** | 51 | **15,900,000** | | **8,310,000** |

Derived: achievement 69% on Weighted (133% on Total), to be identified 3,690,000 on Weighted (over target by 3,900,000 on Total), coverage 1.33x, Committed alone 20% of target.

| Client / POT | POT target | Committed | Anticipated | Total amount (4 stages) | POT achievement (C + A) |
|---|---|---|---|---|---|
| Bayer AG (group) | 4,000,000 | 900,000 | 1,100,000 | 5,200,000 | 50% |
| Menarini Group (group) | 3,000,000 | 600,000 | 800,000 | 3,800,000 | 47% |
| SIFI (client) | 1,500,000 | 300,000 | 400,000 | 1,600,000 | 47% |
| NH-26 (client, GBP) | 800,000 | 200,000 | 300,000 | 1,100,000 | 63% |
| No POT (5 clients) | — | 400,000 | 400,000 | 4,200,000 | — |
| **Total** | 9,300,000 | 2,400,000 | 3,000,000 | 15,900,000 | |

Unallocated target: 2,700,000. Target history: Jan 15, 2026 "Initial budget" 11,000,000; Sep 30, 2026 "Raised after Q3 review" 12,000,000. Month-end series Jul–Nov 2026 plus today: the last point must equal the table above; show a visible step in October when a large Expected deal moves to Committed. Movements Nov 30 → Dec 17: 3 new deals, 2 advanced, 1 won, 1 lost, 4 value changes, 1 removed — numbers invented, they need only be plausible and reconcile (§4.1).

## 3. Master Data · Pipelines & POTs — list level only (boards 10.4a, 10.4b) — **R**

Nothing else on the Master Data pages changes (POT targets page and drawer), with one exception: **the two phasing entry points are hidden** — the two phasing entries of the list's "⋯" menu and the two phasing buttons in the head of the POT targets page. In their place, the menu gets **Open in Pipeline reporting**, and the POT targets head gets one secondary link with the same label. Show the menu and the head without the phasing entries; do not design the phasing screens of Master Data again.

- **New column "Pipeline target"** next to the existing "POT target" column (which stays, still the sum of the POTs). The two figures coexist on purpose until a later cycle aligns them; do not try to reconcile them on the board. The achievement column stays as it is.
- **New year row:** gains a required **Target (EUR)** field next to the year; a pipeline cannot be created without a target. Still created Hidden.
- **Edit pipeline target:** a row action opens an inline editor under the row (pattern of 10.4e): new amount, **Reason** (required), **Effective date** (required, date picker, today or later: earlier dates are not selectable, with a hint saying why). **Target history** is a list of effective date, amount, change, reason and who, reachable from the same row.
- **Stage weights:** a card on this page (or a drawer opened from it — propose one): four editable percentages, Draft and Canceled shown fixed at 0%, the rule "A stage cannot be lower than the one before it" with inline errors, and a line "Last changed by … on …". Text: "Applies to every pipeline. Reports show a Weighted reading; snapshots keep the weights in force when they were taken." No reason is requested when weights change.
- A row action **Open in Pipeline reporting** (in the "⋯" menu, replacing the two phasing entries).

## 4. New page: Pipeline reporting

Admin and sysadmin only. One pipeline at a time, chosen with the year menu (same pattern as the Pipeline board: Current and Closed pills, hidden years included). Page head (`.ph`): title, subtitle "Pipeline 2027 · as of Dec 17, 2026", year menu, **As of** date menu, **Total / Weighted** segmented control (Total is the default), **Take snapshot**. Tabs (URL-driven): **Overview · Clients · Phasing · Snapshots**. Propose a better split if you see one; keep these four jobs.

**The Total / Weighted switch** changes every aggregate of the Overview (tiles, bar, chart, to be identified); it does nothing on the Clients and Phasing tabs in this round, and those tabs say so in a quiet note ("Real values · weighting not applied here yet").

### 4.1 Overview — **R**

1. **KPI tiles** (Program Dashboard pattern): Target, Committed, Amount (Total or Weighted, following the switch), Coverage, To be identified. Each shows its change versus the comparison date ("+0.6M vs Nov 30"); when the target changed between the two dates, the tile for To be identified says so ("Target changed 11M → 12M") so the change is not read as a movement of deals. **Compare with** menu: default is the month-end snapshot before the As of date (Sep 30 when As of is Oct 31).
2. **Progress bar by stage** — keep the bar of today's POT tab (stages in the pipeline stage colours, SIP striped, target notch), here for the whole pipeline, following the switch. A hatched segment up to the target marks **To be identified**. Legend with the four stage amounts and, in Weighted mode, their weights.
3. **Evolution chart:** one column per month-end (stacked by stage, same colours), a **stepped target line** with a **milestone marker at every target change** (date, "11M → 12M", the reason on hover or click; a scheduled change drawn dashed), the current target labelled at the right end, so that each column reads against the target in force at its month, optionally a hatched "To be identified" cap on each column (try it; drop it if it reads as noise), a marker for today, and a small marker with tooltip where the weights changed between two snapshots. It follows the switch. **Clicking a month sets the "As of" date:** the tiles and the bar update, and a banner reads "Viewing the Oct 31, 2026 snapshot · Back to today". Only month-end snapshots are drawn.
4. **Movements** between the compared dates, with **real values only** (fees; the weighting is not applied to single deals). Rows are exclusive, each deal in exactly one, by this priority: Lost (Canceled), Won (reaches Committed), New (enters the totals, created or leaving Draft), Advanced, Moved back, Value changed (stage unchanged; an exchange-rate change that moves the EUR amount counts), Removed (deleted or moved to another pipeline year). A deal that changes stage and value counts once, in its stage row, with both effects. Columns: deals, Total amount change. A **reconciliation line** under the table shows the overall change of Total amount and of Weighted amount between the two dates; the rows must add up to the Total amount change. Each row expands into its deals (name, client, stage, fee change); a deal opens the **Deal history** drawer (§4.5).

### 4.2 Clients — **R**

A table of POT targets (client, group, General) plus a **No POT** line that opens into its clients, so that everything adds up to the pipeline's Total amount. A control line shows the unallocated target.

- Columns: client or group (type pill as in 10.4c), POT target, Committed, Anticipated, Total amount, **POT achievement (C + A)** (bar and %, as today). No POT has no target or achievement cells. **Real values only.**
- Toggle **By client | By owner** (account who owns the proposals).
- Filters: stage, owner, currency.
- A row expands into its deals: proposal name (link to the cost grid), owner, stage pill, fee, days in the current stage. No weighted value. Row actions: **POT details** (the existing drawer of 10.4f, read-only here) and **Linked projects** (links to each project's reporting dashboard).
- No flat table of all deals in this round.

### 4.3 Phasing — **R**

The two existing views (10.5a Project phasing, 10.5b Proposal phasing) get a dated twin here, with the same toolbar (stage chips, client, POT, All in EUR / Original currency) and table, plus:

- **As of** date: view the phasing as it was at a past snapshot.
- **Forecast evolution** chart above the table: the full-year monthly phasing as of the last few month-ends, overlaid with today's, months already past in solid ink. It answers "what did we expect in March for the whole year, and what do we expect now". Keep it quiet; it is secondary to the table.
- A counter "N deals without dates are not phased" with the list on click.
- Real values only; leave room in the toolbar for the future Total / Weighted switch.

This tab becomes the only entry to phasing: the Master Data screens are no longer reachable from the interface (§3).

### 4.4 Snapshots

- Table: as-of date, kind (Month-end / On request), label, taken at and by, deals, Total amount, Weighted amount, weights in force (a short "1 · 70 · 90 · 100"), a **Late** pill when taken more than a day after its as-of date.
- **Take snapshot** opens a small modal with an optional label. A failed month-end snapshot shows a banner with a retry action.
- **Target history** card (same data as in Master Data, read-only here).
- Snapshots are immutable: no edit, no delete; say so in one line.

### 4.5 Deal history drawer

Right-hand drawer (560px, like the POT drawer): proposal name, client, owner, current stage and fee; a vertical timeline of its snapshots and stage changes (date, stage pill, fee, who moved it); a small line of its fee over time; link to the cost grid. No weighted value.

## 5. States (every new or changed screen)

Loading (skeletons); **no snapshots yet** (first snapshot line, "Take snapshot" as the call to action; the evolution chart shows only today); **a single snapshot** (no comparison); pipeline with no deals; Over target; a deal in a non-EUR currency; a request that failed (inline banner, never a native alert); read-only view of a past date (inputs that write are disabled); a legacy pipeline without a target (small notice "Set a target to see the gap" with the edit action, admin pages only).

## 6. Rules of the product the boards must follow

- English text only; no emoji; icons as SVG strokes in `currentColor`.
- Colours only from the design tokens: the stage colours `--pipeline-<stage>-bg/-color`, the chart tokens (`--chart-actual`, `--chart-committed`, `--chart-phasing`), status tokens. Every text on a background must reach 4.5:1. Do not use a colour as the only carrier of a stage or a state.
- Money: formatted with the currency's own locale and decimals, thousands separator always shown, compact "2.4M" only where the board needs it and with the exact value in a tooltip; a money input behaves as in the existing boards (full value on focus).
- Dates: "Dec 1, 2025" and "Dec 2025" style; every editable date is the app's date-picker control, never a native one.
- Reuse the app's controls: segmented control, confirm dialog, side drawer, inline row editors of 10.4b/10.4d/10.4e, KPI tile of the Program Dashboard, `.ph` page head, sidebar shell. Do not invent a second navigation.
- Breakpoints as in the existing boards: sidebar from 1024px, icon bar below.

## 7. Out of scope — do not design

Any change to the Pipeline board, its POT tab, the Master Data POT targets page and drawer; weighted values on deals, POTs or clients; weighted phasing; export buttons (decided to verify at the end of the whole cycle; leave room in toolbars); alerts or thresholds; conversion rates between stages and time-to-close; a link between two proposals of the same deal; a probability per single deal; a flat table of all deals; a way to create projects; multi-year comparison on one chart; forecasting beyond the weights.

## 8. Open points: propose, do not decide silently

- **P1** Naming of the existing General POT target "Unassigned / To be Identified" against the new "To be identified" gap.
- **P2** Where the Stage weights live in Master Data (card on the list, or drawer).
- **P3** Whether the evolution chart shows the hatched "To be identified" cap on each column.
- **P4** The best split of the new page into tabs if the four above are not right.

## 9. What to hand back

Numbered boards with the prefix **PR** (PR-1 …) so they do not collide with the existing series, as **new files — do not overwrite the existing boards**: `PipelineReporting.dc.html` plus a "Section - Pipeline Reporting" page, and a new board file for the changed Master Data list. For each, the JPG capture and a short section note stating: what is new, what is unchanged, which open point it answers, and any place where the board deviates from this brief and why. Ask in the note instead of guessing where this brief is silent. Afterwards write the handoff for Claude Code in the usual `brief-…-claude-code.md` pattern.

## 10. Answers to the questions of the first review

- **As of** can only be a snapshot date (month-end or on request) or Today; on-request snapshots are marked "On request" in the menu and are not drawn on the evolution chart.
- **Compare with** defaults to the month-end before the As of date. With Weighted on, each date is read with its own weights, and a note "Weights differ between these dates" appears when they do; no re-weighting option.
- **Phone:** required for the screens marked **R**; for Snapshots and Deal history one compact board (snapshot list as cards, drawer full width) is enough.
- **Per-deal weights:** none anywhere, see §2.
- **Open points:** make your proposals and show them; they will be decided after seeing them.
