-- Pipeline reporting cycle 2: deal-level pipeline snapshots
-- (spec 2026-12-18-pipeline-reporting-c2-snapshot-engine §2).
-- All three tables are append-only: no route updates or deletes a row (ON DELETE CASCADE exists for
-- integrity only). pipeline_snapshot_deals has no FK towards deals, clients or users: a row deleted
-- later stays in the old snapshots. pipeline_snapshot_runs records only failed month-end attempts.
-- Re-runnable (IF NOT EXISTS).
BEGIN;

CREATE TABLE IF NOT EXISTS pipeline_snapshots (
  id               UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  as_of            DATE        NOT NULL,
  kind             TEXT        NOT NULL CHECK (kind IN ('month_end', 'on_request')),
  label            TEXT,
  taken_at         TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  taken_by         UUID        REFERENCES users(id) ON DELETE SET NULL,
  w_sip            SMALLINT    NOT NULL,
  w_expected       SMALLINT    NOT NULL,
  w_anticipated    SMALLINT    NOT NULL,
  w_committed      SMALLINT    NOT NULL,
  phasing_recorded BOOLEAN     NOT NULL DEFAULT false
);

CREATE UNIQUE INDEX IF NOT EXISTS pipeline_snapshots_month_end_uq
  ON pipeline_snapshots (as_of) WHERE kind = 'month_end';

CREATE INDEX IF NOT EXISTS idx_pipeline_snapshots_as_of
  ON pipeline_snapshots (as_of DESC, taken_at DESC);

CREATE TABLE IF NOT EXISTS pipeline_snapshot_deals (
  snapshot_id     UUID          NOT NULL REFERENCES pipeline_snapshots(id) ON DELETE CASCADE,
  cost_grid_id    UUID          NOT NULL,
  version_id      UUID          NOT NULL,
  proposal_name   TEXT          NOT NULL,
  version_label   TEXT,
  pipeline_year   INTEGER       NOT NULL,
  stage           TEXT          NOT NULL,
  client_id       UUID,
  client_name     TEXT,
  client_group_id UUID,
  owner_id        UUID,
  currency        TEXT          NOT NULL,
  currency_rate   NUMERIC,
  fee_original    NUMERIC(14,2) NOT NULL,
  fee_eur         NUMERIC(14,2) NOT NULL,
  PRIMARY KEY (snapshot_id, cost_grid_id)
);

CREATE INDEX IF NOT EXISTS idx_pipeline_snapshot_deals_year
  ON pipeline_snapshot_deals (snapshot_id, pipeline_year);

CREATE TABLE IF NOT EXISTS pipeline_snapshot_runs (
  id           UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  as_of        DATE        NOT NULL,
  attempted_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  trigger      TEXT        NOT NULL CHECK (trigger IN ('automatic', 'retry')),
  error        TEXT        NOT NULL,
  user_id      UUID        REFERENCES users(id) ON DELETE SET NULL
);

CREATE INDEX IF NOT EXISTS idx_pipeline_snapshot_runs_as_of
  ON pipeline_snapshot_runs (as_of, attempted_at DESC);

COMMIT;
