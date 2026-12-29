-- Pipeline reporting: the history of the global stage weights
-- (spec 2026-12-29-pipeline-reporting-weighted-sold-vs-planned §3).
-- Append-only: every accepted save of the weights adds a row; the first row holds the weights of
-- before the history, effective from -infinity.
-- Re-runnable (IF NOT EXISTS, the seed only into an empty table).
BEGIN;

CREATE TABLE IF NOT EXISTS pipeline_stage_weight_history (
  id             UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  sip            SMALLINT    NOT NULL CHECK (sip BETWEEN 0 AND 100),
  expected       SMALLINT    NOT NULL CHECK (expected BETWEEN 0 AND 100),
  anticipated    SMALLINT    NOT NULL CHECK (anticipated BETWEEN 0 AND 100),
  committed      SMALLINT    NOT NULL CHECK (committed BETWEEN 0 AND 100),
  effective_from TIMESTAMPTZ NOT NULL,
  entered_by     UUID        REFERENCES users(id) ON DELETE SET NULL,
  CHECK (sip <= expected AND expected <= anticipated AND anticipated <= committed)
);

CREATE INDEX IF NOT EXISTS idx_pipeline_stage_weight_history_from
  ON pipeline_stage_weight_history (effective_from DESC);

INSERT INTO pipeline_stage_weight_history (sip, expected, anticipated, committed, effective_from)
SELECT sip, expected, anticipated, committed, '-infinity'
FROM pipeline_stage_weights
WHERE NOT EXISTS (SELECT 1 FROM pipeline_stage_weight_history);

INSERT INTO pipeline_stage_weight_history (sip, expected, anticipated, committed, effective_from)
SELECT 1, 70, 90, 100, '-infinity'
WHERE NOT EXISTS (SELECT 1 FROM pipeline_stage_weight_history);

COMMIT;
