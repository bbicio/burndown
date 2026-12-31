const express = require('express');
const { query, pool } = require('../db/client');
const { requireAuth, requireAdmin } = require('../middleware/auth');
const { isUuid } = require('../lib/input-rules');
const { versionedWrite, respondSaveError } = require('../services/versioned-write');
const { entities } = require('../services/saved-entities');
const { canAccess } = require('../services/project-access');
const { smartsheetConfig, createClient, SmartsheetError } = require('../services/smartsheet');
const {
  parseSheetRef, sheetName, buildSheetPlan, baselineRows, missingTemplateColumns, dateColumns,
} = require('../lib/smartsheet-sheet');
const { normalizeRows, matchBaseline } = require('../lib/smartsheet-schedule');
const { createCooldown, createBudget } = require('../lib/smartsheet-cooldown');
const { withTransaction } = require('../db/transaction');

// /api/projects/:id/smartsheet — the Smartsheet sheet of a project: read the link (anyone who can see
// the project), create a sheet from the template, link an existing sheet, unlink (admin or sysadmin).
// Smartsheet is only ever called through services/smartsheet.js; nothing it answers is logged here.
const router = express.Router({ mergeParams: true });

const TYPE = 'project_smartsheet_link';
const NOT_CONFIGURED = 'Smartsheet is not configured';
const ALREADY_LINKED = 'This project is already linked to a Smartsheet sheet';
const CREATE_FAILED = 'The sheet could not be created. Try again';

const notConfigured = res =>
  res.status(503).json({ error: NOT_CONFIGURED, code: 'SMARTSHEET_NOT_CONFIGURED' });

// Answers the failures every handler shares; anything else is a generic 500 with no detail.
function respondError(res, err) {
  if (respondSaveError(res, err)) return;
  if (err instanceof SmartsheetError) {
    return res.status(err.status).json({ error: err.message, code: err.code });
  }
  console.error(`smartsheet route failed${err && err.code ? ` (${err.code})` : ''}`);
  return res.status(500).json({ error: 'Internal server error' });
}

async function loadProject(id) {
  if (!isUuid(id)) return null;
  const { rows } = await query('SELECT id, code, name, cg_version_id FROM projects WHERE id = $1', [id]);
  return rows[0] || null;
}

async function linkIdOf(projectId) {
  const { rows } = await query('SELECT id FROM project_smartsheet_links WHERE project_id = $1', [projectId]);
  return rows[0] ? rows[0].id : null;
}

async function sheetOwnerLabel(sheetId) {
  const { rows } = await query(
    `SELECT p.code, p.name FROM project_smartsheet_links l JOIN projects p ON p.id = l.project_id
     WHERE l.sheet_id = $1`, [sheetId]
  );
  return rows[0] ? (rows[0].code || rows[0].name) : null;
}

const sheetTaken = label => `This sheet is already linked to project ${label}`;

// The cooldown of Refresh per project, in this process; marked before Smartsheet is called.
const refreshCooldown = createCooldown();
// And the budget of Refreshes per user, checked right after it.
const refreshBudget = createBudget();

// Inside a write transaction: whether the project still has the link to `sheetId` that the Refresh read.
// The row stays locked until the COMMIT, so an Unlink waits for the write instead of racing it.
async function stillLinked(client, projectId, sheetId) {
  const { rows } = await client.query(
    'SELECT 1 FROM project_smartsheet_links WHERE project_id = $1 AND sheet_id = $2 FOR SHARE', [projectId, sheetId]
  );
  return rows.length > 0;
}

const REFUSED = 'Smartsheet refused the PDash service account';

// The normalised reading of a sheet as the route reads it: rows, and whether the sheet had more.
function readingOf(sheet) {
  const n = normalizeRows(sheet);
  return { rows: n.rows, truncated: n.truncated || sheet.totalRowCount > sheet.rows.length };
}

async function saveReading(client, projectId, userId, reading) {
  await client.query(
    `INSERT INTO project_smartsheet_readings (project_id, rows, read_at, read_by, broken_at, truncated)
     VALUES ($1, $2::jsonb, now(), $3, NULL, $4)
     ON CONFLICT (project_id) DO UPDATE
       SET rows = EXCLUDED.rows, read_at = EXCLUDED.read_at, read_by = EXCLUDED.read_by,
           broken_at = NULL, truncated = EXCLUDED.truncated`,
    [projectId, JSON.stringify(reading.rows), userId, reading.truncated]
  );
}

async function markBroken(client, projectId) {
  await client.query(
    `INSERT INTO project_smartsheet_readings (project_id, rows, read_at, broken_at)
     VALUES ($1, '[]'::jsonb, NULL, now())
     ON CONFLICT (project_id) DO UPDATE SET broken_at = now()`,
    [projectId]
  );
}

// The answer of GET /schedule and of a successful POST /refresh.
async function scheduleAnswer(projectId) {
  const configured = smartsheetConfig();
  const base = {
    configured: configured.configured,
    linked: false,
    sheetName: null,
    permalink: null,
    origin: null,
    serviceAccount: configured.serviceAccount || '',
    hasBaseline: false,
    reading: null,
  };
  const { rows: links } = await query(
    'SELECT id, sheet_name, permalink, origin FROM project_smartsheet_links WHERE project_id = $1', [projectId]
  );
  if (!links[0]) return base;
  const link = links[0];
  const { rows: bl } = await query(
    `SELECT kind, name, pdash_task_id, to_char(start_date, 'YYYY-MM-DD') AS start_date,
            to_char(end_date, 'YYYY-MM-DD') AS end_date
     FROM project_smartsheet_baseline WHERE link_id = $1 ORDER BY sort_order`, [link.id]
  );
  const baseline = bl.map(b => ({
    kind: b.kind, name: b.name, pdashTaskId: b.pdash_task_id, startDate: b.start_date, endDate: b.end_date,
  }));
  const { rows: rd } = await query(
    `SELECT r.rows, r.read_at, r.read_by, r.broken_at, r.truncated,
            NULLIF(trim(concat_ws(' ', u.first_name, u.last_name)), '') AS read_by_name
     FROM project_smartsheet_readings r LEFT JOIN users u ON u.id = r.read_by
     WHERE r.project_id = $1`, [projectId]
  );
  let reading = null;
  if (rd[0]) {
    const r = rd[0];
    const rows = matchBaseline(Array.isArray(r.rows) ? r.rows : [], baseline).map(row => {
      const { base, ...rest } = row;
      return { ...rest, base: base ? { start: base.startDate, finish: base.endDate } : null };
    });
    reading = {
      readAt: r.read_at ? r.read_at.toISOString() : null,
      readBy: r.read_by ? { id: r.read_by, name: r.read_by_name } : null,
      broken: !!r.broken_at,
      brokenAt: r.broken_at ? r.broken_at.toISOString() : null,
      truncated: r.truncated,
      rows,
    };
  }
  return {
    ...base,
    linked: true,
    sheetName: link.sheet_name,
    permalink: link.permalink,
    origin: link.origin,
    hasBaseline: baseline.length > 0,
    reading,
  };
}

// Inserts the link (and its baseline rows) through the save contract. Returns the saved link.
// `reading` (the normalised first reading of a linked sheet) is saved in the same write; Create has none.
async function writeLink(userId, projectId, sheet, origin, baseline, reading) {
  const out = await versionedWrite(pool, {
    type: TYPE,
    action: 'create',
    userId,
    write: async (client) => {
      const ins = await client.query(
        `INSERT INTO project_smartsheet_links (project_id, sheet_id, permalink, sheet_name, origin, linked_by)
         VALUES ($1, $2, $3, $4, $5, $6) RETURNING id`,
        [projectId, String(sheet.id), sheet.permalink || '', sheet.name, origin, userId]
      );
      const linkId = ins.rows[0].id;
      if (baseline.length) {
        await client.query(
          `INSERT INTO project_smartsheet_baseline (link_id, kind, name, pdash_task_id, start_date, end_date, sort_order)
           SELECT $1, k, n, t, s, e, o
           FROM unnest($2::text[], $3::text[], $4::uuid[], $5::date[], $6::date[], $7::int[]) AS x(k, n, t, s, e, o)`,
          [
            linkId,
            baseline.map(r => r.kind),
            baseline.map(r => r.name),
            baseline.map(r => r.pdashTaskId || null),
            baseline.map(r => r.startDate || null),
            baseline.map(r => r.endDate || null),
            baseline.map(r => r.sortOrder),
          ]
        );
      }
      if (reading) await saveReading(client, projectId, userId, reading);
      return linkId;
    },
  });
  return out.entity;
}

// The unique violation of the insert, as the 409 the user should read; null for any other error.
async function uniqueViolationAnswer(err, sheetId) {
  if (!err || err.code !== '23505') return null;
  if (String(err.constraint || '').includes('project_id')) return ALREADY_LINKED;
  const label = await sheetOwnerLabel(String(sheetId));
  return label ? sheetTaken(label) : 'This sheet is already linked to another project';
}

router.get('/', requireAuth, async (req, res) => {
  try {
    const project = await loadProject(req.params.id);
    if (!project || !(await canAccess(req.user.id, req.user.role, project.id))) {
      return res.status(404).json({ error: 'Project not found' });
    }
    const id = await linkIdOf(project.id);
    const link = id ? await entities[TYPE].snapshot(pool, id) : null;
    res.json({ configured: smartsheetConfig().configured, link });
  } catch (err) {
    respondError(res, err);
  }
});

router.get('/schedule', requireAuth, async (req, res) => {
  try {
    const project = await loadProject(req.params.id);
    if (!project || !(await canAccess(req.user.id, req.user.role, project.id))) {
      return res.status(404).json({ error: 'Project not found' });
    }
    res.json(await scheduleAnswer(project.id));
  } catch (err) {
    respondError(res, err);
  }
});

router.post('/refresh', requireAuth, async (req, res) => {
  try {
    const project = await loadProject(req.params.id);
    if (!project || !(await canAccess(req.user.id, req.user.role, project.id))) {
      return res.status(404).json({ error: 'Project not found' });
    }
    const { rows } = await query('SELECT sheet_id FROM project_smartsheet_links WHERE project_id = $1', [project.id]);
    if (!rows[0]) return res.status(409).json({ error: 'This project is not linked to a Smartsheet sheet' });
    const cfg = smartsheetConfig();
    if (!cfg.configured) return notConfigured(res);
    // Check the cooldown, then take the budget, then take the cooldown, with no await between them: a refusal
    // consumes neither limit, and two concurrent Refreshes of one project give one 200 and one 429.
    const wait = refreshCooldown.peek(project.id) || refreshBudget.take(req.user.id) || refreshCooldown.take(project.id);
    if (wait > 0) {
      return res.status(429).json({ error: `Try again in ${wait} s`, code: 'SMARTSHEET_COOLDOWN', retryAfter: wait });
    }

    const sheetId = rows[0].sheet_id;
    try {
      const sheet = await createClient({ config: cfg }).readSchedule(sheetId);
      const reading = readingOf(sheet);
      await withTransaction(pool, async (client) => {
        if (await stillLinked(client, project.id, sheetId)) await saveReading(client, project.id, req.user.id, reading);
      });
    } catch (err) {
      if (!(err instanceof SmartsheetError)) throw err;
      if (err.upstream === 403 || err.upstream === 404) {
        await withTransaction(pool, async (client) => {
          if (await stillLinked(client, project.id, sheetId)) await markBroken(client, project.id);
        });
      } else if (err.upstream === 401) {
        return res.status(502).json({ error: REFUSED, code: 'SMARTSHEET_UNAVAILABLE' });
      } else {
        return respondError(res, err);
      }
    }
    res.json(await scheduleAnswer(project.id));
  } catch (err) {
    respondError(res, err);
  }
});

router.post('/create', requireAuth, requireAdmin, async (req, res) => {
  let copyId = null;
  let copyName = null;
  const client = createClient();
  try {
    const project = await loadProject(req.params.id);
    if (!project) return res.status(404).json({ error: 'Project not found' });
    if (await linkIdOf(project.id)) return res.status(409).json({ error: ALREADY_LINKED });
    if (!smartsheetConfig().configured) return notConfigured(res);

    let phases = [];
    let proposalTasks = [];
    if (project.cg_version_id) {
      phases = (await query(
        'SELECT id, title, sort_order FROM phases WHERE version_id = $1', [project.cg_version_id]
      )).rows;
      proposalTasks = (await query(
        `SELECT t.id, t.phase_id, t.title AS name FROM tasks t
         JOIN phases ph ON ph.id = t.phase_id WHERE ph.version_id = $1`, [project.cg_version_id]
      )).rows;
    }
    const projectTasks = (await query(
      'SELECT id, name, start_date, end_date, sort_order FROM project_tasks WHERE project_id = $1', [project.id]
    )).rows;
    const plan = buildSheetPlan({ phases, proposalTasks, projectTasks });
    const baseline = baselineRows(plan);
    copyName = sheetName(project.code, project.name);

    let sheet;
    try {
      sheet = await client.copyTemplate(copyName);
      copyId = sheet.id;
    } catch (e) {
      if (e && e.copiedSheetId !== undefined && e.copiedSheetId !== null) copyId = e.copiedSheetId;
      throw e;
    }

    const missing = missingTemplateColumns(sheet.columns);
    if (missing.length) {
      throw new SmartsheetError(400, 'SMARTSHEET_RULE', `The Smartsheet template lacks these columns: ${missing.join(', ')}`);
    }
    await client.addRows(sheet.id, sheet.columns, plan);
    const link = await writeLink(req.user.id, project.id, sheet, 'created', baseline, null);
    res.status(201).json({ link });
  } catch (err) {
    if (copyId === null) return respondError(res, err);
    // The copy exists but the sheet is not complete: delete it, so no half-made sheet stays in the workspace.
    let deleted = true;
    try { await client.deleteSheet(copyId); } catch (e) { deleted = false; }
    if (!deleted) {
      return res.status(502).json({
        error: `The sheet could not be completed and PDash could not delete it: ${copyName}`,
        code: 'SMARTSHEET_UNAVAILABLE',
      });
    }
    if (err instanceof SmartsheetError && err.status === 400) return respondError(res, err);
    if (err && err.code === '23505' && String(err.constraint || '').includes('project_id')) {
      return res.status(409).json({ error: ALREADY_LINKED });
    }
    if (!(err instanceof SmartsheetError)) console.error(`smartsheet create failed${err && err.code ? ` (${err.code})` : ''}`);
    return res.status(502).json({ error: CREATE_FAILED, code: 'SMARTSHEET_UNAVAILABLE' });
  }
});

router.post('/link', requireAuth, requireAdmin, async (req, res) => {
  let sheetId = null;
  try {
    const project = await loadProject(req.params.id);
    if (!project) return res.status(404).json({ error: 'Project not found' });
    if (await linkIdOf(project.id)) return res.status(409).json({ error: ALREADY_LINKED });
    const cfg = smartsheetConfig();
    if (!cfg.configured) return notConfigured(res);

    const ref = parseSheetRef(req.body && req.body.ref);
    if (!ref) {
      return res.status(400).json({ error: 'Paste a Smartsheet sheet link or sheet ID', code: 'SMARTSHEET_RULE' });
    }
    const sheet = await createClient({ config: cfg }).readSchedule(ref.kind === 'id' ? ref.id : ref.code);
    sheetId = sheet.id;
    if (!dateColumns(sheet.columns)) {
      return res.status(400).json({ error: 'The sheet needs a start and a finish date column', code: 'SMARTSHEET_RULE' });
    }
    const owner = await sheetOwnerLabel(String(sheet.id));
    if (owner) return res.status(409).json({ error: sheetTaken(owner) });

    const link = await writeLink(req.user.id, project.id, sheet, 'linked', [], readingOf(sheet));
    res.status(201).json({ link });
  } catch (err) {
    const taken = await uniqueViolationAnswer(err, sheetId).catch(() => null);
    if (taken) return res.status(409).json({ error: taken });
    respondError(res, err);
  }
});

router.delete('/', requireAuth, requireAdmin, async (req, res) => {
  try {
    const project = await loadProject(req.params.id);
    if (!project) return res.status(404).json({ error: 'Project not found' });
    const id = await linkIdOf(project.id);
    if (!id) return res.status(404).json({ error: entities[TYPE].notFoundMessage });
    await versionedWrite(pool, {
      type: TYPE,
      id,
      action: 'delete',
      expectedVersion: req.body && req.body.version,
      userId: req.user.id,
      write: client => client.query('DELETE FROM project_smartsheet_links WHERE id = $1', [id]),
    });
    res.json({ link: null });
  } catch (err) {
    respondError(res, err);
  }
});

module.exports = router;
