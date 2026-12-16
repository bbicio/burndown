const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const { SCENARIOS, runScenario, parseJudge, parseArgs } = require('./assistant-eval-live');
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
  const repo = path.resolve(__dirname, '../../..');
  const outside = path.resolve(repo, '..', 'eval-runs');
  assert.deepEqual(parseArgs(['--scenario', 'S-why', '--save', outside]), { ok: true, scenario: 'S-why', save: outside });
  assert.deepEqual(parseArgs([]), { ok: true, scenario: null, save: null });
  assert.equal(parseArgs(['--save', path.join(repo, 'tmp-runs')]).ok, false);
  assert.equal(parseArgs(['--save', repo]).ok, false);
  assert.equal(parseArgs(['--scenario', 'S-nope']).ok, false);
  assert.equal(parseArgs(['--save']).ok, false);
});
