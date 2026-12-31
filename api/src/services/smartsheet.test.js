'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { smartsheetConfig, createClient, SmartsheetError } = require('./smartsheet');
const { REQUIRED_COLUMNS } = require('../lib/smartsheet-sheet');

const TOKEN = 'tok-SECRET-123';
const config = { configured: true, baseUrl: 'https://api.smartsheet.com/2.0', token: TOKEN, workspaceId: '777', templateId: '555', serviceAccount: 'svc@example.com' };
const columns = REQUIRED_COLUMNS.map((title, i) => ({ id: 100 + i, title, type: 'TEXT_NUMBER' }));
const colId = t => columns.find(c => c.title === t).id;

function fakeLog() { const lines = []; return { lines, warn: (...a) => lines.push(a.join(' ')), info: (...a) => lines.push(a.join(' ')), error: (...a) => lines.push(a.join(' ')) }; }
const json = (status, body) => ({ ok: status >= 200 && status < 300, status, json: async () => body });
function recorder(handler) {
  const calls = [];
  const fetchImpl = async (url, opts) => { calls.push({ url, method: opts.method, headers: opts.headers, body: opts.body ? JSON.parse(opts.body) : undefined }); return handler(calls[calls.length - 1], calls.length); };
  return { calls, fetchImpl };
}
const client = (fetchImpl, extra = {}) => createClient({ config, fetchImpl, log: fakeLog(), sleep: async () => {}, ...extra });

test('smartsheetConfig: configured only with token, workspace and template', () => {
  const c = smartsheetConfig({});
  assert.strictEqual(c.configured, false);
  assert.strictEqual(c.baseUrl, 'https://api.smartsheet.com/2.0');
  assert.strictEqual(smartsheetConfig({ SMARTSHEET_TOKEN: 't', SMARTSHEET_WORKSPACE_ID: '1', SMARTSHEET_TEMPLATE_ID: '2' }).configured, true);
  assert.strictEqual(smartsheetConfig({ SMARTSHEET_TOKEN: 't', SMARTSHEET_WORKSPACE_ID: '1' }).configured, false);
});

test('not configured: 503 SMARTSHEET_NOT_CONFIGURED, no request', async () => {
  const { calls, fetchImpl } = recorder(() => json(200, {}));
  const c = createClient({ config: smartsheetConfig({}), fetchImpl, log: fakeLog() });
  await assert.rejects(c.getSheet('x'), e => e.status === 503 && e.code === 'SMARTSHEET_NOT_CONFIGURED' && e.message === 'Smartsheet is not configured');
  assert.strictEqual(calls.length, 0);
});

test('getSheet: bearer token, base URL, columns mapped', async () => {
  const { calls, fetchImpl } = recorder(() => json(200, { id: 9, name: 'S', permalink: 'https://app.smartsheet.com/sheets/Ab', columns: [{ id: 1, title: 'Start', type: 'DATE', primary: false }], rows: [] }));
  const s = await client(fetchImpl).getSheet('Ab12');
  assert.deepStrictEqual(s, { id: 9, name: 'S', permalink: 'https://app.smartsheet.com/sheets/Ab', columns: [{ id: 1, title: 'Start', type: 'DATE' }] });
  assert.strictEqual(calls[0].headers.Authorization, `Bearer ${TOKEN}`);
  assert.ok(calls[0].url.startsWith('https://api.smartsheet.com/2.0/sheets/Ab12'));
});

test('getSheet: 404, 403 and 401 → 400 SMARTSHEET_RULE naming the service account; no retry', async () => {
  for (const status of [404, 403, 401]) {
    const { calls, fetchImpl } = recorder(() => json(status, { errorCode: 1006 }));
    await assert.rejects(client(fetchImpl).getSheet('Ab12'), e => e instanceof SmartsheetError && e.status === 400 && e.code === 'SMARTSHEET_RULE'
      && e.message === 'PDash cannot open this sheet. Share it with svc@example.com and try again');
    assert.strictEqual(calls.length, 1);
  }
});

test('500 with an HTML body → 502, nothing of the body or token leaks', async () => {
  const log = fakeLog();
  const fetchImpl = async () => ({ ok: false, status: 500, json: async () => { throw new Error('not json'); }, text: async () => '<html>secret-body</html>' });
  const c = createClient({ config, fetchImpl, log });
  await assert.rejects(c.getSheet('x'), e => {
    assert.strictEqual(e.status, 502);
    assert.strictEqual(e.code, 'SMARTSHEET_UNAVAILABLE');
    assert.strictEqual(e.message, 'Smartsheet is not available right now. Try again later');
    const dump = JSON.stringify(e) + e.message;
    assert.ok(!dump.includes('secret-body') && !dump.includes(TOKEN));
    assert.ok(!('upstream' in JSON.parse(JSON.stringify(e))));
    assert.strictEqual(e.upstream, 500);
    return true;
  });
  assert.ok(log.lines.length > 0);
  assert.ok(log.lines.every(l => !l.includes(TOKEN) && !l.includes('secret-body')));
});

test('200 with a non-JSON body → 502', async () => {
  const fetchImpl = async () => ({ ok: true, status: 200, json: async () => { throw new Error('bad'); } });
  await assert.rejects(client(fetchImpl).getSheet('x'), e => e.status === 502);
});

test('a request that never resolves is cut by the timeout → 502', async () => {
  const fetchImpl = () => new Promise(() => {});
  await assert.rejects(client(fetchImpl, { timeoutMs: 20 }).getSheet('x'), e => e.status === 502 && e.upstream === 'timeout');
});

test('network failure → 502, the log has no token', async () => {
  const log = fakeLog();
  const c = createClient({ config, fetchImpl: async () => { throw new Error(`boom ${TOKEN}`); }, log });
  await assert.rejects(c.deleteSheet('1'), e => e.status === 502 && e.upstream === 'network' && !e.message.includes(TOKEN));
  assert.ok(log.lines.every(l => !l.includes(TOKEN)));
});

test('401 outside getSheet → 502 with the refused-account text', async () => {
  const { fetchImpl } = recorder(() => json(401, {}));
  await assert.rejects(client(fetchImpl).deleteSheet('1'), e => e.status === 502 && e.message === 'Smartsheet refused the PDash service account');
});

test('copyTemplate: copy call, destinationId as a number, then the read of the new sheet', async () => {
  const { calls, fetchImpl } = recorder(call => call.method === 'POST'
    ? json(200, { message: 'SUCCESS', result: { id: 42, name: 'N', permalink: 'p' } })
    : json(200, { id: 42, name: 'N', permalink: 'p', columns }));
  const s = await client(fetchImpl).copyTemplate('N');
  assert.strictEqual(calls[0].url, 'https://api.smartsheet.com/2.0/sheets/555/copy');
  assert.deepStrictEqual(calls[0].body, { destinationType: 'workspace', destinationId: 777, newName: 'N' });
  assert.strictEqual(s.id, 42);
  assert.strictEqual(s.columns.length, columns.length);
});

test('copyTemplate: a 404 right after the copy is retried, up to 5 times', async () => {
  let reads = 0, sleeps = 0;
  const { calls, fetchImpl } = recorder(call => {
    if (call.method === 'POST') return json(200, { result: { id: 42, name: 'N', permalink: 'p' } });
    return ++reads <= 2 ? json(404, {}) : json(200, { id: 42, name: 'N', permalink: 'p', columns });
  });
  const s = await client(fetchImpl, { sleep: async () => { sleeps++; } }).copyTemplate('N');
  assert.strictEqual(s.id, 42);
  assert.strictEqual(calls.length, 4);
  assert.strictEqual(sleeps, 2);
});

test('copyTemplate: 404 on every read gives up after 5 retries with a 502', async () => {
  const { calls, fetchImpl } = recorder(call => call.method === 'POST' ? json(200, { result: { id: 42, name: 'N', permalink: 'p' } }) : json(404, {}));
  await assert.rejects(client(fetchImpl).copyTemplate('N'), e => e.status === 502);
  assert.strictEqual(calls.length, 1 + 6);
});

test('addRows: phases first in one request, then one request per phase with parentId; only allowed columns', async () => {
  let n = 1000;
  const { calls, fetchImpl } = recorder(call => json(200, { result: call.body.map(() => ({ id: ++n })) }));
  const plan = { groups: [
    { name: 'Design', tasks: [{ name: 'T1', start: '2027-01-04', finish: '2027-01-15', pdashTaskId: 'abc' }, { name: 'T2', start: null, finish: null, pdashTaskId: '' }], milestone: { name: 'Design done', date: '2027-01-15' } },
    { name: 'Build', tasks: [{ name: 'T3', start: '2027-02-01', finish: '2027-02-05', pdashTaskId: 'def' }], milestone: null },
    { name: 'Empty', tasks: [], milestone: null },
  ] };
  await client(fetchImpl).addRows(9, columns, plan);

  assert.strictEqual(calls.length, 3);
  assert.ok(calls.every(c => c.url === 'https://api.smartsheet.com/2.0/sheets/9/rows' && c.method === 'POST'));
  const [phases, design, build] = calls.map(c => c.body);
  assert.strictEqual(phases.length, 3);
  for (const r of phases) {
    assert.strictEqual(r.toBottom, true);
    assert.deepStrictEqual(r.cells.map(c => c.columnId), [colId('Task Name')]);
  }
  assert.ok(design.every(r => r.parentId === 1001 && r.toBottom === true));
  assert.ok(build.every(r => r.parentId === 1002 && r.toBottom === true));
  const byCol = r => Object.fromEntries(r.cells.map(c => [columns.find(x => x.id === c.columnId).title, c.value]));
  assert.deepStrictEqual(byCol(design[0]), { 'Task Name': 'T1', Start: '2027-01-04', Finish: '2027-01-15T23:59:59', 'PDash task ID': 'abc' });
  assert.deepStrictEqual(byCol(design[1]), { 'Task Name': 'T2' });
  assert.deepStrictEqual(byCol(design[2]), { 'Task Name': 'Design done', Start: '2027-01-15', Duration: '0', Milestone: true });
  assert.deepStrictEqual(byCol(build[0]), { 'Task Name': 'T3', Start: '2027-02-01', Finish: '2027-02-05T23:59:59', 'PDash task ID': 'def' });
});

test('addRows: a template lacking a column is refused before any request', async () => {
  const { calls, fetchImpl } = recorder(() => json(200, { result: [] }));
  await assert.rejects(client(fetchImpl).addRows(9, columns.filter(c => c.title !== 'Duration'), { groups: [{ name: 'A', tasks: [], milestone: null }] }),
    e => e.status === 400 && e.message === 'The Smartsheet template lacks these columns: Duration');
  assert.strictEqual(calls.length, 0);
});

test('addRows: an answer with the wrong number of rows → 502', async () => {
  const { fetchImpl } = recorder(() => json(200, { result: [] }));
  await assert.rejects(client(fetchImpl).addRows(9, columns, { groups: [{ name: 'A', tasks: [], milestone: null }] }), e => e.status === 502);
});

test('deleteSheet: DELETE /sheets/{id}', async () => {
  const { calls, fetchImpl } = recorder(() => json(200, { message: 'SUCCESS' }));
  await client(fetchImpl).deleteSheet('9');
  assert.strictEqual(calls[0].method, 'DELETE');
  assert.strictEqual(calls[0].url, 'https://api.smartsheet.com/2.0/sheets/9');
});

test('timeout covers the body read: headers sent, body stalls → 502', async () => {
  const fetchImpl = async () => ({ ok: true, status: 200, json: () => new Promise(() => {}) });
  await assert.rejects(client(fetchImpl, { timeoutMs: 20 }).getSheet('x'), e => e.status === 502 && e.code === 'SMARTSHEET_UNAVAILABLE' && e.upstream === 'timeout');
});

test('copyTemplate: errors after the copy carry copiedSheetId, never serialized', async () => {
  const copyThen = readAnswer => recorder(call => call.method === 'POST' ? json(200, { result: { id: 42, name: 'N', permalink: 'p' } }) : readAnswer());
  for (const read of [() => json(404, {}), () => json(500, {}), () => json(401, {})]) {
    const { fetchImpl } = copyThen(read);
    await assert.rejects(client(fetchImpl).copyTemplate('N'), e => {
      assert.strictEqual(e.copiedSheetId, 42);
      assert.ok(!JSON.stringify(e).includes('copiedSheetId'));
      return true;
    });
  }
});

test('copyTemplate: a copy read with non-array columns is a 502 carrying copiedSheetId, not a TypeError', async () => {
  const { fetchImpl } = recorder(call => call.method === 'POST'
    ? json(200, { result: { id: 42, name: 'N', permalink: 'p' } })
    : json(200, { id: 42, name: 'N', permalink: 'p', columns: { not: 'an array' } }));
  await assert.rejects(client(fetchImpl).copyTemplate('N'), e => {
    assert.ok(e instanceof SmartsheetError);
    assert.strictEqual(e.status, 502);
    assert.strictEqual(e.code, 'SMARTSHEET_UNAVAILABLE');
    assert.strictEqual(e.copiedSheetId, 42);
    return true;
  });
});

test('a non-ok answer has its body cancelled, never read into the message', async () => {
  let cancelled = 0;
  let read = 0;
  const res = { ok: false, status: 500, json: async () => { read++; return { message: 'SECRET' }; }, body: { cancel: async () => { cancelled++; } } };
  await assert.rejects(client(async () => res).getSheet('x'), e => e.status === 502 && !e.message.includes('SECRET'));
  assert.strictEqual(cancelled, 1);
  assert.strictEqual(read, 0);
});

test('copyTemplate: a copy answer without an id has no copiedSheetId; a failed copy neither', async () => {
  const noId = recorder(() => json(200, { result: {} }));
  await assert.rejects(client(noId.fetchImpl).copyTemplate('N'), e => e.status === 502 && e.copiedSheetId === undefined);
  const failed = recorder(() => json(500, {}));
  await assert.rejects(client(failed.fetchImpl).copyTemplate('N'), e => e.status === 502 && e.copiedSheetId === undefined);
});

const scheduleBody = {
  id: 9, name: 'S', permalink: 'https://app.smartsheet.com/sheets/Ab', totalRowCount: 2,
  columns: [
    { id: 1, title: 'Task Name', type: 'TEXT_NUMBER', primary: true, tags: ['GANTT_TASK_NAME'], index: 0 },
    { id: 2, title: 'Assigned To', type: 'CONTACT_LIST', index: 1 },
  ],
  rows: [
    { id: 11, rowNumber: 1, cells: [{ columnId: 1, value: 'Phase' }, { columnId: 2, value: 'x@y.z' }] },
    { id: 12, rowNumber: 2, parentId: 11, cells: [{ columnId: 1, value: 'Task', displayValue: 'Task' }, { columnId: 2 }] },
  ],
};

test('readSchedule: one request with pageSize and page, rows keep every cell', async () => {
  const { calls, fetchImpl } = recorder(() => json(200, scheduleBody));
  const s = await client(fetchImpl).readSchedule('123');
  assert.strictEqual(calls.length, 1);
  assert.strictEqual(calls[0].url, 'https://api.smartsheet.com/2.0/sheets/123?pageSize=1000&page=1');
  assert.strictEqual(calls[0].headers.Authorization, `Bearer ${TOKEN}`);
  assert.strictEqual(s.id, 9);
  assert.strictEqual(s.permalink, 'https://app.smartsheet.com/sheets/Ab');
  assert.strictEqual(s.totalRowCount, 2);
  assert.deepStrictEqual(s.columns[0], { id: 1, title: 'Task Name', type: 'TEXT_NUMBER', tags: ['GANTT_TASK_NAME'], primary: true });
  assert.deepStrictEqual(s.columns[1], { id: 2, title: 'Assigned To', type: 'CONTACT_LIST', tags: [], primary: false });
  assert.strictEqual(s.rows.length, 2);
  assert.strictEqual(s.rows[0].parentId, undefined);
  assert.strictEqual(s.rows[1].parentId, 11);
  assert.strictEqual(s.rows[0].cells.length, 2);
  assert.deepStrictEqual(s.rows[0].cells[1], { columnId: 2, value: 'x@y.z' });
});

test('readSchedule: 401, 403, 404 → 400 SMARTSHEET_RULE with upstream = the status', async () => {
  for (const status of [401, 403, 404]) {
    const { fetchImpl } = recorder(() => json(status, {}));
    await assert.rejects(client(fetchImpl).readSchedule('123'), e => e instanceof SmartsheetError && e.status === 400
      && e.code === 'SMARTSHEET_RULE' && e.upstream === status
      && e.message === 'PDash cannot open this sheet. Share it with svc@example.com and try again');
  }
});

test('readSchedule: 500 with an HTML body → 502, nothing leaks', async () => {
  const log = fakeLog();
  const fetchImpl = async () => ({ ok: false, status: 500, json: async () => { throw new Error('x'); }, text: async () => '<html>secret-body</html>' });
  await assert.rejects(createClient({ config, fetchImpl, log }).readSchedule('123'), e => {
    assert.strictEqual(e.status, 502);
    assert.ok(!(e.message + JSON.stringify(e)).includes('secret-body'));
    return true;
  });
  assert.ok(log.lines.length > 0);
  assert.ok(log.lines.every(l => !l.includes(TOKEN) && !l.includes('secret-body')));
});

test('readSchedule: rows that are not an array → 502', async () => {
  const { fetchImpl } = recorder(() => json(200, { ...scheduleBody, rows: 'nope' }));
  await assert.rejects(client(fetchImpl).readSchedule('123'), e => e.status === 502 && e.code === 'SMARTSHEET_UNAVAILABLE');
});
