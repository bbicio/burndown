import { describe, it, expect } from 'vitest';
import { programRange, timelineBars } from './program-calc.js';
import { timelineSource, timelineAxis, dayLeftPct, dayRightPct, readAge, scheduleTimelineBars } from './program-timeline.js';

const DAY = 86400000;
const fmtDay = iso => `D:${iso}`;
const cfg = (over = {}) => ({ id: 'p1', name: 'PMO', code: 'P1', status: 'Started', startDate: '202701', endDate: '202703', ...over });
const row = (over = {}) => ({ id: 1, parentId: null, level: 0, name: 'Row', start: null, finish: null, milestone: false, percent: null, pdashTaskId: null, order: 1, base: null, ...over });
const linked = (rows, over = {}) => ({
  configured: true, linked: true, sheetName: 'S', permalink: '', origin: 'created', serviceAccount: '', hasBaseline: false,
  reading: { readAt: '2027-01-01T10:00:00.000Z', readBy: null, broken: false, brokenAt: null, truncated: false, rows },
  ...over,
});
const dated = [row({ id: 1, name: 'A', start: '2027-01-10', finish: '2027-01-31' }), row({ id: 2, name: 'B', start: '2027-02-01', finish: '2027-02-20' })];

describe('timelineSource', () => {
  it('marks a failed request as not available', () => {
    expect(timelineSource(null, true)).toMatchObject({ kind: 'pdash', label: 'Smartsheet · not available', rows: [] });
  });
  it('has no label before the answer arrives', () => {
    expect(timelineSource(null, false)).toMatchObject({ kind: 'pdash', label: '' });
  });
  it('says not connected only when Smartsheet is configured', () => {
    expect(timelineSource({ configured: true, linked: false, reading: null }, false).label).toBe('not connected');
    expect(timelineSource({ configured: false, linked: false, reading: null }, false).label).toBe('');
  });
  it('falls back for a link never read', () => {
    expect(timelineSource(linked([], { reading: null }), false)).toMatchObject({ kind: 'pdash', label: 'Smartsheet · not read yet' });
  });
  it('falls back for a broken link even with dated rows', () => {
    const s = linked(dated);
    s.reading.broken = true;
    expect(timelineSource(s, false)).toMatchObject({ kind: 'pdash', label: 'Smartsheet · link broken', rows: [] });
  });
  it('falls back for a sheet without dates', () => {
    expect(timelineSource(linked([row()]), false)).toMatchObject({ kind: 'pdash', label: 'Smartsheet · no dates in the sheet' });
  });
  it('uses a reading with dated rows', () => {
    const s = linked(dated);
    s.reading.truncated = true;
    expect(timelineSource(s, false)).toEqual({ kind: 'smartsheet', label: 'Smartsheet', rows: dated, readAt: '2027-01-01T10:00:00.000Z', truncated: true });
  });
});

describe('timelineAxis', () => {
  it('widens the PDash months to a later Smartsheet finish', () => {
    const src = { p1: timelineSource(linked([row({ start: '2027-02-01', finish: '2027-05-10' })]), false) };
    expect(timelineAxis([cfg()], src).months).toEqual(['202701', '202702', '202703', '202704', '202705']);
  });
  it('builds the axis from a reading alone', () => {
    const src = { p1: timelineSource(linked([row({ start: '2027-02-03', finish: '2027-02-20' })]), false) };
    expect(timelineAxis([cfg({ startDate: null, endDate: null })], src).months).toEqual(['202702']);
  });
  it('is null with nothing dated', () => {
    expect(timelineAxis([cfg({ startDate: null, endDate: null })], {})).toBeNull();
  });
});

describe('dayLeftPct / dayRightPct', () => {
  const axis = programRange([cfg({ startDate: '202701', endDate: '202702' })]);
  it('places days inside equal-width months', () => {
    expect(dayLeftPct(axis, '2027-01-01')).toBe(0);
    expect(dayLeftPct(axis, '2027-02-01')).toBe(50);
    expect(dayRightPct(axis, '2027-02-28')).toBe(100);
  });
  it('is null outside the axis or without a date', () => {
    expect(dayLeftPct(axis, '2026-12-31')).toBeNull();
    expect(dayLeftPct(axis, '2027-03-01')).toBeNull();
    expect(dayLeftPct(axis, null)).toBeNull();
  });
  it('reads the ISO text, not a local midnight (Review Focus 1)', () => {
    const febMar = programRange([cfg({ startDate: '202702', endDate: '202703' })]);
    expect(dayLeftPct(febMar, '2027-03-01')).toBe(50);
  });
});

describe('readAge', () => {
  const t = Date.parse('2027-03-10T12:00:00Z');
  const iso = ms => new Date(ms).toISOString();
  it('counts whole days', () => {
    expect(readAge(iso(t), t)).toBe('today');
    expect(readAge(iso(t - 30 * 3600000), t)).toBe('yesterday');
    expect(readAge(iso(t - 5 * DAY), t)).toBe('5 days ago');
  });
  it('switches to months from 30 days', () => {
    expect(readAge(iso(t - 45 * DAY), t)).toBe('1 month ago');
    expect(readAge(iso(t - 75 * DAY), t)).toBe('2 months ago');
  });
});

describe('scheduleTimelineBars', () => {
  const now = Date.parse('2027-01-06T10:00:00Z');
  const metrics = { consumptionPct: 40, started: true };
  const pageRow = (over = {}) => ({ id: 'p1', cfg: cfg(), metrics, ...over });

  it('places a Smartsheet bar by day with the consumption fill and the read age', () => {
    const sources = { p1: timelineSource(linked(dated), false) };
    const axis = timelineAxis([cfg()], sources);
    const [bar] = scheduleTimelineBars(axis, [pageRow()], sources, now, fmtDay);
    expect(bar.kind).toBe('smartsheet');
    expect(bar.leftPct).toBeCloseTo(dayLeftPct(axis, '2027-01-10'), 6);
    expect(bar.leftPct + bar.widthPct).toBeCloseTo(dayRightPct(axis, '2027-02-20'), 6);
    expect(bar).toMatchObject({ fillPct: 40, started: true, state: 'normal', label: 'Smartsheet · read 5 days ago' });
  });
  it('adds partial for a truncated reading', () => {
    const s = linked(dated);
    s.reading.truncated = true;
    const sources = { p1: timelineSource(s, false) };
    const [bar] = scheduleTimelineBars(timelineAxis([cfg()], sources), [pageRow()], sources, now, fmtDay);
    expect(bar.label).toBe('Smartsheet · read 5 days ago · partial');
  });
  it('puts one separator per phase start inside the bar, unsorted phases and an undated one ignored (Review Focus 2)', () => {
    const rows = [
      row({ id: 2, name: 'B', start: '2027-02-01', finish: '2027-02-20' }),
      row({ id: 1, name: 'A', start: '2027-01-10', finish: '2027-01-31' }),
      row({ id: 3, name: 'C' }),
    ];
    const sources = { p1: timelineSource(linked(rows), false) };
    const axis = timelineAxis([cfg()], sources);
    const [bar] = scheduleTimelineBars(axis, [pageRow()], sources, now, fmtDay);
    expect(bar.phases).toHaveLength(1);
    expect(bar.phases[0].tip.name).toBe('B');
    const expected = (dayLeftPct(axis, '2027-02-01') - bar.leftPct) / bar.widthPct * 100;
    expect(bar.phases[0].leftPct).toBeCloseTo(expected, 6);
  });
  it('never draws a level-0 milestone as a phase separator', () => {
    const rows = [...dated, row({ id: 7, name: 'Kick-off', start: '2027-02-05', finish: '2027-02-05', milestone: true })];
    const sources = { p1: timelineSource(linked(rows), false) };
    const [bar] = scheduleTimelineBars(timelineAxis([cfg()], sources), [pageRow()], sources, now, fmtDay);
    expect(bar.phases.map((p) => p.tip.name)).not.toContain('Kick-off');
    expect(bar.milestones.map((m) => m.tip.name)).toContain('Kick-off');
  });
  it('draws a milestone diamond at its day', () => {
    const rows = [...dated, row({ id: 9, level: 1, parentId: 2, name: 'Go-live', start: '2027-02-15', finish: '2027-02-15', milestone: true })];
    const sources = { p1: timelineSource(linked(rows), false) };
    const axis = timelineAxis([cfg()], sources);
    const [bar] = scheduleTimelineBars(axis, [pageRow()], sources, now, fmtDay);
    expect(bar.milestones).toHaveLength(1);
    expect(bar.milestones[0].leftPct).toBeCloseTo((dayLeftPct(axis, '2027-02-15') - bar.leftPct) / bar.widthPct * 100, 6);
    expect(bar.milestones[0].tip.sheet).toBe('D:2027-02-15');
  });
  it('keeps row names with markup as data', () => {
    const name = '<img src=x onerror=1>';
    const rows = [row({ id: 1, name: 'A', start: '2027-01-10', finish: '2027-01-31' }), row({ id: 2, name, start: '2027-02-01', finish: '2027-02-20' })];
    const sources = { p1: timelineSource(linked(rows), false) };
    const [bar] = scheduleTimelineBars(timelineAxis([cfg()], sources), [pageRow()], sources, now, fmtDay);
    expect(bar.phases[0].tip.name).toBe(name);
  });
  it('uses the PDash bar for a fallback source', () => {
    const sources = { p1: timelineSource({ configured: true, linked: false, reading: null }, false) };
    const axis = timelineAxis([cfg()], sources);
    const [bar] = scheduleTimelineBars(axis, [pageRow()], sources, now, fmtDay);
    const [pd] = timelineBars(axis, [pageRow()]);
    expect(bar).toMatchObject({ kind: 'pdash', label: 'not connected', leftPct: pd.leftPct, widthPct: pd.widthPct, phases: [], milestones: [] });
  });
  it('shows an undated PDash project only with a usable reading', () => {
    const undated = pageRow({ cfg: cfg({ startDate: null, endDate: null }) });
    const none = { p1: timelineSource(null, false) };
    expect(scheduleTimelineBars(programRange([cfg()]), [undated], none, now, fmtDay)).toEqual([]);
    const ss = { p1: timelineSource(linked(dated), false) };
    expect(scheduleTimelineBars(timelineAxis([undated.cfg], ss), [undated], ss, now, fmtDay)).toHaveLength(1);
  });
  it('matches today\'s Timeline when Smartsheet is not configured (Review Focus 5)', () => {
    const rows = [pageRow(), pageRow({ id: 'p2', cfg: cfg({ id: 'p2', startDate: '202702', endDate: '202706' }), metrics: { consumptionPct: 90, started: true } })];
    const sources = { p1: timelineSource({ configured: false, linked: false, reading: null }, false), p2: timelineSource({ configured: false, linked: false, reading: null }, false) };
    const cfgs = rows.map(r => r.cfg);
    const bars = scheduleTimelineBars(timelineAxis(cfgs, sources), rows, sources, now, fmtDay)
      .map(({ kind, label, phases, milestones, ...rest }) => rest);
    expect(bars).toEqual(timelineBars(programRange(cfgs), rows));
  });
});
