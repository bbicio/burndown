const test = require('node:test');
const assert = require('node:assert/strict');
const { buildWorld, rankInput } = require('./golden-world');
const { rankTeam, explainResource } = require('../lib/team-ranking');

test('the world has the three projects and the people the cases need', () => {
  const w = buildWorld();
  assert.deepEqual(Object.keys(w.projects).sort(), ['kestrel', 'lyra', 'orion']);
  assert.deepEqual(w.projects.kestrel.requirement.tags, []);
  assert.ok(w.projects.orion.requirement.tags.some(t => t.label === 'Oncology'));
  for (const n of ['Wendy Writer', 'Dario Director', 'Abe Light', 'Zoe Deep', 'Paolo Project', 'Olivia Other',
                   'Ben Busy', 'Fay Free', 'Olga Onco', 'Nina Notag', 'Carla Copy', 'Arturo Account', 'Stella Strategist', 'Mara Multi', 'Lena Lead'])
    assert.ok(w.resources.some(r => `${r.firstName} ${r.lastName}` === n), n);
});

test('rankTeam runs on every project of the world', () => {
  const w = buildWorld();
  for (const key of Object.keys(w.projects)) {
    const out = rankTeam(rankInput(w, key, { topN: 3 }));
    assert.ok(out.best.length > 0, key);
  }
});

test('the account Director owes his writer experience to the target only: once it is out he is no alternative', () => {
  const w = buildWorld();
  const out = rankTeam(rankInput(w, 'kestrel', { topN: 5 }));
  const alt = out.alternative.find(s => s.role === 'MED - WRITER');
  assert.equal(alt.rows.some(r => r.name === 'Dario Director'), false);
  const e = explainResource({ ...rankInput(w, 'kestrel'), name: 'Dario Director', roleCode: 'MED - WRITER' });
  assert.equal(e.usedInTable, null);
  assert.equal(e.reason, 'other family');                  // since cycle 2b the family filter speaks first
  assert.ok(e.score < 30);
  // Even with the target left in (the raw world) the topic weighted by hours keeps him out: 4 h per topic.
  const raw = explainResource({ ...rankInput(w, 'kestrel'), resources: w.resources, name: 'Dario Director', roleCode: 'MED - WRITER' });
  assert.equal(raw.usedInTable, null);
  assert.ok(raw.score < 30);
});

test('rankInput resolves excludeNames to ids and refuses an unknown name', () => {
  const w = buildWorld();
  const input = rankInput(w, 'kestrel', {}, { excludeNames: ['wendy WRITER'] });
  assert.equal(input.excludedIds.size, 1);
  assert.throws(() => rankInput(w, 'kestrel', {}, { excludeNames: ['Nobody Here'] }), /Nobody Here/);
});

test('the world roles carry the Master Data attributes and the two new people score at least 30 without the role', () => {
  const w = buildWorld();
  const info = rankInput(w, 'kestrel').roleInfo;
  assert.deepEqual(info.get('med - strategist'), { label: 'Medical Strategist', department: 'Medical', discipline: 'Medical science', family: 'Medical', seniority: 4 });
  const noFamily = { ...rankInput(w, 'kestrel'), roleInfo: new Map([...info].map(([k, v]) => [k, { ...v, family: 'Medical' }])) };
  for (const name of ['Arturo Account', 'Stella Strategist']) {
    const e = explainResource({ ...noFamily, name, roleCode: 'MED - WRITER' });
    assert.ok(e.score >= 30, `${name} ${e.score}`);
  }
});
