-- Smartsheet, cycle 2: the last reading of a linked sheet's schedule (spec 2026-12-30-smartsheet-c2-schedule-design).
-- One row per link; it goes with the link (ON DELETE CASCADE). `rows` holds only the normalised row fields,
-- `broken_at` is set when Smartsheet answers 403/404 and cleared by the next successful reading.
-- Re-runnable (IF NOT EXISTS).
BEGIN;

CREATE TABLE IF NOT EXISTS project_smartsheet_readings (
  project_id UUID        PRIMARY KEY REFERENCES project_smartsheet_links(project_id) ON DELETE CASCADE,
  rows       JSONB       NOT NULL DEFAULT '[]',
  read_at    TIMESTAMPTZ,
  read_by    UUID        REFERENCES users(id) ON DELETE SET NULL,
  broken_at  TIMESTAMPTZ,
  truncated  BOOLEAN     NOT NULL DEFAULT false
);

COMMIT;
