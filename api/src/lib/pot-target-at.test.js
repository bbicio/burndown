const test = require('node:test');
const assert = require('node:assert/strict');
const { potTargetAt } = require('./pot-target-at');

const pot = { amount: 300, created_at: '2026-01-05T09:00:00Z' };
const history = [
  { old_value: 100, new_value: 200, changed_at: '2026-11-10T10:00:00Z' },
  { old_value: 200, new_value: 300, changed_at: '2026-12-05T10:00:00Z' },
];

test('without history the target is the current amount', () => {
  assert.equal(potTargetAt({ amount: 500, created_at: '2026-01-05T09:00:00Z' }, [], '2026-06-30'), 500);
});

test('a null date (Today) answers the current amount', () => {
  assert.equal(potTargetAt(pot, history, null), 300);
});

test('the last change within the date gives its new value', () => {
  assert.equal(potTargetAt(pot, history, '2026-11-30'), 200);
});

test('a date after every change gives the last new value', () => {
  assert.equal(potTargetAt(pot, history, '2026-12-10'), 300);
});

test('a date before every change gives the old value of the first later row', () => {
  assert.equal(potTargetAt(pot, history, '2026-11-01'), 100);
});

test('history given out of order is read in time order', () => {
  assert.equal(potTargetAt(pot, [history[1], history[0]], '2026-11-30'), 200);
});

test('a POT created after the date does not exist then', () => {
  const late = { amount: 300, created_at: '2026-12-01T09:00:00Z' };
  assert.equal(potTargetAt(late, [], '2026-11-30'), null);
});

test('a change at 23:30 UTC on the day belongs to the next Rome day', () => {
  const h = [{ old_value: 100, new_value: 200, changed_at: '2026-11-10T23:30:00Z' }];
  const p = { amount: 200, created_at: '2026-01-05T09:00:00Z' };
  assert.equal(potTargetAt(p, h, '2026-11-10'), 100);
  assert.equal(potTargetAt(p, h, '2026-11-11'), 200);
});

test('in summer time a change at 21:30 UTC is the same Rome day and one at 22:30 UTC the next', () => {
  const h = [{ old_value: 100, new_value: 200, changed_at: '2026-07-14T21:30:00Z' }];
  const p = { amount: 200, created_at: '2026-01-05T09:00:00Z' };
  assert.equal(potTargetAt(p, h, '2026-07-14'), 200);
  const h2 = [{ old_value: 100, new_value: 200, changed_at: '2026-07-14T22:30:00Z' }];
  assert.equal(potTargetAt(p, h2, '2026-07-14'), 100);
});

test('a POT created at 23:30 UTC on the date is created the next Rome day', () => {
  const p = { amount: 50, created_at: '2026-11-10T23:30:00Z' };
  assert.equal(potTargetAt(p, [], '2026-11-10'), null);
  assert.equal(potTargetAt(p, [], '2026-11-11'), 50);
});

test('a first row with a null old value and no earlier row falls back to the current amount', () => {
  const h = [{ old_value: null, new_value: 200, changed_at: '2026-11-10T10:00:00Z' }];
  assert.equal(potTargetAt({ amount: 200, created_at: '2026-01-05T09:00:00Z' }, h, '2026-11-01'), 200);
});

test('on 2026-11-30 a change at 22:30Z (23:30 Rome) applies and one at 23:30Z (00:30 on Dec 1 Rome) does not', () => {
  const p = { amount: 200, created_at: '2026-01-05T09:00:00Z' };
  const inside = [{ old_value: 100, new_value: 200, changed_at: '2026-11-30T22:30:00Z' }];
  const outside = [{ old_value: 100, new_value: 200, changed_at: '2026-11-30T23:30:00Z' }];
  assert.equal(potTargetAt(p, inside, '2026-11-30'), 200);
  assert.equal(potTargetAt(p, outside, '2026-11-30'), 100);
});
