-- Pipeline reporting cycle 3: the monthly phasing of every snapshot's proposals and projects
-- (spec 2026-12-21-pipeline-reporting-c3-snapshot-phasing §2).
-- Append-only: no route updates or deletes a row (ON DELETE CASCADE exists for integrity only).
-- entity_id (the reference version or the project) and cost_grid_id (the deal) have no FK: a version,
-- project or deal deleted later stays in the old snapshots. No backfill: the snapshots taken before this
-- migration keep phasing_recorded = false.
-- Re-runnable (IF NOT EXISTS).
BEGIN;

CREATE TABLE IF NOT EXISTS pipeline_snapshot_phasing (
  snapshot_id     UUID          NOT NULL REFERENCES pipeline_snapshots(id) ON DELETE CASCADE,
  kind            TEXT          NOT NULL CHECK (kind IN ('proposal', 'project')),
  entity_id       UUID          NOT NULL,
  cost_grid_id    UUID          NOT NULL,
  entity_name     TEXT,
  currency        TEXT,
  month           CHAR(7)       NOT NULL,
  hours           NUMERIC(12,1),
  amount_original NUMERIC(14,2) NOT NULL,
  amount_eur      NUMERIC(14,2) NOT NULL,
  PRIMARY KEY (snapshot_id, kind, entity_id, month)
);

CREATE INDEX IF NOT EXISTS pipeline_snapshot_phasing_deal_idx
  ON pipeline_snapshot_phasing (snapshot_id, cost_grid_id);

COMMIT;
