import { describe, it, expect } from 'vitest';
import {
  phasingRows, filterPhasing, phasingStageCounts, phasingFilterOptions, phasingTotalsByCurrency,
  undatedDeals, forecastWindow, forecastSeries, monthBars, monthProposals,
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
