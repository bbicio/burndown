// Pure rules for reading the Gantt of a project's Smartsheet sheet (no I/O): which column is
// which, rows normalised to a flat tree, the match against the PDash baseline, slippage.

const { dateColumns } = require('./smartsheet-sheet');

const MAX_ROWS = 1000;
const DATE_RE = /^\d{4}-\d{2}-\d{2}/;

function norm(s) {
  return String(s == null ? '' : s).trim().toLowerCase();
}

function hasTag(col, tag) {
  return Array.isArray(col.tags) && col.tags.includes(tag);
}

function pick(columns, tag, excludeTags, titles, types) {
  const ok = (c) => !(excludeTags || []).some(t => hasTag(c, t));
  const byTag = columns.find(c => hasTag(c, tag) && ok(c));
  if (byTag) return byTag.id;
  const byTitle = columns.find(c => titles.includes(norm(c.title)) && ok(c)
    && (!types || types.includes(c.type)));
  return byTitle ? byTitle.id : null;
}

function scheduleColumns(columns) {
  const cols = columns || [];
  const baseline = ['BASELINE_START_DATE', 'BASELINE_END_DATE'];
  let start = pick(cols, 'GANTT_START_DATE', baseline, ['start']);
  let finish = pick(cols, 'GANTT_END_DATE', baseline, ['finish']);
  if (start == null && finish == null) {
    const d = dateColumns(cols.filter(c => !baseline.some(t => hasTag(c, t))));
    if (d) { start = d.start; finish = d.finish; }
  }
  return {
    start,
    finish,
    milestone: pick(cols, null, null, ['milestone'], ['CHECKBOX']),
    duration: pick(cols, 'GANTT_DURATION', null, ['duration']),
    percent: pick(cols, 'GANTT_PERCENT_COMPLETE', null, ['% complete']),
    pdashTaskId: pick(cols, null, null, ['pdash task id'])
  };
}

function isoDate(v) {
  if (typeof v !== 'string') return null;
  const m = v.match(DATE_RE);
  return m ? m[0] : null;
}

function percentOf(v) {
  if (typeof v !== 'number' || !Number.isFinite(v)) return null;
  return Math.max(0, Math.min(100, Math.round(v * 100)));
}

function normalizeRows({ columns, rows }, { limit = MAX_ROWS } = {}) {
  const cols = columns || [];
  const all = rows || [];
  const sc = scheduleColumns(cols);
  const primary = (cols.find(c => c.primary) || cols[0] || {}).id;
  const kept = all.slice(0, limit);
  const truncated = all.length > limit;
  const keptIds = new Set(kept.map(r => r.id));
  const parentOf = new Map();
  const out = kept.map((r, order) => {
    const cell = {};
    for (const c of r.cells || []) cell[c.columnId] = c.value;
    const get = (id) => (id == null ? undefined : cell[id]);
    const start = isoDate(get(sc.start));
    const finish = isoDate(get(sc.finish));
    const dur = get(sc.duration);
    let milestone;
    if (sc.milestone != null) milestone = get(sc.milestone) === true;
    else milestone = start !== null && start === finish && (dur === 0 || dur === '0');
    const pid = get(sc.pdashTaskId);
    const name = get(primary);
    const parentId = r.parentId != null && keptIds.has(r.parentId) ? r.parentId : null;
    parentOf.set(r.id, parentId);
    return {
      id: r.id,
      parentId,
      level: 0,
      name: name == null ? '' : String(name),
      start,
      finish,
      milestone,
      percent: percentOf(get(sc.percent)),
      pdashTaskId: pid == null || pid === '' ? null : String(pid),
      order
    };
  });
  for (const row of out) {
    let level = 0;
    let p = row.parentId;
    while (p != null && level < out.length) {
      level++;
      p = parentOf.get(p);
    }
    row.level = level;
  }
  return { rows: out, truncated };
}

function matchBaseline(rows, baseline) {
  const bl = baseline || [];
  const used = new Set();
  const take = (pred) => {
    const i = bl.findIndex((b, idx) => !used.has(idx) && pred(b));
    if (i < 0) return null;
    used.add(i);
    return bl[i];
  };
  return (rows || []).map((row) => {
    let base = null;
    if (row.pdashTaskId) {
      base = take(b => b.kind === 'task' && b.pdashTaskId != null && String(b.pdashTaskId) === row.pdashTaskId);
    }
    if (!base && row.level === 0) {
      base = take(b => b.kind === 'phase' && norm(b.name) === norm(row.name));
    }
    if (!base && row.level === 1) {
      base = take(b => b.kind === 'milestone' && norm(b.name) === norm(row.name));
    }
    return { ...row, base };
  });
}

function dayNumber(iso) {
  const m = typeof iso === 'string' ? iso.match(/^(\d{4})-(\d{2})-(\d{2})/) : null;
  return m ? Date.UTC(+m[1], +m[2] - 1, +m[3]) / 86400000 : null;
}

function slipDays(row) {
  if (!row || !row.base) return null;
  const f = dayNumber(row.finish);
  const b = dayNumber(row.base.endDate);
  return f == null || b == null ? null : f - b;
}

module.exports = { MAX_ROWS, scheduleColumns, normalizeRows, matchBaseline, slipDays };
