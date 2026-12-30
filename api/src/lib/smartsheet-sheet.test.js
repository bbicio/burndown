const test = require('node:test');
const assert = require('node:assert/strict');
const {
  parseSheetRef, sheetName, buildSheetPlan, baselineRows, missingTemplateColumns,
  dateColumns, isOpenablePermalink, REQUIRED_COLUMNS, OTHER_TASKS, MILESTONE_SUFFIX
} = require('./smartsheet-sheet');

test('constants', () => {
  assert.equal(OTHER_TASKS, 'Other tasks');
  assert.equal(MILESTONE_SUFFIX, ' complete');
  assert.deepEqual(REQUIRED_COLUMNS, ['Task Name', 'Start', 'Finish', 'Duration', 'Predecessors', 'Milestone', 'PDash task ID']);
});

test('parseSheetRef reads permalinks and ids, ignoring query and fragment', () => {
  assert.deepEqual(parseSheetRef('https://app.smartsheet.com/sheets/Ab12cd?view=gantt#x'), { kind: 'permalink', code: 'Ab12cd' });
  assert.deepEqual(parseSheetRef('https://app.smartsheet.eu/sheets/Ab12cd'), { kind: 'permalink', code: 'Ab12cd' });
  assert.deepEqual(parseSheetRef(' 4495029663125380 '), { kind: 'id', id: '4495029663125380' });
});

test('parseSheetRef refuses everything else', () => {
  for (const bad of ['https://evil.com/sheets/Ab12', 'javascript:alert(1)', '', '   ', 'https://app.smartsheet.com/sheets/', null, undefined, 42]) {
    assert.equal(parseSheetRef(bad), null, String(bad));
  }
});

test('sheetName joins code and name and caps at 50 characters', () => {
  assert.equal(sheetName('LUM27.201', 'CarePath App'), 'LUM27.201 CarePath App');
  assert.equal(sheetName(null, 'X'), 'X');
  const long = sheetName(null, 'a'.repeat(60));
  assert.equal(long.length, 50);
  assert.equal(long[49], '…');
  assert.equal(sheetName(null, 'a'.repeat(50)).length, 50);
});

const phases = [
  { id: 'p2', title: 'Build', sort_order: 2 },
  { id: 'p1', title: 'Design', sort_order: 1 },
  { id: 'p3', title: 'Empty', sort_order: 3 }
];
const proposalTasks = [
  { phase_id: 'p1', name: 'Wireframes' },
  { phase_id: 'p2', name: 'Coding' },
  { phase_id: 'p2', name: 'Testing' },
  { phase_id: 'p1', name: 'Testing' }
];

test('buildSheetPlan groups tasks under phases in order, with milestone at latest finish', () => {
  const projectTasks = [
    { id: 't1', name: ' coding ', start_date: '20270301', end_date: '20270331', sort_order: 1 },
    { id: 't2', name: 'WIREFRAMES', start_date: '20270101', end_date: '20270115', sort_order: 1 },
    { id: 't3', name: 'Wireframes 2', start_date: '20270110', end_date: '20270120', sort_order: 2 },
    { id: 't4', name: 'Testing', start_date: '20270401', end_date: '20270410', sort_order: 3 }
  ];
  const plan = buildSheetPlan({ phases, proposalTasks, projectTasks });
  assert.deepEqual(plan.groups.map(g => g.name), ['Design', 'Build', OTHER_TASKS].map(n => n));
  const [design, build, other] = plan.groups;
  assert.deepEqual(design.tasks, [{ name: 'WIREFRAMES', start: '2027-01-01', finish: '2027-01-15', pdashTaskId: 't2' },
    { name: 'Testing', start: '2027-04-01', finish: '2027-04-10', pdashTaskId: 't4' }]);
  assert.deepEqual(design.milestone, { name: 'Design complete', date: '2027-04-10' });
  assert.deepEqual(build.tasks.map(t => t.pdashTaskId), ['t1']);
  assert.deepEqual(build.milestone, { name: 'Build complete', date: '2027-03-31' });
  assert.deepEqual(other.tasks.map(t => t.pdashTaskId), ['t3']);
  assert.equal(other.milestone, null);
});

test('duplicate proposal task name goes to the first phase in order', () => {
  const plan = buildSheetPlan({
    phases, proposalTasks,
    projectTasks: [{ id: 't', name: 'Testing', start_date: '20270101', end_date: '20270102', sort_order: 1 }]
  });
  assert.deepEqual(plan.groups.map(g => g.name), ['Design']);
});

test('no unmatched tasks: Other tasks absent; phase without tasks omitted', () => {
  const plan = buildSheetPlan({
    phases, proposalTasks,
    projectTasks: [{ id: 't', name: 'Coding', start_date: '20270101', end_date: '20270102', sort_order: 1 }]
  });
  assert.deepEqual(plan.groups.map(g => g.name), ['Build']);
});

test('tasks without dates give no milestone and null dates', () => {
  const plan = buildSheetPlan({
    phases, proposalTasks,
    projectTasks: [{ id: 't', name: 'Coding', start_date: '', end_date: null, sort_order: 1 }]
  });
  assert.deepEqual(plan.groups[0].tasks[0], { name: 'Coding', start: null, finish: null, pdashTaskId: 't' });
  assert.equal(plan.groups[0].milestone, null);
});

test('no phases: only Other tasks', () => {
  const plan = buildSheetPlan({
    phases: [], proposalTasks: [],
    projectTasks: [{ id: 't', name: 'Anything', start_date: '20270101', end_date: '20270102', sort_order: 1 }]
  });
  assert.equal(plan.groups.length, 1);
  assert.equal(plan.groups[0].name, OTHER_TASKS);
  assert.equal(buildSheetPlan({ phases: [], proposalTasks: [], projectTasks: [] }).groups.length, 0);
});

test('baselineRows: phase spans children, one task row each, one milestone, sortOrder from 0', () => {
  const plan = buildSheetPlan({
    phases, proposalTasks,
    projectTasks: [
      { id: 't1', name: 'Wireframes', start_date: '20270105', end_date: '20270115', sort_order: 1 },
      { id: 't2', name: 'Testing', start_date: '20270101', end_date: '20270120', sort_order: 2 }
    ]
  });
  const rows = baselineRows(plan);
  assert.deepEqual(rows, [
    { kind: 'phase', name: 'Design', pdashTaskId: null, startDate: '2027-01-01', endDate: '2027-01-20', sortOrder: 0 },
    { kind: 'task', name: 'Wireframes', pdashTaskId: 't1', startDate: '2027-01-05', endDate: '2027-01-15', sortOrder: 1 },
    { kind: 'task', name: 'Testing', pdashTaskId: 't2', startDate: '2027-01-01', endDate: '2027-01-20', sortOrder: 2 },
    { kind: 'milestone', name: 'Design complete', pdashTaskId: null, startDate: '2027-01-20', endDate: '2027-01-20', sortOrder: 3 }
  ]);
});

test('missingTemplateColumns lists the absent required titles', () => {
  assert.deepEqual(missingTemplateColumns([{ title: 'Task Name' }, { title: 'Start' }]),
    ['Finish', 'Duration', 'Predecessors', 'Milestone', 'PDash task ID']);
  assert.deepEqual(missingTemplateColumns(REQUIRED_COLUMNS.map(title => ({ title }))), []);
});

test('dateColumns takes the two leftmost date columns', () => {
  assert.deepEqual(dateColumns([
    { id: 1, title: 'Task Name', type: 'TEXT_NUMBER' },
    { id: 2, title: 'Start', type: 'DATE' },
    { id: 3, title: 'Finish', type: 'ABSTRACT_DATETIME' },
    { id: 4, title: 'Other', type: 'DATE' }
  ]), { start: 2, finish: 3 });
  assert.equal(dateColumns([{ id: 2, title: 'Start', type: 'DATE' }]), null);
  assert.equal(dateColumns([]), null);
});

test('isOpenablePermalink accepts only https smartsheet hosts', () => {
  assert.equal(isOpenablePermalink('https://app.smartsheet.com/sheets/x'), true);
  assert.equal(isOpenablePermalink('https://app.smartsheet.eu/b/x'), true);
  assert.equal(isOpenablePermalink('http://app.smartsheet.com/sheets/x'), false);
  assert.equal(isOpenablePermalink('https://smartsheet.com.evil.io/sheets/x'), false);
  assert.equal(isOpenablePermalink('javascript:alert(1)'), false);
  assert.equal(isOpenablePermalink(null), false);
});
