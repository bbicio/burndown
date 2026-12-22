import { describe, it, expect } from 'vitest';
import { buildEvolutionSeries, columnDetail } from './pipeline-evolution-series.js';

const C = [{ code: 'EUR', symbol: '€', locale: 'it-IT' }];
const W = (sip = 5) => ({ sip, expected: 70, anticipated: 90, committed: 100 });
const st = (c, a, e, s, x = 0) => ({
  SIP: { count: 1, total: s }, Expected: { count: 1, total: e },
  Anticipated: { count: 1, total: a }, Committed: { count: 1, total: c }, Canceled: { count: 0, total: x },
});
const snap = (id, asOf, kind = 'month_end', o = {}) => ({
  id, asOf, kind, label: null, takenAt: asOf + 'T20:00:00Z', weights: W(), total: 0, weighted: 0,
  stages: st(1000, 2000, 3000, 4000), ...o,
});
const TODAY = { asOf: '2027-05-14', stages: st(100, 200, 300, 400), weights: W(), total: 1000, weighted: 0 };
const T = (amount, effectiveDate, status = 'past', enteredAt = effectiveDate + 'T08:00:00Z') =>
  ({ amount, effectiveDate, enteredAt, status, reason: 'r' });
const build = (o = {}) => buildEvolutionSeries({
  year: 2027, currentYear: 2027, todayIso: '2027-05-14', snapshots: [], today: TODAY, targets: [],
  reading: 'total', includeOnRequest: false, showLost: false, ...o,
});

describe('buildEvolutionSeries', () => {
  it('always has twelve months, even with no snapshot', () => {
    const s = build({ year: 2028 });
    expect(s.months).toHaveLength(12);
    expect(s.months.map(m => m.label)[0]).toBe('Jan');
    expect(s.months[11].label).toBe('Dec');
    expect(s.hasData).toBe(false);
    expect(s.isCurrentYear).toBe(false);
  });

  it('ignores a month_end of another year and never reads an on_request as a snapshot', () => {
    const s = build({ snapshots: [snap('a', '2026-12-31'), snap('b', '2027-03-15', 'on_request')] });
    expect(s.months.every(m => m.source !== 'snapshot')).toBe(true);
    expect(s.months[11].source).toBe(null);
  });

  it('puts Today in the current month only while it has no snapshot', () => {
    expect(build().months[4].source).toBe('today');
    expect(build().months[4].snapshotId).toBe('today');
    const s = build({ snapshots: [snap('m5', '2027-05-31')] });
    expect(s.months[4].source).toBe('snapshot');
    expect(s.months[4].snapshotId).toBe('m5');
    expect(build({ year: 2026 }).months.some(m => m.source === 'today')).toBe(false);
  });

  it('on 1 January the year pipeline shows Today in January and no month of the previous year', () => {
    const s = build({ todayIso: '2027-01-01', snapshots: [snap('d', '2026-12-31')] });
    expect(s.months[0].source).toBe('today');
    expect(s.months.filter(m => m.source).length).toBe(1);
  });

  it('assigns a month_end to the month of its asOf, not of takenAt', () => {
    const s = build({ snapshots: [snap('m3', '2027-03-31', 'month_end', { takenAt: '2027-04-03T05:00:00Z' })] });
    expect(s.months[2].snapshotId).toBe('m3');
    expect(s.months[3].source).toBe(null);
  });

  it('carries the takenAt of the month_end snapshot, null for an empty month and for Today', () => {
    const s = build({ snapshots: [snap('m3', '2027-03-31', 'month_end', { takenAt: '2027-04-03T05:00:00Z' })] });
    expect(s.months[2].takenAt).toBe('2027-04-03T05:00:00Z');
    expect(s.months[3].takenAt).toBeNull();
    expect(s.months[4].source).toBe('today');
    expect(s.months[4].takenAt).toBeNull();
  });

  it('orders the stages Committed, Anticipated, Expected, SIP with shares summing to 1', () => {
    const m = build({ snapshots: [snap('m3', '2027-03-31')] }).months[2];
    expect(m.stages.map(x => x.stage)).toEqual(['Committed', 'Anticipated', 'Expected', 'SIP']);
    expect(m.total).toBe(10000);
    expect(m.stages.reduce((a, x) => a + x.share, 0)).toBeCloseTo(1, 3);
  });

  it('weights each month with its own snapshot weights', () => {
    const s = build({
      reading: 'weighted',
      snapshots: [snap('m1', '2027-01-31', 'month_end', { weights: W(5) }), snap('m2', '2027-02-28', 'month_end', { weights: W(1) })],
    });
    expect(s.months[0].stages[3].amount).toBe(200);
    expect(s.months[1].stages[3].amount).toBe(40);
    expect(s.months[0].weights.sip).toBe(5);
    expect(s.months[1].weights.sip).toBe(1);
    expect(s.months[0].total).toBe(5100);
    expect(s.months[0].stages.reduce((a, x) => a + x.share, 0)).toBeCloseTo(1, 3);
  });

  it('gives a null share on a zero total, and a zero lost amount', () => {
    const s = build({ showLost: true, snapshots: [snap('m1', '2027-01-31', 'month_end', { stages: st(0, 0, 0, 0) })] });
    expect(s.months[0].total).toBe(0);
    expect(s.months[0].stages.every(x => x.share === null)).toBe(true);
    expect(s.months[0].lost.amount).toBe(0);
  });

  it('computes Lost unweighted, as a share of total plus lost', () => {
    const s = build({ reading: 'weighted', showLost: true, snapshots: [snap('m1', '2027-01-31', 'month_end', { stages: st(100, 0, 0, 0, 100) })] });
    expect(s.months[0].lost.amount).toBe(100);
    expect(s.months[0].lost.share).toBeCloseTo(0.5, 5);
    expect(build({ snapshots: [snap('m1', '2027-01-31')] }).months[0].lost).toBe(null);
  });

  it('collects on-request snapshots per month ordered by takenAt, only when asked', () => {
    const snaps = [
      snap('r2', '2027-05-12', 'on_request', { takenAt: '2027-05-12T15:00:00Z', label: 'second' }),
      snap('r1', '2027-05-12', 'on_request', { takenAt: '2027-05-12T09:00:00Z', label: 'first' }),
      snap('r3', '2027-06-02', 'on_request', { label: 'june' }),
    ];
    const s = build({ includeOnRequest: true, snapshots: snaps });
    expect(s.months[4].onRequest.map(x => x.id)).toEqual(['r1', 'r2']);
    expect(s.months[5].onRequest.map(x => x.id)).toEqual(['r3']);
    expect(s.months[4].onRequest[0].label).toBe('first');
    expect(build({ snapshots: snaps }).months[4].onRequest).toEqual([]);
  });

  it('uses the target in force at month end', () => {
    const s = build({ targets: [T(500, '2027-04-15', 'past'), T(300, '2026-01-01', 'past')] });
    expect(s.months[2].target).toBe(300);
    expect(s.months[3].target).toBe(500);
    expect(build().months[0].target).toBe(null);
  });

  it('ignores a scheduled revision', () => {
    expect(build({ targets: [T(300, '2026-01-01'), T(900, '2027-02-01', 'scheduled')] }).months[5].target).toBe(300);
  });
});

describe('buildEvolutionSeries — Baseline of an upcoming year', () => {
  const up = (o = {}) => build({ year: 2027, currentYear: 2026, todayIso: '2026-12-22', upcoming: true, today: { ...TODAY, asOf: '2026-12-22' }, ...o });

  it('has a Baseline from the live reading and twelve empty months', () => {
    const s = up();
    expect(s.baseline).toMatchObject({
      kind: 'baseline', label: 'Baseline', source: 'today', snapshotId: 'today', asOf: '2026-12-22',
      total: 1000, lost: null, target: null, onRequest: [], weights: W(),
    });
    expect(s.baseline.stages.map(x => x.amount)).toEqual([100, 200, 300, 400]);
    expect(s.months).toHaveLength(12);
    expect(s.months.every(m => m.source === null)).toBe(true);
  });

  it('reads Weighted and Lost like a month with data', () => {
    const s = up({ reading: 'weighted', showLost: true, today: { ...TODAY, stages: st(100, 200, 300, 400, 50) } });
    expect(s.baseline.stages.map(x => x.amount)).toEqual([100, 180, 210, 20]);
    expect(s.baseline.total).toBe(510);
    expect(s.baseline.stages[0].share).toBeCloseTo(100 / 510);
    expect(s.baseline.lost.amount).toBe(50);
  });

  it('has no Baseline when not upcoming and leaves the rest identical', () => {
    const without = build({ year: 2028 });
    const off = build({ year: 2028, upcoming: false });
    expect(off.baseline).toBe(null);
    expect(off).toEqual(without);
    expect(without.baseline).toBe(null);
    expect(without.months).toEqual(off.months);
  });

  it('titles the Baseline in columnDetail and keeps Today', () => {
    const d = columnDetail(up().baseline, { reading: 'total', mix: false, currencies: C });
    expect(d.title).toBe('Baseline · Dec 22');
    expect(d.targetText).toBe('No target');
    expect(columnDetail(build().months[4], { reading: 'total', currencies: C }).title).toBe('Today · May 14');
  });
});

describe('columnDetail', () => {
  const opts = (o = {}) => ({ reading: 'total', mix: false, currencies: C, ...o });
  const month = (o = {}, r = 'total', targets = [T(20000, '2026-01-01')]) =>
    build({ reading: r, targets, snapshots: [snap('m3', '2027-03-31', 'month_end', o)] }).months[2];

  it('words amounts, shares and the gap to target', () => {
    const d = columnDetail(month(), opts());
    expect(d.title).toBe('Mar 31, 2027');
    expect(d.rows.map(r => r.stage)).toEqual(['Committed', 'Anticipated', 'Expected', 'SIP']);
    expect(d.rows[0].shareText).toBe('10%');
    expect(d.rows[0].weightText).toBe('');
    expect(d.totalText).toContain('10.000');
    expect(d.targetText).toContain('20.000');
    expect(d.gapText).toContain('10.000');
  });

  it('shows the weight only in Weighted', () => {
    const d = columnDetail(month({}, 'weighted'), opts({ reading: 'weighted' }));
    expect(d.rows[3].weightText).toBe('5%');
    expect(d.rows[0].weightText).toBe('100%');
  });

  it('says Over target and No target', () => {
    expect(columnDetail(month({}, 'total', [T(5000, '2026-01-01')]), opts()).gapText).toBe('Over target');
    const d = columnDetail(month({}, 'total', []), opts());
    expect(d.targetText).toBe('No target');
    expect(d.gapText).toBe('');
  });

  it('titles Today and an on-request item', () => {
    expect(columnDetail(build().months[4], opts()).title).toBe('Today · May 14');
    const r = build({ includeOnRequest: true, snapshots: [snap('r1', '2027-05-12', 'on_request', { label: 'Board pack' })] }).months[4].onRequest[0];
    expect(columnDetail(r, opts()).title).toBe('May 12, 2027 · Board pack');
  });
});
