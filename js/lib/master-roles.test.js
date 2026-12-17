import { describe, it, expect } from 'vitest';
import {
  extractTeam, isMissingRate, rateColumns, filterRoles, groupRoles,
  fallbackRate, splitCode, joinCode, teamOptions,
  readGroupBy, attributeInfo, infoPopPosition,
} from './master-roles.js';

describe('extractTeam', () => {
  it('takes the prefix before the first " - ", else the first token', () => {
    expect(extractTeam('PM - Project Manager')).toBe('PM');
    expect(extractTeam('DEV_LEAD')).toBe('DEV');
    expect(extractTeam('')).toBe('—');
    expect(extractTeam(null)).toBe('—');
  });
});

describe('isMissingRate', () => {
  it('treats null, undefined and 0 as missing', () => {
    for (const v of [null, undefined, 0, '0']) expect(isMissingRate(v), String(v)).toBe(true);
    expect(isMissingRate(150)).toBe(false);
  });
});

describe('rateColumns', () => {
  it('puts EUR first, then the active non-EUR currencies in API order', () => {
    const cols = rateColumns([
      { code: 'USD', active: true }, { code: 'EUR', active: true },
      { code: 'GBP', active: false }, { code: 'CHF', active: true },
    ]);
    expect(cols.map(c => c.code)).toEqual(['EUR', 'USD', 'CHF']);
  });
  it('keeps an EUR column when the list is empty', () => {
    expect(rateColumns([])).toEqual([{ code: 'EUR' }]);
  });
});

const ROLES = [
  { id: 1, label: 'Project Manager', code: 'PM - PROJECT MANAGER', rate: 150 },
  { id: 2, label: 'Developer', code: 'HWGDEV - DEVELOPER', rate: 0 },
  { id: 3, label: 'Architect', code: 'HWGDEV - ARCHITECT', rate: null },
];

describe('filterRoles', () => {
  it('matches label and code, case-insensitive', () => {
    expect(filterRoles(ROLES, { query: 'manager' }).map(r => r.id)).toEqual([1]);
    expect(filterRoles(ROLES, { query: 'hwgdev' }).map(r => r.id)).toEqual([2, 3]);
    expect(filterRoles(ROLES, { query: '  ' })).toHaveLength(3);
  });
  it('keeps only roles with a 0 or null EUR rate when missingOnly', () => {
    expect(filterRoles(ROLES, { missingOnly: true }).map(r => r.id)).toEqual([2, 3]);
  });
});

describe('groupRoles', () => {
  it('sorts teams, then roles by label, and counts the missing rates', () => {
    const groups = groupRoles([
      { id: 1, label: 'Zeta', code: 'B - Z', rate: 10 },
      { id: 2, label: 'Beta', code: 'A - B', rate: 0 },
      { id: 3, label: 'Alpha', code: 'A - A', rate: null },
    ]);
    expect(groups.map(g => g.name)).toEqual(['A', 'B']);
    expect(groups[0].roles.map(r => r.label)).toEqual(['Alpha', 'Beta']);
    expect(groups[0].missing).toBe(2);
    expect(groups[1].missing).toBe(0);
  });
});

describe('groupRoles by field', () => {
  const names = gs => gs.map(g => g.name);
  it('groups by department, case and outer spaces aside, keeping the first spelling', () => {
    const gs = groupRoles([{ department: 'Account' }, { department: 'account ' }, { department: 'Media' }], 'department');
    expect(names(gs)).toEqual(['Account', 'Media']);
    expect(gs[0].roles).toHaveLength(2);
    expect(gs[0].key).toBe('account');
  });
  it('puts Not set last for each field', () => {
    for (const f of ['department', 'family']) {
      const gs = groupRoles([{ [f]: '' }, { [f]: 'Zed' }, { [f]: null }], f);
      expect(gs[gs.length - 1]).toMatchObject({ name: 'Not set', notSet: true, key: '' });
      expect(gs[gs.length - 1].roles).toHaveLength(2);
    }
    const gs = groupRoles([{ code: '' }, { code: 'A - X' }], 'team');
    expect(gs[gs.length - 1]).toMatchObject({ name: 'Not set', notSet: true, key: '' });
  });
  it('orders roles by seniority descending, then label', () => {
    const gs = groupRoles([
      { label: 'B', seniority: 3 }, { label: 'Z', seniority: 7 }, { label: 'A', seniority: 7 }, { label: 'C', seniority: null },
    ], 'department');
    expect(gs[0].roles.map(r => r.label)).toEqual(['A', 'Z', 'B', 'C']);
  });
  it('roles without seniority go last whatever the empty form', () => {
    for (const empty of [null, undefined, '']) {
      const gs = groupRoles([{ label: 'A', seniority: empty }, { label: 'B', seniority: 1 }], 'department');
      expect(gs[0].roles.map(r => r.label)).toEqual(['B', 'A']);
    }
  });
  it('counts missing rates per group', () => {
    const gs = groupRoles([{ department: 'X', rate: 0 }, { department: 'X', rate: null }, { department: 'X', rate: 5 }], 'department');
    expect(gs[0].missing).toBe(2);
  });
  it('defaults to team', () => {
    const roles = [{ code: 'A - X', label: 'x' }, { code: 'B - Y', label: 'y' }];
    expect(groupRoles(roles)).toEqual(groupRoles(roles, 'team'));
  });
});

describe('readGroupBy', () => {
  it('falls back to department', () => {
    expect(readGroupBy('family')).toBe('family');
    expect(readGroupBy('team')).toBe('team');
    for (const v of ['discipline', '', null, undefined, 'FAMILY']) expect(readGroupBy(v)).toBe('department');
  });
});

describe('attributeInfo', () => {
  it('gives the four texts', () => {
    expect(attributeInfo('department', { below: 2, above: 1 })).toBe('The part of the agency the role belongs to. The Team assistant can look for people of a department.');
    expect(attributeInfo('discipline', { below: 2, above: 1 })).toBe('The craft of the role. A discipline belongs to one family: picking one already in use fills in its family, and giving it another family moves its other roles too.');
    expect(attributeInfo('family', { below: 2, above: 1 })).toBe('Roles that can stand in for one another. The Team assistant proposes alternatives only from the same family; a role without a family gets none.');
    expect(attributeInfo('seniority', { below: 2, above: 1 })).toBe('From 1 (most junior) to 9 (most senior). The Team assistant proposes as alternatives roles of the same family from 2 levels below to 1 above the required one; a role without a seniority gets none. Set the window in Team assistant alternatives below.');
  });
  it('puts the window in the seniority text', () => {
    expect(attributeInfo('seniority', { below: 3, above: 0 })).toContain('from 3 levels below to 0 above');
  });
  it('is empty for an unknown field', () => {
    expect(attributeInfo('other', { below: 1, above: 1 })).toBe('');
  });
});

describe('infoPopPosition', () => {
  const vp = { width: 1400, height: 900 };
  it('opens below, left-aligned', () => {
    expect(infoPopPosition({ top: 100, bottom: 120, left: 50 }, { width: 320, height: 100 }, vp)).toEqual({ top: 128, left: 50, above: false });
  });
  it('clamps inside the right edge', () => {
    expect(infoPopPosition({ top: 100, bottom: 120, left: 1300 }, { width: 320, height: 100 }, vp).left).toBe(1400 - 320 - 8);
  });
  it('clamps at the left margin on a narrow phone', () => {
    const phone = { width: 390, height: 800 };
    expect(infoPopPosition({ top: 10, bottom: 30, left: 300 }, { width: 351, height: 100 }, phone).left).toBe(31);
    expect(infoPopPosition({ top: 10, bottom: 30, left: 0 }, { width: 351, height: 100 }, phone).left).toBe(8);
  });
  it('stays inside the viewport when it fits on neither side, on the side with more room', () => {
    // room below 150 > room above 130: below, pushed up to fit
    expect(infoPopPosition({ top: 130, bottom: 150, left: 50 }, { width: 320, height: 170 }, { width: 640, height: 300 })).toEqual({ top: 300 - 170 - 8, left: 50, above: false });
    // room above wins: above, never past the top margin
    expect(infoPopPosition({ top: 200, bottom: 220, left: 50 }, { width: 320, height: 250 }, { width: 640, height: 300 })).toEqual({ top: 8, left: 50, above: true });
    // taller than the viewport: from the top margin
    expect(infoPopPosition({ top: 100, bottom: 120, left: 50 }, { width: 320, height: 400 }, { width: 640, height: 300 }).top).toBe(8);
  });
  it('opens above when there is no room below', () => {
    expect(infoPopPosition({ top: 850, bottom: 870, left: 50 }, { width: 320, height: 100 }, { width: 1400, height: 900 })).toEqual({ top: 850 - 8 - 100, left: 50, above: true });
  });
});

describe('fallbackRate', () => {
  it('converts the EUR rate at the currency rate, rounded to its decimals', () => {
    expect(fallbackRate({ id: 1, rate: 105 }, { code: 'GBP', current_rate: 0.8 })).toBe(84);
    expect(fallbackRate({ id: 1, rate: 100 }, { code: 'JPY', current_rate: 161.234 })).toBe(16123);
  });
  it('is null without an EUR rate or without a usable currency rate', () => {
    expect(fallbackRate({ id: 1, rate: 0 }, { code: 'GBP', current_rate: 0.8 })).toBeNull();
    expect(fallbackRate({ id: 1, rate: 100 }, { code: 'GBP', current_rate: null })).toBeNull();
    expect(fallbackRate({ id: 1, rate: 100 }, { code: 'GBP', current_rate: 0 })).toBeNull();
  });
});

describe('splitCode / joinCode', () => {
  it('round-trips a TEAM - ROLE code', () => {
    const s = splitCode('HWGACCSVS - MARKETING COORDINATOR');
    expect(s).toEqual({ team: 'HWGACCSVS', role: 'MARKETING COORDINATOR' });
    expect(joinCode(s.team, s.role)).toBe('HWGACCSVS - MARKETING COORDINATOR');
  });
  it('keeps the rest after the first separator as the role', () => {
    const s = splitCode('HWGDEV - SR - LEAD');
    expect(s).toEqual({ team: 'HWGDEV', role: 'SR - LEAD' });
    expect(joinCode(s.team, s.role)).toBe('HWGDEV - SR - LEAD');
  });
  it('leaves a code without " - " unchanged', () => {
    expect(splitCode('LEGACYCODE')).toEqual({ team: '', role: 'LEGACYCODE' });
    expect(joinCode('', 'LEGACYCODE')).toBe('LEGACYCODE');
  });
  it('trims both parts', () => {
    expect(joinCode(' hwgdev ', ' dev ')).toBe('hwgdev - dev');
  });
});

describe('teamOptions', () => {
  it('lists the distinct teams of TEAM - ROLE codes, sorted', () => {
    expect(teamOptions([{ code: 'B - x' }, { code: 'A - y' }, { code: 'A - z' }, { code: 'LEGACY' }])).toEqual(['A', 'B']);
  });
});

// ── Role attributes (team assistant cycle 2b) ─────────────────────────────────
import { valueOptions, familyForDiscipline, disciplineMoveCount, roleAttributesError } from './master-roles.js';

const attrRoles = [
  { id: '1', department: 'Medical', discipline: 'Medical writing', family: 'Medical' },
  { id: '2', department: 'medical ', discipline: 'medical writing ', family: 'Medical' },
  { id: '3', department: 'Creative', discipline: 'Copy', family: 'Creative' },
  { id: '4', department: null, discipline: ' ', family: null },
];

describe('valueOptions', () => {
  it('lists the values in use once, whatever their case and spaces, sorted', () => {
    expect(valueOptions(attrRoles, 'department')).toEqual(['Creative', 'Medical']);
    expect(valueOptions(attrRoles, 'discipline')).toEqual(['Copy', 'Medical writing']);
    expect(valueOptions(null, 'family')).toEqual([]);
  });
});

describe('familyForDiscipline', () => {
  it('finds the family of a discipline in use, case- and space-insensitive', () => {
    expect(familyForDiscipline(attrRoles, '  MEDICAL WRITING')).toBe('Medical');
    expect(familyForDiscipline(attrRoles, 'Copy')).toBe('Creative');
    expect(familyForDiscipline(attrRoles, 'Alchemy')).toBeNull();
    expect(familyForDiscipline(attrRoles, '')).toBeNull();
  });
});

describe('disciplineMoveCount', () => {
  it('counts the other roles of the discipline that would move to the family', () => {
    expect(disciplineMoveCount(attrRoles, '1', 'medical writing', 'Science')).toBe(1);
    expect(disciplineMoveCount(attrRoles, null, ' Medical Writing ', 'Science')).toBe(2);
    expect(disciplineMoveCount(attrRoles, '1', 'Medical writing', ' medical')).toBe(0);
    expect(disciplineMoveCount(attrRoles, '1', '', 'Science')).toBe(0);
    expect(disciplineMoveCount(attrRoles, '1', 'Medical writing', '')).toBe(0);
  });
});

describe('roleAttributesError', () => {
  it('applies the server limits', () => {
    expect(roleAttributesError({ department: 'a'.repeat(100), discipline: '', family: ' x ', seniority: '', description: 'a'.repeat(2000) })).toBeNull();
    expect(roleAttributesError({ department: 'a'.repeat(101) })).toMatch(/Department/);
    expect(roleAttributesError({ discipline: 'a'.repeat(101) })).toMatch(/Discipline/);
    expect(roleAttributesError({ family: 'a'.repeat(101) })).toMatch(/Family/);
    expect(roleAttributesError({ description: 'a'.repeat(2001) })).toMatch(/Description/);
    for (const s of [0, 10, 4.5, 'x']) expect(roleAttributesError({ seniority: s }), String(s)).toMatch(/Seniority/);
    expect(roleAttributesError({ seniority: 9 })).toBeNull();
    expect(roleAttributesError({ seniority: '3' })).toBeNull();
  });
  it('a description with <script> stays a string', () => {
    const description = '<script>alert(1)</script>';
    expect(roleAttributesError({ description })).toBeNull();
    expect(typeof description).toBe('string');
  });
});

// ── Gate 3 round 1 ───────────────────────────────────────────────────────────
import { familyToFill, moveMessage } from './master-roles.js';

describe('familyToFill', () => {
  it('fills only when the discipline changed since the last fill', () => {
    // unchanged discipline (any case): a family typed on purpose is kept
    expect(familyToFill(attrRoles, '3', 'Medical writing ', 'medical writing')).toBeNull();
    // a new discipline in use brings its family
    expect(familyToFill(attrRoles, '3', 'medical writing', 'copy')).toBe('Medical');
    // a discipline nobody else uses brings nothing
    expect(familyToFill(attrRoles, '3', 'Alchemy', 'copy')).toBeNull();
    // the role itself does not count
    expect(familyToFill([{ id: '9', discipline: 'Data', family: 'Data' }], '9', 'Data', '')).toBeNull();
  });
});

describe('moveMessage', () => {
  it('names the count and the family, singular for one role', () => {
    expect(moveMessage(6, 'Client services')).toBe('6 other roles with this discipline will move to the Client services family');
    expect(moveMessage(1, 'Medical')).toBe('1 other role with this discipline will move to the Medical family');
  });
});
