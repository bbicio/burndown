import { describe, it, expect } from 'vitest';
import { buildEvolutionLines } from './pipeline-evolution-lines.js';
import { buildEvolutionChart, chartBox, niceMax, scaleTicks } from './pipeline-evolution-chart.js';
import { buildEvolutionSeries } from './pipeline-evolution-series.js';
import { formatMoneyCompact } from './money.js';

const C = [{ code: 'EUR', symbol: '€', locale: 'it-IT' }];
const W = () => ({ sip: 5, expected: 70, anticipated: 90, committed: 100 });
const st = (c, a, e, s, x = 0) => ({
  SIP: { count: 1, total: s }, Expected: { count: 1, total: e },
  Anticipated: { count: 1, total: a }, Committed: { count: 1, total: c }, Canceled: { count: 0, total: x },
});
const snap = (id, asOf, kind = 'month_end', stages = st(1000000, 2000000, 3000000, 4000000, 500000)) => ({
  id, asOf, kind, label: null, takenAt: asOf + 'T20:00:00Z', takenBy: null, late: false, phasingRecorded: true,
  weights: W(), deals: 4, total: 0, weighted: 0, stages,
});
const TODAY = { asOf: '2026-12-21', stages: st(1000000, 2000000, 3000000, 4000000, 500000), weights: W(), total: 10000000, weighted: 0, target: null };
const T = (amount, effectiveDate) => ({ id: 't', amount, change: 0, effectiveDate, reason: 'r', enteredAt: effectiveDate + 'T08:00:00Z', enteredBy: null, status: 'past' });
const build = (o = {}) => {
  const p = {
    year: 2026, currentYear: 2026, todayIso: '2026-12-21', snapshots: [], today: TODAY, targets: [],
    reading: 'total', mix: false, asOf: 'today', currencies: C, includeOnRequest: false, showLost: false, ...o,
  };
  return buildEvolutionLines({ ...p, series: buildEvolutionSeries(p) });
};
const snaps = [snap('a', '2026-10-31'), snap('b', '2026-11-30')];

describe('lines', () => {
  it('draws four lines, five with Lost, SIP dashed', () => {
    const m = build({ snapshots: snaps });
    expect(m.lines.map(l => l.stage)).toEqual(['Committed', 'Anticipated', 'Expected', 'SIP']);
    expect(m.lines.filter(l => l.dashed).map(l => l.stage)).toEqual(['SIP']);
    expect(build({ snapshots: snaps, showLost: true }).lines.map(l => l.stage)).toEqual(['Committed', 'Anticipated', 'Expected', 'SIP', 'Lost']);
  });
  it('has points only in months with data, on the same scale', () => {
    const m = build({ snapshots: snaps });
    for (const l of m.lines) expect(l.points.map(p => p.month)).toEqual([10, 11, 12]);
    const by = Object.fromEntries(m.lines.map(l => [l.stage, l.points[0].y]));
    expect(by.SIP).toBeLessThan(by.Expected);
    expect(by.Expected).toBeLessThan(by.Anticipated);
    expect(by.Anticipated).toBeLessThan(by.Committed);
    expect(m.lines[0].path.startsWith('M')).toBe(true);
    expect(m.lines[0].points[0].title).toBe('Oct 31 · Committed ' + formatMoneyCompact(1000000, 'EUR', C));
  });
  it('puts the end label on the last month with data', () => {
    const m = build({ snapshots: snaps, today: null });
    const l = m.lines[0];
    expect(l.points[l.points.length - 1].month).toBe(11);
    expect(l.endLabel.text).toBe('Committed');
    expect(l.endLabel.x).toBeGreaterThan(l.points[l.points.length - 1].x);
    const band = m.hits[l.points[l.points.length - 1].month - 1];
    expect(l.endLabel.x).toBeGreaterThanOrEqual(band.x + band.width);   // after the band, clear of its on-request dots
  });
  it('keeps end labels at least 16 units apart when the final values are close', () => {
    const close = st(1000000, 1010000, 1020000, 1030000);
    const m = build({ snapshots: [snap('a', '2026-10-31', 'month_end', close)], today: { ...TODAY, stages: close } });
    const ys = m.lines.map(l => l.endLabel.y).sort((a, b) => a - b);
    for (let i = 1; i < ys.length; i++) expect(ys[i] - ys[i - 1]).toBeGreaterThanOrEqual(16 - 1e-9);
    for (const y of ys) { expect(y).toBeGreaterThanOrEqual(m.box.top); expect(y).toBeLessThanOrEqual(m.box.bottom); }
  });
  it('keeps five end labels apart with Lost close to SIP', () => {
    const close = st(1000000, 1010000, 1020000, 1030000, 1040000);
    const m = build({ showLost: true, snapshots: [snap('a', '2026-10-31', 'month_end', close)], today: { ...TODAY, stages: close } });
    const ys = m.lines.map(l => l.endLabel.y).sort((a, b) => a - b);
    expect(ys).toHaveLength(5);
    for (let i = 1; i < ys.length; i++) expect(ys[i] - ys[i - 1]).toBeGreaterThanOrEqual(16 - 1e-9);
  });
  it('Lost draws the canceled amount; Mix uses its share', () => {
    const lost = build({ snapshots: snaps, showLost: true }).lines.find(l => l.stage === 'Lost');
    expect(lost.points).toHaveLength(3);
    const mix = build({ snapshots: snaps, showLost: true, mix: true }).lines.find(l => l.stage === 'Lost');
    expect(mix.points[0].title).toBe('Oct 31 · Lost 5%');
  });
});

describe('mix, target and scale', () => {
  it('Mix keeps y inside the plot, has 0-100% ticks and no target', () => {
    const m = build({ snapshots: snaps, mix: true, targets: [T(12000000, '2026-01-01')] });
    expect(m.target).toBeNull();
    expect(m.ticks.map(t => t.label)).toEqual(['0%', '25%', '50%', '75%', '100%']);
    for (const l of m.lines) for (const p of l.points) {
      expect(p.y).toBeGreaterThanOrEqual(m.box.top - 1e-9);
      expect(p.y).toBeLessThanOrEqual(m.box.bottom + 1e-9);
    }
    expect(m.lines[3].points[0].title).toBe('Oct 31 · SIP 40%');
  });
  it('Amount draws the thin target step line', () => {
    const m = build({ snapshots: snaps, targets: [T(12000000, '2026-01-01')] });
    expect(m.target.path).toMatch(/^M/);
    expect(build({ snapshots: snaps }).target).toBeNull();
  });
  it('a scheduled revision inside the year stops the solid target line at its month and draws the new amount dashed', () => {
    const s = { id: 's', amount: 40000000, change: 0, effectiveDate: '2026-09-01', reason: 'r', enteredAt: '2026-05-01T08:00:00Z', enteredBy: null, status: 'scheduled' };
    const m = build({ snapshots: snaps, targets: [T(12000000, '2026-01-01'), s] });
    const sep = m.hits[8];
    const solid = m.target.path.split('M').filter(Boolean);
    expect(solid).toHaveLength(8);
    for (const part of solid) expect(Number(part.match(/L([\d.]+)/)[1])).toBeLessThanOrEqual(sep.x + 1e-9);
    expect(m.target.scheduledPath).toMatch(/^M/);
    expect(m.target.scheduledPath).toContain('M' + sep.x + ' ');
    expect(m.ticks.at(-1).label).toBe(formatMoneyCompact(50000000, 'EUR', C));
  });
  it('a scheduled revision dated in Today\'s month keeps Today\'s solid step', () => {
    const s = { id: 's', amount: 40000000, change: 0, effectiveDate: '2026-12-28', reason: 'r', enteredAt: '2026-05-01T08:00:00Z', enteredBy: null, status: 'scheduled' };
    const m = build({ snapshots: snaps, targets: [T(12000000, '2026-01-01'), s] });
    expect(m.target.path.split('M').filter(Boolean)).toHaveLength(12);
    expect(m.target.scheduledPath).toContain('M' + m.box.right + ' ');
  });
  it('a scheduled revision after December leaves the target line as it is', () => {
    const s = { id: 's', amount: 40000000, change: 0, effectiveDate: '2027-01-01', reason: 'r', enteredAt: '2026-05-01T08:00:00Z', enteredBy: null, status: 'scheduled' };
    const m = build({ snapshots: snaps, targets: [T(12000000, '2026-01-01'), s] });
    expect(m.target.path.split('M').filter(Boolean)).toHaveLength(12);
    expect(m.target.scheduledPath).toBeNull();
  });
  it('the scale holds the highest stage value', () => {
    const m = build({ snapshots: snaps });
    expect(m.ticks.length).toBeGreaterThanOrEqual(5);
    expect(m.ticks.at(-1).y).toBeCloseTo(m.box.top);
    expect(m.ticks[0].y).toBeCloseTo(m.box.bottom);
    const top = Math.min(...m.lines.flatMap(l => l.points.map(p => p.y)));
    expect(top).toBeGreaterThan(m.box.top);
    expect(top).toBeLessThan(m.box.bottom);
  });
  it('builds its ticks with the Stacked chart helpers: highest SIP 4M x 1.1 rounds up to 5M', () => {
    const m = build({ snapshots: snaps });
    const compact = (n) => formatMoneyCompact(n, 'EUR', C);
    expect(m.ticks.map(t => t.label)).toEqual(scaleTicks({ mix: false, max: niceMax(4000000 * 1.1), box: m.box, compact }).map(t => t.label));
    expect(niceMax(4400000)).toBe(5000000);
  });
});

describe('on-request and hits', () => {
  const withOr = [snap('a', '2026-10-31'), snap('x', '2026-11-15', 'on_request')];
  it('on-request snapshots are dots inside the month band', () => {
    const m = build({ snapshots: withOr, includeOnRequest: true });
    expect(m.onRequestDots).toHaveLength(4);
    const band = m.hits[10];
    for (const d of m.onRequestDots) {
      expect(d.id).toBe('x');
      expect(d.x).toBeGreaterThanOrEqual(band.x);
      expect(d.x).toBeLessThanOrEqual(band.x + band.width);
    }
    expect(build({ snapshots: withOr }).onRequestDots).toEqual([]);
  });
  it('two on-request snapshots of the same day keep their dots 9 units apart and their hit areas apart, on a phone too', () => {
    const two = [snap('a', '2026-10-31'), snap('x', '2026-11-15', 'on_request'), snap('y', '2026-11-15', 'on_request')];
    for (const width of [900, 375, 343, 330]) {
      const m = build({ snapshots: two, includeOnRequest: true, width });
      const xs = ['x', 'y'].map(id => m.onRequestDots.find(d => d.id === id));
      const band = m.hits[10];
      expect(xs[1].x - xs[0].x).toBeGreaterThanOrEqual(9 - 1e-9);
      for (const d of xs) {
        expect(d.x - 3.5).toBeGreaterThanOrEqual(band.x);
        expect(d.x + 3.5).toBeLessThanOrEqual(band.x + band.width);
        expect(d.hitW).toBeLessThanOrEqual(16);
      }
      expect(xs[0].hitW).toBeLessThanOrEqual(xs[1].x - xs[0].x + 1e-9);
      expect(xs[0].hitW).toBeGreaterThan(6);
    }
  });
  it('hits mirror the twelve Stacked bands, selected on the asOf month', () => {
    const m = build({ snapshots: withOr, asOf: 'a', width: 900 });
    const chart = buildEvolutionChart({ series: buildEvolutionSeries({
      year: 2026, currentYear: 2026, todayIso: '2026-12-21', snapshots: withOr, today: TODAY, targets: [],
      reading: 'total', includeOnRequest: false, showLost: false,
    }), targets: [], reading: 'total', mix: false, asOf: 'a', currencies: C, width: 900 });
    expect(m.hits).toHaveLength(12);
    expect(m.hits.map(h => h.id)).toEqual(chart.months.map(c => c.id));
    expect(m.hits.map(h => h.ariaLabel)).toEqual(chart.months.map(c => c.ariaLabel));
    expect(m.hits.map(h => h.selected).indexOf(true)).toBe(9);
    expect(m.hits[0].id).toBeNull();
    expect(m.box).toEqual(chartBox(900));
  });
});

describe('Baseline band of an upcoming year', () => {
  const UP = { year: 2027, currentYear: 2026, todayIso: '2026-12-22', upcoming: true, today: { ...TODAY, asOf: '2026-12-22' } };
  it('has thirteen bands, the first is the Baseline with one point per stage and no path to an empty January', () => {
    const m = build({ ...UP, width: 900, showLost: true });
    expect(m.hits).toHaveLength(13);
    expect(m.hits[0]).toMatchObject({ id: 'today', kind: 'baseline', month: 0, selected: true });
    expect(m.hits[1].kind).toBeUndefined();
    expect(m.hits[0].ariaLabel).toContain('Baseline');
    expect(m.separatorX).toBeCloseTo(m.hits[1].x);
    for (const l of m.lines.filter(x => x.stage !== 'Lost')) {
      expect(l.points).toHaveLength(1);
      expect(l.points[0].title.startsWith('Baseline · ' + l.stage)).toBe(true);
      expect(l.path.startsWith('M')).toBe(true);
      expect(l.path).not.toContain('L');
    }
    expect(m.lines.find(l => l.stage === 'Lost').points).toHaveLength(1);
    expect(m.box.top).toBeLessThan(m.lines[0].points[0].y);
  });
  it('joins the Baseline to January once January has data, not to a later month', () => {
    const jan = build({ ...UP, snapshots: [snap('j', '2027-01-31')] });
    expect(jan.lines[0].path).toContain('L');
    const mar = build({ ...UP, snapshots: [snap('j', '2027-03-31')] });
    expect(mar.lines[0].points).toHaveLength(2);
    expect(mar.lines[0].path).not.toContain('L');
  });
  it('starts the target steps at the January band', () => {
    const m = build({ ...UP, width: 900, targets: [T(12000000, '2026-01-01')] });
    expect(m.target.path.startsWith('M' + m.hits[1].x)).toBe(true);
  });
  it('a target whose only revision is scheduled for January 1 draws its dashed path from the January band and no solid path', () => {
    const s = { id: 's', amount: 12000000, change: 0, effectiveDate: '2027-01-01', reason: 'r', enteredAt: '2026-05-01T08:00:00Z', enteredBy: null, status: 'scheduled' };
    const m = build({ ...UP, width: 900, targets: [s] });
    expect(m.target.scheduledPath.startsWith('M' + m.hits[1].x + ' ')).toBe(true);
    expect(m.target.path).toBe('');
  });
  it('is identical to the output without the field when there is no Baseline', () => {
    const p = { year: 2026, currentYear: 2026, todayIso: '2026-12-21', snapshots: snaps, today: TODAY, targets: [T(12000000, '2026-01-01')], reading: 'total', mix: false, asOf: 'today', currencies: C, includeOnRequest: false, showLost: false, width: 900 };
    const s = buildEvolutionSeries(p);
    const { baseline, ...without } = s;
    expect(buildEvolutionLines({ ...p, series: s })).toEqual(buildEvolutionLines({ ...p, series: without }));
    expect(buildEvolutionLines({ ...p, series: s }).separatorX).toBeNull();
  });
});
