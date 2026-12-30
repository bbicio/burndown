const test = require('node:test');
const assert = require('node:assert/strict');
const {
  MAX_ROWS, scheduleColumns, normalizeRows, matchBaseline, slipDays
} = require('./smartsheet-schedule');

const col = (id, title, type, tags, primary) => ({ id, title, type, tags: tags || [], ...(primary ? { primary: true } : {}) });

test('scheduleColumns prefers the Gantt tags over titles', () => {
  const r = scheduleColumns([
    col(1, 'Start', 'ABSTRACT_DATETIME'), col(2, 'Finish', 'ABSTRACT_DATETIME'),
    col(3, 'Begin', 'ABSTRACT_DATETIME', ['GANTT_START_DATE']), col(4, 'End', 'ABSTRACT_DATETIME', ['GANTT_END_DATE'])
  ]);
  assert.equal(r.start, 3);
  assert.equal(r.finish, 4);
});

test('scheduleColumns never takes a Smartsheet baseline column', () => {
  const r = scheduleColumns([
    col(1, 'Baseline Start', 'DATE', ['BASELINE_START_DATE']), col(2, 'Baseline Finish', 'DATE', ['BASELINE_END_DATE']),
    col(3, 'Start', 'DATE', ['GANTT_START_DATE']), col(4, 'Finish', 'DATE', ['GANTT_END_DATE'])
  ]);
  assert.equal(r.start, 3);
  assert.equal(r.finish, 4);
  const noTags = scheduleColumns([
    col(1, 'B1', 'DATE', ['BASELINE_START_DATE']), col(2, 'B2', 'DATE', ['BASELINE_END_DATE']),
    col(3, 'X', 'DATE'), col(4, 'Y', 'DATE')
  ]);
  assert.equal(noTags.start, 3);
  assert.equal(noTags.finish, 4);
});

test('scheduleColumns falls back to titles, ignoring case and edge spaces', () => {
  const r = scheduleColumns([col(1, ' start ', 'DATE'), col(2, 'FINISH', 'DATE'), col(3, 'Other', 'DATE')]);
  assert.equal(r.start, 1);
  assert.equal(r.finish, 2);
});

test('scheduleColumns falls back to the first two date columns', () => {
  const r = scheduleColumns([col(1, 'A', 'DATE'), col(2, 'B', 'ABSTRACT_DATETIME'), col(3, 'C', 'DATE')]);
  assert.equal(r.start, 1);
  assert.equal(r.finish, 2);
});

test('scheduleColumns finds milestone, percent, duration and PDash task id', () => {
  const r = scheduleColumns([
    col(1, 'Milestone', 'CHECKBOX'), col(2, 'Milestone', 'TEXT_NUMBER'),
    col(3, 'Pct', 'TEXT_NUMBER', ['GANTT_PERCENT_COMPLETE']), col(4, '% Complete', 'TEXT_NUMBER'),
    col(5, 'PDash task ID', 'TEXT_NUMBER'), col(6, 'Duration', 'DURATION')
  ]);
  assert.equal(r.milestone, 1);
  assert.equal(r.percent, 3);
  assert.equal(r.pdashTaskId, 5);
  assert.equal(r.duration, 6);
  const byTitle = scheduleColumns([col(4, ' % complete ', 'TEXT_NUMBER')]);
  assert.equal(byTitle.percent, 4);
});

test('scheduleColumns answers null for absent columns', () => {
  assert.deepEqual(scheduleColumns([col(1, 'Task Name', 'TEXT_NUMBER', [], true)]), {
    start: null, finish: null, milestone: null, duration: null, percent: null, pdashTaskId: null
  });
  assert.equal(scheduleColumns(undefined).start, null);
});

const COLS = [
  col(10, 'Task Name', 'TEXT_NUMBER', [], true), col(11, 'Start', 'ABSTRACT_DATETIME', ['GANTT_START_DATE']),
  col(12, 'Finish', 'ABSTRACT_DATETIME', ['GANTT_END_DATE']), col(13, 'Duration', 'DURATION', ['GANTT_DURATION']),
  col(14, 'Milestone', 'CHECKBOX'), col(15, '% Complete', 'TEXT_NUMBER'), col(16, 'PDash task ID', 'TEXT_NUMBER')
];
const colsNoBox = COLS.filter(c => c.id !== 14);
const row = (id, parentId, cells) => ({
  id, ...(parentId != null ? { parentId } : {}),
  cells: Object.entries(cells).map(([columnId, value]) => ({ columnId: Number(columnId), value }))
});

test('normalizeRows reads dates from the text', () => {
  const { rows } = normalizeRows({
    columns: COLS,
    rows: [
      row(1, null, { 10: 'a', 11: '2027-01-15', 12: '2027-01-15T23:59:59' }),
      row(2, null, { 10: 'b', 11: '2027-01-15T08:00:00', 12: 'n/a' }),
      row(3, null, { 10: 'c' })
    ]
  });
  assert.equal(rows[0].start, '2027-01-15');
  assert.equal(rows[0].finish, '2027-01-15');
  assert.equal(rows[1].start, '2027-01-15');
  assert.equal(rows[1].finish, null);
  assert.equal(rows[2].start, null);
});

test('normalizeRows computes level, order and name', () => {
  const { rows, truncated } = normalizeRows({
    columns: COLS,
    rows: [row(1, null, { 10: 'Phase' }), row(2, 1, { 10: 'Task' }), row(3, 2, { 10: 'Sub' }), row(4, null, {}), row(5, null, { 10: 42 })]
  });
  assert.equal(truncated, false);
  assert.deepEqual(rows.map(r => r.level), [0, 1, 2, 0, 0]);
  assert.deepEqual(rows.map(r => r.order), [0, 1, 2, 3, 4]);
  assert.deepEqual(rows.map(r => r.name), ['Phase', 'Task', 'Sub', '', '42']);
  assert.equal(rows[1].parentId, 1);
  assert.equal(rows[0].parentId, null);
});

test('normalizeRows milestone from the checkbox, or from start = finish with duration 0', () => {
  const a = normalizeRows({
    columns: COLS,
    rows: [row(1, null, { 14: true }), row(2, null, { 11: '2027-01-15', 12: '2027-01-15', 13: 0, 14: false })]
  }).rows;
  assert.equal(a[0].milestone, true);
  assert.equal(a[1].milestone, false);
  const b = normalizeRows({
    columns: colsNoBox,
    rows: [
      row(1, null, { 11: '2027-01-15', 12: '2027-01-15', 13: 0 }),
      row(2, null, { 11: '2027-01-15', 12: '2027-01-15', 13: '0' }),
      row(3, null, { 11: '2027-01-15', 12: '2027-01-15', 13: '1d' }),
      row(4, null, { 11: '2027-01-15', 12: '2027-01-16', 13: 0 })
    ]
  }).rows;
  assert.deepEqual(b.map(r => r.milestone), [true, true, false, false]);
});

test('normalizeRows percent is an integer 0-100 or null', () => {
  const { rows } = normalizeRows({
    columns: COLS,
    rows: [row(1, null, { 15: 0.4 }), row(2, null, { 15: 1.7 }), row(3, null, { 15: '40%' }), row(4, null, {}), row(5, null, { 15: 0.256 })]
  });
  assert.deepEqual(rows.map(r => r.percent), [40, 100, null, null, 26]);
  const tagged = normalizeRows({
    columns: [col(10, 'N', 'TEXT_NUMBER', [], true), col(20, 'Done', 'TEXT_NUMBER', ['GANTT_PERCENT_COMPLETE'])],
    rows: [row(1, null, { 20: 0.4 })]
  }).rows;
  assert.equal(tagged[0].percent, 40);
});

test('normalizeRows reads the PDash task id as a string', () => {
  const { rows } = normalizeRows({ columns: COLS, rows: [row(1, null, { 16: 'abc' }), row(2, null, {})] });
  assert.equal(rows[0].pdashTaskId, 'abc');
  assert.equal(rows[1].pdashTaskId, null);
});

test('normalizeRows truncates at the limit and orphans children past it', () => {
  const rows = [];
  for (let i = 0; i < MAX_ROWS + 1; i++) rows.push(row(i + 1, i === MAX_ROWS ? 1 : null, { 10: `r${i}` }));
  const r = normalizeRows({ columns: COLS, rows });
  assert.equal(r.rows.length, MAX_ROWS);
  assert.equal(r.truncated, true);
  const small = normalizeRows({
    columns: COLS, rows: [row(1, null, {}), row(2, 99, {}), row(3, 1, {})]
  }, { limit: 2 });
  assert.equal(small.rows.length, 2);
  assert.equal(small.rows[1].parentId, null);
  assert.equal(small.rows[1].level, 0);
});

test('normalizeRows survives a parent cycle and emits only the Row keys', () => {
  const { rows } = normalizeRows({
    columns: COLS, rows: [row(1, 2, { 10: 'A' }), row(2, 1, { 10: 'B' })]
  });
  assert.equal(rows.length, 2);
  assert.ok(rows.every(r => r.level <= 2));
  assert.deepEqual(Object.keys(rows[0]).sort(), [
    'finish', 'id', 'level', 'milestone', 'name', 'order', 'parentId', 'pdashTaskId', 'percent', 'start'
  ]);
});

const R = (o) => ({ id: 1, parentId: null, level: 0, name: '', start: null, finish: null, milestone: false, percent: null, pdashTaskId: null, order: 0, ...o });

test('matchBaseline matches a task by PDash task id even when renamed', () => {
  const out = matchBaseline(
    [R({ name: 'Renamed', level: 1, pdashTaskId: 't1' })],
    [{ kind: 'task', name: 'Old', pdashTaskId: 't1', startDate: '2027-01-01', endDate: '2027-01-10', sortOrder: 0 }]
  );
  assert.equal(out[0].base.endDate, '2027-01-10');
});

test('matchBaseline matches a phase at level 0 and a milestone at level 1 by name', () => {
  const baseline = [
    { kind: 'phase', name: 'Design', pdashTaskId: null, startDate: '2027-01-01', endDate: '2027-02-01', sortOrder: 0 },
    { kind: 'milestone', name: 'Design complete', pdashTaskId: null, startDate: '2027-02-01', endDate: '2027-02-01', sortOrder: 1 }
  ];
  const out = matchBaseline([
    R({ id: 1, name: ' design ', level: 0 }),
    R({ id: 2, name: 'DESIGN COMPLETE', level: 1, parentId: 1 }),
    R({ id: 3, name: 'Design complete', level: 0 })
  ], baseline);
  assert.equal(out[0].base.kind, 'phase');
  assert.equal(out[1].base.kind, 'milestone');
  assert.equal(out[2].base, null);
});

test('matchBaseline uses each baseline row once, first sheet row wins', () => {
  const out = matchBaseline(
    [R({ id: 1, name: 'Design', level: 0 }), R({ id: 2, name: 'Design', level: 0 })],
    [{ kind: 'phase', name: 'Design', pdashTaskId: null, startDate: '2027-01-01', endDate: '2027-02-01', sortOrder: 0 }]
  );
  assert.notEqual(out[0].base, null);
  assert.equal(out[1].base, null);
});

test('matchBaseline leaves added rows and an empty baseline without base', () => {
  const rows = [R({ name: 'New', level: 1 })];
  assert.equal(matchBaseline(rows, [])[0].base, null);
  assert.equal(matchBaseline(rows, [{ kind: 'task', name: 'X', pdashTaskId: 't', startDate: null, endDate: null, sortOrder: 0 }])[0].base, null);
});

test('slipDays is the finish minus the baseline end in days', () => {
  const base = { endDate: '2027-01-15' };
  assert.equal(slipDays({ finish: '2027-01-20', base }), 5);
  assert.equal(slipDays({ finish: '2027-01-10', base }), -5);
  assert.equal(slipDays({ finish: null, base }), null);
  assert.equal(slipDays({ finish: '2027-01-20', base: null }), null);
  assert.equal(slipDays({ finish: '2027-03-01', base: { endDate: '2027-02-28' } }), 1);
});
