import { describe, it, expect } from 'vitest';
import {
  phasingRows, filterPhasing, phasingStageCounts, phasingFilterOptions, phasingTotalsByCurrency,
  undatedDeals, forecastWindow, forecastSeries, monthBars, monthProposals, phasingCell, soldVsPlannedSeries,
} from './pipeline-phasing.js';
import { filterPhasingRows, phasingTotals } from './master-pipelines.js';

const MONTHS = Array.from({ length: 12 }, (_, i) => `2027-${String(i + 1).padStart(2, '0')}`);

const deals = [
  { costGridId: 'cg1', versionId: 'v1', proposalName: 'Alpha', stage: 'Committed', clientId: 'c1', clientName: 'Acme', feeEur: 1000 },
  { costGridId: 'cg2', versionId: 'v2', proposalName: 'Beta', stage: 'Expected', clientId: 'c2', clientName: 'Birch', feeEur: 500 },
  { costGridId: 'cg3', versionId: 'v3', proposalName: 'Gamma', stage: 'SIP', clientId: 'c3', clientName: 'Cedar', feeEur: 200 },
  { costGridId: 'cg4', versionId: 'v4', proposalName: 'Delta', stage: 'Canceled', clientId: 'c1', clientName: 'Acme', feeEur: 99 },
  { costGridId: 'cg5', versionId: 'v5', proposalName: 'Epsilon', stage: 'Anticipated', clientId: null, clientName: null, feeEur: 50 },
];
const pots = [
  { id: 'pc1', kind: 'client', clientId: 'c1', name: 'Acme POT' },
  { id: 'pg1', kind: 'group', groupId: 'g1', name: 'Group POT' },
];
const clientGroups = { c1: 'g1', c2: 'g1', c3: null };

const m = (amountOriginal, amountEur) => ({ hours: null, amountOriginal, amountEur });
const reading = {
  kind: 'proposal',
  months: MONTHS,
  entities: [
    { costGridId: 'cg1', entityId: 'v1', name: 'Alpha', stage: 'Committed', currency: 'EUR', currencyRate: 1, phased: true, months: { '2027-01': m(100, 100), '2027-02': m(300, 300) } },
    { costGridId: 'cg2', entityId: 'v2', name: 'Beta', stage: 'Expected', currency: 'GBP', currencyRate: 0.8, phased: true, months: { '2027-01': m(80, 100), '2027-03': m(40, 50) } },
    { costGridId: 'cg3', entityId: 'v3', name: 'Gamma', stage: 'SIP', currency: 'JPY', currencyRate: 160, phased: true, months: { '2027-02': m(16000, 100) } },
    { costGridId: 'cg4', entityId: 'v4', name: 'Delta', stage: 'Canceled', currency: 'EUR', currencyRate: 1, phased: true, months: { '2027-01': m(999, 999) } },
    { costGridId: 'cg5', entityId: 'v5', name: 'Epsilon', stage: 'Anticipated', currency: 'EUR', currencyRate: 1, phased: false, months: {} },
    { costGridId: 'cgX', entityId: 'vX', name: 'Orphan', stage: 'Expected', currency: 'EUR', currencyRate: 1, phased: false, months: {} },
  ],
};
const rows = () => phasingRows({ reading, deals, pots, clientGroups });
const byName = (rs, n) => rs.find((r) => r.name === n);

describe('phasingRows', () => {
  it('drops Canceled and keeps the shape', () => {
    const rs = rows();
    expect(rs.map((r) => r.name)).not.toContain('Delta');
    expect(byName(rs, 'Alpha')).toEqual({
      key: 'v1', kind: 'proposal', costGridId: 'cg1', entityId: 'v1', versionId: 'v1', name: 'Alpha', stage: 'Committed',
      currency: 'EUR', currencyRate: 1, phased: true, clientId: 'c1', clientName: 'Acme', potId: 'pc1',
      months: reading.entities[0].months,
    });
  });
  it('a client POT wins over the group POT, a group POT applies otherwise', () => {
    const rs = rows();
    expect(byName(rs, 'Alpha').potId).toBe('pc1');
    expect(byName(rs, 'Beta').potId).toBe('pg1');
    expect(byName(rs, 'Gamma').potId).toBeNull();
  });
  it('an entity without deal or a deal without client gives a dash client and no POT', () => {
    const rs = rows();
    for (const n of ['Orphan', 'Epsilon']) {
      const r = byName(rs, n);
      expect(r.clientId).toBeNull();
      expect(r.clientName).toBe('—');
      expect(r.potId).toBeNull();
    }
  });
  it('two projects of one deal stay two rows with the deal client and POT', () => {
    const pr = { kind: 'project', months: MONTHS, entities: [
      { costGridId: 'cg1', entityId: 'p1', name: 'P one', stage: 'Committed', currency: 'EUR', currencyRate: 1, phased: true, months: {} },
      { costGridId: 'cg1', entityId: 'p2', name: 'P two', stage: 'Committed', currency: 'EUR', currencyRate: 1, phased: true, months: {} },
    ] };
    const rs = phasingRows({ reading: pr, deals, pots, clientGroups });
    expect(rs.map((r) => r.key)).toEqual(['p1', 'p2']);
    expect(rs.every((r) => r.kind === 'project' && r.versionId === null && r.clientName === 'Acme' && r.potId === 'pc1')).toBe(true);
  });
});

describe('filters and counts', () => {
  it('empty stages means all, then stage, client and POT are ANDed', () => {
    const rs = rows();
    expect(filterPhasing(rs, {}).length).toBe(rs.length);
    expect(filterPhasing(rs, { stages: [] }).length).toBe(rs.length);
    expect(filterPhasing(rs, { stages: ['SIP', 'Expected'] }).map((r) => r.name).sort()).toEqual(['Beta', 'Gamma', 'Orphan']);
    expect(filterPhasing(rs, { clientId: 'c2' }).map((r) => r.name)).toEqual(['Beta']);
    expect(filterPhasing(rs, { potId: 'pg1' }).map((r) => r.name)).toEqual(['Beta']);
    expect(filterPhasing(rs, { stages: ['Expected'], potId: 'pg1' }).map((r) => r.name)).toEqual(['Beta']);
    expect(filterPhasing(rs, { stages: ['SIP'], potId: 'pg1' })).toEqual([]);
  });
  it('stage counts follow the rows given', () => {
    const rs = rows();
    expect(phasingStageCounts(rs)).toEqual({ SIP: 1, Expected: 2, Anticipated: 1, Committed: 1 });
    expect(phasingStageCounts(filterPhasing(rs, { clientId: 'c1' }))).toEqual({ SIP: 0, Expected: 0, Anticipated: 0, Committed: 1 });
    expect(phasingStageCounts(filterPhasing(rs, { potId: 'pg1' }))).toEqual({ SIP: 0, Expected: 1, Anticipated: 0, Committed: 0 });
  });
  it('options list clients and POTs by name, without nulls', () => {
    const opts = phasingFilterOptions(rows(), pots);
    expect(opts.clients).toEqual([{ id: 'c1', name: 'Acme' }, { id: 'c2', name: 'Birch' }, { id: 'c3', name: 'Cedar' }]);
    expect(opts.pots).toEqual([{ id: 'pc1', name: 'Acme POT' }, { id: 'pg1', name: 'Group POT' }]);
  });
});

describe('phasingTotalsByCurrency', () => {
  it('eur gives one EUR row from amountEur', () => {
    const t = phasingTotalsByCurrency(rows(), MONTHS, 'eur');
    expect(t).toHaveLength(1);
    expect(t[0].currency).toBe('EUR');
    expect(t[0].count).toBe(5);
    expect(t[0].months['2027-01']).toBe(200);
    expect(t[0].months['2027-02']).toBe(400);
    expect(t[0].months['2027-03']).toBe(50);
    expect(t[0].months['2027-04']).toBe(0);
    expect(t[0].total).toBe(650);
  });
  it('orig gives EUR first then alphabetical, with JPY apart', () => {
    const t = phasingTotalsByCurrency(rows(), MONTHS, 'orig');
    expect(t.map((x) => x.currency)).toEqual(['EUR', 'GBP', 'JPY']);
    expect(t[0].total).toBe(400);
    expect(t[1].total).toBe(120);
    expect(t[1].count).toBe(1);
    expect(t[2].months['2027-02']).toBe(16000);
  });
  it('parity with phasingTotals and filterPhasingRows of master-pipelines', () => {
    const rs = rows();
    const mapped = rs.map((r) => ({
      pipeline: r.stage, clientId: r.clientId, currency: r.currency, currencyRate: r.currencyRate,
      months: Object.fromEntries(Object.entries(r.months).map(([k, v]) => [k, { amount: v.amountOriginal }])),
    }));
    const mine = phasingTotalsByCurrency(rs, MONTHS, 'eur')[0];
    const theirs = phasingTotals(mapped, MONTHS, 'eur')[0];
    expect(mine.count).toBe(theirs.count);
    expect(mine.total).toBeCloseTo(theirs.total, 6);
    for (const mo of MONTHS) expect(mine.months[mo]).toBeCloseTo(theirs.months[mo], 6);
    const o1 = phasingTotalsByCurrency(rs, MONTHS, 'orig');
    const o2 = phasingTotals(mapped, MONTHS, 'original');
    expect(o1.map((x) => [x.currency, x.count, x.total])).toEqual(o2.map((x) => [x.currency, x.count, x.total]));
    for (const f of [{}, { stages: ['Expected'] }, { clientId: 'c1' }, { stages: ['SIP', 'Committed'], clientId: 'c3' }]) {
      const a = filterPhasing(rs, f).map((r) => r.stage + r.clientId);
      const b = filterPhasingRows(mapped, f).map((r) => r.pipeline + r.clientId);
      expect(a).toEqual(b);
    }
  });
});

describe('undatedDeals', () => {
  it('lists only proposals with phased false, by name, with the deal fee', () => {
    const u = undatedDeals(rows(), deals);
    expect(u).toEqual([
      { costGridId: 'cg5', versionId: 'v5', name: 'Epsilon', clientName: '—', stage: 'Anticipated', feeEur: 50 },
      { costGridId: 'cgX', versionId: 'vX', name: 'Orphan', clientName: '—', stage: 'Expected', feeEur: 0 },
    ]);
  });
  it('is empty for projects', () => {
    const pr = { kind: 'project', months: MONTHS, entities: [
      { costGridId: 'cg1', entityId: 'p1', name: 'P', stage: 'Committed', currency: 'EUR', currencyRate: 1, phased: false, months: {} },
    ] };
    expect(undatedDeals(phasingRows({ reading: pr, deals, pots, clientGroups }), deals)).toEqual([]);
  });
});

describe('forecastWindow', () => {
  const snap = (id, asOf, extra = {}) => ({ id, asOf, kind: 'month_end', phasingRecorded: true, ...extra });
  it('current year: month ends up to As of, in the year, oldest first', () => {
    const list = [snap('apr', '2026-04-30'), snap('feb', '2026-02-28'), snap('jan', '2026-01-31'), snap('dec', '2025-12-31'),
      snap('req', '2026-03-01', { kind: 'on_request' }), snap('nophase', '2026-03-01', { phasingRecorded: false })];
    expect(forecastWindow(list, { year: 2026, asOfIso: '2026-03-15' }).map((s) => s.id)).toEqual(['jan', 'feb']);
  });
  it('an As of exactly on the snapshot day includes it', () => {
    expect(forecastWindow([snap('a', '2026-03-31')], { year: 2026, asOfIso: '2026-03-31' })).toHaveLength(1);
  });
  it('year not started: the 12 months before 1 January', () => {
    const list = [snap('old', '2025-12-31'), snap('jan', '2026-01-31'), snap('nov', '2026-11-30'), snap('dec', '2026-12-31'), snap('in', '2027-01-31')];
    expect(forecastWindow(list, { year: 2027, asOfIso: '2026-12-29' }).map((s) => s.id)).toEqual(['jan', 'nov']);
  });
});

describe('forecastSeries', () => {
  const mk = (kind, entities) => ({ kind, months: MONTHS, entities });
  const main = reading;
  const earlier = mk('proposal', [
    { costGridId: 'cg1', entityId: 'v1', name: 'Alpha', stage: 'Committed', currency: 'EUR', currencyRate: 1, phased: true, months: { '2027-01': m(50, 50) } },
    { costGridId: 'cg4', entityId: 'v4', name: 'Delta', stage: 'Canceled', currency: 'EUR', currencyRate: 1, phased: true, months: { '2027-01': m(9, 9) } },
  ]);
  const args = { main, others: [{ id: 's1', asOf: '2027-01-31', reading: earlier }], asOfIso: '2027-03-15', year: 2027, filters: {}, deals, pots, clientGroups };
  it('builds one main line and one line per snapshot over twelve months', () => {
    const s = forecastSeries(args);
    expect(s.months).toEqual(MONTHS);
    expect(s.main.label).toBe('As of Mar 15');
    expect(s.main.closedUntil).toBe('2027-02');
    expect(s.main.points).toHaveLength(12);
    expect(s.main.points[0]).toEqual({ month: '2027-01', amountEur: 200 });
    expect(s.lines).toHaveLength(1);
    expect(s.lines[0].id).toBe('s1');
    expect(s.lines[0].label).toBe('As of Jan 31');
    expect(s.lines[0].points[0]).toEqual({ month: '2027-01', amountEur: 50 });
    expect(s.lines[0].points[1].amountEur).toBe(0);
  });
  it('applies the table filters to every line', () => {
    const s = forecastSeries({ ...args, filters: { clientId: 'c1' } });
    expect(s.main.points[0].amountEur).toBe(100);
    expect(s.lines[0].points[0].amountEur).toBe(50);
  });
  it('closedUntil is null when no month of the year has closed', () => {
    expect(forecastSeries({ ...args, asOfIso: '2026-12-29' }).main.closedUntil).toBeNull();
    expect(forecastSeries({ ...args, asOfIso: '2027-01-20' }).main.closedUntil).toBeNull();
  });
  it('closedUntil stops at December for a past year', () => {
    expect(forecastSeries({ ...args, asOfIso: '2028-05-01' }).main.closedUntil).toBe('2027-12');
  });
});

describe('monthBars and monthProposals', () => {
  it('marks months before the As of month as past', () => {
    const bars = monthBars(rows(), MONTHS, '2027-02-10');
    expect(bars).toHaveLength(12);
    expect(bars[0]).toEqual({ month: '2027-01', amountEur: 200, past: true });
    expect(bars[1]).toEqual({ month: '2027-02', amountEur: 400, past: false });
    expect(bars[2].past).toBe(false);
  });
  it('lists the proposals of a month by amount descending', () => {
    const p = monthProposals(rows(), '2027-01');
    expect(p.map((r) => r.name)).toEqual(['Alpha', 'Beta']);
    expect(p.map((r) => r.amountEur)).toEqual([100, 100]);
    const q = monthProposals(rows(), '2027-02');
    expect(q.map((r) => [r.name, r.amountEur])).toEqual([['Alpha', 300], ['Gamma', 100]]);
    expect(monthProposals(rows(), '2027-04')).toEqual([]);
  });
});

describe('ordering with reversed input', () => {
  const rev = () => phasingRows({ reading: { ...reading, entities: [...reading.entities].reverse() }, deals, pots, clientGroups });
  it('currency totals put EUR first then alphabetical', () => {
    const chf = { ...rev().find((r) => r.name === 'Alpha'), currency: 'CHF', name: 'Swiss' };
    const jge = [...rev().filter((r) => ['Gamma', 'Beta', 'Alpha'].includes(r.name)), chf];
    expect(jge.map((r) => r.currency)).toEqual(['JPY', 'GBP', 'EUR', 'CHF']);
    expect(phasingTotalsByCurrency(jge, MONTHS, 'orig').map((x) => x.currency)).toEqual(['EUR', 'CHF', 'GBP', 'JPY']);
  });
  it('month proposals sort by amount then name', () => {
    expect(monthProposals(rev(), '2027-01').map((r) => r.name)).toEqual(['Alpha', 'Beta']);
    expect(monthProposals(rev(), '2027-02').map((r) => r.name)).toEqual(['Alpha', 'Gamma']);
    const mk = (name, amountEur) => ({ name, months: { '2027-05': { amountEur } } });
    const mixed = [mk('Beta', 100), mk('Gamma', 300), mk('Alpha', 100)];
    expect(monthProposals(mixed, '2027-05').map((r) => r.name)).toEqual(['Gamma', 'Alpha', 'Beta']);
  });
  it('undated deals sort by name', () => {
    expect(undatedDeals(rev(), deals).map((u) => u.name)).toEqual(['Epsilon', 'Orphan']);
  });
  it('filter options sort by name', () => {
    const o = phasingFilterOptions(rev(), pots);
    expect(o.clients.map((c) => c.name)).toEqual(['Acme', 'Birch', 'Cedar']);
    expect(o.pots.map((p) => p.name)).toEqual(['Acme POT', 'Group POT']);
  });
});

describe('weighted figures', () => {
  const W = { sip: 1, expected: 70, anticipated: 90, committed: 100 };
  const W100 = { sip: 100, expected: 100, anticipated: 100, committed: 100 };
  it('eur totals are weighted per stage and unchanged with null weights', () => {
    const t = phasingTotalsByCurrency(rows(), MONTHS, 'eur', W)[0];
    expect(t.months['2027-01']).toBeCloseTo(100 + 70, 6);
    expect(t.months['2027-02']).toBeCloseTo(300 + 1, 6);
    expect(t.months['2027-03']).toBeCloseTo(35, 6);
    expect(t.total).toBeCloseTo(506, 6);
    expect(phasingTotalsByCurrency(rows(), MONTHS, 'eur', null)).toEqual(phasingTotalsByCurrency(rows(), MONTHS, 'eur'));
  });
  it('all weights at 100 give the Total figures', () => {
    expect(phasingTotalsByCurrency(rows(), MONTHS, 'eur', W100)).toEqual(phasingTotalsByCurrency(rows(), MONTHS, 'eur'));
    expect(phasingTotalsByCurrency(rows(), MONTHS, 'orig', W100)).toEqual(phasingTotalsByCurrency(rows(), MONTHS, 'orig'));
  });
  it('original currency is weighted per currency', () => {
    const t = phasingTotalsByCurrency(rows(), MONTHS, 'orig', W);
    expect(t.map((x) => x.currency)).toEqual(['EUR', 'GBP', 'JPY']);
    expect(t[1].total).toBeCloseTo(120 * 0.7, 6);
    expect(t[2].total).toBeCloseTo(160, 6);
  });
  it('phasingCell gives the weighted and the real amount', () => {
    const beta = byName(rows(), 'Beta');
    expect(phasingCell(beta, '2027-01', 'eur', W)).toEqual({ amount: 70, real: 100 });
    expect(phasingCell(beta, '2027-01', 'orig', W).real).toBe(80);
    expect(phasingCell(beta, '2027-01', 'eur', null)).toEqual({ amount: 100, real: 100 });
    expect(phasingCell(beta, '2027-09', 'eur', W)).toEqual({ amount: 0, real: 0 });
  });
  it('month bars and month proposals are weighted', () => {
    expect(monthBars(rows(), MONTHS, '2027-02-10', W)[0].amountEur).toBeCloseTo(170, 6);
    expect(monthBars(rows(), MONTHS, '2027-02-10')[0].amountEur).toBe(200);
    const p = monthProposals(rows(), '2027-02', W);
    expect(p.map((r) => [r.name, r.amountEur, r.realEur])).toEqual([['Alpha', 300, 300], ['Gamma', 1, 100]]);
  });
  it('month proposals keep a row whose weight is 0 (real amount > 0), so Total and Weighted list the same deals', () => {
    const zero = { ...W, sip: 0 };
    const total = monthProposals(rows(), '2027-02');
    const weighted = monthProposals(rows(), '2027-02', zero);
    expect(weighted.map((r) => r.name)).toEqual(total.map((r) => r.name));
    expect(weighted.find((r) => r.name === 'Gamma')).toMatchObject({ amountEur: 0, realEur: 100 });
  });
  it('forecastSeries weighs each line with its own weights', () => {
    const early = { kind: 'proposal', months: MONTHS, entities: [
      { costGridId: 'cg2', entityId: 'v2', name: 'Beta', stage: 'Expected', currency: 'EUR', currencyRate: 1, phased: true, months: { '2027-01': m(100, 100) } },
    ] };
    const args = { main: reading, others: [{ id: 's1', asOf: '2027-01-31', reading: early }], asOfIso: '2027-03-15', year: 2027, filters: {}, deals, pots, clientGroups };
    const other = { ...W, expected: 50 };
    const s = forecastSeries({ ...args, weights: W, lineWeights: { s1: other } });
    expect(s.main.points[0].amountEur).toBeCloseTo(170, 6);
    expect(s.lines[0].points[0].amountEur).toBeCloseTo(50, 6);
    expect(s.weightsDiffer).toBe(true);
    expect(forecastSeries({ ...args, weights: W, lineWeights: { s1: { ...W } } }).weightsDiffer).toBe(false);
    const plain = forecastSeries(args);
    expect(plain.weightsDiffer).toBe(false);
    expect(plain.main.points[0].amountEur).toBe(200);
  });
});

describe('soldVsPlannedSeries', () => {
  const W = { sip: 1, expected: 70, anticipated: 90, committed: 100 };
  const row = (name, stage, ms) => ({ name, stage, months: Object.fromEntries(Object.entries(ms).map(([k, v]) => [k, { amountOriginal: v, amountEur: v }])) });
  const proposalRows = [row('P1', 'SIP', { '2027-01': 1000 }), row('P2', 'Committed', { '2027-01': 100, '2027-02': 200, '2027-03': 300 })];
  const projectRows = [row('J2', 'Committed', { '2027-01': 50, '2027-02': 50, '2027-03': 100 })];
  const months = MONTHS.slice(0, 3);
  it('a SIP proposal without project is only in Proposals; a Committed project counts at 100%', () => {
    const s = soldVsPlannedSeries({ proposalRows, projectRows, months, weights: W, mode: 'monthly' });
    expect(s.months[0]).toEqual({ month: '2027-01', proposals: 110, projects: 50, proposalsMonth: 110, projectsMonth: 50, difference: -60 });
  });
  it('cumulative and monthly over three months', () => {
    const c = soldVsPlannedSeries({ proposalRows, projectRows, months, weights: W, mode: 'cumulative' });
    expect(c.months.map((x) => x.proposals)).toEqual([110, 310, 610]);
    expect(c.months.map((x) => x.projects)).toEqual([50, 100, 200]);
    expect(c.months.map((x) => x.proposalsMonth)).toEqual([110, 200, 300]);
    expect(c.months.map((x) => x.difference)).toEqual([-60, -210, -410]);
    expect(c.totals).toEqual({ proposals: 610, projects: 200, difference: -410 });
    const mo = soldVsPlannedSeries({ proposalRows, projectRows, months, weights: W, mode: 'monthly' });
    expect(mo.months.map((x) => x.proposals)).toEqual([110, 200, 300]);
    expect(mo.months.map((x) => x.difference)).toEqual([-60, -150, -200]);
    expect(mo.totals).toEqual(c.totals);
  });
  it('weights at 100 equal the real sums; null weights are real', () => {
    const w100 = { sip: 100, expected: 100, anticipated: 100, committed: 100 };
    const a = soldVsPlannedSeries({ proposalRows, projectRows, months, weights: w100, mode: 'monthly' });
    const b = soldVsPlannedSeries({ proposalRows, projectRows, months, weights: null, mode: 'monthly' });
    expect(a).toEqual(b);
    expect(a.totals.proposals).toBe(1600);
  });
  it('a project in another currency counts its amountEur', () => {
    const usd = [{ name: 'U', stage: 'Committed', currency: 'USD', months: { '2027-01': { amountOriginal: 999, amountEur: 80 } } }];
    const s = soldVsPlannedSeries({ proposalRows: [], projectRows: usd, months, weights: W, mode: 'monthly' });
    expect(s.months[0].projects).toBe(80);
  });
  it('no project rows gives zero projects everywhere', () => {
    const s = soldVsPlannedSeries({ proposalRows, projectRows: [], months, weights: W, mode: 'cumulative' });
    expect(s.months.every((x) => x.projects === 0 && x.projectsMonth === 0)).toBe(true);
    expect(s.totals.projects).toBe(0);
    expect(s.totals.difference).toBe(-610);
  });
});
