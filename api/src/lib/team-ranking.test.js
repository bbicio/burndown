const test = require('node:test');
const assert = require('node:assert/strict');
const { rankTeam, explainResource, rationale } = require('./team-ranking');
const { isoDate } = require('./planning-calendar');

const asOf = isoDate('2099-01-10');
const role = {
  code: 'DEV', tasks: ['Data analysis'], soldHours: 120, consumedHours: 0, neededHours: 120, topics: [],
  window: { from: isoDate('2099-01-10'), to: isoDate('2099-02-01') },        // 4 non-past weeks (Mondays 01-05 current … 01-26)
};
const requirement = { projectId: 'p', name: 'Target', tags: [], roles: [role] };

const prof = (devHours, analysisHours) => ({
  version: 2, roles: [{ code: 'DEV', hours: devHours }], dimensions: {},
  projects: { P1: { name: 'Brand X', hours: analysisHours, tasks: [{ name: 'Data analysis', hours: analysisHours }] } }, topics: [],
});
const person = (id, first, roleCode, profile, status = 'active') =>
  ({ id, firstName: first, lastName: 'T', roleCode, status, profile });

const resources = [
  person('a', 'Alice', 'DEV', prof(400, 200)),
  person('b', 'Bob', 'DEV', prof(100, 20)),
  person('c', 'Cara', 'DEV', null),                       // no profile
  person('d', 'Dan', 'PM', prof(0, 150)),                 // other role, relevant task experience
  person('e', 'Eve', 'PM', prof(0, 1)),                   // other role, no relevant experience
  person('f', 'Fred', 'DEV', prof(400, 200), 'inactive'),
];
const busy = { weeks: { '2099-01-12': { hours: 60, isPast: false }, '2099-01-19': { hours: 60, isPast: false } } };
// roleInfo: Map lower-case code → { label, department, discipline, family, seniority }.
const info = entries => new Map(Object.entries(entries).map(([code, v]) => [code.toLowerCase(),
  { label: null, department: null, discipline: null, family: null, seniority: null, ...v }]));
const baseInfo = {
  DEV: { department: 'Tech', discipline: 'Development', family: 'Tech', seniority: 4 },
  PM: { department: 'Delivery', discipline: 'Project management', family: 'Tech', seniority: 4 },
};
const base = {
  requirement, resources, loads: new Map([['a', busy]]), asOf, params: { topN: 3, includeAlternatives: true },
  excludedIds: new Set(), projectHours: new Map([['b', 12]]), roleInfo: info(baseInfo),
};
const names = section => section[0].rows.map(r => r.name);

test('best: same role only, active only, by score; no-profile member listed with score 0 and a flag', () => {
  const { best } = rankTeam(base);
  assert.deepEqual(names(best), ['Alice T', 'Bob T', 'Cara T']);
  assert.equal(best[0].role, 'DEV');
  const cara = best[0].rows[2];
  assert.equal(cara.score, 0);
  assert.ok(cara.flags.includes('no actuals matched'));
  assert.ok(best[0].rows[1].score > 0 && best[0].rows[0].score > best[0].rows[1].score);
});

test('alternative: other roles only, needs a profile and score ≥ 30, role component excluded', () => {
  const { alternative } = rankTeam(base);
  assert.deepEqual(names(alternative), ['Dan T']);      // Eve < 30, Cara has no profile, DEV people are not "alternatives"
});

test('no-profile resources appear only in best (not alternative, not available)', () => {
  const { alternative, available } = rankTeam(base);
  assert.ok(!names(alternative).includes('Cara T'));
  assert.ok(!names(available).includes('Cara T'));
});

test('available: ordered by score × min(1, freeAvg / neededPerWeek); the busy expert drops below the free one', () => {
  const { available } = rankTeam(base);
  // neededPerWeek = 120 / 4 = 30 h; Alice's free weeks: 32, 0, 0, 32 → avg 16 → factor 16/30
  const alice = available[0].rows.find(r => r.name === 'Alice T');
  const bob = available[0].rows.find(r => r.name === 'Bob T');
  assert.equal(alice.freeAvg, 16);
  assert.equal(alice.freeMin, 0);
  assert.equal(bob.freeAvg, 32);
  assert.ok(Math.abs(alice.rank - Math.round(alice.score * (16 / 30) * 10) / 10) < 1e-9);
  assert.equal(bob.rank, bob.score);                    // 32 ≥ 30 → factor 1
  assert.equal(bob.hoursOnProject, 12);
});

test('excluded resources disappear from every table', () => {
  const r = rankTeam({ ...base, excludedIds: new Set(['a']) });
  for (const t of [r.best, r.alternative, r.available]) assert.ok(!names(t).includes('Alice T'));
});

test('params.roles selects roles (case-insensitive); unknown roles give no sections', () => {
  assert.equal(rankTeam({ ...base, params: { ...base.params, roles: ['dev'] } }).best.length, 1);
  assert.equal(rankTeam({ ...base, params: { ...base.params, roles: ['nope'] } }).best.length, 0);
});

test('includeAlternatives=false: no alternative table rows and the available pool is same-role only', () => {
  const r = rankTeam({ ...base, params: { ...base.params, includeAlternatives: false } });
  assert.deepEqual(r.alternative[0].rows, []);
  assert.ok(!names(r.available).includes('Dan T'));
});

test('minFreeHoursPerWeek filters the available table', () => {
  const r = rankTeam({ ...base, params: { ...base.params, minFreeHoursPerWeek: 20 } });
  assert.ok(!names(r.available).includes('Alice T'));
  assert.ok(names(r.available).includes('Bob T'));
});

test('requireTags keeps only resources with hours on that value', () => {
  const tagged = { ...prof(400, 200), dimensions: { market: { name: 'Market', values: [{ value: 'Italy', itemId: 'i', hours: 50 }] } } };
  const rs = [person('a', 'Alice', 'DEV', tagged), person('b', 'Bob', 'DEV', prof(100, 20))];
  const r = rankTeam({ ...base, resources: rs, params: { ...base.params, requireTags: [{ list: 'Market', value: 'Italy' }] } });
  assert.deepEqual(names(r.best), ['Alice T']);
});

test('topN limits every table; a role with nobody gets an explanatory note', () => {
  const one = rankTeam({ ...base, params: { ...base.params, topN: 1 } });
  assert.equal(one.best[0].rows.length, 1);
  const none = rankTeam({ ...base, resources: [person('d', 'Dan', 'PM', prof(0, 150))] });
  assert.deepEqual(none.best[0].rows, []);
  assert.match(none.best[0].note, /No active resource has this role/);
});

test('availability not computable (role without window): freeAvg null, factor 1, rationale says so', () => {
  const r = rankTeam({ ...base, requirement: { ...requirement, roles: [{ ...role, window: null }] } });
  const row = r.available[0].rows[0];
  assert.equal(row.freeAvg, null);
  assert.equal(row.rank, row.score);
  assert.match(row.rationale, /availability not computable/);
});

test('window entirely in the past behaves like a missing window (no NaN)', () => {
  const past = { ...role, window: { from: isoDate('2098-01-01'), to: isoDate('2098-02-01') } };
  const r = rankTeam({ ...base, requirement: { ...requirement, roles: [past] } });
  for (const row of r.available[0].rows) { assert.equal(row.freeAvg, null); assert.ok(Number.isFinite(row.rank)); }
});

test('low score flag: same-role member with almost no relevant experience', () => {
  const r = rankTeam({ ...base, resources: [person('z', 'Zed', 'DEV', prof(0, 0))] });
  assert.ok(r.best[0].rows[0].flags.includes('no relevant experience'));
});

test('rationale: fixed order and format, fragments omitted when absent', () => {
  const text = rationale({
    roleCode: 'DEV', roleHours: 142.4, flags: [],
    tags: [{ list: 'Market', value: 'Italy', hours: 90 }, { list: 'Brand', value: 'Acme', hours: 30 }],
    projects: [{ name: 'Brand X', hours: 90 }], topics: [{ name: 'Data viz', kind: 'direct', hours: 60 }],
    freeAvg: 12.4, freeMin: 0,
  });
  assert.equal(text, "142 h as DEV; tags: Italy (90 h), Acme (30 h); similar projects: Brand X (90 h); topic 'Data viz' (direct, 60 h); 12 h/week free");
  assert.equal(rationale({ roleCode: 'DEV', roleHours: 0, flags: ['no actuals matched'], tags: [], projects: [], topics: [], freeAvg: null }),
    'no actuals matched; availability not computable');
  assert.match(rationale({ roleCode: 'DEV', roleHours: 5, flags: ['topic provenance not available, recalculate profiles'],
    tags: [], projects: [], topics: [], freeAvg: 3 }), /topic provenance not available, recalculate profiles/);
});

test('explainResource: breakdown, the table score, position in the best list, availability', () => {
  const e = explainResource({ ...base, name: 'Bob T', roleCode: 'DEV' });
  assert.equal(e.name, 'Bob T');
  assert.equal(e.usedInTable, 'best');
  assert.equal(e.sameRole, undefined);
  assert.equal(e.scoreWithoutRole, undefined);
  assert.equal(e.positionInBest, 2);
  assert.ok(e.components.find(c => c.component === 'role').weight === 30);
  assert.equal(e.freeAvg, 32);
  assert.match(explainResource({ ...base, name: 'Nobody', roleCode: 'DEV' }).error, /No resource named/);
  assert.match(explainResource({ ...base, name: 'Bob T', roleCode: 'XX' }).error, /not required/);
});

test('explainResource honours preferTags: same score as rankTeam best for the same params', () => {
  const tagged = { ...prof(100, 20), dimensions: { market: { name: 'Market', values: [{ value: 'Italy', itemId: 'i', hours: 50 }] } } };
  const rs = [person('a', 'Alice', 'DEV', prof(400, 200)), person('b', 'Bob', 'DEV', tagged)];
  const params = { ...base.params, preferTags: [{ list: 'Market', value: 'Italy' }] };
  const bob = rankTeam({ ...base, resources: rs, params }).best[0].rows.find(r => r.name === 'Bob T');
  const plain = rankTeam({ ...base, resources: rs }).best[0].rows.find(r => r.name === 'Bob T');
  assert.ok(bob.score > plain.score);
  const e = explainResource({ ...base, resources: rs, params, name: 'Bob T', roleCode: 'DEV' });
  assert.equal(e.score, bob.score);
});

test('explainResource positionInBest uses the filtered pool; out-of-pool resource gets null and notInPool', () => {
  const tagged = { ...prof(400, 200), dimensions: { market: { name: 'Market', values: [{ value: 'Italy', itemId: 'i', hours: 50 }] } } };
  const rs = [person('a', 'Alice', 'DEV', prof(10, 1)), person('b', 'Bob', 'DEV', prof(400, 200)), person('c', 'Cara', 'DEV', tagged)];
  const params = { ...base.params, requireTags: [{ list: 'Market', value: 'Italy' }] };
  const bob = explainResource({ ...base, resources: rs, params, name: 'Bob T', roleCode: 'DEV' });
  const cara = explainResource({ ...base, resources: rs, params, name: 'Cara T', roleCode: 'DEV' });
  assert.equal(cara.positionInBest, 1);
  assert.equal(bob.positionInBest, null);
  assert.match(bob.notInPool, /requireTags/);
  assert.ok(bob.score > 0);
  const ex = explainResource({ ...base, resources: rs, excludedIds: new Set(['b']), name: 'Bob T', roleCode: 'DEV' });
  assert.equal(ex.notInPool, 'excluded');
  assert.equal(ex.positionInBest, null);
});

test('explainResource: ambiguous name is an error', () => {
  const rs = [person('a', 'Alice', 'DEV', prof(1, 1)), person('b', 'Alice', 'DEV', prof(2, 2))];
  assert.match(explainResource({ ...base, resources: rs, name: 'Alice T', roleCode: 'DEV' }).error, /more than one resource/);
});

test('a preferTags entry equal to a project tag is not counted twice', () => {
  const tagged = { ...prof(100, 20), dimensions: { market: { name: 'Market', values: [{ value: 'Italy', itemId: 'i', hours: 50 }] } } };
  const rs = [person('b', 'Bob', 'DEV', tagged)];
  const req = { ...requirement, tags: [{ slug: 'market', listName: 'Market', itemId: 'i', label: 'Italy' }] };
  const plain = rankTeam({ ...base, requirement: req, resources: rs }).best[0].rows[0];
  const dup = rankTeam({ ...base, requirement: req, resources: rs, params: { ...base.params, preferTags: [{ list: 'market', value: 'italy' }] } }).best[0].rows[0];
  assert.equal(dup.score, plain.score);
});

test('explainResource reports the thresholds used to judge the score', () => {
  const e = explainResource({ ...base, name: 'Bob T', roleCode: 'DEV' });
  assert.equal(typeof e.minAlternativeScore, 'number');
  assert.equal(typeof e.lowScoreThreshold, 'number');
});

// ── cycle 2a: one score, labels, rationale ───────────────────────────────────
const section = (tables, table) => tables[table][0];
const rowOf = (tables, table, name) => section(tables, table).rows.find(r => r.name === name);

test('explain: an alternative\'s score is the Alternative row\'s score', () => {
  const t = rankTeam(base);
  const e = explainResource({ ...base, name: 'Dan T', roleCode: 'DEV' });
  assert.equal(e.usedInTable, 'alternative');
  assert.equal(e.score, rowOf(t, 'alternative', 'Dan T').score);
  assert.equal(e.components.some(c => c.component === 'role'), false);
  assert.equal(e.reason, undefined);
});

test('explain: same job title → best, with the role component', () => {
  const t = rankTeam(base);
  const e = explainResource({ ...base, name: 'Bob T', roleCode: 'DEV' });
  assert.equal(e.usedInTable, 'best');
  assert.equal(e.score, rowOf(t, 'best', 'Bob T').score);
  assert.ok(e.components.some(c => c.component === 'role'));
});

test('explain: below the threshold → usedInTable null with the reason', () => {
  const e = explainResource({ ...base, name: 'Eve T', roleCode: 'DEV' });
  assert.equal(e.usedInTable, null);
  assert.equal(e.reason, 'below the alternative threshold');
  assert.ok(e.score < 30);
});

test('explain: an excluded person → null, reason excluded', () => {
  const e = explainResource({ ...base, excludedIds: new Set(['b']), name: 'Bob T', roleCode: 'DEV' });
  assert.equal(e.usedInTable, null);
  assert.equal(e.reason, 'excluded');
  assert.equal(e.availableRank, null);
});

test('explain: availableRank is the Available row\'s rank, null when absent', () => {
  const t = rankTeam({ ...base, params: { ...base.params, topN: 10 } });
  const alice = explainResource({ ...base, name: 'Alice T', roleCode: 'DEV' });
  assert.equal(alice.availableRank, rowOf(t, 'available', 'Alice T').rank);
  assert.equal(explainResource({ ...base, name: 'Eve T', roleCode: 'DEV' }).availableRank, null);
});

test('sections and rows carry roleLabel; a code without label uses the code', () => {
  const roleInfo = info({ ...baseInfo, DEV: { ...baseInfo.DEV, label: 'Developer' } });
  const t = rankTeam({ ...base, roleInfo });
  assert.equal(section(t, 'best').roleLabel, 'Developer');
  assert.equal(rowOf(t, 'best', 'Bob T').roleLabel, 'Developer');
  assert.equal(rowOf(t, 'alternative', 'Dan T').roleLabel, 'PM');
  assert.equal(section(rankTeam(base), 'best').roleLabel, 'DEV');
  const e = explainResource({ ...base, roleInfo, name: 'Dan T', roleCode: 'DEV' });
  assert.equal(e.roleLabel, 'Developer');
  assert.deepEqual(e.resourceRole, { code: 'PM', label: 'PM', department: 'Delivery', discipline: 'Project management', family: 'Tech' });
});

test('rationale says the hours already on the project', () => {
  assert.match(rowOf(rankTeam(base), 'best', 'Bob T').rationale, /12 h already on this project/);
  assert.doesNotMatch(rowOf(rankTeam(base), 'best', 'Alice T').rationale, /already on this project/);
});

test('a person whose only experience is the target scores 0 without the no-actuals flag', () => {
  const empty = { version: 2, roles: [], dimensions: {}, projects: {}, topics: [] };
  const rs = [...base.resources, person('z', 'Zed', 'DEV', empty)];
  const zed = rowOf(rankTeam({ ...base, resources: rs, params: { ...base.params, topN: 10 } }), 'best', 'Zed T');
  assert.equal(zed.score, 0);
  assert.equal(zed.flags.includes('no actuals matched'), false);
});

// ── Gate 3 round 1 ───────────────────────────────────────────────────────────
test('an alternative\'s rationale names the required role for its role hours', () => {
  const labels = info({ DEV: { ...baseInfo.DEV, label: 'Developer' }, PM: { ...baseInfo.PM, label: 'Project Manager' } });
  const pmWithDevHours = person('g', 'Gil', 'PM', { ...prof(0, 150), roles: [{ code: 'DEV', hours: 300 }] });
  const t = rankTeam({ ...base, resources: [...base.resources, pmWithDevHours], roleInfo: labels });
  const gil = t.alternative[0].rows.find(r => r.name === 'Gil T');
  assert.match(gil.rationale, /300 h as Developer/);
  assert.doesNotMatch(gil.rationale, /as Project Manager/);
  assert.equal(gil.roleLabel, 'Project Manager');
});

test('role labels are found whatever the case of the code', () => {
  const t = rankTeam({ ...base, roleInfo: new Map([['dev', { label: 'Developer' }]]) });
  assert.equal(t.best[0].roleLabel, 'Developer');
});

// ── cycle 2b: alternatives from the same family and a near seniority ────────
const NOTE_NO_FAMILY = 'This role has no family or seniority in Master Data: no alternatives are proposed.';

test('an alternative of another family is excluded and explain says \'other family\'', () => {
  const roleInfo = info({ ...baseInfo, PM: { ...baseInfo.PM, family: 'Account' } });
  const t = rankTeam({ ...base, roleInfo });
  assert.ok(!names(t.alternative).includes('Dan T'));
  assert.ok(!names(t.available).includes('Dan T'));
  assert.equal(t.alternative[0].note, 'No alternative with relevant experience.');
  const e = explainResource({ ...base, roleInfo, name: 'Dan T', roleCode: 'DEV' });
  assert.equal(e.usedInTable, null);
  assert.equal(e.reason, 'other family');
});

test('seniority out of range is excluded, inside the window allowed', () => {
  const far = info({ ...baseInfo, PM: { ...baseInfo.PM, seniority: 6 } });
  assert.ok(!names(rankTeam({ ...base, roleInfo: far }).alternative).includes('Dan T'));
  assert.equal(explainResource({ ...base, roleInfo: far, name: 'Dan T', roleCode: 'DEV' }).reason,
    'seniority out of range: 6 is not within 2–5 (2 below, 1 above the required 4)');
  const low = info({ ...baseInfo, PM: { ...baseInfo.PM, seniority: 2 } });
  assert.ok(names(rankTeam({ ...base, roleInfo: low }).alternative).includes('Dan T'));
});

test('a job title without family is no alternative', () => {
  const roleInfo = info({ ...baseInfo, PM: { ...baseInfo.PM, family: null } });
  assert.ok(!names(rankTeam({ ...base, roleInfo }).alternative).includes('Dan T'));
  assert.equal(explainResource({ ...base, roleInfo, name: 'Dan T', roleCode: 'DEV' }).reason, 'no family or seniority in Master Data');
  // a job title that roles does not know is no alternative either
  assert.ok(!names(rankTeam({ ...base, roleInfo: info({ DEV: baseInfo.DEV }) }).alternative).includes('Dan T'));
});

test('an unknown required role code gets the note', () => {
  for (const roleInfo of [info({ PM: baseInfo.PM }), info({ ...baseInfo, DEV: { ...baseInfo.DEV, seniority: null } }), undefined]) {
    const t = rankTeam({ ...base, roleInfo });
    assert.deepEqual(t.alternative[0].rows, []);
    assert.equal(t.alternative[0].note, NOTE_NO_FAMILY);
    assert.ok(!names(t.available).includes('Dan T'));
    assert.deepEqual(names(t.best), ['Alice T', 'Bob T', 'Cara T']);
  }
  const off = rankTeam({ ...base, roleInfo: info({ PM: baseInfo.PM }), params: { ...base.params, includeAlternatives: false } });
  assert.equal(off.alternative[0].note, 'Alternatives are switched off.');
});

test('rows carry department, discipline and family', () => {
  const t = rankTeam(base);
  const dan = rowOf(t, 'alternative', 'Dan T');
  assert.deepEqual([dan.department, dan.discipline, dan.family], ['Delivery', 'Project management', 'Tech']);
  const bob = rowOf(t, 'best', 'Bob T');
  assert.deepEqual([bob.department, bob.discipline, bob.family], ['Tech', 'Development', 'Tech']);
  const unknown = rowOf(rankTeam({ ...base, roleInfo: undefined }), 'best', 'Bob T');
  assert.deepEqual([unknown.department, unknown.discipline, unknown.family], [null, null, null]);
});

test('the target-only flag', () => {
  const rs = [person('z', 'Zed', 'DEV', prof(0, 0)), person('y', 'Yan', 'DEV', prof(0, 0))];
  const t = rankTeam({ ...base, resources: rs, projectHours: new Map([['z', 11.5]]) });
  const zed = rowOf(t, 'best', 'Zed T');
  assert.ok(zed.flags.includes('experience only on this project'));
  assert.ok(!zed.flags.includes('no relevant experience'));
  assert.match(zed.rationale, /experience only on this project/);
  const yan = rowOf(t, 'best', 'Yan T');
  assert.ok(yan.flags.includes('no relevant experience'));
  assert.ok(!yan.flags.includes('experience only on this project'));
});

test('departments restrict every table', () => {
  const t = rankTeam({ ...base, params: { ...base.params, departments: [' delivery '] } });
  assert.deepEqual(names(t.best), []);
  assert.deepEqual(names(t.alternative), ['Dan T']);
  assert.deepEqual(names(t.available), ['Dan T']);
  const tech = rankTeam({ ...base, params: { ...base.params, departments: ['Tech'] } });
  assert.ok(!names(tech.alternative).includes('Dan T'));
  assert.ok(names(tech.best).includes('Bob T'));
  const e = explainResource({ ...base, params: { ...base.params, departments: ['Tech'] }, name: 'Dan T', roleCode: 'DEV' });
  assert.equal(e.usedInTable, null);
  assert.equal(e.reason, 'not in the requested departments');
});

test('families restrict every table', () => {
  const roleInfo = info({ ...baseInfo, PM: { ...baseInfo.PM, family: 'Delivery' } });
  const t = rankTeam({ ...base, roleInfo, params: { ...base.params, families: ['TECH'] } });
  assert.deepEqual(names(t.best), ['Alice T', 'Bob T', 'Cara T']);
  const none = rankTeam({ ...base, roleInfo, params: { ...base.params, families: ['Delivery'] } });
  assert.deepEqual(names(none.best), []);
  assert.deepEqual(names(none.available), []);
  assert.equal(explainResource({ ...base, roleInfo, params: { ...base.params, families: ['Delivery'] }, name: 'Bob T', roleCode: 'DEV' }).reason,
    'not in the requested families');
});

// ── proposed team ────────────────────────────────────────────────────────────
test('proposed: one entry per role, in requirement order, after params.roles', () => {
  const pm = { ...role, code: 'PM', neededHours: 40 };
  const two = { ...requirement, roles: [role, pm] };
  assert.deepEqual(rankTeam({ ...base, requirement: two }).proposed.map(e => e.role), ['DEV', 'PM']);
  assert.deepEqual(rankTeam({ ...base, requirement: two, params: { ...base.params, roles: ['pm'] } }).proposed.map(e => e.role), ['PM']);
});

test('proposed takes a candidate outside topN', () => {
  // Alice leads Best but has 64 h free of the 120 needed; with topN 1 Bob is not even shown.
  const r = rankTeam({ ...base, excludedIds: new Set(['d']), params: { ...base.params, topN: 1 } });
  assert.deepEqual(names(r.best), ['Alice T']);
  assert.equal(r.proposed[0].status, 'assigned');
  assert.equal(r.proposed[0].person.name, 'Bob T');
});

test('proposed honours minFreeHoursPerWeek and includeAlternatives false', () => {
  const noOne = rankTeam({ ...base, params: { ...base.params, minFreeHoursPerWeek: 40 } });
  assert.equal(noOne.proposed[0].reason, 'no-candidates');
  const onlyAlt = { ...base, excludedIds: new Set(['a', 'b']) };
  assert.equal(rankTeam(onlyAlt).proposed[0].person.name, 'Dan T');
  const off = rankTeam({ ...onlyAlt, params: { ...base.params, includeAlternatives: false } });
  assert.equal(off.proposed[0].status, 'not-covered');
  assert.ok(!off.proposed.some(e => e.person && e.person.table === 'alternative'));
});

test('proposed: same-role candidates are best, others alternative', () => {
  assert.equal(rankTeam({ ...base, excludedIds: new Set(['d']) }).proposed[0].person.table, 'best');
  assert.equal(rankTeam({ ...base, excludedIds: new Set(['a', 'b']) }).proposed[0].person.table, 'alternative');
});

// ── alternatives window ──
const altInfo = info({
  ...baseInfo,
  AM: { department: 'Delivery', discipline: 'Account', family: 'Tech', seniority: 3 },
  AX: { department: 'Delivery', discipline: 'Account', family: 'Tech', seniority: 5 },
});
const altResources = [
  person('a', 'Alice', 'DEV', prof(400, 200)),
  person('z', 'Zed', 'PM', prof(0, 150)),
  person('m', 'Amy', 'AM', prof(0, 150)),
  person('x', 'Bea', 'AX', prof(0, 150)),
];
const altBase = { ...base, resources: altResources, loads: new Map(), roleInfo: altInfo };

test('alternatives with the same score: the nearer seniority first, then the name', () => {
  // Zed is seniority 4 (distance 0), Amy 3 and Bea 5 (distance 1): Zed, then Amy before Bea by name
  assert.deepEqual(names(rankTeam(altBase).alternative), ['Zed T', 'Amy T', 'Bea T']);
});

test('available with the same rank and free hours: the nearer seniority first', () => {
  const alt = names(rankTeam({ ...altBase, params: { ...altBase.params, topN: 10 } }).available).filter(n => n !== 'Alice T');
  assert.deepEqual(alt, ['Zed T', 'Amy T', 'Bea T']);
});

test('a passed window is used: 0/0 keeps only the same seniority', () => {
  const t = rankTeam({ ...altBase, seniorityWindow: { below: 0, above: 0 } });
  assert.deepEqual(names(t.alternative), ['Zed T']);
});

test('explain carries the window in use', () => {
  const e = explainResource({ ...base, name: 'Dan T', roleCode: 'DEV', seniorityWindow: { below: 1, above: 0 } });
  assert.deepEqual(e.seniorityWindow, { below: 1, above: 0 });
  assert.deepEqual(explainResource({ ...base, name: 'Dan T', roleCode: 'DEV' }).seniorityWindow, { below: 2, above: 1 });
});
