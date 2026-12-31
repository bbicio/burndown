# scripts/run-tests.sh

Ephemeral, fully isolated Docker Compose stack for the integration-test profile (distinct `-p pdash_test` project name, `pdash-db-test`/`pdash-api-test` container names, no host ports at all via `ports: !override []`); reuses `scripts/test-branch.sh`'s `load_env()`/`write_override()` (`!override` merge tag)/`wait_healthy()` verbatim rather than reinventing them (its own `load_env()` copy received the identical 2026-08 fix documented in `docs/scripts/test-branch.md`, kept duplicated by design — no shared shell-library convention exists in this project); applies all `api/src/db/migrations/*.sql` explicitly before starting `api` (the `test` service's own command never applied migrations itself — confirmed via `api/Dockerfile`/`create-admin.js`, so the old bare `docker compose --profile test run --rm test` command only ever "worked" by silently attaching to the main stack's already-migrated volume, a real data-isolation risk, not just a naming conflict); `trap cleanup EXIT` guarantees containers + the disposable `pdash_test_pgdata`-prefixed volume + the generated `docker-compose.test.yml` override are removed on every exit path (pass, fail, or interrupt); replaces the old bare command as `/finish-cycle` Gate 1's documented test command (`.claude/commands/finish-cycle.md`) and as `TEST_CASES.md`'s "Auto" coverage legend; `docker-compose.test.yml` is gitignored.

This file holds the full cycle-by-cycle hardening history for `scripts/run-tests.sh`. `CLAUDE.md`'s File structure entry keeps only the short summary above plus a pointer; when working on this script, read this file, not that line, for the detail. See `/sync-docs`'s routing rule for where future changes to this file should be written.

## Cycle 2 hardening (2026-08)

Added: an invocation-directory guard (exits 1 before any Docker call if `docker-compose.yml`/`api/src/db/migrations/` aren't found relative to cwd); an unconditional pre-cleanup (`$COMPOSE down -v --remove-orphans`) at script start, running *after* `write_override` (the override file must already exist, since `$COMPOSE` references it via `-f` — otherwise the pre-cleanup silently no-ops, a bug caught by the cycle's own final whole-branch review) — so state left over from a `SIGKILL`'d prior run (which bypasses the `EXIT` trap) doesn't leak into the next one; and a conditional `--build` for `api` only, gated on a hash of `api/Dockerfile`+`api/package.json` against a gitignored marker (`.run-tests-image-hash`, repo root) — `db` drops `--build` entirely since it has no build context (`image: postgres:16-alpine` directly, no Dockerfile).

## Cycle 3 hardening (2026-08)

The duplicated `$COMPOSE down -v --remove-orphans` command is now a single shared `compose_down()` function (used by both `cleanup()` and the pre-cleanup call); an `mkdir`-based concurrency lock, acquired right after the cwd guard and released in `cleanup()`, prevents two simultaneous invocations from tearing each other down — the lock lives at a shared `${TMPDIR:-/tmp}/pdash_test.run-tests.lock` path rather than inside the repo checkout, since the `pdash_test` Docker project it protects is daemon-global, not scoped to any one git worktree (two different worktrees each acquiring their own checkout-local lock was the exact bug this final form avoids, caught by this cycle's own whole-branch review); the lock-contention error message names the exact `rmdir` command to recover from a genuinely stale lock.

## LLM stub for topic extraction (2026-09-29, profile descriptions cycle)

The integration suite exercises topic extraction against a local stub instead of the real Anthropic API. The `test` service is started with `run --rm --use-aliases test` (the `--use-aliases` flag gives the one-off container its service name as a network alias), so the isolated `api` container can reach the stub that `test-api.js` starts inside the test container, at `http://test:4010`. The generated `docker-compose.test.yml` override therefore also sets, for `api`, `ANTHROPIC_API_KEY: test-key` and `ANTHROPIC_BASE_URL: http://test:4010`, and for `test`, `LLM_STUB_ENABLED=1` (the stub only starts when it is set). Nothing in this stack can reach the real Anthropic API. Without these settings the extraction tests (`TX-*`, `PT-*`) cannot run: the API would skip extraction (no key) or call the real service.

## Smartsheet stub (2026-12-30)

`test-api.js` starts another stub, a fake Smartsheet, at `http://test:4020/2.0`. The generated override sets, for `api`, `SMARTSHEET_TOKEN: test-token`, `SMARTSHEET_BASE_URL`, `SMARTSHEET_WORKSPACE_ID: "1"`, `SMARTSHEET_TEMPLATE_ID: "2"` and `SMARTSHEET_SERVICE_ACCOUNT: pdash-service@example.test`, and for `test`, `SMARTSHEET_STUB_ENABLED=1` (the `SS-*` cases are skipped without it). The stub accepts only `Bearer test-token` and records every request. Which sheet answers what is chosen by its id. A sheet read answers in the real API's shape (tagged columns, an extra `Assigned To` column, rows from `state.sheets[<id>]`); `state.mode[<id>]` set to `401`, `403`, `404` or `500` forces that status for the sheet. The override also sets `SMARTSHEET_REFRESH_COOLDOWN_MS: "1500"` for `api`, the test-only value of the Refresh cooldown (the default is 30000); no other stack sets it.

## Backend unit tests (2026-11-10, gate1-tests)

After the `api` container is healthy and before the `test` service starts, the script runs `docker exec "$API_CONTAINER" node --test 'src/**/*.test.js'`. The glob is single-quoted, so Node expands it at any depth. The container mounts `./api/src` of the checkout the script runs from, so in a worktree it tests the branch's code, with `api/`'s dependencies. A red exits the script with a non-zero code before the integration suite runs; `cleanup` still tears the stack down.

## Mail goes to Mailpit (2026-11-11, B-416)

The generated `docker-compose.test.yml` adds a `mailpit` service (`axllent/mailpit`, pinned tag in the script's `MAILPIT_IMAGE`, no host ports) and points `api` at it with `SMTP_HOST: mailpit` and `SMTP_PORT: "1025"`, plus `depends_on` so Compose starts it with `api`. `SMTP_HOST: mailpit` keeps all mail inside the stack; Mailpit accepts the `.env` credentials. Its chaos API is enabled (`MP_ENABLE_CHAOS`), and the `test` service gets `MAILPIT_URL: http://mailpit:8025`: `test-api.js`'s `MAIL-*` section reads the mailbox and switches chaos on to make SMTP refuse every recipient, then off in a `finally`. `docker-compose.yml` has no `mailpit` service, so the main stack cannot reach it.

The override also sets `PASSWORD_BREACH_CHECK: "off"` on `api`: the password routes skip the Have I Been Pwned check (`api/src/services/passwords.js`), so the `PP-*` cases do not depend on the network or on HIBP's content. The main and branch stacks keep it on.

## Image reuse follows the lockfile and the shared image (2026-11-16, security c4)

Since `api/Dockerfile` installs with `npm ci`, the hash that decides `--build` covers `api/Dockerfile`, `api/package.json` and `api/package-lock.json`. Every checkout shares the `pdash_test` compose project, so one `pdash_test-api` image: `.run-tests-image-hash` stores `<hash> <image id>` (`docker image inspect`), and the build is skipped only when both match. An id that cannot be read (no image, or a name Compose no longer uses) prints `No pdash_test-api image found: building it.` and builds. Pinned by `scripts/run-tests-image-hash.test.js`.

## SNP cases and the snapshot limiter

The SNP cases take snapshots through the per-user limiter of `api/src/routes/pipeline-snapshots.js` (`snapshotLimiter`, in memory). Run `test-api.js` against an API process that no other run has used in the last minutes; `run-tests.sh` starts a fresh one.
