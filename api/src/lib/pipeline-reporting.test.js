const test = require('node:test');
const assert = require('node:assert/strict');
const { targetInForce, weightedAmount, toBeIdentified, coverage, validateWeights } = require('./pipeline-reporting');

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
