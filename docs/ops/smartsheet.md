# Smartsheet — setup

Variables of the `api` container (`docker-compose.yml`, `.env.example`):

| Variable | Value |
|---|---|
| `SMARTSHEET_TOKEN` | API token of the PDash service account |
| `SMARTSHEET_BASE_URL` | Defaults to `https://api.smartsheet.com/2.0` |
| `SMARTSHEET_WORKSPACE_ID` | The workspace the created sheets are copied into |
| `SMARTSHEET_TEMPLATE_ID` | The template sheet |
| `SMARTSHEET_SERVICE_ACCOUNT` | The service account's email |

Configured means token, workspace and template are not empty. `SMARTSHEET_SERVICE_ACCOUNT` is required in practice: it is the address in the message `PDash cannot open this sheet. Share it with <account> and try again`.

The template has the columns `Task Name` (primary), `Start`, `Finish`, `Duration`, `Predecessors`, `Milestone` (checkbox) and `PDash task ID`, with the Gantt view and dependencies on.

The service account needs access to the template and the workspace, and to every sheet a user links (the sheet is shared with it).

`SMARTSHEET_REFRESH_COOLDOWN_MS` is a test-only override of the per-project Refresh cooldown (30000 ms by default, kept in the memory of the `api` process); set it only in `scripts/run-tests.sh`.

A new variable reaches the container only when it is recreated; `docker compose restart api` does not re-read the environment.

A Create can outlast the browser's request timeout on a large project or a slow Smartsheet: the page then shows the lost-answer message and re-reads the status; a second Create either stops at the already-linked check or deletes its own copy and answers `409`.

A timeout on the copy request can leave a copy PDash does not know about: find it in the workspace by its name, `<code> <name>`, and delete it by hand.

The token is never written to a response, a page or a log.
