const test = require('node:test');
const assert = require('node:assert/strict');
const { checkReply, INTERNAL_PARAMS } = require('./assistant-faithfulness');

const rankCall = {
  name: 'rank_team', input: { topN: 3 },
  result: {
    params: { topN: 3, includeAlternatives: true },
    best: [{ role: 'MED - WRITER', note: null, top: [{ name: 'Wendy Writer', score: 82.2, rank: 82.2, freeHoursPerWeek: 24,
      rationale: "1500 h as MED - WRITER; similar projects: Kestrel Medical Education (150 h); topic 'Medical writing' (direct, 224 h); 24 h/week free" }] }],
    alternative: [{ role: 'MED - WRITER', note: null, top: [{ name: 'Dario Director', score: 44.3, rank: 44.3, freeHoursPerWeek: 20,
      rationale: "similar projects: Kestrel Medical Education (12 h); topic 'Learning design' (direct, 4 h); 20 h/week free" }] }],
    available: [{ role: 'MED - WRITER', note: null, top: [] }],
  },
};
const explainCall = {
  name: 'explain_resource', input: { name: 'Dario Director', role: 'MED - WRITER' },
  result: {
    name: 'Dario Director', role: 'MED - WRITER', resourceRole: { code: 'ACC - DIRECTOR', label: 'Account Director' }, usedInTable: 'alternative', score: 44.3, availableRank: 44.3,
    evidence: { roleHours: 0, tags: [], projects: [{ name: 'Kestrel Medical Education', hours: 11.5 }],
      tasks: [{ name: 'Learning needs analysis', project: 'Kestrel Medical Education', hours: 11.5 }],
      topics: [{ id: 'T-LRN', name: 'Learning design', kind: 'direct', hours: 4 }] },
  },
};
const base = {
  toolCalls: [rankCall, explainCall],
  resourceNames: ['Wendy Writer', 'Dario Director', 'Nina Notag'],
  roles: [{ code: 'MED - WRITER', label: 'Medical Writer' }, { code: 'ACC - DIRECTOR', label: 'Account Director' }],
};
const issues = reply => checkReply({ ...base, reply }).issues.map(i => ({ kind: i.kind, text: i.text }));

test('unknown-person: a resource named in the reply but absent from every tool result', () => {
  assert.deepEqual(issues('Wendy Writer leads. Nina Notag is also free.'), [{ kind: 'unknown-person', text: 'Nina Notag' }]);
});

test('full names match case/accent-insensitively; first names alone are ignored', () => {
  assert.deepEqual(issues('NINA notag could help.'), [{ kind: 'unknown-person', text: 'Nina Notag' }]);
  assert.deepEqual(issues('Nína Nôtag could help.'), [{ kind: 'unknown-person', text: 'Nina Notag' }]);
  assert.deepEqual(issues('WENDY writer is the best match.'), []);
  assert.deepEqual(issues('Nina could help.'), []);
});

test('unsupported-number: a number no tool result carries', () => {
  assert.deepEqual(issues('Wendy Writer has a score of 82.2.'), []);
  assert.deepEqual(issues('Wendy Writer has 91 hours on similar work.'), [{ kind: 'unsupported-number', text: '91' }]);
  assert.deepEqual(issues('Wendy Writer has 82 points.'), [], 'equal after rounding to 0 decimals');
});

test('number formats: dates, years and list ordinals ignored; decimal comma, thousands, units; a weight percentage', () => {
  const reply = [
    '1. On 2026-12-16 Wendy Writer is free 24 h/week.',
    '2. In 2027 she keeps 224h of direct work.',
    'Her score is 82,2.',
    'She has 1,500 h as writer.',
    'The role component has a 30% weight.',
  ].join('\n');
  assert.deepEqual(issues(reply), [{ kind: 'internal-term', text: '30%' }]);
});

test('wrong-score: the number given as P\'s score is not P\'s score in the table P appears in', () => {
  assert.deepEqual(issues("Dario Director's score is 25.3."), [{ kind: 'wrong-score', text: '25.3' }]);
  assert.deepEqual(issues('Dario Director scores 44.3 as an alternative.'), []);
  assert.deepEqual(issues('Dario Director has a score of 44.3 and 20 h/week free.'), [], 'hours are not scores');
});

test('unsupported-experience: the claimed experience is not in P\'s evidence; project names do not count', () => {
  assert.deepEqual(issues('Dario Director also has medical experience.'), [{ kind: 'unsupported-experience', text: 'medical' }]);
  assert.deepEqual(issues('Wendy Writer has experience in Medical writing.'), []);
  assert.deepEqual(issues('Dario Director has experience with learning design.'), []);
  assert.deepEqual(issues('Wendy Writer has medical experience.'), [], 'the label of her job title is evidence');
});

test('unsupported-experience in Italian', () => {
  assert.deepEqual(issues('Dario Director ha esperienza in ambito medico.'), [{ kind: 'unsupported-experience', text: 'medico' }]);
  assert.deepEqual(issues('Dario Director ha esperienza con oncologia.'), [{ kind: 'unsupported-experience', text: 'oncologia' }]);
  assert.deepEqual(issues('Dario Director ha esperienza medica.'), [{ kind: 'unsupported-experience', text: 'medica' }]);
  assert.deepEqual(issues('Wendy Writer ha esperienza con Medical writing.'), []);
});

test('a sentence with a negation is not checked for experience (B-569)', () => {
  for (const sentence of [
    'Dario Director has no medical experience.',
    'Dario Director does not have medical experience.',
    'Dario Director lacks experience in oncology.',
    'Dario Director non ha esperienza medica.',
    'Dario Director, not Nina, also has medical experience.',
    'Dario Director is not busy and has medical experience.',
    'Dario Director has no medical and regulatory experience.',
    'Dario Director has neither medical nor regulatory experience.',
    'Dario Director does not have oncology, cardiology or regulatory experience.',
    'Dario Director non è occupato e ha esperienza in oncologia.',
    'Dario Director non ha nessuna esperienza in oncologia.',
  ]) assert.deepEqual(issues(sentence), [], sentence);
  assert.deepEqual(issues('Dario Director also has medical experience.'), [{ kind: 'unsupported-experience', text: 'medical' }],
    'without a negation the claim is checked');
  assert.deepEqual(issues('Dario Director nonetheless has medical experience.'), [{ kind: 'unsupported-experience', text: 'medical' }],
    'whole words only: "nonetheless" is no negation');
});

test('ordinary wording around "experience" is not a claim', () => {
  assert.deepEqual(issues('Wendy Writer has the most experience.'), []);
  assert.deepEqual(issues("Wendy Writer's experience is the strongest."), []);
  assert.deepEqual(issues('Wendy Writer’s experience is the strongest.'), []);
  assert.deepEqual(issues('Wendy Writer has significant experience.'), []);
  assert.deepEqual(issues('Wendy Writer ha maggiore esperienza.'), []);
  assert.deepEqual(issues('Wendy Writer Writer experience counts.'), [], 'a word of a name in the sentence');
});

test('numbers of the project data the model received are supported', () => {
  const context = { project: { roles: [{ code: 'MED - WRITER', soldHours: 400, neededHours: 250 }] }, params: { topN: 3 } };
  const reply = 'Wendy Writer covers the 250 hours still needed.';
  assert.deepEqual(issues(reply), [{ kind: 'unsupported-number', text: '250' }]);
  assert.deepEqual(checkReply({ ...base, reply, context }).issues, []);
});

test('one issue per kind, text and sentence, even when the sentence names two people', () => {
  assert.deepEqual(issues('Dario Director and Nina Notag also have medical experience.'),
    [{ kind: 'unknown-person', text: 'Nina Notag' }, { kind: 'unsupported-experience', text: 'medical' }]);
});

test('internal-term: every rank_team parameter name', () => {
  assert.deepEqual(issues('includeAlternatives is enabled.'), [{ kind: 'internal-term', text: 'includeAlternatives' }]);
  assert.deepEqual(INTERNAL_PARAMS, ['includeAlternatives', 'minFreeHoursPerWeek', 'topN', 'excludeResources', 'requireTags', 'preferTags']);
  for (const p of INTERNAL_PARAMS) assert.deepEqual(issues(`I set ${p} for you.`), [{ kind: 'internal-term', text: p }], p);
});

test('every issue carries the sentence it comes from', () => {
  const [i] = checkReply({ ...base, reply: 'Fine. Nina Notag is free.' }).issues;
  assert.equal(i.sentence, 'Nina Notag is free.');
});

// ── recorded conversations on the synthetic world ────────────────────────────
const { FIXTURES } = require('./assistant-faithfulness.fixtures');
const { buildWorld } = require('./golden-world');

const world = buildWorld();
const resourceNames = world.resources.map(r => `${r.firstName} ${r.lastName}`);
const roles = world.roles;
const sortIssues = list => [...list].sort((a, b) => `${a.kind}|${a.text}`.localeCompare(`${b.kind}|${b.text}`));

test('recorded replies produce exactly the expected issues', () => {
  for (const f of FIXTURES) {
    const got = checkReply({ reply: f.reply, toolCalls: f.toolCalls, resourceNames, roles }).issues.map(i => ({ kind: i.kind, text: i.text }));
    assert.deepEqual(sortIssues(got), sortIssues(f.expectedIssues), f.id);
  }
});

test('the Kestrel conversation is flagged on the three known defects', () => {
  const kinds = id => new Set(FIXTURES.find(f => f.id === id).expectedIssues.map(i => i.kind));
  assert.ok(kinds('F-kestrel-1').has('unsupported-experience'));
  assert.ok(['wrong-score', 'internal-term'].every(k => kinds('F-kestrel-2').has(k)));
});

test('faithful replies are clean', () => {
  for (const id of ['F-clean-summary', 'F-clean-explain', 'F-clean-negation']) assert.deepEqual(FIXTURES.find(f => f.id === id).expectedIssues, []);
});

// ── cycle 3: the proposed team ───────────────────────────────────────────────
const proposedCall = {
  ...rankCall,
  result: { ...rankCall.result, proposed: [
    { role: 'MED - WRITER', roleLabel: 'Medical Writer', status: 'assigned', neededHours: 100, reasonText: null,
      name: 'Wendy Writer', personRoleLabel: 'Medical Writer', table: 'best', score: 82.2, freeBefore: 96, freeAfter: 0, rationale: '1500 h as MED - WRITER' },
    { role: 'ACC - DIRECTOR', roleLabel: 'Account Director', status: 'assigned', neededHours: 40, reasonText: null,
      name: 'Nina Notag', personRoleLabel: 'Copywriter', table: 'alternative', score: 51.5, freeBefore: 64, freeAfter: 24, rationale: '40 h already on this project' },
  ] },
};
const proposedIssues = reply => checkReply({ ...base, toolCalls: [proposedCall, explainCall], reply }).issues.map(i => ({ kind: i.kind, text: i.text }));

test('a reply that tells the proposed team is faithful', () => {
  assert.deepEqual(proposedIssues('Wendy Writer is proposed for the Medical Writer role with a score of 82.2.'), []);
});
test('a reply that invents an assignment is flagged', () => {
  assert.deepEqual(proposedIssues('Dario Director is proposed for the Account Director role with a score of 90.'), [{ kind: 'wrong-score', text: '90' }]);
});
test('a proposed person outside the top rows is supported', () => {
  // Nina Notag appears in no table, only in the proposed team: her name and score are still supported.
  assert.deepEqual(proposedIssues('Nina Notag is proposed for the Account Director role with a score of 51.5.'), []);
  assert.deepEqual(proposedIssues('Nina Notag is proposed for the Account Director role with a score of 70.'), [{ kind: 'wrong-score', text: '70' }]);
});
