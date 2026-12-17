const test = require('node:test');
const assert = require('node:assert/strict');
const { evaluateCase, summarize } = require('./team-golden');

const result = { best: [{ role: 'R', rows: [{ name: 'A' }, { name: 'B' }] }], alternative: [{ role: 'R', rows: [] }], available: [{ role: 'R', rows: [{ name: 'B' }] }] };

test('expect: within the first N rows of the role section', () => {
  const [a, b] = evaluateCase({ id: 'x', assertions: [
    { type: 'expect', table: 'best', role: 'R', name: 'B', within: 2 },
    { type: 'expect', table: 'best', role: 'R', name: 'B', within: 1 }] }, result);
  assert.equal(a.ok, true); assert.equal(b.ok, false); assert.match(b.detail, /position 2/);
});

test('forbid: absent from the role section', () => {
  const [a] = evaluateCase({ id: 'x', assertions: [{ type: 'forbid', table: 'available', role: 'R', name: 'B' }] }, result);
  assert.equal(a.ok, false);
});

test('a role missing from the result fails the assertion with a detail', () => {
  const [a] = evaluateCase({ id: 'x', assertions: [{ type: 'expect', table: 'best', role: 'Q', name: 'A', within: 1 }] }, result);
  assert.equal(a.ok, false); assert.match(a.detail, /role Q/);
});

test('summarize counts only unmarked assertions and lists known ones that now pass', () => {
  const s = summarize([{ id: 'G', results: [
    { assertion: {}, ok: true }, { assertion: {}, ok: false },
    { assertion: { known: 'cycle 2' }, ok: true }] }]);
  assert.deepEqual([s.passed, s.total, s.ratio], [1, 2, 0.5]);
  assert.deepEqual(s.known, { total: 1, nowPassing: ['G'] });
});

test('proposed: the assigned person is the only row; a not covered role has none', () => {
  const r = { proposed: [{ role: 'R', status: 'assigned', person: { name: 'A' } }, { role: 'Q', status: 'not-covered' }] };
  const [a, b, c] = evaluateCase({ id: 'x', assertions: [
    { type: 'expect', table: 'proposed', role: 'R', name: 'A', within: 1 },
    { type: 'forbid', table: 'proposed', role: 'Q', name: 'A' },
    { type: 'expect', table: 'proposed', role: 'Q', name: 'A', within: 1 }] }, r);
  assert.deepEqual([a.ok, b.ok, c.ok], [true, true, false]);
});

// ── the golden set on the synthetic world ────────────────────────────────────
const { CASES } = require('./team-golden.fixtures');
const { buildWorld, rankInput } = require('./golden-world');
const { rankTeam } = require('../lib/team-ranking');

const world = buildWorld();
const evaluations = CASES.map(c => {
  const params = c.params || {};
  const out = rankTeam(rankInput(world, c.project, params, { excludeNames: params.excludeResources || [] }));
  return { id: c.id, results: evaluateCase(c, out) };
});

test('golden set: metric', t => {
  const s = summarize(evaluations);
  for (const c of s.perCase) t.diagnostic(`${c.id} ${c.passed}/${c.total}`);
  t.diagnostic(`golden set ${s.passed}/${s.total} (${Math.round(s.ratio * 100)}%), known ${s.known.total}`);
  assert.equal(s.perCase.length, CASES.length);
});

test('golden set: every unmarked assertion holds', () => {
  for (const ev of evaluations) for (const r of ev.results)
    if (!r.assertion.known) assert.ok(r.ok, `${ev.id} ${r.assertion.type} ${r.assertion.name}: ${r.detail}`);
});

test('golden set: no known assertion passes (remove the known mark)', () => {
  assert.deepEqual(summarize(evaluations).known.nowPassing, [], 'remove the known mark of ' + summarize(evaluations).known.nowPassing.join(', '));
});

test('golden set: every known mark carries its reason', () => {
  for (const c of CASES) for (const a of c.assertions) if (a.known) assert.ok(a.why, c.id);
});
