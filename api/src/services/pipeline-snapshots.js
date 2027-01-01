// Pipeline snapshots (spec 2026-12-18-pipeline-reporting-c2-snapshot-engine §3): deal-level copies of
// the pipeline, taken at every month end by the worker and on request, never changed afterwards.
// One deal query (dealRowsSql) feeds both the capture (INSERT … SELECT) and the live "today" reading,
// so a snapshot and the live pipeline cannot diverge in how a deal is valued.
const { pool, query } = require('../db/client');
const { withTransaction } = require('../db/transaction');
const { potVersionsCte } = require('../lib/pot-fee-sql');
const { todayInRome } = require('../lib/dates');
const { potTargetAt } = require('../lib/pot-target-at');
const { buildYearGrid } = require('../lib/pipeline-year-grid');
const OPEN_STAGES = ['SIP', 'Expected', 'Anticipated', 'Committed'];
const {
  targetInForce, coverage, toBeIdentified, lastMonthEnd, isLate, aggregateDeals, weightsAt,
} = require('../lib/pipeline-reporting');
const { stageEvents, inStageSince, daysInStage, romeDayEnd, eventInstant } = require('../lib/deal-history');
const { phasingByVersion, projectMonths, roundMonth, phasingReading } = require('../lib/phasing');
const { versionPhasingRows, projectPhasingRows } = require('./phasing');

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

// The whole stage weight history, one query; effectiveFrom as pg returns it ('-infinity' is the number -Infinity).
async function weightHistory(db) {
  const { rows } = await db.query(
    'SELECT sip, expected, anticipated, committed, effective_from FROM pipeline_stage_weight_history');
  return rows.map((r) => ({
    sip: r.sip, expected: r.expected, anticipated: r.anticipated, committed: r.committed, effectiveFrom: r.effective_from,
  }));
}

async function currentWeights(db) {
  const { rows } = await db.query('SELECT sip, expected, anticipated, committed FROM pipeline_stage_weights WHERE id = 1');
  return rows[0] ? { sip: rows[0].sip, expected: rows[0].expected, anticipated: rows[0].anticipated, committed: rows[0].committed } : { ...DEFAULT_WEIGHTS };
}

// The rounded phasing rows (pipeline_snapshot_phasing in camelCase) of the deals' proposals (their reference
// version) and of the projects linked to those versions by projects.cg_version_id, over the whole arc of months
// (spec 2026-12-21-pipeline-reporting-c3-snapshot-phasing §4). deals: { costGridId, versionId, currencyRate }.
async function phasingRowsFor(db, deals) {
  const versionIds = [...new Set(deals.map((d) => d.versionId))];
  const dealOfVersion = new Map(deals.map((d) => [d.versionId, d]));
  const out = [];
  const versions = phasingByVersion(await versionPhasingRows(db, { versionIds }));
  for (const d of deals) {
    const v = versions.get(d.versionId);
    if (!v) continue;
    for (const [month, m] of Object.entries(v.months)) {
      out.push({ kind: 'proposal', entityId: d.versionId, costGridId: d.costGridId, entityName: null, currency: null, month, ...roundMonth(m, d.currencyRate) });
    }
  }
  for (const p of await projectPhasingRows(db, { versionIds })) {
    const d = dealOfVersion.get(p.version_id);
    if (!d) continue;
    for (const [month, amount] of Object.entries(projectMonths(p.phasing))) {
      out.push({
        kind: 'project', entityId: p.id, costGridId: d.costGridId, entityName: p.name, currency: p.currency || 'EUR',
        month, ...roundMonth({ hours: null, amount }, p.currency_rate),
      });
    }
  }
  return out;
}

const PHASING_FIELDS = ['kind', 'entityId', 'costGridId', 'entityName', 'currency', 'month', 'hours', 'amountOriginal', 'amountEur'];

// Inside the caller's transaction: the header with the weights in force, then every deal row in one statement,
// then the phasing of those deals in one statement.
async function takeSnapshot(client, { asOf, kind, label, userId }) {
  const w = await currentWeights(client);
  const { rows } = await client.query(
    `INSERT INTO pipeline_snapshots (as_of, kind, label, taken_by, w_sip, w_expected, w_anticipated, w_committed, phasing_recorded)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, true) RETURNING id`,
    [asOf, kind, label || null, userId || null, w.sip, w.expected, w.anticipated, w.committed]);
  const id = rows[0].id;
  await client.query(
    `INSERT INTO pipeline_snapshot_deals (snapshot_id, ${DEAL_COLUMNS.join(', ')})
     SELECT $1, ${DEAL_COLUMNS.map((c) => `d.${c}`).join(', ')} FROM (${dealRowsSql()}) d`, [id]);
  const { rows: written } = await client.query(
    'SELECT cost_grid_id, version_id, currency_rate FROM pipeline_snapshot_deals WHERE snapshot_id = $1', [id]);
  const phasing = await phasingRowsFor(client,
    written.map((r) => ({ costGridId: r.cost_grid_id, versionId: r.version_id, currencyRate: r.currency_rate })));
  if (phasing.length) {
    const cols = PHASING_FIELDS.map((f) => phasing.map((r) => r[f]));
    await client.query(
      `INSERT INTO pipeline_snapshot_phasing
         (snapshot_id, kind, entity_id, cost_grid_id, entity_name, currency, month, hours, amount_original, amount_eur)
       SELECT $1, * FROM unnest($2::text[], $3::uuid[], $4::uuid[], $5::text[], $6::text[], $7::text[],
                                $8::numeric[], $9::numeric[], $10::numeric[])`, [id, ...cols]);
  }
  return { id };
}

// Deals and phasing of one snapshot read the same state: the capture transaction is REPEATABLE READ, set by
// its first statement.
const REPEATABLE_READ = 'SET TRANSACTION ISOLATION LEVEL REPEATABLE READ';

// An on-request snapshot as of asOf, in its own transaction.
async function takeOnRequest({ asOf, label, userId }) {
  return withTransaction(pool, async (c) => {
    await c.query(REPEATABLE_READ);
    return takeSnapshot(c, { asOf, kind: 'on_request', label, userId });
  });
}

// The month-end snapshot of asOf, under the snapshot lock. { skipped, reason: 'busy'|'exists' } when another
// run holds the lock or the snapshot exists; a failure is recorded in pipeline_snapshot_runs and rethrown.
async function takeMonthEnd({ asOf, trigger, userId }) {
  try {
    return await withTransaction(pool, async (c) => {
      await c.query(REPEATABLE_READ);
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
    deals, total: agg.total, weighted: agg.weighted, stages: agg.stages,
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
// name is read now. The caller checks that the snapshot exists (snapshotHeader); an unknown id reads no rows.
async function readDeals({ year, snapshotId }, db = pool) {
  const source = snapshotId
    ? 'SELECT * FROM pipeline_snapshot_deals WHERE snapshot_id = $2'
    : dealRowsSql();
  const params = snapshotId ? [year, snapshotId] : [year];
  const { rows } = await db.query(
    `SELECT d.*, u.first_name, u.last_name FROM (${source}) d LEFT JOIN users u ON u.id = d.owner_id
     WHERE d.pipeline_year = $1 ORDER BY d.proposal_name, d.cost_grid_id`, params);
  return rows.map(dealOf);
}

// The projects of a pipeline year, as they are today: linked (projects.cg_version_id or a
// cg_version_projects row) to a version of that year, with or without a client, any status, once each, by code then
// name. Each carries the ids of the versions of that year it is linked to (both links, once each, sorted) and its
// program, if any.
async function readYearProjects(year) {
  const { rows } = await query(
    `SELECT p.id, p.code, p.name, p.status, p.client_id, p.program_id, pg.name AS program_name, pg.uid AS program_uid,
            ARRAY(SELECT DISTINCT v.id FROM cost_grid_versions v
                  WHERE v.pipeline_year = $1
                    AND (v.id = p.cg_version_id
                         OR EXISTS (SELECT 1 FROM cg_version_projects l WHERE l.project_id = p.id AND l.cost_grid_version_id = v.id))
                  ORDER BY v.id) AS version_ids
     FROM projects p LEFT JOIN programs pg ON pg.id = p.program_id
     WHERE (
       EXISTS (SELECT 1 FROM cost_grid_versions v WHERE v.id = p.cg_version_id AND v.pipeline_year = $1)
       OR EXISTS (SELECT 1 FROM cg_version_projects l JOIN cost_grid_versions v ON v.id = l.cost_grid_version_id
                  WHERE l.project_id = p.id AND v.pipeline_year = $1))
     ORDER BY p.code NULLS LAST, p.name, p.id`, [year]);
  return rows.map((r) => ({
    id: r.id, code: r.code, name: r.name, status: r.status, clientId: r.client_id, versionIds: r.version_ids,
    programId: r.program_id || null, programUid: r.program_id ? r.program_uid : null, programName: r.program_id ? r.program_name : null,
  }));
}

// How long each deal has been in its stage at asOfIso: one change-log query for the versions of the deals, the
// stage events read with deal-history.js, the day count by daysInStage. A snapshot counts the events up to the end of its day.
async function readStageSince(deals, asOfIso, snapshotId) {
  const versionIds = deals.map((d) => d.versionId);
  const out = {};
  if (!versionIds.length) return out;
  const params = [versionIds];
  if (snapshotId) params.push(new Date(romeDayEnd(asOfIso)));
  const { rows } = await query(
    `SELECT l.entity_id, l.version, l.id, l.action, l.at, u.first_name, u.last_name,
            jsonb_build_object('pipeline', l.snapshot->'pipeline') AS snapshot
     FROM change_log l LEFT JOIN users u ON u.id = l.user_id
     WHERE l.entity_type = 'cost_grid_version' AND l.entity_id = ANY($1::text[])${snapshotId ? ' AND l.at <= $2' : ''}`, params);
  const events = stageEvents(rows.map((r) => ({
    entityId: r.entity_id, version: r.version, id: r.id, action: r.action, at: iso(r.at),
    userName: fullName(r), snapshot: r.snapshot,
  })));
  for (const d of deals) out[d.costGridId] = daysInStage(inStageSince(events, d.versionId, d.stage).date, asOfIso);
  return out;
}

// The POTs of a year with the target in force at asOfIso (a snapshot's date; Today reads the amount) and their
// target history up to that date, the group of today of every client among the deals of that date,
// the year's projects and the days each deal has been in its stage (specs 2026-12-23-pipeline-reporting-c6a-clients
// §3 and 2026-12-28-pipeline-reporting-c6b-pot-actions §3).
async function readPotsAt({ year, snapshotId, asOfIso }) {
  const { rows: potRows } = await query(
    `SELECT p.id, p.amount, p.created_at, p.special_label, p.client_group_id, cg.name AS group_name,
            p.client_id, c.name AS client_name
     FROM pots p LEFT JOIN client_groups cg ON cg.id = p.client_group_id LEFT JOIN clients c ON c.id = p.client_id
     WHERE p.year = $1`, [year]);
  const ids = potRows.map((p) => p.id);
  const { rows: histRows } = ids.length
    ? await query(
      `SELECT h.pot_id, h.old_value, h.new_value, h.changed_at, h.note, u.first_name, u.last_name
       FROM pot_history h LEFT JOIN users u ON u.id = h.changed_by WHERE h.pot_id = ANY($1::uuid[])`, [ids])
    : { rows: [] };
  const historyOf = new Map();
  for (const h of histRows) {
    if (!historyOf.has(h.pot_id)) historyOf.set(h.pot_id, []);
    historyOf.get(h.pot_id).push(h);
  }
  const groupIds = [...new Set(potRows.map((p) => p.client_group_id).filter(Boolean))];
  const { rows: memberRows } = groupIds.length
    ? await query('SELECT id, name, group_id FROM clients WHERE group_id = ANY($1::uuid[]) ORDER BY name', [groupIds])
    : { rows: [] };
  const membersOf = new Map();
  for (const m of memberRows) {
    if (!membersOf.has(m.group_id)) membersOf.set(m.group_id, []);
    membersOf.get(m.group_id).push(m);
  }
  const dateIso = snapshotId ? asOfIso : null;
  const dayEnd = snapshotId ? romeDayEnd(asOfIso) : null;
  const present = [];
  for (const p of potRows) {
    const rows = historyOf.get(p.id) || [];
    const target = potTargetAt(p, rows, dateIso);
    if (target === null) continue;
    const history = rows.filter((h) => dayEnd === null || new Date(h.changed_at).getTime() <= dayEnd)
      .sort((a, b) => new Date(b.changed_at) - new Date(a.changed_at))
      .map((h) => ({
        changedAt: iso(h.changed_at), oldValue: h.old_value, newValue: h.new_value, note: h.note || null,
        changedByName: h.first_name || h.last_name ? fullName(h) : null,
      }));
    present.push({ p, target, history });
  }
  // A client with a POT of its own is not a member of its group's POT.
  const ownPot = new Set(present.filter((x) => x.p.client_id).map((x) => x.p.client_id));
  const pots = present.map(({ p, target, history }) => {
    const kind = p.client_id ? 'client' : p.client_group_id ? 'group' : 'special';
    return {
      id: p.id, kind, name: p.client_name || p.group_name || p.special_label, clientId: p.client_id || null,
      groupId: p.client_group_id || null, specialLabel: p.special_label || null, target,
      memberNames: kind === 'group' ? (membersOf.get(p.client_group_id) || []).filter((m) => !ownPot.has(m.id)).map((m) => m.name) : [],
      history,
    };
  });
  pots.sort((a, b) => a.name.localeCompare(b.name));
  const deals = await readDeals({ year, snapshotId });
  const projects = await readYearProjects(year);
  const clientIds = [...new Set(deals.map((d) => d.clientId).filter(Boolean))];
  const clientGroups = {};
  if (clientIds.length) {
    const { rows } = await query('SELECT id, group_id FROM clients WHERE id = ANY($1::uuid[])', [clientIds]);
    for (const r of rows) clientGroups[r.id] = r.group_id || null;
  }
  const stageSince = await readStageSince(deals, asOfIso, snapshotId);
  return { pots, clientGroups, projects, stageSince };
}

// The data behind "Movements over the year" (spec 2026-12-22-pipeline-reporting-e2-year-grid §3): the month-end
// snapshots of the year with their deal rows of that pipeline year, and the live rows, through buildYearGrid.
// asOf reaches the pivot as 'YYYY-MM-DD' and takenAt as an ISO string, never as a Date.
async function readYearGrid(year) {
  const yearRow = (r) => ({ ...dealOf(r), pipelineYear: r.pipeline_year });
  const { rows: heads } = await query(
    `SELECT s.id, to_char(s.as_of, 'YYYY-MM-DD') AS as_of, s.taken_at FROM pipeline_snapshots s
     WHERE s.kind = 'month_end' AND s.as_of >= make_date($1, 1, 1) AND s.as_of <= make_date($1, 12, 31)
     ORDER BY s.as_of`, [year]);
  const byId = new Map(heads.map((h) => [h.id, []]));
  if (heads.length) {
    const { rows } = await query(
      `SELECT * FROM pipeline_snapshot_deals WHERE snapshot_id = ANY($1::uuid[]) AND pipeline_year = $2`,
      [heads.map((h) => h.id), year]);
    for (const r of rows) byId.get(r.snapshot_id).push(yearRow(r));
  }
  const { rows: liveRows } = await query(`SELECT d.* FROM (${dealRowsSql()}) d WHERE d.pipeline_year = $1`, [year]);
  const monthEnds = heads.map((h) => ({
    snapshotId: h.id, asOf: h.as_of, takenAt: new Date(h.taken_at).toISOString(), rows: byId.get(h.id),
  }));
  const grid = buildYearGrid({ year, todayIso: todayInRome(), monthEnds, live: liveRows.map(yearRow) });
  return { ...grid, weights: await currentWeights(pool) };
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

// The phasing of a pipeline year as of a snapshot (its stored rows) or today (computed now from the live deals),
// both built by phasingReading from rounded rows. Today reads deals and phasing in one REPEATABLE READ
// transaction, like a capture. Null when the snapshot does not exist.
async function readPhasing({ year, snapshotId, kind }) {
  let header = null;
  if (snapshotId) {
    header = await snapshotHeader(snapshotId);
    if (!header) return null;
  }
  let deals;
  let rows = [];
  if (!header) {
    ({ deals, rows } = await withTransaction(pool, async (c) => {
      await c.query(REPEATABLE_READ);
      const live = await readDeals({ year, snapshotId: null }, c);
      return { deals: live, rows: (await phasingRowsFor(c, live)).filter((r) => r.kind === kind) };
    }));
  } else {
    deals = await readDeals({ year, snapshotId });
  }
  if (header && header.phasing_recorded && deals.length) {
    const { rows: stored } = await query(
      `SELECT kind, entity_id, cost_grid_id, entity_name, currency, month, hours, amount_original, amount_eur
       FROM pipeline_snapshot_phasing WHERE snapshot_id = $1 AND kind = $2 AND cost_grid_id = ANY($3::uuid[])
       ORDER BY entity_id, month`, [snapshotId, kind, deals.map((d) => d.costGridId)]);
    rows = stored.map((r) => ({
      kind: r.kind, entityId: r.entity_id, costGridId: r.cost_grid_id, entityName: r.entity_name, currency: r.currency,
      month: r.month, hours: r.hours, amountOriginal: r.amount_original, amountEur: r.amount_eur,
    }));
  }
  const reading = phasingReading({ year, kind, phasingRecorded: header ? header.phasing_recorded : true, deals, rows });
  const weights = header ? weightsOf(header) : await currentWeights(pool);
  return { asOf: header ? header.as_of : todayInRome(), snapshotId: header ? header.id : null, kind, weights, ...reading };
}

const iso = (v) => (v instanceof Date ? v.toISOString() : v);
const STAGE_WEIGHT_COLUMN = { SIP: 'w_sip', Expected: 'w_expected', Anticipated: 'w_anticipated', Committed: 'w_committed' };

// The history of one proposal (spec 2026-12-21-pipeline-reporting-c5 §5.1): stage events from the change log of
// its versions, the snapshot entries of its deals, the live deal, its POT and the time in the current stage.
// Null when there is no version, no change-log row, no snapshot row and no proposal.
async function readDealHistory(costGridId) {
  const { rows: idRows } = await query(
    `SELECT id::text AS id FROM cost_grid_versions WHERE cost_grid_id = $1
     UNION SELECT version_id::text FROM pipeline_snapshot_deals WHERE cost_grid_id = $1`, [costGridId]);
  const ids = idRows.map((r) => r.id);
  const { rows: logRows } = ids.length
    ? await query(
      `SELECT l.entity_id, l.version, l.id, l.action, l.at, u.first_name, u.last_name,
              jsonb_build_object(
                'pipeline', l.snapshot->'pipeline', 'label', l.snapshot->'label', 'currency_rate', l.snapshot->'currency_rate',
                'structure', jsonb_build_object('phases', jsonb_build_array(jsonb_build_object('tasks', jsonb_build_array(
                  jsonb_build_object('roles', (
                    SELECT COALESCE(jsonb_agg(jsonb_build_object(
                      'days', r->'days', 'rate_override', r->'rate_override', 'hourly_rate', r->'hourly_rate')), '[]'::jsonb)
                    FROM jsonb_path_query(l.snapshot, '$.structure.phases[*].tasks[*].roles[*]') r)))))))
                AS snapshot
       FROM change_log l LEFT JOIN users u ON u.id = l.user_id
       WHERE l.entity_type = 'cost_grid_version' AND l.entity_id = ANY($1::text[])
       ORDER BY l.entity_id, l.version, l.id`, [ids])
    : { rows: [] };
  const logged = logRows.map((r) => ({
    entityId: r.entity_id, version: r.version, id: r.id, action: r.action, at: iso(r.at),
    userName: fullName(r), snapshot: r.snapshot,
  }));
  const historyStartsAt = logged.length ? logged.reduce((m, r) => (r.at < m ? r.at : m), logged[0].at) : null;
  const stageRows = stageEvents(logged);

  const { rows: snapRows } = await query(
    `SELECT s.id AS snapshot_id, to_char(s.as_of, 'YYYY-MM-DD') AS as_of, s.kind, s.label, s.taken_at,
            s.w_sip, s.w_expected, s.w_anticipated, s.w_committed,
            d.proposal_name, d.client_name, d.stage, d.fee_eur
     FROM pipeline_snapshot_deals d JOIN pipeline_snapshots s ON s.id = d.snapshot_id
     WHERE d.cost_grid_id = $1 ORDER BY s.as_of DESC, s.taken_at DESC, s.id DESC`, [costGridId]);
  const snapEvents = snapRows.map((r) => ({
    type: 'snapshot', date: r.as_of, snapshotId: r.snapshot_id, kind: r.kind, label: r.label, stage: r.stage,
    feeEur: r.fee_eur, weight: STAGE_WEIGHT_COLUMN[r.stage] ? r[STAGE_WEIGHT_COLUMN[r.stage]] : null,
  }));

  const { rows: liveRows } = await query(`SELECT * FROM (${dealRowsSql()}) d WHERE d.cost_grid_id = $1`, [costGridId]);
  const live = liveRows[0] || null;
  const current = live
    ? {
      versionId: live.version_id, versionLabel: live.version_label, stage: live.stage, pipelineYear: live.pipeline_year,
      currency: live.currency, feeOriginal: live.fee_original, feeEur: live.fee_eur,
    }
    : null;

  const { rows: cgRows } = await query(
    `SELECT cg.name, cl.name AS client_name, u.first_name, u.last_name
     FROM cost_grids cg LEFT JOIN users u ON u.id = cg.owner_id
     LEFT JOIN clients cl ON cl.id = COALESCE($2::uuid,
       (SELECT v.client_id FROM cost_grid_versions v WHERE v.cost_grid_id = cg.id ORDER BY v.created_at DESC LIMIT 1))
     WHERE cg.id = $1`, [costGridId, live ? live.client_id : null]);
  const proposal = cgRows[0] || null;
  if (!logged.length && !snapRows.length && !proposal && !ids.length) return null;
  let proposalName = null;
  let clientName = null;
  let ownerName = null;
  if (proposal) {
    proposalName = proposal.name;
    clientName = proposal.client_name;
    ownerName = fullName(proposal);
  } else if (snapRows.length) {
    proposalName = snapRows[0].proposal_name;
    clientName = snapRows[0].client_name;
  }

  let pot = null;
  if (live && live.client_id) {
    const { rows } = await query(
      `SELECT * FROM (
       SELECT 'client' AS kind, c.name FROM pots p JOIN clients c ON c.id = p.client_id
       WHERE p.year = $2 AND p.client_id = $1
       UNION ALL
       SELECT 'group', g.name FROM pots p JOIN client_groups g ON g.id = p.client_group_id
       WHERE p.year = $2 AND g.id = $3) p
       ORDER BY (p.kind = 'client') DESC LIMIT 1`, [live.client_id, live.pipeline_year, live.client_group_id]);
    if (rows[0]) pot = { name: rows[0].name, kind: rows[0].kind };
  }

  const history = await weightHistory(pool);
  const weightOfStage = (stage, at) => {
    const column = STAGE_WEIGHT_COLUMN[stage];
    return column ? weightsAt(history, at)[column.slice(2)] : null;
  };
  const events = [...stageRows, ...snapEvents].sort((a, b) => eventInstant(b) - eventInstant(a))
    .map((e) => (e.type === 'snapshot' ? e : { ...e, weight: weightOfStage(e.stage ?? e.to, e.at) }));
  if (current) current.weight = weightOfStage(current.stage, new Date());
  return {
    costGridId, proposalName, clientName, ownerName, pot, current,
    inStageSince: current ? inStageSince(stageRows, current.versionId, current.stage) : { date: null, recorded: false },
    historyStartsAt, events,
  };
}

module.exports = {
  readDealHistory, dealRowsSql, takeSnapshot, takeOnRequest, takeMonthEnd, monthEndState, listSnapshots, snapshotItem, snapshotHeader,
  readDeals, readPotsAt, readReading, phasingRowsFor, readPhasing, readYearGrid,
};
