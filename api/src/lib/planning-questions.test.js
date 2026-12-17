const test = require('node:test');
const assert = require('node:assert/strict');
const {
  resolvePeriod, resolvePerson, resolveProject, personLoad, loadOverview,
} = require('./planning-questions');
const { computePlanningModel } = require('./planning-compute');
const { isoDate } = require('./planning-calendar');
const { groupActualsByProject } = require('./planning-model');
const { buildMatchContext, normalizeName } = require('./match-resource');

const AS_OF = '2099-01-14'; // a Wednesday; its week starts on Monday 2099-01-12

// Two projects of four weeks after asOf. Mario Rossi logs as "Mario Rossi" and "M. Rossi" (alias);
// "Ghost Writer" matches nobody; the QA task has no owner (the '—' row).
function fixture({ extraProjects = [], extraSheets = [], extraResources = [] } = {}) {
  const projects = [
    { id: 'p1', code: 'ALP', name: 'Alpha Launch', pipeline: 'Committed', status: 'Started', startDate: '20990101', endDate: '20990208', tasks: [
      { name: 'Design', completed: false, startDate: '20990105', endDate: '20990208', resources: [{ role: 'DEV', soldHours: 200 }] },
      { name: 'Test', completed: false, startDate: '20990105', endDate: '20990208', resources: [{ role: 'QA', soldHours: 40 }] }] },
    { id: 'p2', code: 'BET', name: 'Beta Rollout', pipeline: 'Committed', status: 'Started', startDate: '20990101', endDate: '20990208', tasks: [
      { name: 'Support', completed: false, startDate: '20990105', endDate: '20990208', resources: [{ role: 'DEV', soldHours: 48 }] }] },
    ...extraProjects,
  ];
  const sheets = [
    { project_code: 'ALP', data: [{ date: '2099-01-06', task: 'Design', role: 'DEV', owner: 'Mario Rossi', hours: 20 }] },
    { project_code: 'BET', data: [
      { date: '2099-01-06', task: 'Support', role: 'DEV', owner: 'M. Rossi', hours: 8 },
      { date: '2099-01-07', task: 'Support', role: 'DEV', owner: 'Ghost Writer', hours: 8 }] },
    ...extraSheets,
  ];
  const resources = [
    { id: 'r1', first_name: 'Mario', last_name: 'Rossi', status: 'active', role: 'DEV' },
    { id: 'r2', first_name: 'Giulia', last_name: 'Bianchi', status: 'inactive', role: 'DEV' },
    { id: 'r3', first_name: 'Giulia', last_name: 'Verdi', status: 'active', role: 'QA' },
    { id: 'r4', first_name: 'Anna', last_name: 'Neri', status: 'active', role: 'DEV' },
    { id: 'r5', first_name: 'Luca', last_name: 'Bianco', status: 'active', role: 'QA' },
    ...extraResources,
  ];
  const aliases = [{ alias_normalized: normalizeName('M. Rossi'), resource_id: 'r1' }];
  const roles = [
    { code: 'DEV', label: 'Developer', department: 'Engineering', family: 'Development' },
    { code: 'QA', label: 'Tester', department: 'Quality', family: 'Testing' },
  ];
  const data = {
    projects: new Map(projects.map(p => [p.id, p])),
    actuals: groupActualsByProject(projects, sheets),
    resources: resources.map(({ role, ...r }) => r), aliases,
  };
  const people = resources.map(r => {
    const ro = roles.find(x => x.code === r.role);
    return { id: r.id, name: `${r.first_name} ${r.last_name}`, status: r.status, roleCode: r.role, roleLabel: ro.label, department: ro.department, family: ro.family };
  });
  return { data, people, roles, matchCtx: buildMatchContext(data.resources, aliases) };
}

const near = (a, b, eps = 0.15) => assert.ok(Math.abs(a - b) <= eps, `${a} ≉ ${b}`);

// ── resolvePeriod ───────────────────────────────────────────────────────────────────────────

test('resolvePeriod defaults to 28 days from the Monday of asOf', () => {
  const p = resolvePeriod({}, AS_OF);
  assert.equal(p.from, '2099-01-12');
  assert.equal(p.to, '2099-02-08');
  assert.equal(p.grain, 'week');
  assert.equal(p.weeks.length, 4);
});

test('resolvePeriod with one end gives 28 days from it', () => {
  assert.deepEqual([resolvePeriod({ from: '2099-03-01' }, AS_OF).from, resolvePeriod({ from: '2099-03-01' }, AS_OF).to], ['2099-03-01', '2099-03-28']);
  assert.deepEqual([resolvePeriod({ to: '2099-03-28' }, AS_OF).from, resolvePeriod({ to: '2099-03-28' }, AS_OF).to], ['2099-03-01', '2099-03-28']);
});

test('resolvePeriod refuses from > to and more than 26 weeks', () => {
  const back = resolvePeriod({ from: '2099-03-10', to: '2099-03-01' }, AS_OF);
  assert.ok(back.error); assert.ok(back.fields.from);
  const long = resolvePeriod({ from: '2099-01-01', to: '2099-12-31' }, AS_OF);
  assert.ok(long.error); assert.ok(long.fields.to);
  const bad = resolvePeriod({ from: '2099-02-31' }, AS_OF);
  assert.ok(bad.error); assert.ok(bad.fields.from);
  assert.ok(!resolvePeriod({ from: '2099-01-01', to: '2099-07-01' }, AS_OF).error, '26 weeks are allowed');
});

test('resolvePeriod switches to months past 8 weeks', () => {
  assert.equal(resolvePeriod({ from: '2099-01-12', to: '2099-03-08' }, AS_OF).grain, 'week');   // 8 weeks
  assert.equal(resolvePeriod({ from: '2099-01-12', to: '2099-03-15' }, AS_OF).grain, 'month');  // 9 weeks
});

// ── resolvePerson / resolveProject ──────────────────────────────────────────────────────────

test('resolvePerson: full name with other case and accents, alias, unique part, not found', () => {
  const ctx = fixture();
  assert.equal(resolvePerson('ROSSÌ mário', ctx.people, ctx.matchCtx).person.id, 'r1');
  assert.equal(resolvePerson('M. Rossi', ctx.people, ctx.matchCtx).person.id, 'r1');
  assert.equal(resolvePerson('neri', ctx.people, ctx.matchCtx).person.id, 'r4');
  assert.deepEqual(resolvePerson('Nobody Here', ctx.people, ctx.matchCtx), { error: 'not-found' });
  assert.deepEqual(resolvePerson('', ctx.people, ctx.matchCtx), { error: 'not-found' });
});

test('resolvePerson: two active matches give at most 10 candidates', () => {
  const ctx = fixture();
  const two = resolvePerson('ri', ctx.people, ctx.matchCtx);   // MaRIo Rossi and Anna NeRI
  assert.deepEqual(two.candidates.map(c => c.name).sort(), ['Anna Neri', 'Mario Rossi']);
  assert.ok(two.candidates.every(c => typeof c.name === 'string' && 'roleLabel' in c));
  const many = Array.from({ length: 12 }, (_, i) => ({ id: `s${i}`, first_name: 'Sam', last_name: `Person${i}`, status: 'active', role: 'DEV' }));
  const big = fixture({ extraResources: many });
  assert.equal(resolvePerson('sam', big.people, big.matchCtx).candidates.length, 10);
});

test('resolvePerson prefers active people for partial text', () => {
  const ctx = fixture();
  const partial = resolvePerson('giulia', ctx.people, ctx.matchCtx);
  assert.equal(partial.person.id, 'r3');
  assert.equal(partial.person.inactive, undefined);
  const full = resolvePerson('Giulia Bianchi', ctx.people, ctx.matchCtx);
  assert.equal(full.person.id, 'r2');
  assert.equal(full.person.inactive, true);
});

test('resolveProject: code, name, unique part, ambiguous, not found', () => {
  const projects = [...fixture().data.projects.values()];
  assert.equal(resolveProject('alp', projects).project.id, 'p1');
  assert.equal(resolveProject('beta ROLLOUT', projects).project.id, 'p2');
  assert.equal(resolveProject('launch', projects).project.id, 'p1');
  const amb = resolveProject('a', projects);
  assert.equal(amb.candidates.length, 2);
  assert.ok(amb.candidates.every(c => c.code && c.name));
  assert.deepEqual(resolveProject('gamma', projects), { error: 'not-found' });
});

// ── personLoad ──────────────────────────────────────────────────────────────────────────────

test('personLoad: weekly hours, free, over and overloaded weeks against 32 h', () => {
  const r = personLoad(fixture(), { person: 'Mario Rossi' }, { asOf: AS_OF });
  assert.equal(r.periods.length, 4);
  // 45 h/week of Design (180 left over 4 weeks) + 4 h/week of Support (half of 32 over 4 weeks)
  for (const p of r.periods) { near(p.hours, 49); assert.equal(p.free, 0); assert.equal(p.over, true); }
  assert.equal(r.overloadedWeeks.length, 4);
  assert.equal(r.overloadedWeeks[0].label, '2099-01-12');
  assert.equal(r.basis.view, 'By Owner');
  assert.equal(r.basis.capacity, 32);
  assert.deepEqual([r.basis.from, r.basis.to, r.basis.asOf], ['2099-01-12', '2099-02-08', AS_OF]);
  assert.equal(r.person.name, 'Mario Rossi');
  assert.equal(r.person.roleLabel, 'Developer');
});

test('personLoad: a person with no hours has free 32 and no overloaded week', () => {
  const r = personLoad(fixture(), { person: 'Anna Neri' }, { asOf: AS_OF });
  for (const p of r.periods) { assert.equal(p.hours, 0); assert.equal(p.free, 32); assert.equal(p.over, false); }
  assert.deepEqual(r.overloadedWeeks, []);
  assert.deepEqual(r.projects, []);
  assert.equal(r.moreProjects, 0);
});

test('personLoad: projects by hours, at most 5 with 5 tasks each, and moreProjects', () => {
  const extraProjects = [], extraSheets = [];
  for (let i = 0; i < 6; i++) {
    const code = `X${i}`;
    extraProjects.push({ id: `x${i}`, code, name: `Extra ${i}`, startDate: '20990101', endDate: '20990208',
      tasks: Array.from({ length: 7 }, (_, t) => ({ name: `T${t}`, completed: false, startDate: '20990105', endDate: '20990208', resources: [{ role: 'DEV', soldHours: 10 + i }] })) });
    extraSheets.push({ project_code: code, data: Array.from({ length: 7 }, (_, t) => ({ date: '2099-01-06', task: `T${t}`, role: 'DEV', owner: 'Mario Rossi', hours: 1 })) });
  }
  const r = personLoad(fixture({ extraProjects, extraSheets }), { person: 'mario rossi' }, { asOf: AS_OF });
  assert.equal(r.projects.length, 5);
  assert.equal(r.moreProjects, 3);
  assert.equal(r.projects[0].code, 'ALP');
  for (let i = 1; i < r.projects.length; i++) assert.ok(r.projects[i - 1].hours >= r.projects[i].hours);
  assert.ok(r.projects.every(p => p.tasks.length <= 5));
  assert.equal(r.projects.find(p => p.code === 'X5').tasks.length, 5);
});

test('personLoad: two owner names of the same person are summed', () => {
  const r = personLoad(fixture(), { person: 'Mario Rossi' }, { asOf: AS_OF });
  const bet = r.projects.find(p => p.code === 'BET');
  near(bet.hours, 16);   // logged as "M. Rossi", resolved by alias
  near(r.projects.find(p => p.code === 'ALP').hours, 180);
});

test('personLoad marks an inactive person', () => {
  const r = personLoad(fixture(), { person: 'Giulia Bianchi' }, { asOf: AS_OF });
  assert.equal(r.person.inactive, true);
});

test('personLoad returns candidates / not-found / period errors as results', () => {
  const ctx = fixture();
  assert.ok(personLoad(ctx, { person: 'i' }, { asOf: AS_OF }).candidates);
  assert.deepEqual(personLoad(ctx, { person: 'Nobody' }, { asOf: AS_OF }), { error: 'not-found' });
  assert.ok(personLoad(ctx, { person: 'Mario Rossi', from: '2099-03-01', to: '2099-01-01' }, { asOf: AS_OF }).fields.from);
  assert.ok(personLoad(ctx, {}, { asOf: AS_OF }).fields.person);
  assert.ok(personLoad(ctx, null, { asOf: AS_OF }).fields.person);
});

test('a past-only period gives actuals and null free hours', () => {
  const ctx = fixture();
  const r = personLoad(ctx, { person: 'Mario Rossi', from: '2099-01-05', to: '2099-01-11' }, { asOf: AS_OF });
  assert.equal(r.periods.length, 1);
  near(r.periods[0].hours, 28);   // 20 h Design + 8 h Support logged that week
  assert.equal(r.periods[0].free, null);
  const o = loadOverview(ctx, { from: '2099-01-05', to: '2099-01-11' }, { asOf: AS_OF });
  const mario = o.rows.find(x => x.name === 'Mario Rossi');
  near(mario.avgLoad, 28);
  assert.equal(mario.freeAvg, null);
  assert.equal(mario.freeMin, null);
});

test('personLoad switches to monthly periods past 8 weeks', () => {
  const r = personLoad(fixture(), { person: 'Mario Rossi', from: '2099-01-12', to: '2099-03-22' }, { asOf: AS_OF });
  assert.deepEqual(r.periods.map(p => p.label), ['2099-01', '2099-02', '2099-03']);
  near(r.periods[0].hours, 49 * 3);
});

test('personLoad totals equal the owner projection', () => {
  const ctx = fixture();
  const r = personLoad(ctx, { person: 'Mario Rossi' }, { asOf: AS_OF });
  const model = computePlanningModel(ctx.data, null, {
    view: 'owner', projectIds: [...ctx.data.projects.keys()], teams: [], pulse: false,
    from: isoDate('2099-01-12'), to: isoDate('2099-02-08'), asOf: isoDate(AS_OF),
  });
  const sum = ['Mario Rossi', 'M. Rossi'].reduce((s, n) => s + Object.values(model.ownerMap[n].weekTotals).reduce((a, w) => a + w.hours, 0), 0);
  near(r.periods.reduce((s, p) => s + p.hours, 0), sum, 0.2);
});

// ── loadOverview ────────────────────────────────────────────────────────────────────────────

test('loadOverview: active people with 0 hours included, inactive excluded, totals', () => {
  const o = loadOverview(fixture(), {}, { asOf: AS_OF });
  const names = o.rows.map(r => r.name);
  assert.ok(names.includes('Anna Neri'));
  assert.ok(!names.includes('Giulia Bianchi'));
  assert.equal(o.totals.people, 4);
  assert.equal(o.totals.overloaded, 1);
  assert.equal(o.basis.view, 'By Owner');
  const anna = o.rows.find(r => r.name === 'Anna Neri');
  assert.deepEqual([anna.avgLoad, anna.peakLoad, anna.freeAvg, anna.freeMin, anna.overloadedWeeks], [0, 0, 32, 32, 0]);
  const mario = o.rows[0];
  assert.equal(mario.name, 'Mario Rossi');
  near(mario.avgLoad, 49); assert.equal(mario.freeAvg, 0); assert.equal(mario.overloadedWeeks, 4);
  assert.equal(mario.roleLabel, 'Developer'); assert.equal(mario.department, 'Engineering');
});

test('loadOverview: departments/families filters ignore case; unknown values list the valid ones', () => {
  const ctx = fixture();
  assert.deepEqual(loadOverview(ctx, { departments: ['engineering'] }, { asOf: AS_OF }).rows.map(r => r.name).sort(), ['Anna Neri', 'Mario Rossi']);
  assert.deepEqual(loadOverview(ctx, { families: ['TESTING'] }, { asOf: AS_OF }).rows.map(r => r.name).sort(), ['Giulia Verdi', 'Luca Bianco']);
  const bad = loadOverview(ctx, { departments: ['Sales'] }, { asOf: AS_OF });
  assert.ok(bad.error);
  assert.match(bad.fields.departments, /Engineering/);
  assert.match(bad.fields.departments, /Quality/);
  assert.ok(loadOverview(ctx, { families: ['Nope'] }, { asOf: AS_OF }).fields.families);
});

test('loadOverview: sort busiest by avgLoad and freest by freeAvg, then name', () => {
  const ctx = fixture();
  assert.equal(loadOverview(ctx, { sort: 'busiest' }, { asOf: AS_OF }).rows[0].name, 'Mario Rossi');
  assert.deepEqual(loadOverview(ctx, { sort: 'freest' }, { asOf: AS_OF }).rows.map(r => r.name), ['Anna Neri', 'Giulia Verdi', 'Luca Bianco', 'Mario Rossi']);
  assert.ok(loadOverview(ctx, { sort: 'random' }, { asOf: AS_OF }).fields.sort);
});

test('loadOverview: limit default 10, max 30, out of range refused', () => {
  const many = Array.from({ length: 14 }, (_, i) => ({ id: `s${i}`, first_name: 'Sam', last_name: `Person${i}`, status: 'active', role: 'DEV' }));
  const ctx = fixture({ extraResources: many });
  const d = loadOverview(ctx, {}, { asOf: AS_OF });
  assert.equal(d.rows.length, 10);
  assert.equal(d.morePeople, 8);
  assert.equal(loadOverview(ctx, { limit: 2 }, { asOf: AS_OF }).rows.length, 2);
  assert.equal(loadOverview(ctx, { limit: 30 }, { asOf: AS_OF }).rows.length, 18);
  for (const limit of [0, 31, 'x', 2.5]) assert.ok(loadOverview(ctx, { limit }, { asOf: AS_OF }).fields.limit, String(limit));
});

test('load_overview counts hours under unlinked names, not the placeholder', () => {
  const o = loadOverview(fixture(), {}, { asOf: AS_OF });
  // "Ghost Writer": half of Support's 32 h left = 16 h; the QA '—' row (40 h) is not counted.
  near(o.totals.unlinkedHours, 16);
  assert.ok(!o.rows.some(r => r.name === 'Ghost Writer' || r.name === '—'));
});
