import { describe, it, expect } from 'vitest';
import { buildEvolutionChart, CHART_BOX, COMPACT_BELOW, chartBox, nextChartWidth } from './pipeline-evolution-chart.js';
import { formatMoney, formatMoneyCompact } from './money.js';

const C = [{ code: 'EUR', symbol: '€', locale: 'it-IT' }];
const money = (n) => formatMoney(n, 'EUR', C, { rounded: true });
const compact = (n) => formatMoneyCompact(n, 'EUR', C);
const W = (sip = 5) => ({ sip, expected: 70, anticipated: 90, committed: 100 });
const st = (c, a, e, s) => ({
  SIP: { count: 1, total: s }, Expected: { count: 1, total: e },
  Anticipated: { count: 1, total: a }, Committed: { count: 1, total: c }, Canceled: { count: 0, total: 0 },
});
const snap = (id, asOf, kind = 'month_end', weights = W(), stages = st(1000000, 2000000, 3000000, 4000000)) => ({
  id, asOf, kind, label: null, takenAt: asOf + 'T20:00:00Z', takenBy: null, late: false, phasingRecorded: true,
  weights, deals: 4, total: 0, weighted: 0, stages,
});
const TODAY = { asOf: '2026-12-21', stages: st(1000000, 2000000, 3000000, 4000000), weights: W(), total: 10000000, weighted: 0, target: null };
const T = (id, amount, effectiveDate, status = 'past', reason = 'r', enteredAt = effectiveDate + 'T08:00:00Z') =>
  ({ id, amount, change: 0, effectiveDate, reason, enteredAt, enteredBy: null, status });
const build = (o = {}) => buildEvolutionChart({
  snapshots: [], today: TODAY, targets: [], reading: 'total', asOf: 'today', currencies: C, ...o,
});
const months = (...d) => d.map((x, i) => snap('m' + i, x));

describe('columns', () => {
  it('draws only month_end snapshots, oldest first, then Today', () => {
    const m = build({ snapshots: [snap('x', '2026-11-15', 'on_request'), snap('b', '2026-11-30'), snap('a', '2026-10-31')] });
    expect(m.columns.map(c => c.id)).toEqual(['a', 'b', 'today']);
    expect(m.columns[2]).toMatchObject({ isToday: true, dateText: 'Today · Dec 21' });
    expect(m.columns[0].dateText).toBe('Oct 31');
  });
  it('keeps the last 12 of 14 month ends', () => {
    const list = [];
    for (let i = 0; i < 14; i++) {
      const y = 2025 + Math.floor(i / 12);
      list.push(snap('s' + i, y + '-' + String((i % 12) + 1).padStart(2, '0') + '-28'));
    }
    const m = build({ snapshots: list });
    expect(m.columns).toHaveLength(13);
    expect(m.columns[0].id).toBe('s2');
  });
  it('has only the Today column without snapshots', () => {
    const m = build();
    expect(m.columns.map(c => c.id)).toEqual(['today']);
    expect(m.weightMarkers).toEqual([]);
  });
  it('Total is the sum of the four stages, stacked Committed first from the bottom', () => {
    const c = build().columns[0];
    expect(c.value).toBe(10000000);
    expect(c.valueText).toBe(compact(10000000));
    expect(c.segments.map(s => s.stage)).toEqual(['Committed', 'Anticipated', 'Expected', 'SIP']);
    expect(c.segments[0].y + c.segments[0].height).toBeCloseTo(CHART_BOX.bottom);
    expect(c.segments[1].y + c.segments[1].height).toBeCloseTo(c.segments[0].y);
  });
  it('Weighted uses the weights of each snapshot', () => {
    const m = build({
      reading: 'weighted',
      snapshots: [snap('a', '2026-10-31', 'month_end', W(5)), snap('b', '2026-11-30', 'month_end', W(1))],
    });
    expect(m.columns[0].value).toBe(1000000 + 1800000 + 2100000 + 200000);
    expect(m.columns[1].value).toBe(1000000 + 1800000 + 2100000 + 40000);
    expect(m.columns[0].segments[3].value).toBe(200000);
  });
  it('selects the column of asOf; an on-request asOf selects nothing', () => {
    const snaps = [snap('a', '2026-10-31'), snap('x', '2026-11-15', 'on_request')];
    expect(build({ snapshots: snaps, asOf: 'a' }).columns.map(c => c.selected)).toEqual([true, false]);
    expect(build({ snapshots: snaps, asOf: 'today' }).columns.map(c => c.selected)).toEqual([false, true]);
    expect(build({ snapshots: snaps, asOf: 'x' }).columns.some(c => c.selected)).toBe(false);
  });
  it('words the aria-label', () => {
    const m = build({ snapshots: [snap('a', '2026-10-31')], targets: [T('t', 12000000, '2026-01-01')] });
    expect(m.columns[0].ariaLabel).toBe('Oct 31: Total amount ' + money(10000000) + ', target ' + money(12000000) + '. View this snapshot');
    expect(build().columns[0].ariaLabel).toBe('Today · Dec 21: Total amount ' + money(10000000) + ', target none. View today');
  });
});

describe('scale', () => {
  it('has four ticks and a max above the highest value and target', () => {
    const m = build({ snapshots: [snap('a', '2026-10-31')], targets: [T('t', 25000000, '2026-01-01')] });
    expect(m.ticks).toHaveLength(4);
    expect(m.ticks[0].label).toBe(compact(0));
    expect(m.ticks[3].label).toBe(compact(m.max));
    expect(m.max).toBeGreaterThanOrEqual(25000000 * 1.1);
    expect(m.max).toBe(50000000);
    const m2 = build();
    expect(m2.max).toBeGreaterThanOrEqual(10000000 * 1.1);
    expect(m2.max).toBe(20000000);
  });
});

describe('target', () => {
  const snaps = months('2026-09-30', '2026-10-31', '2026-11-30');
  it('is null without revisions', () => {
    expect(build({ snapshots: snaps }).target).toBeNull();
  });
  it('an initial revision before the first column gives a constant step and no diamond', () => {
    const t = build({ snapshots: snaps, targets: [T('t', 12000000, '2026-01-01')] }).target;
    expect(t.milestones).toEqual([]);
    expect(t.steps).toHaveLength(4);
    expect(new Set(t.steps.map(s => s.y)).size).toBe(1);
    expect(t.endLabel).toBe('Target ' + money(12000000));
    expect(t.scheduled).toBeNull();
  });
  it('a revision dated on a column makes that column use the new amount', () => {
    const m = build({ snapshots: snaps, targets: [T('a', 11000000, '2026-01-01'), T('b', 12000000, '2026-10-31')] });
    expect(m.columns[1].ariaLabel).toContain('target ' + money(12000000));
    expect(m.columns[0].ariaLabel).toContain('target ' + money(11000000));
    expect(m.target.milestones).toHaveLength(1);
    expect(m.target.milestones[0].label).toBe('Oct 31 · ' + compact(11000000) + ' → ' + compact(12000000));
    expect(m.target.milestones[0].title).toBe('r');
  });
  it('two revisions between the same columns give two diamonds', () => {
    const t = build({ snapshots: snaps, targets: [
      T('a', 11000000, '2026-01-01'), T('b', 12000000, '2026-10-05'), T('c', 13000000, '2026-10-20')] }).target;
    expect(t.milestones).toHaveLength(2);
    expect(t.milestones[0].x).not.toBe(t.milestones[1].x);
  });
  it('a revision after the last month end and before Today sits between the last column and Today', () => {
    const m = build({ snapshots: snaps, targets: [T('a', 11000000, '2026-01-01'), T('b', 12000000, '2026-12-05')] });
    expect(m.target.milestones).toHaveLength(1);
    const last = m.columns[2];
    const todayCol = m.columns[3];
    const x = m.target.milestones[0].x;
    expect(x).toBeGreaterThan(last.x + last.width / 2);
    expect(x).toBeLessThan(todayCol.x + todayCol.width / 2);
  });
  it('a scheduled revision adds a gap after Today', () => {
    const base = build({ snapshots: snaps, targets: [T('a', 12000000, '2026-01-01')] });
    const m = build({ snapshots: snaps, targets: [
      T('s2', 13000000, '2027-03-01', 'scheduled'), T('s1', 12500000, '2027-01-01', 'scheduled'), T('a', 12000000, '2026-01-01', 'inForce')] });
    const s = m.target.scheduled;
    expect(s.label).toBe('Scheduled · Jan 1 · ' + compact(12000000) + ' → ' + compact(12500000));
    expect(s.dateText).toBe('Jan 1');
    expect(s.x1).toBe(m.todayX);
    expect(s.x).toBeGreaterThan(m.todayX);
    expect(m.todayX).toBeLessThan(base.todayX);
    expect(m.target.endLabel).toBe('Target ' + money(12000000));
  });
});

describe('weightMarkers', () => {
  const snaps = [snap('a', '2026-10-31', 'month_end', W(5)), snap('b', '2026-11-30', 'month_end', W(1))];
  it('is empty in Total', () => {
    expect(build({ snapshots: snaps }).weightMarkers).toEqual([]);
  });
  it('has one marker between the two columns with different weights in Weighted', () => {
    const m = build({ snapshots: snaps, reading: 'weighted', today: { ...TODAY, weights: W(1) } });
    expect(m.weightMarkers).toHaveLength(1);
    const other = build({ snapshots: snaps, reading: 'weighted' });
    expect(other.weightMarkers).toHaveLength(2);
    expect(m.weightMarkers[0].title).toBe('Weights changed: 5 · 70 · 90 · 100 → 1 · 70 · 90 · 100');
    const [a, b] = m.columns;
    expect(m.weightMarkers[0].x).toBeCloseTo((a.x + a.width / 2 + b.x + b.width / 2) / 2);
  });
});

describe('todayX', () => {
  it('lies after the Today column', () => {
    const m = build({ snapshots: [snap('a', '2026-10-31')] });
    const t = m.columns[1];
    expect(m.todayX).toBeGreaterThan(t.x + t.width);
  });
});

describe('visual verification fixes', () => {
  it('caps a column at 56 units and keeps the hit area at the whole slot', () => {
    const m = build();
    const c = m.columns[0];
    expect(c.width).toBe(56);
    expect(c.hitW).toBeCloseTo(CHART_BOX.right - CHART_BOX.left);
    expect(c.hitX + c.hitW / 2).toBeCloseTo(c.x + c.width / 2);
  });
  it('a measured width gives a 1:1 box, compact under 700', () => {
    const wide = build({ width: 1100 });
    expect(wide.box).toMatchObject({ width: 1100, height: 300, left: 64, right: 980 });
    expect(wide.columns[0].dateText).toBe('Today · Dec 21');
    const m = build({ width: 340, snapshots: [snap('a', '2026-10-31')], targets: [T('t', 5000000, '2026-01-01')] });
    expect(m.box).toMatchObject({ width: 340, height: 230, left: 40, right: 284 });
    expect(m.columns[1].dateText).toBe('Today');
    expect(m.target.endLabel).toBe(compact(5000000));
    expect(build().box).toBe(CHART_BOX);
    expect(build({ width: 0 }).box).toBe(CHART_BOX);
  });
});

describe('nextChartWidth (hysteresis around COMPACT_BELOW)', () => {
  it('takes the first measure and ignores a change of 2 px or less', () => {
    expect(nextChartWidth(0, 900)).toBe(900);
    expect(nextChartWidth(900, 902)).toBe(900);
    expect(nextChartWidth(900, 903)).toBe(903);
    expect(nextChartWidth(900, 0)).toBe(900);
  });

  it('goes compact at once below the threshold', () => {
    expect(nextChartWidth(720, COMPACT_BELOW - 1)).toBe(COMPACT_BELOW - 1);
  });

  it('does not come back to full for a gain smaller than a scrollbar, so the chart cannot flip', () => {
    let w = nextChartWidth(705, 681);
    expect(chartBox(w).height).toBe(230);
    w = nextChartWidth(w, 705);
    expect(chartBox(w).height).toBe(230);
    expect(w).toBeLessThan(COMPACT_BELOW);
    w = nextChartWidth(w, COMPACT_BELOW + 40);
    expect(w).toBe(COMPACT_BELOW + 40);
    expect(chartBox(w).height).toBe(300);
  });
});
