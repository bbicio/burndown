# Smartsheet C2 — probe report

**Run:** 2026-12-30/31, developer account (US host), script `C:\Users\Fabrizio.Fortini\Progetti\pdash-smartsheet-poc\probe-c2.mjs` (outside the repo; prints `token: set|missing`, never the token or a header).
**Sheet:** a copy of the template, `PDash probe c2 <timestamp>`, with a phase and five children written by the script (two dated tasks, one task named `<img src=x onerror=alert(1)>`, a milestone, a row without dates); the user added a `% Complete` column by hand and wrote 40% on one task. The copy was deleted at the end.

## Sheet read

- `GET /sheets/{id}` without `pageSize` and `GET /sheets/{id}?pageSize=1000&page=1` both answer 200 with every row (`totalRowCount` 6, `rows.length` 6) and the same `columns`.
- Top-level keys: `id, accessLevel, cellImageUploadEnabled, columns, createdAt, dependenciesEnabled, effectiveAttachmentOptions, ganttEnabled, isMultiPicklistEnabled, modifiedAt, name, permalink, resourceManagementEnabled, resourceManagementType, rows, totalRowCount, version, workspace, userSettings`. No `projectSettings`.
- Row keys: `id, rowNumber, expanded, createdAt, modifiedAt, cells`, plus `parentId` on children and `siblingId` after the first child. A top-level row has no `parentId` key.
- Cells: `{ columnId, value, displayValue }`; an empty cell has neither `value` nor `displayValue`.

## Columns of the template

| Title | type | tags | primary |
|---|---|---|---|
| Task Name | TEXT_NUMBER | — | yes |
| Start | ABSTRACT_DATETIME | `["GANTT_START_DATE"]` | |
| Finish | ABSTRACT_DATETIME | `["GANTT_END_DATE"]` | |
| Duration | DURATION | `["GANTT_DURATION"]` | |
| Predecessors | PREDECESSOR | `["GANTT_PREDECESSOR"]` | |
| Milestone | CHECKBOX | — | |
| PDash task ID | TEXT_NUMBER | — | |
| % Complete (added by hand) | TEXT_NUMBER | — | |

- The `% Complete` column added by hand carries **no tag**. Its value is a **fraction**: `0.4` (number), `displayValue` `"40,00%"`.
- Smartsheet's documented tag for the Gantt percent column is `GANTT_PERCENT_COMPLETE`; it was not observed on this sheet.

## Values

- `Start`: `"2027-01-04T08:00:00"` (string), no `displayValue`.
- `Finish`: end of the working day, `"2027-01-14T16:59:59"`; a written `2027-01-29T23:59:59` reads back as `"2027-01-29T16:59:59"`. A milestone reads `"2027-02-05T08:00:00"` for both Start and Finish.
- The day is always the first ten characters of the text.
- `Duration`: string with the locale's unit (`"24g"`, `"9g"`); a milestone has `"0"`.
- `Milestone`: `true` (boolean) when ticked; absent when not.
- A parent row gets Start/Finish/Duration rolled up from its children.
- A row name with markup comes back identical, in `value` and `displayValue`.

## Errors

- Deleted sheet: `GET /sheets/{id}` → **404**, `errorCode 1006`, `Not Found`.
- Sheet no longer shared with the service account: **not measured** (no sheet owned by another user was available). C1's rule treats 403 and 404 alike, and the plan does the same.

## What Tasks 2-3 implement from this

- Start/Finish by the `GANTT_START_DATE`/`GANTT_END_DATE` tags first (as planned).
- `percent`: the column tagged `GANTT_PERCENT_COMPLETE`, otherwise the column titled `% Complete`; a numeric value is a fraction 0–1, shown as an integer 0–100 (`Math.round(v * 100)`, clamped); anything else → `null`.
- `milestone`: the `Milestone` checkbox's `true`.
- One request `GET /sheets/{ref}?pageSize=1000&page=1`.
