-- Pipeline reporting cycle 1: per-year pipeline target history and the global stage weights
-- (spec 2026-12-18-pipeline-reporting-c1-target-weights §2).
-- pipeline_year_targets is append-only (no route updates or deletes a row); pipeline_stage_weights is a
-- single-row table (id = 1) registered as a save-contract entity (version + change_log).
-- Re-runnable (IF NOT EXISTS, ON CONFLICT DO NOTHING).
BEGIN;

CREATE TABLE IF NOT EXISTS pipeline_year_targets (
  id               UUID          PRIMARY KEY DEFAULT gen_random_uuid(),
  pipeline_year_id UUID          NOT NULL REFERENCES pipeline_years(id) ON DELETE CASCADE,
  amount           NUMERIC(14,2) NOT NULL CHECK (amount > 0),
  effective_date   DATE          NOT NULL,
  reason           TEXT,
  entered_at       TIMESTAMPTZ   NOT NULL DEFAULT NOW(),
  entered_by       UUID          REFERENCES users(id) ON DELETE SET NULL
);

CREATE INDEX IF NOT EXISTS idx_pipeline_year_targets_year
  ON pipeline_year_targets (pipeline_year_id, effective_date DESC, entered_at DESC);

CREATE TABLE IF NOT EXISTS pipeline_stage_weights (
  id          SMALLINT    PRIMARY KEY CHECK (id = 1),
  sip         SMALLINT    NOT NULL CHECK (sip BETWEEN 0 AND 100),
  expected    SMALLINT    NOT NULL CHECK (expected BETWEEN 0 AND 100),
  anticipated SMALLINT    NOT NULL CHECK (anticipated BETWEEN 0 AND 100),
  committed   SMALLINT    NOT NULL CHECK (committed BETWEEN 0 AND 100),
  version     INTEGER     NOT NULL DEFAULT 0,
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_by  UUID        REFERENCES users(id) ON DELETE SET NULL,
  CHECK (sip <= expected AND expected <= anticipated AND anticipated <= committed)
);

INSERT INTO pipeline_stage_weights (id, sip, expected, anticipated, committed) VALUES (1, 1, 70, 90, 100)
ON CONFLICT (id) DO NOTHING;

COMMIT;
