// Pipeline snapshots and "as of" readings (spec 2026-12-18-pipeline-reporting-c2-snapshot-engine §5).
// Mounted once on /api (before configRoutes) with full paths, so one file serves /api/pipeline-snapshots and
// /api/pipeline-reporting; every handler is requireAuth, requireAdmin. No PUT, PATCH or DELETE: snapshots are
// append-only, and their writes are not save-contract entities (no version, no change_log).
const express = require('express');
const { requireAuth, requireAdmin } = require('../middleware/auth');
const { isUuid } = require('../lib/input-rules');
const { todayInRome } = require('../lib/dates');
const { lastMonthEnd, snapshotLabelError } = require('../lib/pipeline-reporting');
const snapshots = require('../services/pipeline-snapshots');

const router = express.Router();

const SNAPSHOT_RULE = 'SNAPSHOT_RULE';
const yearError = (y) => (/^\d{4}$/.test(String(y ?? '')) ? null : 'year must be a four-digit integer');
const currentYear = () => Number(todayInRome().slice(0, 4));

// asOf=today → null, asOf=<uuid> → the id, anything else → undefined (404).
function snapshotIdOf(asOf) {
  if (asOf === 'today') return null;
  return isUuid(asOf) ? asOf : undefined;
}

// GET /api/pipeline-snapshots?year=Y — { snapshots, failedMonthEnd }
router.get('/pipeline-snapshots', requireAuth, requireAdmin, async (req, res, next) => {
  try {
    const err = yearError(req.query.year);
    if (err) return res.status(400).json({ error: err });
    res.json(await snapshots.listSnapshots(Number(req.query.year)));
  } catch (e) { next(e); }
});

// POST /api/pipeline-snapshots { label? } — an on-request snapshot as of today in Europe/Rome.
router.post('/pipeline-snapshots', requireAuth, requireAdmin, async (req, res, next) => {
  try {
    const label = (req.body || {}).label;
    const err = snapshotLabelError(label);
    if (err) return res.status(400).json({ error: err, code: SNAPSHOT_RULE });
    const clean = typeof label === 'string' && label.trim() ? label.trim() : null;
    const header = await snapshots.takeOnRequest({ asOf: todayInRome(), label: clean, userId: req.user.id });
    res.status(201).json(await snapshots.snapshotItem(header.id, currentYear()));
  } catch (e) { next(e); }
});

// POST /api/pipeline-snapshots/retry — the month-end snapshot of the last month end, on request.
router.post('/pipeline-snapshots/retry', requireAuth, requireAdmin, async (req, res, next) => {
  try {
    const asOf = lastMonthEnd(todayInRome());
    const r = await snapshots.takeMonthEnd({ asOf, trigger: 'retry', userId: req.user.id });
    if (r.skipped && r.reason === 'exists') {
      return res.status(409).json({ error: `The month-end snapshot of ${asOf} already exists.`, code: 'SNAPSHOT_EXISTS' });
    }
    if (r.skipped) {
      return res.status(409).json({ error: 'A month-end snapshot is being taken right now. Try again in a moment.', code: 'SNAPSHOT_BUSY' });
    }
    res.status(201).json(await snapshots.snapshotItem(r.snapshot.id, currentYear()));
  } catch (e) { next(e); }
});

// GET /api/pipeline-reporting/reading?year=Y&asOf=today|<snapshotId>
router.get('/pipeline-reporting/reading', requireAuth, requireAdmin, async (req, res, next) => {
  try {
    const err = yearError(req.query.year);
    if (err) return res.status(400).json({ error: err });
    const snapshotId = snapshotIdOf(req.query.asOf);
    if (snapshotId === undefined) return res.status(404).json({ error: 'Snapshot not found' });
    const reading = await snapshots.readReading({ year: Number(req.query.year), snapshotId });
    if (!reading) return res.status(404).json({ error: 'Snapshot not found' });
    res.json(reading);
  } catch (e) { next(e); }
});

// GET /api/pipeline-reporting/deals?year=Y&asOf=today|<snapshotId>
router.get('/pipeline-reporting/deals', requireAuth, requireAdmin, async (req, res, next) => {
  try {
    const err = yearError(req.query.year);
    if (err) return res.status(400).json({ error: err });
    const snapshotId = snapshotIdOf(req.query.asOf);
    if (snapshotId === undefined) return res.status(404).json({ error: 'Snapshot not found' });
    const header = snapshotId ? await snapshots.snapshotHeader(snapshotId) : null;
    if (snapshotId && !header) return res.status(404).json({ error: 'Snapshot not found' });
    const deals = await snapshots.readDeals({ year: Number(req.query.year), snapshotId });
    res.json({ asOf: header ? header.as_of : todayInRome(), snapshotId, deals });
  } catch (e) { next(e); }
});

// GET /api/pipeline-reporting/phasing?year=Y&asOf=today|<snapshotId>&kind=proposal|project
// (spec 2026-12-21-pipeline-reporting-c3-snapshot-phasing §5)
router.get('/pipeline-reporting/phasing', requireAuth, requireAdmin, async (req, res, next) => {
  try {
    const err = yearError(req.query.year);
    if (err) return res.status(400).json({ error: err });
    const { kind } = req.query;
    if (kind !== 'proposal' && kind !== 'project') return res.status(400).json({ error: "kind must be 'proposal' or 'project'" });
    const snapshotId = snapshotIdOf(req.query.asOf);
    if (snapshotId === undefined) return res.status(404).json({ error: 'Snapshot not found' });
    const reading = await snapshots.readPhasing({ year: Number(req.query.year), snapshotId, kind });
    if (!reading) return res.status(404).json({ error: 'Snapshot not found' });
    res.json(reading);
  } catch (e) { next(e); }
});

module.exports = router;
