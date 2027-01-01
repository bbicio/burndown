-- Program Dashboard links by programme UUID (spec 2026-12-31-portfolio-year-active-program-uid-design).
-- programs.id stays the human-readable key; uid is the stable public identifier used in program.html?programId=.
-- Re-runnable (IF NOT EXISTS); existing rows get a uid from the DEFAULT.
ALTER TABLE programs ADD COLUMN IF NOT EXISTS uid UUID NOT NULL DEFAULT uuid_generate_v4();
CREATE UNIQUE INDEX IF NOT EXISTS programs_uid_key ON programs (uid);
