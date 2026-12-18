const test = require('node:test');
const assert = require('node:assert/strict');
const { tickOnce } = require('./pipeline-snapshot-worker');

function fakes(stateValue, takeImpl) {
  const calls = { state: [], take: [] };
  return {
    calls,
    state: async (asOf) => { calls.state.push(asOf); return stateValue; },
    take: async (args) => { calls.take.push(args); return takeImpl ? takeImpl(args) : { snapshot: { id: 'x' } }; },
  };
}

test('the first tick after the month end takes it, automatic and without a user', async () => {
  const f = fakes({ hasSnapshot: false, failure: null });
  const r = await tickOnce({ now: new Date('2027-01-01T00:01:00+01:00'), state: f.state, take: f.take });
  assert.deepEqual(f.calls.state, ['2026-12-31']);
  assert.deepEqual(f.calls.take, [{ asOf: '2026-12-31', trigger: 'automatic', userId: null }]);
  assert.equal(r.ran, true);
  assert.equal(r.asOf, '2026-12-31');
});

test('a recorded failure is never retried automatically', async () => {
  const f = fakes({ hasSnapshot: false, failure: { attemptedAt: new Date(), error: 'boom' } });
  const r = await tickOnce({ now: new Date('2027-01-02T10:00:00+01:00'), state: f.state, take: f.take });
  assert.equal(f.calls.take.length, 0);
  assert.equal(r.ran, false);
});

test('an existing snapshot is not taken again', async () => {
  const f = fakes({ hasSnapshot: true, failure: null });
  const r = await tickOnce({ now: new Date('2027-01-01T00:01:00+01:00'), state: f.state, take: f.take });
  assert.equal(f.calls.take.length, 0);
  assert.equal(r.ran, false);
});

test('past the 7-day window the month end stays without snapshot', async () => {
  const f = fakes({ hasSnapshot: false, failure: null });
  const r = await tickOnce({ now: new Date('2027-01-09T10:00:00+01:00'), state: f.state, take: f.take });
  assert.equal(f.calls.take.length, 0);
  assert.equal(r.ran, false);
});

test('the month end follows the Rome day, not the UTC day', async () => {
  const f = fakes({ hasSnapshot: false, failure: null });
  await tickOnce({ now: new Date('2026-12-31T22:30:00Z'), state: f.state, take: f.take });   // still Dec 31 in Rome
  assert.deepEqual(f.calls.state, ['2026-11-30']);
  assert.equal(f.calls.take.length, 0);   // Nov 30 + 7 days is past
});

test('an error of the capture rejects tickOnce with the same error', async () => {
  const boom = new Error('capture failed');
  const f = fakes({ hasSnapshot: false, failure: null }, () => { throw boom; });
  await assert.rejects(tickOnce({ now: new Date('2027-01-01T00:01:00+01:00'), state: f.state, take: f.take }), boom);
});
