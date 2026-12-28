const test = require('node:test');
const assert = require('node:assert/strict');
const { structureFee, stageEvents, inStageSince, daysInStage, romeDayEnd, eventInstant } = require('./deal-history');

test('a snapshot is the end of its Rome day, in summer and winter time', () => {
  assert.equal(new Date(romeDayEnd('2026-07-15')).toISOString(), '2026-07-15T21:59:59.999Z');
  assert.equal(new Date(romeDayEnd('2026-12-21')).toISOString(), '2026-12-21T22:59:59.999Z');
});

test('a same-day stage change sorts before the snapshot of that Rome day, one after midnight Rome sorts after the day before', () => {
  const snap = { type: 'snapshot', date: '2026-12-21' };
  assert.ok(eventInstant({ type: 'stage', at: '2026-12-21T20:00:00.000Z' }) < eventInstant(snap));
  assert.ok(eventInstant({ type: 'stage', at: '2026-12-20T23:30:00.000Z' }) > eventInstant({ type: 'snapshot', date: '2026-12-20' }));
});

// entityId = the cost-grid version, version = the change-log counter of that version.
let seq = 0;
function row(entityId, version, action, pipeline, roles, extra = {}) {
  seq += 1;
  return {
    entityId, version, id: seq, action,
    at: extra.at || `2026-01-${String(seq).padStart(2, '0')}T00:00:00Z`,
    userName: extra.userName === undefined ? 'Ann' : extra.userName,
    snapshot: {
      pipeline,
      label: 'Label',
      currency_rate: extra.currency_rate ?? 1,
      structure: roles ? { phases: [{ tasks: [{ roles }] }] } : undefined,
    },
  };
}
const fee = (n) => [{ days: 1, rate_override: n }];

test('structureFee: override, hourly fallback, currency rate', () => {
  const roles = [{ days: 2, rate_override: '100' }, { days: 1, rate_override: null, hourly_rate: 50 }];
  const structure = { phases: [{ tasks: [{ roles }] }] };
  assert.equal(structureFee({ currency_rate: 2, structure }), 125);
  assert.equal(structureFee({ currency_rate: 0, structure }), 250);
});

test('structureFee: no structure and rounding', () => {
  assert.equal(structureFee({ currency_rate: 1 }), 0);
  assert.equal(structureFee(null), 0);
  const roles = [{ days: 3, rate_override: 0.1 }];
  assert.equal(structureFee({ structure: { phases: [{ tasks: [{ roles }] }] } }), 0.3);
});

test('stageEvents: published and stage change, newest first', () => {
  const ev = stageEvents([
    row('v1', 1, 'create', 'Draft', fee(100)),
    row('v1', 2, 'update', 'SIP', fee(100)),
    row('v1', 3, 'update', 'Expected', fee(120)),
  ]);
  assert.equal(ev.length, 2);
  assert.equal(ev[0].type, 'stage');
  assert.equal(ev[0].from, 'SIP');
  assert.equal(ev[0].to, 'Expected');
  assert.equal(ev[0].feeBefore, 100);
  assert.equal(ev[0].feeAfter, 120);
  assert.equal(ev[1].type, 'published');
  assert.equal(ev[1].stage, 'SIP');
  assert.equal(ev[1].fee, 100);
  assert.equal(ev[1].by, 'Ann');
  assert.equal(ev[1].versionId, 'v1');
  assert.equal(ev[1].versionLabel, 'Label');
});

test('stageEvents: to Draft and delete give nothing; versionCreated; null by', () => {
  const ev = stageEvents([
    row('v1', 1, 'create', 'SIP', fee(10), { userName: null }),
    row('v1', 2, 'update', 'Draft', fee(10)),
    row('v1', 3, 'delete', 'Draft', fee(10)),
    row('v2', 1, 'create', 'Expected', fee(20)),
  ]);
  assert.deepEqual(ev.map((e) => e.type), ['versionCreated', 'versionCreated']);
  assert.ok(ev.some((e) => e.by === null && e.stage === 'SIP' && e.versionId === 'v1'));
  assert.ok(ev.some((e) => e.stage === 'Expected' && e.fee === 20));
});

test('stageEvents: versions are not mixed, input order is irrelevant', () => {
  const rows = [
    row('v1', 1, 'create', 'Expected', fee(1), { at: '2026-02-01T00:00:00Z' }),
    row('v2', 1, 'create', 'Draft', fee(1), { at: '2026-02-02T00:00:00Z' }),
    row('v2', 2, 'update', 'Committed', fee(1), { at: '2026-02-03T00:00:00Z' }),
    row('v1', 2, 'update', 'Committed', fee(1), { at: '2026-02-04T00:00:00Z' }),
  ];
  const a = stageEvents(rows);
  const b = stageEvents([rows[3], rows[1], rows[0], rows[2]]);
  assert.deepEqual(a, b);
  assert.equal(a.length, 3);
  const v2 = a.filter((e) => e.versionId === 'v2');
  assert.equal(v2.length, 1);
  assert.equal(v2[0].type, 'published');
  const v1 = a.find((e) => e.type === 'stage');
  assert.equal(v1.from, 'Expected');
  assert.equal(v1.versionId, 'v1');
});

test('inStageSince', () => {
  const ev = stageEvents([
    row('v1', 1, 'create', 'SIP', fee(1), { at: '2026-03-01T00:00:00Z' }),
    row('v1', 2, 'update', 'Expected', fee(1), { at: '2026-03-02T00:00:00Z' }),
    row('v2', 1, 'create', 'Committed', fee(1), { at: '2026-03-05T00:00:00Z' }),
  ]);
  assert.deepEqual(inStageSince(ev, 'v1', 'Expected'), { date: '2026-03-02T00:00:00Z', recorded: true });
  assert.deepEqual(inStageSince(ev, 'v2', 'Committed'), { date: '2026-03-05T00:00:00Z', recorded: true });
  assert.deepEqual(inStageSince(ev, 'v1', 'Committed'), { date: null, recorded: false });
  assert.deepEqual(inStageSince([], 'v1', 'SIP'), { date: null, recorded: false });
});

test('daysInStage: calendar days in Rome, never negative, DST-safe, not recorded', () => {
  assert.deepEqual(daysInStage('2026-12-01T10:00:00Z', '2026-12-01'), { day: '2026-12-01', days: 0, recorded: true });
  assert.deepEqual(daysInStage('2026-11-02T10:00:00Z', '2026-12-01'), { day: '2026-11-02', days: 29, recorded: true });
  assert.deepEqual(daysInStage('2026-10-24T12:00:00Z', '2026-10-26'), { day: '2026-10-24', days: 2, recorded: true });
  assert.deepEqual(daysInStage('2026-03-27T12:00:00Z', '2026-03-30'), { day: '2026-03-27', days: 3, recorded: true });
  // 23:30Z on the 1st is already the 2nd in Rome
  assert.deepEqual(daysInStage('2026-12-01T23:30:00Z', '2026-12-02'), { day: '2026-12-02', days: 0, recorded: true });
  assert.deepEqual(daysInStage('2026-11-30T23:30:00Z', '2026-12-01'), { day: '2026-12-01', days: 0, recorded: true });
  assert.equal(daysInStage('2026-12-05T10:00:00Z', '2026-12-01').days, 0);
  assert.deepEqual(daysInStage(null, '2026-12-01'), { day: null, days: null, recorded: false });
});

test('stageEvents: snapshots with only the pipeline (no structure) give events with fee 0', () => {
  const ev = stageEvents([
    row('v1', 1, 'create', 'SIP', undefined),
    row('v1', 2, 'update', 'Expected', undefined),
  ]);
  assert.equal(ev.length, 2);
  const stage = ev.find((e) => e.type === 'stage');
  assert.equal(stage.feeBefore, 0);
  assert.equal(stage.feeAfter, 0);
  assert.equal(ev.find((e) => e.type === 'versionCreated').fee, 0);
});
