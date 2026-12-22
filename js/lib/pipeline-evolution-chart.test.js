import { describe, it, expect } from 'vitest';
import { buildEvolutionChart, scaleTicks, CHART_BOX, COMPACT_BELOW, chartBox, nextChartWidth } from './pipeline-evolution-chart.js';
import { buildEvolutionSeries } from './pipeline-evolution-series.js';
import { formatMoney, formatMoneyCompact } from './money.js';

const C = [{ code: 'EUR', symbol: '€', locale: 'it-IT' }];
const money = (n) => formatMoney(n, 'EUR', C, { rounded: true });
const compact = (n) => formatMoneyCompact(n, 'EUR', C);
const W = (sip = 5) => ({ sip, expected: 70, anticipated: 90, committed: 100 });
const st = (c, a, e, s) => ({
  SIP: { count: 1, total: s }, Expected: { count: 1, total: e },
  Anticipated: { count: 1, total: a }, Committed: { count: 1, total: c }, Canceled: { count: 0, total: 0 },
});
const snap = (id, asOf, kind = 'month_end', weights = W(), stages = st(1000000, 2000000, 3000000, 4000000), takenAt = asOf + 'T20:00:00Z') => ({
  id, asOf, kind, label: null, takenAt, takenBy: null, late: false, phasingRecorded: true,
  weights, deals: 4, total: 0, weighted: 0, stages,
});
const TODAY = { asOf: '2026-12-21', stages: st(1000000, 2000000, 3000000, 4000000), weights: W(), total: 10000000, weighted: 0, target: null };
const T = (id, amount, effectiveDate, status = 'past', reason = 'r', enteredAt = effectiveDate + 'T08:00:00Z') =>
  ({ id, amount, change: 0, effectiveDate, reason, enteredAt, enteredBy: null, status });
const build = (o = {}) => {
  const p = {
    year: 2026, currentYear: 2026, todayIso: '2026-12-21', snapshots: [], today: TODAY, targets: [],
    reading: 'total', mix: false, asOf: 'today', currencies: C, includeOnRequest: false, showLost: false, ...o,
  };
  return buildEvolutionChart({ ...p, series: buildEvolutionSeries(p) });
};
const months = (...d) => d.map((x, i) => snap('m' + i, x));

describe('months', () => {
  it('always has twelve bands on a constant step, January to December', () => {
    const m = build({ snapshots: [snap('a', '2026-10-31')] });
    expect(m.months).toHaveLength(12);
    expect(m.months.map(x => x.label)).toEqual(['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']);
    const steps = m.months.slice(1).map((x, i) => x.x - m.months[i].x);
    for (const s of steps) expect(s).toBeCloseTo(steps[0]);
    expect(steps[0]).toBeGreaterThan(0);
    for (const x of m.months) expect(x.hitW).toBeCloseTo(steps[0]);
  });
  it('an empty month has no segments and no value text', () => {
    const m = build({ snapshots: [snap('a', '2026-10-31')] });
    expect(m.months[0]).toMatchObject({ segments: [], valueText: '', source: null, id: null, selected: false, isToday: false });
    expect(m.months[9]).toMatchObject({ id: 'a', source: 'snapshot', dateText: 'Oct 31' });
  });
  it('Today sits in the month of today, with its own date text', () => {
    const m = build({ snapshots: [snap('a', '2026-10-31')] });
    expect(m.months[11]).toMatchObject({ isToday: true, id: 'today', source: 'today', dateText: 'Today · Dec 21', selected: true });
    expect(m.todayX).toBeCloseTo(m.box.left + (m.box.right - m.box.left));
    expect(build({ currentYear: 2027 }).todayX).toBeNull();
  });
  it('Total is the sum of the four stages, stacked Committed first from the bottom', () => {
    const c = build().months[11];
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
    expect(m.months[9].segments[3].value).toBe(200000);
    expect(m.months[10].segments[3].value).toBe(40000);
    expect(m.months[10].valueText).toBe(compact(1000000 + 1800000 + 2100000 + 40000));
  });
  it('selects the band of asOf and the on-request item of asOf', () => {
    const snaps = [snap('a', '2026-10-31'), snap('x', '2026-11-15', 'on_request')];
    expect(build({ snapshots: snaps, asOf: 'a' }).months.map(c => c.selected).indexOf(true)).toBe(9);
    expect(build({ snapshots: snaps, asOf: 'today' }).months[11].selected).toBe(true);
    const m = build({ snapshots: snaps, asOf: 'x', includeOnRequest: true });
    expect(m.months.some(c => c.selected)).toBe(false);
    expect(m.months[10].onRequest[0].selected).toBe(true);
    expect(build({ snapshots: snaps, asOf: 'a', includeOnRequest: true }).months[10].onRequest[0].selected).toBe(false);
  });
  it('words the aria-label with the four stages', () => {
    const m = build({ snapshots: [snap('a', '2026-10-31')], targets: [T('t', 12000000, '2026-01-01')] });
    expect(m.months[9].ariaLabel).toBe('October: Committed ' + money(1000000) + ', Anticipated ' + money(2000000)
      + ', Expected ' + money(3000000) + ', SIP ' + money(4000000) + ', Total ' + money(10000000)
      + ', target ' + money(12000000) + '. View this snapshot');
    expect(build().months[11].ariaLabel).toContain('December: Committed ');
    expect(build().months[11].ariaLabel).toContain(', target none. View today');
    expect(build({ reading: 'weighted' }).months[11].ariaLabel).toContain(', Weighted ');
    expect(m.months[0].ariaLabel).toBe('January: no data');
  });
});

describe('Mix', () => {
  it('fills every drawn column to the plot height and reads in percent, without target or markers', () => {
    const m = build({
      mix: true, reading: 'weighted', targets: [T('t', 12000000, '2026-01-01')],
      snapshots: [snap('a', '2026-10-31', 'month_end', W(5)), snap('b', '2026-11-30', 'month_end', W(1))],
    });
    for (const i of [9, 10, 11]) {
      const c = m.months[i];
      expect(c.segments.reduce((s, x) => s + x.height, 0)).toBeCloseTo(CHART_BOX.bottom - CHART_BOX.top);
      expect(c.segments[0].y + c.segments[0].height).toBeCloseTo(CHART_BOX.bottom);
      expect(c.valueText).toBe('100%');
    }
    expect(m.months[9].segments[0].shareText).toBe('20%'); // weighted 1.0M of 5.1M
    expect(m.months[0].segments).toEqual([]);
    expect(m.target).toBeNull();
    expect(m.weightMarkers).toEqual([]);
    expect(m.ticks.at(-1).label).toBe('100%');
  });
  it('a month whose total is 0 draws nothing in Mix', () => {
    const zero = snap('z', '2026-03-31', 'month_end', W(), st(0, 0, 0, 0));
    expect(build({ mix: true, snapshots: [zero] }).months[2].segments).toEqual([]);
  });
});

describe('on-request', () => {
  const x1 = snap('x1', '2026-11-15', 'on_request', W(), undefined, '2026-11-15T09:00:00Z');
  const x2 = snap('x2', '2026-11-15', 'on_request', W(), undefined, '2026-11-15T10:00:00Z');
  const x3 = snap('x3', '2026-11-28', 'on_request', W(), undefined, '2026-11-28T10:00:00Z');
  it('none unless asked for', () => {
    expect(build({ snapshots: [x1] }).months[10].onRequest).toEqual([]);
  });
  it('two on the same day sit side by side, ordered by takenAt, without overlap', () => {
    const m = build({ snapshots: [x2, x1], includeOnRequest: true });
    const [a, b] = m.months[10].onRequest;
    expect([a.id, b.id]).toEqual(['x1', 'x2']);
    expect(b.x).toBeGreaterThanOrEqual(a.x + a.width);
    expect(a.segments).toHaveLength(4);
    expect(a.title).toBe('Nov 15');
  });
  it('stands inside its month band, beside the month column and in the order of the days', () => {
    const m = build({ snapshots: [x3, x1], includeOnRequest: true });
    const band = m.months[10];
    const [a, c] = band.onRequest;
    expect(a.id).toBe('x1');
    for (const o of [a, c]) {
      expect(o.x).toBeGreaterThanOrEqual(band.x + band.width);   // never over the month column or its value label
      expect(o.x + o.width).toBeLessThanOrEqual(band.hitX + band.hitW + 1e-6);
    }
    expect(band.x).toBeGreaterThanOrEqual(band.hitX);
    expect(c.x).toBeGreaterThanOrEqual(a.x + a.width);
  });
  it('a month without on-request columns keeps its column centred in the band', () => {
    const m = build({ snapshots: [x1], includeOnRequest: true });
    const other = m.months.find(c => c.id && c.onRequest.length === 0);
    if (other) expect(other.x + other.width / 2).toBeCloseTo(other.hitX + other.hitW / 2);
  });
  it('carries the label in its title', () => {
    const lab = { ...x1, label: 'Board pack' };
    expect(build({ snapshots: [lab], includeOnRequest: true }).months[10].onRequest[0].title).toBe('Nov 15 · Board pack');
  });
});

describe('scale', () => {
  it('has round ticks (five steps for a 5-based max) and a max above the highest value and target', () => {
    const m = build({ snapshots: [snap('a', '2026-10-31')], targets: [T('t', 25000000, '2026-01-01')] });
    expect(m.ticks).toHaveLength(6);
    expect(m.ticks[0].label).toBe(compact(0));
    expect(m.ticks[1].label).toBe(compact(10000000));
    expect(m.ticks[5].label).toBe(compact(m.max));
    expect(m.max).toBeGreaterThanOrEqual(25000000 * 1.1);
    expect(m.max).toBe(50000000);
    const box = { top: 10, bottom: 110 };
    expect(scaleTicks({ mix: false, max: 1, box, compact }).map(t => t.label)).toEqual([compact(0)]);
    expect(scaleTicks({ mix: false, max: 1000000, box, compact }).map(t => t.label))
      .toEqual([0, 250000, 500000, 750000, 1000000].map(compact));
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
  it('an initial revision before the year gives a constant step on all twelve months and no diamond', () => {
    const t = build({ snapshots: snaps, targets: [T('t', 12000000, '2026-01-01')] }).target;
    expect(t.milestones).toEqual([]);
    expect(t.steps).toHaveLength(12);
    expect(new Set(t.steps.map(s => s.y)).size).toBe(1);
    expect(t.endLabel).toBe('Target ' + money(12000000));
    expect(t.scheduled).toBeNull();
  });
  it('a revision dated on a month end makes that month use the new amount, with a diamond in its band', () => {
    const m = build({ snapshots: snaps, targets: [T('a', 11000000, '2026-01-01'), T('b', 12000000, '2026-10-31')] });
    expect(m.months[9].ariaLabel).toContain('target ' + money(12000000));
    expect(m.months[8].ariaLabel).toContain('target ' + money(11000000));
    expect(m.target.milestones).toHaveLength(1);
    expect(m.target.milestones[0].label).toBe('Oct 31 · ' + compact(11000000) + ' → ' + compact(12000000));
    expect(m.target.milestones[0].title).toBe('r');
    const band = m.months[9];
    expect(m.target.milestones[0].x).toBeGreaterThanOrEqual(band.hitX);
    expect(m.target.milestones[0].x).toBeLessThanOrEqual(band.hitX + band.hitW);
  });
  it('two revisions in the same month give two diamonds', () => {
    const t = build({ snapshots: snaps, targets: [
      T('a', 11000000, '2026-01-01'), T('b', 12000000, '2026-10-05'), T('c', 13000000, '2026-10-20')] }).target;
    expect(t.milestones).toHaveLength(2);
    expect(t.milestones[0].x).not.toBe(t.milestones[1].x);
  });
  it('a scheduled revision inside the year sits on its month band, with no extra slot and no old solid step from it on', () => {
    const base = build({ snapshots: snaps, targets: [T('a', 10000000, '2026-01-01')] });
    const m = build({ snapshots: snaps, targets: [
      T('a', 10000000, '2026-01-01', 'inForce'), T('s', 12000000, '2026-09-01', 'scheduled')] });
    const s = m.target.scheduled;
    const sep = m.months[8];
    expect(s.label).toBe('Scheduled · Sep 1 · ' + compact(10000000) + ' → ' + compact(12000000));
    expect(s.x).toBeGreaterThanOrEqual(sep.hitX);
    expect(s.x).toBeLessThanOrEqual(sep.hitX + sep.hitW);
    expect(s.x1).toBeCloseTo(sep.hitX);
    expect(s.x2).toBeCloseTo(m.box.right);
    expect(s.y).toBeCloseTo(m.box.bottom - 12000000 * (m.box.bottom - m.box.top) / m.max);
    expect(m.months[11].x).toBeCloseTo(base.months[11].x);
    expect(m.target.steps.every(st => st.x2 <= sep.hitX + 1e-9)).toBe(true);
    expect(m.target.steps).toHaveLength(8);
    expect(m.max).toBeGreaterThanOrEqual(12000000);
  });
  it('anchors the scheduled label to the right in the first half of the year, to the left in the second, and after December', () => {
    const at = (date) => build({ snapshots: snaps, targets: [
      T('a', 10000000, '2026-01-01', 'inForce'), T('s', 12000000, date, 'scheduled')] }).target.scheduled;
    const jan = at('2026-01-15');
    expect(jan.anchor).toBe('start');
    expect(jan.labelX).toBeCloseTo(jan.x - 10);
    expect(at('2026-06-15').anchor).toBe('start');
    const jul = at('2026-07-01');
    expect(jul.anchor).toBe('end');
    expect(jul.labelX).toBeCloseTo(jul.x + 10);
    const after = at('2027-01-01');
    expect(after.anchor).toBe('end');
    expect(after.labelX).toBeCloseTo(after.x + 10);
  });
  it('keeps the visible end label inside the right margin, scheduled or not, wide or compact', () => {
    const plainT = [T('a', 10000000, '2026-01-01', 'inForce')];
    const schedT = [...plainT, T('s', 12000000, '2026-09-01', 'scheduled')];
    for (const width of [1000, 400]) {
      for (const targets of [plainT, schedT]) {
        const m = build({ snapshots: snaps, targets, width });
        const margin = m.box.width - m.box.right - 8;
        for (const l of [m.target.endLabel, m.target.endSub].filter(Boolean)) expect(l.length * 5.8).toBeLessThanOrEqual(margin);   // 10.5px bold, about 5.8 per character
      }
    }
  });
  it('keeps the in-force end label when the scheduled revision is dated in Today\'s December (no dashed stretch)', () => {
    const m = build({ snapshots: snaps, targets: [
      T('a', 10000000, '2026-01-01', 'inForce'), T('s', 12000000, '2026-12-28', 'scheduled')] });
    expect(m.target.scheduled.x2).toBeLessThanOrEqual(m.target.scheduled.x1 + 1e-9);
    expect(m.target.endLabel).toBe('Target ' + money(10000000));
    expect(m.target.endSub).toBeNull();
    expect(m.target.endTitle).toBeNull();
    expect(m.target.endY).toBeCloseTo(m.box.bottom - 10000000 * (m.box.bottom - m.box.top) / m.max);
  });
  it('names the line that reaches the right margin when a scheduled revision sits inside the year', () => {
    const at = (amount, date, extra = {}) => build({ snapshots: snaps, ...extra, targets: [
      T('a', 10000000, '2026-01-01', 'inForce'), T('s', amount, date, 'scheduled')] });
    for (const [amount, date, day] of [[12000000, '2026-09-01', 'Sep 1'], [9000000, '2026-03-01', 'Mar 1'], [12000000, '2026-01-15', 'Jan 15']]) {
      const m = at(amount, date);
      expect(m.target.endX).toBeCloseTo(m.box.right);
      expect(m.target.endY).toBeCloseTo(m.target.scheduled.y);
      expect(m.target.endLabel).toBe('Target ' + money(amount));
      expect(m.target.endSub).toBe('from ' + day);
      expect(m.target.endTitle).toBe('Target ' + money(amount) + ' from ' + day);
    }
    const compactEnd = at(12000000, '2026-09-01', { width: 400 }).target;
    expect(compactEnd.endLabel).toBe(compact(12000000));
    expect(compactEnd.endSub).toBeNull();
    expect(compactEnd.endTitle).toBe('Target ' + money(12000000) + ' from Sep 1');
    const plain = build({ snapshots: snaps, targets: [T('a', 10000000, '2026-01-01', 'inForce')] });
    expect(plain.target.endX).toBeCloseTo(plain.box.right);
    expect(plain.target.endLabel).toBe('Target ' + money(10000000));
    const after = build({ snapshots: snaps, targets: [T('a', 10000000, '2026-01-01', 'inForce'), T('s', 12000000, '2027-01-01', 'scheduled')] });
    expect(after.target.endX).toBeCloseTo(after.box.right);
    expect(after.target.endLabel).toBe('Target ' + money(10000000));
  });
  it('keeps the in-force step of Today\'s band when the scheduled revision is dated in Today\'s month', () => {
    const m = build({ snapshots: snaps, targets: [
      T('a', 10000000, '2026-01-01', 'inForce'), T('s', 12000000, '2026-12-28', 'scheduled')] });
    expect(m.months[11].isToday).toBe(true);
    expect(m.target.steps).toHaveLength(12);
    expect(m.months[11].ariaLabel).toContain('target ' + money(10000000));
    const s = m.target.scheduled;
    expect(s.x).toBeGreaterThanOrEqual(m.months[11].hitX);
    expect(s.x).toBeLessThanOrEqual(m.months[11].hitX + m.months[11].hitW);
    expect(s.x1).toBeCloseTo(m.box.right);
  });
  it('a scheduled revision adds a slot after December', () => {
    const base = build({ snapshots: snaps, targets: [T('a', 12000000, '2026-01-01')] });
    const m = build({ snapshots: snaps, targets: [
      T('s2', 13000000, '2027-03-01', 'scheduled'), T('s1', 12500000, '2027-01-01', 'scheduled'), T('a', 12000000, '2026-01-01', 'inForce')] });
    const s = m.target.scheduled;
    expect(s.label).toBe('Scheduled · Jan 1 · ' + compact(12000000) + ' → ' + compact(12500000));
    expect(s.dateText).toBe('Jan 1');
    expect(s.x1).toBeCloseTo(m.box.left + 12 * (m.months[1].x - m.months[0].x));
    expect(s.x).toBeGreaterThan(s.x1);
    expect(m.months[11].x).toBeLessThan(base.months[11].x);
    expect(m.target.endLabel).toBe('Target ' + money(12000000));
  });
});

describe('weightMarkers', () => {
  const snaps = [snap('a', '2026-10-31', 'month_end', W(5)), snap('b', '2026-11-30', 'month_end', W(1))];
  it('is empty in Total', () => {
    expect(build({ snapshots: snaps }).weightMarkers).toEqual([]);
  });
  it('has one marker between the two bands with different weights in Weighted', () => {
    const m = build({ snapshots: snaps, reading: 'weighted', today: { ...TODAY, weights: W(1) } });
    expect(m.weightMarkers).toHaveLength(1);
    const other = build({ snapshots: snaps, reading: 'weighted' });
    expect(other.weightMarkers).toHaveLength(2);
    expect(m.weightMarkers[0].title).toBe('Weights changed: 5 · 70 · 90 · 100 → 1 · 70 · 90 · 100');
    const [a, b] = [m.months[9], m.months[10]];
    expect(m.weightMarkers[0].x).toBeCloseTo((a.x + a.width / 2 + b.x + b.width / 2) / 2);
  });
});

describe('box and width', () => {
  it('caps a column at 56 units and keeps the hit area at the whole band', () => {
    const m = build({ width: 2400 });
    const c = m.months[0];
    expect(c.width).toBe(56);
    expect(c.hitX + c.hitW / 2).toBeCloseTo(c.x + c.width / 2);
  });
  it('a measured width gives a 1:1 box, compact under 700', () => {
    const wide = build({ width: 1100 });
    expect(wide.box).toMatchObject({ width: 1100, height: 300, left: 64, right: 980 });
    expect(wide.months[11].dateText).toBe('Today · Dec 21');
    const m = build({ width: 340, snapshots: [snap('a', '2026-10-31')], targets: [T('t', 5000000, '2026-01-01')] });
    expect(m.box).toMatchObject({ width: 340, height: 230, left: 40, right: 284 });
    expect(m.months[11].dateText).toBe('Today');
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

describe('Baseline column of an upcoming year', () => {
  const UP = { year: 2027, currentYear: 2026, todayIso: '2026-12-22', upcoming: true, today: { ...TODAY, asOf: '2026-12-22' } };
  const upBuild = (o = {}) => build({ ...UP, ...o });
  it('is the first of thirteen bands, as wide as a month, with the separator before January', () => {
    const m = upBuild({ width: 900 });
    expect(m.months).toHaveLength(13);
    expect(m.months[0]).toMatchObject({ id: 'today', kind: 'baseline', month: 0, source: 'today', label: 'Baseline', sub: 'Dec 22', dateText: 'Dec 22', isToday: false, selected: true });
    expect(m.months[0].hitW).toBeCloseTo(m.months[1].hitW);
    expect(m.months[0].width).toBeCloseTo(m.months[1].width);
    expect(m.months[1].label).toBe('Jan');
    expect(m.separatorX).toBeCloseTo(m.months[1].hitX);
    expect(m.todayX).toBeNull();
    expect(m.months[0].segments.length).toBe(4);
    expect(m.months[0].ariaLabel).toContain('View today');
  });
  it('is not selected when As of is a snapshot, and the scale holds its total', () => {
    const m = upBuild({ asOf: 'x' });
    expect(m.months[0].selected).toBe(false);
    expect(m.max).toBeGreaterThanOrEqual(10000000);
  });
  it('draws target steps from the January band on', () => {
    const m = upBuild({ targets: [T('t1', 12000000, '2026-01-01')], width: 900 });
    expect(m.target.steps).toHaveLength(12);
    expect(m.target.steps[0].x1).toBeCloseTo(m.months[1].hitX);
  });
  it('a target whose only revision is scheduled for January 1 starts dashed at the January band, with no solid step', () => {
    const m = upBuild({ targets: [T('s', 12000000, '2027-01-01', 'scheduled')], width: 900 });
    expect(m.target.steps).toHaveLength(0);
    expect(m.target.scheduled.x1).toBeCloseTo(m.months[1].hitX);
    expect(m.target.steps.some(st => st.x1 < m.months[1].hitX)).toBe(false);
    expect(m.target.endLabel).toBe('Target ' + money(12000000));
  });
  it('is identical to the output without the field when there is no Baseline', () => {
    const p = { year: 2026, currentYear: 2026, todayIso: '2026-12-21', snapshots: [snap('a', '2026-10-31')], today: TODAY, targets: [T('t1', 12000000, '2026-01-01')], reading: 'total', mix: false, asOf: 'today', currencies: C, includeOnRequest: false, showLost: false, width: 900 };
    const s = buildEvolutionSeries(p);
    expect(s.baseline).toBeNull();
    const { baseline, ...without } = s;
    expect(buildEvolutionChart({ ...p, series: s })).toEqual({ ...buildEvolutionChart({ ...p, series: without }) });
    expect(buildEvolutionChart({ ...p, series: s }).separatorX).toBeNull();
  });
});
