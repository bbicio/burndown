// Pipeline snapshots (spec 2026-12-18-pipeline-reporting-c2-snapshot-engine §3): deal-level copies of
// the pipeline, taken at every month end by the worker and on request, never changed afterwards.
// One deal query (dealRowsSql) feeds both the capture (INSERT … SELECT) and the live "today" reading,
// so a snapshot and the live pipeline cannot diverge in how a deal is valued.
const { pool, query } = require('../db/client');
const { withTransaction } = require('../db/transaction');
const { potVersionsCte } = require('../lib/pot-fee-sql');
const { todayInRome } = require('../lib/dates');
const OPEN_STAGES = ['SIP', 'Expected', 'Anticipated', 'Committed'];
const {
  targetInForce, coverage, toBeIdentified, lastMonthEnd, isLate, aggregateDeals,
} = require('../lib/pipeline-reporting');

const DEFAULT_WEIGHTS = { sip: 1, expected: 70, anticipated: 90, committed: 100 };
const DEAL_COLUMNS = [
  'cost_grid_id', 'version_id', 'proposal_name', 'version_label', 'pipeline_year', 'stage', 'client_id',
  'client_name', 'client_group_id', 'owner_id', 'currency', 'currency_rate', 'fee_original', 'fee_eur',
];

// Every proposal whose reference version is not Draft and has a pipeline year (Canceled included), one row
// each, with the columns of pipeline_snapshot_deals except snapshot_id, in that order.
function dealRowsSql() {
  return `WITH ${potVersionsCte()}
    SELECT pv.cost_grid_id, pv.id AS version_id, cg.name AS proposal_name, pv.label AS version_label,
           pv.pipeline_year, pv.pipeline AS stage, pv.client_id, cl.name AS client_name,
           cl.group_id AS client_group_id, cg.owner_id, TRIM(pv.currency) AS currency, pv.currency_rate,
           ROUND(pv.fee_original, 2) AS fee_original, ROUND(pv.fee_eur, 2) AS fee_eur
    FROM pot_v pv
    JOIN cost_grids cg ON cg.id = pv.cost_grid_id
    LEFT JOIN clients cl ON cl.id = pv.client_id
    WHERE pv.pipeline_year IS NOT NULL`;
}

async function currentWeights(db) {
  const { rows } = await db.query('SELECT sip, expected, anticipated, committed FROM pipeline_stage_weights WHERE id = 1');
  return rows[0] ? { sip: rows[0].sip, expected: rows[0].expected, anticipated: rows[0].anticipated, committed: rows[0].committed } : { ...DEFAULT_WEIGHTS };
}

// Inside the caller's transaction: the header with the weights in force, then every deal row in one statement.
async function takeSnapshot(client, { asOf, kind, label, userId }) {
  const w = await currentWeights(client);
  const { rows } = await client.query(
    `INSERT INTO pipeline_snapshots (as_of, kind, label, taken_by, w_sip, w_expected, w_anticipated, w_committed)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING id`,
    [asOf, kind, label || null, userId || null, w.sip, w.expected, w.anticipated, w.committed]);
  const id = rows[0].id;
  await client.query(
    `INSERT INTO pipeline_snapshot_deals (snapshot_id, ${DEAL_COLUMNS.join(', ')})
     SELECT $1, ${DEAL_COLUMNS.map((c) => `d.${c}`).join(', ')} FROM (${dealRowsSql()}) d`, [id]);
  return { id };
}

// The month-end snapshot of asOf, under the snapshot lock. { skipped, reason: 'busy'|'exists' } when another
// run holds the lock or the snapshot exists; a failure is recorded in pipeline_snapshot_runs and rethrown.
async function takeMonthEnd({ asOf, trigger, userId }) {
  try {
    return await withTransaction(pool, async (c) => {
      const lock = await c.query("SELECT pg_try_advisory_xact_lock(hashtext('pipeline_snapshot')) AS ok");
      if (!lock.rows[0].ok) return { skipped: true, reason: 'busy' };
      const exists = await c.query("SELECT 1 FROM pipeline_snapshots WHERE kind = 'month_end' AND as_of = $1", [asOf]);
      if (exists.rows.length) return { skipped: true, reason: 'exists' };
      return { snapshot: await takeSnapshot(c, { asOf, kind: 'month_end', label: null, userId }) };
    });
  } catch (err) {
    if (err.code === '23505') return { skipped: true, reason: 'exists' };
    await query(
      'INSERT INTO pipeline_snapshot_runs (as_of, trigger, error, user_id) VALUES ($1, $2, $3, $4)',
      [asOf, trigger, String(err.message || err).slice(0, 1000), userId || null],
    ).catch((e) => console.warn('[pipeline-snapshots] could not record the failure:', e.message));
    throw err;
  }
}

// Whether the month end asOf has its snapshot, and its latest recorded failure (only when it has none).
async function monthEndState(asOf) {
  const s = await query("SELECT 1 FROM pipeline_snapshots WHERE kind = 'month_end' AND as_of = $1", [asOf]);
  if (s.rows.length) return { hasSnapshot: true, failure: null };
  const f = await query(
    'SELECT attempted_at, error FROM pipeline_snapshot_runs WHERE as_of = $1 ORDER BY attempted_at DESC LIMIT 1', [asOf]);
  return { hasSnapshot: false, failure: f.rows[0] ? { attemptedAt: f.rows[0].attempted_at, error: f.rows[0].error } : null };
}

const fullName = (r) => `${r.first_name || ''} ${r.last_name || ''}`.trim() || null;
const weightsOf = (h) => ({ sip: h.w_sip, expected: h.w_expected, anticipated: h.w_anticipated, committed: h.w_committed });

const HEADER_SQL = `SELECT s.id, to_char(s.as_of, 'YYYY-MM-DD') AS as_of, s.kind, s.label, s.taken_at, s.taken_by,
         s.w_sip, s.w_expected, s.w_anticipated, s.w_committed, s.phasing_recorded, u.first_name, u.last_name
  FROM pipeline_snapshots s LEFT JOIN users u ON u.id = s.taken_by`;

function itemOf(h, rows) {
  const weights = weightsOf(h);
  const agg = aggregateDeals(rows, weights);
  const deals = OPEN_STAGES.reduce((n, s) => n + agg.stages[s].count, 0);   // the four stages, like total
  return {
    id: h.id, asOf: h.as_of, kind: h.kind, label: h.label, takenAt: h.taken_at,
    takenBy: h.taken_by ? { id: h.taken_by, name: fullName(h) } : null,
    late: isLate(h.as_of, h.taken_at), phasingRecorded: h.phasing_recorded, weights,
    deals, total: agg.total, weighted: agg.weighted,
  };
}

// The snapshots (all, or one by id) as list items for the year, newest first.
async function snapshotItems(year, id) {
  const { rows: headers } = await query(
    `${HEADER_SQL} ${id ? 'WHERE s.id = $1' : ''} ORDER BY s.as_of DESC, s.taken_at DESC, s.id DESC`, id ? [id] : []);
  if (!headers.length) return [];
  const { rows } = await query(
    `SELECT snapshot_id, stage, fee_eur FROM pipeline_snapshot_deals
     WHERE pipeline_year = $1 AND snapshot_id = ANY($2::uuid[])`, [year, headers.map((h) => h.id)]);
  const bySnapshot = new Map();
  for (const r of rows) {
    if (!bySnapshot.has(r.snapshot_id)) bySnapshot.set(r.snapshot_id, []);
    bySnapshot.get(r.snapshot_id).push({ stage: r.stage, feeEur: r.fee_eur });
  }
  return headers.map((h) => itemOf(h, bySnapshot.get(h.id) || []));
}

async function listSnapshots(year) {
  const snapshots = await snapshotItems(year);
  const asOf = lastMonthEnd(todayInRome());
  const state = await monthEndState(asOf);
  const failedMonthEnd = !state.hasSnapshot && state.failure ? { asOf, ...state.failure } : null;
  return { snapshots, failedMonthEnd };
}

async function snapshotItem(id, year) {
  return (await snapshotItems(year, id))[0] || null;
}

async function snapshotHeader(id) {
  const { rows } = await query(`${HEADER_SQL} WHERE s.id = $1`, [id]);
  return rows[0] || null;
}

function dealOf(r) {
  return {
    costGridId: r.cost_grid_id, versionId: r.version_id, proposalName: r.proposal_name, versionLabel: r.version_label,
    stage: r.stage, clientId: r.client_id, clientName: r.client_name, clientGroupId: r.client_group_id,
    ownerId: r.owner_id, ownerName: r.owner_id ? fullName(r) : null, currency: r.currency,
    currencyRate: r.currency_rate, feeOriginal: r.fee_original, feeEur: r.fee_eur,
  };
}

// The deal rows of one snapshot, or the live ones when snapshotId is null, for one pipeline year; the owner's
// name is read now. Null when the snapshot does not exist.
async function readDeals({ year, snapshotId }) {
  if (snapshotId && !(await snapshotHeader(snapshotId))) return null;
  const source = snapshotId
    ? 'SELECT * FROM pipeline_snapshot_deals WHERE snapshot_id = $2'
    : dealRowsSql();
  const params = snapshotId ? [year, snapshotId] : [year];
  const { rows } = await query(
    `SELECT d.*, u.first_name, u.last_name FROM (${source}) d LEFT JOIN users u ON u.id = d.owner_id
     WHERE d.pipeline_year = $1 ORDER BY d.proposal_name, d.cost_grid_id`, params);
  return rows.map(dealOf);
}

async function targetAt(year, date) {
  const { rows } = await query(
    `SELECT t.amount, to_char(t.effective_date, 'YYYY-MM-DD') AS "effectiveDate", t.entered_at AS "enteredAt"
     FROM pipeline_year_targets t JOIN pipeline_years y ON y.id = t.pipeline_year_id WHERE y.year = $1`, [year]);
  const t = targetInForce(rows, date);
  return t ? { amount: t.amount, effectiveDate: t.effectiveDate } : null;
}

// The totals of a pipeline year as of a snapshot (its rows and weights) or today (live rows, current weights).
// Null when the snapshot does not exist.
async function readReading({ year, snapshotId }) {
  let header = null;
  if (snapshotId) {
    header = await snapshotHeader(snapshotId);
    if (!header) return null;
  }
  const deals = await readDeals({ year, snapshotId });
  const weights = header ? weightsOf(header) : await currentWeights(pool);
  const asOf = header ? header.as_of : todayInRome();
  const agg = aggregateDeals(deals, weights);
  const target = await targetAt(year, asOf);
  return {
    asOf, snapshotId: header ? header.id : null, kind: header ? header.kind : null, weights,
    stages: agg.stages, total: agg.total, weighted: agg.weighted, target,
    coverage: target ? coverage(agg.total, target.amount) : null,
    toBeIdentified: target
      ? { total: toBeIdentified(target.amount, agg.total), weighted: toBeIdentified(target.amount, agg.weighted) }
      : null,
  };
}

module.exports = {
  dealRowsSql, takeSnapshot, takeMonthEnd, monthEndState, listSnapshots, snapshotItem, snapshotHeader, readDeals,
  readReading,
};
