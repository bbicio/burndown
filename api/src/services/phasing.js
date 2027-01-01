// The phasing queries (spec 2026-12-21-pipeline-reporting-c3-snapshot-phasing §3.2), used by the pipeline
// snapshots (capture and the "as of" phasing reading). The calculation on their rows lives in api/src/lib/phasing.js.
// `db` is the pool or a transaction's client; every filter value is a $n parameter.

// One row per task-role, with the columns phasingByVersion reads. Rate: rate_override, then the version's rate
// card, then roles.hourly_rate, then 0.
const TASK_ROLE_COLUMNS = `
  cgv.id            AS version_id,
  cgv.cost_grid_id  AS cg_id,
  cg.name           AS cg_name,
  cgv.currency      AS currency,
  cgv.currency_rate AS currency_rate,
  cgv.label         AS version_label,
  cgv.pipeline,
  cgv.client_id,
  cgv.start_date    AS ver_start,
  cgv.end_date      AS ver_end,
  tk.start_date     AS task_start,
  tk.end_date       AS task_end,
  tr.days,
  COALESCE(
    tr.rate_override,
    (SELECT re.hourly_rate FROM ratecard_entries re
     WHERE re.ratecard_id = cgv.ratecard_id AND re.role_id = tr.role_id LIMIT 1),
    ro.hourly_rate, 0
  ) AS hourly_rate`;

const TASK_ROLE_JOINS = `
  JOIN cost_grids cg ON cg.id = cgv.cost_grid_id
  JOIN phases ph ON ph.version_id = cgv.id
  JOIN tasks tk ON tk.phase_id = ph.id
  JOIN task_roles tr ON tr.task_id = tk.id
  JOIN roles ro ON ro.id = tr.role_id`;

// filter: { versionIds } — the versions to read. A filter without it is refused, so a caller that still passes a
// year does not silently get nothing.
function requireVersionIds(filter) {
  if (!filter || !Array.isArray(filter.versionIds)) throw new Error('versionIds required');
}

async function versionPhasingRows(db, filter) {
  requireVersionIds(filter);
  if (!filter.versionIds.length) return [];
  const { rows } = await db.query(
    `SELECT ${TASK_ROLE_COLUMNS} FROM cost_grid_versions cgv ${TASK_ROLE_JOINS}
     WHERE cgv.id = ANY($1::uuid[])`, [filter.versionIds]);
  return rows;
}

// Projects linked by projects.cg_version_id, on the versions of filter.versionIds.
async function projectPhasingRows(db, filter) {
  requireVersionIds(filter);
  if (!filter.versionIds.length) return [];
  const { rows } = await db.query(
    `SELECT p.id, p.name, p.client_id, p.currency, p.phasing,
       cgv.pipeline, cgv.client_id AS version_client_id, cgv.currency_rate, cgv.id AS version_id
     FROM cost_grid_versions cgv JOIN projects p ON p.cg_version_id = cgv.id
     WHERE cgv.id = ANY($1::uuid[])`, [filter.versionIds]);
  return rows;
}

module.exports = { versionPhasingRows, projectPhasingRows };
