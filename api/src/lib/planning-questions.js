'use strict';
// Read-only planning questions for the Team assistant (spec 2026-12-17-team-assistant-planning-questions §3).
// Pure: every number comes from computePlanningModel on getPlanningData()'s data, called with the same
// arguments planning.html would use for that view and period (pulse off, no team filter).
// ctx (QuestionContext): { data, people: [{ id, name, status, roleCode, roleLabel, department, family }],
//                          roles: [{ code, label, department, family }], matchCtx }.
// Every tool returns a serialisable object and never throws for an input of the LLM.
const { computePlanningModel } = require('./planning-compute');
const { getCalendarWeeks, isoDate, mondayOnOrBefore, addDays, dateKey, parseTaskDate } = require('./planning-calendar');
const { loadByResource, availabilityForWindow, capWindow, WEEKLY_TARGET_HOURS, MAX_WINDOW_WEEKS } = require('./team-load');
const { normalizeName, matchOwner } = require('./match-resource');
const { PLACEHOLDER } = require('./planning-model');

const DEFAULT_DAYS = 28;
const MAX_PERIOD_WEEKS = 26;
const WEEK_GRAIN_MAX = 8;
const MAX_CANDIDATES = 10;
const PERSON_PROJECTS = 5;
const PERSON_TASKS = 5;
const OVERVIEW_LIMIT = { def: 10, max: 30 };
const PROJECT_TASKS = 15;
const MAX_ROLES = 20;
const ROLE_PROJECTS = 5;

const lc = s => String(s == null ? '' : s).trim().toLowerCase();
const r1 = x => Math.round((x + Number.EPSILON) * 10) / 10;
const invalid = fields => ({ error: 'Invalid parameters', fields });

function basisOf(view, period, asOf) {
  return { view, from: period.from, to: period.to, asOf, capacity: WEEKLY_TARGET_HOURS };
}

// ── Period ──────────────────────────────────────────────────────────────────────────────────

// { from?, to? } (YYYY-MM-DD) + asOf (YYYY-MM-DD) → { from, to, weeks, grain } | { error, fields }.
function resolvePeriod(input, asOf) {
  const { from: fromIn, to: toIn } = input || {};
  const asOfDate = isoDate(asOf);
  const fields = {};
  const given = (v, k) => {
    if (v == null || v === '') return null;
    const d = typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) ? isoDate(v) : null;
    if (!d) fields[k] = 'must be a YYYY-MM-DD date';
    return d;
  };
  let from = given(fromIn, 'from');
  let to = given(toIn, 'to');
  if (Object.keys(fields).length) return invalid(fields);
  if (!from && !to) from = mondayOnOrBefore(asOfDate);
  if (!to) to = addDays(from, DEFAULT_DAYS - 1);
  if (!from) from = addDays(to, -(DEFAULT_DAYS - 1));
  if (from > to) return invalid({ from: 'must not be after to' });
  if ((to - from) / 86400000 + 1 > MAX_PERIOD_WEEKS * 7) return invalid({ to: `the period is at most ${MAX_PERIOD_WEEKS} weeks` });
  const weeks = getCalendarWeeks(from, to, asOfDate);
  return { from: dateKey(from), to: dateKey(to), weeks, grain: weeks.length <= WEEK_GRAIN_MAX ? 'week' : 'month' };
}

// weeks → [{ label, weeks: [week] }]: one per week, or one per calendar month of the week start.
function periodBuckets(period) {
  if (period.grain === 'week') return period.weeks.map(w => ({ label: w.key, weeks: [w] }));
  const byMonth = new Map();
  for (const w of period.weeks) {
    const label = w.key.slice(0, 7);
    if (!byMonth.has(label)) byMonth.set(label, { label, weeks: [] });
    byMonth.get(label).weeks.push(w);
  }
  return [...byMonth.values()];
}

// ── Name resolution ─────────────────────────────────────────────────────────────────────────

// Every token of the text is contained in the normalised name.
function containsText(name, text) {
  const n = normalizeName(name);
  return normalizeName(text).split(' ').every(t => n.includes(t));
}

const personCandidates = list => ({ candidates: list.slice(0, MAX_CANDIDATES).map(p => ({ name: p.name, roleLabel: p.roleLabel || null })) });
const withInactive = p => ({ person: p.status === 'active' ? p : { ...p, inactive: true } });

// Full normalised name, then alias, then unique part among ACTIVE people.
function resolvePerson(text, people, matchCtx) {
  const key = normalizeName(text);
  if (!key) return { error: 'not-found' };
  const exact = people.filter(p => normalizeName(p.name) === key);
  const exactActive = exact.filter(p => p.status === 'active');
  const pool = exactActive.length ? exactActive : exact;
  if (pool.length === 1) return withInactive(pool[0]);
  if (pool.length > 1) return personCandidates(pool);
  const aliasId = matchCtx && matchCtx.aliasByKey && matchCtx.aliasByKey.get(key);
  if (aliasId) {
    const p = people.find(x => x.id === aliasId);
    if (p) return withInactive(p);
  }
  const partial = people.filter(p => p.status === 'active' && containsText(p.name, text));
  if (partial.length === 1) return { person: partial[0] };
  if (partial.length > 1) return personCandidates(partial);
  return { error: 'not-found' };
}

const projectCandidates = list => ({ candidates: list.slice(0, MAX_CANDIDATES).map(p => ({ code: p.code || null, name: p.name || null })) });

// Code (ignoring case), then normalised name, then unique part of the name.
function resolveProject(text, projects) {
  const key = normalizeName(text);
  if (!key) return { error: 'not-found' };
  for (const match of [p => p.code && lc(p.code) === lc(text), p => normalizeName(p.name) === key, p => containsText(p.name, text)]) {
    const found = projects.filter(match);
    if (found.length === 1) return { project: found[0] };
    if (found.length > 1) return projectCandidates(found);
  }
  return { error: 'not-found' };
}

// The projects planning.html shows (its eligibleProjects): not Canceled, not Completed.
const openProjectIds = ctx => [...ctx.data.projects.values()]
  .filter(p => p.pipeline !== 'Canceled' && p.status !== 'Completed').map(p => p.id);

// ── By Owner ────────────────────────────────────────────────────────────────────────────────

function ownerModel(ctx, period, asOf) {
  return computePlanningModel(ctx.data, null, {
    view: 'owner', projectIds: openProjectIds(ctx), teams: [],
    from: isoDate(period.from), to: isoDate(period.to), asOf: isoDate(asOf), pulse: false,
  });
}

const weekHours = (load, w) => (load && load.weeks[w.key] && load.weeks[w.key].hours) || 0;
const sumWeekly = obj => Object.values(obj || {}).reduce((s, w) => s + w.hours, 0);

function personLoad(ctx, input, { asOf }) {
  const person = input && input.person;
  if (typeof person !== 'string' || !person.trim()) return invalid({ person: 'is required' });
  const period = resolvePeriod(input, asOf);
  if (period.error) return period;
  const found = resolvePerson(person, ctx.people, ctx.matchCtx);
  if (!found.person) return found;
  const p = found.person;

  const model = ownerModel(ctx, period, asOf);
  const load = loadByResource(model.ownerMap, ctx.matchCtx).get(p.id);
  const periods = periodBuckets(period).map(b => {
    const hours = b.weeks.reduce((s, w) => s + weekHours(load, w), 0);
    const future = b.weeks.filter(w => !w.isPast);
    const free = future.length ? future.reduce((s, w) => s + Math.max(0, WEEKLY_TARGET_HOURS - weekHours(load, w)), 0) : null;
    return { label: b.label, hours: r1(hours), free: free == null ? null : r1(free), over: b.weeks.some(w => weekHours(load, w) > WEEKLY_TARGET_HOURS) };
  });
  const overloadedWeeks = period.weeks.filter(w => weekHours(load, w) > WEEKLY_TARGET_HOURS).map(w => ({ label: w.key, hours: r1(weekHours(load, w)) }));

  // The owner names of this person (several names may resolve to one resource) → per project and task.
  const byProject = new Map();
  for (const [name, om] of Object.entries(model.ownerMap)) {
    const m = matchOwner(name, ctx.matchCtx);
    if ((m.kind !== 'alias' && m.kind !== 'matched') || m.resourceId !== p.id) continue;
    for (const [pid, pm] of Object.entries(om.projects)) {
      const proj = ctx.data.projects.get(pid) || {};
      const acc = byProject.get(pid) || { code: proj.code || null, name: pm.name, hours: 0, tasks: new Map() };
      acc.hours += sumWeekly(pm.weekTotals);
      for (const [task, tm] of Object.entries(pm.tasks)) acc.tasks.set(task, (acc.tasks.get(task) || 0) + sumWeekly(tm.weekData));
      byProject.set(pid, acc);
    }
  }
  const projects = [...byProject.values()].filter(x => r1(x.hours) > 0).sort((a, b) => b.hours - a.hours);
  return {
    person: { name: p.name, roleLabel: p.roleLabel || null, department: p.department || null, family: p.family || null, ...(p.inactive ? { inactive: true } : {}) },
    basis: basisOf('By Owner', period, asOf),
    periods, overloadedWeeks,
    projects: projects.slice(0, PERSON_PROJECTS).map(x => ({
      code: x.code, name: x.name, hours: r1(x.hours),
      tasks: [...x.tasks.entries()].filter(([, h]) => r1(h) > 0).sort((a, b) => b[1] - a[1]).slice(0, PERSON_TASKS).map(([task, h]) => ({ task, hours: r1(h) })),
    })),
    moreProjects: Math.max(0, projects.length - PERSON_PROJECTS),
  };
}

// The non-empty values of one role attribute, once each without regard to case, sorted.
function valuesOf(roles, field) {
  const byKey = new Map();
  for (const r of roles || []) {
    const v = typeof r[field] === 'string' ? r[field].trim() : '';
    if (v && !byKey.has(lc(v))) byKey.set(lc(v), v);
  }
  return [...byKey.values()].sort((a, b) => a.localeCompare(b));
}

// A list param checked against the values in use → error text listing the valid values, or null.
function unknownValues(list, valid, what) {
  const known = new Set(valid.map(lc));
  const unknown = list.filter(v => !known.has(lc(v)));
  return unknown.length ? `Unknown ${what} ${unknown.map(v => `"${v}"`).join(', ')}. Valid values: ${valid.join(', ') || 'none'}` : null;
}

function stringList(v) {
  if (v == null) return [];
  return Array.isArray(v) && v.every(x => typeof x === 'string') ? v : null;
}

function loadOverview(ctx, input, { asOf }) {
  const inp = input || {};
  const fields = {};
  const filters = {};
  for (const [key, field, what] of [['departments', 'department', 'department'], ['families', 'family', 'family']]) {
    const list = stringList(inp[key]);
    if (!list) { fields[key] = 'must be a list of strings'; continue; }
    const bad = unknownValues(list, valuesOf(ctx.roles, field), what);
    if (bad) fields[key] = bad;
    filters[field] = new Set(list.map(lc));
  }
  const sort = inp.sort == null ? 'busiest' : inp.sort;
  if (sort !== 'busiest' && sort !== 'freest') fields.sort = "must be 'busiest' or 'freest'";
  const limit = inp.limit == null ? OVERVIEW_LIMIT.def : inp.limit;
  if (!Number.isInteger(limit) || limit < 1 || limit > OVERVIEW_LIMIT.max) fields.limit = `must be an integer from 1 to ${OVERVIEW_LIMIT.max}`;
  if (Object.keys(fields).length) return invalid(fields);
  const period = resolvePeriod(inp, asOf);
  if (period.error) return period;

  const model = ownerModel(ctx, period, asOf);
  const loads = loadByResource(model.ownerMap, ctx.matchCtx);
  const passes = (p, field) => !filters[field] || !filters[field].size || filters[field].has(lc(p[field]));
  const people = ctx.people.filter(p => p.status === 'active' && passes(p, 'department') && passes(p, 'family'));

  const rows = people.map(p => {
    const load = loads.get(p.id);
    const hours = period.weeks.map(w => weekHours(load, w));
    const avail = availabilityForWindow(load, period.weeks);
    return {
      name: p.name, roleLabel: p.roleLabel || null, department: p.department || null,
      avgLoad: r1(hours.reduce((s, h) => s + h, 0) / (hours.length || 1)),
      peakLoad: r1(hours.length ? Math.max(...hours) : 0),
      freeAvg: avail ? r1(avail.freeAvg) : null,
      freeMin: avail ? r1(avail.freeMin) : null,
      overloadedWeeks: hours.filter(h => h > WEEKLY_TARGET_HOURS).length,
    };
  });
  const byName = (a, b) => a.name.localeCompare(b.name);
  rows.sort(sort === 'busiest'
    ? (a, b) => (b.avgLoad - a.avgLoad) || byName(a, b)
    : (a, b) => ((b.freeAvg ?? -1) - (a.freeAvg ?? -1)) || byName(a, b));

  let unlinkedHours = 0;
  for (const [name, om] of Object.entries(model.ownerMap)) {
    if (name === PLACEHOLDER) continue;
    const m = matchOwner(name, ctx.matchCtx);
    if (m.kind === 'alias' || m.kind === 'matched' || m.kind === 'ignored') continue;
    unlinkedHours += sumWeekly(om.weekTotals);
  }

  return {
    basis: basisOf('By Owner', period, asOf),
    rows: rows.slice(0, limit),
    morePeople: Math.max(0, rows.length - limit),
    totals: { people: rows.length, overloaded: rows.filter(r => r.overloadedWeeks > 0).length, unlinkedHours: r1(unlinkedHours) },
  };
}

// ── By Project ──────────────────────────────────────────────────────────────────────────────

// A stored date (project YYYYMM, task YYYYMMDD; CHAR columns may be padded) → ISO, or null.
function isoOf(str, isEnd) {
  const s = typeof str === 'string' ? str.trim() : '';
  return s ? dateKey(parseTaskDate(s, isEnd)) : null;
}

// Earliest start and latest end of the project, the task dates when the project has none.
function projectSpan(project) {
  let start = isoOf(project.startDate, false), end = isoOf(project.endDate, true);
  for (const t of project.tasks || []) {
    const s = isoOf(t.startDate, false), e = isoOf(t.endDate, true);
    if (!project.startDate && s && (!start || s < start)) start = s;
    if (!project.endDate && e && (!end || e > end)) end = e;
  }
  return start && end ? { start, end } : null;
}

function roleLabelOf(code, roles) {
  const r = (roles || []).find(x => lc(x.code) === lc(code));
  return (r && r.label) || code;
}

function projectPlan(ctx, input, { asOf }) {
  const text = input && input.project;
  if (typeof text !== 'string' || !text.trim()) return invalid({ project: 'is required' });
  const found = resolveProject(text, [...ctx.data.projects.values()]);
  if (!found.project) return found;
  const proj = found.project;
  const span = projectSpan(proj);
  if (!span) return { error: 'no-dates' };

  const startD = isoDate(span.start), asOfD = isoDate(asOf);
  // At most 104 weeks (capWindow): starting late enough to reach the project end, never after asOf's Monday.
  const endD = isoDate(span.end);
  const reachRaw = addDays(endD, -(MAX_WINDOW_WEEKS * 7 - 1));
  const reachMonday = mondayOnOrBefore(reachRaw);
  const reachEnd = reachMonday < reachRaw ? addDays(reachMonday, 7) : reachMonday;
  const asOfMonday = mondayOnOrBefore(asOfD);
  const earliest = startD < asOfD ? startD : asOfD;
  const latest = reachEnd < asOfMonday ? reachEnd : asOfMonday;
  const win = capWindow({ from: earliest > latest ? earliest : latest, to: endD });
  const period = { from: dateKey(win.from), to: dateKey(win.to < win.from ? win.from : win.to) };
  const model = computePlanningModel(ctx.data, null, {
    view: 'project', projectIds: [proj.id], teams: [], from: win.from, to: isoDate(period.to), asOf: asOfD, pulse: false,
  });
  const node = model.projects.find(p => p.id === proj.id);
  const tasks = node ? node.tasks : [];
  return {
    project: { code: proj.code || null, name: proj.name || null, status: proj.status || null, pipeline: proj.pipeline || null, start: span.start, end: span.end },
    basis: basisOf('By Project', period, asOf),
    totals: node ? { sold: r1(node.sold), actuals: r1(node.actuals), tbp: r1(node.tbp) } : { sold: 0, actuals: 0, tbp: 0 },
    tasks: tasks.slice(0, PROJECT_TASKS).map(t => ({
      name: t.name, start: isoOf(t.startDate, false), end: isoOf(t.endDate, true),
      sold: r1(t.sold), actuals: r1(t.actuals), tbp: r1(t.tbp),
      roles: t.roles.map(ro => ({
        roleLabel: roleLabelOf(ro.role, ctx.roles), sold: r1(ro.sold), consumed: r1(ro.consumed), tbp: r1(ro.tbp),
        owners: ro.owners.filter(o => !o.isPlaceholder).map(o => ({ name: o.name, actuals: r1(o.actuals), tbp: r1(o.tbp) })),
        unassignedTbp: r1(ro.owners.filter(o => o.isPlaceholder).reduce((s, o) => s + o.tbp, 0)),
      })),
    })),
    moreTasks: Math.max(0, tasks.length - PROJECT_TASKS),
  };
}

// ── By Role + By Project ────────────────────────────────────────────────────────────────────

function roleDemand(ctx, input, { asOf }) {
  const inp = input || {};
  const fields = {};
  const asked = stringList(inp.roles);
  let wanted = null;   // Set of lower-case role codes, or null for every role
  if (!asked) fields.roles = 'must be a list of strings';
  else if (asked.length) {
    const unknown = [];
    wanted = new Set();
    for (const a of asked) {
      const r = (ctx.roles || []).find(x => lc(x.code) === lc(a) || (x.label && lc(x.label) === lc(a)));
      if (r) wanted.add(lc(r.code)); else unknown.push(a);
    }
    if (unknown.length) {
      const valid = (ctx.roles || []).map(r => r.label || r.code).sort((a, b) => a.localeCompare(b));
      fields.roles = `Unknown role ${unknown.map(v => `"${v}"`).join(', ')}. Valid values: ${valid.join(', ') || 'none'}`;
    }
  }
  if (inp.unplannedOnly != null && typeof inp.unplannedOnly !== 'boolean') fields.unplannedOnly = 'must be true or false';
  if (Object.keys(fields).length) return invalid(fields);
  const period = resolvePeriod(inp, asOf);
  if (period.error) return period;

  const call = view => computePlanningModel(ctx.data, null, {
    view, projectIds: openProjectIds(ctx), teams: [],
    from: isoDate(period.from), to: isoDate(period.to), asOf: isoDate(asOf), pulse: false,
  });
  const inPeriod = new Set(period.weeks.map(w => w.key));
  const future = new Set(period.weeks.filter(w => !w.isPast).map(w => w.key));
  const projectByLabel = new Map();
  for (const p of ctx.data.projects.values()) if (!projectByLabel.has(p.name || p.id)) projectByLabel.set(p.name || p.id, p);

  const byRole = new Map();   // lower-case code → { code, hours, unplanned, projects: Map id → { code, name, hours, unplanned } }
  const entry = code => {
    if (!byRole.has(lc(code))) byRole.set(lc(code), { code, hours: 0, unplanned: 0, projects: new Map() });
    return byRole.get(lc(code));
  };
  const projEntry = (role, p) => {
    if (!role.projects.has(p.id)) role.projects.set(p.id, { code: p.code || null, name: p.name || null, hours: 0, unplanned: 0 });
    return role.projects.get(p.id);
  };
  // Hours: the role projection, cell by cell, attributed to projects through the cell breakdown.
  for (const row of call('role').roles) {
    const e = entry(row.role);
    for (const [key, cell] of Object.entries(row.cells)) {
      if (!inPeriod.has(key)) continue;
      e.hours += cell.hours;
      for (const b of cell.breakdown) {
        const p = projectByLabel.get(b.project);
        if (p) projEntry(e, p).hours += b.hours;
      }
    }
  }
  // Unplanned: the future '—' share of each (task, role) of the project projection.
  for (const pn of call('project').projects) {
    const p = ctx.data.projects.get(pn.id);
    for (const t of pn.tasks) for (const ro of t.roles) {
      let h = 0;
      for (const [key, d] of Object.entries(ro.weekData)) if (future.has(key)) h += d.byOwner[PLACEHOLDER] || 0;
      if (h <= 0) continue;
      const e = entry(ro.role);
      e.unplanned += h;
      projEntry(e, p).unplanned += h;
    }
  }
  if (wanted) for (const code of wanted) entry((ctx.roles.find(r => lc(r.code) === code) || {}).code || code);

  let rows = [...byRole.entries()]
    .filter(([key, e]) => (wanted ? wanted.has(key) : r1(e.hours) > 0 || r1(e.unplanned) > 0))
    .map(([, e]) => {
      const projects = [...e.projects.values()].filter(p => r1(p.hours) > 0 || r1(p.unplanned) > 0).sort((a, b) => b.hours - a.hours || b.unplanned - a.unplanned);
      return {
        roleLabel: roleLabelOf(e.code, ctx.roles), hours: r1(e.hours), unplannedHours: r1(e.unplanned),
        projects: projects.slice(0, ROLE_PROJECTS).map(p => ({ code: p.code, name: p.name, hours: r1(p.hours), unplanned: r1(p.unplanned) })),
        moreProjects: Math.max(0, projects.length - ROLE_PROJECTS),
      };
    });
  const byLabel = (a, b) => a.roleLabel.localeCompare(b.roleLabel);
  if (inp.unplannedOnly) rows = rows.filter(r => r.unplannedHours > 0).sort((a, b) => (b.unplannedHours - a.unplannedHours) || byLabel(a, b));
  else rows.sort((a, b) => (b.hours - a.hours) || byLabel(a, b));
  return {
    basis: basisOf('By Role + By Project', period, asOf),
    rows: rows.slice(0, MAX_ROLES),
    moreRoles: Math.max(0, rows.length - MAX_ROLES),
  };
}

module.exports = {
  resolvePeriod, resolvePerson, resolveProject, personLoad, loadOverview, projectPlan, roleDemand, valuesOf,
};
