const test = require('node:test');
const assert = require('node:assert/strict');
const { parseArgs, parseCsv, planChanges, FAMILIES, run } = require('./role-attributes-load');

const ENV = { SEED_URL: 'http://stack', SEED_EMAIL: 'a@b.c', SEED_PASSWORD: 's3cret-pass', PDASH_DEVICE: 'dev' };

test('parseArgs: file and --apply; without file or credentials → usage, code 2, no password', () => {
  assert.deepEqual(parseArgs(['roles.csv'], ENV), { ok: true, file: 'roles.csv', apply: false, url: 'http://stack', email: 'a@b.c', password: 's3cret-pass', device: 'dev' });
  assert.equal(parseArgs(['--apply', 'roles.csv'], ENV).apply, true);
  assert.equal(parseArgs(['--apply', 'roles.csv'], ENV).device, 'dev');
  for (const [argv, env] of [[[], ENV], [['roles.csv'], { SEED_URL: 'x' }], [['a.csv', 'b.csv'], ENV], [['--bogus', 'a.csv'], ENV]]) {
    const r = parseArgs(argv, env);
    assert.equal(r.ok, false);
    assert.equal(r.code, 2);
    assert.match(r.usage, /Usage:/);
    assert.equal(r.usage.includes('s3cret-pass'), false);
  }
});

test('parseCsv: BOM, quoted fields with commas and quotes, CRLF', () => {
  const text = '﻿code,department,description\r\n"A - ONE","Medical","Writes, reviews ""and"" edits"\r\nB,,\r\n';
  assert.deepEqual(parseCsv(text), [
    { code: 'A - ONE', department: 'Medical', description: 'Writes, reviews "and" edits' },
    { code: 'B', department: '', description: '' },
  ]);
  assert.deepEqual(parseCsv('code\n"multi\nline"\n'), [{ code: 'multi\nline' }]);
});

test('FAMILIES: every discipline of the spec table has its family', () => {
  assert.equal(FAMILIES['medical writing'], 'Medical writing');
  assert.equal(FAMILIES['medical science'], 'Medical science');
  assert.equal(FAMILIES['copy'], 'Copywriting');
  assert.equal(FAMILIES['content'], 'Content');
  assert.equal(FAMILIES['design'], 'Visual design');
  assert.equal(FAMILIES['ux'], 'UX');
  assert.equal(FAMILIES['executive'], 'Account');
  assert.equal(FAMILIES['qa'], 'QA');
  assert.equal(Object.keys(FAMILIES).length, 17);
});

const row = (code, department, discipline, seniority, description = '') => ({ code, department, discipline, seniority, description });
const db = (id, code, extra = {}) => ({ id, code, version: 3, department: null, discipline: null, family: null, seniority: null, description: null, ...extra });

test('planChanges: family from the discipline, the corrections, GREENLIGHT untouched, aligned roles left out, missing codes listed', () => {
  const csv = [
    row('HWGACCSVS - DIRECTOR', 'Account Services', 'Account', '6', 'Leads the account.'),
    row('HWGDEV', 'Development', 'Development', ''),
    row('HWGINTERN - MEDICAL', 'Medical', 'Medical writing', '1'),
    row('HWGCREAT - CONTENT SPECIALIST', 'Creative', 'Copy', '4'),
    row('HWGMEDICAL - SR STRATEGIST', 'Medical', 'Medical science', '5'),
    row('GREENLIGHT SHARED RESOURCE', '', '', ''),
    row('hwgcopy - writer ', 'Creative', ' copy ', '4'),
    row('NOT IN DB', 'X', 'Data', '2'),
  ];
  const roles = [
    db('1', 'HWGACCSVS - DIRECTOR'), db('2', 'HWGDEV'), db('3', 'HWGINTERN - MEDICAL'), db('4', 'GREENLIGHT SHARED RESOURCE'),
    db('5', 'HWGCOPY - WRITER', { department: 'Creative', discipline: 'Copy', family: 'Copywriting', seniority: 4 }),
    db('6', 'ONLY IN DB'), db('7', 'HWGCREAT - CONTENT SPECIALIST'), db('8', 'HWGMEDICAL - SR STRATEGIST'),
  ];
  const p = planChanges(csv, roles);
  const byCode = Object.fromEntries(p.changes.map(c => [c.code, c]));
  assert.deepEqual(byCode['HWGACCSVS - DIRECTOR'], { id: '1', code: 'HWGACCSVS - DIRECTOR', version: 3,
    set: { department: 'Account Services', discipline: 'Account', family: 'Account', seniority: 6, description: 'Leads the account.' } });
  assert.equal(byCode.HWGDEV.set.seniority, 1);
  assert.equal(byCode.HWGDEV.set.family, 'Development');
  assert.deepEqual([byCode['HWGINTERN - MEDICAL'].set.discipline, byCode['HWGINTERN - MEDICAL'].set.family], ['Medical science', 'Medical science']);
  assert.deepEqual([byCode['HWGCREAT - CONTENT SPECIALIST'].set.discipline, byCode['HWGCREAT - CONTENT SPECIALIST'].set.family], ['Content', 'Content']);
  assert.deepEqual([byCode['HWGMEDICAL - SR STRATEGIST'].set.discipline, byCode['HWGMEDICAL - SR STRATEGIST'].set.family], ['Medical writing', 'Medical writing']);
  assert.equal(byCode['GREENLIGHT SHARED RESOURCE'], undefined);
  assert.equal(byCode['HWGCOPY - WRITER'], undefined);
  assert.deepEqual(p.missingInDb, ['NOT IN DB']);
  assert.deepEqual(p.missingInCsv, ['ONLY IN DB']);
  assert.deepEqual(p.unknownDisciplines, []);
});

test('planChanges: only the fields that differ; an unknown discipline is listed and gets no family', () => {
  const roles = [db('1', 'A', { department: 'Data', discipline: 'Data', family: 'Data', seniority: 2 }), db('2', 'B')];
  const p = planChanges([row('A', 'Data', 'Data', '3'), row('B', 'Lab', 'Alchemy', '2')], roles);
  assert.deepEqual(p.changes.find(c => c.code === 'A').set, { seniority: 3 });
  assert.deepEqual(p.changes.find(c => c.code === 'B').set, { department: 'Lab', discipline: 'Alchemy', seniority: 2 });
  assert.deepEqual(p.unknownDisciplines, ['B: Alchemy']);
});

// A fake stack: answers login, GET /api/roles and PATCH, recording every call.
function fakeStack(roles) {
  const calls = [];
  const state = roles.map(r => ({ ...r }));
  const json = (status, data) => ({ status, headers: { get: () => null }, json: async () => data });
  const fetch = async (url, opts = {}) => {
    const method = opts.method || 'GET';
    const path = new URL(url).pathname;
    calls.push(`${method} ${path}`);
    if (path === '/api/auth/login') return json(200, { ok: true });
    if (path === '/api/roles' && method === 'GET') return json(200, state.map(r => ({ ...r })));
    const m = path.match(/^\/api\/roles\/(.+)$/);
    if (m && method === 'PATCH') {
      const body = JSON.parse(opts.body);
      const r = state.find(x => x.id === m[1]);
      if (body.version !== r.version) return json(409, { code: 'STALE' });
      Object.assign(r, body, { version: r.version + 1 });
      // the server's move: the other roles of the discipline take the family
      const moved = state.filter(x => x.id !== r.id && x.discipline && r.discipline && x.discipline.toLowerCase() === r.discipline.toLowerCase() && x.family !== r.family);
      for (const x of moved) { x.family = r.family; x.version += 1; }
      return json(200, { ...r, moved: moved.map(x => x.code) });
    }
    return json(404, {});
  };
  return { fetch, calls, state };
}

const quiet = () => {};
const CSV = 'code,department,discipline,seniority,description\nA,Data,Data,2,\nB,Data,Data,3,\n';

test('without --apply nothing is written', async () => {
  const stack = fakeStack([db('1', 'A'), db('2', 'B')]);
  const code = await run({ args: { ...parseArgs(['x.csv'], ENV) }, fetch: stack.fetch, readFile: () => CSV, log: quiet });
  assert.equal(code, 0);
  assert.equal(stack.calls.some(c => c.startsWith('PATCH')), false);
  assert.deepEqual(stack.calls, ['POST /api/auth/login', 'GET /api/roles']);
});

test('with --apply every role is written with its current version, even after a move bumped it', async () => {
  const stack = fakeStack([db('1', 'A'), db('2', 'B', { discipline: 'Data', family: 'Old' })]);   // A's save moves B: version 4
  const code = await run({ args: { ...parseArgs(['--apply', 'x.csv'], ENV) }, fetch: stack.fetch, readFile: () => CSV, log: quiet });
  assert.equal(code, 0);
  assert.deepEqual(stack.state.map(r => [r.code, r.family, r.seniority]), [['A', 'Data', 2], ['B', 'Data', 3]]);
  assert.equal(stack.calls.filter(c => c.startsWith('PATCH')).length, 2);
});

test('parseArgs: without PDASH_DEVICE → usage before any request (a login without a trusted device emails a code)', () => {
  const { PDASH_DEVICE, ...noDevice } = ENV;
  void PDASH_DEVICE;
  const r = parseArgs(['roles.csv'], noDevice);
  assert.equal(r.ok, false);
  assert.equal(r.code, 2);
  assert.match(r.usage, /PDASH_DEVICE/);
});
