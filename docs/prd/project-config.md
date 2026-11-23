# Project Configuration

Part of [PRD.md](../../PRD.md) — carries PRD §7.1 Project Configuration.

### 7.1 Project Configuration

Accessed via the project card in the Reporting view (opens `project-config.html` as a full-page form).

**Navigation and saving** (2026-11-02 redesign): the page head has a `‹ Portfolio` back link, the project name with its stage and status badges, a line with client · D365 code · period · currency, and three buttons: **Project Dashboard** (this project's own detail/report view; absent for an unsaved project), **Discard** and **Save**. Discard asks for confirmation and puts the whole form back to the last saved state (tags, actuals and newly created clients/programs are saved at once and are not affected); it is disabled when nothing changed. Save and Discard are hidden for viewers. There are no buttons at the bottom of the page.

**Section index** (2026-11-02): a list of the form's sections beside the cards (Client & program, Project info, Actuals, Tasks & resources, Monthly phasing, and the optional Pass-through costs, Functional groups, Tags); a click scrolls to the section and keeps it highlighted until the scroll ends (2026-11-20); otherwise the highlighted entry follows the scroll. An amber dot, with the reason as tooltip, marks Tasks & resources (tasks longer than a month, not completed, without a valid monthly split; tasks outside the period; tasks with an invalid rate), Monthly phasing (invalid amounts, or a phasing that does not add up to the billable totals) and Pass-through costs (invalid amounts). Under it, a Totals box with the budget, the hours and the number of tasks. Below 1024px wide the index becomes a row of tabs and Totals is not shown; below 768px the form shows one section at a time, chosen from a list that opens from the bottom of the screen.

**Project fields:**

| Field | Type | Notes |
|---|---|---|
| Name | text | Must match D365 Project Name in XLS |
| Start date | month | Shown and typed as `Dec 2025`, from a calendar or by hand (2026-10-24) |
| End date | month | Not before Start |
| Currency | select | **Read-only** (2026-10-01): a project takes the currency of the proposal it was generated from, and amounts are not converted yet, so the menu is disabled with the hint "Currency cannot be changed here: amounts are not converted yet. Contact a sysadmin if it must be corrected." (only a sysadmin can correct it, through the API). The menu lists the currencies an admin has activated (§7.7), symbol + name (see §7.7 "Number format") |
| Pipeline | select | Inherited from cost grid if linked |
| Status | select | Project status; allowed values depend on Pipeline (e.g. `Started At Risk` is available for `Committed`, `Expected`, and `Anticipated`; `SIP` disables the field entirely; `Canceled` disables it and preserves the current value) |
| Client | select | Optional |
| Program | select | Optional |
| Cost Grid Ref | auto | Set when generated from cost grid |
| Description | textarea | (2026-09-29) Free text on what the project is about; read-only for viewers. "Generate project" pre-fills it once from the proposal's Description, and existing linked projects were backfilled once when this shipped; after that it is independent of the proposal. Feeds the competence topics of the team profiles (§16.11) |

**Task fields:**

| Field | Type | Notes |
|---|---|---|
| Name | text | Must match "Task/Issue" column in XLS |
| Billable | boolean | Include in budget calculations |
| Completed | boolean | Locks monthly distribution |
| Start / End date | day | Shown and typed as `Dec 1, 2025`, from a calendar or by hand; End not before Start; optional, defaults to project dates. Disabled for viewers |
| Description | textarea | (2026-09-29) Free text on what the task covers; read-only for viewers; pre-filled once by "Generate project" from the proposal task's description. Feeds the competence topics (§16.11) |
| Monthly distribution | % per month | Required for multi-month tasks |
| Resources | role + sold hours + rate | Breakdown of sold effort. (2026-10-30) The hourly rate is typed and shown in the project's currency (§7.7); a value that is not valid in that convention stays in the field, outlined red, with the expected format as its tooltip, and **Save** is refused with "Fix the highlighted hourly rates before saving…" until it is corrected |

**Monthly % distribution (per task):** only shown for a task spanning more than one month — a single-month task has nothing to distribute. One editable cell per month the task covers, each a percentage; a badge next to the row gives live feedback on whether the entered percentages currently sum to 100%. (2026-11-02) Tasks are a table — period, roles, hours, total and split state per task — with one task open at a time for editing; **Spread evenly** fills an open task's months with an even split and **Clear** empties it; when tasks longer than one month and not completed have no valid split, one warning above the table counts them (2026-11-20: only those, the same tasks the Tasks & resources dot counts) and offers **Spread all evenly**, which fills only those tasks and never overwrites a valid split. The cells are read-only (can't be edited) once the task is marked Completed, for a single-month task, or for a viewer. This is the same distribution the Derive/Reforecast actions below read when spreading a task's budget/hours across its future months.

**Edit modes:** Visual form only. (A raw-JSON editor toggle existed in the former shared `js/config-form.js`, but was confirmed unreachable on `project-config.html` — no toggle button existed in this page's markup — during its 2026-07 Vue 3 migration, and was not ported. `portfolio.html`'s own separate copy of this config modal, which also referenced that file, was confirmed unreachable and dropped entirely during that page's own 2026-07 Vue 3 migration; the file itself was deleted on 2026-07-27, `2d4446f`, once `planning.html`'s migration confirmed it was dead there too.)

**Other sections in the form:** Pass Through Costs (external cost line items), Monthly phasing — one card with a **Budget | Hours** switch for the monthly budget (Phasing) and sold-hours (Planning) grids, a bar per month (dark for months with loaded actuals) and a line saying whether the month values add up to the billable total (2026-11-02) — Functional Groups (named role groupings) and Tags — each a distinct area of the same full-page form.

**Pass Through Costs (PTC):** external costs not tied to sold hours — licences, travel, and similar — added as individual line items, each with a title, an optional free-text note, an amount, and the month it occurs in (chosen from the project's own configured months; the project's start/end dates must be set first). A running "Total PTC" figure sums every item. Any item can be removed, after confirming. An amount that cannot be read in the project's currency stays in its field, outlined red, with an example of the format as tooltip, and Save is refused until it is corrected; the same applies to the Phasing cells (2026-11-01). The server also refuses a PTC or phasing amount that is negative, not a number, has more decimals than the project's currency allows, or exceeds the amount column's limit; nothing is saved for that section and the save reports it as failed (2026-11-02).

**Functional Groups** (2026-09): each group is a name plus a list of role rows, one row per role membership — a free-text role name (must match the "Job Role: Name" column in the uploaded XLS) plus a task dropdown, scoped to this project's own tasks, defaulting to "Any task". Picking a specific task claims that role's hours only on that task for this group — used to keep a functional area's reporting total precise when the same role is billed at different rates on different tasks (see §6.3); leaving it as "Any task" claims the role everywhere it appears, matching the group's pre-2026-09 behavior.

**Actuals section** (2026-09): manages the D365 timesheet data imported for this project.
- **Load actuals** — upload an Excel timesheet file (same mechanism as the Project Reporting single-project detail view's button of the same name, §6.1).
- **View** — opens a popup listing every imported row for this project: Date, Owner, Role, Task, Hours, Notes, Fee, Spent (Fee is the hourly rate resolved and stored at import time, §8.3; Spent = Fee × Hours). Shown only once actuals exist; visible to viewers too.
- **Download actuals** (download icon) — downloads the same rows/columns as an Excel `.xlsx` file, named `<Client>_<ProjectName>_<ProjectCode>_<YYYYMMDD>.xlsx`. Shown only once actuals exist; visible to viewers too.
- **Delete actuals** (bin icon) — permanently removes all imported actuals for this project's D365 code, after a confirmation prompt. Hidden for viewers.
- A save refused for its dates (an inverted or impossible project or task period, 2026-10-24) keeps the user on the page with "Save failed: … not saved …" followed by "Reason:" and the server's message; task dates may be typed with single-digit day and month (`1/5/2026`).
- (2026-10-26) A task date cannot lie outside the project period: the task date pickers disable days outside it and the period pickers disable months that would leave a task out; the server refuses a save of tasks outside the period, or a period change that pushes a task out. A project that already holds such a task shows "Outside the project period" on the task and a notice under the page head (not shown to viewers); "Derive from task dates" adds the budget and hours that lie outside the period to its confirm and does not distribute them. (2026-10-28) One Save can shrink or shift the period and move the tasks into it; the notice says that tasks and the period are not saved while a task is outside it, and that other changes are. (2026-11-13) A task that was saved before and is unchanged no longer blocks a save when it already lies outside the period; a renamed or edited task is checked in full. Monthly phasing, pass-through costs and monthly hour planning cannot be saved for a month outside the project period (a month already saved there is tolerated; a project without a period has no limit). Task dates may also be typed as `Dec 1st, 2025`, `Dec 1,2025`, `1 Dec, 2025` or `Sept 30, 2025`. The phasing and hours totals the form checks count only the project's months, so months left outside the period after it is narrowed do not cause a false imbalance.
- Saving the project form (**Save**) now returns to this project's own detail view in Project Reporting, rather than the bare project list.
- (2026-11-18) **Save is all or nothing.** It sends only what changed since the project was opened; when one part is refused the reason is shown and nothing of the form is saved. If someone else saved the project in the meantime, Save says "This project was changed by someone else since you opened it." and offers **Reload**, which asks "Discard your unsaved changes and reload this project?" and shows the project as saved; **Reload** is offered too when the server's answer was lost. A project deleted in the meantime gives "Save failed: Project not found" and is never recreated. The stage is sent only when the user changed it, so a stage set from the proposal is not overwritten.

Phasing and Planning are manual grids by default (one currency/hours input per month, freely editable). Two actions can bulk-fill them instead of hand-entry — both share the same confirm-modal UI, but compute completely different numbers:

#### Derive from Task Dates vs. Reforecast

| | **Derive from Task Dates** | **Reforecast** |
|---|---|---|
| Button | `⟳ Derive from task dates` | `↻ Reforecast from actuals` |
| Visible when | Always | Only once actuals exist for the project's D365 code in the uploaded timesheets |
| Data source | Task `startDate`/`endDate` and sold hours/budget only — no actuals | Actual timesheet hours from the loaded XLS for the billable tasks, matched by task name, at any date, plus sold hours/budget; a row whose role is not on the task is valued at the task's first resource rate (2026-11-05) |
| What it touches | All months (past and future alike) | Months with actuals vs. **current/future** months (from the current calendar month on), handled differently |
| Past months | N/A — not treated specially | Every month with actuals shows the **true** spend and hours from the XLS, overruns included (2026-11-05). A correction that nets a month below zero is carried onto the earlier months. Actuals dated outside the project months count as consumed but are not written |
| Future months | Each task's `soldHours × hourlyRate` (and hours) is split across months by day-overlap: `overlapDays / taskTotalDays` fraction of the task falling in that month | The project's **net remaining** — sold minus everything consumed, never below zero — is shared among the tasks with an open month in their dates, in proportion to each task's own margin (budget and hours separately); a task over its sold total gets nothing, and a task already ended passes its margin on. Each share follows the task's `monthlyDistribution` over its open months if it sums to ~100%, otherwise is split evenly. With no task able to receive it, the net remaining is split evenly over the project's open months (2026-11-05) |
| Rounding | Hours across all months round to the nearest quarter-hour, with the sum guaranteed to exactly match the total distributed — never a value the confirmation modal didn't already show; each month's budget rounds to the project currency's decimals, independently | Future months: hours round to the nearest quarter-hour with the sum guaranteed to exactly match the residual being distributed (no cumulative drift across months). Every month's budget, past months included, rounds to the project currency's decimals, independently (2026-11-02). Past months keep exact actual hours |
| Result | Both Phasing and Planning grids updated | Both Phasing and Planning grids **fully overwritten** |
| Confirmation | Standard confirm modal | Modal states that months with actuals are replaced with actuals and shows the net remaining budget and hours distributed over the current/future months; when the project is over, it adds the consumed and sold amounts; when no month is open, it says the net remaining is not distributed |
| Persisted to server | Only when the user subsequently clicks the page's normal **Save** | Same — Save is a separate, explicit step |

**No snapshot/rollback.** `project-config.html` has no `↩ Rollback` control and never saves a pre-run snapshot — confirmed, during that page's 2026-07 Vue 3 migration, to have been unreachable dead code already (the former `js/config-form.js` contained the underlying `cfgSaveReforecastSnapshot`/`cfgRollbackReforecast` functions and localStorage mechanism, until that file was deleted on 2026-07-27, `2d4446f`; `portfolio.html`'s own separate copy of this config modal was confirmed unreachable and dropped entirely during that page's own 2026-07 Vue 3 migration, and no live page reachable from normal navigation exposes a rollback button). A Derive/Reforecast run cannot be undone once it overwrites the on-screen grids, other than by reloading the page before clicking **Save** (which discards all unsaved edits, not just the derived/reforecasted ones).

**No blocking error (2026-11-05):** Reforecast no longer refuses a run because of a task's monthly distribution — the former carry-forward check and its *"Cannot reforecast"* message are gone. A project over its sold total is reported in the confirmation instead.

**Unsaved changes warning (2026-09-30):** a successful Derive/Reforecast only updates the on-screen grid inputs — it does not touch the server until **Save** is clicked. `project-config.html` keeps a snapshot of the project as last loaded/saved; if anything on the page differs from it (Derive/Reforecast results or any other edit) and the user closes or reloads the tab, or navigates away (including via "← Back to Portfolio"), the browser's own native leave-page prompt appears. A successful Save refreshes the snapshot, so the redirect after Save never prompts; viewers never see the prompt. Tags, actuals upload/delete and the New client/New program modals persist immediately and are not part of this check. The prompt text is the browser's and cannot be customised.

Neither action validates that Phasing/Planning sums match the task totals; saving proceeds with only a soft warning if Phasing is entirely empty while billable tasks exist.

The entire form is read-only for viewers (see §18.3).

