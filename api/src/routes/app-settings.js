const express = require('express');
const { query, pool } = require('../db/client');
const { withTransaction } = require('../db/transaction');
const { requireAuth, requireAdmin, requireSysAdmin } = require('../middleware/auth');
const { versionedWrite, respondSaveError } = require('../services/versioned-write');
const { normalizeSeniorityWindow, loadSeniorityWindow } = require('../lib/role-attributes');
const { STAGE_KEYS, validateWeights } = require('../lib/pipeline-reporting');

const SETTING_RULE_CODE = 'SETTING_RULE';

const router = express.Router();

async function getSetting(key) {
  const { rows } = await query('SELECT value FROM app_settings WHERE key = $1', [key]);
  return rows[0]?.value ?? null;
}

// Formats a joined user's first_name/last_name into a display name, or null
// if neither is present (e.g. the row exists but the LEFT JOIN found no
// user — an unset published_by/updated_by, or a since-deleted user). Both
// fields are guarded with `|| ''` so a partially-missing name never renders
// as the literal string "undefined" or "null".
function formatFullName(row) {
  if (!row) return null;
  return `${row.first_name || ''} ${row.last_name || ''}`.trim() || null;
}

// GET /api/app-settings/privacy-contact — who to write to about personal data (profile page).
// From PRIVACY_CONTACT_EMAIL / PRIVACY_CONTACT_NAME; no email means no contact at all.
router.get('/privacy-contact', requireAuth, (req, res) => {
  const email = (process.env.PRIVACY_CONTACT_EMAIL || '').trim() || null;
  const name = email ? ((process.env.PRIVACY_CONTACT_NAME || '').trim() || null) : null;
  res.json({ name, email });
});

// GET /api/app-settings/terms — any authenticated user (needed by terms.html)
// Returns the latest PUBLISHED version from terms_versions (not the draft in
// app_settings — see GET /terms/draft for that). Response shape unchanged.
router.get('/terms', requireAuth, async (req, res, next) => {
  try {
    const { rows } = await query(
      `SELECT tv.version, tv.content, tv.published_at, u.first_name, u.last_name
       FROM terms_versions tv
       LEFT JOIN users u ON u.id = tv.published_by
       ORDER BY tv.version DESC
       LIMIT 1`
    );
    const row = rows[0];
    res.json({
      version:   row?.version || 1,
      content:   row?.content || '',
      updatedAt: row?.published_at || null,
      updatedBy: formatFullName(row),
    });
  } catch (err) { next(err); }
});

// GET /api/app-settings/terms/draft — sysadmin only; the in-progress draft
// (app_settings.terms_content), never shown to terms.html. Same shape/query
// as the old GET /terms handler above -- this route is that handler's logic,
// relocated verbatim.
router.get('/terms/draft', requireSysAdmin, async (req, res, next) => {
  try {
    const [versionRow, contentRow, metaRow] = await Promise.all([
      query("SELECT value FROM app_settings WHERE key = 'terms_version'"),
      query("SELECT value FROM app_settings WHERE key = 'terms_content'"),
      query("SELECT updated_at, u.first_name, u.last_name FROM app_settings s LEFT JOIN users u ON u.id = s.updated_by WHERE s.key = 'terms_content'"),
    ]);
    res.json({
      version:   parseInt(versionRow.rows[0]?.value || '1'),
      content:   contentRow.rows[0]?.value || '',
      updatedAt: metaRow.rows[0]?.updated_at || null,
      updatedBy: formatFullName(metaRow.rows[0]),
    });
  } catch (err) { next(err); }
});

// GET /api/app-settings/terms/versions — sysadmin only; list of published
// versions (no content -- a list row doesn't need the full text).
router.get('/terms/versions', requireSysAdmin, async (req, res, next) => {
  try {
    const { rows } = await query(
      `SELECT tv.version, tv.published_at, u.first_name, u.last_name
       FROM terms_versions tv
       LEFT JOIN users u ON u.id = tv.published_by
       ORDER BY tv.version DESC`
    );
    res.json(rows.map(r => ({
      version:     r.version,
      publishedAt: r.published_at,
      publishedBy: formatFullName(r),
    })));
  } catch (err) { next(err); }
});

// GET /api/app-settings/terms/versions/:version — sysadmin only; full text
// of one past published version, read-only. :version is the integer version
// number (not the row's UUID) -- matches how the frontend already thinks
// about versions.
router.get('/terms/versions/:version', requireSysAdmin, async (req, res, next) => {
  try {
    const versionNum = parseInt(req.params.version, 10);
    if (!Number.isInteger(versionNum)) return res.status(400).json({ error: 'Invalid version' });
    const { rows } = await query(
      `SELECT tv.version, tv.content, tv.published_at, u.first_name, u.last_name
       FROM terms_versions tv
       LEFT JOIN users u ON u.id = tv.published_by
       WHERE tv.version = $1`,
      [versionNum]
    );
    if (!rows[0]) return res.status(404).json({ error: 'Version not found' });
    const row = rows[0];
    res.json({
      version:     row.version,
      content:     row.content,
      publishedAt: row.published_at,
      publishedBy: formatFullName(row),
    });
  } catch (err) { next(err); }
});

// PUT /api/app-settings/terms — sysadmin only. publishNewVersion=false saves
// only the draft (app_settings.terms_content/terms_version, unaffected by
// terms.html's GET /terms). publishNewVersion=true additionally inserts an
// immutable row into terms_versions -- the new source of truth for "what's
// the latest published version" -- and syncs the draft to match, so the next
// edit starts from what was just published. All in one transaction: a publish that loses the race for
// terms_versions.version (23505) rolls back and answers 409 STALE with the version that won.
router.put('/terms', requireSysAdmin, async (req, res, next) => {
  try {
    const { content, publishNewVersion } = req.body;
    if (typeof content !== 'string' || content.length > 100000) {
      return res.status(400).json({ error: 'content must be a string of at most 100000 characters' });
    }

    let newVersion, draft;
    try {
      ({ newVersion, draft } = await withTransaction(pool, async (client) => {
        let version = null;
        if (publishNewVersion) {
          const cur = await client.query('SELECT COALESCE(MAX(version), 0) AS max_version FROM terms_versions');
          version = cur.rows[0].max_version + 1;
          await client.query(
            'INSERT INTO terms_versions (version, content, published_at, published_by) VALUES ($1, $2, NOW(), $3)',
            [version, content, req.user.id]
          );
        }

        await client.query(
          "INSERT INTO app_settings (key, value, updated_at, updated_by) VALUES ('terms_content', $1, NOW(), $2) ON CONFLICT (key) DO UPDATE SET value = $1, updated_at = NOW(), updated_by = $2",
          [content, req.user.id]
        );
        if (publishNewVersion) {
          await client.query(
            "INSERT INTO app_settings (key, value, updated_at, updated_by) VALUES ('terms_version', $1, NOW(), $2) ON CONFLICT (key) DO UPDATE SET value = $1, updated_at = NOW(), updated_by = $2",
            [String(version), req.user.id]
          );
        }
        // The draft as GET /terms/draft reads it, inside the transaction: nothing after the COMMIT can
        // turn a saved write into a 500.
        // Sequential: one client runs one query at a time.
        const versionRow = await client.query("SELECT value FROM app_settings WHERE key = 'terms_version'");
        const metaRow = await client.query("SELECT updated_at, u.first_name, u.last_name FROM app_settings s LEFT JOIN users u ON u.id = s.updated_by WHERE s.key = 'terms_content'");
        return { newVersion: version, draft: { versionRow, metaRow } };
      }));
    } catch (err) {
      if (err.code === '23505' && err.table === 'terms_versions') {
        const cur = await query('SELECT COALESCE(MAX(version), 0) AS max_version FROM terms_versions');
        return res.status(409).json({
          error: 'Another version was published at the same time. Reload to see it.',
          code: 'STALE',
          version: cur.rows[0].max_version,
        });
      }
      throw err;
    }

    res.json({
      ok: true,
      newVersion,
      version:   parseInt(draft.versionRow.rows[0]?.value || '1'),
      updatedAt: draft.metaRow.rows[0]?.updated_at || null,
      updatedBy: formatFullName(draft.metaRow.rows[0]),
    });
  } catch (err) { next(err); }
});

async function readStageWeights() {
  const { rows } = await query(
    `SELECT w.sip, w.expected, w.anticipated, w.committed, w.version, w.updated_at, u.first_name, u.last_name
     FROM pipeline_stage_weights w LEFT JOIN users u ON u.id = w.updated_by WHERE w.id = 1`);
  const r = rows[0];
  if (!r) return { sip: 1, expected: 70, anticipated: 90, committed: 100, version: 0, updatedAt: null, updatedBy: null };
  const name = formatFullName(r);
  return { sip: r.sip, expected: r.expected, anticipated: r.anticipated, committed: r.committed, version: r.version,
    updatedAt: r.updated_at, updatedBy: name ? { name } : null };
}

// GET /api/app-settings/stage-weights — the pipeline stage weights (any signed-in user; the POT tab reads them). A missing row answers the
// defaults 1 / 70 / 90 / 100 with version 0.
router.get('/stage-weights', requireAuth, async (req, res, next) => {
  try { res.json(await readStageWeights()); } catch (err) { next(err); }
});

// PUT /api/app-settings/stage-weights — { sip, expected, anticipated, committed, version }.
// 400 SETTING_RULE with the offending field (nothing written), 409 STALE when the version is not the stored one.
router.put('/stage-weights', requireAuth, requireAdmin, async (req, res, next) => {
  try {
    const body = req.body || {};
    const bad = validateWeights(body);
    if (bad) return res.status(400).json({ error: bad.error, field: bad.field, code: SETTING_RULE_CODE });
    await versionedWrite(pool, {
      type: 'pipeline_stage_weights', id: 1, expectedVersion: body.version, userId: req.user.id, action: 'update',
      write: async c => {
        const values = [...STAGE_KEYS.map(k => body[k]), req.user.id];
        await c.query(
          'UPDATE pipeline_stage_weights SET sip = $1, expected = $2, anticipated = $3, committed = $4, updated_at = NOW(), updated_by = $5 WHERE id = 1',
          values);
        await c.query(
          'INSERT INTO pipeline_stage_weight_history (sip, expected, anticipated, committed, effective_from, entered_by) VALUES ($1, $2, $3, $4, NOW(), $5)',
          values);
      },
    });
    res.json(await readStageWeights());
  } catch (err) {
    if (respondSaveError(res, err)) return;
    next(err);
  }
});

// GET /api/app-settings/team-assistant — the seniority window of the Team assistant's alternatives
// (admin or sysadmin). A missing row, or a missing table before migration 040, answers the default with version 0.
router.get('/team-assistant', requireAuth, requireAdmin, async (req, res, next) => {
  try {
    const w = await loadSeniorityWindow(query);
    res.json({ seniorityBelow: w.below, seniorityAbove: w.above, version: w.version });
  } catch (err) { next(err); }
});

// PUT /api/app-settings/team-assistant — { seniorityBelow, seniorityAbove, version }, whole numbers 0-8.
// 400 SETTING_RULE (nothing written), 409 STALE when the version is not the stored one.
router.put('/team-assistant', requireAuth, requireAdmin, async (req, res, next) => {
  try {
    const { value, error } = normalizeSeniorityWindow(req.body);
    if (error) return res.status(400).json({ error, code: SETTING_RULE_CODE });
    const out = await versionedWrite(pool, {
      type: 'team_assistant_settings', id: 1, expectedVersion: req.body?.version, userId: req.user.id, action: 'update',
      write: c => c.query(
        'UPDATE team_assistant_settings SET seniority_below = $1, seniority_above = $2, updated_at = NOW(), updated_by = $3 WHERE id = 1',
        [value.below, value.above, req.user.id]),
    });
    const e = out.entity;
    res.json({ seniorityBelow: e.seniorityBelow, seniorityAbove: e.seniorityAbove, version: e.version });
  } catch (err) {
    if (respondSaveError(res, err)) return;
    next(err);
  }
});

module.exports = router;
