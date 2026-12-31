// js/lib/program-timeline.js
// Pure layout of the Program Dashboard Timeline with the Smartsheet readings saved by the Schedule card:
// the source of each project row (a usable reading or the PDash dates, with the label saying why), the
// axis that joins PDash months and reading dates, day positions on equal-width months, phases, milestones
// and the age of the reading. Readings follow the `GET /api/projects/:id/smartsheet/schedule` contract.
// No DOM access. Smartsheet C3 cycle. Bridged onto `window` for classic scripts.
import { programRange, timelineBars } from './program-calc.js?v=5';
import { spentBarState } from './portfolio-calc.js?v=9';
import { hasDatedRows, barTip } from './schedule-view.js?v=1';

const DAY_MS = 86400000;
const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;

function isDay(v) {
  return typeof v === 'string' && ISO_DAY.test(v);
}

function ymOf(iso) {
  return iso.slice(0, 4) + iso.slice(5, 7);
}

/** Earliest and latest sheet date of the rows (start or finish, baseline excluded); null without one. */
function sheetExtent(rows) {
  let min = null;
  let max = null;
  for (const r of rows || []) {
    for (const v of [r.start, r.finish]) {
      if (!isDay(v)) continue;
      if (min === null || v < min) min = v;
      if (max === null || v > max) max = v;
    }
  }
  return min === null ? null : { min, max };
}

/**
 * Where a project row's dates come from. `schedule` is the answer of the schedule route or null (not
 * arrived yet); `failed` is true when the request failed.
 */
export function timelineSource(schedule, failed) {
  const pdash = (label) => ({ kind: 'pdash', label, rows: [], readAt: null, truncated: false });
  if (failed) return pdash('Smartsheet · not available');
  if (!schedule) return pdash('');
  if (!schedule.linked) return pdash(schedule.configured ? 'not connected' : '');
  const reading = schedule.reading;
  if (!reading) return pdash('Smartsheet · not read yet');
  if (reading.broken) return pdash('Smartsheet · link broken');
  const rows = reading.rows || [];
  if (!hasDatedRows(rows) || !sheetExtent(rows)) return pdash('Smartsheet · no dates in the sheet');
  return { kind: 'smartsheet', label: 'Smartsheet', rows, readAt: reading.readAt || null, truncated: !!reading.truncated };
}

/** The Timeline's month axis: the PDash months of the projects joined with the dates of the usable readings. */
export function timelineAxis(cfgs, sources) {
  const extra = [];
  for (const src of Object.values(sources || {})) {
    if (!src || src.kind !== 'smartsheet') continue;
    const ext = sheetExtent(src.rows);
    if (ext) extra.push({ startDate: ymOf(ext.min), endDate: ymOf(ext.max) });
  }
  return programRange([...(cfgs || []), ...extra]);
}

function dayPct(axis, iso, end) {
  if (!axis || !isDay(iso)) return null;
  const idx = axis.months.indexOf(ymOf(iso));
  if (idx < 0) return null;
  const [y, m, d] = iso.split('-').map(Number);
  const days = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return ((idx + (end ? d : d - 1) / days) / axis.months.length) * 100;
}

/** Left edge of a day on the axis, in % (months of equal width); null outside the axis. */
export function dayLeftPct(axis, iso) {
  return dayPct(axis, iso, false);
}

/** Right edge of a day (the day included), in %; null outside the axis. */
export function dayRightPct(axis, iso) {
  return dayPct(axis, iso, true);
}

/** How old a reading is, in whole days: today, yesterday, N days ago, N month(s) ago from 30 days. */
export function readAge(readAtIso, now) {
  const days = Math.max(0, Math.floor((now - Date.parse(readAtIso)) / DAY_MS));
  if (days === 0) return 'today';
  if (days === 1) return 'yesterday';
  if (days < 30) return `${days} days ago`;
  const months = Math.floor(days / 30);
  return `${months} ${months === 1 ? 'month' : 'months'} ago`;
}

function sourceLabel(src, now) {
  if (src.kind !== 'smartsheet') return src.label;
  let label = src.readAt ? `Smartsheet · read ${readAge(src.readAt, now)}` : 'Smartsheet';
  if (src.truncated) label += ' · partial';
  return label;
}

/**
 * One bar per shown project row (`{ id, cfg, metrics }`), in row order: the fields of `timelineBars` plus
 * `kind`, `label`, `phases` (separators: `{ leftPct, tip }`, % of the bar) and `milestones` (`{ leftPct, tip }`).
 */
export function scheduleTimelineBars(axis, rows, sources, now, fmtDay) {
  if (!axis) return [];
  const out = [];
  for (const r of rows || []) {
    const src = (sources && sources[r.id]) || timelineSource(null, false);
    const label = sourceLabel(src, now);
    if (src.kind !== 'smartsheet') {
      const [bar] = timelineBars(axis, [r]);
      if (bar) out.push({ ...bar, kind: 'pdash', label, phases: [], milestones: [] });
      continue;
    }
    const ext = sheetExtent(src.rows);
    const left = dayLeftPct(axis, ext.min);
    const right = dayRightPct(axis, ext.max);
    const width = right - left;
    const rel = (iso) => ((dayLeftPct(axis, iso) - left) / width) * 100;
    const phases = src.rows
      .filter((p) => p.level === 0 && !p.milestone && isDay(p.start) && isDay(p.finish))
      .sort((a, b) => (a.start < b.start ? -1 : a.start > b.start ? 1 : 0))
      .map((p) => ({ leftPct: rel(p.start), tip: barTip(p, fmtDay) }))
      .filter((p) => p.leftPct > 0 && p.leftPct < 100);
    const milestones = src.rows
      .filter((m) => m.milestone && (isDay(m.start) || isDay(m.finish)))
      .map((m) => ({ leftPct: rel(isDay(m.start) ? m.start : m.finish), tip: barTip(m, fmtDay) }));
    const pct = r.metrics.consumptionPct;
    out.push({
      id: r.id,
      name: r.cfg.name,
      code: r.cfg.code,
      status: r.cfg.status,
      leftPct: left,
      widthPct: width,
      fillPct: r.metrics.started ? (pct ?? 0) : 0,
      state: spentBarState(pct),
      started: r.metrics.started,
      consumptionPct: pct,
      kind: 'smartsheet',
      label,
      phases,
      milestones,
    });
  }
  return out;
}

if (typeof window !== 'undefined') {
  window.timelineSource = timelineSource;
  window.timelineAxis = timelineAxis;
  window.dayLeftPct = dayLeftPct;
  window.dayRightPct = dayRightPct;
  window.readAge = readAge;
  window.scheduleTimelineBars = scheduleTimelineBars;
}
