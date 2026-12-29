const test = require('node:test');
const assert = require('node:assert/strict');
const { targetInForce, weightedAmount, toBeIdentified, coverage, validateWeights, weightsAt } = require('./pipeline-reporting');

const W = { sip: 1, expected: 70, anticipated: 90, committed: 100 };

test('targetInForce ignores a future revision', () => {
  const revs = [
    { amount: 100, effectiveDate: '2026-01-01', enteredAt: '2026-01-01T10:00:00Z' },
    { amount: 200, effectiveDate: '2027-01-01', enteredAt: '2026-06-01T10:00:00Z' }
  ];
  assert.equal(targetInForce(revs, '2026-12-18').amount, 100);
  assert.equal(targetInForce(revs, '2027-01-01').amount, 200);
});

test('targetInForce on the same date picks the revision entered last', () => {
  const revs = [
    { amount: 100, effectiveDate: '2026-03-01', enteredAt: '2026-03-01T09:00:00Z' },
    { amount: 150, effectiveDate: '2026-03-01', enteredAt: '2026-03-01T11:00:00Z' }
  ];
  assert.equal(targetInForce(revs, '2026-03-01').amount, 150);
  assert.equal(targetInForce([...revs].reverse(), '2026-03-01').amount, 150);
});

test('targetInForce is null with no revision in force', () => {
  assert.equal(targetInForce([], '2026-12-18'), null);
  assert.equal(targetInForce([{ amount: 1, effectiveDate: '2027-01-01', enteredAt: '2026-01-01T00:00:00Z' }], '2026-12-18'), null);
});

test('weightedAmount sums total x weight / 100 over the four stages', () => {
  assert.equal(weightedAmount({ sip: 1000, expected: 1000, anticipated: 1000, committed: 1000 }, W), 2610);
});

test('toBeIdentified gap, over and surplus', () => {
  assert.deepEqual(toBeIdentified(100, 40), { gap: 60, over: false, surplus: 0 });
  assert.deepEqual(toBeIdentified(100, 130), { gap: 0, over: true, surplus: 30 });
  assert.equal(toBeIdentified(null, 5).gap, null);
});

test('coverage rounds to two decimals and is null without a target', () => {
  assert.equal(coverage(1325, 1000), 1.33);
  assert.equal(coverage(5, null), null);
});

test('validateWeights accepts the defaults', () => {
  assert.equal(validateWeights(W), null);
});

test('validateWeights names the field and the preceding weight', () => {
  assert.deepEqual(validateWeights({ ...W, anticipated: 60 }), { field: 'anticipated', error: 'Must be at least 70%, the Expected weight.' });
});

test('validateWeights refuses out-of-range and non-integer values', () => {
  assert.equal(validateWeights({ ...W, committed: 101 }).field, 'committed');
  assert.equal(validateWeights({ ...W, sip: -1 }).field, 'sip');
  assert.equal(validateWeights({ ...W, sip: 1.5 }).field, 'sip');
  assert.equal(validateWeights({ ...W, expected: '70' }).field, 'expected');
});

test('targetAmountError accepts a positive EUR amount and refuses the rest', () => {
  const { targetAmountError } = require('./pipeline-reporting');
  assert.equal(targetAmountError(12000000), null);
  assert.equal(targetAmountError(0.01), null);
  for (const bad of [undefined, null, '1000', 0, -1, 100.123, 1e15, NaN, Infinity]) {
    assert.equal(typeof targetAmountError(bad), 'string', String(bad));
  }
});

const { lastMonthEnd, monthEndDue, isLate, aggregateDeals, snapshotLabelError, CATCH_UP_DAYS, LABEL_MAX } = require('./pipeline-reporting');
const { todayInRome } = require('./dates');

test('lastMonthEnd follows the Rome calendar day at the UTC/Rome midnight', () => {
  assert.equal(lastMonthEnd(todayInRome(new Date('2026-12-31T23:30:00Z'))), '2026-12-31');
  assert.equal(lastMonthEnd(todayInRome(new Date('2026-12-31T22:30:00Z'))), '2026-11-30');
  assert.equal(lastMonthEnd('2028-03-10'), '2028-02-29');
});

test('monthEndDue inside and outside the 7-day window', () => {
  assert.equal(CATCH_UP_DAYS, 7);
  assert.deepEqual(monthEndDue({ today: '2027-01-01', hasSnapshot: false, hasFailure: false }), { due: true, asOf: '2026-12-31' });
  assert.equal(monthEndDue({ today: '2027-01-07', hasSnapshot: false, hasFailure: false }).due, true);
  assert.deepEqual(monthEndDue({ today: '2027-01-08', hasSnapshot: false, hasFailure: false }), { due: false, asOf: '2026-12-31' });
});

test('monthEndDue is not due with a snapshot or a recorded failure', () => {
  assert.equal(monthEndDue({ today: '2027-01-01', hasSnapshot: true, hasFailure: false }).due, false);
  assert.equal(monthEndDue({ today: '2027-01-01', hasSnapshot: false, hasFailure: true }).due, false);
});

test('isLate at the Rome day boundary', () => {
  assert.equal(isLate('2026-11-30', '2026-12-01T22:59:00Z'), false);
  assert.equal(isLate('2026-11-30', '2026-12-01T23:00:00Z'), true);
  assert.equal(isLate('2026-10-31', '2026-11-03T07:30:00Z'), true);
  assert.equal(isLate('2026-11-30', new Date('2026-11-30T10:00:00Z')), false);
});

test('aggregateDeals keeps Canceled out of total and weighted', () => {
  const rows = [
    { stage: 'SIP', feeEur: 1000 }, { stage: 'Expected', feeEur: 1000 }, { stage: 'Anticipated', feeEur: 1000 },
    { stage: 'Committed', feeEur: 1000 }, { stage: 'Canceled', feeEur: 500 }
  ];
  const r = aggregateDeals(rows, W);
  assert.equal(r.total, 4000);
  assert.equal(r.weighted, 2610);
  assert.deepEqual(r.stages.Canceled, { count: 1, total: 500 });
  assert.deepEqual(r.stages.SIP, { count: 1, total: 1000 });
});

test('aggregateDeals of no rows is all zeros', () => {
  const r = aggregateDeals([], W);
  assert.equal(r.total, 0);
  assert.equal(r.weighted, 0);
  for (const s of ['SIP', 'Expected', 'Anticipated', 'Committed', 'Canceled']) assert.deepEqual(r.stages[s], { count: 0, total: 0 });
});

test('aggregateDeals sums cents without float drift', () => {
  const r = aggregateDeals([{ stage: 'SIP', feeEur: 0.1 }, { stage: 'SIP', feeEur: 0.2 }], W);
  assert.equal(r.stages.SIP.total, 0.3);
  assert.equal(r.total, 0.3);
});

test('snapshotLabelError', () => {
  assert.equal(LABEL_MAX, 80);
  assert.equal(snapshotLabelError(undefined), null);
  assert.equal(snapshotLabelError(null), null);
  assert.equal(snapshotLabelError(''), null);
  assert.equal(snapshotLabelError('   '), null);
  assert.equal(snapshotLabelError('x'.repeat(80)), null);
  assert.equal(snapshotLabelError('x'.repeat(81)), 'Label must be at most 80 characters.');
  assert.equal(snapshotLabelError(42), 'Label must be text.');
});

test('weightsAt picks the latest row in force at the instant, boundary included', () => {
  const history = [
    { sip: 1, expected: 60, anticipated: 80, committed: 100, effectiveFrom: '2026-06-01T10:00:00Z' },
    { sip: 1, expected: 70, anticipated: 90, committed: 100, effectiveFrom: '-infinity' },
  ];
  const pick = (at) => weightsAt(history, at);
  assert.deepEqual(pick('2026-05-31T23:59:59Z'), { sip: 1, expected: 70, anticipated: 90, committed: 100 });
  assert.deepEqual(pick('2026-06-01T10:00:00Z'), { sip: 1, expected: 60, anticipated: 80, committed: 100 });
  assert.deepEqual(pick('2027-01-01T00:00:00Z'), { sip: 1, expected: 60, anticipated: 80, committed: 100 });
});

test('weightsAt reads the number -Infinity (as node-postgres returns it) in any position, and Date instances', () => {
  const base = { sip: 1, expected: 70, anticipated: 90, committed: 100, effectiveFrom: -Infinity };
  const later = { sip: 1, expected: 60, anticipated: 80, committed: 100, effectiveFrom: new Date('2026-06-01T10:00:00Z') };
  const before = { sip: 1, expected: 70, anticipated: 90, committed: 100 };
  const after = { sip: 1, expected: 60, anticipated: 80, committed: 100 };
  for (const history of [[base, later], [later, base]]) {
    assert.deepEqual(weightsAt(history, '2026-05-31T23:59:59Z'), before);
    assert.deepEqual(weightsAt(history, '2026-06-01T10:00:00Z'), after);
    assert.deepEqual(weightsAt(history, '2027-01-01T00:00:00Z'), after);
  }
});

test('weightsAt skips a row whose effectiveFrom is not a date', () => {
  const history = [{ sip: 5, expected: 5, anticipated: 5, committed: 5, effectiveFrom: 'garbage' }];
  assert.deepEqual(weightsAt(history, '2026-06-01T00:00:00Z'), W);
});

test('weightsAt of an empty history is the defaults', () => {
  assert.deepEqual(weightsAt([], '2026-06-01T00:00:00Z'), W);
  assert.deepEqual(weightsAt(undefined, '2026-06-01T00:00:00Z'), W);
});
