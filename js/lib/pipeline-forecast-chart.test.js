import { describe, it, expect } from 'vitest';
import { buildForecastChart, buildSoldPlannedChart, forecastBox } from './pipeline-forecast-chart.js';
import { formatMoney, formatMoneyCompact } from './money.js';

const C = [{ code: 'EUR', symbol: '€', locale: 'it-IT' }];
const compact = (n) => formatMoneyCompact(n, 'EUR', C);
const MONTHS = Array.from({ length: 12 }, (_, i) => '2027-' + String(i + 1).padStart(2, '0'));
const pts = (vals) => MONTHS.map((month, i) => ({ month, amountEur: vals[i] }));
const flat = (v) => pts(Array(12).fill(v));
const ramp = (top) => pts(MONTHS.map((_, i) => (top * (i + 1)) / 12));
const series = (over = {}) => ({
  months: MONTHS,
  main: { label: 'As of Mar 15', closedUntil: '2027-02', points: ramp(1000000) },
  lines: [
    { id: 's1', label: 'As of Dec 31', points: ramp(900000) },
    { id: 's2', label: 'As of Jan 31', points: ramp(950000) },
  ],
  ...over,
});
const build = (s = series(), o = {}) => buildForecastChart({ series: s, width: 1000, height: 170, currencies: C, ...o });
const nums = (d) => (d.match(/-?\d+(?:\.\d+)?/g) || []).map(Number);

describe('buildForecastChart axes', () => {
  it('has twelve month ticks, January to December, left to right', () => {
    const c = build();
    expect(c.xTicks.map(t => t.label)).toEqual(['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']);
    const xs = c.xTicks.map(t => t.x);
    expect([...xs].sort((a, b) => a - b)).toEqual(xs);
    expect(new Set(xs).size).toBe(12);
  });

  it('has Y ticks on zero and on the rounded maximum, in compact EUR', () => {
    const c = build();
    const labels = c.yTicks.map(t => t.label);
    expect(labels[0]).toBe(compact(0));
    // the peak is 1 M, so the scale is niceMax(1.1 M) = 2 M
    expect(labels[labels.length - 1]).toBe(compact(2000000));
    expect(c.yTicks[0].y).toBeGreaterThan(c.yTicks[labels.length - 1].y);
  });
});

describe('buildForecastChart lines', () => {
  it('draws one dashed path per snapshot and the As of line apart', () => {
    const c = build();
    const snaps = c.lines.filter(l => l.kind === 'snapshot');
    expect(snaps.map(l => l.id)).toEqual(['s1', 's2']);
    expect(snaps.every(l => l.dashed === true && l.path.startsWith('M'))).toBe(true);
    expect(snaps.map(l => l.label)).toEqual(['As of Dec 31', 'As of Jan 31']);
    const mains = c.lines.filter(l => l.kind === 'main');
    expect(mains).toHaveLength(1);
    expect(mains[0].label).toBe('As of Mar 15');
  });

  it('splits the As of line into a solid part up to closedUntil and a dashed part after (Review Focus 4)', () => {
    const c = build();
    expect(nums(c.mainSolidPath)).toHaveLength(2 * 2);       // January and February
    expect(nums(c.mainDashedPath)).toHaveLength(2 * 11);     // February (the join) to December
    expect(nums(c.mainDashedPath).slice(0, 2)).toEqual(nums(c.mainSolidPath).slice(-2));
    expect(c.note).toBeNull();
    expect(c.lines.find(l => l.kind === 'main').dashed).toBe(false);
  });

  it('draws the whole As of line dashed and says so when no month has closed (Review Focus 4)', () => {
    const c = build(series({ main: { label: 'As of Dec 29', closedUntil: null, points: ramp(1000000) } }));
    expect(c.mainSolidPath).toBe('');
    expect(nums(c.mainDashedPath)).toHaveLength(2 * 12);
    expect(c.lines.find(l => l.kind === 'main').dashed).toBe(true);
    expect(c.note).toBe('No 2027 month has passed yet, so every line is a forecast. Past months will be drawn in solid ink from January.');
  });

  it('gives the As of swatch the dashed state of the line', () => {
    const open = build(series({ main: { label: 'As of Dec 29', closedUntil: null, points: ramp(1000000) } }));
    expect(open.months[0].rows[0].swatch).toBe('pr-ph-fc-line is-main is-dashed');
    const closed = build(series());
    expect(closed.months[0].rows[0].swatch).toBe('pr-ph-fc-line is-main');
  });

  it('has no dashed tail when every month is closed', () => {
    const c = build(series({ main: { label: 'As of Jan 5', closedUntil: '2027-12', points: ramp(1000000) } }));
    expect(nums(c.mainSolidPath)).toHaveLength(2 * 12);
    expect(c.mainDashedPath).toBe('');
  });

  it('draws only the As of line without snapshots', () => {
    const c = build(series({ lines: [] }));
    expect(c.lines).toHaveLength(1);
    expect(c.lines[0].kind).toBe('main');
    expect(c.points).toHaveLength(12);
  });

  it('shades the snapshot lines from the lightest (oldest) to the darkest', () => {
    const many = series({ lines: ['a', 'b', 'c', 'd', 'e'].map((id, i) => ({ id, label: 'As of ' + id, points: flat(i + 1) })) });
    const shades = build(many).lines.filter(l => l.kind === 'snapshot').map(l => l.shade);
    expect([...shades].sort((a, b) => a - b)).toEqual(shades);
    expect(shades[0]).toBe(0);
    expect(shades[shades.length - 1]).toBe(2);
  });

  it('puts a higher amount higher on the chart (smaller y)', () => {
    const c = build(series({ lines: [{ id: 's1', label: 'As of Dec 31', points: pts([0, 500000, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]) }] }));
    const p = c.points.filter(x => x.lineId === 's1');
    expect(p[1].y).toBeLessThan(p[0].y);
    expect(p[0].y).toBe(c.yTicks[0].y);
  });
});

describe('buildForecastChart points', () => {
  it('titles a point with the reading date, the month and the formatted amount', () => {
    const c = build(series({ lines: [{ id: 's1', label: 'As of Dec 31', points: flat(1234567) }] }));
    const p = c.points.find(x => x.lineId === 's1');
    expect(p.title).toBe('As of Dec 31 · Jan 2027 · ' + formatMoney(1234567, 'EUR', C, { rounded: true }));
    expect(c.points.filter(x => x.lineId === 'main')[2].title).toContain('Mar 2027');
    expect(c.points.filter(x => x.lineId === 'main')[2].title).toContain('As of Mar 15');
  });

  it('has a point per line and month', () => {
    expect(build().points).toHaveLength(3 * 12);
  });
});

describe('buildForecastChart months (the HTML tooltip)', () => {
  const c = build(series({ lines: [{ id: 's1', label: 'As of Dec 31', points: flat(1234567) }] }));

  it('has one hover band per month inside the plot box', () => {
    expect(c.months).toHaveLength(12);
    expect(c.months[0].month).toBe('2027-01');
    expect(c.months[0].x).toBe(c.box.left);
    expect(c.months[11].x + c.months[11].w).toBeCloseTo(c.box.right, 0);
  });

  it('heads the month and lists the As of line first, then the snapshots, each with its amount and swatch', () => {
    const m = c.months[2];
    expect(m.heading).toBe('Mar 2027');
    expect(m.rows.map((r) => r.label)).toEqual(['As of Mar 15', 'As of Dec 31']);
    expect(m.rows[0].amountText).toBe(formatMoney(c.points.filter((p) => p.lineId === 'main')[2].amountEur, 'EUR', C, { rounded: true }));
    expect(m.rows[1].amountText).toBe(formatMoney(1234567, 'EUR', C, { rounded: true }));
    expect(m.rows[0].swatch).toBe('pr-ph-fc-line is-main');
    expect(m.rows[1].swatch).toMatch(/^pr-ph-fc-line is-shade-\d is-dashed$/);
  });

  it('writes an aria-label with the month and every line', () => {
    expect(c.months[2].ariaLabel).toBe('Mar 2027 · As of Mar 15 ' + c.months[2].rows[0].amountText + ' · As of Dec 31 ' + formatMoney(1234567, 'EUR', C, { rounded: true }));
  });
});

describe('buildForecastChart box', () => {
  it.each([320, 1200])('keeps every coordinate inside the box at width %i', (width) => {
    const c = build(series(), { width, height: 170 });
    expect(c.width).toBe(width);
    expect(c.height).toBe(170);
    const inside = (x, y) => x >= 0 && x <= width && y >= 0 && y <= 170;
    for (const p of c.points) expect(inside(p.x, p.y)).toBe(true);
    for (const t of c.xTicks) expect(inside(t.x, 160)).toBe(true);
    for (const t of c.yTicks) expect(inside(c.box.left, t.y)).toBe(true);
    for (const l of c.lines) {
      const n = nums(l.path);
      for (let i = 0; i < n.length; i += 2) expect(inside(n[i], n[i + 1])).toBe(true);
    }
    expect(c.box.left).toBeGreaterThan(0);
    expect(c.box.right).toBeLessThan(width);
  });

  it('is lower on a tablet height and scales with the width', () => {
    expect(forecastBox(1000, 130).bottom).toBeLessThan(forecastBox(1000, 170).bottom);
    expect(forecastBox(0, 0).width).toBeGreaterThan(0);
    const narrow = build(series(), { width: 320 });
    const wide = build(series(), { width: 1200 });
    expect(narrow.xTicks[11].x).toBeLessThan(wide.xTicks[11].x);
  });

  it('copes with an all-zero series', () => {
    const c = build(series({ lines: [], main: { label: 'As of Dec 29', closedUntil: null, points: flat(0) } }));
    expect(c.yTicks.length).toBeGreaterThan(0);
    for (const p of c.points) expect(Number.isFinite(p.y)).toBe(true);
  });
});

describe('buildSoldPlannedChart', () => {
  const money = (n) => formatMoney(n, 'EUR', C, { rounded: true });
  const mk = (proposalsMonthly, projectsMonthly, mode = 'cumulative') => {
    let ap = 0;
    let aj = 0;
    return {
      months: MONTHS.map((month, i) => {
        const pm = proposalsMonthly[i];
        const jm = projectsMonthly[i];
        ap += pm;
        aj += jm;
        const proposals = mode === 'monthly' ? pm : ap;
        const projects = mode === 'monthly' ? jm : aj;
        return { month, proposals, projects, proposalsMonth: pm, projectsMonth: jm, difference: projects - proposals };
      }),
      totals: { proposals: ap, projects: aj, difference: aj - ap },
    };
  };
  const z = Array(12).fill(0);
  const sold = (s, o = {}) => buildSoldPlannedChart({ series: s, width: 1000, height: 170, currencies: C, asOfMonth: '2027-03', ...o });

  it('scales Y on the larger of the two series and draws two paths', () => {
    const c = sold(mk([100000, 0, ...z.slice(2)], [0, 0, 900000, ...z.slice(3)]));
    expect(c.yTicks[c.yTicks.length - 1].label).toBe(compact(1000000));
    expect(c.yTicks[0].label).toBe(compact(0));
    expect(c.lines.map((l) => l.key)).toEqual(['proposals', 'projects']);
    for (const l of c.lines) expect(nums(l.d)).toHaveLength(2 * 12);
    expect(c.lines[0].d.startsWith('M')).toBe(true);
  });

  it('marks the months before asOfMonth as past', () => {
    const c = sold(mk(z, z));
    expect(c.months.map((m) => m.past)).toEqual([true, true, false, false, false, false, false, false, false, false, false, false]);
    expect(c.months).toHaveLength(12);
    expect(sold(mk(z, z), { asOfMonth: null }).months.every((m) => !m.past)).toBe(true);
  });

  it('writes the aria-label with the month and the cumulative value in Cumulative', () => {
    const c = sold(mk([10, 20, ...z.slice(2)], [5, 0, ...z.slice(2)]));
    const feb = c.months[1];
    expect(feb.ariaLabel).toBe('Feb 2027 · Proposals ' + money(20) + ' (cumulative ' + money(30) + ') · Projects ' + money(0) + ' (cumulative ' + money(5) + ') · Difference ' + money(-20) + ' (cumulative ' + money(-25) + ')');
    expect(feb.title).toBe(feb.ariaLabel);
  });

  it('carries the heading and one row per series for the HTML tooltip', () => {
    const cum = sold(mk([10, 20, ...z.slice(2)], [5, 0, ...z.slice(2)])).months[1];
    expect(cum.heading).toBe('Feb 2027');
    expect(cum.rows.map((r) => r.key)).toEqual(['proposals', 'projects', 'difference']);
    expect(cum.rows.map((r) => r.label)).toEqual(['Proposals', 'Projects', 'Difference']);
    expect(cum.rows[0]).toEqual({ key: 'proposals', label: 'Proposals', swatch: 'pr-svp-line is-proposals', monthText: money(20), cumulativeText: money(30) });
    expect(cum.rows[2]).toEqual({ key: 'difference', label: 'Difference', swatch: '', monthText: money(-20), cumulativeText: money(-25) });
    const mon = sold(mk([10, 20, ...z.slice(2)], [5, 0, ...z.slice(2)], 'monthly')).months[1];
    expect(mon.rows.every((r) => r.cumulativeText === null)).toBe(true);
    expect(mon.rows[1].monthText).toBe(money(0));
  });

  it('writes the month value only in Monthly', () => {
    const c = sold(mk([10, 20, ...z.slice(2)], [5, 0, ...z.slice(2)], 'monthly'));
    expect(c.months[1].ariaLabel).toBe('Feb 2027 · Proposals ' + money(20) + ' · Projects ' + money(0) + ' · Difference ' + money(-20));
  });

  it('an explicit mode wins over the inference from the series', () => {
    // an all-zero series cannot tell Cumulative from Monthly: the page passes its mode
    const zero = mk(z, z);
    expect(sold(zero).months[0].ariaLabel).not.toContain('cumulative');
    expect(sold(zero, { mode: 'cumulative' }).months[0].ariaLabel).toContain('(cumulative ' + money(0) + ')');
    const cum = mk([10, 20, ...z.slice(2)], [5, 0, ...z.slice(2)]);
    expect(sold(cum, { mode: 'monthly' }).months[1].ariaLabel).toBe('Feb 2027 · Proposals ' + money(20) + ' · Projects ' + money(0) + ' · Difference ' + money(-20));
    expect(sold(cum, { mode: 'cumulative' }).months[1].ariaLabel).toBe(sold(cum).months[1].ariaLabel);
  });

  it('shares the box and margins of the Forecast and stays inside it under 480px', () => {
    const c = sold(mk(Array(12).fill(1000), Array(12).fill(2000)), { width: 320 });
    expect(c.box).toEqual(forecastBox(320, 170));
    expect(c.box.left).toBe(46);
    const inside = (x, y) => x >= 0 && x <= 320 && y >= 0 && y <= 170;
    for (const l of c.lines) {
      const n = nums(l.d);
      for (let i = 0; i < n.length; i += 2) expect(inside(n[i], n[i + 1])).toBe(true);
    }
    for (const m of c.months) { expect(m.x).toBeGreaterThanOrEqual(c.box.left); expect(m.x + m.w).toBeLessThanOrEqual(c.box.right + 0.2); }
    expect(c.xLabels.map((t) => t.label)[0]).toBe('Jan');
  });
});
