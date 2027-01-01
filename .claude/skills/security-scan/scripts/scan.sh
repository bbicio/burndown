#!/usr/bin/env bash
# Runs Semgrep, Gitleaks and Trivy in throwaway containers (docker run --rm)
# against the repository, read-only. Never touches a running container or a volume.
#
# Usage: scan.sh [output-dir]
#   output-dir defaults to <main checkout>/security-reports/<timestamp>
#
# Writes: semgrep.json, gitleaks.json, trivy-fs.json, trivy-image-<name>.json,
#         run.log (one line per tool: exit code and duration)
set -u

SEMGREP_IMAGE="semgrep/semgrep:1.189.0"
GITLEAKS_IMAGE="zricethezav/gitleaks:v8.30.1"
TRIVY_IMAGE="aquasec/trivy:0.77.0"

# Images the stack runs. The api image is built locally; the rest are pulled.
STACK_IMAGES="burndown-api:latest postgres:16-alpine nginx:alpine adminer:latest node:24-alpine"

export MSYS_NO_PATHCONV=1

# Host path as Docker on Windows wants it (C:/...), plain path elsewhere.
winpath() { (cd "$1" && (pwd -W 2>/dev/null || pwd)); }

docker info >/dev/null 2>&1 || { echo "Docker is not running." >&2; exit 2; }

WORK_TREE="$(git rev-parse --show-toplevel)"
# The history lives in the main checkout; a worktree's .git is only a pointer file.
MAIN_CHECKOUT="$(cd "$(git rev-parse --git-common-dir)/.." && pwd)"

OUT="${1:-$MAIN_CHECKOUT/security-reports/$(date +%Y-%m-%d-%H%M%S)}"
mkdir -p "$OUT"
OUT_H="$(winpath "$OUT")"
SRC_H="$(winpath "$WORK_TREE")"
GIT_H="$(winpath "$MAIN_CHECKOUT")"

LOG="$OUT/run.log"
: > "$LOG"
echo "commit $(git -C "$WORK_TREE" rev-parse HEAD)" >> "$LOG"
echo "tree   $WORK_TREE" >> "$LOG"

run() { # name, command...
  local name="$1"; shift
  local t0=$SECONDS
  echo ">> $name"
  "$@" > "$OUT/$name.stdout.log" 2>&1
  local rc=$?
  echo "$name exit=$rc seconds=$((SECONDS - t0))" | tee -a "$LOG"
}

# Application code only: what nginx serves, what the api container runs, and how they are built.
# Docs, dev tooling (scripts/, .claude/) and tests are not part of the running app.
INCLUDES=(--include '*.js' --include '*.mjs' --include '*.cjs' --include '*.html'
          --include 'Dockerfile*' --include 'docker-compose*.yml' --include 'nginx*.conf')
EXCLUDES=(--exclude node_modules --exclude backups --exclude shots
          --exclude .worktrees --exclude .claude --exclude security-reports
          --exclude .tokensave --exclude docs --exclude handbook --exclude scripts
          --exclude '*.test.js' --exclude test-api.js --exclude vitest.config.js
          --exclude 'docker-compose.test.yml' --exclude 'docker-compose.branch.yml')

# SCAN_ONLY="semgrep trivy-fs" runs only the named steps (semgrep, gitleaks, trivy-fs, trivy-images).
want() { [ -z "${SCAN_ONLY:-}" ] || [[ " $SCAN_ONLY " == *" $1 "* ]]; }

# 1. Semgrep: insecure code patterns. Registry packs need the network; metrics off.
#    safe.directory lets it list files with git instead of walking the slow mount.
#    The default 5 s per-rule timeout, after 3 hits, silently skips the app's larger files:
#    a longer timeout and no threshold keep every file scanned.
want semgrep && run semgrep docker run --rm -v "$SRC_H:/src:ro" -v "$OUT_H:/out" -w /src \
  -e GIT_CONFIG_COUNT=1 -e GIT_CONFIG_KEY_0=safe.directory -e GIT_CONFIG_VALUE_0='*' \
  "$SEMGREP_IMAGE" \
  semgrep scan --metrics=off --disable-version-check \
  --timeout 30 --timeout-threshold 0 --jobs 4 \
  --config p/javascript --config p/nodejs --config p/expressjs --config p/owasp-top-ten \
  --config p/xss --config p/sql-injection --config p/jwt \
  --config p/secrets --config p/dockerfile --config p/docker-compose \
  "${INCLUDES[@]}" "${EXCLUDES[@]}" --json --output /out/semgrep.json

# 2. Gitleaks: secrets in every commit of the history. --redact keeps them out of the report.
#    safe.directory: the mounted repo belongs to another uid inside the container.
want gitleaks && run gitleaks docker run --rm -v "$GIT_H:/repo:ro" -v "$OUT_H:/out" \
  -e GIT_CONFIG_COUNT=1 -e GIT_CONFIG_KEY_0=safe.directory -e GIT_CONFIG_VALUE_0='*' \
  "$GITLEAKS_IMAGE" git /repo --redact --no-banner \
  --report-format json --report-path /out/gitleaks.json --exit-code 0

# 3. Trivy on the file system: npm lockfiles, Dockerfile/compose misconfig, secrets.
#    A Windows bind mount is slow to walk: the default 5 min timeout is not enough.
#    .git is skipped because Gitleaks already covers the history.
TRIVY_CACHE="trivy-cache-pdash"   # named volume reused between runs for the vuln DB
want trivy-fs && run trivy-fs docker run --rm -v "$SRC_H:/src:ro" -v "$OUT_H:/out" -v "$TRIVY_CACHE:/root/.cache" \
  "$TRIVY_IMAGE" fs --scanners vuln,misconfig,secret --timeout 30m --no-progress \
  --skip-dirs .git --skip-dirs node_modules --skip-dirs api/node_modules --skip-dirs backups --skip-dirs shots \
  --skip-dirs .worktrees --skip-dirs .claude --skip-dirs security-reports \
  --skip-dirs docs --skip-dirs handbook --skip-dirs scripts --skip-dirs .tokensave \
  --skip-files '**/*.md' --skip-files '**/*.test.js' --skip-files test-api.js \
  --format json --output /out/trivy-fs.json /src

# 4. Trivy on each stack image, exported with docker save: no Docker socket in the container.
want trivy-images && for img in $STACK_IMAGES; do
  if ! docker image inspect "$img" >/dev/null 2>&1; then
    echo "trivy-image $img skipped=not-present-locally" | tee -a "$LOG"
    continue
  fi
  safe="$(echo "$img" | tr '/:' '__')"
  tar="$OUT/.image-$safe.tar"
  docker save "$img" -o "$tar"
  run "trivy-image-$safe" docker run --rm -v "$OUT_H:/out" -v "$TRIVY_CACHE:/root/.cache" \
    "$TRIVY_IMAGE" image --input "/out/.image-$safe.tar" --scanners vuln --no-progress \
    --format json --output "/out/trivy-image-$safe.json"
  rm -f "$tar"
done

echo "Raw results in: $OUT"
