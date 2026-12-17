const test = require('node:test');
const assert = require('node:assert/strict');
const { parseParams, resolveExcluded, checkTags } = require('./team-params');

test('parseParams: empty/undefined/null give the defaults', () => {
  for (const input of [undefined, null, {}]) {
    const r = parseParams(input);
    assert.equal(r.ok, true);
    assert.deepEqual(r.value, { topN: 3, includeAlternatives: true });
  }
});

test('parseParams: valid full object is normalised (trimmed) and null counts as absent', () => {
  const r = parseParams({
    roles: [' DEV '], excludeResources: ['Mario Rossi'], requireTags: [{ list: 'Market', value: ' Italy ' }],
    preferTags: null, minFreeHoursPerWeek: 10, topN: 5, window: { from: '2026-10-01', to: '2026-12-31' },
    includeAlternatives: false,
  });
  assert.equal(r.ok, true);
  assert.deepEqual(r.value.roles, ['DEV']);
  assert.deepEqual(r.value.requireTags, [{ list: 'Market', value: 'Italy' }]);
  assert.equal(r.value.preferTags, undefined);
  assert.equal(r.value.topN, 5);
  assert.equal(r.value.includeAlternatives, false);
});

test('parseParams: per-field errors', () => {
  const r = parseParams({
    bogus: 1, roles: 'DEV', topN: 11, minFreeHoursPerWeek: -1, includeAlternatives: 'yes',
    requireTags: [{ list: 'Market' }], window: { from: '2026-12-31', to: '2026-01-01' },
  });
  assert.equal(r.ok, false);
  for (const f of ['bogus', 'roles', 'topN', 'minFreeHoursPerWeek', 'includeAlternatives', 'requireTags', 'window']) {
    assert.ok(r.errors[f], `error for ${f}`);
  }
});

test('parseParams: non-object params and a window longer than 104 weeks are rejected', () => {
  assert.equal(parseParams([]).ok, false);
  assert.equal(parseParams('x').ok, false);
  assert.ok(parseParams({ window: { from: '2026-01-01', to: '2030-01-01' } }).errors.window);
  assert.ok(parseParams({ topN: 2.5 }).errors.topN);
});

const R = [
  { id: 'r1', first_name: 'Mario', last_name: 'Rossi' },
  { id: 'r2', first_name: 'Anna', last_name: 'Verdi' },
  { id: 'r3', first_name: 'Anna', last_name: 'Verdi' },
];

test('resolveExcluded: exact name (any order/case/accents) resolves; unknown and ambiguous are errors', () => {
  const r = resolveExcluded(['rossi MARIO', 'Nobody Here', 'Anna Verdi'], R);
  assert.deepEqual([...r.ids], ['r1']);
  assert.equal(r.errors.length, 2);
  assert.match(r.errors[0], /Nobody Here/);
  assert.match(r.errors[1], /Anna Verdi.*more than one/);
});

test('resolveExcluded: no names → nothing excluded, no errors', () => {
  assert.deepEqual(resolveExcluded(undefined, R), { ids: new Set(), errors: [] });
});

test('parseParams: Feb 31 (invalid date) is rejected', () => {
  const r = parseParams({ window: { from: '2026-02-31', to: '2026-03-31' } });
  assert.ok(r.errors.window, 'should reject Feb 31');
});

test('parseParams: non-string window date (array) is rejected', () => {
  const r = parseParams({ window: { from: ['2026-10-01'], to: '2026-12-31' } });
  assert.ok(r.errors.window, 'should reject array as from');
});

test('parseParams: window date with garbage suffix is rejected', () => {
  const r = parseParams({ window: { from: '2026-10-01garbage', to: '2026-12-31' } });
  assert.ok(r.errors.window, 'should reject date with garbage');
});

test('parseParams: minFreeHoursPerWeek NaN and Infinity are rejected', () => {
  assert.ok(parseParams({ minFreeHoursPerWeek: NaN }).errors.minFreeHoursPerWeek);
  assert.ok(parseParams({ minFreeHoursPerWeek: Infinity }).errors.minFreeHoursPerWeek);
  assert.ok(parseParams({ minFreeHoursPerWeek: -Infinity }).errors.minFreeHoursPerWeek);
});

test('parseParams: window of exactly 104 weeks (728 days) is accepted, 729 days rejected', () => {
  // 104 weeks = 728 days exactly: 2026-01-01 to 2027-12-30
  const r728 = parseParams({ window: { from: '2026-01-01', to: '2027-12-30' } });
  assert.equal(r728.ok, true, 'should accept exactly 728 days (104 weeks)');

  // 729 days should be rejected: 2026-01-01 to 2027-12-31
  const r729 = parseParams({ window: { from: '2026-01-01', to: '2027-12-31' } });
  assert.ok(r729.errors.window, 'should reject 729 days (exceeds 104 weeks)');
});

test('resolveExcluded: resolves an inactive resource when included in the list', () => {
  const resources = [
    { id: 'r1', first_name: 'John', last_name: 'Doe' },
    { id: 'r2', first_name: 'Jane', last_name: 'Smith' },
  ];
  const r = resolveExcluded(['Jane Smith', 'John Doe'], resources);
  assert.deepEqual([...r.ids].sort(), ['r1', 'r2']);
  assert.equal(r.errors.length, 0);
});

test('resolveExcluded: handles null/undefined names gracefully with nullish coalescing', () => {
  const resources = [
    { id: 'r1', first_name: 'Rossi', last_name: null },
    { id: 'r2', first_name: null, last_name: 'Anna' },
  ];
  const r = resolveExcluded(['rossi', 'anna'], resources);
  // Should resolve both names correctly despite null/undefined fields
  assert.deepEqual([...r.ids].sort(), ['r1', 'r2'], 'should resolve r1 (Rossi, null) and r2 (null, Anna)');
  assert.equal(r.errors.length, 0, 'should have no errors');
});

const lists = [
  { slug: 'market', name: 'Market', items: ['Italy', 'Spain'] },
  { slug: 'therapeutic-area', name: 'Therapeutic Area', items: ['Oncology', 'Cardiology'] },
];
test('checkTags: matches list by slug or name and value by label, case-insensitively', () => {
  assert.deepEqual(checkTags([{ list: 'market', value: 'ITALY' }, { list: 'Therapeutic Area', value: 'oncology' }, { list: 'therapeutic-area', value: 'Cardiology' }], lists), []);
});
test('checkTags: unknown list or value is an error that names the entry and lists the valid values', () => {
  const e = checkTags([{ list: 'Therapeutic Area', value: 'Oncologia' }, { list: 'Brand', value: 'X' }], lists);
  assert.equal(e.length, 2);
  assert.match(e[0], /Unknown value "Oncologia" in list "Therapeutic Area"\. Valid values: Oncology, Cardiology/);
  assert.match(e[1], /Unknown list "Brand"\. Valid lists: Market, Therapeutic Area/);
});

test('parseParams: departments and families are lists of at most 20 texts', () => {
  const r = parseParams({ departments: [' Medical '], families: ['Medical', 'Creative'] });
  assert.equal(r.ok, true);
  assert.deepEqual(r.value.departments, ['Medical']);
  assert.deepEqual(r.value.families, ['Medical', 'Creative']);
  for (const bad of ['Medical', [''], [1], Array.from({ length: 21 }, (_, i) => `D${i}`)]) {
    const e = parseParams({ departments: bad, families: bad });
    assert.equal(e.ok, false);
    assert.ok(e.errors.departments && e.errors.families, JSON.stringify(bad));
  }
});
