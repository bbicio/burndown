'use strict';
// The synthetic golden set (spec 2026-12-16-team-assistant-measure §4), run on golden-world.js.
// Format: { id, title, project, params, assertions: [{ type: 'expect'|'forbid', table: 'best'|'alternative'|'available',
// role, name, within?, known?: 'cycle 2'|'cycle 3', why? }] }. params.excludeResources are full names.

const CASES = [
  {
    id: 'G-01', title: 'Medical Writer: the most experienced writer leads the best team', project: 'kestrel', params: {},
    assertions: [{ type: 'expect', table: 'best', role: 'MED - WRITER', name: 'Wendy Writer', within: 1 }],
  },
  {
    id: 'G-02', title: 'Medical Writer: the account Director is not an alternative', project: 'kestrel', params: {},
    assertions: [{ type: 'forbid', table: 'alternative', role: 'MED - WRITER', name: 'Dario Director' }],
  },
  {
    id: 'G-03', title: 'Developer: 200 h on a topic beat 2 h on it', project: 'kestrel',
    params: { excludeResources: ['Ben Busy', 'Fay Free'] },
    assertions: [{ type: 'expect', table: 'best', role: 'DEV - DEVELOPER', name: 'Zoe Deep', within: 1 }],
  },
  {
    id: 'G-04', title: 'Medical Writer: hours on the target project are not experience', project: 'kestrel',
    params: { topN: 1, excludeResources: ['Wendy Writer'] },
    assertions: [{ type: 'forbid', table: 'best', role: 'MED - WRITER', name: 'Paolo Project' }],
  },
  {
    id: 'G-05', title: 'Developer: a free expert ranks first in Available, the fully booked one drops', project: 'kestrel', params: {},
    assertions: [{ type: 'expect', table: 'available', role: 'DEV - DEVELOPER', name: 'Fay Free', within: 1 }],
  },
  {
    id: 'G-06', title: 'An excluded person leaves the best team', project: 'kestrel',
    params: { excludeResources: ['Wendy Writer'] },
    assertions: [{ type: 'forbid', table: 'best', role: 'MED - WRITER', name: 'Wendy Writer' }],
  },
  {
    id: 'G-07', title: 'requireTags keeps out who has no hours on the tag', project: 'orion',
    params: { requireTags: [{ list: 'Therapeutic Area', value: 'Oncology' }] },
    assertions: [{ type: 'forbid', table: 'best', role: 'CRE - COPYWRITER', name: 'Nina Notag' }],
  },
  {
    id: 'G-08', title: 'Tagged project: hours on its therapeutic area win', project: 'orion', params: {},
    assertions: [{ type: 'expect', table: 'best', role: 'CRE - COPYWRITER', name: 'Olga Onco', within: 1 }],
  },
  {
    id: 'G-09', title: 'Medical Writer: an account Director with writing experience away from the target is no alternative', project: 'kestrel', params: {},
    assertions: [{ type: 'forbid', table: 'alternative', role: 'MED - WRITER', name: 'Arturo Account' }],
  },
  {
    id: 'G-10', title: 'Medical Writer: a Medical Strategist with relevant hours is an alternative', project: 'kestrel', params: {},
    assertions: [{ type: 'expect', table: 'alternative', role: 'MED - WRITER', name: 'Stella Strategist', within: 3 }],
  },
  {
    id: 'G-11', title: 'Proposed team: the strongest designer is not also proposed as the Lead when her hours cover one role', project: 'lyra', params: {},
    assertions: [
      { type: 'expect', table: 'proposed', role: 'LRN - DESIGNER', name: 'Mara Multi', within: 1 },
      { type: 'forbid', table: 'proposed', role: 'LRN - LEAD', name: 'Mara Multi' },
    ],
  },
];

module.exports = { CASES };
