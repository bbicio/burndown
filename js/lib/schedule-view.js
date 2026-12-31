// js/lib/schedule-view.js
// Pure layout of the Schedule card (Gantt) of the portfolio project view: the date range, month ticks,
// bar boxes in percent, the collapse of the row tree, the slip against the baseline and the phone groups.
// Rows follow the `GET /api/projects/:id/smartsheet/schedule` contract. No DOM access.
// Smartsheet C2 cycle. Bridged onto `window` for classic scripts.
import { formatMonthText } from './dates.js?v=10';

const DAY_MS = 86400000;
const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;
const MINUS = '\u2212';

function dayNumber(iso) {
  if (typeof iso !== 'string' || !ISO_DAY.test(iso)) return null;
  const [y, m, d] = iso.split('-').map(Number);
  return Math.round(Date.UTC(y, m - 1, d) / DAY_MS);
}

function pad(n) {
  return String(n).padStart(2, '0');
}

function isoFromDayNumber(n) {
  const t = new Date(n * DAY_MS);
  return `${t.getUTCFullYear()}-${pad(t.getUTCMonth() + 1)}-${pad(t.getUTCDate())}`;
}

function rowDates(r) {
  return [r.start, r.finish, r.base && r.base.start, r.base && r.base.finish].filter((v) => dayNumber(v) !== null);
}

/** Min..max over the dates of every row and its baseline, widened to whole months; null without a date. */
export function scheduleRange(rows) {
  let min = null;
  let max = null;
  for (const r of rows || []) {
    for (const v of rowDates(r)) {
      if (min === null || v < min) min = v;
      if (max === null || v > max) max = v;
    }
  }
  if (min === null) return null;
  const [ey, em] = max.split('-').map(Number);
  const lastDay = new Date(Date.UTC(ey, em, 0)).getUTCDate();
  return { start: `${min.slice(0, 7)}-01`, end: `${ey}-${pad(em)}-${pad(lastDay)}` };
}

function span(range) {
  const a = dayNumber(range && range.start);
  const b = dayNumber(range && range.end);
  if (a === null || b === null || b < a) return null;
  return { a, total: b - a + 1 };
}

/** One tick per month of the range: `{ label, left, width }` in percent. */
export function monthTicks(range) {
  const s = span(range);
  if (!s) return [];
  const end = s.a + s.total - 1;
  let [y, m] = range.start.split('-').map(Number);
  const ticks = [];
  for (;;) {
    const first = Math.round(Date.UTC(y, m - 1, 1) / DAY_MS);
    if (first > end) break;
    const next = Math.round(Date.UTC(y, m, 1) / DAY_MS);
    const from = Math.max(first, s.a);
    const to = Math.min(next, end + 1);
    ticks.push({
      label: formatMonthText(`${y}${pad(m)}`),
      left: ((from - s.a) / s.total) * 100,
      width: ((to - from) / s.total) * 100,
    });
    m += 1;
    if (m > 12) {
      m = 1;
      y += 1;
    }
  }
  return ticks;
}

/** `{ left, width }` in percent; a milestone (start === finish) has width 0; null without a start. */
export function barBox(start, finish, range) {
  const s = span(range);
  const a = dayNumber(start);
  if (!s || a === null) return null;
  const f = dayNumber(finish);
  const b = f === null ? a : f;
  return {
    left: ((a - s.a) / s.total) * 100,
    width: b === a ? 0 : ((b - a + 1) / s.total) * 100,
  };
}

/** Position of today in percent; null outside the range. */
export function todayLeft(range, today) {
  const s = span(range);
  const t = dayNumber(today);
  if (!s || t === null || t < s.a || t >= s.a + s.total) return null;
  return ((t - s.a) / s.total) * 100;
}

/** The rows whose ancestors are all expanded; `collapsed` is a Set of row ids. */
export function visibleRows(rows, collapsed) {
  const hidden = new Set();
  const out = [];
  for (const r of rows || []) {
    if (r.parentId != null && (hidden.has(r.parentId) || (collapsed && collapsed.has(r.parentId)))) {
      hidden.add(r.id);
      continue;
    }
    out.push(r);
  }
  return out;
}

/** Ids of the rows that have children. */
export function hasChildren(rows) {
  const ids = new Set();
  for (const r of rows || []) if (r.parentId != null) ids.add(r.parentId);
  return ids;
}

function slipDays(row) {
  if (!row || !row.base) return null;
  const f = dayNumber(row.finish);
  const b = dayNumber(row.base.finish);
  if (f === null || b === null) return null;
  return f - b;
}

/** '+5 d', '−5 d' (U+2212), '0 d'; '' without a baseline or a finish. */
export function slipText(row) {
  const n = slipDays(row);
  if (n === null) return '';
  if (n > 0) return `+${n} d`;
  if (n < 0) return `${MINUS}${-n} d`;
  return '0 d';
}

/** The `title` of a bar; `fmtDay` formats an ISO day. */
export function barTitle(row, fmtDay) {
  const range = (s, f) => `${fmtDay(s)} \u2013 ${fmtDay(f)}`;
  let text = range(row.start, row.finish);
  if (row.base) {
    text += ` \u00b7 Baseline ${range(row.base.start, row.base.finish)}`;
    const n = slipDays(row);
    if (n === 0) text += ' \u00b7 on baseline';
    else if (n !== null) text += ` \u00b7 ${n > 0 ? '+' : MINUS}${Math.abs(n)} days`;
  }
  return text;
}

/**
 * The data of a bar's tooltip: { name, sheet, baseline, slip, percent }. `sheet` and `baseline` are date
 * texts (one date for a milestone or a one-day row; `baseline` is null without a baseline); `slip` is
 * { kind: 'late'|'early'|'on', days, text } or null; `percent` is null when the row has none.
 */
export function barTip(row, fmtDay) {
  const range = (s, f, single) => {
    const a = s || f;
    const b = f || s;
    return single || a === b ? fmtDay(a) : `${fmtDay(a)} \u2013 ${fmtDay(b)}`;
  };
  const n = slipDays(row);
  let slip = null;
  if (n !== null) {
    const unit = Math.abs(n) === 1 ? 'day' : 'days';
    if (n > 0) slip = { kind: 'late', days: n, text: `+${n} ${unit} late` };
    else if (n < 0) slip = { kind: 'early', days: -n, text: `${MINUS}${-n} ${unit} early` };
    else slip = { kind: 'on', days: 0, text: 'on baseline' };
  }
  return {
    name: row.name || '',
    sheet: range(row.start, row.finish, row.milestone),
    baseline: row.base ? range(row.base.start, row.base.finish, row.milestone) : null,
    slip,
    percent: row.percent == null ? null : row.percent,
  };
}

/** One group per level-0 row; `children` are all its descendants in sheet order. */
export function phoneGroups(rows) {
  const groups = [];
  let current = null;
  for (const r of rows || []) {
    if (r.level === 0) {
      current = { row: r, children: [] };
      groups.push(current);
    } else if (current) {
      current.children.push(r);
    }
  }
  return groups;
}

/** True when at least one row has a start or a finish. */
export function hasDatedRows(rows) {
  return (rows || []).some((r) => dayNumber(r.start) !== null || dayNumber(r.finish) !== null);
}

if (typeof window !== 'undefined') {
  window.scheduleRange = scheduleRange;
  window.monthTicks = monthTicks;
  window.barBox = barBox;
  window.todayLeft = todayLeft;
  window.visibleRows = visibleRows;
  window.hasChildren = hasChildren;
  window.slipText = slipText;
  window.barTitle = barTitle;
  window.barTip = barTip;
  window.phoneGroups = phoneGroups;
  window.hasDatedRows = hasDatedRows;
}
