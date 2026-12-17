const test = require('node:test');
const assert = require('node:assert/strict');
const { proposeTeam, REASONS } = require('./team-proposal');
const { WEEKLY_TARGET_HOURS } = require('./team-load');

const WEEKS = ['w1', 'w2', 'w3', 'w4'];
const WINDOW = { from: '2099-03-02', to: '2099-03-29' };
const cand = (resourceId, name, score, table = 'best') => ({ resourceId, name, roleCode: 'X', roleLabel: 'X', score, table, rationale: `r-${name}` });
const role = (code, neededHours, candidates, extra = {}) => ({ code, label: `Role ${code.slice(1)}`, neededHours, window: WINDOW, weeks: WEEKS, candidates, ...extra });
const load = hours => ({ weeks: Object.fromEntries(WEEKS.map(k => [k, { hours }])) });
const byRole = out => Object.fromEntries(out.map(e => [e.role, e]));

test('one person first on two roles with hours for one goes where the score is higher; the other role takes the next candidate', () => {
  const roles = [role('R1', 100, [cand('a', 'A', 80)]), role('R2', 100, [cand('a', 'A', 70), cand('b', 'B', 60)])];
  const out = byRole(proposeTeam({ roles, loads: new Map([['a', load(7)]]) }));
  assert.equal(out.R1.person.name, 'A');
  assert.equal(out.R1.person.freeAfter, 0);
  assert.equal(out.R2.person.name, 'B');
});

test('the same person covers two roles when the hours are enough', () => {
  const roles = [role('R1', 60, [cand('a', 'A', 80)]), role('R2', 60, [cand('a', 'A', 70)])];
  const out = proposeTeam({ roles, loads: new Map() });
  assert.deepEqual(out.map(e => e.person.name), ['A', 'A']);
  assert.equal(out[0].person.freeBefore, 128);
  assert.equal(out[1].person.freeBefore, 68);
  assert.equal(out[1].person.freeAfter, 8);
});

test('no week goes below zero', () => {
  const roles = [role('R1', 50, [cand('a', 'A', 90)]), role('R2', 50, [cand('a', 'A', 80)]), role('R3', 50, [cand('a', 'A', 70), cand('b', 'B', 10)])];
  const out = proposeTeam({ roles, loads: new Map() });
  const used = {};
  for (const e of out) if (e.status === 'assigned') used[e.person.resourceId] = (used[e.person.resourceId] || 0) + e.neededHours;
  assert.ok(used.a <= WEEKLY_TARGET_HOURS * WEEKS.length + 0.01);
  for (const e of out) if (e.status === 'assigned') assert.ok(e.person.freeAfter >= 0);
  assert.equal(out[2].person.name, 'B');
});

test('a full week gets nothing and the others take its share', () => {
  const l = { weeks: { w2: { hours: WEEKLY_TARGET_HOURS } } };
  const out = proposeTeam({ roles: [role('R1', 90, [cand('a', 'A', 80)])], loads: new Map([['a', l]]) });
  assert.equal(out[0].status, 'assigned');
  assert.equal(out[0].person.freeBefore, 96);
  assert.equal(out[0].person.freeAfter, 6);
});

test('a resource without load has the full week', () => {
  const out = proposeTeam({ roles: [role('R1', 128, [cand('a', 'A', 80)])], loads: new Map() });
  assert.equal(out[0].status, 'assigned');
  assert.equal(out[0].person.freeBefore, 128);
  assert.equal(out[0].person.freeAfter, 0);
});

test('ties: more free hours, then name, then role order', () => {
  let out = proposeTeam({ roles: [role('R1', 10, [cand('a', 'A', 50), cand('b', 'B', 50)])], loads: new Map([['a', load(20)]]) });
  assert.equal(out[0].person.name, 'B');
  out = proposeTeam({ roles: [role('R1', 10, [cand('b', 'B', 50), cand('a', 'A', 50)])], loads: new Map() });
  assert.equal(out[0].person.name, 'A');
  out = proposeTeam({ roles: [role('R1', 100, [cand('a', 'A', 50)]), role('R2', 100, [cand('a', 'A', 50)])], loads: new Map() });
  assert.equal(out[0].status, 'assigned');
  assert.equal(out[1].status, 'not-covered');
});

test('not covered: no-future-window', () => {
  const out = proposeTeam({ roles: [role('R1', 50, [cand('a', 'A', 50)], { weeks: [], window: null })], loads: new Map() });
  assert.equal(out[0].status, 'not-covered');
  assert.equal(out[0].reason, 'no-future-window');
  assert.equal(out[0].reasonText, 'The role has no future dates, so availability cannot be checked.');
});

test('not covered: no-candidates', () => {
  const out = proposeTeam({ roles: [role('R1', 50, [])], loads: new Map() });
  assert.equal(out[0].reason, 'no-candidates');
  assert.equal(out[0].reasonText, 'Nobody in the pool qualifies for this role.');
});

test('not covered: no-capacity names the closest', () => {
  const roles = [role('R1', 120, [cand('a', 'A', 50), cand('b', 'B', 60)])];
  const loads = new Map([['a', load(14.5)], ['b', load(22)]]); // A: 17.5 x 4 = 70 h free, B: 10 x 4 = 40 h
  const out = proposeTeam({ roles, loads });
  assert.equal(out[0].reason, 'no-capacity');
  assert.equal(out[0].reasonText, 'Nobody has 120 h free between 2099-03-02 and 2099-03-29; the closest, A, has 70 h.');
});

test('not covered: capacity-taken names who took the hours', () => {
  const roles = [role('R1', 100, [cand('a', 'A', 80)]), role('R2', 100, [cand('a', 'A', 70)])];
  const out = proposeTeam({ roles, loads: new Map([['a', load(7)]]) });
  assert.equal(out[1].reason, 'capacity-taken');
  assert.equal(out[1].reasonText, 'The candidates with enough free hours were assigned to other roles: A → Role 1.');
});

test('capacity-taken names the assignment that used the hours of this role\'s weeks, not the first one', () => {
  const early = ['w1', 'w2'];
  const late = ['w3', 'w4'];
  const roles = [
    role('R1', 64, [cand('a', 'A', 90)], { weeks: early }),
    role('R2', 10, [cand('a', 'A', 70)], { weeks: late }),
    role('R3', 64, [cand('a', 'A', 80)], { weeks: late }),
  ];
  const out = byRole(proposeTeam({ roles, loads: new Map() }));
  assert.equal(out.R1.person.name, 'A');
  assert.equal(out.R3.person.name, 'A');
  assert.equal(out.R2.reason, 'capacity-taken');
  assert.equal(out.R2.reasonText, 'The candidates with enough free hours were assigned to other roles: A → Role 3.');
});

test('capacity-taken lists each candidate once, with every role that used this role\'s weeks', () => {
  const roles = [
    role('R1', 64, [cand('a', 'A', 90)], { weeks: ['w1', 'w2'] }),
    role('R2', 10, [cand('a', 'A', 70)], { weeks: ['w2', 'w3'] }),
    role('R3', 64, [cand('a', 'A', 80)], { weeks: ['w3', 'w4'] }),
  ];
  const out = byRole(proposeTeam({ roles, loads: new Map() }));
  assert.equal(out.R2.reason, 'capacity-taken');
  assert.equal(out.R2.reasonText, 'The candidates with enough free hours were assigned to other roles: A → Role 1, Role 3.');
});

test('no hours left wins over a missing window', () => {
  const out = proposeTeam({ roles: [role('R1', 0, [cand('a', 'A', 50)], { weeks: [], window: null })], loads: new Map() });
  assert.equal(out[0].status, 'no-hours-left');
  assert.equal(out[0].person, undefined);
});

test('entries keep the requirement order', () => {
  const roles = [role('R3', 10, [cand('a', 'A', 10)]), role('R1', 10, [cand('b', 'B', 90)]), role('R2', 10, [])];
  assert.deepEqual(proposeTeam({ roles, loads: new Map() }).map(e => e.role), ['R3', 'R1', 'R2']);
  assert.equal(Object.keys(REASONS).length, 4);
});
