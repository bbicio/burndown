-- Smartsheet, cycle 1: the link between a project and its Smartsheet sheet, and the snapshot of the
-- dates PDash wrote into a sheet it created (spec 2026-12-30-smartsheet-c1-create-link-design).
-- The link has its own id: the save contract locks and deletes by `WHERE id = $1`.
-- Re-runnable (IF NOT EXISTS).
BEGIN;

CREATE TABLE IF NOT EXISTS project_smartsheet_links (
  id         UUID        PRIMARY KEY DEFAULT uuid_generate_v4(),
  project_id UUID        NOT NULL UNIQUE REFERENCES projects(id) ON DELETE CASCADE,
  sheet_id   TEXT        NOT NULL UNIQUE,
  permalink  TEXT        NOT NULL,
  sheet_name TEXT        NOT NULL,
  origin     TEXT        NOT NULL CHECK (origin IN ('created', 'linked')),
  linked_by  UUID        REFERENCES users(id) ON DELETE SET NULL,
  linked_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  version    INTEGER     NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS project_smartsheet_baseline (
  id            UUID    PRIMARY KEY DEFAULT uuid_generate_v4(),
  link_id       UUID    NOT NULL REFERENCES project_smartsheet_links(id) ON DELETE CASCADE,
  kind          TEXT    NOT NULL CHECK (kind IN ('phase', 'task', 'milestone')),
  name          TEXT    NOT NULL,
  pdash_task_id UUID,
  start_date    DATE,
  end_date      DATE,
  sort_order    INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_project_smartsheet_baseline_link
  ON project_smartsheet_baseline (link_id);

COMMIT;
