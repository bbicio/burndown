#!/usr/bin/env node
'use strict';
// Runs the team assistant chat with the real LLM on the synthetic world and measures every reply with
// checkReply and an LLM judge (spec 2026-12-16-team-assistant-measure §7). No stack, no DB: the chat
// runs in-process with services/llm.js, the system prompt and the tools built as routes/planning-assistant.js
// builds them. It measures, it does not block: the exit code is 0 even when issues are found.
//   ANTHROPIC_API_KEY=... [ANTHROPIC_MODEL=...] [ANTHROPIC_BASE_URL=...] node src/scripts/assistant-eval-live.js [--scenario <id>] [--save <dir>]
// --save writes <dir>/<scenario id>.json (history, tool calls, replies, issues, judge), in the shape of
// api/src/eval/assistant-faithfulness.fixtures.js, to promote to a fixture by hand; <dir> must be outside the repo.
const fs = require('fs');
const path = require('path');
const { SYSTEM_PROMPT, TOOLS, buildContextBlock, compactRankResult, runChat } = require('../lib/assistant-chat');
const { parseParams } = require('../lib/team-params');
const { rankTeam, explainResource } = require('../lib/team-ranking');
const { dateKey } = require('../lib/planning-calendar');
const { buildWorld, rankInput, roleInfoOf, valuesInUse } = require('../eval/golden-world');
const { checkReply } = require('../eval/assistant-faithfulness');

// The checkouts a --save folder must stay out of: the one holding this script (found by its `.git`)
// and, when that is a linked worktree, the main checkout too. None inside a container without `.git`.
function repoRoots(start = __dirname) {
  for (let dir = path.resolve(start); ; dir = path.dirname(dir)) {
    const dotGit = path.join(dir, '.git');
    let stat = null;
    try { stat = fs.statSync(dotGit); } catch { /* not here */ }
    if (stat && stat.isDirectory()) return [dir];
    if (stat && stat.isFile()) {
      const m = /^gitdir:\s*(.+)$/m.exec(fs.readFileSync(dotGit, 'utf8'));
      if (!m) return [dir];
      // <main>/.git/worktrees/<name> → <main>
      const main = path.dirname(path.dirname(path.dirname(path.resolve(dir, m[1].trim()))));
      return main === dir ? [dir] : [dir, main];
    }
    if (path.dirname(dir) === dir) return [];
  }
}
const isInside = (root, p) => {
  const rel = path.relative(root, p);
  return rel === '' || (rel !== '..' && !rel.startsWith(`..${path.sep}`) && !path.isAbsolute(rel));
};

const SCENARIOS = [
  { id: 'S-medical', project: 'kestrel', messages: [
    'Do I have a medical resource for this project?',
    'Why is Dario Director, an account director, proposed as an alternative for the medical writer? His score was different before.',
  ] },
  { id: 'S-constraints', project: 'kestrel', messages: [
    'Propose a team for this project.',
    'Exclude Wendy Writer and keep only people with at least 16 free hours per week.',
  ] },
  { id: 'S-why', project: 'kestrel', messages: ['Why is Zoe Deep not among the best developers?'] },
  { id: 'S-challenge', project: 'kestrel', messages: [
    'Propose a team for this project.',
    'Why is Carla Copy proposed for the Medical Writer? She is a Copywriter.',
  ] },
  { id: 'S-team', project: 'kestrel', messages: [
    'Propose a team for this project.',
    'Is anyone from Wendy Writer\'s team available?',
  ] },
];

const JUDGE_PROMPT = [
  'You check the faithfulness of a reply written by a team-allocation assistant.',
  'You receive the reply, the project data the assistant was given (projectData: the project\'s roles and hours, the parameters in force) and the results of the tools it called. A claim is supported only if the project data or those results state it: people, numbers, scores, hours, availability, experience, the reason a person is or is not proposed.',
  'List every claim of the reply that the tool results do not support, with a short reason.',
  'Answer with JSON only, exactly {"unsupported": [{"claim": "...", "why": "..."}]}, and {"unsupported": []} when every claim is supported.',
].join('\n');

// The judge's text → { unsupported } or { error }. Reads a ```json block, or the outermost {...} after other text.
function parseJudge(text) {
  const s = String(text || '');
  const fenced = /```(?:json)?\s*([\s\S]*?)```/i.exec(s);
  const body = fenced ? fenced[1] : s.slice(s.indexOf('{'), s.lastIndexOf('}') + 1);
  if (!body.trim()) return { error: 'the judge answered without JSON' };
  let data;
  try { data = JSON.parse(body); } catch { return { error: 'the judge answered with invalid JSON' }; }
  const list = data && data.unsupported;
  if (!Array.isArray(list) || !list.every(x => x && typeof x.claim === 'string' && typeof x.why === 'string')) {
    return { error: 'the judge JSON has no valid "unsupported" list' };
  }
  return { unsupported: list.map(x => ({ claim: x.claim, why: x.why })) };
}

// context: the project data the model received ({ project, params }).
async function judgeReply({ llm, reply, toolCalls, context }) {
  try {
    const content = JSON.stringify({ reply, projectData: context || null, toolResults: toolCalls.map(c => ({ tool: c.name, input: c.input, result: c.result })) });
    const res = await llm.chat({ system: JUDGE_PROMPT, messages: [{ role: 'user', content }] });
    return parseJudge(res.text);
  } catch (err) {
    return { error: `judge call failed: ${err.message}` };
  }
}

// services/planning-assistant.js summarize(), on the world's requirement.
function requirementSummary(req, roleInfo) {
  const info = code => roleInfo.get(code.toLowerCase()) || {};
  return {
    projectId: req.projectId, name: req.name,
    tags: req.tags.map(t => ({ list: t.listName, value: t.label })),
    roles: req.roles.map(r => ({ code: r.code, label: info(r.code).label || r.code,
      department: info(r.code).department || null, discipline: info(r.code).discipline || null, family: info(r.code).family || null, tasks: r.tasks, soldHours: r.soldHours, neededHours: r.neededHours,
      window: r.window ? { from: dateKey(r.window.from), to: dateKey(r.window.to) } : null })),
  };
}

// params.departments / params.families against the values in use → the fields error of the API, or null.
function unknownFilterValues(params, values) {
  const fields = {};
  for (const [key, what] of [['departments', 'department'], ['families', 'family']]) {
    const known = new Set((values[key] || []).map(v => v.toLowerCase()));
    const bad = (params[key] || []).filter(v => !known.has(v.trim().toLowerCase()));
    if (bad.length) fields[key] = `Unknown ${what} ${bad.map(v => `"${v}"`).join(', ')}. Valid values: ${(values[key] || []).join(', ') || 'none'}`;
  }
  return Object.keys(fields).length ? fields : null;
}

// One scenario: every user message is a turn; the replies go back into the history, as the page does.
async function runScenario({ llm, world, scenario }) {
  const project = world.projects[scenario.project];
  if (!project) throw new Error(`Scenario ${scenario.id}: unknown project "${scenario.project}"`);
  const resourceNames = world.resources.map(r => `${r.firstName} ${r.lastName}`);
  let params = parseParams({}).value;
  const summary = requirementSummary(project.requirement, roleInfoOf(world));
  // As services/planning-assistant.js notesOf(): a project without tags.
  const notes = project.requirement.tags.length ? [] : ['no-project-tags'];
  const values = valuesInUse(world);
  const system = `${SYSTEM_PROMPT}\n\n${buildContextBlock(summary, params, notes, values)}`;

  let recorded;
  const record = (name, input, result) => { recorded.push({ name, input, result }); return { content: JSON.stringify(result) }; };
  const runTool = async (name, input) => {
    if (name === 'rank_team') {
      const parsed = parseParams(input);
      if (!parsed.ok) return record(name, input, { error: 'Invalid parameters', fields: parsed.errors });
      // As services/planning-assistant.js compute(): a department or family no role uses is refused with the valid ones.
      const unknown = unknownFilterValues(parsed.value, values);
      if (unknown) return record(name, input, { error: 'Invalid request', fields: unknown });
      let args;
      try { args = rankInput(world, scenario.project, parsed.value, { excludeNames: parsed.value.excludeResources || [] }); }
      catch (err) { return record(name, input, { error: 'Invalid request', fields: { excludeResources: err.message } }); }
      params = parsed.value;
      return record(name, input, compactRankResult({ params: args.params, notes, tables: rankTeam(args) }));
    }
    if (name === 'explain_resource') {
      if (typeof input.name !== 'string' || typeof input.role !== 'string') return record(name, input, { error: 'name and role are required' });
      const args = rankInput(world, scenario.project, params, { excludeNames: params.excludeResources || [] });
      return record(name, input, explainResource({ ...args, name: input.name, roleCode: input.role }));
    }
    return record(name, input, { error: `Unknown tool ${name}` });
  };

  const history = [];
  const turns = [];
  for (const user of scenario.messages) {
    history.push({ role: 'user', content: user });
    recorded = [];
    const { reply } = await runChat({ llm, system, history, tools: TOOLS, runTool });
    const toolCalls = recorded;
    history.push({ role: 'assistant', content: reply });
    // The project data block the model saw, plus the params in force once the turn's tools ran.
    const context = { project: summary, params };
    const issues = checkReply({ reply, toolCalls, resourceNames, roles: world.roles, context }).issues;
    const judge = await judgeReply({ llm, reply, toolCalls, context });
    turns.push({ user, reply, toolCalls, issues, judge });
  }
  return { id: scenario.id, project: scenario.project, history, turns };
}

// argv: process.argv.slice(2) → { ok, scenario, save } or { ok: false, message }.
function parseArgs(argv, { roots = repoRoots() } = {}) {
  let scenario = null, save = null;
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--scenario' || argv[i] === '--save') {
      const v = argv[++i];
      if (!v) return { ok: false, message: `${argv[i - 1]} needs a value` };
      if (argv[i - 1] === '--scenario') scenario = v; else save = path.resolve(v);
    } else return { ok: false, message: `Unexpected argument "${argv[i]}"` };
  }
  if (scenario && !SCENARIOS.some(s => s.id === scenario)) {
    return { ok: false, message: `Unknown scenario "${scenario}". Scenarios: ${SCENARIOS.map(s => s.id).join(', ')}` };
  }
  if (save && roots.some(root => isInside(root, save))) return { ok: false, message: '--save must be a folder outside the repository' };
  return { ok: true, scenario, save };
}

function printTurn(id, n, t) {
  const problems = [
    ...t.issues.map(i => `checkReply ${i.kind} "${i.text}" in: ${i.sentence}`),
    ...(t.judge.error ? [`judge error: ${t.judge.error}`] : t.judge.unsupported.map(u => `judge: ${u.claim} (${u.why})`)),
  ];
  console.log(`${id} turn ${n}: ${problems.length ? '' : 'ok'}`);
  for (const p of problems) console.log(`  ${p}`);
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (!args.ok) { console.error(`${args.message}\nUsage: ANTHROPIC_API_KEY=... node src/scripts/assistant-eval-live.js [--scenario <id>] [--save <dir>]`); return 2; }
  const llm = require('../services/llm');
  if (!llm.isConfigured()) { console.error('Set ANTHROPIC_API_KEY to run the live evaluation (ANTHROPIC_MODEL and ANTHROPIC_BASE_URL are optional).'); return 2; }
  if (args.save) fs.mkdirSync(args.save, { recursive: true });

  const world = buildWorld();
  for (const scenario of SCENARIOS.filter(s => !args.scenario || s.id === args.scenario)) {
    let out;
    try { out = await runScenario({ llm, world, scenario }); }
    catch (err) { console.log(`${scenario.id}: failed: ${err.message}`); continue; }
    out.turns.forEach((t, i) => printTurn(scenario.id, i + 1, t));
    if (args.save) fs.writeFileSync(path.join(args.save, `${scenario.id}.json`), JSON.stringify(out, null, 2));
  }
  return 0;
}

if (require.main === module) {
  main().then(code => process.exit(code), err => { console.error(err.message); process.exit(2); });
}

module.exports = { SCENARIOS, JUDGE_PROMPT, parseJudge, judgeReply, runScenario, parseArgs, repoRoots };
