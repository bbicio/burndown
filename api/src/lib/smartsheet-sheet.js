// Pure rules for the Smartsheet sheet of a project (no I/O): reference parsing, sheet name,
// the phase/task plan written into a created sheet, template column checks.

const REQUIRED_COLUMNS = ['Task Name', 'Start', 'Finish', 'Duration', 'Predecessors', 'Milestone', 'PDash task ID'];
const OTHER_TASKS = 'Other tasks';
const MILESTONE_SUFFIX = ' complete';
const SHEET_NAME_MAX = 50;

function parseSheetRef(text) {
  if (typeof text !== 'string') return null;
  const t = text.trim();
  if (!t) return null;
  if (/^\d+$/.test(t)) return { kind: 'id', id: t };
  const m = t.match(/^https:\/\/app\.smartsheet\.(?:com|eu)\/sheets\/([A-Za-z0-9]+)(?:[/?#].*)?$/);
  return m ? { kind: 'permalink', code: m[1] } : null;
}

function sheetName(code, name) {
  const full = code ? `${code} ${name}` : String(name);
  return full.length > SHEET_NAME_MAX ? full.slice(0, SHEET_NAME_MAX - 1) + '…' : full;
}

function toIso(v) {
  if (typeof v !== 'string') return null;
  const m = v.match(/^(\d{4})(\d{2})(\d{2})$/);
  return m ? `${m[1]}-${m[2]}-${m[3]}` : null;
}

function key(name) {
  return String(name == null ? '' : name).trim().toLowerCase();
}

function bySort(a, b) {
  return (a.sort_order ?? 0) - (b.sort_order ?? 0);
}

function milestoneOf(title, tasks) {
  const finishes = tasks.map(t => t.finish).filter(Boolean).sort();
  return finishes.length
    ? { name: title + MILESTONE_SUFFIX, date: finishes[finishes.length - 1] }
    : null;
}

function buildSheetPlan({ phases, proposalTasks, projectTasks }) {
  const orderedPhases = [...(phases || [])].sort(bySort);
  const phaseOfName = new Map();
  for (const phase of orderedPhases) {
    for (const pt of proposalTasks || []) {
      if (pt.phase_id !== phase.id) continue;
      const k = key(pt.name);
      if (!phaseOfName.has(k)) phaseOfName.set(k, phase.id);
    }
  }
  const byPhase = new Map();
  const other = [];
  for (const t of [...(projectTasks || [])].sort(bySort)) {
    const task = { name: t.name, start: toIso(t.start_date), finish: toIso(t.end_date), pdashTaskId: t.id };
    const phaseId = phaseOfName.get(key(t.name));
    if (phaseId === undefined) other.push(task);
    else {
      if (!byPhase.has(phaseId)) byPhase.set(phaseId, []);
      byPhase.get(phaseId).push(task);
    }
  }
  const groups = [];
  for (const phase of orderedPhases) {
    const tasks = byPhase.get(phase.id);
    if (tasks) groups.push({ name: phase.title, tasks, milestone: milestoneOf(phase.title, tasks) });
  }
  if (other.length) groups.push({ name: OTHER_TASKS, tasks: other, milestone: null });
  return { groups };
}

function baselineRows(plan) {
  const rows = [];
  const push = (r) => rows.push({ ...r, sortOrder: rows.length });
  for (const g of plan.groups) {
    const starts = g.tasks.map(t => t.start).filter(Boolean).sort();
    const finishes = g.tasks.map(t => t.finish).filter(Boolean).sort();
    push({
      kind: 'phase', name: g.name, pdashTaskId: null,
      startDate: starts[0] || null, endDate: finishes[finishes.length - 1] || null
    });
    for (const t of g.tasks) {
      push({ kind: 'task', name: t.name, pdashTaskId: t.pdashTaskId, startDate: t.start, endDate: t.finish });
    }
    if (g.milestone) {
      push({
        kind: 'milestone', name: g.milestone.name, pdashTaskId: null,
        startDate: g.milestone.date, endDate: g.milestone.date
      });
    }
  }
  return rows;
}

function missingTemplateColumns(columns) {
  const have = new Set((columns || []).map(c => c.title));
  return REQUIRED_COLUMNS.filter(t => !have.has(t));
}

function dateColumns(columns) {
  const dates = (columns || []).filter(c => c.type === 'DATE' || c.type === 'ABSTRACT_DATETIME');
  return dates.length >= 2 ? { start: dates[0].id, finish: dates[1].id } : null;
}

function isOpenablePermalink(url) {
  if (typeof url !== 'string') return false;
  let u;
  try { u = new URL(url); } catch (e) { return false; }
  if (u.protocol !== 'https:') return false;
  return ['smartsheet.com', 'smartsheet.eu'].some(d => u.hostname === d || u.hostname.endsWith('.' + d));
}

module.exports = {
  REQUIRED_COLUMNS, OTHER_TASKS, MILESTONE_SUFFIX,
  parseSheetRef, sheetName, buildSheetPlan, baselineRows,
  missingTemplateColumns, dateColumns, isOpenablePermalink
};
