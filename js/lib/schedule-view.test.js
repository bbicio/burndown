import { describe, it, expect } from 'vitest';
import {
  scheduleRange, monthTicks, barBox, todayLeft, visibleRows, hasChildren,
  slipText, barTitle, barTip, phoneGroups, hasDatedRows,
} from './schedule-view.js';

const row = (o) => ({
  id: 1, parentId: null, level: 0, name: 'r', start: null, finish: null, milestone: false,
  percent: null, pdashTaskId: null, order: 0, base: null, ...o,
});
const fmt = (d) => `<${d}>`;

describe('scheduleRange', () => {
  it('widens min..max, baseline included, to whole months', () => {
    const rows = [
      row({ start: '2027-01-10', finish: '2027-03-05', base: { start: '2026-12-20', finish: '2027-02-01' } }),
    ];
    expect(scheduleRange(rows)).toEqual({ start: '2026-12-01', end: '2027-03-31' });
  });
  it('is null without any date', () => {
    expect(scheduleRange([row({}), row({ id: 2 })])).toBeNull();
    expect(scheduleRange([])).toBeNull();
  });
});

describe('monthTicks', () => {
  it('gives one tick per month covering 100 percent', () => {
    const t = monthTicks({ start: '2026-12-01', end: '2027-03-31' });
    expect(t).toHaveLength(4);
    expect(t[0].label).toBe('Dec 2026');
    expect(t[0].left).toBe(0);
    expect(t.reduce((s, x) => s + x.width, 0)).toBeCloseTo(100, 6);
    expect(t[1].left).toBeCloseTo(t[0].width, 6);
  });
});

describe('barBox', () => {
  const range = { start: '2027-01-01', end: '2027-01-31' };
  it('fills the range', () => {
    expect(barBox('2027-01-01', '2027-01-31', range)).toEqual({ left: 0, width: 100 });
  });
  it('is null without a start', () => {
    expect(barBox(null, '2027-01-31', range)).toBeNull();
  });
  it('gives a milestone width 0', () => {
    expect(barBox('2027-01-10', '2027-01-10', range).width).toBe(0);
  });
});

describe('todayLeft', () => {
  const range = { start: '2027-01-01', end: '2027-01-31' };
  it('sits near 50 in the middle', () => {
    expect(todayLeft(range, '2027-01-16')).toBeCloseTo(48.4, 0);
  });
  it('is null outside the range', () => {
    expect(todayLeft(range, '2026-12-31')).toBeNull();
    expect(todayLeft(range, '2027-02-01')).toBeNull();
  });
});

describe('visibleRows / hasChildren', () => {
  const rows = [
    row({ id: 'p' }),
    row({ id: 'c', parentId: 'p', level: 1 }),
    row({ id: 'g', parentId: 'c', level: 2 }),
    row({ id: 'q' }),
  ];
  it('hides children and grandchildren of a collapsed phase', () => {
    expect(visibleRows(rows, new Set(['p'])).map((r) => r.id)).toEqual(['p', 'q']);
    expect(visibleRows(rows, new Set(['c'])).map((r) => r.id)).toEqual(['p', 'c', 'q']);
    expect(visibleRows(rows, new Set()).map((r) => r.id)).toEqual(['p', 'c', 'g', 'q']);
  });
  it('lists the ids with children', () => {
    expect([...hasChildren(rows)].sort()).toEqual(['c', 'p']);
  });
});

describe('slipText / barTitle', () => {
  const mk = (finish, bf) => row({
    start: '2027-01-01', finish, base: { start: '2027-01-01', finish: bf },
  });
  it('signs the slip', () => {
    expect(slipText(mk('2027-01-10', '2027-01-05'))).toBe('+5 d');
    expect(slipText(mk('2027-01-05', '2027-01-10'))).toBe('\u22125 d');
    expect(slipText(mk('2027-01-05', '2027-01-05'))).toBe('0 d');
    expect(slipText(row({ start: '2027-01-01', finish: '2027-01-05' }))).toBe('');
  });
  it('builds the bar title', () => {
    expect(barTitle(row({ start: '2027-01-01', finish: '2027-01-05' }), fmt)).toBe('<2027-01-01> \u2013 <2027-01-05>');
    expect(barTitle(mk('2027-01-10', '2027-01-05'), fmt)).toBe(
      '<2027-01-01> \u2013 <2027-01-10> \u00b7 Baseline <2027-01-01> \u2013 <2027-01-05> \u00b7 +5 days');
    expect(barTitle(mk('2027-01-05', '2027-01-10'), fmt)).toContain('\u00b7 \u22125 days');
    expect(barTitle(mk('2027-01-05', '2027-01-05'), fmt)).toMatch(/ \u00b7 on baseline$/);
  });
});

describe('barTip', () => {
  const mk = (finish, bf, o) => row({
    name: 'Build', start: '2027-01-01', finish, base: { start: '2027-01-01', finish: bf }, ...o,
  });
  it('lays out a row without a baseline', () => {
    expect(barTip(row({ name: 'Plan', start: '2027-01-01', finish: '2027-01-05' }), fmt)).toEqual({
      name: 'Plan', sheet: '<2027-01-01> \u2013 <2027-01-05>', baseline: null, slip: null, percent: null,
    });
  });
  it('classifies the slip', () => {
    expect(barTip(mk('2027-01-10', '2027-01-05'), fmt).slip).toEqual({ kind: 'late', days: 5, text: '+5 days late' });
    expect(barTip(mk('2027-01-05', '2027-01-10'), fmt).slip).toEqual({ kind: 'early', days: 5, text: '\u22125 days early' });
    expect(barTip(mk('2027-01-05', '2027-01-05'), fmt).slip).toEqual({ kind: 'on', days: 0, text: 'on baseline' });
    expect(barTip(mk('2027-01-06', '2027-01-05'), fmt).slip.text).toBe('+1 day late');
  });
  it('carries the baseline dates and the percent', () => {
    const t = barTip(mk('2027-01-10', '2027-01-05', { percent: 40 }), fmt);
    expect(t.baseline).toBe('<2027-01-01> \u2013 <2027-01-05>');
    expect(t.percent).toBe(40);
    expect(barTip(mk('2027-01-10', '2027-01-05', { percent: 0 }), fmt).percent).toBe(0);
  });
  it('shows one date for a milestone', () => {
    const t = barTip(mk('2027-01-10', '2027-01-05', { milestone: true, start: '2027-01-10' }), fmt);
    expect(t.sheet).toBe('<2027-01-10>');
    expect(t.baseline).toBe('<2027-01-01>');
  });
});

describe('phoneGroups / hasDatedRows', () => {
  it('groups descendants under each level-0 row', () => {
    const rows = [
      row({ id: 'a' }), row({ id: 'a1', parentId: 'a', level: 1 }), row({ id: 'a2', parentId: 'a1', level: 2 }),
      row({ id: 'b' }), row({ id: 'c' }), row({ id: 'c1', parentId: 'c', level: 1 }),
    ];
    const g = phoneGroups(rows);
    expect(g.map((x) => x.row.id)).toEqual(['a', 'b', 'c']);
    expect(g[0].children.map((x) => x.id)).toEqual(['a1', 'a2']);
    expect(g[0].children[1].level).toBe(2);
    expect(g[1].children).toEqual([]);
  });
  it('detects dated rows', () => {
    expect(hasDatedRows([row({}), row({ id: 2 })])).toBe(false);
    expect(hasDatedRows([row({}), row({ id: 2, finish: '2027-01-01' })])).toBe(true);
  });
});
