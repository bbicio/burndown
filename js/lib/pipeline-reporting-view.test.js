import { describe, it, expect } from 'vitest';
import {
  parseReportingUrl, resolveReportingState, reportingSearch,
  compareCandidates, defaultCompare, yearPill, offersLabel, buildTiles, buildStageBar, buildSnapshotRows,
  buildEvolutionRows, weighAmount, weightsNoteText,
} from './pipeline-reporting-view.js';
import { buildEvolutionSeries } from './pipeline-evolution-series.js';
import { formatMoney } from './money.js';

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
      .toEqual({
        year: 2027, asOf: 'abc', compare: 'def', reading: 'weighted', tab: 'overview',
        cview: null, evo: null, mix: null, ondemand: null, lost: null, mov: null, phk: null, amt: null, phc: null, phm: null,
      });
  });
  it('reads the cview parameter', () => {
    expect(parseReportingUrl('?tab=clients&cview=owner')).toMatchObject({ tab: 'clients', cview: 'owner' });
    expect(parseReportingUrl('?cview=whatever').cview).toBe('whatever');
  });
  it('reads the mov parameter', () => {
    expect(parseReportingUrl('?mov=year').mov).toBe('year');
    expect(parseReportingUrl('?mov=grid').mov).toBe('grid');
  });
  it('gives null for a non four-digit year and for missing values', () => {
    expect(parseReportingUrl('?year=abc').year).toBeNull();
    expect(parseReportingUrl('?year=20271').year).toBeNull();
    expect(parseReportingUrl('')).toEqual({
      year: null, asOf: null, compare: null, reading: null, tab: null, cview: null, evo: null, mix: null, ondemand: null, lost: null, mov: null, phk: null, amt: null, phc: null, phm: null,
    });
  });
  it('reads the Evolution card parameters', () => {
    expect(parseReportingUrl('?evo=lines&mix=1&ondemand=1&lost=1'))
      .toMatchObject({ evo: 'lines', mix: '1', ondemand: '1', lost: '1' });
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
    const st = resolveReportingState({ ...base, url: url({ asOf: '<script>', compare: 'nope', reading: 'WEIGHTED', tab: 'bogus', cview: 'pie' }) });
    expect(st).toEqual({
      year: 2026, asOf: 'today', compare: 'nov', reading: 'total', tab: 'overview', cview: 'pot',
      evo: { view: 'stacked', mix: false, onRequest: false, lost: false },
      mov: 'between', phk: 'proposal', amt: 'eur', phc: 'forecast', phm: 'cumulative',
    });
  });
  it('resolves mov: year only for year, between otherwise', () => {
    const mov = (o) => resolveReportingState({ ...base, url: url(o) }).mov;
    expect(mov({ mov: 'year' })).toBe('year');
    expect(mov({ mov: 'grid' })).toBe('between');
    expect(mov({ mov: 'YEAR' })).toBe('between');
    expect(mov({})).toBe('between');
  });
  it('resolves the Evolution parameters and falls back on unknown values', () => {
    const evo = (o) => resolveReportingState({ ...base, url: url(o) }).evo;
    expect(evo({ evo: 'lines', mix: '1', ondemand: '1', lost: '1' }))
      .toEqual({ view: 'lines', mix: true, onRequest: true, lost: true });
    expect(evo({ evo: 'table' }).view).toBe('table');
    expect(evo({ evo: 'pie', mix: 'yes', ondemand: 'true', lost: '0' }))
      .toEqual({ view: 'stacked', mix: false, onRequest: false, lost: false });
  });
  it('resolves cview: owner only for owner, pot otherwise', () => {
    const cview = (o) => resolveReportingState({ ...base, url: url(o) }).cview;
    expect(cview({ cview: 'owner' })).toBe('owner');
    expect(cview({ cview: 'pot' })).toBe('pot');
    expect(cview({ cview: 'OWNER' })).toBe('pot');
    expect(cview({ cview: '<script>' })).toBe('pot');
    expect(cview({})).toBe('pot');
  });
  it('resolves tab: snapshots, clients and phasing as such, overview otherwise', () => {
    const tab = (t) => resolveReportingState({ ...base, url: url(t === undefined ? {} : { tab: t }) }).tab;
    expect(tab('snapshots')).toBe('snapshots');
    expect(tab('clients')).toBe('clients');
    expect(tab('phasing')).toBe('phasing');
    expect(tab('bogus')).toBe('overview');
    expect(tab('<script>')).toBe('overview');
    expect(tab(undefined)).toBe('overview');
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
  it('adds tab=snapshots only for that tab', () => {
    expect(reportingSearch({ ...st, tab: 'snapshots' }, snaps)).toBe('?year=2027&tab=snapshots');
    expect(reportingSearch({ ...st, tab: 'overview' }, snaps)).toBe('?year=2027');
    expect(reportingSearch({ ...st, tab: undefined }, snaps)).toBe('?year=2027');
  });
  it('adds tab=clients, and cview=owner after it, only when not default', () => {
    expect(reportingSearch({ ...st, tab: 'clients' }, snaps)).toBe('?year=2027&tab=clients');
    expect(reportingSearch({ ...st, tab: 'clients', cview: 'pot' }, snaps)).toBe('?year=2027&tab=clients');
    expect(reportingSearch({ ...st, tab: 'clients', cview: 'owner' }, snaps)).toBe('?year=2027&tab=clients&cview=owner');
    expect(reportingSearch({ ...st, tab: 'clients', cview: 'owner', reading: 'weighted', mov: 'year' }, snaps))
      .toBe('?year=2027&reading=weighted&tab=clients&cview=owner&mov=year');
  });
  it('round-trips tab=clients and cview', () => {
    const base2 = { years: [2026, 2027], snapshots: snaps, storedYear: null, currentYear: 2026 };
    for (const s of ['?year=2027&tab=clients', '?year=2027&tab=clients&cview=owner']) {
      const state = resolveReportingState({ ...base2, url: parseReportingUrl(s) });
      expect(reportingSearch(state, snaps)).toBe(s);
    }
    const bad = resolveReportingState({ ...base2, url: parseReportingUrl('?year=2027&tab=clients&cview=pie') });
    expect(bad.cview).toBe('pot');
    expect(reportingSearch(bad, snaps)).toBe('?year=2027&tab=clients');
  });
  it('reads phk and amt, unknown values fall back to proposal and eur', () => {
    const base2 = { years: [2026, 2027], snapshots: snaps, storedYear: null, currentYear: 2026 };
    expect(parseReportingUrl('?tab=phasing&phk=project&amt=orig')).toMatchObject({ tab: 'phasing', phk: 'project', amt: 'orig' });
    const r = (o) => resolveReportingState({ ...base2, url: parseReportingUrl(o) });
    expect(r('?tab=phasing&phk=project&amt=orig')).toMatchObject({ tab: 'phasing', phk: 'project', amt: 'orig' });
    expect(r('?tab=phasing&phk=zzz&amt=zzz')).toMatchObject({ phk: 'proposal', amt: 'eur' });
    expect(r('?tab=phasing')).toMatchObject({ phk: 'proposal', amt: 'eur' });
  });
  it('writes tab=phasing, phk=project and amt=orig only when not default', () => {
    const p = { ...st, tab: 'phasing' };
    expect(reportingSearch(p, snaps)).toBe('?year=2027&tab=phasing');
    expect(reportingSearch({ ...p, phk: 'proposal', amt: 'eur' }, snaps)).toBe('?year=2027&tab=phasing');
    expect(reportingSearch({ ...p, phk: 'project', amt: 'orig' }, snaps)).toBe('?year=2027&tab=phasing&phk=project&amt=orig');
    expect(reportingSearch({ ...p, reading: 'weighted', phk: 'project' }, snaps)).toBe('?year=2027&reading=weighted&tab=phasing&phk=project');
  });
  it('reads phc and phm, unknown values fall back to forecast and cumulative', () => {
    const base2 = { years: [2026, 2027], snapshots: snaps, storedYear: null, currentYear: 2026 };
    expect(parseReportingUrl('?tab=phasing&phc=svp&phm=monthly')).toMatchObject({ phc: 'svp', phm: 'monthly' });
    const r = (o) => resolveReportingState({ ...base2, url: parseReportingUrl(o) });
    expect(r('?tab=phasing&phc=svp&phm=monthly')).toMatchObject({ phc: 'svp', phm: 'monthly' });
    expect(r('?tab=phasing&phc=zzz&phm=zzz')).toMatchObject({ phc: 'forecast', phm: 'cumulative' });
    expect(r('?tab=phasing')).toMatchObject({ phc: 'forecast', phm: 'cumulative' });
  });
  it('writes phc=svp and phm=monthly only with the Phasing tab and when not default', () => {
    const p = { ...st, tab: 'phasing' };
    expect(reportingSearch({ ...p, phc: 'forecast', phm: 'cumulative' }, snaps)).toBe('?year=2027&tab=phasing');
    expect(reportingSearch({ ...p, phc: 'svp', phm: 'monthly' }, snaps)).toBe('?year=2027&tab=phasing&phc=svp&phm=monthly');
    expect(reportingSearch({ ...p, phc: 'svp' }, snaps)).toBe('?year=2027&tab=phasing&phc=svp');
    expect(reportingSearch({ ...st, phc: 'svp', phm: 'monthly' }, snaps)).toBe('?year=2027');
  });
  it('round-trips phc and phm', () => {
    const base2 = { years: [2026, 2027], snapshots: snaps, storedYear: null, currentYear: 2026 };
    const s = '?year=2027&tab=phasing&phk=project&amt=orig&phc=svp&phm=monthly';
    const state = resolveReportingState({ ...base2, url: parseReportingUrl(s) });
    expect(reportingSearch(state, snaps)).toBe(s);
  });
  it('round-trips the Phasing tab', () => {
    const base2 = { years: [2026, 2027], snapshots: snaps, storedYear: null, currentYear: 2026 };
    for (const s of ['?year=2027&tab=phasing', '?year=2027&tab=phasing&phk=project&amt=orig']) {
      const state = resolveReportingState({ ...base2, url: parseReportingUrl(s) });
      expect(reportingSearch(state, snaps)).toBe(s);
    }
  });
  it('writes the Evolution parameters after the current ones, only when not default', () => {
    const evo = (o) => ({ view: 'stacked', mix: false, onRequest: false, lost: false, ...o });
    expect(reportingSearch({ ...st, evo: evo({}) }, snaps)).toBe('?year=2027');
    expect(reportingSearch({ ...st, evo: evo({ view: 'stacked' }) }, snaps)).toBe('?year=2027');
    expect(reportingSearch({ ...st, evo: evo({ view: 'lines', mix: true, onRequest: true, lost: true }) }, snaps))
      .toBe('?year=2027&evo=lines&mix=1&ondemand=1&lost=1');
    expect(reportingSearch({ ...st, reading: 'weighted', tab: 'snapshots', evo: evo({ view: 'table' }) }, snaps))
      .toBe('?year=2027&reading=weighted&tab=snapshots&evo=table');
  });
  it('writes mov=year last, only for year', () => {
    expect(reportingSearch({ ...st, mov: 'between' }, snaps)).toBe('?year=2027');
    expect(reportingSearch({ ...st, mov: 'year' }, snaps)).toBe('?year=2027&mov=year');
    expect(reportingSearch({ ...st, tab: 'snapshots', evo: { view: 'lines', lost: true }, mov: 'year' }, snaps))
      .toBe('?year=2027&tab=snapshots&evo=lines&lost=1&mov=year');
  });
  it('round-trips mov', () => {
    const base2 = { years: [2026, 2027], snapshots: snaps, storedYear: null, currentYear: 2026 };
    const s = '?year=2027&mov=year';
    const state = resolveReportingState({ ...base2, url: parseReportingUrl(s) });
    expect(reportingSearch(state, snaps)).toBe(s);
    const bad = resolveReportingState({ ...base2, url: parseReportingUrl('?year=2027&mov=grid') });
    expect(bad.mov).toBe('between');
    expect(reportingSearch(bad, snaps)).toBe('?year=2027');
  });
  it('round-trips the Evolution parameters', () => {
    const base2 = { years: [2026, 2027], snapshots: snaps, storedYear: null, currentYear: 2026 };
    const s = '?year=2027&evo=lines&mix=1&ondemand=1&lost=1';
    const state = resolveReportingState({ ...base2, url: parseReportingUrl(s) });
    expect(reportingSearch(state, snaps)).toBe(s);
    const bad = resolveReportingState({ ...base2, url: parseReportingUrl('?year=2027&evo=pie&mix=yes') });
    expect(reportingSearch(bad, snaps)).toBe('?year=2027');
  });
});

describe('yearPill and offersLabel', () => {
  it('maps the year pill', () => {
    expect(yearPill({ year: 2028, active: false }, 2026)).toBe('Hidden');
    expect(yearPill({ year: 2025, active: true }, 2026)).toBe('Closed');
    expect(yearPill({ year: 2026, active: true }, 2026)).toBe('Current');
    expect(yearPill({ year: 2027, active: true }, 2026)).toBe('Upcoming');
    expect(yearPill({ year: 2027, active: false }, 2026)).toBe('Hidden');
  });
  it('words the offers like the pipeline board', () => {
    expect(offersLabel({ offers: 1 })).toBe('1 offer');
    expect(offersLabel({ offers: 0 })).toBe('0 offers');
    expect(offersLabel({ offers: 12 })).toBe('12 offers');
    expect(offersLabel({})).toBe('');
  });
});

// ---- tiles and stage bar ----
const C = [{ code: 'EUR', symbol: '€', locale: 'it-IT' }];
const W = (sip = 1) => ({ sip, expected: 70, anticipated: 90, committed: 100 });
const NOV = '2026-11-30';
const DEC = '2026-12-17';
const reading = (o = {}) => {
  const target = o.target === undefined ? { amount: 12000000, effectiveDate: '2026-09-30' } : o.target;
  const total = o.total ?? 15900000;
  const weighted = o.weighted ?? 8310000;
  const ti = (shown) => (target === null
    ? null
    : { gap: Math.max(0, target.amount - shown), over: shown > target.amount, surplus: Math.max(0, shown - target.amount) });
  return {
    asOf: o.asOf || DEC,
    weights: o.weights || W(),
    stages: o.stages || {
      SIP: { count: 22, total: 6000000 }, Expected: { count: 14, total: 4500000 },
      Anticipated: { count: 9, total: 3000000 }, Committed: { count: 6, total: o.committed ?? 2400000 },
      Canceled: { count: 3, total: 500000 },
    },
    total,
    weighted,
    target,
    coverage: target === null ? null : (o.coverage ?? 1.325),
    toBeIdentified: target === null ? null : { total: ti(total), weighted: ti(weighted) },
  };
};
const thenR = (o = {}) => reading({
  asOf: NOV, total: 15500000, weighted: 8112050, committed: 2140000, coverage: 1.3, ...o,
});
const tile = (m, key) => m.tiles.find(t => t.key === key);
const build = (now, then, rd = 'total') => buildTiles({ now, then, reading: rd, currencies: C });

describe('buildTiles — Total', () => {
  const m = build(reading(), thenR());
  it('has the five tiles in order and no weights note', () => {
    expect(m.tiles.map(t => t.key)).toEqual(['target', 'committed', 'amount', 'coverage', 'gap']);
    expect(m.weightsNote).toBeNull();
  });
  it('target tile', () => {
    const t = tile(m, 'target');
    expect(t.label).toBe('Pipeline target');
    expect(t.value).toBe('€ 12.000.000');
    expect(t.sub).toBe('In force since Sep 30, 2026');
    expect(t.change).toEqual({ text: 'No change vs Nov 30', arrow: null, tone: 'neutral' });
    expect(t.link).toBeNull();
  });
  it('committed tile', () => {
    const t = tile(m, 'committed');
    expect(t.value).toBe('€ 2.400.000');
    expect(t.sub).toBe('20% of target · 6 deals');
    expect(t.change).toEqual({ text: '+ € 260.000 vs Nov 30', arrow: '▲', tone: 'good' });
  });
  it('amount tile', () => {
    const t = tile(m, 'amount');
    expect(t.label).toBe('Total amount');
    expect(t.value).toBe('€ 15.900.000');
    expect(t.sub).toBe('51 deals in four stages');
    expect(t.change.text).toBe('+ € 400.000 vs Nov 30');
  });
  it('coverage tile', () => {
    const t = tile(m, 'coverage');
    expect(t.value).toBe('1,33x');
    expect(t.sub).toBe('Total amount / target · always on total');
    expect(t.change).toEqual({ text: '+0,03x vs Nov 30', arrow: '▲', tone: 'good' });
  });
  it('gap tile over target', () => {
    const t = tile(m, 'gap');
    expect(t.label).toBe('Over target · total');
    expect(t.value).toBe('+ € 3.900.000');
    expect(t.sub).toBe('33% above target');
    expect(t.over).toBe(true);
    expect(t.change).toEqual({ text: '+ € 400.000 vs Nov 30', arrow: '▲', tone: 'good' });
    expect(t.note).toBeNull();
  });
  it('a shrinking surplus is a bad change', () => {
    const g = tile(build(reading({ total: 15000000 }), thenR()), 'gap');
    expect(g.change).toEqual({ text: '− € 500.000 vs Nov 30', arrow: '▼', tone: 'bad' });
  });
  it('a falling total is a bad change with the minus sign U+2212', () => {
    const a = tile(build(reading({ total: 15000000 }), thenR()), 'amount');
    expect(a.change.text).toBe('− € 500.000 vs Nov 30');
    expect(a.change.arrow).toBe('▼');
    expect(a.change.tone).toBe('bad');
  });
});

describe('buildTiles — Weighted', () => {
  const m = build(reading(), thenR(), 'weighted');
  it('amount tile', () => {
    const t = tile(m, 'amount');
    expect(t.label).toBe('Weighted amount');
    expect(t.value).toBe('€ 8.310.000');
    expect(t.sub).toBe('Weights 1 · 70 · 90 · 100 %');
    expect(t.change.text).toBe('+ € 197.950 vs Nov 30');
  });
  it('gap tile under target', () => {
    const t = tile(m, 'gap');
    expect(t.label).toBe('To be identified · weighted');
    expect(t.value).toBe('€ 3.690.000');
    expect(t.sub).toBe('31% of target still to find');
    expect(t.over).toBe(false);
    expect(t.change).toEqual({ text: '− € 197.950 vs Nov 30', arrow: '▼', tone: 'good' });
  });
  it('coverage stays on total', () => {
    expect(tile(m, 'coverage').value).toBe('1,33x');
  });
});

describe('buildTiles — edge cases', () => {
  it('without Compare no tile has a change', () => {
    const m = build(reading(), null);
    expect(m.tiles.every(t => t.change === null)).toBe(true);
    expect(m.weightsNote).toBeNull();
    expect(tile(m, 'gap').note).toBeNull();
  });
  it('without a target', () => {
    const m = build(reading({ target: null }), thenR({ target: null }));
    const t = tile(m, 'target');
    expect(t.value).toBe('No target set');
    expect(t.link).toEqual({ text: 'Set it in Master Data', href: '/master-pipelines.html' });
    expect(t.change).toBeNull();
    expect(tile(m, 'committed').sub).toBe('6 deals');
    expect(tile(m, 'coverage').value).toBe('—');
    expect(tile(m, 'coverage').change).toBeNull();
    expect(tile(m, 'gap').value).toBe('—');
    expect(tile(m, 'gap').change).toBeNull();
    expect(tile(m, 'amount').change.text).toBe('+ € 400.000 vs Nov 30');
  });
  it('a changed target explains the gap change', () => {
    const then = thenR({ target: { amount: 11000000, effectiveDate: '2026-06-01' } });
    const m = build(reading(), then);
    expect(tile(m, 'gap').note)
      .toBe('Target changed € 11,0M → € 12,0M on Sep 30, 2026: part of this change is the target, not the deals');
    expect(tile(m, 'target').change).toEqual({ text: '+ € 1.000.000 vs Nov 30', arrow: '▲', tone: 'neutral' });
  });
  it('a target set only at As of', () => {
    const m = build(reading(), thenR({ target: null }));
    expect(tile(m, 'gap').note).toBe('Target set on Sep 30, 2026');
    expect(tile(m, 'target').change).toBeNull();
    expect(tile(m, 'coverage').change).toBeNull();
    expect(tile(m, 'gap').change).toBeNull();
    expect(tile(m, 'committed').sub).toBe('20% of target · 6 deals');
    expect(tile(m, 'committed').change.text).toBe('+ € 260.000 vs Nov 30');
  });
  it('different weights are noted in Weighted only', () => {
    const then = thenR({ weights: W(5) });
    expect(build(reading(), then, 'weighted').weightsNote).toBe(
      'Weights differ between these dates · each date is read with its own weights: Nov 30 5 · 70 · 90 · 100 %, Dec 17 1 · 70 · 90 · 100 %');
    expect(build(reading(), then, 'total').weightsNote).toBeNull();
  });
  it('one deal reads "1 deal"', () => {
    const stages = { SIP: { count: 0, total: 0 }, Expected: { count: 0, total: 0 }, Anticipated: { count: 0, total: 0 },
      Committed: { count: 1, total: 100000 }, Canceled: { count: 0, total: 0 } };
    expect(tile(build(reading({ stages }), null), 'committed').sub).toBe('1% of target · 1 deal');
  });
});

describe('buildStageBar', () => {
  it('Total over target', () => {
    const b = buildStageBar(reading(), 'total', C);
    expect(b.empty).toBe(false);
    expect(b.scale).toBe(15900000 * 1.04);
    expect(b.achievement).toBe('133%');
    expect(b.gap).toBeNull();
    expect(b.target.label).toBe('Target € 12,0M');
    expect(b.target.pct).toBeCloseTo(12000000 / (15900000 * 1.04) * 100, 6);
    expect(b.segments.map(s => s.stage)).toEqual(['Committed', 'Anticipated', 'Expected', 'SIP']);
    expect(b.segments[0]).toMatchObject({ count: 6, value: 2400000 });
    expect(b.segments[0].pct).toBeCloseTo(14.5138, 3);
    expect(b.ariaLabel).toContain('Total amount € 15.900.000 against target € 12.000.000');
  });
  it('Weighted under target', () => {
    const b = buildStageBar(reading(), 'weighted', C);
    expect(b.scale).toBe(12000000 * 1.04);
    const ant = b.segments.find(s => s.stage === 'Anticipated');
    expect(ant.value).toBe(2700000);
    expect(ant.legend).toBe('(€ 3.000.000 × 90%)');
    expect(b.gap.value).toBe(3690000);
    expect(b.gap.pct).toBeCloseTo(3690000 / (12000000 * 1.04) * 100, 6);
    expect(b.achievement).toBe('69%');
    expect(b.ariaLabel).toContain('Weighted amount € 8.310.000 against target € 12.000.000');
  });
  it('without a target', () => {
    const b = buildStageBar(reading({ target: null }), 'total', C);
    expect(b.target).toBeNull();
    expect(b.gap).toBeNull();
    expect(b.achievement).toBeNull();
    expect(b.scale).toBe(15900000 * 1.04);
  });
  it('no deals is empty', () => {
    const z = { count: 0, total: 0 };
    const stages = { SIP: z, Expected: z, Anticipated: z, Committed: z, Canceled: { count: 2, total: 10 } };
    const b = buildStageBar(reading({ stages, total: 0, weighted: 0 }), 'total', C);
    expect(b.empty).toBe(true);
    expect(b.segments).toEqual([]);
  });
});

describe('buildSnapshotRows', () => {
  const W = { sip: 1, expected: 70, anticipated: 90, committed: 100 };
  const snap = (o) => ({
    id: 'x', asOf: '2026-11-30', kind: 'month_end', label: null, takenAt: '2026-11-30T20:00:00Z',
    takenBy: { id: 'u1', name: 'Ada Lovelace' }, late: false, phasingRecorded: true, weights: W,
    deals: 4, total: 15500000, weighted: 8112050, stages: {}, ...o,
  });
  it('maps a snapshot to a row, newest first as given', () => {
    const rows = buildSnapshotRows([snap({ id: 'a', asOf: '2026-12-10', kind: 'on_request', label: 'Mid-month', takenAt: '2026-12-10T09:05:00Z', late: true })], null, C);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      key: 'a', asOfText: 'Dec 10, 2026', kind: 'on_request', kindText: 'On request', late: true, failed: false,
      label: 'Mid-month', takenText: 'Dec 10, 2026 · 10:05', takenBy: 'Ada Lovelace', deals: 4, weights: '1 · 70 · 90 · 100',
    });
    expect(rows[0].total).toBe(15500000);
    expect(rows[0].weighted).toBe(8112050);
  });
  it('shows Automatic without takenBy and Month end for month_end', () => {
    const r = buildSnapshotRows([snap({ takenBy: null })], null, C)[0];
    expect(r.takenBy).toBe('Automatic');
    expect(r.kindText).toBe('Month end');
  });
  it('shows the Rome day and time of takenAt (23:30 UTC is the next day)', () => {
    const r = buildSnapshotRows([snap({ takenAt: '2026-11-30T23:30:00Z' })], null, C)[0];
    expect(r.takenText).toBe('Dec 1, 2026 · 00:30');
  });
  it('places the failed month end between two snapshots by date', () => {
    const list = [snap({ id: 'dec', asOf: '2026-12-10' }), snap({ id: 'oct', asOf: '2026-10-31' })];
    const rows = buildSnapshotRows(list, { asOf: '2026-11-30', attemptedAt: '2026-12-01T02:00:00Z', error: 'boom' }, C);
    expect(rows.map(r => r.key)).toEqual(['dec', 'failed-2026-11-30', 'oct']);
    const f = rows[1];
    expect(f).toMatchObject({ failed: true, kind: 'month_end', label: 'boom', takenText: 'Attempted Dec 1, 2026 · 03:00', asOfText: 'Nov 30, 2026' });
    expect(f.total).toBeNull();
    expect(f.weighted).toBeNull();
    expect(f.deals).toBeNull();
    expect(f.weights).toBeNull();
  });
  it('puts the failed row last when older than every snapshot, and handles no snapshots', () => {
    const f = { asOf: '2026-09-30', attemptedAt: '2026-10-01T02:00:00Z', error: 'e' };
    expect(buildSnapshotRows([snap({ id: 'a' })], f, C).map(r => r.key)).toEqual(['a', 'failed-2026-09-30']);
    expect(buildSnapshotRows([], f, C).map(r => r.key)).toEqual(['failed-2026-09-30']);
    expect(buildSnapshotRows([], null, C)).toEqual([]);
  });
});

describe('buildEvolutionRows', () => {
  const EW = (sip = 5) => ({ sip, expected: 70, anticipated: 90, committed: 100 });
  const est = (c, a, e, s, lost = 0) => ({
    SIP: { count: 1, total: s }, Expected: { count: 1, total: e },
    Anticipated: { count: 1, total: a }, Committed: { count: 1, total: c }, Canceled: { count: 0, total: lost },
  });
  const esnap = (id, asOf, kind = 'month_end', o = {}) => ({
    id, asOf, kind, label: null, takenAt: asOf + 'T20:00:00Z', takenBy: null, late: false, phasingRecorded: true,
    weights: EW(), deals: 4, total: 0, weighted: 0, stages: est(1000000, 2000000, 3000000, 4000000, 500000), ...o,
  });
  const ETODAY = { asOf: '2026-12-21', stages: est(1000000, 2000000, 3000000, 4000000), weights: EW(), total: 10000000, weighted: 0, target: null };
  const TG = [{ id: 't', amount: 12000000, change: 0, effectiveDate: '2026-01-01', reason: 'r', enteredAt: '2026-01-01T08:00:00Z', enteredBy: null, status: 'past' }];
  const money = (n) => formatMoney(n, 'EUR', C, { rounded: true });
  const rows = (o = {}) => {
    const p = {
      year: 2026, currentYear: 2026, todayIso: '2026-12-21', snapshots: [], today: ETODAY, targets: TG,
      reading: 'total', mix: false, asOf: 'today', showLost: false, includeOnRequest: true, ...o,
    };
    return buildEvolutionRows(buildEvolutionSeries(p), { reading: p.reading, mix: p.mix, showLost: p.showLost, asOf: p.asOf, currencies: C });
  };

  it('puts the Baseline row of an upcoming year first, in Amount and in Mix', () => {
    const up = { year: 2027, currentYear: 2026, upcoming: true };
    const a = rows(up);
    expect(a.rows).toHaveLength(1);
    expect(a.rows[0]).toMatchObject({ id: 'today', kind: 'baseline', dateText: 'Baseline · Dec 21', label: '', selected: true });
    expect(a.rows[0].cells[0]).toBe(money(1000000));
    expect(a.rows[0].cells[5]).toBe('—');
    const mx = rows({ ...up, mix: true, asOf: 'x' });
    expect(mx.rows[0].selected).toBe(false);
    expect(mx.rows[0].cells.slice(0, 4)).toEqual(['10%', '20%', '30%', '40%']);
  });

  it('lists rows newest first with an on-request between two month ends, and no empty or future month', () => {
    const m = rows({ snapshots: [
      esnap('oct', '2026-10-31'), esnap('nov', '2026-11-30'), esnap('x', '2026-11-12', 'on_request', { label: 'Pre-board' }),
    ] });
    expect(m.rows.map(r => r.id)).toEqual(['today', 'nov', 'x', 'oct']);
    expect(m.rows.map(r => r.kind)).toEqual(['today', 'month', 'onRequest', 'month']);
    expect(m.rows[0].dateText).toBe('Today · Dec 21');
    expect(m.rows[1].dateText).toBe('Nov 30');
    expect(m.rows[2]).toMatchObject({ dateText: 'Nov 12', label: 'Pre-board' });
  });

  it('orders on-request items of the same day by takenAt, newest first', () => {
    const m = rows({ snapshots: [
      esnap('a', '2026-11-12', 'on_request', { takenAt: '2026-11-12T08:00:00Z' }),
      esnap('b', '2026-11-12', 'on_request', { takenAt: '2026-11-12T09:00:00Z' }),
    ] });
    expect(m.rows.map(r => r.id)).toEqual(['today', 'b', 'a']);
  });

  it('orders a month end and an on-request item of the same day by takenAt, newest first', () => {
    const later = rows({ snapshots: [
      esnap('me', '2026-11-30', 'month_end', { takenAt: '2026-12-01T02:00:00Z' }),
      esnap('x', '2026-11-30', 'on_request', { takenAt: '2026-11-30T20:00:00Z' }),
    ] });
    expect(later.rows.map(r => r.id)).toEqual(['today', 'me', 'x']);
    const earlier = rows({ snapshots: [
      esnap('me', '2026-11-30', 'month_end', { takenAt: '2026-11-30T10:00:00Z' }),
      esnap('x', '2026-11-30', 'on_request', { takenAt: '2026-11-30T20:00:00Z' }),
    ] });
    expect(earlier.rows.map(r => r.id)).toEqual(['today', 'x', 'me']);
  });

  it('has the four stages, Total and Target columns, with amount cells', () => {
    const m = rows({ snapshots: [esnap('oct', '2026-10-31')] });
    expect(m.columns).toEqual(['Committed', 'Anticipated', 'Expected', 'SIP', 'Total', 'Target']);
    expect(m.rows[1].cells).toEqual([money(1000000), money(2000000), money(3000000), money(4000000), money(10000000), money(12000000)]);
  });

  it('Weighted names the total column and weights each snapshot with its own weights', () => {
    const m = rows({ reading: 'weighted', snapshots: [esnap('oct', '2026-10-31', 'month_end', { weights: EW(1) })] });
    expect(m.columns[4]).toBe('Weighted');
    expect(m.rows[1].cells[3]).toBe(money(40000));
  });

  it('Mix shows whole percentages and drops the Target column', () => {
    const m = rows({ mix: true, snapshots: [esnap('oct', '2026-10-31')] });
    expect(m.columns).toEqual(['Committed', 'Anticipated', 'Expected', 'SIP', 'Total']);
    expect(m.rows[1].cells).toEqual(['10%', '20%', '30%', '40%', money(10000000)]);
  });

  it('Lost is the last column and a null share reads as a dash in Mix', () => {
    const m = rows({ showLost: true, snapshots: [esnap('oct', '2026-10-31')] });
    expect(m.columns[m.columns.length - 1]).toBe('Lost');
    expect(m.rows[1].cells[m.rows[1].cells.length - 1]).toBe(money(500000));
    const empty = rows({ mix: true, showLost: true, snapshots: [esnap('oct', '2026-10-31', 'month_end', { stages: est(0, 0, 0, 0, 0) })] });
    expect(empty.rows[1].cells).toEqual(['—', '—', '—', '—', money(0), '—']);
  });

  it('shows a dash for a month without target and marks the row of asOf', () => {
    const m = rows({ targets: [], asOf: 'oct', snapshots: [esnap('oct', '2026-10-31')] });
    expect(m.rows[1].cells[5]).toBe('—');
    expect(m.rows.map(r => r.selected)).toEqual([false, true]);
    expect(rows().rows[0].selected).toBe(true);
  });

  it('is empty without data and leaves on-request rows out when not asked', () => {
    expect(rows({ today: null, currentYear: 2027 }).rows).toEqual([]);
    const m = rows({ includeOnRequest: false, snapshots: [esnap('x', '2026-11-12', 'on_request')] });
    expect(m.rows.map(r => r.id)).toEqual(['today']);
  });
});

describe('weighAmount and weightsNoteText', () => {
  const w = { sip: 1, expected: 70, anticipated: 90, committed: 100 };
  it('weighs an amount by the weight of its stage', () => {
    expect(weighAmount(100000, 'Anticipated', w)).toBe(90000);
    expect(weighAmount(100000, 'SIP', w)).toBe(1000);
    expect(weighAmount(100000, 'Expected', w)).toBe(70000);
    expect(weighAmount(100000, 'Committed', w)).toBe(100000);
  });
  it('keeps the real amount without weights or for another stage', () => {
    expect(weighAmount(100000, 'Anticipated', null)).toBe(100000);
    expect(weighAmount(100000, 'Canceled', w)).toBe(100000);
    expect(weighAmount(100000, 'Draft', w)).toBe(100000);
  });
  it('does not round', () => {
    expect(weighAmount(1001, 'SIP', w)).toBeCloseTo(10.01, 10);
  });
  it('words the weights note', () => {
    expect(weightsNoteText(w)).toBe('Weighted · SIP 1 · Exp 70 · Ant 90 · Com 100 %');
  });
});
