# Pipeline snapshots — `api/src/routes/pipeline-snapshots.js`

Deal-level copies of the pipeline, taken at every month end by a job and on request, never changed afterwards, and the routes that read a pipeline year's totals "as of" a snapshot or today. Spec: `docs/superpowers/specs/2026-12-18-pipeline-reporting-c2-snapshot-engine-design.md`. No page reads them yet.

## Data

Migration `042_pipeline_snapshots.sql` ([docs/db/migrations.md](../db/migrations.md)): `pipeline_snapshots` (header, with the stage weights in force), `pipeline_snapshot_deals` (one row per proposal), `pipeline_snapshot_runs` (failed month-end attempts only); migration `043_pipeline_snapshot_phasing.sql`: `pipeline_snapshot_phasing` (the monthly phasing of the deals' proposals and projects). No route updates or deletes a row; snapshots are not in any `_db-reset` scope.

A deal row is a proposal whose reference version (`potVersionsCte()`, `api/src/lib/pot-fee-sql.js`) is not Draft and has a `pipeline_year`, Canceled included, with the proposal name, the version label, the client (id, name, group), the owner id, currency, rate, `fee_original` and `fee_eur` rounded to cents (a rate of 0 counts as 1). The owner's name is not stored: it is read from `users` at read time, `null` when the user no longer exists. The client name is stored.

## Service — `api/src/services/pipeline-snapshots.js`

- `dealRowsSql()` is the one deal query. The capture inserts its rows with one `INSERT … SELECT`; the "today" reading selects the same rows live. Per stage, both match the counts of `GET /api/pots/pipeline-summary`, and its totals to the cent per deal: a deal's fees are rounded to cents before the sum, `pipeline-summary` sums them unrounded.
- `takeSnapshot(client, { asOf, kind, label, userId })` runs in the caller's transaction: the weights from `pipeline_stage_weights` (1 / 70 / 90 / 100 when the row is missing), the header with `phasing_recorded = true`, the deal rows, then the phasing rows of those deals (`phasingRowsFor`) in one `INSERT … SELECT * FROM unnest(…)`, none when there are none.
- `phasingRowsFor(db, deals)` computes, with `api/src/lib/phasing.js` and `api/src/services/phasing.js`, the phasing of each deal's reference version (`kind = 'proposal'`) and of the projects linked to it by `projects.cg_version_id` (`kind = 'project'`, with the project's name and currency, `hours` null), over the whole arc of months, Canceled deals included, each entity and month rounded by `roundMonth` with the version's `currency_rate`. A deal without dates has no row.
- `takeOnRequest({ asOf, label, userId })` and `takeMonthEnd` open their transaction with `SET TRANSACTION ISOLATION LEVEL REPEATABLE READ` as its first statement (before the advisory lock), so the deal rows and the phasing rows read the same state.
- `readPhasing({ year, snapshotId, kind })` — the phasing of a year as of a snapshot (its rows of that `kind` for the year's deals) or today (the live deals and `phasingRowsFor` read in one `REPEATABLE READ` transaction), both through `phasingReading`; null for an unknown snapshot.
- `takeMonthEnd({ asOf, trigger, userId })` takes `pg_try_advisory_xact_lock(hashtext('pipeline_snapshot'))`; without the lock it answers `{ skipped: true, reason: 'busy' }`, with a `month_end` already there (or a `23505` on `pipeline_snapshots_month_end_uq`) `{ skipped: true, reason: 'exists' }`. Any other error is rolled back, recorded in `pipeline_snapshot_runs` outside the failed transaction, and rethrown. The deal rows go in one statement, so one row the table refuses (a fee past `NUMERIC(14,2)`) fails the whole snapshot; the recorded error names the cause, and Retry succeeds only once that proposal is corrected.
- `readDealHistory(costGridId)` — the answer of the `deal-history` route, `null` for a 404.
- `monthEndState(asOf)`, `listSnapshots(year)`, `snapshotItem(id, year)`, `snapshotHeader(id)`, `readDeals({ year, snapshotId })`, `readReading({ year, snapshotId })` — `snapshotId: null` is today.

Totals come from `aggregateDeals` ([docs/api/lib.md](lib.md), `pipeline-reporting.js`): `total` and `weighted` over SIP, Expected, Anticipated and Committed; Canceled is counted in `stages` and stays out of both. A deal's weight is its stage's weight in the snapshot header.

## Month-end job — `api/src/services/pipeline-snapshot-worker.js`

Started by `api/src/index.js` after `app.listen`, next to the profile worker; `[pipeline-snapshot-worker] started (tick every 60 s)` in the API log.

- Every 60 s, unless a tick is still running, `tickOnce()` takes the Rome day (`todayInRome`), its target month end (`lastMonthEnd`: the last day of the month before), reads `monthEndState` from the database and asks `monthEndDue`.
- Due means: no `month_end` snapshot for that date, no recorded failure for it, and today at most 7 days after it. The first tick after midnight of the 1st in `Europe/Rome` takes it with `trigger = 'automatic'` and `taken_by` null.
- After a stop longer than 7 days, or for any older month end, nothing is taken automatically; `POST /api/pipeline-snapshots/retry` takes the last month end on request, whatever its age.
- A failure is recorded in `pipeline_snapshot_runs` by `takeMonthEnd` and never retried by the job. An error of a tick is logged as `[pipeline-snapshot-worker] tick: …` and the process goes on.

Tests: `pipeline-snapshot-worker.test.js` (`tickOnce` with injected state and capture); the capture itself through `retry` (`SNP-07`, `SNP-12`).

## Routes

Every route is `requireAuth, requireAdmin`. The router is mounted once on `/api` with full paths, before `configRoutes`. `year` is a four-digit integer, otherwise `400`.

| Route | Answer |
|---|---|
| `GET /api/pipeline-snapshots?year=Y` | `{ snapshots, failedMonthEnd }`. Each snapshot, newest `as_of` then `taken_at` first: `{ id, asOf, kind, label, takenAt, takenBy: { id, name } \| null, late, phasingRecorded, weights, deals, total, weighted, stages: { SIP, Expected, Anticipated, Committed, Canceled: { count, total } } }`; `deals` (four stages), `total`, `weighted` and `stages` are those of year `Y`; the `201` answers of the two `POST`s carry `stages` too. `failedMonthEnd` = `{ asOf, attemptedAt, error }` of the last month end when it has a failure and no snapshot, else `null`. |
| `POST /api/pipeline-snapshots` `{ label? }` | `201` with the item (current year in `Europe/Rome`) of a new `on_request` snapshot as of today in `Europe/Rome`, `takenBy` the caller. The label is trimmed, blank = `null`; not text or past 80 characters → `400 { error, code: 'SNAPSHOT_RULE' }`. Several on the same day are allowed. Past the per-user limit of `snapshotLimiter` (`api/src/routes/pipeline-snapshots.js`, case SNP-23) → `429 { error, code: 'SNAPSHOT_RATE' }` before any write; the count starts after the label check and a failed write gives its slot back (the read-back of the new item does not) (in-memory limiter, lost on restart; the retry route is not limited). |
| `POST /api/pipeline-snapshots/retry` | `201` with the item of the `month_end` snapshot of the last month end, `takenBy` the caller, also past the job's 7-day window. `409 SNAPSHOT_EXISTS` when it exists, `409 SNAPSHOT_BUSY` when the lock is held. |
| `GET /api/pipeline-reporting/reading?year=Y&asOf=today\|<snapshotId>` | `{ asOf, snapshotId, kind, weights, stages: { SIP, Expected, Anticipated, Committed, Canceled: { count, total } }, total, weighted, target, coverage, toBeIdentified }`. `today` uses the live rows and current weights (`snapshotId`/`kind` `null`); a snapshot uses its rows and its weights. `target` = `{ amount, effectiveDate }` in force at `asOf`, or `null`; `coverage` and `toBeIdentified: { total, weighted }` (each `{ gap, over, surplus }`) are `null` without a target. |
| `GET /api/pipeline-reporting/phasing?year=Y&asOf=today\|<snapshotId>&kind=proposal\|project` | `{ asOf, snapshotId, kind, phasingRecorded, months, entities, totals }`. `months`: the twelve `YYYY-MM` of the year. `entities`: one per proposal of the year's deals (`kind=proposal`, `entityId` its reference version), or one per linked project that has phasing (`kind=project`; a project whose `projects.phasing` is empty has no row and is not listed), Canceled included: `{ costGridId, entityId, name, stage, currency, currencyRate, phased, months: { 'YYYY-MM': { hours, amountOriginal, amountEur } } }`, months of the year only, `hours` null for a project, `phased` false when a proposal has no phasing in any month of its arc (always true for a listed project). Projects of one deal are listed by `entityId`. `totals`: `{ 'YYYY-MM': { hours, amountEur } }`, the sum of the entities that are not Canceled (`hours` null for projects). A snapshot with `phasingRecorded` false answers no entities and zero totals. `kind` other than the two values → `400`. |
| `GET /api/pipeline-reporting/deals?year=Y&asOf=today\|<snapshotId>` | `{ asOf, snapshotId, deals: [{ costGridId, versionId, proposalName, versionLabel, stage, clientId, clientName, clientGroupId, ownerId, ownerName, currency, currencyRate, feeOriginal, feeEur }] }`, Canceled included, real values, no weights. |
| `GET /api/pipeline-reporting/deal-history?costGridId=<uuid>` | `{ costGridId, proposalName, clientName, ownerName, pot: { name, kind: 'client' \| 'group' } \| null, current: { versionId, versionLabel, stage, pipelineYear, currency, feeOriginal, feeEur } \| null, inStageSince: { date, recorded }, historyStartsAt, events }`. `events`, newest first by instant (a snapshot counts as the end of its `Europe/Rome` day): `stage` (`at, versionId, versionLabel, from, to, by, feeBefore, feeAfter`), `published` and `versionCreated` (`at, versionId, versionLabel, stage, by, fee`) from the change log of the proposal's versions (`api/src/lib/deal-history.js`), and `snapshot` (`date, snapshotId, kind, label, stage, feeEur, weight`) per snapshot row of the proposal, `weight` that of its stage in the snapshot's header (`null` for Canceled). `current` is the live deal row of any year, `null` when the proposal is deleted or its reference version is Draft; name, client and owner come from the proposal, else the latest snapshot row. `pot` is the client's POT for `current.pipelineYear`, else its group's; the fee of a change-log event is read from the role lines of the logged structure only. `inStageSince.date` is the timestamp of the event that put the current version in its stage. `costGridId` not a UUID → `400`; no version, log row, snapshot row or proposal → `404`. |

An `asOf` that is neither `today` nor the id of an existing snapshot answers `404`. There is no `PUT`, `PATCH` or `DELETE`.

`late` is true when the Rome calendar day of `taken_at` is later than `as_of` + 1 day.

The writes do not go through `versionedWrite`: the tables are append-only, as `pipeline_year_targets` is, and are not save-contract entities. They do not change planning inputs, so `PLANNING_WRITE_PREFIXES` does not list them.

## Decisions fixed for the next cycles

- **Stage history:** no event table. Who moved a deal, when, and the days in a stage are derived from `change_log` (`entity_type = 'cost_grid_version'`, `snapshot->>'pipeline'`, `user_id`, `at`) over the proposal's versions, plus the snapshot rows. The reader is `readDealHistory` (`deal-history` route above); before migration 037 there is no history.
- **Drawer POT:** the POT shown by the deal-history drawer is the client's for the deal's pipeline year, else its group's; no weight is ever attached to a single deal, only the weight in force on a snapshot entry.
- **Phasing in snapshots:** delivered by cycle 3 (2026-12-21), see the service and the route above; snapshots taken before it keep `phasing_recorded = false`.

Tests: `test-api.js` `SNP-01..SNP-23` (`PHS-01..05` pin the live phasing routes the snapshot phasing must match); the rules in `api/src/lib/pipeline-reporting.test.js` and `api/src/lib/phasing.test.js`.
