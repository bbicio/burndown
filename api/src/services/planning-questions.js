'use strict';
// DB loading for the Team assistant's planning questions (spec 2026-12-17-team-assistant-planning-questions §2).
// The tools themselves are pure (api/src/lib/planning-questions.js); this file only builds their context,
// once per /chat request and only when the model first calls one of them. Read-only: no write anywhere.
const { query } = require('../db/client');
const { getPlanningData } = require('./planning-data');
const { buildMatchContext } = require('../lib/match-resource');
const Q = require('../lib/planning-questions');

const RUNNERS = {
  person_load: Q.personLoad,
  load_overview: Q.loadOverview,
  project_plan: Q.projectPlan,
  role_demand: Q.roleDemand,
};

const isPlanningTool = name => Object.prototype.hasOwnProperty.call(RUNNERS, name);

// → QuestionContext { data, people, roles, matchCtx }. Resources without a job title are kept, without a role.
async function prepareGeneral() {
  const [data, resRes, rolesRes] = await Promise.all([
    getPlanningData(),
    query(`SELECT r.id, r.first_name, r.last_name, r.status, ro.code, ro.label, ro.department, ro.family
           FROM resources r LEFT JOIN roles ro ON ro.id = r.role_id`),
    query('SELECT code, label, department, family FROM roles'),
  ]);
  const people = resRes.rows.map(r => ({
    id: r.id, name: `${r.first_name || ''} ${r.last_name || ''}`.trim(), status: r.status,
    roleCode: r.code || null, roleLabel: r.label || r.code || null, department: r.department || null, family: r.family || null,
  }));
  return { data, people, roles: rolesRes.rows, matchCtx: buildMatchContext(data.resources, data.aliases) };
}

// The departments and families in use, for the <planning_data> block of a chat without a project.
async function loadValuesInUse() {
  const { rows } = await query('SELECT department, family FROM roles');
  return { departments: Q.valuesOf(rows, 'department'), families: Q.valuesOf(rows, 'family') };
}

// → the tool's result object, or null for a name that is not a planning tool.
function runPlanningTool(ctx, name, input, { asOf }) {
  if (!isPlanningTool(name)) return null;
  return RUNNERS[name](ctx, input || {}, { asOf });
}

module.exports = { prepareGeneral, loadValuesInUse, runPlanningTool, isPlanningTool };
