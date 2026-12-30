# Smartsheet C1 — probe report

**Date:** 2026-12-30
**Plan:** `docs/superpowers/plans/2026-12-30-smartsheet-c1-create-link.md`, Task 1
**Script:** `C:\Users\Fabrizio.Fortini\Progetti\pdash-smartsheet-poc\probe-c1.mjs` (outside the repo; prints no token, no header)
**Account:** developer account, US host `https://api.smartsheet.com/2.0`; template "PDash Template" (Gantt and dependencies on, the seven required columns); every probe sheet deleted at the end, checked by listing the account's sheets.

## The calls Task 3 implements

All requests carry `Authorization: Bearer <token>` and `Content-Type: application/json`. Errors come back as JSON `{ errorCode, message, refId }`.

### 1. Copy the template into the workspace

```
POST /sheets/{templateId}/copy
{ "destinationType": "workspace", "destinationId": <workspaceId as number>, "newName": "<sheet name>" }
→ 200 { "message": "SUCCESS", "result": { "id", "name", "accessLevel", "permalink" } }
```

- No `include` query: the copy carries the columns, Gantt view and dependency settings (`ganttEnabled: true`, `dependenciesEnabled: true` on the copy) and **no rows** (the template's empty rows are not copied).
- The result has no columns: read them with call 2.
- **The copy is not always readable at once:** in one of four runs the first `GET /sheets/{id}` right after the copy answered `404 errorCode 1006`; in the other three it answered 200 at once. `DELETE` of that copy worked. The client must retry a `404` on the read that follows a copy (observed: ready on the first retry; budget a few retries one second apart, inside the 15 s timeout per call).

### 2. Read a sheet and its columns

```
GET /sheets/{id or permalink code}
→ 200 { id, name, permalink, ganttEnabled, dependenciesEnabled, totalRowCount, columns: [{ id, title, type, primary?, ... }], rows: [...] }
```

- Columns of the copied template: `Task Name` `TEXT_NUMBER` (primary), `Start` `ABSTRACT_DATETIME`, `Finish` `ABSTRACT_DATETIME`, `Duration` `DURATION`, `Predecessors` `PREDECESSOR`, `Milestone` `CHECKBOX`, `PDash task ID` `TEXT_NUMBER`. The template's Gantt columns also carry `tags` (`GANTT_START_DATE`, `GANTT_END_DATE`, `GANTT_DURATION`, `GANTT_PREDECESSOR`); the column check goes by `title` (and `type` for `dateColumns`), as the plan says.
- With dependencies off, date columns are `DATE` (seen on the account's non-template sheet): `dateColumns` must accept both `DATE` and `ABSTRACT_DATETIME`, as the plan says.
- The 40-character code of the permalink (`https://app.smartsheet.com/sheets/<code>`) resolves: `GET /sheets/<code>` answered 200 with the same numeric `id`. `?pageSize=1` keeps the answer small when only the header and columns are needed.
- Sheet and workspace ids seen are 16 digits, below 2^53, so `JSON.parse` keeps them exact; store them as text (`sheet_id TEXT`) and send them as received.

### 3. Add rows: phases, then children with `parentId`

```
POST /sheets/{id}/rows
[ { "toBottom": true, "cells": [ { "columnId": <id>, "value": <value> }, ... ] }, ... ]
→ 200 { "result": [ { "id", ... }, ... ] }   (result order = request order)
```

- **One location per request.** Every row in a request must use the same location attribute and value: two phases in one request (all `toBottom: true`) worked; children of two different parents in one request answered `400 errorCode 1123 "Specifying multiple row locations is not yet supported"`. So: one request with all phase rows, then **one request per phase** with its children and its milestone, each `{ "parentId": <phase row id>, "toBottom": true, ... }`.
- Phase rows carry only `Task Name`; with dependencies on Smartsheet computes their Start, Finish and Duration from the children (seen: phase 2027-01-04 → 2027-01-28 from two children).
- **Dates.** Start as `YYYY-MM-DD`. **Finish as `YYYY-MM-DDT23:59:59`**: a plain `YYYY-MM-DD` Finish is read as midnight and moved back to the end of the previous working day (written 2027-01-15, read 2027-01-14T16:59:59, duration 9 working days instead of 10), except when it equals Start. `T23:59:59`, `T17:00:00` and `T16:59:59` all came back as the right day (`2027-01-15T16:59:59`, 10 days). A Finish on a Saturday (plain 2027-01-16) came back as Friday 2027-01-15: dates on non-working days snap to the working calendar.
- Read back, Start and Finish are local datetimes without zone (`2027-01-04T08:00:00`, `2027-01-15T16:59:59`) and Duration is a localised string (`10g`, `0`) — matters for cycle 2, not for C1.

### 4. Milestone row with dependencies on

Four variants, all written under a phase with `Milestone: true`:

| Variant | Cells written | Read back | Milestone in the Gantt |
|---|---|---|---|
| a | `Start`, `Duration: "0"` | Start = Finish 2027-01-29T08:00, Duration `0` | **yes** |
| b | `Start`, `Finish` same day | 08:00 → 16:59:59, Duration `1g` | no (one-day task) |
| c | `Start`, `Finish`, `Duration: "0"` | as a | yes |
| d | `Finish`, `Duration: "0"` | as a | yes |

**Use variant a:** `Task Name`, `Start: <date>`, `Duration: "0"`, `Milestone: true`. It is the only one that does not depend on how Smartsheet resolves a Start/Finish/Duration triple. This writes the `Duration` column on milestone rows, a sixth column beside the five the plan allows on rows; it carries no hours or amounts (see Ruling below).

### 5. Delete a sheet

```
DELETE /sheets/{id}
→ 200; a later GET /sheets/{id} → 404 errorCode 1006
```

## Errors observed

| Case | HTTP | errorCode | message |
|---|---|---|---|
| Invalid token | 401 | 1002 | `Your Access Token is invalid.` |
| Missing sheet by id (`/sheets/1`) | 404 | 1006 | `Not Found` |
| Unknown permalink code | 404 | 1006 | `Not Found` |
| Rows with mixed locations | 400 | 1123 | `Specifying multiple row locations is not yet supported…` |
| Read just after copy (intermittent) | 404 | 1006 | `Not Found` |

A sheet that exists but is not shared with the service account was not probed (no second account); Smartsheet documents it as 403 or 404, and the plan maps both to the "PDash cannot open this sheet…" text.

## Consequences for Tasks 2, 3, 5

- **Task 2:** `buildSheetPlan` gives the milestone a single `date`; the Finish formatting (`T23:59:59`) belongs to the service, not the pure plan.
- **Task 3:** `copyTemplate` → call 1; `getSheet` → call 2, with a retry on `404` when called right after a copy (`copyTemplate` can wait for readability itself, or `getSheet` takes a `{ retryNotFound }` option); `addRows` → call 3 with one request for phases and one per phase; milestone cells per variant a; `deleteSheet` → call 5.
- **Task 5:** the stub answers the copy with `{ result: { id, name, accessLevel, permalink } }`, rows with `{ result: [{ id }] }` in request order, and refuses a rows request with mixed locations with `400 { errorCode: 1123 }`, so the batching rule is pinned.
