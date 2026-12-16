const test = require('node:test');
const assert = require('node:assert/strict');
const { buildWorld, rankInput } = require('./golden-world');
const { rankTeam } = require('../lib/team-ranking');

test('the world has the two projects and the people the cases need', () => {
  const w = buildWorld();
  assert.deepEqual(Object.keys(w.projects).sort(), ['kestrel', 'orion']);
  assert.deepEqual(w.projects.kestrel.requirement.tags, []);
  assert.ok(w.projects.orion.requirement.tags.some(t => t.label === 'Oncology'));
  for (const n of ['Wendy Writer', 'Dario Director', 'Abe Light', 'Zoe Deep', 'Paolo Project', 'Olivia Other',
                   'Ben Busy', 'Fay Free', 'Olga Onco', 'Nina Notag', 'Carla Copy'])
    assert.ok(w.resources.some(r => `${r.firstName} ${r.lastName}` === n), n);
});

test('rankTeam runs on every project of the world', () => {
  const w = buildWorld();
  for (const key of Object.keys(w.projects)) {
    const out = rankTeam(rankInput(w, key, { topN: 3 }));
    assert.ok(out.best.length > 0, key);
  }
});

test('today the account Director is an alternative of the Writer (the Kestrel defect)', () => {
  const out = rankTeam(rankInput(buildWorld(), 'kestrel', { topN: 5 }));
  const alt = out.alternative.find(s => s.role === 'MED - WRITER');
  assert.ok(alt.rows.some(r => r.name === 'Dario Director'));
});

test('rankInput resolves excludeNames to ids and refuses an unknown name', () => {
  const w = buildWorld();
  const input = rankInput(w, 'kestrel', {}, { excludeNames: ['wendy WRITER'] });
  assert.equal(input.excludedIds.size, 1);
  assert.throws(() => rankInput(w, 'kestrel', {}, { excludeNames: ['Nobody Here'] }), /Nobody Here/);
});
