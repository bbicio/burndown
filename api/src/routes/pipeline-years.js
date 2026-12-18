const express = require('express');
const { query, pool } = require('../db/client');
const { withTransaction } = require('../db/transaction');
const { requireAuth, requireAdmin } = require('../middleware/auth');
const { isAdminRole } = require('../lib/is-admin');
const { referenceVersionsCte } = require('../lib/pot-fee-sql');
const { MONEY_RULE_CODE } = require('../lib/money-rules');
const { DATE_RULE, todayInRome, effectiveDateError } = require('../lib/dates');
const { targetAmountError, targetInForce } = require('../lib/pipeline-reporting');

const router = express.Router();

// The revisions of the given years (or of every year), oldest first, each as
// { id, yearId, amount, effectiveDate, reason, enteredAt, enteredBy: {id, name}|null }.
async function loadRevisions(db, yearIds) {
  const { rows } = await db.query(
    `SELECT t.id, t.pipeline_year_id AS "yearId", t.amount, to_char(t.effective_date, 'YYYY-MM-DD') AS "effectiveDate",
            t.reason, t.entered_at AS "enteredAt", t.entered_by AS "enteredById",
            u.first_name, u.last_name
     FROM pipeline_year_targets t LEFT JOIN users u ON u.id = t.entered_by
     ${yearIds ? 'WHERE t.pipeline_year_id = ANY($1::uuid[])' : ''}
     ORDER BY t.effective_date ASC, t.entered_at ASC, t.id ASC`, yearIds ? [yearIds] : []);
  return rows.map(r => ({
    id: r.id, yearId: r.yearId, amount: r.amount, effectiveDate: r.effectiveDate, reason: r.reason, enteredAt: r.enteredAt,
    enteredBy: r.enteredById ? { id: r.enteredById, name: `${r.first_name || ''} ${r.last_name || ''}`.trim() || null } : null,
  }));
}

// The history of one year as the API shows it: newest first, each with its change from the revision before it
// (in date order) and its status today.
function historyOf(revisions, today) {
  const inForce = targetInForce(revisions, today);
  return revisions.map((r, i) => ({
    id: r.id,
    amount: r.amount,
    change: i === 0 ? null : r.amount - revisions[i - 1].amount,
    effectiveDate: r.effectiveDate,
    reason: r.reason,
    enteredAt: r.enteredAt,
    enteredBy: r.enteredBy,
    status: r.effectiveDate > today
      ? (targetInForce(revisions, r.effectiveDate).id === r.id ? 'scheduled' : 'past')   // a same-day revision entered later supersedes it
      : (inForce && inForce.id === r.id ? 'inForce' : 'past'),
  })).reverse();
}

const brief = r => ({ amount: r.amount, effectiveDate: r.effectiveDate });

async function yearExists(id) {
  try {
    const { rows } = await query('SELECT 1 FROM pipeline_years WHERE id = $1', [id]);
    return rows.length > 0;
  } catch (err) { if (err.code === '22P02') return false; throw err; }
}

// GET /api/pipeline-years
// Admin: all years (active + inactive). Non-admin: only active years.
router.get('/', requireAuth, async (req, res, next) => {
  try {
    const isAdmin = isAdminRole(req.user.role);
    const whereClause = isAdmin ? '' : 'WHERE active = true';
    const { rows } = await query(
      `SELECT id, year, active, created_at FROM pipeline_years ${whereClause} ORDER BY year DESC`
    );

    // offers per year: visible proposals whose display version is not Canceled, counted in the year
    // of that version. The display version is the shared server rule (referenceVersionsCte): among
    // non-Draft versions, one with projects (through either link) first, then the newest. Visibility
    // mirrors GET /api/cost-grids: admin sees all, a user only what they own or that is shared.
    const visibility = isAdmin ? '' : `AND (
        cg.owner_id = $1
        OR EXISTS(SELECT 1 FROM resource_shares rs
                  WHERE rs.resource_type = 'cost_grid' AND rs.resource_id = cg.id AND rs.user_id = $1)
      )`;
    // The admin-only proposals count does not depend on the offers query: run both together.
    const allCountsQuery = isAdmin
      ? query(
        `SELECT pipeline_year AS year, COUNT(DISTINCT cost_grid_id)::int AS proposals
         FROM cost_grid_versions WHERE pipeline_year IS NOT NULL GROUP BY pipeline_year`)
      : null;
    const [{ rows: counts }, allCountsRes] = await Promise.all([query(
      `WITH ${referenceVersionsCte()}
       SELECT ref_v.pipeline_year AS year, COUNT(*)::int AS offers
       FROM ref_v
       JOIN cost_grids cg ON cg.id = ref_v.cost_grid_id
       WHERE ref_v.pipeline <> 'Canceled'
         AND ref_v.pipeline_year IS NOT NULL ${visibility}
       GROUP BY ref_v.pipeline_year`,
      isAdmin ? [] : [req.user.id]
    ), allCountsQuery]);
    const byYear = new Map(counts.map(c => [Number(c.year), c.offers]));
    if (!isAdmin) return res.json(rows.map(r => ({ ...r, offers: byYear.get(Number(r.year)) || 0 })));

    // Admin only: the target in force today and the next scheduled one (null for a year without revisions).
    const today = todayInRome();
    const revisions = await loadRevisions({ query }, rows.map(r => r.id));
    const revsByYear = new Map();
    for (const r of revisions) { if (!revsByYear.has(r.yearId)) revsByYear.set(r.yearId, []); revsByYear.get(r.yearId).push(r); }

    // Admin only: every proposal with any version in the year, Drafts and Canceled included
    // (what Delete on master-pipelines.html needs to explain why it is unavailable).
    const allCounts = allCountsRes.rows;
    const proposalsByYear = new Map(allCounts.map(c => [Number(c.year), c.proposals]));
    res.json(rows.map(r => ({
      ...r,
      offers: byYear.get(Number(r.year)) || 0,
      proposals: proposalsByYear.get(Number(r.year)) || 0,
      ...(() => {
        const revs = revsByYear.get(r.id) || [];
        const inForce = targetInForce(revs, today);
        const next = revs.find(x => x.effectiveDate > today);   // oldest first: the soonest future date, last entered of a date wins below
        const soonest = next ? targetInForce(revs.filter(x => x.effectiveDate === next.effectiveDate), next.effectiveDate) : null;
        return { target: inForce ? brief(inForce) : null, scheduledTarget: soonest ? brief(soonest) : null };
      })(),
    })));
  } catch (err) { next(err); }
});

// POST /api/pipeline-years — create a new pipeline year (admin only)
router.post('/', requireAuth, requireAdmin, async (req, res, next) => {
  try {
    const { year, active = true, target } = req.body;
    const yr = parseInt(year);
    if (!yr || yr < 2000 || yr > 2100) return res.status(400).json({ error: 'A valid year (2000–2100) is required' });
    const moneyErr = targetAmountError(target);
    if (moneyErr) return res.status(400).json({ error: moneyErr, code: MONEY_RULE_CODE });

    // The year and its first revision (today, no reason) are one write.
    const row = await withTransaction(pool, async client => {
      const { rows } = await client.query(
        'INSERT INTO pipeline_years (year, active) VALUES ($1, $2) RETURNING id, year, active, created_at',
        [yr, Boolean(active)]
      );
      await client.query(
        'INSERT INTO pipeline_year_targets (pipeline_year_id, amount, effective_date, reason, entered_by) VALUES ($1, $2, $3, NULL, $4)',
        [rows[0].id, target, todayInRome(), req.user.id]
      );
      return rows[0];
    });
    res.status(201).json(row);
  } catch (err) {
    if (err.code === '23505') return res.status(409).json({ error: 'Pipeline year already exists' });
    next(err);
  }
});

// GET /api/pipeline-years/:id/targets — the target history of a year, newest first (admin only)
router.get('/:id/targets', requireAuth, requireAdmin, async (req, res, next) => {
  try {
    if (!(await yearExists(req.params.id))) return res.status(404).json({ error: 'Pipeline year not found' });
    res.json(historyOf(await loadRevisions({ query }, [req.params.id]), todayInRome()));
  } catch (err) { next(err); }
});

// POST /api/pipeline-years/:id/targets — { amount, reason, effectiveDate }: appends a revision (admin only).
// Revisions are never updated or deleted; the year row is locked so two concurrent revisions are ordered.
router.post('/:id/targets', requireAuth, requireAdmin, async (req, res, next) => {
  try {
    const { amount, reason, effectiveDate } = req.body || {};
    const moneyErr = targetAmountError(amount);
    if (moneyErr) return res.status(400).json({ error: moneyErr, code: MONEY_RULE_CODE });
    const dateErr = effectiveDateError(effectiveDate, todayInRome());
    if (dateErr) return res.status(400).json({ error: dateErr, code: DATE_RULE });
    const why = typeof reason === 'string' ? reason.trim() : '';
    if (!why) return res.status(400).json({ error: 'A reason is required.' });

    const out = await withTransaction(pool, async client => {
      const { rows } = await client.query('SELECT id FROM pipeline_years WHERE id = $1 FOR UPDATE', [req.params.id]);
      if (!rows[0]) return null;
      await client.query(
        'INSERT INTO pipeline_year_targets (pipeline_year_id, amount, effective_date, reason, entered_by) VALUES ($1, $2, $3, $4, $5)',
        [req.params.id, amount, effectiveDate, why, req.user.id]
      );
      return historyOf(await loadRevisions(client, [req.params.id]), todayInRome());
    });
    if (!out) return res.status(404).json({ error: 'Pipeline year not found' });
    res.status(201).json(out);
  } catch (err) {
    if (err.code === '22P02') return res.status(404).json({ error: 'Pipeline year not found' });   // not a UUID
    next(err);
  }
});

// PATCH /api/pipeline-years/:id — toggle active / inactive (admin only)
router.patch('/:id', requireAuth, requireAdmin, async (req, res, next) => {
  try {
    const { active } = req.body;
    if (active == null) return res.status(400).json({ error: 'active is required' });

    const { rows } = await query(
      'UPDATE pipeline_years SET active = $1 WHERE id = $2 RETURNING id, year, active, created_at',
      [Boolean(active), req.params.id]
    );
    if (!rows[0]) return res.status(404).json({ error: 'Pipeline year not found' });
    res.json(rows[0]);
  } catch (err) { next(err); }
});

// DELETE /api/pipeline-years/:id (admin only)
// Blocked if any cost grid version has pipeline_year = this year.
router.delete('/:id', requireAuth, requireAdmin, async (req, res, next) => {
  try {
    // The year row is locked first; returns { status, body } for the route to send.
    const { status, body } = await withTransaction(pool, async client => {
      const { rows: py } = await client.query('SELECT year FROM pipeline_years WHERE id = $1 FOR UPDATE', [req.params.id]);
      if (!py[0]) return { status: 404, body: { error: 'Pipeline year not found' } };

      const { rows: inUse } = await client.query(
        'SELECT 1 FROM cost_grid_versions WHERE pipeline_year = $1 LIMIT 1',
        [py[0].year]
      );
      if (inUse.length) {
        return { status: 409, body: {
          error: `Pipeline ${py[0].year} cannot be deleted because it has proposals. Deactivate it instead.`,
          code: 'YEAR_IN_USE',
        } };
      }

      const { rows: pots } = await client.query('SELECT 1 FROM pots WHERE year = $1 LIMIT 1', [py[0].year]);
      if (pots.length) {
        return { status: 409, body: {
          error: `Pipeline ${py[0].year} cannot be deleted because it has POT targets. Deactivate it instead.`,
          code: 'YEAR_HAS_POTS',
        } };
      }

      await client.query('DELETE FROM pipeline_years WHERE id = $1', [req.params.id]);
      return { status: 200, body: { ok: true } };
    });
    res.status(status).json(body);
  } catch (err) { next(err); }
});

module.exports = router;
