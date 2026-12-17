-- Team assistant alternatives window: how many seniority levels below and above the required role a job
-- title may sit to be proposed as an alternative (spec 2026-12-17-team-assistant-alternatives-window §2).
-- A single-row table (id = 1) registered as a save-contract entity (version + change_log).
-- Re-runnable (IF NOT EXISTS, ON CONFLICT DO NOTHING).
BEGIN;

CREATE TABLE IF NOT EXISTS team_assistant_settings (
  id              SMALLINT PRIMARY KEY CHECK (id = 1),
  seniority_below SMALLINT NOT NULL CHECK (seniority_below BETWEEN 0 AND 8),
  seniority_above SMALLINT NOT NULL CHECK (seniority_above BETWEEN 0 AND 8),
  version         INTEGER  NOT NULL DEFAULT 0,
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_by      UUID REFERENCES users(id) ON DELETE SET NULL
);

INSERT INTO team_assistant_settings (id, seniority_below, seniority_above) VALUES (1, 2, 1)
ON CONFLICT (id) DO NOTHING;

COMMIT;
