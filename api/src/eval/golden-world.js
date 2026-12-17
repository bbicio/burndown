'use strict';
// The synthetic world of the team assistant measures (spec 2026-12-16-team-assistant-measure §3):
// roles, people with invented names, profiles, loads and two project requirements, in the shape
// rankTeam/explainResource take. Every value here exists for a golden case or a recorded
// conversation; changing one can move a case.
const { isoDate, getCalendarWeeks } = require('../lib/planning-calendar');
const { normalizeName } = require('../lib/match-resource');
const { rankTeam, explainResource } = require('../lib/team-ranking');
const { compactRankResult } = require('../lib/assistant-chat');
const { profileWithoutProjects, targetCodes } = require('../lib/team-target');

const AS_OF = '2099-03-02';
const WINDOW = { from: '2099-03-02', to: '2099-05-31' };

const TOPICS = {
  sci: { id: 'T-SCI', name: 'Scientific writing' },
  lrn: { id: 'T-LRN', name: 'Learning design' },
  rev: { id: 'T-REV', name: 'Content review' },
  sco: { id: 'T-SCO', name: 'SCORM packaging' },
  msg: { id: 'T-MSG', name: 'Campaign messaging' },
};
const ONCOLOGY = { slug: 'therapeutic-area', listName: 'Therapeutic Area', itemId: 'I-ONC', label: 'Oncology' };
const BRAND = { slug: 'brand', listName: 'Brand', itemId: 'I-LUM', label: 'Lumora' };

// The topics a task carries, as the topic extraction would link them.
const TASK_TOPICS = {
  'Learning needs analysis': ['lrn'], 'Module writing': ['sci'], 'Medical review cycles': ['rev'],
  'E-learning build': ['sco'], 'Campaign copy': ['msg'],
};
// Project code → project id: the two world projects have theirs, every other code its own.
const PROJECT_IDS = { 'KES-01': 'p-kestrel', 'ORI-01': 'p-orion' };
const projectIdOf = code => PROJECT_IDS[code] || `p-${code.toLowerCase()}`;

// work: [[projectCode, projectName, taskName, hours]]; topics: [[topicKey, directHours, projectCodes]];
// tags: [[tag, hours]]; onProject: { roleCode: { projectCode: hours } } — the role hours spent on a project.
function profile({ roles, work = [], topics = [], tags = [], onProject = {} }) {
  const projects = {};
  for (const [code, name, task, hours] of work) {
    const p = projects[code] || (projects[code] = { name, projectId: projectIdOf(code), hours: 0, tasks: [] });
    p.hours += hours;
    p.tasks.push({ name: task, hours, topics: (TASK_TOPICS[task] || []).map(k => ({ ...TOPICS[k] })) });
  }
  const dimensions = {};
  for (const [tag, hours] of tags) {
    const d = dimensions[tag.slug] || (dimensions[tag.slug] = { name: tag.listName, values: [] });
    d.values.push({ itemId: tag.itemId, value: tag.label, hours });
  }
  return {
    version: 2,
    roles: Object.entries(roles).map(([code, hours]) => ({
      code, hours,
      ...(onProject[code] ? { byProject: Object.fromEntries(Object.entries(onProject[code]).map(([c, h]) => [c, { hours: h, tasks: [] }])) } : {}),
    })),
    dimensions,
    projects,
    topics: topics.map(([key, hours, projectCodes]) => ({
      ...TOPICS[key], projectCodes, direct: { hours, projectCodes }, context: { projectCodes: [] },
    })),
  };
}

const KES = ['KES-01', 'Kestrel Medical Education'];
const person = (id, firstName, lastName, roleCode, prof) => ({ id, firstName, lastName, roleCode, status: 'active', profile: prof });

function resources() {
  return [
    person('r-wendy', 'Wendy', 'Writer', 'MED - WRITER', profile({
      roles: { 'MED - WRITER': 900 },
      work: [['NEU-07', 'Neuro Learning Academy', 'Learning needs analysis', 80],
             ['NEU-07', 'Neuro Learning Academy', 'Module writing', 200],
             ['NEU-07', 'Neuro Learning Academy', 'Medical review cycles', 60]],
      topics: [['sci', 180, ['NEU-07']], ['lrn', 80, ['NEU-07']], ['rev', 60, ['NEU-07']]],
    })),
    // Paolo's writer-task hours are all on the target project; Olivia's are elsewhere.
    person('r-paolo', 'Paolo', 'Project', 'MED - WRITER', profile({
      roles: { 'MED - WRITER': 300 }, onProject: { 'MED - WRITER': { 'KES-01': 150 } },
      work: [[...KES, 'Module writing', 100], [...KES, 'Learning needs analysis', 50]],
      topics: [['sci', 100, ['KES-01']]],
    })),
    person('r-olivia', 'Olivia', 'Other', 'MED - WRITER', profile({
      roles: { 'MED - WRITER': 300 },
      work: [['ATL-03', 'Atlas Learning Series', 'Module writing', 40], ['ATL-03', 'Atlas Learning Series', 'Learning needs analysis', 20]],
      topics: [['sci', 40, ['ATL-03']]],
    })),
    // The Kestrel defect: 11.5 h on the target project and every writer topic "direct" put him among
    // the writer's alternatives (score 25.3 with the role component, 44.3 without).
    person('r-dario', 'Dario', 'Director', 'ACC - DIRECTOR', profile({
      roles: { 'ACC - DIRECTOR': 600 }, onProject: { 'ACC - DIRECTOR': { 'KES-01': 11.5 } },
      work: [[...KES, 'Learning needs analysis', 11.5], ['VEG-02', 'Vega Account', 'Account planning', 300]],
      topics: [['sci', 4, ['KES-01']], ['lrn', 4, ['KES-01']], ['rev', 3.5, ['KES-01']]],
    })),
    person('r-carla', 'Carla', 'Copy', 'CRE - COPYWRITER', profile({
      roles: { 'CRE - COPYWRITER': 400 },
      work: [['LYR-05', 'Lyra Brand Campaign', 'Campaign copy', 100], ['LYR-05', 'Lyra Brand Campaign', 'Module writing', 80]],
      topics: [['sci', 50, ['LYR-05']], ['lrn', 20, ['LYR-05']], ['msg', 100, ['LYR-05']]],
    })),
    person('r-olga', 'Olga', 'Onco', 'CRE - COPYWRITER', profile({
      roles: { 'CRE - COPYWRITER': 300 },
      work: [['ORB-01', 'Orbit Awareness', 'Campaign copy', 100]],
      topics: [['msg', 100, ['ORB-01']]],
      tags: [[ONCOLOGY, 200]],
    })),
    person('r-nina', 'Nina', 'Notag', 'CRE - COPYWRITER', profile({
      roles: { 'CRE - COPYWRITER': 300 },
      work: [['PAV-02', 'Pavo Retail Copy', 'Campaign copy', 40], ['PAV-02', 'Pavo Retail Copy', 'Module writing', 50]],
      topics: [['sci', 30, ['PAV-02']], ['msg', 40, ['PAV-02']]],
    })),
    person('r-ben', 'Ben', 'Busy', 'DEV - DEVELOPER', profile({
      roles: { 'DEV - DEVELOPER': 800 },
      work: [['HEL-04', 'Helix Portal', 'E-learning build', 400]],
      topics: [['sco', 300, ['HEL-04']]],
    })),
    person('r-fay', 'Fay', 'Free', 'DEV - DEVELOPER', profile({
      roles: { 'DEV - DEVELOPER': 400 },
      work: [['HEL-04', 'Helix Portal', 'E-learning build', 150]],
      topics: [['sco', 100, ['HEL-04']]],
    })),
    // Identical but for the hours of their one direct topic.
    person('r-abe', 'Abe', 'Light', 'DEV - DEVELOPER', profile({
      roles: { 'DEV - DEVELOPER': 200 },
      work: [['MIR-06', 'Mira Courses', 'E-learning build', 60]],
      topics: [['sco', 2, ['MIR-06']]],
    })),
    person('r-zoe', 'Zoe', 'Deep', 'DEV - DEVELOPER', profile({
      roles: { 'DEV - DEVELOPER': 200 },
      work: [['MIR-06', 'Mira Courses', 'E-learning build', 60]],
      topics: [['sco', 200, ['MIR-06']]],
    })),
    // Real writing experience away from the target, but another family: only the family filter keeps him out (G-09).
    person('r-arturo', 'Arturo', 'Account', 'ACC - DIRECTOR', profile({
      roles: { 'ACC - DIRECTOR': 500 },
      work: [['CYG-08', 'Cygnus Medical Series', 'Module writing', 120], ['CYG-08', 'Cygnus Medical Series', 'Account planning', 200]],
      topics: [['sci', 120, ['CYG-08']]],
    })),
    // G-11, in a family of her own so no other case moves: the strongest designer, as strong a Lead alternative
    // as any, with hours for one role only; Lena is the Lead who is left for the other role.
    person('r-mara', 'Mara', 'Multi', 'LRN - DESIGNER', profile({
      roles: { 'LRN - DESIGNER': 1500 },
      work: [['EVD-10', 'Evidence Atlas', 'Module writing', 300], ['EVD-10', 'Evidence Atlas', 'Medical review cycles', 200]],
      topics: [['sci', 300, ['EVD-10']], ['rev', 200, ['EVD-10']]],
    })),
    person('r-lena', 'Lena', 'Lead', 'LRN - LEAD', profile({
      roles: { 'LRN - LEAD': 400 },
      work: [['DOR-09', 'Dorado Evidence Hub', 'Medical review cycles', 60], ['DOR-09', 'Dorado Evidence Hub', 'Module writing', 80]],
      topics: [['rev', 60, ['DOR-09']], ['sci', 80, ['DOR-09']]],
    })),
    // Same family as the writer, another job title, relevant hours away from the target (G-10).
    person('r-stella', 'Stella', 'Strategist', 'MED - STRATEGIST', profile({
      roles: { 'MED - STRATEGIST': 400 },
      work: [['DOR-09', 'Dorado Evidence Hub', 'Medical review cycles', 60], ['DOR-09', 'Dorado Evidence Hub', 'Module writing', 80]],
      topics: [['rev', 60, ['DOR-09']], ['sci', 80, ['DOR-09']]],
    })),
  ];
}

function role(code, tasks, topics, soldHours, consumedHours) {
  return {
    code, tasks, topics: topics.map(k => ({ ...TOPICS[k] })), soldHours, consumedHours,
    neededHours: soldHours - consumedHours,
    window: { from: isoDate(WINDOW.from), to: isoDate(WINDOW.to) },
  };
}

function buildWorld() {
  const asOf = isoDate(AS_OF);
  // Ben is the most experienced developer and fully booked in every week of the window.
  const busy = { weeks: {} };
  for (const w of getCalendarWeeks(isoDate(WINDOW.from), isoDate(WINDOW.to), asOf)) busy.weeks[w.key] = { hours: 32, isPast: w.isPast };

  // Mara has 250 h free in the window: enough for one role of Lyra, not for both.
  const mara = { weeks: {} };
  for (const w of getCalendarWeeks(isoDate(WINDOW.from), isoDate(WINDOW.to), asOf)) mara.weeks[w.key] = { hours: 12.8, isPast: w.isPast };

  return {
    asOf,
    // The role attributes of Master Data (spec 2026-12-16-team-assistant-role-attributes §6).
    roles: [
      { code: 'MED - WRITER', label: 'Medical Writer', department: 'Medical', discipline: 'Medical writing', family: 'Medical', seniority: 4 },
      { code: 'DEV - DEVELOPER', label: 'Developer', department: 'Development', discipline: 'Development', family: 'Development', seniority: 3 },
      { code: 'ACC - DIRECTOR', label: 'Account Director', department: 'Account Services', discipline: 'Account', family: 'Account', seniority: 6 },
      { code: 'CRE - COPYWRITER', label: 'Copywriter', department: 'Creative', discipline: 'Copy', family: 'Creative', seniority: 4 },
      { code: 'LRN - DESIGNER', label: 'Learning Designer', department: 'Learning', discipline: 'Learning design', family: 'Learning', seniority: 4 },
      { code: 'LRN - LEAD', label: 'Learning Lead', department: 'Learning', discipline: 'Learning design', family: 'Learning', seniority: 4 },
      { code: 'MED - STRATEGIST', label: 'Medical Strategist', department: 'Medical', discipline: 'Medical science', family: 'Medical', seniority: 4 },
    ],
    resources: resources(),
    loads: new Map([['r-ben', busy], ['r-mara', mara]]),
    projects: {
      kestrel: {
        requirement: {
          projectId: 'p-kestrel', name: KES[1], tags: [],
          roles: [
            role('MED - WRITER', ['Learning needs analysis', 'Module writing', 'Medical review cycles'], ['lrn', 'sci', 'rev'], 400, 150),
            role('DEV - DEVELOPER', ['E-learning build'], ['sco'], 120, 0),
            role('ACC - DIRECTOR', ['Learning needs analysis'], ['lrn'], 40, 11.5),
          ],
        },
        projectHours: new Map([['r-paolo', 150], ['r-dario', 11.5]]),
      },
      lyra: {
        requirement: {
          projectId: 'p-lyra', name: 'Lyra Evidence Programme', tags: [],
          roles: [
            role('LRN - DESIGNER', ['Module writing'], ['sci'], 200, 0),
            role('LRN - LEAD', ['Medical review cycles'], ['rev'], 200, 0),
          ],
        },
        projectHours: new Map(),
      },
      orion: {
        requirement: {
          projectId: 'p-orion', name: 'Orion Launch', tags: [ONCOLOGY, BRAND],
          roles: [role('CRE - COPYWRITER', ['Campaign copy'], ['msg'], 80, 0)],
        },
        projectHours: new Map(),
      },
    },
  };
}

// The object rankTeam takes for one project of the world. excludeNames are full names, resolved
// like the route does (exact, case/accent-insensitive); an unknown name throws.
function rankInput(world, projectKey, params = {}, { excludeNames = [] } = {}) {
  const project = world.projects[projectKey];
  if (!project) throw new Error(`Unknown project "${projectKey}"`);
  const excludedIds = new Set();
  for (const name of excludeNames) {
    const found = world.resources.filter(r => normalizeName(`${r.firstName} ${r.lastName}`) === normalizeName(name));
    if (found.length !== 1) throw new Error(`No single resource named "${name}"`);
    excludedIds.add(found[0].id);
  }
  // As the service does: every profile without the target project, and the role attributes.
  const resources = world.resources.map(r => ({
    ...r, profile: profileWithoutProjects(r.profile, targetCodes(r.profile, project.requirement.projectId)),
  }));
  return {
    requirement: project.requirement, resources, loads: world.loads, asOf: world.asOf,
    params: { topN: 3, includeAlternatives: true, ...params }, excludedIds, projectHours: project.projectHours,
    roleInfo: roleInfoOf(world),
  };
}

// As services/planning-assistant.js prepare(): the role attributes by lower-case code.
function roleInfoOf(world) {
  return new Map(world.roles.map(({ code, ...rest }) => [code.toLowerCase(), rest]));
}

// The departments and families in use, as the service puts them in the chat's data block.
function valuesInUse(world) {
  const distinct = field => [...new Set(world.roles.map(r => r[field]).filter(Boolean))].sort((a, b) => a.localeCompare(b));
  return { departments: distinct('department'), families: distinct('family') };
}

// Runs the assistant's tools on the world: calls [{ name, input }] → [{ name, input, result }], with
// `result` what the model receives (rank_team: compactRankResult of the route's { params, tables };
// explain_resource: explainResource with the default params).
function toolCallsFor(world, projectKey, calls) {
  return calls.map(({ name, input }) => {
    if (name === 'rank_team') {
      const args = rankInput(world, projectKey, input, { excludeNames: input.excludeResources || [] });
      return { name, input, result: compactRankResult({ params: args.params, tables: rankTeam(args) }) };
    }
    if (name === 'explain_resource') {
      return { name, input, result: explainResource({ ...rankInput(world, projectKey), name: input.name, roleCode: input.role }) };
    }
    throw new Error(`Unknown tool "${name}"`);
  });
}

module.exports = { buildWorld, rankInput, toolCallsFor, roleInfoOf, valuesInUse };
