const test = require('node:test');
const assert = require('node:assert/strict');
const { versionPhasingRows, projectPhasingRows } = require('./phasing');

// A db that fails the test if a query is sent: these cases must be refused or answered before any query.
const db = { query: () => { throw new Error('no query'); } };

test('versionPhasingRows refuses a filter without versionIds', async () => {
  await assert.rejects(() => versionPhasingRows(db, { year: 2026 }), /versionIds required/);
});
test('projectPhasingRows refuses a filter without versionIds', async () => {
  await assert.rejects(() => projectPhasingRows(db, { year: 2026, excludeStages: [] }), /versionIds required/);
});
test('an empty versionIds list answers [] without a query', async () => {
  assert.deepStrictEqual(await versionPhasingRows(db, { versionIds: [] }), []);
  assert.deepStrictEqual(await projectPhasingRows(db, { versionIds: [] }), []);
});
