const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { SCENARIOS, runScenario, parseJudge, parseArgs, repoRoots } = require('./assistant-eval-live');
const { buildWorld } = require('../eval/golden-world');

test('parseJudge: clean JSON, a ```json block, text before the JSON', () => {
  const want = { unsupported: [{ claim: 'medical experience', why: 'no evidence' }] };
  assert.deepEqual(parseJudge(JSON.stringify(want)), want);
  assert.deepEqual(parseJudge('```json\n' + JSON.stringify(want) + '\n```'), want);
  assert.deepEqual(parseJudge('Here is my verdict:\n' + JSON.stringify(want)), want);
  assert.deepEqual(parseJudge('{"unsupported": []}'), { unsupported: [] });
});

test('parseJudge: no JSON, or JSON without a valid unsupported list, is an error', () => {
  assert.ok(parseJudge('Everything is supported.').error);
  assert.ok(parseJudge('{"verdict": "ok"}').error);
  assert.ok(parseJudge('{"unsupported": [{"claim": 3}]}').error);
  assert.ok(parseJudge('').error);
});

function fakeLlm(script) {
  const calls = [];
  return { calls, chat: async args => { calls.push(JSON.parse(JSON.stringify(args))); return script.shift(); } };
}

test('runScenario: tools run on the world, checkReply and the judge run on every turn, history carries the replies', async () => {
  const llm = fakeLlm([
    { text: '', toolCalls: [{ id: 't1', name: 'rank_team', input: { roles: ['DEV - DEVELOPER'] } }] },
    { text: 'Fay Free is free. Nina Notag could help too.', toolCalls: [] },
    { text: 'I cannot tell.', toolCalls: [] },                                   // judge of turn 1: no JSON
    { text: 'Ben Busy has no free hours.', toolCalls: [] },
    { text: '{"unsupported": []}', toolCalls: [] },                              // judge of turn 2
  ]);
  const out = await runScenario({ llm, world: buildWorld(), scenario: { id: 'S-x', project: 'kestrel', messages: ['Who is free?', 'And Ben?'] } });
  assert.equal(out.id, 'S-x');
  assert.equal(out.turns.length, 2);
  assert.equal(out.turns[0].toolCalls[0].name, 'rank_team');
  assert.ok(out.turns[0].toolCalls[0].result.best.some(s => s.role === 'DEV - DEVELOPER'));
  assert.ok(out.turns[0].issues.some(i => i.kind === 'unknown-person' && i.text === 'Nina Notag'));
  assert.ok(out.turns[0].judge.error);
  assert.deepEqual(out.turns[1].judge, { unsupported: [] });
  assert.deepEqual(out.turns[1].toolCalls, []);
  const second = llm.calls[3];
  assert.deepEqual(second.messages.map(m => m.role), ['user', 'assistant', 'user']);
  assert.equal(second.messages[1].content, 'Fay Free is free. Nina Notag could help too.');
  assert.match(second.system, /<project_data>/);
  assert.match(second.system, /Kestrel Medical Education/);
  assert.match(llm.calls[2].system, /JSON/);                                     // the judge prompt
});

test('runScenario: the project data the model received supports numbers, for checkReply and the judge', async () => {
  const llm = fakeLlm([
    { text: 'The writer role still needs 250 hours.', toolCalls: [] },
    { text: '{"unsupported": []}', toolCalls: [] },
  ]);
  const out = await runScenario({ llm, world: buildWorld(), scenario: { id: 'S-z', project: 'kestrel', messages: ['How many writer hours are left?'] } });
  assert.deepEqual(out.turns[0].issues, []);
  const judged = JSON.parse(llm.calls[1].messages[0].content);
  assert.equal(judged.projectData.project.roles.find(r => r.code === 'MED - WRITER').neededHours, 250);
  assert.match(llm.calls[1].system, /project data/i);
});

test('runScenario: an unknown name in excludeResources goes back to the model as a tool error', async () => {
  const llm = fakeLlm([
    { text: '', toolCalls: [{ id: 't1', name: 'rank_team', input: { excludeResources: ['Nobody Here'] } }] },
    { text: 'Who is Nobody Here?', toolCalls: [] },
    { text: '{"unsupported": []}', toolCalls: [] },
  ]);
  const out = await runScenario({ llm, world: buildWorld(), scenario: { id: 'S-y', project: 'kestrel', messages: ['Exclude Nobody Here'] } });
  assert.match(JSON.stringify(out.turns[0].toolCalls[0].result), /Nobody Here/);
  assert.match(llm.calls[1].messages.at(-1).content, /Nobody Here/);
});

test('SCENARIOS: the Kestrel question and challenge, constraints, a why question', () => {
  const byId = Object.fromEntries(SCENARIOS.map(s => [s.id, s]));
  assert.ok(byId['S-medical'].messages.length >= 2);
  assert.match(byId['S-medical'].messages[0], /medical/i);
  assert.match(byId['S-constraints'].messages.join(' '), /exclude/i);
  assert.match(byId['S-constraints'].messages.join(' '), /16/);
  assert.match(byId['S-why'].messages[0], /why is Zoe Deep not among the best/i);
  const projects = Object.keys(buildWorld().projects);
  for (const s of SCENARIOS) assert.ok(projects.includes(s.project), s.id);
});

test('parseArgs: --scenario, --save outside the repo; a folder inside the repo is refused', () => {
  const repo = path.resolve(os.tmpdir(), 'fake-repo');
  const main = path.resolve(os.tmpdir(), 'fake-main');
  const roots = [repo, main];
  const outside = path.resolve(repo, '..', 'eval-runs');
  assert.deepEqual(parseArgs(['--scenario', 'S-why', '--save', outside], { roots }), { ok: true, scenario: 'S-why', save: outside });
  assert.deepEqual(parseArgs([], { roots }), { ok: true, scenario: null, save: null });
  assert.equal(parseArgs(['--save', path.join(repo, 'tmp-runs')], { roots }).ok, false);
  assert.equal(parseArgs(['--save', path.join(repo, '..foo')], { roots }).ok, false, 'a folder named ..foo is inside');
  assert.equal(parseArgs(['--save', repo], { roots }).ok, false);
  assert.equal(parseArgs(['--save', path.join(main, 'tmp')], { roots }).ok, false, 'the main checkout of a worktree');
  assert.equal(parseArgs(['--save', path.join(repo, 'x')], { roots: [] }).ok, true, 'no checkout (a container): any folder');
  assert.equal(parseArgs(['--scenario', 'S-nope'], { roots }).ok, false);
  assert.equal(parseArgs(['--save'], { roots }).ok, false);
});

test('repoRoots: a plain checkout, a linked worktree (with its main checkout), no checkout', () => {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'roots-'));
  try {
    const main = path.join(base, 'main');
    fs.mkdirSync(path.join(main, '.git', 'worktrees', 'wt'), { recursive: true });
    fs.mkdirSync(path.join(main, 'api', 'src'), { recursive: true });
    const wt = path.join(main, '.claude', 'worktrees', 'wt');
    fs.mkdirSync(path.join(wt, 'api', 'src'), { recursive: true });
    fs.writeFileSync(path.join(wt, '.git'), `gitdir: ${path.join(main, '.git', 'worktrees', 'wt')}\n`);
    assert.deepEqual(repoRoots(path.join(main, 'api', 'src')), [main]);
    assert.deepEqual(repoRoots(path.join(wt, 'api', 'src')), [wt, main]);
    const bare = path.join(base, 'bare', 'src');
    fs.mkdirSync(bare, { recursive: true });
    assert.ok(!repoRoots(bare).some(r => r.startsWith(base)), 'nothing under the temp folder');
  } finally { fs.rmSync(base, { recursive: true, force: true }); }
});

test('SCENARIOS includes S-challenge (a proposal, then a challenge of an alternative)', () => {
  const s = SCENARIOS.find(x => x.id === 'S-challenge');
  assert.ok(s, 'S-challenge');
  assert.equal(s.messages.length, 2);
  assert.match(s.messages[1], /Carla Copy/);
});

test('the context block of a project without tags has the no-tags sentence and the role labels', async () => {
  const llm = fakeLlm([{ text: 'ok', toolCalls: [] }, { text: '{"unsupported": []}', toolCalls: [] }]);
  await runScenario({ llm, world: buildWorld(), scenario: { id: 'S-n', project: 'kestrel', messages: ['hi'] } });
  assert.match(llm.calls[0].system, /This project has no tags/);
  assert.match(llm.calls[0].system, /"label": "Medical Writer"/);
  const llm2 = fakeLlm([{ text: 'ok', toolCalls: [] }, { text: '{"unsupported": []}', toolCalls: [] }]);
  await runScenario({ llm: llm2, world: buildWorld(), scenario: { id: 'S-o', project: 'orion', messages: ['hi'] } });
  assert.doesNotMatch(llm2.calls[0].system, /This project has no tags/);
});

test('SCENARIOS includes S-team (a proposal, then someone from a person\'s team)', () => {
  const s = SCENARIOS.find(x => x.id === 'S-team');
  assert.ok(s);
  assert.equal(s.project, 'kestrel');
  assert.deepEqual(s.messages, ['Propose a team for this project.', 'Is anyone from Wendy Writer\'s team available?']);
});

test('runScenario: the data block lists the departments and families in use, and rank_team filters by them', async () => {
  const llm = fakeLlm([
    { text: '', toolCalls: [{ id: 't1', name: 'rank_team', input: { departments: ['Medical'] } }] },
    { text: 'Stella Strategist is available.', toolCalls: [] },
    { text: '{"unsupported": []}', toolCalls: [] },
  ]);
  const out = await runScenario({ llm, world: buildWorld(), scenario: { id: 'S-d', project: 'kestrel', messages: ['Anyone from the medical team?'] } });
  assert.match(llm.calls[0].system, /"departments_in_use"/);
  assert.match(llm.calls[0].system, /"Account Services"/);
  const result = out.turns[0].toolCalls[0].result;
  const people = ['best', 'alternative', 'available'].flatMap(k => result[k]).flatMap(s => s.top.map(r => r.name));
  assert.ok(people.includes('Stella Strategist'));
  assert.ok(!people.includes('Dario Director') && !people.includes('Ben Busy'));
});

test('runScenario: an unknown department or family goes back to the model with the valid values, as the API does', async () => {
  const llm = fakeLlm([
    { text: '', toolCalls: [{ id: 't1', name: 'rank_team', input: { departments: ['Medical Writing team'], families: ['Nope'] } }] },
    { text: 'Which department?', toolCalls: [] },
    { text: '{"unsupported": []}', toolCalls: [] },
  ]);
  const out = await runScenario({ llm, world: buildWorld(), scenario: { id: 'S-u', project: 'kestrel', messages: ['Anyone from the writing team?'] } });
  const result = out.turns[0].toolCalls[0].result;
  assert.equal(result.error, 'Invalid request');
  assert.match(result.fields.departments, /Unknown department "Medical Writing team"\. Valid values: .*Medical/);
  assert.match(result.fields.families, /Unknown family "Nope"/);
});
