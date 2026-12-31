#!/usr/bin/env bash
set -euo pipefail

if [ ! -f docker-compose.yml ] || [ ! -d api/src/db/migrations ]; then
  echo "scripts/run-tests.sh must be run from the repository root (docker-compose.yml and api/src/db/migrations/ not found here)." >&2
  exit 1
fi

LOCK_DIR="${TMPDIR:-/tmp}/pdash_test.run-tests.lock"
if ! mkdir "$LOCK_DIR" 2>/dev/null; then
  echo "Another run-tests.sh is already in progress (lock: $LOCK_DIR)." >&2
  echo "If no run is actually in progress, it is a stale lock — remove it with: rmdir $LOCK_DIR" >&2
  exit 1
fi

# Same load_env() as scripts/test-branch.sh, verbatim -- reads .env into this shell's own
# environment (docker compose auto-loads .env for container-internal variables, but the psql
# call below runs in this script's own shell, outside any container, and needs POSTGRES_USER/
# POSTGRES_DB directly).
load_env() {
  local env_file=".env"
  [ -f "$env_file" ] || return 0
  local line key val
  while IFS= read -r line || [ -n "$line" ]; do
    line="${line%$'\r'}"
    [[ "$line" != *=* ]] && continue
    key="${line%%=*}"; val="${line#*=}"
    key="${key#"${key%%[![:space:]]*}"}"; key="${key%"${key##*[![:space:]]}"}"
    [[ -z "$key" || "$key" == \#* ]] && continue
    [[ "$key" =~ ^[A-Za-z_][A-Za-z0-9_]*$ ]] || continue
    val="${val#"${val%%[![:space:]]*}"}"; val="${val%"${val##*[![:space:]]}"}"
    val="${val%\"}"; val="${val#\"}"
    val="${val%\'}"; val="${val#\'}"
    if [ -z "${!key+x}" ]; then
      export "$key=$val"
    fi
  done < "$env_file"
}

load_env

PROJECT="pdash_test"
OVERRIDE_FILE="docker-compose.test.yml"
COMPOSE="docker compose -p $PROJECT -f docker-compose.yml -f $OVERRIDE_FILE"

DB_CONTAINER="pdash-db-test"
API_CONTAINER="pdash-api-test"
# The stack's mail goes to Mailpit, defined only in the override: docker-compose.yml never has it.
MAILPIT_IMAGE="axllent/mailpit:v1.27"
MAILPIT_CONTAINER="pdash-mailpit-test"

write_override() {
  cat > "$OVERRIDE_FILE" <<EOF
services:
  db:
    container_name: ${DB_CONTAINER}
    ports: !override []
  api:
    container_name: ${API_CONTAINER}
    ports: !override []
    environment:
      ANTHROPIC_API_KEY: test-key
      ANTHROPIC_BASE_URL: http://test:4010
      SMTP_HOST: mailpit
      SMTP_PORT: "1025"
      PASSWORD_BREACH_CHECK: "off"
      SMARTSHEET_TOKEN: test-token
      SMARTSHEET_BASE_URL: http://test:4020/2.0
      SMARTSHEET_WORKSPACE_ID: "1"
      SMARTSHEET_TEMPLATE_ID: "2"
      SMARTSHEET_SERVICE_ACCOUNT: pdash-service@example.test
      SMARTSHEET_REFRESH_COOLDOWN_MS: "1500"
    depends_on:
      mailpit:
        condition: service_started
  test:
    environment:
      LLM_STUB_ENABLED: "1"
      SMARTSHEET_STUB_ENABLED: "1"
      MAILPIT_URL: http://mailpit:8025
  mailpit:
    image: ${MAILPIT_IMAGE}
    container_name: ${MAILPIT_CONTAINER}
    environment:
      MP_ENABLE_CHAOS: "true"
      MP_SMTP_AUTH_ACCEPT_ANY: "1"
      MP_SMTP_AUTH_ALLOW_INSECURE: "1"
EOF
}

wait_healthy() {
  local container=$1
  local retries=30
  until [ "$(docker inspect -f '{{.State.Health.Status}}' "$container" 2>/dev/null)" = "healthy" ]; do
    retries=$((retries - 1))
    if [ "$retries" -le 0 ]; then
      echo "Timed out waiting for $container to become healthy." >&2
      exit 1
    fi
    sleep 2
  done
}

compose_down() {
  $COMPOSE down -v --remove-orphans >/dev/null 2>&1 || true
}

cleanup() {
  compose_down
  rm -f "$OVERRIDE_FILE"
  rmdir "$LOCK_DIR" 2>/dev/null || true
}
trap cleanup EXIT

write_override

echo "Cleaning up any leftover state from a prior run..."
compose_down

echo "Starting isolated test stack (project: ${PROJECT})..."

$COMPOSE up -d db
wait_healthy "$DB_CONTAINER"

echo "Applying migrations to the fresh test database..."
# One psql session for all migrations (30 docker execs cost ~20-45s on Windows),
# but a \echo marker per file so the last "applying ..." line names the migration
# that failed — psql line numbers refer to the concatenated stream, not the file.
# The trailing newline keeps a file without one from fusing into the next.
for f in api/src/db/migrations/*.sql; do
  printf '%s\n' "\\echo applying $(basename "$f")"   # %s: printf would read \e as ESC
  cat "$f"
  printf '\n'
done | docker exec -i "$DB_CONTAINER" psql -U "${POSTGRES_USER:-pdash}" -d "${POSTGRES_DB:-pdash}" -v ON_ERROR_STOP=1

IMAGE_HASH_FILE=".run-tests-image-hash"
CURRENT_HASH=$(cat api/Dockerfile api/package.json api/package-lock.json | sha256sum | cut -d' ' -f1)
# Every checkout shares this compose project, so one image: the stored image id makes a rebuild by
# another checkout (another lockfile) count as a change. An id that cannot be read (no image, or a
# name Compose no longer uses) always builds.
API_IMAGE="${PROJECT}-api"
image_id() { docker image inspect --format '{{.Id}}' "$API_IMAGE" 2>/dev/null; }
CURRENT_ID=$(image_id || true)
[ -n "$CURRENT_ID" ] || echo "No ${API_IMAGE} image found: building it."

API_BUILD_FLAG="--build"
if [ -n "$CURRENT_ID" ] && [ -f "$IMAGE_HASH_FILE" ] && [ "$(cat "$IMAGE_HASH_FILE")" = "$CURRENT_HASH $CURRENT_ID" ]; then
  API_BUILD_FLAG=""
fi

$COMPOSE up -d $API_BUILD_FLAG api
wait_healthy "$API_CONTAINER"
echo "$CURRENT_HASH $(image_id)" > "$IMAGE_HASH_FILE"

echo "Running backend unit tests (node --test)..."
docker exec "$API_CONTAINER" node --test 'src/**/*.test.js'

set +e
$COMPOSE --profile test run --rm --use-aliases test
exit_code=$?
set -e

exit $exit_code
