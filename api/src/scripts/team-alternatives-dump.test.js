const test = require('node:test');
const assert = require('node:assert/strict');
const { parseArgs, formatTables } = require('./team-alternatives-dump');

const env = { SEED_URL: 'http://localhost', SEED_EMAIL: 'a@b.c', SEED_PASSWORD: 'secret-pw-123' };

test('parseArgs: projects, as-of and the environment', () => {
  const r = parseArgs(['Alpha', 'Beta Project', '--as-of', '2026-03-02'], env);
  assert.equal(r.ok, true);
  assert.deepEqual(r.projects, ['Alpha', 'Beta Project']);
  assert.equal(r.asOf, '2026-03-02');
  assert.equal(r.url, 'http://localhost');
});

test('parseArgs: no project, a bad date or a missing variable is a usage error that echoes no credential', () => {
  for (const bad of [parseArgs([], env), parseArgs(['A', '--as-of', '2026-02-30'], env), parseArgs(['A'], { SEED_URL: 'http://x' })]) {
    assert.equal(bad.ok, false);
    assert.ok(bad.usage.includes('Usage'));
    assert.ok(!bad.usage.includes('secret-pw-123') && !bad.usage.includes('a@b.c'));
  }
});

test('formatTables: one line per row in the order received, — for an empty table and a null family', () => {
  const tables = {
    alternative: [{ role: 'DEV', roleLabel: 'Developer', rows: [
      { name: 'Zed T', roleLabel: 'Project Manager', family: 'Tech', score: 41.2 },
      { name: 'Amy T', roleLabel: 'Account', family: null, score: 41.2 },
    ] }],
    available: [{ role: 'DEV', roleLabel: 'Developer', rows: [] }],
  };
  assert.deepEqual(formatTables('Alpha', tables), [
    'Alpha',
    '  alternative Developer: Zed T (Project Manager, Tech, 41.2)',
    '  alternative Developer: Amy T (Account, —, 41.2)',
    '  available Developer: —',
  ]);
});
