const test = require('node:test');
const assert = require('node:assert/strict');
const { buildYearGrid } = require('./pipeline-year-grid');

function row(id, o = {}) {
  return {
    costGridId: id, proposalName: o.name || `Deal ${id}`, stage: o.stage || 'SIP', clientId: o.clientId || 'c1',
    clientName: o.clientName || 'Client 1', currency: o.currency || 'EUR',
    feeOriginal: o.feeOriginal === undefined ? 1000 : o.feeOriginal,
    feeEur: o.feeEur === undefined ? 1000 : o.feeEur,
    pipelineYear: o.pipelineYear === undefined ? 2026 : o.pipelineYear,
  };
}
function snap(asOf, rows, takenAt) {
  return { snapshotId: `s-${asOf}${takenAt || ''}`, asOf, takenAt: takenAt || `${asOf}T22:00:00Z`, rows };
}
const grid = (o) => buildYearGrid({ year: 2026, todayIso: '2026-12-31', monthEnds: [], live: [], ...o });

test('always 12 months; a snapshot of another year is ignored; unrecorded months are null', () => {
  const g = grid({ todayIso: '2027-03-01', monthEnds: [snap('2025-12-31', [row('a')]), snap('2026-02-28', [row('a')])] });
  assert.equal(g.year, 2026);
  assert.equal(g.months.length, 12);
  assert.deepEqual(g.months.map((m) => m.month), [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
  assert.equal(g.months[1].source, 'snapshot');
  assert.equal(g.months[1].asOf, '2026-02-28');
  assert.equal(g.months[0].source, null);
  assert.equal(g.months[0].snapshotId, null);
  assert.equal(g.deals.length, 1);
  assert.equal(g.deals[0].cells[0], null);
  assert.equal(g.deals[0].cells[1].stage, 'SIP');
  assert.equal(g.deals[0].cells[2], null);
});

test('Today: month without its own snapshot reads the live rows', () => {
  const live = [row('a', { stage: 'Committed' }), row('b', { pipelineYear: 2027 })];
  const g = grid({ todayIso: '2026-05-14', monthEnds: [snap('2026-04-30', [row('a')])], live });
  assert.deepEqual(g.months[4], { month: 5, asOf: '2026-05-14', snapshotId: null, source: 'today' });
  assert.equal(g.deals.length, 1);
  assert.equal(g.deals[0].cells[4].stage, 'Committed');
  assert.equal(g.deals[0].current.month, 5);
  assert.equal(g.months.filter((m) => m.source === 'today').length, 1);
});

test('Today: the month snapshot wins over live; another year has no Today', () => {
  const m = [snap('2026-05-31', [row('a', { stage: 'Expected' })])];
  const g = grid({ todayIso: '2026-05-14', monthEnds: m, live: [row('a', { stage: 'Committed' })] });
  assert.equal(g.months[4].source, 'snapshot');
  assert.equal(g.deals[0].cells[4].stage, 'Expected');
  const g2 = buildYearGrid({ year: 2027, todayIso: '2026-05-14', monthEnds: [], live: [row('a', { pipelineYear: 2027 })] });
  assert.equal(g2.months.some((x) => x.source === 'today'), false);
  assert.deepEqual(g2.baseline, { asOf: '2026-05-14', source: 'today' });
  assert.equal(g2.deals.length, 1);
});

test('1 January: Today in January, no 2025 column, only live rows', () => {
  const g = grid({ todayIso: '2026-01-01', monthEnds: [snap('2025-12-31', [row('old')])], live: [row('a')] });
  assert.equal(g.months[0].source, 'today');
  assert.equal(g.months[0].asOf, '2026-01-01');
  assert.equal(g.months.length, 12);
  assert.equal(g.months.filter((m) => m.source).length, 1);
  assert.deepEqual(g.deals.map((d) => d.costGridId), ['a']);
});

test('two month_end snapshots in one month: the latest asOf, then takenAt, wins', () => {
  const a = snap('2026-03-30', [row('a', { stage: 'SIP' })]);
  const b = snap('2026-03-31', [row('a', { stage: 'Expected' })]);
  const g = grid({ monthEnds: [b, a] });
  assert.equal(g.months[2].asOf, '2026-03-31');
  assert.equal(g.months[2].snapshotId, b.snapshotId);
  assert.equal(g.deals[0].cells[2].stage, 'Expected');
  const c = snap('2026-03-31', [row('a', { stage: 'Committed' })], '2026-04-02T10:00:00Z');
  const g2 = grid({ monthEnds: [c, b, a] });
  assert.equal(g2.months[2].snapshotId, c.snapshotId);
});

test('appearing, canceled, other-year and disappearing deals', () => {
  const mk = (m, rows) => snap(`2026-${m}-28`, rows);
  const g = grid({
    monthEnds: [
      mk('03', [row('a')]),
      mk('04', [row('a'), row('b')]),
      mk('06', [row('a', { stage: 'Canceled' }), row('b')]),
      mk('07', [row('a', { stage: 'Canceled' }), row('b', { pipelineYear: 2027 })]),
      mk('08', [row('a', { stage: 'Canceled' })]),
    ],
  });
  const a = g.deals.find((d) => d.costGridId === 'a');
  const b = g.deals.find((d) => d.costGridId === 'b');
  assert.equal(b.cells[2], null);
  assert.equal(b.cells[3].stage, 'SIP');
  assert.equal(b.cells[4], null);
  assert.equal(a.cells[5].stage, 'Canceled');
  assert.equal(b.cells[6], null);
  assert.equal(b.cells[7], null);
  assert.equal(b.current.month, 6);
  assert.equal(a.current.month, 8);
  assert.equal(a.cells.length, 12);
});

test('feeChanged: original fee, currency, not the EUR rate; skips null cells and unrecorded months', () => {
  const g = grid({
    monthEnds: [
      snap('2026-01-31', [row('a'), row('b'), row('c')]),
      snap('2026-02-28', [row('a', { feeOriginal: 2000 }), row('b', { currency: 'USD' }), row('c', { feeEur: 900 })]),
      snap('2026-04-30', [row('a', { feeOriginal: 2000 })]),
      snap('2026-06-30', [row('a', { feeOriginal: 3000 })]),
    ],
  });
  const by = (id) => g.deals.find((d) => d.costGridId === id).cells;
  assert.equal(by('a')[0].feeChanged, false);
  assert.equal(by('a')[1].feeChanged, true);
  assert.equal(by('a')[3].feeChanged, false);
  assert.equal(by('a')[5].feeChanged, true);
  assert.equal(by('b')[1].feeChanged, true);
  assert.equal(by('c')[1].feeChanged, false);
  const g2 = grid({
    monthEnds: [
      snap('2026-01-31', [row('a')]),
      snap('2026-02-28', [row('b')]),
      snap('2026-03-31', [row('a', { feeOriginal: 5 })]),
    ],
  });
  assert.equal(g2.deals.find((d) => d.costGridId === 'a').cells[2].feeChanged, true);
});

test('upcoming year: a baseline from the live rows of that year, months stay twelve and unrecorded', () => {
  const live = [row('a', { pipelineYear: 2027, stage: 'Expected', feeOriginal: 500, feeEur: 500 }), row('b', { pipelineYear: 2026 })];
  const g = buildYearGrid({ year: 2027, todayIso: '2026-12-22', monthEnds: [], live });
  assert.deepEqual(g.baseline, { asOf: '2026-12-22', source: 'today' });
  assert.equal(g.months.length, 12);
  assert.equal(g.months.every((m) => m.source === null), true);
  assert.deepEqual(g.deals.map((d) => d.costGridId), ['a']);
  assert.deepEqual(g.deals[0].baselineCell, { stage: 'Expected', currency: 'EUR', feeOriginal: 500, feeEur: 500, feeChanged: false });
  assert.equal(g.deals[0].cells.every((c) => c === null), true);
  assert.deepEqual(g.deals[0].current, { stage: 'Expected', feeOriginal: 500, feeEur: 500, month: 0 });
});

test('upcoming year: a month snapshot after the baseline compares its fee with the baseline', () => {
  const live = [row('a', { pipelineYear: 2027, feeOriginal: 500 })];
  const g = buildYearGrid({
    year: 2027, todayIso: '2026-12-22', live,
    monthEnds: [snap('2027-01-31', [row('a', { pipelineYear: 2027, feeOriginal: 900, feeEur: 900, stage: 'Committed' })])],
  });
  assert.equal(g.deals[0].baselineCell.stage, 'SIP');
  assert.equal(g.deals[0].cells[0].feeChanged, true);
  assert.deepEqual(g.deals[0].current, { stage: 'Committed', feeOriginal: 900, feeEur: 900, month: 1 });
});

test('upcoming year: a deal only in a snapshot has no baseline cell', () => {
  const g = buildYearGrid({
    year: 2027, todayIso: '2026-12-22', live: [],
    monthEnds: [snap('2027-02-28', [row('a', { pipelineYear: 2027 })])],
  });
  assert.equal(g.deals[0].baselineCell, null);
  assert.equal(g.deals[0].cells[1].feeChanged, false);
});

test('current and past years have no baseline; every deal has baselineCell null', () => {
  const live = [row('a', { pipelineYear: 2026 })];
  const cur = buildYearGrid({ year: 2026, todayIso: '2026-05-14', monthEnds: [], live });
  assert.equal(cur.baseline, null);
  assert.equal(cur.deals[0].baselineCell, null);
  const past = buildYearGrid({ year: 2025, todayIso: '2026-05-14', monthEnds: [snap('2025-03-31', [row('a', { pipelineYear: 2025 })])], live });
  assert.equal(past.baseline, null);
  assert.equal(past.deals[0].baselineCell, null);
});

test('deal only in snapshots (deleted proposal): row kept, current from the last snapshot; sorted by name then id', () => {
  const g = grid({
    todayIso: '2026-12-31',
    monthEnds: [snap('2026-01-31', [row('z', { name: 'Gone', stage: 'Expected', clientName: 'Old client' }), row('y', { name: 'Alpha' }), row('x', { name: 'Alpha' })])],
    live: [row('y', { name: 'Alpha' })],
  });
  assert.deepEqual(g.deals.map((d) => d.costGridId), ['x', 'y', 'z']);
  const z = g.deals[2];
  assert.equal(z.name, 'Gone');
  assert.equal(z.clientName, 'Old client');
  assert.equal(z.currency, 'EUR');
  assert.deepEqual(z.current, { stage: 'Expected', feeOriginal: 1000, feeEur: 1000, month: 1 });
  assert.equal(z.cells[11], null);
});

test('every cell carries the currency of its own month, the baseline cell too', () => {
  const g = buildYearGrid({
    year: 2027, todayIso: '2026-12-22', live: [row('a', { pipelineYear: 2027, currency: 'GBP' })],
    monthEnds: [
      snap('2027-01-31', [row('a', { pipelineYear: 2027, currency: 'EUR' })]),
      snap('2027-02-28', [row('a', { pipelineYear: 2027, currency: 'USD' })]),
    ],
  });
  const d = g.deals[0];
  assert.equal(d.baselineCell.currency, 'GBP');
  assert.equal(d.cells[0].currency, 'EUR');
  assert.equal(d.cells[1].currency, 'USD');
  assert.equal(d.cells[1].feeChanged, true);
});
