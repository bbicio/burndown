import { describe, it, expect } from 'vitest';
import { renderChatText, rowView, projectOptions, starterPrompts, tableTitle, isStaleResponse, chatPayload, selectionStillValid, shouldSendOnEnter,
  TEAM_ASSISTANT_HELP, TEAM_SHEET_COLUMNS, describeParams, teamSheetRows, proposalView, proposalSheetRows, teamExportFilename, keepsChat } from './team-assistant-ui.js';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');

describe('renderChatText', () => {
  it('escapes HTML from the model before applying bold and line breaks', () => {
    expect(renderChatText('**Best** <img src=x onerror=alert(1)>\nnext & done'))
      .toBe('<strong>Best</strong> &lt;img src=x onerror=alert(1)&gt;<br>next &amp; done');
  });
  it('handles empty/nullish text', () => {
    expect(renderChatText('')).toBe('');
    expect(renderChatText(null)).toBe('');
  });
});

describe('rowView', () => {
  const row = {
    name: 'Mario Rossi', roleCode: 'DEV', score: 81.26, roleHours: 142.4,
    tags: [{ list: 'Market', value: 'Italy', hours: 90.4 }], projects: [{ name: 'Brand X', hours: 90 }],
    tasks: [{ name: 'Data analysis', project: 'Brand X', hours: 60 }],
    topics: [{ name: 'Data viz', kind: 'direct', hours: 60 }, { name: 'Copy', kind: 'context', hours: 0 }],
    freeAvg: 12.4, freeMin: 0, currentLoad: 30.2, hoursOnProject: 8, flags: ['no relevant experience'], rationale: 'r',
  };
  it('formats numbers and lists for display', () => {
    const v = rowView(row);
    expect(v.score).toBe('81.3');
    expect(v.roleHours).toBe('142');
    expect(v.tags).toBe('Italy (90 h)');
    expect(v.projects).toBe('Brand X (90 h)');
    expect(v.tasks).toBe('Data analysis (60 h)');
    expect(v.topics).toBe('Data viz (direct), Copy (context)');
    expect(v.free).toBe('12 avg / 0 min');
    expect(v.load).toBe('30');
    expect(v.onProject).toBe('8');
    expect(v.flags).toBe('no relevant experience');
  });
  it('shows an em dash when availability is not computable and for empty lists', () => {
    const v = rowView({ ...row, freeAvg: null, freeMin: null, tags: [], projects: [], tasks: [], topics: [], flags: [] });
    expect(v.free).toBe('—');
    expect(v.tags).toBe('—');
    expect(v.flags).toBe('');
  });
});

describe('projectOptions', () => {
  it('keeps projects with at least one open task that has a role and sold hours', () => {
    const mk = (id, tasks) => ({ id, name: `P-${id}`, tasks });
    const out = projectOptions([
      mk('a', [{ name: 'T', completed: false, resources: [{ role: 'DEV', soldHours: 10 }] }]),
      mk('b', [{ name: 'T', completed: true, resources: [{ role: 'DEV', soldHours: 10 }] }]),
      mk('c', [{ name: 'T', completed: false, resources: [{ role: 'DEV', soldHours: 0 }] }]),
      mk('d', []),
    ]);
    expect(out.map(o => o.id)).toEqual(['a']);
  });
});

describe('starterPrompts / tableTitle', () => {
  it('builds prompts from the project roles', () => {
    const p = starterPrompts(['DEV', 'PM']);
    expect(p[0]).toMatch(/best team/i);
    expect(p.some(x => x.includes('DEV'))).toBe(true);
  });
  it('titles', () => {
    expect(tableTitle('best')).toBe('Best team');
    expect(tableTitle('alternative')).toBe('Alternative team');
    expect(tableTitle('available')).toBe('Available team');
  });
});

describe('isStaleResponse', () => {
  it('is stale when the selected project changed while the request was in flight', () => {
    expect(isStaleResponse('a', 'b')).toBe(true);
    expect(isStaleResponse('a', '')).toBe(true);
    expect(isStaleResponse('a', 'a')).toBe(false);
  });
});

describe('chatPayload', () => {
  const mk = (n, extra = {}) => Array.from({ length: n }, (_, i) => ({ role: i % 2 ? 'assistant' : 'user', content: `m${i}`, ...extra }));
  it('sends at most the last 20 messages, as { role, content } only', () => {
    const out = chatPayload(mk(30));
    expect(out.length).toBe(20);
    expect(out[19].content).toBe('m29');
    expect(Object.keys(out[0]).sort()).toEqual(['content', 'role']);
  });
  it('excludes local error bubbles', () => {
    const msgs = [{ role: 'user', content: 'a' }, { role: 'assistant', content: 'Sorry', local: true }, { role: 'user', content: 'b' }];
    expect(chatPayload(msgs).map(m => m.content)).toEqual(['a', 'b']);
  });
  it('trims before filtering nothing away from the window: local bubbles do not shrink the 20-message window', () => {
    const msgs = mk(25).map((m, i) => (i === 24 ? m : i % 5 === 0 ? { ...m, local: true } : m));
    expect(chatPayload(msgs).length).toBeLessThanOrEqual(20);
  });
});

describe('selectionStillValid', () => {
  const opts = [{ id: 'a', label: 'A' }, { id: 'b', label: 'B' }];
  it('accepts an empty selection', () => {
    expect(selectionStillValid('', opts)).toBe(true);
    expect(selectionStillValid('', [])).toBe(true);
  });
  it('accepts a selection still in the options', () => {
    expect(selectionStillValid('b', opts)).toBe(true);
  });
  it('rejects a selection missing from the options', () => {
    expect(selectionStillValid('c', opts)).toBe(false);
    expect(selectionStillValid('a', [])).toBe(false);
    expect(selectionStillValid('a', null)).toBe(false);
  });
});

describe('shouldSendOnEnter', () => {
  it('sends on plain Enter', () => {
    expect(shouldSendOnEnter({ key: 'Enter', shiftKey: false, isComposing: false, keyCode: 13 })).toBe(true);
  });
  it('does not send on Shift+Enter', () => {
    expect(shouldSendOnEnter({ key: 'Enter', shiftKey: true, isComposing: false, keyCode: 13 })).toBe(false);
  });
  it('does not send while an IME composition is active', () => {
    expect(shouldSendOnEnter({ key: 'Enter', shiftKey: false, isComposing: true, keyCode: 13 })).toBe(false);
  });
  it('does not send on the IME-confirming Enter reported as keyCode 229', () => {
    expect(shouldSendOnEnter({ key: 'Enter', shiftKey: false, isComposing: false, keyCode: 229 })).toBe(false);
  });
  it('does not send for other keys or a missing event', () => {
    expect(shouldSendOnEnter({ key: 'a', shiftKey: false, isComposing: false, keyCode: 65 })).toBe(false);
    expect(shouldSendOnEnter(null)).toBe(false);
  });
});

describe('TEAM_ASSISTANT_HELP', () => {
  const backendNumber = (file, name) => Number(readFileSync(join(ROOT, file), 'utf8').match(new RegExp(name + ' = (\\d+)'))[1]);
  const text = term => TEAM_ASSISTANT_HELP.items.find(i => i.term === term).text;

  it('has the title and the five terms in order', () => {
    expect(TEAM_ASSISTANT_HELP.title).toBe('How the Team assistant works');
    expect(TEAM_ASSISTANT_HELP.items.map(i => i.term)).toEqual(['How it works', 'General questions', 'Best team', 'Alternative team', 'Available team']);
  });
  it('quotes the backend thresholds', () => {
    const minAlt = backendNumber('api/src/lib/team-scoring.js', 'MIN_ALT_SCORE');
    const week = backendNumber('api/src/lib/team-load.js', 'WEEKLY_TARGET_HOURS');
    expect(text('Alternative team')).toContain(`at least ${minAlt}`);
    expect(text('How it works')).toContain(`a ${week} h week`);
    expect(text('Alternative team')).toContain('at least 30');
    expect(text('How it works')).toContain('a 32 h week');
  });
});

describe('describeParams', () => {
  it('says None without constraints', () => {
    expect(describeParams(undefined)).toEqual(['None']);
    expect(describeParams({})).toEqual(['None']);
  });
  it('describes every active constraint', () => {
    expect(describeParams({
      roles: ['DEV', 'QA'], excludeResources: ['Sara Conti'], requireTags: [{ list: 'Market', value: 'Italy' }],
      preferTags: [{ list: 'Brand', value: 'X' }], minFreeHoursPerWeek: 10, topN: 5,
      window: { from: '2027-01-01', to: '2027-03-31' }, includeAlternatives: false,
    })).toEqual(['Roles: DEV, QA', 'Excluded: Sara Conti', 'Required tags: Market: Italy', 'Preferred tags: Brand: X',
      'Min free hours per week: 10', 'Rows per role: 5', 'Window: 2027-01-01 – 2027-03-31', 'Alternatives: off']);
  });
  it('describes the department and family filters (team assistant cycle 2b)', () => {
    expect(describeParams({ departments: ['Medical', 'Creative'], families: ['Medical'] }))
      .toEqual(['Departments: Medical, Creative', 'Families: Medical']);
  });
  it('adds no line for alternatives on or absent', () => {
    expect(describeParams({ includeAlternatives: true })).toEqual(['None']);
    expect(describeParams({ roles: ['DEV'] })).toEqual(['Roles: DEV']);
  });
});

describe('teamSheetRows', () => {
  const row = {
    resourceId: 'r1', name: 'Mario Rossi', roleCode: 'DEV', score: 81.26, roleHours: 142.4,
    tags: [{ list: 'Market', value: 'Italy', hours: 90.4 }], projects: [{ name: 'Brand X', hours: 90 }],
    tasks: [{ name: 'Data analysis', project: 'Brand X', hours: 60 }],
    topics: [{ name: 'Data viz', kind: 'direct', hours: 60 }],
    freeAvg: 12.4, freeMin: 8, currentLoad: 20.6, hoursOnProject: 3, flags: [], rationale: 'r',
  };
  const allPlain = rows => rows.every(r => r.values.every(v => v === null || typeof v === 'string' || typeof v === 'number'));

  it('has the 12 screen columns', () => {
    expect(TEAM_SHEET_COLUMNS).toEqual(['Resource', 'Role', 'Score', 'h on role', 'Tags', 'Similar projects', 'Similar tasks',
      'Topics', 'Free h/wk', 'Current load', 'h on project', 'Rationale']);
  });
  it('writes a role title, the header and one row per person, numbers as numbers', () => {
    const out = teamSheetRows([{ role: 'DEV', rows: [row] }]);
    expect(out).toEqual([
      { kind: 'role', values: ['DEV'] },
      { kind: 'header', values: TEAM_SHEET_COLUMNS },
      { kind: 'row', values: ['Mario Rossi', 'DEV', 81.3, 142, 'Italy (90 h)', 'Brand X (90 h)', 'Data analysis (60 h)',
        'Data viz (direct)', '12 avg / 8 min', 21, 3, 'r'] },
    ]);
  });
  it('writes the note of an empty section, or Nobody.', () => {
    expect(teamSheetRows([{ role: 'QA', rows: [], note: 'No candidate.' }])).toEqual([
      { kind: 'role', values: ['QA'] }, { kind: 'note', values: ['No candidate.'] }]);
    expect(teamSheetRows([{ role: 'QA', rows: [] }])).toEqual([
      { kind: 'role', values: ['QA'] }, { kind: 'note', values: ['Nobody.'] }]);
  });
  it('returns no rows for a table without sections', () => {
    expect(teamSheetRows(null)).toEqual([]);
    expect(teamSheetRows([])).toEqual([]);
  });
  it('keeps formula-like text as plain strings', () => {
    const out = teamSheetRows([{ role: '@R', rows: [{ ...row, name: '=HYPERLINK("x")', projects: [{ name: '+cmd', hours: 1 }], rationale: '-1' }] }]);
    expect(out[2].values[0]).toBe('=HYPERLINK("x")');
    expect(out[2].values[5]).toBe('+cmd (1 h)');
    expect(out[2].values[11]).toBe('-1');
    expect(allPlain(out)).toBe(true);
  });
  it('writes null for a missing number', () => {
    const out = teamSheetRows([{ role: 'DEV', rows: [{ ...row, currentLoad: undefined }] }]);
    expect(out[2].values[9]).toBeNull();
    expect(allPlain(out)).toBe(true);
  });
});

describe('teamExportFilename', () => {
  it('keeps only letters, digits and dashes in the project part', () => {
    expect(teamExportFilename('DEMO Valmora – HCP Portal Phase 2', '2026-12-15')).toBe('team_DEMO-Valmora-HCP-Portal-Phase-2_2026-12-15.xlsx');
  });
  it('drops accents and keeps the letters', () => {
    expect(teamExportFilename('Città / Übersicht u0300', '2026-12-15')).toBe('team_Citta-Ubersicht-u0300_2026-12-15.xlsx');
  });
  it('truncates the project part to 60 characters', () => {
    expect(teamExportFilename('a'.repeat(100), '2026-12-15')).toBe(`team_${'a'.repeat(60)}_2026-12-15.xlsx`);
  });
  it('falls back to project when nothing is left', () => {
    expect(teamExportFilename('///', '2026-12-15')).toBe('team_project_2026-12-15.xlsx');
  });
});

describe('cycle 2a: role labels and the no-tags note', async () => {
  const { sectionTitle, notesText } = await import('./team-assistant-ui.js');
  it('sectionTitle prefers the label', () => {
    expect(sectionTitle({ role: 'MED - WRITER', roleLabel: 'Medical Writer' })).toBe('Medical Writer');
    expect(sectionTitle({ role: 'MED - WRITER' })).toBe('MED - WRITER');
  });
  it('rowView shows the job title label', () => {
    const base = { name: 'A', roleCode: 'ACC - DIRECTOR', score: 1, roleHours: 1, freeAvg: null, currentLoad: 0, hoursOnProject: 0 };
    expect(rowView({ ...base, roleLabel: 'Account Director' }).role).toBe('Account Director');
    expect(rowView(base).role).toBe('ACC - DIRECTOR');
  });
  it('notesText for no-project-tags; [] for none or unknown notes', () => {
    expect(notesText(['no-project-tags'])).toEqual(['This project has no tags: therapeutic area and brand are not part of the scores.']);
    expect(notesText([])).toEqual([]);
    expect(notesText(undefined)).toEqual([]);
    expect(notesText(['something-else'])).toEqual([]);
  });
  it('labels stay text in the sheet', () => {
    const rows = teamSheetRows([{ role: 'X', roleLabel: '=SUM(1)', rows: [
      { name: 'A', roleCode: 'Y', roleLabel: '<b>x</b>', score: 1, roleHours: 1, freeAvg: null, currentLoad: 0, hoursOnProject: 0 }] }]);
    expect(rows[0].values[0]).toBe('=SUM(1)');
    expect(rows[2].values[1]).toBe('<b>x</b>');
    expect(rows.flatMap(r => r.values).every(v => v === null || typeof v === 'string' || typeof v === 'number')).toBe(true);
  });
});

describe('proposalView / proposalSheetRows', () => {
  const person = { name: 'Wendy Writer', roleLabel: 'Medical Writer', score: 82.24, table: 'best', freeBefore: 96, freeAfter: 6, rationale: 'r' };
  it('proposalView: assigned best, assigned alternative, not covered, no hours left', () => {
    expect(proposalView({ role: 'W', roleLabel: 'Writer', status: 'assigned', neededHours: 90, person }))
      .toEqual({ role: 'Writer', person: 'Wendy Writer', jobTitle: 'Medical Writer', isAlternative: false, score: '82.2', needed: '90 h', free: '96 → 6 h', note: '' });
    expect(proposalView({ role: 'W', status: 'assigned', neededHours: 10, person: { ...person, table: 'alternative' } }).isAlternative).toBe(true);
    const nc = proposalView({ role: 'W', roleLabel: 'Writer', status: 'not-covered', neededHours: 120, reasonText: 'Nobody in the pool qualifies for this role.' });
    expect(nc).toMatchObject({ person: 'Not covered', jobTitle: '', score: '', free: '—', note: 'Nobody in the pool qualifies for this role.' });
    expect(proposalView({ role: 'W', roleLabel: 'Writer', status: 'no-hours-left', neededHours: 0 })).toMatchObject({ person: 'No hours left', needed: '0 h', note: '' });
  });
  it('proposalSheetRows keeps a formula-like name as text', () => {
    const rows = proposalSheetRows([{ role: 'W', roleLabel: 'Writer', status: 'assigned', neededHours: 90, person: { ...person, name: '=SUM(A1)' } },
      { role: 'Q', status: 'not-covered', neededHours: 5, reasonText: 'Nobody in the pool qualifies for this role.' }]);
    expect(rows[0]).toEqual({ kind: 'header', values: ['Role', 'Person', 'Job title', 'Source', 'Score', 'Needed h', 'Free h before', 'Free h after', 'Note'] });
    expect(rows[1].values).toEqual(['Writer', '=SUM(A1)', 'Medical Writer', 'Best', 82.2, 90, 96, 6, '']);
    expect(rows[2].values).toEqual(['Q', 'Not covered', null, null, null, 5, null, null, 'Nobody in the pool qualifies for this role.']);
    for (const r of rows) for (const v of r.values) expect(v === null || typeof v === 'string' || typeof v === 'number').toBe(true);
  });
  it('How it works mentions the proposed team', () => {
    expect(TEAM_ASSISTANT_HELP.items.find(i => i.term === 'How it works').text).toContain('Proposed team picks one person per role');
  });
});

describe('questions without a project (2026-12-18)', () => {
  it('keepsChat only from no project to a project', () => {
    expect(keepsChat('', 'p1')).toBe(true);
    expect(keepsChat(null, 'p1')).toBe(true);
    expect(keepsChat('p1', 'p2')).toBe(false);
    expect(keepsChat('p1', '')).toBe(false);
    expect(keepsChat('', '')).toBe(false);
  });
  it('starterPrompts without a project are the four general examples; with one, today\'s', () => {
    expect(starterPrompts([], { withProject: false })).toEqual([
      'Who is free in the next 4 weeks?',
      'Who is overloaded this month?',
      'How is project … planned?',
      'Which roles have unplanned hours in the next 4 weeks?',
    ]);
    expect(starterPrompts(['DEV'], { withProject: true })).toEqual(starterPrompts(['DEV']));
    expect(starterPrompts(['DEV'], { withProject: true })[0]).toMatch(/best team/i);
  });
  it('isStaleResponse keeps a reply started without a project only when asked to', () => {
    expect(isStaleResponse('', 'p1', { keepsFromNone: true })).toBe(false);
    expect(isStaleResponse(null, 'p1', { keepsFromNone: true })).toBe(false);
    expect(isStaleResponse('', 'p1')).toBe(true);
    expect(isStaleResponse('p1', 'p2', { keepsFromNone: true })).toBe(true);
    expect(isStaleResponse('p1', '', { keepsFromNone: true })).toBe(true);
    expect(isStaleResponse('', '', { keepsFromNone: true })).toBe(false);
    expect(isStaleResponse(null, '')).toBe(false);
  });
  it('the help has an entry on general questions quoting the 32 h week', () => {
    const week = Number(readFileSync(join(ROOT, 'api/src/lib/team-load.js'), 'utf8').match(/WEEKLY_TARGET_HOURS = (\d+)/)[1]);
    const item = TEAM_ASSISTANT_HELP.items.find(i => i.term === 'General questions');
    expect(item).toBeTruthy();
    expect(item.text).toContain(`${week} h`);
    expect(item.text).toMatch(/without a project/i);
  });
});
