# Smartsheet — `api/src/routes/smartsheet.js`

The Smartsheet sheet of a project: read the link, create a sheet from the template, link an existing sheet, unlink. Spec: `docs/superpowers/specs/2026-12-30-smartsheet-c1-create-link-design.md`. Setup: [docs/ops/smartsheet.md](../ops/smartsheet.md).

## Data

Migration `045_project_smartsheet.sql` ([docs/db/migrations.md](../db/migrations.md)): `project_smartsheet_links` (one row per project, `sheet_id` unique) and `project_smartsheet_baseline` (the dates written into a created sheet). The link is the saved entity `project_smartsheet_link` (`api/src/services/saved-entities.js`); its snapshot is the `link` shape below, with `linkedBy.name` from `users.first_name || ' ' || users.last_name`.

## Routes

Mounted at `/api/projects/:id/smartsheet`, before `/api/projects`. An `:id` that is not a UUID, or a project that does not exist, answers `404`.

| Route | Auth | Answer |
|---|---|---|
| `GET /` | `requireAuth` and access to the project (`api/src/services/project-access.js`), otherwise `404` | `{ configured, link }`; `link` is `null` or `{ id, sheetId, sheetName, permalink, origin, linkedAt, linkedBy: { id, name }, baselineCount, version }` (`baselineCount` is `0` for a linked sheet) |
| `POST /create` | `requireAuth, requireAdmin`, empty body | `201 { link }` |
| `POST /link` | `requireAuth, requireAdmin`, `{ ref }` | `201 { link }` |
| `GET /schedule` | `requireAuth` and access to the project | see Schedule |
| `POST /refresh` | `requireAuth` and access to the project | see Schedule |
| `DELETE /` | `requireAuth, requireAdmin`, `{ version }` | `200 { link: null }` |

Refusals: `409 { error }` when the project is already linked (checked before any Smartsheet call) or the sheet is linked to another project; `409 STALE` on `DELETE`; `400 { error, code: 'SMARTSHEET_RULE' }`; `502 { error, code: 'SMARTSHEET_UNAVAILABLE' }`; `503 { error, code: 'SMARTSHEET_NOT_CONFIGURED' }` before any Smartsheet call. Any other failure is a `500` with a generic text.

## Schedule

Migration `046_project_smartsheet_readings.sql`: `project_smartsheet_readings`, one row per link, holding the last reading. Neither route is admin-only: `requireAuth` and access to the project, otherwise `404 { error: 'Project not found' }`.

`GET /schedule` answers `{ configured, linked, sheetName, permalink, origin, serviceAccount, hasBaseline, reading }`. A project without a link answers `linked: false`, the name, link and origin `null`, `hasBaseline: false`, `reading: null`. `reading` is `null` or `{ readAt, readBy: { id, name } | null, broken, brokenAt, truncated, rows }`; a row is `{ id, parentId, level, name, start, finish, milestone, percent, pdashTaskId, order, base }`, `base` being `{ start, finish }` of the matching baseline row (`matchBaseline`, `api/src/lib/smartsheet-schedule.js`) or `null`, computed on every answer and never stored. Only these row fields are stored.

`POST /refresh` checks in this order: `404`; `409` not linked; `503 SMARTSHEET_NOT_CONFIGURED`; `429 { error, code: 'SMARTSHEET_COOLDOWN', retryAfter }`; then it reads the sheet (`readSchedule`).
- A reading saves the rows, `read_at`, `read_by` and `truncated` and clears `broken_at`; `200` as `GET /schedule`.
- Smartsheet `403`/`404` sets `broken_at`, keeps the rows; `200` with `reading.broken: true`.
- Smartsheet `401`: `502 Smartsheet refused the PDash service account`, nothing changes.
- Any other failure: `502 Smartsheet is not available right now. Try again later`, nothing changes.

The cooldown is per project, in the memory of the process (`api/src/lib/smartsheet-cooldown.js`), 30000 ms, and starts before Smartsheet is called, for any outcome; the Link does not start it. The order is: the cooldown is checked (`peek`), then the budget per user is taken (at most 20 Refreshes in any 60 s, `createBudget`), then the cooldown is taken, with no `await` between them; both refusals answer the same `429`. A Refresh refused by the cooldown does not use the budget, and one refused by the budget does not start the cooldown. Before it writes, the Refresh locks the project's link row (`FOR SHARE`) and checks that it still points at the sheet it read; when the link was removed or replaced meanwhile it writes nothing and answers `200` as `GET /schedule` does for the current state. At most the first rows of the sheet in sheet order are kept (`MAX_ROWS`), with `truncated: true` when the sheet has more.

## Create

1. `409` if the project is linked, `503` if not configured.
2. Reads the project, the phases and tasks of its proposal version (none when `cg_version_id` is null) and its tasks; `buildSheetPlan` and `baselineRows` (`api/src/lib/smartsheet-sheet.js`).
3. `copyTemplate(sheetName(code, name))`, `missingTemplateColumns` on the columns it returns, `addRows`.
4. One `versionedWrite` `create` inserts the link and the baseline rows.

A failure after the copy deletes the copy and answers `502 The sheet could not be created. Try again`, or the `409` of a project linked meanwhile; when the delete fails too, `502 The sheet could not be completed and PDash could not delete it: <sheet name>`. A template that lacks columns answers its own `400` after the copy is deleted.

## Link

`parseSheetRef` (`400` when null), `readSchedule`, `dateColumns` (`400` when null), then the insert, which saves the first reading in the same write. A `23505` on the insert answers the `409` of the constraint that failed (`project_id`: the project is linked; `sheet_id`: the sheet is linked to another project), so two concurrent links of one sheet never end in a `500`.

## Unlink

`versionedWrite` `delete` on the link's own id with `expectedVersion` from the body; the baseline goes with it (`ON DELETE CASCADE`). Smartsheet is not called.
