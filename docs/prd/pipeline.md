# Pipeline

Part of [PRD.md](../../PRD.md) — carries PRD §4 Pipeline Board.

## 4. Pipeline Board

### 4.1 Purpose

Organise all commercial offers (cost grids) by deal stage. Each offer is a card in a kanban column. The board gives a quick read of what is in the pipeline, the value at each stage, and the current status of each deal.

### 4.2 Deal Stages (Columns)

Six fixed stages, displayed left to right:

| Stage | Meaning |
|---|---|
| Draft | Private working copy — visible only to its creator; excluded from column totals |
| SIP | Strategic intent / early prospect |
| Expected | Qualified opportunity, likely to close |
| Anticipated | High-confidence, close imminent |
| Committed | Deal signed / Committed revenue |
| Canceled | Opportunity withdrawn or lost |

**Column header totals (2026-10-06, replaces the former footer row):** each column's header shows its name, the number of offers and the fee total of the offers in it (PTC on a smaller "+ € X PTC" line). If every offer in the column is in EUR, the total is a plain EUR figure. If at least one offer is in another currency, the total is "≈ € …" — every offer's fee converted to EUR with that offer's own exchange rate, not a naive sum of raw numbers — and, with Amounts set to Original currency, one pill per currency underneath shows that currency's own subtotal. Clicking a header collapses the column to a narrow strip (name and total shown vertically) and clicking again expands it; columns that are empty when the page loads start collapsed, and the Draft column opens again after a new proposal is created or cloned.

**Open pipeline (2026-10-06):** the header of the board shows "OPEN PIPELINE ≈ € …", the fee total in EUR of the SIP, Expected and Anticipated columns (Draft, Committed and Canceled are not part of it). It follows the active filters and is always in EUR.

### 4.3 Offer Cards

Each card represents one cost grid (the version shown on the board). Since 2026-10-06 a card shows, top to bottom:

- Client name, a "Linked" pill when the version has generated projects, and the version label
- Offer name (at most two lines; the full name appears on mouse-over)
- Fee amount in the offer's currency, with "≈ € …" next to it for a non-EUR offer ("No budget" when there is none); "+ X PTC" underneath when there are pass-through costs
- Creation date and owner

The column is the stage (no stage badge on the card); Draft cards have a dashed border; the card whose detail panel is open has a magenta border. With a mouse, hovering a card replaces the date with text actions: **Edit** and **Clone** (hidden for viewers), **Share** (not on Draft) and **Delete** (red, Draft only, with edit permission — see §18.3). The same actions appear when the card is reached with the keyboard (Tab); on touch screens the card shows no actions and the detail panel carries them.

Clicking a card (anywhere other than the actions), or pressing Enter/Space on it, opens the **Detail Panel**.

### 4.3a Filtering (2026-09)

A filter bar sits below the title, above the columns, so the board stays readable as the number of offers grows. In order: a free-text search box (matches offer name or client name), then four multi-select dropdown filters — Owner, Client, Currency, and Value (deal size, bucketed €0–20K / €20K–50K / €50K–100K / €100K–200K / €200K+, with an "Include PTC" toggle deciding whether pass-through costs count toward the bucket). Selecting multiple values within one filter is an OR (e.g. two owners at once); different filters combine as AND. All filtering updates the board instantly as selections change, and a "Clear filters" control appears once any filter is active. Filters never change which offers a user is allowed to see (§18) — they only narrow what's already visible — and the Draft column is always shown in full, unaffected by any filter, since it's a private working copy. Filters reset whenever the page is reloaded.

**Search suggestions (2026-10-06):** while the search box has focus, a menu under it suggests matches in the selected pipeline year: CLIENTS (with their number of proposals — clicking one filters the board to that client and clears the search text) and up to four PROPOSALS (amount, stage, client — clicking one opens its detail panel), with "N more results — refine your search" when there are more. The board keeps filtering as you type; the menu is only a shortcut. Esc or a click elsewhere closes it.

**Amounts (2026-10-06):** an "Amounts" switch on the right of the filter bar toggles cards and column headers between **Original currency** (each offer in its own currency, "≈ € …" beside foreign ones) and **All in EUR** (every amount converted with the offer's own exchange rate, with "from CHF …" under foreign ones). It is not remembered across page loads and does not change the Value filter or the Open pipeline figure.

**Small screens (< 768px, 2026-10-06):** the board shows one stage at a time, chosen from a row of scrollable stage tabs (each with its count), with a summary of the selected stage (number of offers, total, currency pills) above the cards. The search box stays visible; the four filters and the Amounts switch move into a **Filters** panel that slides up from the bottom and closes with **Show results**.

### 4.4 Detail Panel

**Since 2026-10-07** the panel is a 480px column. On wide screens (from 1280px with the sidebar open, from about 1110px with it collapsed) it sits beside the board, which shrinks; on narrower screens it slides over the board with a light grey veil (clicking the veil closes it); on phones (< 768px) it fills the screen. Clicking another card (or a proposal in the search suggestions) switches the panel to that offer without closing it; clicking elsewhere closes it; Esc closes it — but if a menu, a filter dropdown or a dialog opened from the panel is showing, Esc closes only that.

**Header:** stage pill, "Linked project" pill when projects were generated, and a **Version** selector with one segment per version (label + stage dot; clicking one reloads the panel for that version); the client, the offer title and "Owner … · Created on …"; the actions **Edit** and **Clone** (hidden for viewers), **Share** (not on Draft) and **Delete** (Draft only, with edit permission). Deleting a proposal's only remaining version deletes the entire proposal, since every proposal always has at least one version (see §18.3 for viewer rules).

**Tabs** (the panel always opens on Overview):

- **Overview** — Professional fees, PTC and Total budget in the offer's currency (with "≈ €" for a non-EUR offer); Period ("May 2026 – Dec 2026"); Currency with its "1 € = x" snapshot rate and, for admins when the snapshot is out of date, a **Refresh rate** button; the version note; **Shared with** (who has access, with removal for those who can manage it).
- **Tasks (n)** — per phase, its total and one row per task: name, period, hours, amount.
- **Linked projects (n)** — one card per generated project: name, project code, stage and project-status pills, the tasks assigned to it, and a "Project Dashboard →" link to that project's reporting view. Without projects the tab explains they are created from the Cost Grid with "Generate project".
- **POT** — see §4.8.

### 4.5 Board Toolbar

- **Pipeline year dropdown** (replaces the static "Pipeline" title) — shows the selected year and a caret; clicking opens the "Available pipelines" menu with one row per visible pipeline year and, under each, the number of offers it holds for you (the proposals you can see in its SIP…Committed columns — Draft and Canceled are not counted). The open year is marked "Current"; an admin also sees inactive years, marked "Closed". Esc or a click elsewhere closes it. Switching year reloads the board via `?year=YYYY` URL param. The board remembers the year picked from this menu (2026-11-04): opening the Pipeline again without `?year=` — from the navigation, the breadcrumb, a new tab — shows that year, as long as it is still listed for you; an explicit `?year=` wins, and otherwise the current year opens.
- **Open pipeline** figure — see §4.2.
- **+ New Proposal** button (2026-10-07: no name prompt) — creates a blank Draft grid named "New proposal" at once and opens the Cost Grid Editor on it, with the project name field focused and selected so it can be renamed right away (hidden for non-admins on inactive years). The new proposal belongs to the year the board is showing (2026-11-04): once published it appears in that year's SIP column, not in the current year's

### 4.6 Pipeline Stages

See §4.2 for the full list of stages and their meanings.

### 4.7 Pipeline Years

Admin-managed via **Configuration → Pipelines & POTs**. Each year is either Visible (appears on the board) or Hidden (suppressed for all users). The board enforces visibility: `GET /api/cost-grids?year=YYYY` returns 404 for unknown years and 403 for inactive ones.

### 4.8 POT Summary in Detail Panel

The detail panel's **POT** tab (2026-10-07) compares the offer's client (or client group) target for the offer's pipeline year with the proposals of that target in that year only:

- the percentage of the target reached by **Committed + Anticipated** (it can exceed 100%);
- a bar split into Committed, Anticipated, Expected and SIP (SIP striped) with a "Target" mark, and a legend with each amount; only Committed + Anticipated count toward progress and gap — SIP and Expected are shown as upcoming pipeline;
- four figures: Committed and Anticipated (each with % of target), Total (C+A), and **Gap to target** — or **Over target** in green once the target is exceeded;
- **Contributing proposals** (Committed and Anticipated) and **Other proposals · not in total** (SIP and Expected, greyed), each with client, year, stage and amount. These lists include every proposal of the target, also those not shared with you, so their rows cannot be opened.

When there is nothing to compare, the tab says so: Draft versions don't count toward the POT; an offer without a client has no POT; a client without a target for that year shows "No POT target for … in …".

### 4.9 Cost Grid Editor

Accessed via "+ New Proposal" or the Edit button on a card. The editor opens as its own full page (`costgrid.html`) that keeps the Pipeline tab highlighted in the nav.

**Header** (2026-10-07 redesign; since 2026-10-16 the shared page head of every page, no longer a card, with icons instead of emoji on the actions and no stage pill on a Draft): title/subtitle/stage pill, a version segmented control ("+ New version", Draft only, plus one segment per version — see "Versioning" below), and the action row: Save · Clone · Export XLS · Share (opens the same share modal described in §18.2, with the same inline "Shared with" list and removal described in §18.3 — the full-page editor is not a separate sharing surface, it's the same mechanism as the pipeline board's detail panel) · one primary action per state (🚀 Publish to SIP on Draft, "Generate project" otherwise when free tasks remain). 🗑 Delete version (Draft stage only) moved into the Draft banner. The grid card's own header carries a ⊟/⊞ compact-columns toggle (hides the per-role code/label polish only — see "Role columns" below for where the move/change/duplicate/remove/reset controls actually live now).

**Grid-level fields:**
- Grid name

**Version-level fields:**
- Version label
- Pipeline stage (SIP / Expected / Anticipated / Committed / Canceled)
- Start date / End date (2026-10-24): shown and typed as `Dec 2025` (task dates `Dec 1, 2025`; full month names, `1 Dec 2025` and ISO dates are also accepted, an all-numeric date like `03/04/2026` is not), from a calendar or by hand (2026-10-24). End cannot be before Start, nor a task End before its Start: a typed value outside that limit, or text that is not a date, is refused with a red message under the field and the value is left as it was, and the picker's "This month"/"Next month" shortcuts are disabled when they would fall outside the limit. The server refuses an invalid or inverted period on every save; a period that was already inverted before this rule is kept and re-saved as it is until its dates are changed. If a save is refused for its dates, the line beside Save says why (2026-11-18). (2026-10-26) A task date cannot lie outside the proposal period: the task date pickers disable days outside it and the period pickers disable months that would leave a task out; the server refuses a save of tasks outside the period, or a period change that pushes a task out, with the reason. A proposal that already holds such a task shows a warning banner and "Outside the proposal period" on each task, and a Save is refused until the task is moved inside or the period widened (2026-11-18: one Save writes the whole version or nothing). Moving the period and the tasks into it in one Save is saved together (2026-10-28). Monthly Phasing reports the hours and amount of a task that run past the period ("… fall outside the proposal period and are not phased."). "Add tasks to project" and "Generate project" refuse, with a message listing the tasks and writing nothing, when the tasks (or the target project's existing tasks) do not fit the target project's period. (2026-10-28) "Generate project" also refuses an inverted proposal period before writing; when the server refuses the tasks, "Add tasks to project" leaves the project as it was and says why, and "Generate project" creates the project without its tasks and says so.
- Currency (any currency an admin has activated, see §7.7). **Locked once a project has been generated from the offer** (2026-10-01, any pipeline stage; the rest of the offer stays editable): the menu is disabled with the tooltip "Currency is locked: a project has already been generated from this proposal." — it locks right after "Generate project", and a sysadmin can still correct it through the API. Whenever a non-EUR currency is selected, the field shows the offer's own frozen "1 EUR = X" exchange rate underneath it (the rate this offer was last saved with, not a live lookup — see §7.7 for why)
- Client and rate card selection (drives the effective rate for each role column)
- Description (free text; labelled "Notes" before 2026-09-29). "Generate project" copies it into the new project's Description once (§7.1)
- Linked projects (multi-select from configured projects)

**Structure:** Phases → Tasks → Roles

- A grid has one or more **phases** (named work packages)
- Each phase has one or more **tasks**
- Each task has estimated **hours** per **role** (despite the "days" terminology used loosely elsewhere in this document's own history — the actual stored, calculated, and displayed unit throughout the cost grid is hours, entered directly, not converted from a day count)
- Pass-through costs (PTC) can be added at task level; text that cannot be read in the version's currency outlines the cell red with an example of the format (2026-11-01); since 2026-11-20 the text is read when the cell is left: an invalid text stays in the cell, outlined red, the PTC keeps its previous value and Save is refused with "Fix the highlighted amounts before saving: …" until the text is corrected or cleared (a cleared PTC is 0)

**Role columns:**
- Added/removed dynamically
- Each role has a label, a code (matching the actuals XLS), a team, and an hourly rate (€/h)
- Effective rate follows a fallback chain: client rate card override → role's per-currency agency default → EUR rate × the version's own exchange rate (the "1 € = x" snapshot; 2026-11-01, previously the currency's live rate)
- (2026-10-29) A rate of 0 is a real rate and is kept as 0. The server refuses a rate that is negative or has more decimals than the version's currency allows (2 for EUR/USD); a Save refused for a rate is refused whole, and the line beside Save gives the reason (2026-11-18). (2026-10-30) A role rate is typed and shown in the version's currency (`€ 107,50`, `$ 175.50`, §7.7); the text is read when the cell is left (2026-11-20): a text that is not a valid amount in that convention stays in the cell with the note "Format: 1.234,50", the rate keeps its previous value, and Save — and the actions that start from the saved version, and leaving the editor without asking — are held until it is corrected or cleared. Clearing the cell restores the baseline rate. "Missing rate" (red cell and column header) marks a rate of 0, except a 0 deliberately typed over a role whose baseline rate is above 0, which shows "Custom · reset" instead
- (2026-11-02) A saved version is never re-priced by itself. A role's rate changes only on a rate card change (including a client change that clears a rate card no longer valid for the client), which re-prices every role whose rate was not typed by hand; on a currency change, which re-prices every role; or on a single-role reset. Opening a version, an update of the roles registry, of a rate card or of a currency's rate, and the detail panel's **Refresh rate** leave the saved rates as they are (Refresh rate changes only the version's "1 € = x"). A rate typed by hand stays marked Custom after a reload, and a 0 typed by hand is never a missing rate. A role with no saved rate at all takes its current rate when the version is opened.
- Each role column header carries a ⋮ menu (2026-10-07; previously four always-visible icon controls) with: ◀ / ▶ to move the column left/right, "Change role…" to replace that role with a different one (keeping its position and hours), "Duplicate with another role…" to duplicate the column under a different role, "Reset rate to {baseline}" (only shown when the rate is a custom override), and "Remove column" — which requires a second click on the same menu item to confirm (its label changes to show the hours that will be deleted) rather than a separate confirmation dialog.

**Cost calculation:**
- Task budget = Σ(hours × hourly rate) per role + PTC
- Phase budget = Σ task budgets
- Total budget = Σ phase budgets

**Versioning:**
- Multiple versions per grid
- **Publishing a Draft to SIP** (🚀 Publish to SIP, Draft versions only): a one-way transition — once published, a version can never be set back to Draft. Publishing makes it visible to the rest of the team for the first time (a Draft is private to its creator, see §4.2). If the same proposal has *other* Draft versions besides the one being published, they are **permanently deleted** as part of publishing — the confirmation dialog names them and warns of this before it happens.
- **+ New version** (full-page editor, Draft versions only; 2026-10-07: no name prompt) — creates immediately with a default label (`v{n}`, the next number not already used by a version of the proposal) and opens it; the label is editable afterward by clicking it in the version segmented control (same click-to-edit affordance as a phase name). Creates a new Draft version of the same proposal as a **full copy** of the version being viewed — project name, client, dates, currency (and its exchange-rate snapshot), description, rate card, every phase, task (hours per role, PTC, dates, description), role rates (including custom rates) and tags. Not copied: links to generated projects and the pipeline stage (the new version always starts as Draft); the pipeline year is copied from a Draft source (2026-11-04), not from a published one. With unsaved changes the editor first asks "You have unsaved changes. Save them first?"; Cancel, or a Save that fails, creates nothing (2026-11-18). If the copy fails, an info message is shown and no version is created.
- **Clone** (⧉, available from a card, the pipeline board's detail panel, and the full-page editor; 2026-10-07: no name prompt) — acts at once: creates a brand-new, separate proposal named "{source name} — Copy" — not a new version of the current one — copying the current version's full phase/task/role structure, and opens it in the editor. The new proposal's first version is always labeled "v1" regardless of what the source version was labeled. Not copied: the exchange-rate snapshot (the copy takes the live rate) and tags. If cloning the version currently open in the editor with unsaved changes, the editor first asks to save them, and Cancel or a failed Save clones nothing (not for a viewer, who cannot save) (2026-11-18). A clone made from the pipeline board belongs to the year the board is showing when that year is open (2026-11-04); one made on a closed year or from the editor carries no year and is published in the current year.
- A version is **locked** when: (a) the proposal itself is Committed **and** every task has already been migrated to a project, or (b) another version in the same grid has a linked project
- Locked versions display a lock icon (SVG, 2026-10-07; previously a 🔒 emoji) and are read-only
- While the proposal is Committed but tasks remain unmapped, the version stays fully editable and "Generate Project" stays available for the remaining tasks — a proposal can generate more than one project over time, and being Committed does not by itself block that
- **Program auto-link (2026-09):** generating a project from only a subset of the proposal's available tasks (any stage except Draft), when the proposal has no program established yet, opens a "Create program" step (name + ID, or link to an already-existing program) before the project is created; canceling that step aborts the whole generation with nothing created. Once a program is established this way, every later project generated from the same proposal — partial selection or the remaining full set — auto-links to that same program with no further prompt. Any authenticated user with editor access to the proposal can establish a program this way, not just admins.
- **Selecting every remaining task at once** produces a single project with no program prompt at all — the program step only triggers when the selection leaves at least one task unassigned (see above); a proposal generated in one full pass never needs a program unless the user chooses to link one anyway via a later partial generation.
- **Adding tasks to an already-linked project** (as opposed to generating a brand-new one): the task-selection bar (2026-10-07: a "New project" / "Existing project" segmented control, replacing two always-visible buttons) switches to "Existing project" — disabled with a tooltip if the proposal has no linked project yet — revealing a dropdown of its existing linked project(s) (auto-selected if there's only one) and a single "Add {n} to project" button in place of "Create project". Selecting tasks and confirming appends them to that existing project rather than creating another one. A confirmation step lists exactly which tasks will be added before it happens; the dropdown always resets to unselected after use, so it never silently retains a previous choice.

**Version actions:** Duplicate, Delete, JSON export/import

**Saving** (2026-11-18): the editor saves only with **Save**; nothing is written while you edit. One Save writes the version's changed header and structure together, or nothing. A line beside Save says "All changes saved", "Unsaved changes", "Saving…" or "Not saved: <reason>", and Save is disabled while everything is saved. If someone else saved the same version after you opened it, or the server's answer was lost, the line offers **Reload**, which asks before discarding your changes. A save that would remove a task already linked to a project is refused with that reason. A stage change saved this way reaches the projects generated from the offer.

**Leaving with unsaved changes:** Back, another version, a linked project's link, the sidebar and closing or reloading the tab ask before leaving; Leave goes without saving. **Generate project**, **Publish to SIP**, **+ New version** and **Clone** of the open version ask "Save them first?" and run only after a successful Save.

**Back button:** Returns to Pipeline Board.

### 4.10 Pipeline Reporting (2026-12-21)

**Purpose:** Show where a pipeline year stands against its target on a chosen date, and what changed since an earlier date. It reads the live pipeline ("Today") or a saved snapshot; the only writes are **Take snapshot** and **Retry snapshot**.

**Access:** admins and sysadmins, from the main-menu entry **Pipeline reporting** after Planning; another role does not see the entry and is sent to the Pipeline board if it opens the page.

**Header:** the year menu (each year with its offers and a Current / Closed / Hidden pill), the **As of** menu (Today, then the snapshots newest first, each with its label and a Month-end or On request pill) a **Total / Weighted** switch and **Take snapshot** (an icon on tablet and phone). Viewing a snapshot adds "read only" to the subtitle and a banner with **Back to today**, and disables Take snapshot. The tabs are Overview, Clients, Phasing and Snapshots, operable with the arrow keys. The URL carries year, As of, Compare, reading and tab, so a link reopens the same view; the year is the one the Pipeline board remembers.

**Clients:** the year's open deals at the As of date, in real values (never weighted; the tab says so). **By client** has one row per POT of a client or a group with its kind, target, Committed, Anticipated, Total amount and the achievement of Committed + Anticipated against the target, then the special POTs and a No POT row for clients without a POT target; a row opens into its proposals. A deal counts once: in its client's POT, else in its group's POT, else in No POT. The total row equals the Overview's Total amount when no filter is on, and a control row shows the target not allocated to a POT. **By owner** has one row per account owner with deals, Committed, Anticipated, Total amount and share, and no target column. **Stage** (more than one), **Owner** and **Currency** narrow both views and never the control row. As of a snapshot the targets are those in force on that date. Below 768px each POT is a card, one open at a time. Each client, group or special POT row has **POT details**; **Days in stage** reads each proposal's time in its stage at the As of date, and a proposal name opens its cost grid. **POT details** opens a read-only side panel (full screen on a phone) with the whole POT at the As of date, whatever the filters: the achievement of Committed + Anticipated against the target, the Committed, Anticipated and gap or over-target amounts, its proposals, under each the projects of its version with a link to their reporting and, for a project of a program, to the Program Dashboard, and the history of its target; with a filter on, it says that filters are not applied there.

**Phasing (2026-12-29):** the year's monthly phasing at the As of date, in real values (never weighted; the tab says so), Canceled and Draft left out. **Proposal phasing | Project phasing** chooses the rows (the year's proposals, or the projects generated from them); **All in EUR | Original currency** chooses the amounts (in Original currency one Total row per currency, never mixed). The Stage chips (SIP, Expected, Anticipated, Committed, with counts), **Client** and **POT** (the Clients tab's rule: a deal counts in its client's POT, else in its group's) filter the rows and the Total rows; the filters are not kept in the address, the kind and the amounts are (`phk`, `amt`). A proposal's name opens its cost grid in a new tab, a project's name its reporting. Proposals with no phasing are not rows: in Proposal, **N deals without dates are not phased** opens them in a popover (name, client, stage, fee in EUR). **Forecast evolution**, above the table and always in EUR, draws one dashed grey line per month-end snapshot of the year that recorded phasing (for a year not started yet, those of the 12 months before January), up to the As of date, and the As of line in navy, solid over the months already closed and dashed after. A snapshot taken before phasing was recorded shows "This snapshot has no phasing recorded.". Tablet: a compact toolbar with **Filters · N** and a table that scrolls beside its fixed first column. Phone: no table and no chart, twelve monthly bars in EUR; a month opens its proposals in a bottom sheet, and Filters and the undated deals open as sheets too. The tab has no export.

**Take snapshot:** a dialog with an optional label (shown in the As of menu) records every deal of the year and its monthly phasing as of today; a snapshot is never edited or deleted. A status line confirms it; past a few snapshots in a short time the dialog asks to try again later.

**Overview:**
- **Compare with** — the earlier snapshot the changes are measured against: by default the latest month-end before the As of date, otherwise the latest earlier snapshot; disabled with "No earlier snapshot to compare with" when there is none.
- **Five tiles** — Pipeline target ("No target set" with a link to Master Data when the year has none), Committed, Total or Weighted amount, Coverage (always Total amount / target) and To be identified (or Over target), each with its change since Compare (▲ / ▼, green when favourable). Notes appear when the target or the stage weights differ between the two dates.
- **Progress to target** — one bar of the four open stages (in Weighted each stage total × its weight), a dashed part up to the target and a target tick, with a legend per stage.
- **Evolution** — the axis is always January to December of the chosen year; a year after the current one is shown with an Upcoming pill, empty months and a **Baseline** column before January (the live reading of that year, no target step; Table: a first "Baseline" row; clicking it sets As of to Today), and a past year shows only its own month-end snapshots. Three views: **Stacked** (one column per month, by stage, in Weighted with each snapshot's own weights, the target in force as a step line with a diamond at each change, the next scheduled change dashed beyond Today and, in Weighted, a **W** mark where the weights changed), **Lines** (one line per open stage on one scale, with end labels) and **Table** (one row per snapshot, Today first). **Mix** shows each month as the share of its four open stages, with no target. "Include on-request snapshots" adds them to every view; "Show Lost" adds the Lost amount, never weighted, in Lines and Table. Today is drawn only in the current year, in its month, until that month has its month-end snapshot. The view and the options are in the URL. Clicking a column (or Enter / Space) sets As of to that date and pins its **detail** (stages with amount, share and, in Weighted, weight; Total, target and what is left to it) in a region under the card, closed by its ✕ or by choosing any other As of; hovering or focusing a column shows the same figures in a popover; below 768px the detail is a bottom sheet instead.
- **Movements** — seven rows (Lost, Won, New, Advanced, Moved back, Value changed, Removed); each deal counts once, in the first row that applies, with its real fee change (never weighted). A row expands into its deals (client, stage from → to); a deal name opens its history. A reconciliation line shows that the rows add up to the change of the Total amount, and the change of the Weighted amount. Movements are the net change between the two dates, not the history of each deal.
- **Movements of an upcoming year** — for a year after the current one, Between dates lists the year's open deals (Committed, Anticipated, Expected, SIP; Canceled left out) instead of the movements: Deal, Client, Stage and Fee in EUR, Committed first and larger fees first inside a stage, ending with the Total amount and, in Weighted, the Weighted amount. The list follows As of; there is nothing to compare, so "Compare with" is not shown. A deal name opens its history. Below 768px the client moves into the deal name's tooltip. A year that has started keeps the movement rows.
- **Movements over the year** — a second view of the Movements card, chosen with `Between dates | Over the year` and kept in the address as `mov=year`. One row per deal of the year and one column per month, January to December, each cell the deal's stage at that month-end snapshot (SIP, Exp, Ant, Com, Lost), with a dot when the fee changed in the month, a blank cell before the deal first appears, "—" when after that the deal was not in the pipeline that month (back to Draft or moved to another year) and a hatched cell when the month has no month-end snapshot; the current month of the current year is headed "Today" and shows the live stage until its own month-end snapshot exists, and an upcoming year has a "Baseline" column before January with the live stage of each deal of that year. Values are real fees, never weighted; the grid does not depend on As of, Compare with or Total / Weighted. A deal name or a click on its row opens the deal history. **Sort by** Current stage (default), Fee, Months in stage or Name; **Stage** boxes (SIP, Expected, Anticipated, Committed, Lost standing for Canceled, and Left the year) and a **Client** menu narrow the rows, with "N of M deals" and **Clear filters**; sort and filters are not in the address. A year with no month-end snapshot says so above the grid, a year with no deals says "No deals in <year>.", and filters that hide every row say "No deals match the filters." Below 768px Client and Fee move into the deal name's tooltip and the pills show one letter.

**Deal history:** a side panel (full screen on a phone) with the deal's client, POT and owner, its current stage, fee and time in stage ("Not recorded" when the change log does not reach back that far), a line of its fee over time and a timeline of its snapshots and stage changes with who made them and the fee before → after; no weighted value, only the weight in force on a snapshot entry. **Open cost grid ↗** opens the proposal in a new tab.

**Snapshots tab:** every snapshot newest first with its kind (Month-end / On request, Late when taken after the day following its date), label, who took it ("Automatic" for the job), deals, Total, Weighted and the stage weights in force, and the history of the pipeline target (In force / Scheduled, reason, who entered it). A failed month-end attempt is a Failed row, and a banner on both tabs (as of Today) names the cause and offers **Retry snapshot**.

**States:** loading skeletons, "No snapshots yet…" with **Take first snapshot** before the first snapshot (the chart then shows only Today), a message in place of the bar for a year with no deals, and an error banner with Retry and no figures when a request fails.

---

