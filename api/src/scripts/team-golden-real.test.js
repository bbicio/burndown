const test = require('node:test');
const assert = require('node:assert/strict');
const { parseArgs, parseCases, resolveProjects } = require('./team-golden-real');

const env = { SEED_URL: 'http://localhost', SEED_EMAIL: 'a@b.c', SEED_PASSWORD: 'Secret-Pass-123', PDASH_DEVICE: 'dev-token' };

test('parseArgs: file and credentials are required; the usage never shows the password', () => {
  const none = parseArgs([], env);
  assert.equal(none.ok, false);
  assert.match(none.usage, /team-golden-real\.js <cases\.json>/);
  assert.equal(none.usage.includes(env.SEED_PASSWORD), false);
  for (const k of ['SEED_URL', 'SEED_EMAIL', 'SEED_PASSWORD']) {
    const r = parseArgs(['cases.json'], { ...env, [k]: '' });
    assert.equal(r.ok, false, k);
    assert.equal(r.usage.includes(env.SEED_PASSWORD), false);
    assert.equal(r.usage.includes(env.PDASH_DEVICE), false);
  }
});

test('parseArgs: reads the file, the credentials and --as-of; refuses an impossible date', () => {
  const r = parseArgs(['cases.json', '--as-of', '2026-12-16'], env);
  assert.deepEqual(r, { ok: true, file: 'cases.json', asOf: '2026-12-16', url: env.SEED_URL, email: env.SEED_EMAIL, password: env.SEED_PASSWORD, device: env.PDASH_DEVICE });
  assert.match(parseArgs(['cases.json'], env).asOf, /^\d{4}-\d{2}-\d{2}$/);
  assert.equal(parseArgs(['cases.json', '--as-of', '2026-13-40'], env).ok, false);
  assert.equal(parseArgs(['cases.json', '--as-of'], env).ok, false);
});

const good = { id: 'G-x', title: 't', project: 'P', params: {}, assertions: [{ type: 'expect', table: 'best', role: 'R', name: 'A', within: 1 }] };

test('parseCases: a valid file', () => {
  assert.deepEqual(parseCases(JSON.stringify([good])), [good]);
});

test('parseCases: malformed JSON, a case without id, an unknown type, known without why', () => {
  assert.throws(() => parseCases('[{ "id": '), /JSON/);
  assert.throws(() => parseCases('{}'), /array/);
  assert.throws(() => parseCases(JSON.stringify([good, { ...good, id: undefined }])), /case 2/);
  assert.throws(() => parseCases(JSON.stringify([{ ...good, assertions: [{ ...good.assertions[0], type: 'maybe' }] }])), /G-x.*assertion 1/);
  assert.throws(() => parseCases(JSON.stringify([{ ...good, assertions: [{ ...good.assertions[0], table: 'other' }] }])), /G-x/);
  assert.throws(() => parseCases(JSON.stringify([{ ...good, assertions: [{ ...good.assertions[0], known: 'cycle 2' }] }])), /G-x.*why/);
  assert.throws(() => parseCases(JSON.stringify([good, good])), /G-x.*twice/);
});

test('resolveProjects: by exact id or exact name; ambiguous and missing names name the case', () => {
  const projects = [{ id: 'id-1', name: 'Alpha' }, { id: 'id-2', name: 'Beta' }, { id: 'id-3', name: 'Beta' }];
  const map = resolveProjects([{ id: 'G-1', project: 'id-2' }, { id: 'G-2', project: 'Alpha' }], projects);
  assert.deepEqual([...map], [['G-1', 'id-2'], ['G-2', 'id-1']]);
  assert.throws(() => resolveProjects([{ id: 'G-3', project: 'Beta' }], projects), /ambiguous.*G-3/);
  assert.throws(() => resolveProjects([{ id: 'G-4', project: 'Gamma' }], projects), /not found.*G-4/);
});
