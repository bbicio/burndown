// Pure formatting helpers for the team assistant panel in planning.html (Cycle B). No DOM, no Vue:
// unit-tested with vitest and bridged to window.* for the page's inline script.

const escapeHtml = s => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

// Model text is untrusted: escape FIRST, then allow only **bold** and line breaks.
export function renderChatText(text) {
  return escapeHtml(text).replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>').replace(/\n/g, '<br>');
}

const h = n => `${Math.round(n)} h`;
const list = (items, fmt) => (items && items.length ? items.map(fmt).join(', ') : '—');

export function rowView(row) {
  return {
    name: row.name,
    role: row.roleLabel || row.roleCode,
    score: Number(row.score).toFixed(1),
    roleHours: String(Math.round(row.roleHours)),
    tags: list(row.tags, t => `${t.value} (${h(t.hours)})`),
    projects: list(row.projects, p => `${p.name} (${h(p.hours)})`),
    tasks: list(row.tasks, t => `${t.name} (${h(t.hours)})`),
    topics: list(row.topics, t => `${t.name} (${t.kind})`),
    free: row.freeAvg == null ? '—' : `${Math.round(row.freeAvg)} avg / ${Math.round(row.freeMin)} min`,
    load: String(Math.round(row.currentLoad)),
    onProject: String(Math.round(row.hoursOnProject)),
    flags: (row.flags || []).join('; '),
    rationale: row.rationale,
  };
}

// projects: config.projects items ({ id, name, tasks: [{ completed, resources: [{ role, soldHours }] }] }).
export function projectOptions(projects) {
  return (projects || [])
    .filter(p => (p.tasks || []).some(t => !t.completed && (t.resources || []).some(r => r.role && Number(r.soldHours) > 0)))
    .map(p => ({ id: p.id, label: p.name || p.id }));
}

// Without a project the chat answers general planning questions (spec 2026-12-17-team-assistant-planning-questions §6).
export const GENERAL_STARTERS = [
  'Who is free in the next 4 weeks?',
  'Who is overloaded this month?',
  'How is project … planned?',
  'Which roles have unplanned hours in the next 4 weeks?',
];

export function starterPrompts(roles, { withProject = true } = {}) {
  if (!withProject) return [...GENERAL_STARTERS];
  const first = (roles && roles[0]) || 'a role';
  return [
    'Show the best team for this project',
    `Who is most available for ${first}?`,
    'Only people with experience in the same market and therapeutic area',
    'Exclude … and recalculate',
    'Why is … not among the best?',
  ];
}

export function tableTitle(key) {
  return { best: 'Best team', alternative: 'Alternative team', available: 'Available team' }[key] || key;
}

// A response that belongs to a project other than the one now selected must be discarded.
// keepsFromNone: a chat started without a project continues on the first project picked (keepsChat), so its reply is kept.
export function isStaleResponse(requestedProjectId, currentProjectId, { keepsFromNone = false } = {}) {
  const from = requestedProjectId || '', to = currentProjectId || '';
  if (keepsFromNone && keepsChat(from, to)) return false;
  return from !== to;
}

// Changing the selected project keeps the conversation only from "no project" to a project; any other change starts a new chat.
export function keepsChat(fromId, toId) {
  return !fromId && !!toId;
}

// What /chat receives: the last 20 real exchanges ({ role, content } only); local error bubbles never go back to the server.
export function chatPayload(messages) {
  return (messages || []).filter(m => !m.local).slice(-20).map(m => ({ role: m.role, content: m.content }));
}

// The project select follows the page filters: an empty selection is always valid, a chosen one only while it is still an option.
export function selectionStillValid(selectedId, options) {
  if (!selectedId) return true;
  return (options || []).some(o => o.id === selectedId);
}

// Enter sends; Shift+Enter is a newline; Enter that confirms an IME composition must not send (some IMEs report keyCode 229 with isComposing false).
export function shouldSendOnEnter(e) {
  return !!e && e.key === 'Enter' && !e.shiftKey && !e.isComposing && e.keyCode !== 229;
}

// The help popover's text. The thresholds it quotes are pinned against the backend by team-assistant-ui.test.js.
export const TEAM_ASSISTANT_HELP = {
  title: 'How the Team assistant works',
  items: [
    { term: 'How it works', text: 'Pick a project that is in Planning, then press Calculate team or ask in the chat. The server ranks people from their actuals (hours in the role, matching tags, similar tasks, topics) and from their free hours: a 32 h week minus their load on other projects. The chat turns your sentences into constraints and explains the result; it never computes scores. Proposed team picks one person per role, best score first, without going over the free hours of anyone; a role nobody can take says why.' },
    { term: 'General questions', text: 'Without a project, ask about workload (one person, or who is free or overloaded), how a project is planned, the hours each role needs and the work nobody owns yet. Free and overloaded are measured against a 32 h week; without a period in the question the answer covers the 4 weeks from this Monday, and it says which Planning view the numbers come from. Pick a project at any time to also build its team: the conversation continues.' },
    { term: 'Best team', text: "People with the project's role, ranked by score." },
    { term: 'Alternative team', text: 'People with another role whose experience scores at least 30.' },
    { term: 'Available team', text: "The same candidates, re-ranked by score weighted by their free hours over the project's window." },
  ],
};

export const TEAM_SHEET_COLUMNS = ['Resource', 'Role', 'Score', 'h on role', 'Tags', 'Similar projects', 'Similar tasks',
  'Topics', 'Free h/wk', 'Current load', 'h on project', 'Rationale'];

const tagList = tags => tags.map(t => `${t.list}: ${t.value}`).join(', ');

// The active constraints of the last ranking, one readable line each, for the export's Summary sheet.
export function describeParams(params) {
  const p = params || {};
  const has = a => Array.isArray(a) && a.length > 0;
  const out = [];
  if (has(p.roles)) out.push(`Roles: ${p.roles.join(', ')}`);
  if (has(p.excludeResources)) out.push(`Excluded: ${p.excludeResources.join(', ')}`);
  if (has(p.requireTags)) out.push(`Required tags: ${tagList(p.requireTags)}`);
  if (has(p.preferTags)) out.push(`Preferred tags: ${tagList(p.preferTags)}`);
  if (p.minFreeHoursPerWeek != null) out.push(`Min free hours per week: ${p.minFreeHoursPerWeek}`);
  if (p.topN != null) out.push(`Rows per role: ${p.topN}`);
  if (p.window && (p.window.from || p.window.to)) out.push(`Window: ${p.window.from || '…'} – ${p.window.to || '…'}`);
  if (p.includeAlternatives === false) out.push('Alternatives: off');
  if (has(p.departments)) out.push(`Departments: ${p.departments.join(', ')}`);
  if (has(p.families)) out.push(`Families: ${p.families.join(', ')}`);
  return out.length ? out : ['None'];
}

const num = (v, digits) => (v == null || !Number.isFinite(Number(v)) ? null
  : digits ? Number(Number(v).toFixed(digits)) : Math.round(Number(v)));

// A table section's heading: the role's label, its code when it has none.
export function sectionTitle(section) {
  return String((section && (section.roleLabel || section.role)) ?? '');
}

// The lines the panel shows above the three tables, one per known note of the ranking.
const NOTE_TEXT = { 'no-project-tags': 'This project has no tags: therapeutic area and brand are not part of the scores.' };
export function notesText(notes) {
  return (Array.isArray(notes) ? notes : []).filter(n => NOTE_TEXT[n]).map(n => NOTE_TEXT[n]);
}

// One table (best/alternative/available) as sheet rows: per role a title, the header and the people, or the section's note.
// Every value is a string, a number or null — never an object a spreadsheet would read as a formula.
export function teamSheetRows(sections) {
  const out = [];
  for (const section of sections || []) {
    out.push({ kind: 'role', values: [sectionTitle(section)] });
    if (!(section.rows || []).length) { out.push({ kind: 'note', values: [String(section.note || 'Nobody.')] }); continue; }
    out.push({ kind: 'header', values: TEAM_SHEET_COLUMNS });
    for (const row of section.rows) {
      const v = rowView(row);
      out.push({ kind: 'row', values: [String(v.name ?? ''), String(v.role ?? ''), num(row.score, 1), num(row.roleHours), v.tags,
        v.projects, v.tasks, v.topics, v.free, num(row.currentLoad), num(row.hoursOnProject), String(v.rationale ?? '')] });
    }
  }
  return out;
}

// One row of the "Proposed team" section, every value ready text. A person's name or a reason is shown as text only.
export function proposalView(entry) {
  const e = entry || {};
  const base = { role: String(e.roleLabel || e.role || ''), jobTitle: '', isAlternative: false, score: '', needed: `${Math.round(Number(e.neededHours) || 0)} h`, free: '—', note: String(e.reasonText || '') };
  if (e.status === 'assigned' && e.person) {
    const p = e.person;
    return { ...base, person: String(p.name ?? ''), jobTitle: String(p.roleLabel || ''), isAlternative: p.table === 'alternative',
      score: Number(p.score).toFixed(1), free: `${p.freeBefore} → ${p.freeAfter} h` };
  }
  return { ...base, person: e.status === 'no-hours-left' ? 'No hours left' : 'Not covered' };
}

export const PROPOSAL_SHEET_COLUMNS = ['Role', 'Person', 'Job title', 'Source', 'Score', 'Needed h', 'Free h before', 'Free h after', 'Note'];

// The "Proposed team" sheet: a header and one row per role. Strings, numbers or null only, so a name starting with '=' stays text.
export function proposalSheetRows(entries) {
  const out = [{ kind: 'header', values: PROPOSAL_SHEET_COLUMNS }];
  for (const e of entries || []) {
    const p = e.status === 'assigned' && e.person ? e.person : null;
    out.push({ kind: 'row', values: [String(e.roleLabel || e.role || ''), p ? String(p.name ?? '') : (e.status === 'no-hours-left' ? 'No hours left' : 'Not covered'),
      p ? String(p.roleLabel || '') : null, p ? (p.table === 'alternative' ? 'Alternative' : 'Best') : null, p ? num(p.score, 1) : null,
      num(e.neededHours), p ? num(p.freeBefore, 1) : null, p ? num(p.freeAfter, 1) : null, String(e.reasonText || '')] });
  }
  return out;
}

// team_<project>_<YYYY-MM-DD>.xlsx: accents dropped, every run of other characters becomes one '-', at most 60 characters.
export function teamExportFilename(projectLabel, ymd) {
  const slug = String(projectLabel || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/[^A-Za-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60).replace(/-+$/, '');
  return `team_${slug || 'project'}_${ymd}.xlsx`;
}

window.renderChatText = renderChatText;
window.rowView = rowView;
window.projectOptions = projectOptions;
window.starterPrompts = starterPrompts;
window.tableTitle = tableTitle;
window.isStaleResponse = isStaleResponse;
window.keepsChat = keepsChat;
window.chatPayload = chatPayload;
window.selectionStillValid = selectionStillValid;
window.shouldSendOnEnter = shouldSendOnEnter;
window.TEAM_ASSISTANT_HELP = TEAM_ASSISTANT_HELP;
window.TEAM_SHEET_COLUMNS = TEAM_SHEET_COLUMNS;
window.describeParams = describeParams;
window.teamSheetRows = teamSheetRows;
window.proposalView = proposalView;
window.proposalSheetRows = proposalSheetRows;
window.sectionTitle = sectionTitle;
window.notesText = notesText;
window.teamExportFilename = teamExportFilename;
