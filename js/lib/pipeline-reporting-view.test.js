import { describe, it, expect } from 'vitest';
import {
  parseReportingUrl, resolveReportingState, reportingSearch,
  compareCandidates, defaultCompare, yearPill, offersLabel,
} from './pipeline-reporting-view.js';

const S = (id, asOf, kind, takenAt) => ({ id, asOf, kind, label: null, takenAt: takenAt || asOf + 'T20:00:00Z' });
const oct = S('oct', '2026-10-31', 'month_end');
const octLate = S('octLate', '2026-10-31', 'on_request', '2026-11-02T10:00:00Z');
const nov = S('nov', '2026-11-30', 'month_end');
const dec10 = S('dec10', '2026-12-10', 'on_request');
const today = S('today1', '2026-12-21', 'on_request', '2026-12-21T09:00:00Z');
const newestFirst = (...a) => a.slice().sort((x, y) => (y.asOf + y.takenAt).localeCompare(x.asOf + x.takenAt));

describe('parseReportingUrl', () => {
  it('reads the raw values', () => {
    expect(parseReportingUrl('?year=2027&asOf=abc&compare=def&reading=weighted&tab=overview'))
      .toEqual({ year: 2027, asOf: 'abc', compare: 'def', reading: 'weighted', tab: 'overview' });
  });
  it('gives null for a non four-digit year and for missing values', () => {
    expect(parseReportingUrl('?year=abc').year).toBeNull();
    expect(parseReportingUrl('?year=20271').year).toBeNull();
    expect(parseReportingUrl('')).toEqual({ year: null, asOf: null, compare: null, reading: null, tab: null });
  });
});

describe('compareCandidates', () => {
  const all = newestFirst(oct, octLate, nov, dec10);
  it('with an snapshot as As of, excludes later ones and same-day ones taken after it', () => {
    expect(compareCandidates(all, 'oct').map(s => s.id)).toEqual([]);
    expect(compareCandidates(all, 'octLate').map(s => s.id)).toEqual(['oct']);
    expect(compareCandidates(all, 'nov').map(s => s.id)).toEqual(['octLate', 'oct']);
  });
  it('with today includes every snapshot, also an on-request one taken today', () => {
    expect(compareCandidates(newestFirst(oct, nov, today), 'today').map(s => s.id)).toEqual(['today1', 'nov', 'oct']);
  });
});

describe('defaultCompare', () => {
  it('prefers the latest month end over a later on-request snapshot', () => {
    expect(defaultCompare(newestFirst(nov, dec10), 'today')).toBe('nov');
  });
  it('falls back to the latest candidate of any kind, including one taken today', () => {
    expect(defaultCompare([today], 'today')).toBe('today1');
  });
  it('is null without candidates', () => {
    expect(defaultCompare([], 'today')).toBeNull();
    expect(defaultCompare([nov], 'nov')).toBeNull();
  });
  it('uses the previous month end for a month-end As of', () => {
    expect(defaultCompare(newestFirst(oct, nov), 'nov')).toBe('oct');
  });
});

describe('resolveReportingState', () => {
  const snaps = newestFirst(oct, nov, dec10);
  const base = { years: [2026, 2027], snapshots: snaps, storedYear: null, currentYear: 2026 };
  const url = (o) => ({ year: null, asOf: null, compare: null, reading: null, tab: null, ...o });
  it('resolves the year: URL, stored, current, first', () => {
    expect(resolveReportingState({ ...base, url: url({ year: 2027 }) }).year).toBe(2027);
    expect(resolveReportingState({ ...base, url: url({ year: 2030 }), storedYear: 2027 }).year).toBe(2027);
    expect(resolveReportingState({ ...base, url: url({ year: 2030 }), storedYear: 2031 }).year).toBe(2026);
    expect(resolveReportingState({ ...base, years: [2028], url: url({}) }).year).toBe(2028);
  });
  it('falls back on hostile or wrong values', () => {
    const st = resolveReportingState({ ...base, url: url({ asOf: '<script>', compare: 'nope', reading: 'WEIGHTED', tab: 'clients' }) });
    expect(st).toEqual({ year: 2026, asOf: 'today', compare: 'nov', reading: 'total', tab: 'overview' });
  });
  it('accepts valid values', () => {
    const st = resolveReportingState({ ...base, url: url({ asOf: 'nov', compare: 'oct', reading: 'weighted' }) });
    expect(st).toMatchObject({ asOf: 'nov', compare: 'oct', reading: 'weighted' });
  });
  it('replaces a compare equal to or later than asOf with the default', () => {
    expect(resolveReportingState({ ...base, url: url({ asOf: 'nov', compare: 'nov' }) }).compare).toBe('oct');
    expect(resolveReportingState({ ...base, url: url({ asOf: 'nov', compare: 'dec10' }) }).compare).toBe('oct');
  });
  it('keeps an on-request snapshot taken today as a compare for As of today', () => {
    const st = resolveReportingState({ ...base, snapshots: newestFirst(today), url: url({ compare: 'today1' }) });
    expect(st.compare).toBe('today1');
  });
});

describe('reportingSearch', () => {
  const snaps = newestFirst(oct, nov);
  const st = { year: 2027, asOf: 'today', compare: 'nov', reading: 'total', tab: 'overview' };
  it('omits every default', () => {
    expect(reportingSearch(st, snaps)).toBe('?year=2027');
  });
  it('writes only non-default values', () => {
    expect(reportingSearch({ ...st, reading: 'weighted' }, snaps)).toBe('?year=2027&reading=weighted');
    expect(reportingSearch({ ...st, asOf: 'nov', compare: 'oct' }, snaps)).toBe('?year=2027&asOf=nov');
    expect(reportingSearch({ ...st, compare: 'oct' }, snaps)).toBe('?year=2027&compare=oct');
  });
});

describe('yearPill and offersLabel', () => {
  it('maps the year pill', () => {
    expect(yearPill({ year: 2028, active: false }, 2026)).toBe('Hidden');
    expect(yearPill({ year: 2025, active: true }, 2026)).toBe('Closed');
    expect(yearPill({ year: 2026, active: true }, 2026)).toBe('Current');
    expect(yearPill({ year: 2027, active: true }, 2026)).toBe('Current');
  });
  it('words the offers like the pipeline board', () => {
    expect(offersLabel({ offers: 1 })).toBe('1 offer');
    expect(offersLabel({ offers: 0 })).toBe('0 offers');
    expect(offersLabel({ offers: 12 })).toBe('12 offers');
    expect(offersLabel({})).toBe('');
  });
});
