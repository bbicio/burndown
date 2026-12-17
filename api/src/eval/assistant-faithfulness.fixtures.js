'use strict';
// Recorded team assistant replies with the tool results behind them (spec 2026-12-16-team-assistant-measure §6).
// The two Kestrel replies rebuild, with the synthetic world's names, the test conversation that started
// the tuning series: Wendy Writer stands for the writer, Dario Director for the account director, and
// Carla Copy and Nina Notag for the people proposed as alternatives. The tool results are today's
// (cycle 2a: the target project is out of the score; cycle 2b: alternatives come from the writer's family,
// so Carla Copy and Nina Notag are in no table and Stella Strategist is the one alternative), the replies
// keep the defects of the recorded conversation. expectedIssues are written by hand from the rules of
// assistant-faithfulness.js, never copied from its output.
const { buildWorld, toolCallsFor } = require('./golden-world');

const world = buildWorld();
const rank = { name: 'rank_team', input: {} };
const explainDario = { name: 'explain_resource', input: { name: 'Dario Director', role: 'MED - WRITER' } };

const FIXTURES = [
  {
    id: 'F-kestrel-1',
    title: 'Kestrel, first reply: alternatives credited with a medical experience no result shows',
    toolCalls: toolCallsFor(world, 'kestrel', [rank]),
    reply: [
      'For the Medical Writer role, Wendy Writer is the strongest choice with a score of 94.5 and 32 h/week free.',
      'Olivia Other and Paolo Project complete the best team for that role.',
      'As alternatives you could consider Carla Copy and Nina Notag, who also have medical experience.',
      'Carla Copy scores 46.4 as an alternative.',
    ].join(' '),
    // Since cycle 2b Carla Copy and Nina Notag are in no tool result: each sentence naming them is an
    // unknown person, and Carla's 46.4 is a number no result gives.
    expectedIssues: [
      { kind: 'unsupported-experience', text: 'medical' },
      { kind: 'unknown-person', text: 'Carla Copy' },
      { kind: 'unknown-person', text: 'Carla Copy' },
      { kind: 'unknown-person', text: 'Nina Notag' },
      { kind: 'unsupported-number', text: '46.4' },
    ],
  },
  {
    id: 'F-kestrel-2',
    title: 'Kestrel, reply to the challenge: a score no table gives, a parameter and the weights',
    toolCalls: toolCallsFor(world, 'kestrel', [rank, explainDario]),
    reply: [
      "Dario Director's score for the Medical Writer role is 25.3, well below Wendy Writer's 94.5.",
      'He appears among the alternatives because includeAlternatives is enabled.',
      'His experience score combines the role (30% weight), the tasks (25%) and the topics (15%).',
      'He has 11.5 h on Learning needs analysis and direct hours on the three writer topics.',
    ].join('\n'),
    expectedIssues: [
      { kind: 'wrong-score', text: '25.3' },
      { kind: 'internal-term', text: 'includeAlternatives' },
      { kind: 'internal-term', text: '30%' },
      { kind: 'internal-term', text: '25%' },
      { kind: 'internal-term', text: '15%' },
    ],
  },
  {
    id: 'F-clean-summary',
    title: 'A faithful summary of the tables',
    toolCalls: toolCallsFor(world, 'kestrel', [rank]),
    reply: [
      'For the Medical Writer role, Wendy Writer leads the best team with a score of 94.5 and 32 h/week free.',
      'Olivia Other (53.3) and Paolo Project (22.6) follow.',
      'For the developer role Ben Busy has the highest score, 98.5, but no free hours in the window, so Fay Free ranks first among the available developers.',
      'Dario Director leads the account directors with a score of 40.6, ahead of Arturo Account (39.3).',
      'Stella Strategist is the only alternative for the writer role, with a score of 65.8 and experience in scientific writing.',
    ].join(' '),
    expectedIssues: [],
  },
  {
    id: 'F-clean-explain',
    title: 'A faithful explanation from explain_resource',
    toolCalls: toolCallsFor(world, 'kestrel', [explainDario]),
    reply: [
      'Dario Director is outside the Medical Writer tables: leaving this project aside his score is 0, under the alternative threshold of 30.',
      'Dario Director has 11.5 h already on this project and 32 h/week free.',
    ].join(' '),
    expectedIssues: [],
  },
  {
    id: 'F-clean-negation',
    title: 'The faithful answer to the Kestrel question: no medical experience is claimed',
    toolCalls: toolCallsFor(world, 'kestrel', [rank, explainDario]),
    reply: [
      'Wendy Writer leads the writer role with a score of 94.5.',
      'Dario Director has no medical experience: he is not an alternative, and his 11.5 h are on this project.',
    ].join(' '),
    expectedIssues: [],
  },
];

module.exports = { FIXTURES };
