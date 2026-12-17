-- Team assistant cycle 2b: department, discipline, family, seniority and description of a role
-- (spec 2026-12-16-team-assistant-role-attributes §2). All optional, no values: the rate-card values are
-- loaded afterwards through the API by api/src/scripts/role-attributes-load.js.
-- Re-runnable (IF NOT EXISTS).
BEGIN;

ALTER TABLE roles ADD COLUMN IF NOT EXISTS department  VARCHAR(100);
ALTER TABLE roles ADD COLUMN IF NOT EXISTS discipline  VARCHAR(100);
ALTER TABLE roles ADD COLUMN IF NOT EXISTS family      VARCHAR(100);
ALTER TABLE roles ADD COLUMN IF NOT EXISTS seniority   SMALLINT CHECK (seniority BETWEEN 1 AND 9);
ALTER TABLE roles ADD COLUMN IF NOT EXISTS description TEXT;

COMMIT;
