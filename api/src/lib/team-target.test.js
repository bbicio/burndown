const test = require('node:test');
const assert = require('node:assert/strict');
const { profileWithoutProjects, targetCodes } = require('./team-target');

const T = { id: 'T1', name: 'Writing' };
const L = { id: 'T2', name: 'Learning' };
const C = { id: 'T3', name: 'Only target' };
function profile() {
  return {
    version: 2,
    roles: [{ code: 'MED - WRITER', hours: 300, projectCodes: ['T', 'O'],
      byProject: { T: { hours: 100, tasks: [] }, O: { hours: 200, tasks: [] } } }],
    dimensions: {
      'therapeutic-area': { name: 'Therapeutic Area', values: [
        { itemId: 'I1', value: 'Oncology', hours: 250, projectCodes: ['T', 'O'] },
        { itemId: 'I2', value: 'Cardio', hours: 50, projectCodes: ['T'] },
      ] },
    },
    projects: {
      T: { name: 'Target', projectId: 'p-target', hours: 50, tasks: [
        { name: 'Module writing', hours: 30, topics: [T, C] }, { name: 'Analysis', hours: 20, topics: [L] }] },
      O: { name: 'Other', projectId: 'p-other', hours: 200, tasks: [{ name: 'Module writing', hours: 200, topics: [T] }] },
    },
    topics: [
      { id: 'T1', name: 'Writing', projectCodes: ['O', 'T'], direct: { hours: 230, projectCodes: ['O', 'T'] }, context: { projectCodes: [] } },
      { id: 'T2', name: 'Learning', projectCodes: ['O', 'T'], direct: { hours: 20, projectCodes: ['T'] }, context: { projectCodes: ['O'] } },
      { id: 'T3', name: 'Only target', projectCodes: ['T'], direct: { hours: 30, projectCodes: ['T'] }, context: { projectCodes: [] } },
    ],
  };
}

test('removes the target from projects, role hours, topics and tags', () => {
  const p = profileWithoutProjects(profile(), ['T']);
  assert.deepEqual(Object.keys(p.projects), ['O']);
  assert.equal(p.roles[0].hours, 200);
  assert.equal(p.roles[0].byProject.T, undefined);
  assert.deepEqual(p.roles[0].projectCodes, ['O']);
  const writing = p.topics.find(t => t.id === 'T1');
  assert.equal(writing.direct.hours, 200);
  assert.deepEqual(writing.direct.projectCodes, ['O']);
  assert.deepEqual(writing.projectCodes, ['O']);
  const onco = p.dimensions['therapeutic-area'].values.find(v => v.value === 'Oncology');
  assert.equal(onco.hours, 200);
  assert.deepEqual(onco.projectCodes, ['O']);
  assert.equal(p.dimensions['therapeutic-area'].values.some(v => v.value === 'Cardio'), false, 'a value only on the target disappears');
});

test('a topic only from the target disappears; one also in another project\'s context becomes context', () => {
  const p = profileWithoutProjects(profile(), ['T']);
  assert.equal(p.topics.some(t => t.id === 'T3'), false);
  const learning = p.topics.find(t => t.id === 'T2');
  assert.deepEqual(learning.direct, { hours: 0, projectCodes: [] }, 'the shape resolveProfileTopics gives a context-only topic');
  assert.deepEqual(learning.context.projectCodes, ['O']);
});

test('removes every code of the target', () => {
  const base = profile();
  base.projects.T2 = { ...base.projects.T, name: 'Target bis' };
  base.roles[0].byProject.T2 = { hours: 50, tasks: [] };
  base.roles[0].hours += 50;
  const codes = targetCodes(base, 'p-target');
  assert.deepEqual(codes.sort(), ['T', 'T2']);
  const p = profileWithoutProjects(base, codes);
  assert.deepEqual(Object.keys(p.projects), ['O']);
  assert.equal(p.roles[0].hours, 200);
});

test('tolerates profiles without byProject or projectId', () => {
  const v1 = { version: 1, roles: [{ code: 'R', hours: 10 }], dimensions: {}, projects: { X: { name: 'X', hours: 10, tasks: [{ name: 'a', hours: 10 }] } }, topics: [] };
  assert.deepEqual(targetCodes(v1, 'p-target'), []);
  assert.deepEqual(profileWithoutProjects(v1, []), v1);
  assert.doesNotThrow(() => profileWithoutProjects(v1, ['X']));
  assert.equal(profileWithoutProjects(v1, ['X']).roles[0].hours, 10, 'no byProject: role hours cannot be split and stay');
  assert.equal(profileWithoutProjects(null, ['T']), null);
  assert.deepEqual(profileWithoutProjects(profile(), []), profile());
});

test('does not mutate its input', () => {
  const input = profile();
  const copy = structuredClone(input);
  profileWithoutProjects(input, ['T']);
  assert.deepEqual(input, copy);
});

test('targetCodes: the codes whose project is the target; none → []', () => {
  assert.deepEqual(targetCodes(profile(), 'p-target'), ['T']);
  assert.deepEqual(targetCodes(profile(), 'p-none'), []);
  assert.deepEqual(targetCodes(null, 'p-target'), []);
});

// ── Gate 3 round 1 ───────────────────────────────────────────────────────────
test('raw task topic ids merged into one final topic subtract the task hours once per raw id', () => {
  const p = {
    version: 3, roles: [], dimensions: {},
    projects: {
      T: { name: 'Target', projectId: 'p-target', hours: 10, tasks: [{ name: 'Write', hours: 10, topicIds: ['A', 'B'] }] },
      O: { name: 'Other', projectId: 'p-other', hours: 5, tasks: [{ name: 'Write', hours: 5, topicIds: ['A'] }] },
    },
    // A and B are merged into F: the profile summed 10 (A) + 10 (B) + 5 (A on O).
    topics: [{ id: 'F', name: 'Final', projectCodes: ['O', 'T'], direct: { hours: 25, projectCodes: ['O', 'T'] }, context: { projectCodes: [] } }],
  };
  const finalOf = id => (id === 'A' || id === 'B' ? 'F' : null);
  const out = profileWithoutProjects(p, ['T'], finalOf);
  assert.equal(out.topics[0].direct.hours, 5);
});

test('a v1 topic named only by the target disappears', () => {
  const p = { version: 1, roles: [], dimensions: {}, projects: { T: { name: 'T', projectId: 'p-target', hours: 1, tasks: [] } },
    topics: [{ id: 'X', name: 'Only target', projectCodes: ['T'] }] };
  assert.deepEqual(profileWithoutProjects(p, ['T']).topics, []);
});
