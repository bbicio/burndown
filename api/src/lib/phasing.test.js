const test = require('node:test');
const assert = require('node:assert/strict');
const {
  monthsBetween, distribute, phasingByVersion, clipToYear, projectMonths, roundMonth, phasingReading,
} = require('./phasing');

const YEAR_MONTHS = Array.from({ length: 12 }, (_, i) => `2086-${String(i + 1).padStart(2, '0')}`);

// ── monthsBetween ────────────────────────────────────────────────────────────
test('monthsBetween crosses the year boundary', () => {
  assert.deepStrictEqual(monthsBetween('208611', '208702'), ['2086-11', '2086-12', '2087-01', '2087-02']);
});
test('monthsBetween reads the first six characters: one month for two days of the same month', () => {
  assert.deepStrictEqual(monthsBetween('20860115', '20860120'), ['2086-01']);
});
test('monthsBetween is empty when a date is missing or shorter than six characters', () => {
  assert.deepStrictEqual(monthsBetween(null, '208602'), []);
  assert.deepStrictEqual(monthsBetween('2086', '208602'), []);
  assert.deepStrictEqual(monthsBetween('', ''), []);
});

// ── distribute ───────────────────────────────────────────────────────────────
test('distribute spreads the hours over the task months, not clipped to a year', () => {
  assert.deepStrictEqual(distribute(40, '208611', '208702', null, null),
    { '2086-11': 10, '2086-12': 10, '2087-01': 10, '2087-02': 10 });
});
test('distribute falls back to the version months for an undated task', () => {
  assert.deepStrictEqual(distribute(40, null, null, '208512', '208603'),
    { '2085-12': 10, '2086-01': 10, '2086-02': 10, '2086-03': 10 });
  assert.deepStrictEqual(distribute(40, '', '', '208512', '208603'),
    { '2085-12': 10, '2086-01': 10, '2086-02': 10, '2086-03': 10 });
});
test('distribute without any date yields nothing', () => {
  assert.deepStrictEqual(distribute(10, null, null, null, null), {});
});

// ── phasingByVersion ─────────────────────────────────────────────────────────
const verA = {
  version_id: 'A', cg_id: 'gA', cg_name: 'Grid A', currency: 'EUR', currency_rate: '1', version_label: 'v1',
  pipeline: 'Committed', client_id: 'c1', ver_start: '208512', ver_end: '208603', hourly_rate: '100',
};
const rowsA = [
  { ...verA, task_start: '20860101', task_end: '20860228', days: 20 },
  { ...verA, task_start: '', task_end: '', days: 40 },
];

test('phasingByVersion: the whole arc in the original currency, unrounded', () => {
  const v = phasingByVersion(rowsA).get('A');
  assert.deepStrictEqual(v.months, {
    '2085-12': { hours: 10, amount: 1000 },
    '2086-01': { hours: 20, amount: 2000 },
    '2086-02': { hours: 20, amount: 2000 },
    '2086-03': { hours: 10, amount: 1000 },
  });
  assert.equal(v.cgId, 'gA');
  assert.equal(v.versionId, 'A');
  assert.equal(v.name, 'Grid A');
  assert.equal(v.versionLabel, 'v1');
  assert.equal(v.pipeline, 'Committed');
  assert.equal(v.clientId, 'c1');
  assert.equal(v.startDate, '208512');
});
test('phasingByVersion: a version whose rows have no dates is listed with no months', () => {
  const r = { ...verA, version_id: 'C', ver_start: null, ver_end: null, task_start: '', task_end: '', days: 10 };
  const v = phasingByVersion([r]).get('C');
  assert.deepStrictEqual(v.months, {});
  assert.equal(v.startDate, '');
  assert.equal(v.endDate, '');
});
test('phasingByVersion: a missing currency is EUR, a missing or zero rate is 1', () => {
  const m = phasingByVersion([
    { ...verA, version_id: 'x', currency: null, currency_rate: null, days: 4 },
    { ...verA, version_id: 'y', currency: 'USD', currency_rate: '0', days: 4 },
    { ...verA, version_id: 'z', currency: 'USD', currency_rate: '2', days: 4 },
  ]);
  assert.equal(m.get('x').currency, 'EUR');
  assert.equal(m.get('x').currencyRate, 1);
  assert.equal(m.get('y').currencyRate, 1);
  assert.equal(m.get('z').currencyRate, 2);
  assert.equal(m.get('z').months['2085-12'].amount, 100);   // original currency, not converted
});

// ── clipToYear ───────────────────────────────────────────────────────────────
test('clipToYear keeps only the months of the year', () => {
  const v = phasingByVersion(rowsA).get('A');
  assert.deepStrictEqual(Object.keys(clipToYear(v.months, 2086)), ['2086-01', '2086-02', '2086-03']);
  assert.deepStrictEqual(clipToYear({}, 2086), {});
});

// ── the cases of the former phasing-export.test.js ──────────────────────────
const base = {
  version_id: 'v', cg_name: 'Grid', version_label: 'V1', pipeline: 'Committed',
  ver_start: '20260101', ver_end: '20261231',
  task_start: '20260101', task_end: '20260331',
  days: 120, hourly_rate: '50',
};
test('the stored hours are spread over the task months without a x8 factor', () => {
  const v = phasingByVersion([base]).get('v');
  assert.deepStrictEqual(v.months['2026-01'], { hours: 40, amount: 2000 });
  assert.deepStrictEqual(v.months['2026-03'], { hours: 40, amount: 2000 });
  assert.equal(v.name, 'Grid');
  assert.equal(v.versionLabel, 'V1');
});
test('a row without task dates falls back to the version dates', () => {
  const r = { ...base, task_start: null, task_end: null, ver_start: '20260101', ver_end: '20260212', days: 80 };
  const v = phasingByVersion([r]).get('v');
  assert.deepStrictEqual(v.months['2026-01'], { hours: 40, amount: 2000 });
  assert.deepStrictEqual(v.months['2026-02'], { hours: 40, amount: 2000 });
});
test('a row with no dates at all yields no months', () => {
  const r = { ...base, task_start: null, task_end: null, ver_start: null, ver_end: null };
  const v = phasingByVersion([r]).get('v');
  assert.deepStrictEqual(v.months, {});
  assert.equal(v.startDate, '');
});
test('months outside the year are dropped by clipToYear', () => {
  const r = { ...base, task_start: '20251201', task_end: '20260131', days: 100 };
  const months = clipToYear(phasingByVersion([r]).get('v').months, 2026);
  assert.deepStrictEqual(Object.keys(months), ['2026-01']);
  assert.equal(months['2026-01'].hours, 50);
});
test('the version currency_rate is carried for the caller to convert, hours untouched', () => {
  const m = phasingByVersion([{ ...base, version_id: 'e', currency_rate: '1' }, { ...base, version_id: 'u', currency_rate: '1.1' }]);
  assert.equal(m.get('e').currencyRate, 1);
  assert.equal(m.get('u').currencyRate, 1.1);
  assert.ok(Math.abs(m.get('u').months['2026-01'].amount / m.get('u').currencyRate - 2000 / 1.1) < 1e-9);
  assert.equal(m.get('u').months['2026-01'].hours, 40);
});

test('phasingByVersion with { perRowRate: true } divides each row by the rate before summing, like the export always did', () => {
  const rows = [
    { ...base, version_id: 'u', currency_rate: '1.1', days: 7, hourly_rate: '33.3' },
    { ...base, version_id: 'u', currency_rate: '1.1', days: 13, hourly_rate: '47.7' },
  ];
  let expected = 0;
  for (const r of rows) expected += ((r.days / 3) * parseFloat(r.hourly_rate)) / 1.1;   // the former per-row order
  const m = phasingByVersion(rows, { perRowRate: true }).get('u').months['2026-01'];
  assert.strictEqual(m.amount, expected);
  assert.strictEqual(m.hours, 7 / 3 + 13 / 3);
  assert.equal(phasingByVersion(rows).get('u').months['2026-01'].amount > m.amount, true);   // default: original currency
});

// ── projectMonths ────────────────────────────────────────────────────────────
test('projectMonths turns YYYYMM keys into YYYY-MM and values into numbers', () => {
  assert.deepStrictEqual(projectMonths({ '208601': '1000', '208602': 500 }), { '2086-01': 1000, '2086-02': 500 });
  assert.deepStrictEqual(projectMonths({ '208601': 'x' }), { '2086-01': 0 });
});
test('projectMonths of no phasing is empty', () => {
  assert.deepStrictEqual(projectMonths(null), {});
  assert.deepStrictEqual(projectMonths(undefined), {});
});

// ── roundMonth ───────────────────────────────────────────────────────────────
test('roundMonth: hours to 1 decimal, amounts to 2, EUR = amount / rate', () => {
  assert.deepStrictEqual(roundMonth({ hours: 3.333, amount: 333.333 }, 2), { hours: 3.3, amountOriginal: 333.33, amountEur: 166.67 });
});
test('roundMonth: a zero or missing rate counts as 1', () => {
  for (const rate of [0, null, undefined, '0']) {
    const r = roundMonth({ hours: 1, amount: 10.005 }, rate);
    assert.equal(r.amountEur, r.amountOriginal, `rate ${rate}`);
  }
});
test('roundMonth: no hours stay null', () => {
  assert.deepStrictEqual(roundMonth({ hours: null, amount: 1000 }, 1), { hours: null, amountOriginal: 1000, amountEur: 1000 });
});

// ── phasingReading ───────────────────────────────────────────────────────────
const deal = (o) => ({ costGridId: 'g', versionId: 'v', proposalName: 'P', stage: 'Committed', currency: 'EUR', currencyRate: 1, ...o });
const row = (o) => ({ kind: 'proposal', entityId: 'v', costGridId: 'g', entityName: null, currency: null, month: '2086-01', hours: 10, amountOriginal: 1000, amountEur: 1000, ...o });

test('phasingReading: a Canceled deal with rows is listed but stays out of the totals', () => {
  const r = phasingReading({
    year: 2086, kind: 'proposal', phasingRecorded: true,
    deals: [deal({}), deal({ costGridId: 'gx', versionId: 'vx', proposalName: 'X', stage: 'Canceled' })],
    rows: [row({}), row({ entityId: 'vx', costGridId: 'gx', amountOriginal: 500, amountEur: 500, hours: 5 })],
  });
  assert.equal(r.entities.length, 2);
  const x = r.entities.find(e => e.entityId === 'vx');
  assert.equal(x.phased, true);
  assert.deepStrictEqual(x.months['2086-01'], { hours: 5, amountOriginal: 500, amountEur: 500 });
  assert.deepStrictEqual(r.totals['2086-01'], { hours: 10, amountEur: 1000 });
});
test('phasingReading: a proposal without rows is listed with phased false and no months', () => {
  const r = phasingReading({ year: 2086, kind: 'proposal', phasingRecorded: true, deals: [deal({})], rows: [] });
  assert.deepStrictEqual(r.entities, [{
    costGridId: 'g', entityId: 'v', name: 'P', stage: 'Committed', currency: 'EUR', currencyRate: 1, phased: false, months: {},
  }]);
  assert.deepStrictEqual(r.months, YEAR_MONTHS);
});
test('phasingReading: a month of another year is in neither months nor totals, but makes the entity phased', () => {
  const r = phasingReading({ year: 2086, kind: 'proposal', phasingRecorded: true, deals: [deal({})], rows: [row({ month: '2087-01' })] });
  assert.equal(r.entities[0].phased, true);
  assert.deepStrictEqual(r.entities[0].months, {});
  assert.ok(!('2087-01' in r.totals));
  assert.deepStrictEqual(r.totals['2086-01'], { hours: 0, amountEur: 0 });
});
test('phasingReading: a snapshot without phasing answers no entities and zero totals over twelve months', () => {
  const r = phasingReading({ year: 2086, kind: 'proposal', phasingRecorded: false, deals: [deal({})], rows: [] });
  assert.equal(r.phasingRecorded, false);
  assert.deepStrictEqual(r.entities, []);
  assert.deepStrictEqual(r.totals, Object.fromEntries(YEAR_MONTHS.map(m => [m, { hours: 0, amountEur: 0 }])));
});
test('phasingReading: projects come from the rows, with the project name and currency, hours null in the totals', () => {
  const r = phasingReading({
    year: 2086, kind: 'project', phasingRecorded: true,
    deals: [deal({ currency: 'USD', currencyRate: 2, stage: 'Anticipated' }), deal({ costGridId: 'g2', versionId: 'v2' })],
    rows: [
      row({ kind: 'project', entityId: 'p1', entityName: 'Proj 1', currency: 'USD', hours: null, amountOriginal: 1000, amountEur: 500 }),
      row({ kind: 'project', entityId: 'p1', entityName: 'Proj 1', currency: 'USD', hours: null, month: '2086-02', amountOriginal: 400, amountEur: 200 }),
    ],
  });
  assert.equal(r.entities.length, 1);   // the second deal has no project
  assert.deepStrictEqual(r.entities[0], {
    costGridId: 'g', entityId: 'p1', name: 'Proj 1', stage: 'Anticipated', currency: 'USD', currencyRate: 2, phased: true,
    months: {
      '2086-01': { hours: null, amountOriginal: 1000, amountEur: 500 },
      '2086-02': { hours: null, amountOriginal: 400, amountEur: 200 },
    },
  });
  assert.deepStrictEqual(r.totals['2086-01'], { hours: null, amountEur: 500 });
  assert.deepStrictEqual(r.totals['2086-03'], { hours: null, amountEur: 0 });
});
test('phasingReading: the projects of one deal are listed by entityId, whatever the order of the rows', () => {
  const p = (id) => row({ kind: 'project', entityId: id, entityName: id, currency: 'EUR', hours: null });
  const r = phasingReading({ year: 2086, kind: 'project', phasingRecorded: true, deals: [deal({})], rows: [p('pc'), p('pa'), p('pb')] });
  assert.deepStrictEqual(r.entities.map(e => e.entityId), ['pa', 'pb', 'pc']);
});
test('phasingReading: a project row of a deal outside the list is ignored', () => {
  const r = phasingReading({
    year: 2086, kind: 'project', phasingRecorded: true, deals: [deal({})],
    rows: [row({ kind: 'project', entityId: 'p9', costGridId: 'other', entityName: 'Other', currency: 'EUR', hours: null })],
  });
  assert.deepStrictEqual(r.entities, []);
});
test('phasingReading: an entity lists its months in calendar order, whatever the order of the rows', () => {
  const r = phasingReading({
    year: 2086, kind: 'proposal', phasingRecorded: true, deals: [deal({})],
    rows: [row({ month: '2086-03' }), row({ month: '2086-01' }), row({ month: '2086-02' })],
  });
  assert.deepStrictEqual(Object.keys(r.entities[0].months), ['2086-01', '2086-02', '2086-03']);
});
test('phasingReading: totals are sums of the rounded rows, without float noise', () => {
  const r = phasingReading({
    year: 2086, kind: 'proposal', phasingRecorded: true,
    deals: [deal({}), deal({ costGridId: 'g2', versionId: 'v2' }), deal({ costGridId: 'g3', versionId: 'v3' })],
    rows: [row({ amountEur: 0.1, hours: 0.1 }), row({ entityId: 'v2', costGridId: 'g2', amountEur: 0.2, hours: 0.2 }),
      row({ entityId: 'v3', costGridId: 'g3', amountEur: 0.4, hours: 0.4 })],
  });
  assert.deepStrictEqual(r.totals['2086-01'], { hours: 0.7, amountEur: 0.7 });
});
