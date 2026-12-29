import { describe, it, expect } from 'vitest';
import { buildDealHistory } from './pipeline-deal-history.js';
import { formatMoney } from './money.js';

const C = [
  { code: 'EUR', symbol: '€', locale: 'it-IT' },
  { code: 'USD', symbol: '$', locale: 'en-US' },
];
const eur = (n) => formatMoney(n, 'EUR', C, { rounded: true });
const usd = (n) => formatMoney(n, 'USD', C);

const snap = (date, o = {}) => ({
  type: 'snapshot', date, snapshotId: 's' + date, kind: 'month_end', label: null,
  stage: 'Expected', feeEur: 100000, weight: 70, ...o,
});
const stage = (at, o = {}) => ({
  type: 'stage', at, versionId: 'v1', versionLabel: 'v1', from: 'Expected', to: 'Committed',
  by: 'Ada Rossi', feeBefore: 100000, feeAfter: 120000, ...o,
});
const published = (at, o = {}) => ({
  type: 'published', at, versionId: 'v1', versionLabel: 'v1', stage: 'SIP', by: 'Ada Rossi', fee: 90000, ...o,
});
const created = (at, o = {}) => ({
  type: 'versionCreated', at, versionId: 'v2', versionLabel: 'v2', stage: 'Expected', by: 'Bob Blu', fee: 95000, ...o,
});
const answer = (o = {}) => ({
  costGridId: 'cg 1', proposalName: 'Alpha rollout', clientName: 'Acme', ownerName: 'Eva Verdi',
  pot: { name: 'Acme', kind: 'client' },
  current: { versionId: 'v1', versionLabel: 'v1', stage: 'Committed', pipelineYear: 2026, currency: 'EUR', feeOriginal: 120000, feeEur: 120000 },
  inStageSince: { date: '2026-11-10', recorded: true },
  historyStartsAt: '2026-10-01T08:00:00.000Z',
  events: [], ...o,
});
const build = (a, todayIso = '2026-12-21') => buildDealHistory(a, { todayIso, currencies: C });

describe('header and tiles', () => {
  it('builds the header and the current tiles', () => {
    const m = build(answer());
    expect(m.header).toEqual({ name: 'Alpha rollout', meta: 'Acme · Acme POT · owner Eva Verdi' });
    expect(m.tiles).toMatchObject({
      stage: 'Committed', stageText: 'Committed', fee: eur(120000), feeOriginal: null,
      since: 'Nov 10, 2026', sinceSub: 'History starts Oct 1, 2026',
    });
  });
  it('says No POT and omits a null owner', () => {
    const m = build(answer({ pot: null, ownerName: null }));
    expect(m.header.meta).toBe('Acme · No POT');
  });
  it('shows the original amount for a non-EUR currency', () => {
    const m = build(answer({ current: { ...answer().current, currency: 'USD', feeOriginal: 130000, feeEur: 120000 } }));
    expect(m.tiles.fee).toBe(eur(120000));
    expect(m.tiles.feeOriginal).toBe(usd(130000));
  });
  it('handles a deal that is no longer in the pipeline', () => {
    const m = build(answer({ current: null, inStageSince: { date: null, recorded: false }, events: [snap('2026-11-30')] }));
    expect(m.tiles).toMatchObject({ stage: null, stageText: 'Not in the pipeline', fee: '—', feeOriginal: null });
    expect(m.costGridHref).toBeNull();
    expect(m.items.some(i => i.kind === 'today')).toBe(false);
  });
  it('says Not recorded with and without a history start', () => {
    const none = { date: null, recorded: false };
    expect(build(answer({ inStageSince: none })).tiles).toMatchObject({ since: 'Not recorded', sinceSub: 'History starts Oct 1, 2026' });
    expect(build(answer({ inStageSince: none, historyStartsAt: null })).tiles)
      .toMatchObject({ since: 'Not recorded', sinceSub: 'No history recorded' });
  });
  it('links the cost grid of the current version', () => {
    expect(build(answer()).costGridHref).toBe('/costgrid.html?cgId=cg%201&verId=v1');
  });
});

describe('items', () => {
  const events = [
    stage('2026-11-10T09:30:00.000Z'),
    snap('2026-10-31', { kind: 'on_request', label: 'Board prep', weight: null }),
    snap('2026-09-30'),
    published('2026-09-15T10:00:00.000Z'),
  ];
  it('lists today first, then the events newest first, with the texts of the spec', () => {
    const m = build(answer({ events }));
    expect(m.items.map(i => i.kind)).toEqual(['today', 'stage', 'snapshot', 'snapshot', 'published']);
    expect(m.items[0]).toMatchObject({ dateText: 'Dec 21, 2026', title: 'today', stage: 'Committed', fee: eur(120000) });
    expect(m.items[1]).toMatchObject({
      dateText: 'Nov 10, 2026', title: 'stage change', stage: 'Committed', fee: eur(120000),
      sub: 'Moved by Ada Rossi · fee ' + eur(100000) + ' → ' + eur(120000),
    });
    expect(m.items[2]).toMatchObject({ dateText: 'Oct 31, 2026', title: 'on-request snapshot · Board prep', sub: '' });
    expect(m.items[3]).toMatchObject({ title: 'month-end snapshot', sub: 'Weight in force 70%', fee: eur(100000), stage: 'Expected' });
    expect(m.items[4]).toMatchObject({ title: 'created', sub: 'Published by Ada Rossi', stage: 'SIP', fee: eur(90000) });
  });
  it('writes unknown user when the name is null', () => {
    const m = build(answer({ events: [stage('2026-11-10T09:30:00Z', { by: null }), published('2026-09-15T10:00:00Z', { by: null })] }));
    expect(m.items[1].sub).toMatch(/^Moved by unknown user · fee/);
    expect(m.items[2].sub).toBe('Published by unknown user');
  });
  it('shows version labels only when the events span two versions', () => {
    const one = build(answer({ events: [stage('2026-11-10T09:30:00Z')] }));
    expect(one.items[1].title).toBe('stage change');
    const two = build(answer({ events: [stage('2026-11-10T09:30:00Z'), created('2026-10-20T09:00:00Z')] }));
    expect(two.items[1].title).toBe('stage change · v1');
    expect(two.items[2]).toMatchObject({ title: 'version v2 created', sub: 'by Bob Blu' });
    const single = build(answer({ events: [created('2026-10-20T09:00:00Z')] }));
    expect(single.items[1]).toMatchObject({ title: 'version created', sub: 'by Bob Blu' });
  });
  it('carries no weighted value', () => {
    const m = build(answer({ events }));
    for (const i of m.items) expect(Object.keys(i).some(k => /weighted/i.test(k))).toBe(false);
  });
});

describe('recordedFrom', () => {
  it('is set when history starts after the oldest entry', () => {
    const m = build(answer({ events: [stage('2026-11-10T09:30:00Z'), snap('2026-09-30')] }));
    expect(m.recordedFrom).toBe('Stage changes are recorded from Oct 1, 2026.');
  });
  it('is null when the log starts at or before the oldest entry, or is empty', () => {
    expect(build(answer({ events: [snap('2026-11-30')] })).recordedFrom).toBeNull();
    expect(build(answer({ historyStartsAt: null, events: [snap('2026-09-30')] })).recordedFrom).toBeNull();
  });
});

describe('line', () => {
  it('has one point only without history and says not enough', () => {
    const m = build(answer());
    expect(m.line.enough).toBe(false);
    expect(m.line.points).toHaveLength(1);
  });
  it('places points on a time scale, oldest left, higher fee higher up', () => {
    const m = build(answer({ events: [
      stage('2026-11-10T09:30:00Z'),
      snap('2026-10-31', { feeEur: 80000 }),
      published('2026-09-15T10:00:00Z', { fee: 90000 }),
    ] }));
    const p = m.line.points;
    expect(m.line.enough).toBe(true);
    expect(p.map(x => x.stage)).toEqual(['SIP', 'Expected', 'Committed', 'Committed']);
    expect(p[0].x).toBe(0);
    expect(p[p.length - 1].x).toBe(520);
    expect(p[1].x).toBeGreaterThan(p[0].x);
    expect(p[1].x).toBeLessThan(p[2].x);
    expect(p[1].y).toBeGreaterThan(p[0].y);
    for (const q of p) { expect(q.y).toBeGreaterThanOrEqual(0); expect(q.y).toBeLessThanOrEqual(90); }
    expect(p[1].title).toBe('Oct 31 · Expected · ' + eur(80000));
    expect(m.line.labels.length).toBeGreaterThanOrEqual(2);
  });
  it('never puts two date labels closer than 84 units and keeps the first and the last', () => {
    const m = build(answer({ events: [
      stage('2026-12-15T09:30:00Z'),
      published('2026-08-31T10:00:00Z', { fee: 90000 }),
      snap('2026-12-10', { feeEur: 80000 }),
    ] }));
    const l = m.line.labels;
    expect(l[0].x).toBe(0);
    expect(l[l.length - 1].x).toBe(520);
    for (let i = 1; i < l.length; i++) expect(l[i].x - l[i - 1].x).toBeGreaterThanOrEqual(84);
  });
});

describe('days and gaps', () => {
  it('reads in stage since from a timestamp', () => {
    const m = build(answer({ inStageSince: { date: '2026-11-10T09:30:00.000Z', recorded: true } }));
    expect(m.tiles.since).toBe('Nov 10, 2026');
  });
  it('turns a timestamp into its Europe/Rome day', () => {
    const m = build(answer({
      inStageSince: { date: '2026-11-10T23:30:00.000Z', recorded: true },
      historyStartsAt: '2026-10-01T22:30:00.000Z',
      events: [stage('2026-11-10T23:30:00.000Z')],
    }));
    expect(m.tiles.since).toBe('Nov 11, 2026');
    expect(m.tiles.sinceSub).toBe('History starts Oct 2, 2026');
    expect(m.items[1].dateText).toBe('Nov 11, 2026');
  });
  it('renders a dash for a missing fee', () => {
    const m = build(answer({ events: [stage('2026-11-10T09:30:00Z', { feeBefore: null, feeAfter: null }), published('2026-09-15T10:00:00Z', { fee: null })] }));
    expect(m.items[1].sub).toBe('Moved by Ada Rossi · fee — → —');
    expect(m.items[1].fee).toBe('—');
    expect(m.items[2].fee).toBe('—');
  });
});

describe('header without a client or a name', () => {
  it('writes No client instead of the word null', () => {
    const m = build(answer({ clientName: null }));
    expect(m.header.meta).toBe('No client · Acme POT · owner Eva Verdi');
    expect(m.header.meta).not.toMatch(/null|undefined/);
  });
  it('falls back to a name when the proposal has none', () => {
    expect(build(answer({ proposalName: null })).header.name).toBe('Untitled proposal');
  });
});

describe('order of events by instant', () => {
  it('puts the snapshot of a Rome day after every event of it, and an event just after Rome midnight after the day before', () => {
    const m = build(answer({
      events: [
        stage('2026-12-20T23:30:00.000Z', { to: 'Anticipated' }),   // 00:30 on Dec 21 in Rome
        stage('2026-12-21T10:00:00.000Z', { to: 'Committed' }),
        snap('2026-12-21'),
        snap('2026-12-20'),
      ],
    }));
    const order = m.items.filter(i => i.kind !== 'today').map(i => i.kind + ':' + i.stage);
    expect(order).toEqual(['snapshot:Expected', 'stage:Committed', 'stage:Anticipated', 'snapshot:Expected']);
    const dates = m.items.filter(i => i.kind !== 'today').map(i => i.dateText);
    expect(dates).toEqual(['Dec 21, 2026', 'Dec 21, 2026', 'Dec 21, 2026', 'Dec 20, 2026']);
  });
});

describe('weighted', () => {
  const a = () => answer({
    current: { versionId: 'v1', versionLabel: 'v1', stage: 'Committed', pipelineYear: 2026, currency: 'EUR', feeOriginal: 120000, feeEur: 120000, weight: 100 },
    events: [
      snap('2026-10-31', { stage: 'Expected', feeEur: 100000, weight: 70 }),
      snap('2026-11-30', { stage: 'Expected', feeEur: 100000, weight: 60 }),
      published('2026-10-01T08:00:00.000Z', { stage: 'Canceled', fee: 50000, weight: null }),
    ],
  });
  const wb = (x) => buildDealHistory(x, { todayIso: '2026-12-21', currencies: C, weighted: true });

  it('weighs each entry with its own weight; a null weight stays real', () => {
    const r = wb(a());
    const fees = r.items.filter((i) => i.kind === 'snapshot').map((i) => i.fee);
    expect(fees).toContain(eur(70000));
    expect(fees).toContain(eur(60000));
    expect(r.items.find((i) => i.kind === 'published').fee).toBe(eur(50000));
    expect(JSON.stringify(r)).not.toContain('NaN');
  });
  it('weighs the tile and the line points, titles carry the real amount', () => {
    const x = a();
    x.current.stage = 'Expected'; x.current.weight = 50;
    const r = wb(x);
    expect(r.tiles.fee).toBe(eur(60000));
    expect(r.tiles.feeTitle).toBe(`${eur(60000)} weighted · ${eur(120000)} real`);
    expect(r.line.points.some((p) => p.title.includes(`${eur(70000)} weighted · ${eur(100000)} real`))).toBe(true);
  });
  it('labels the before → after sub line "Real fee" only in Weighted', () => {
    const x = answer({ events: [stage('2026-11-10T09:00:00.000Z', { weight: 100 })] });
    const sub = (m) => m.items.find((i) => i.kind === 'stage').sub;
    expect(sub(wb(x))).toBe('Moved by Ada Rossi · Real fee ' + eur(100000) + ' → ' + eur(120000));
    expect(sub(build(x))).toBe('Moved by Ada Rossi · fee ' + eur(100000) + ' → ' + eur(120000));
  });
  it('weighted false is the output of today', () => {
    const x = a();
    expect(buildDealHistory(x, { todayIso: '2026-12-21', currencies: C, weighted: false }))
      .toEqual(buildDealHistory(x, { todayIso: '2026-12-21', currencies: C }));
    expect(build(x).tiles.fee).toBe(eur(120000));
  });
});
