'use strict';
// Read-only planning questions for the Team assistant (spec 2026-12-17-team-assistant-planning-questions §3).
// Pure: every number comes from computePlanningModel on getPlanningData()'s data, called with the same
// arguments planning.html would use for that view and period (pulse off, no team filter).
// ctx (QuestionContext): { data, people: [{ id, name, status, roleCode, roleLabel, department, family }],
//                          roles: [{ code, label, department, family }], matchCtx }.
// Every tool returns a serialisable object and never throws for an input of the LLM.
const { computePlanningModel } = require('./planning-compute');
const { getCalendarWeeks, isoDate, mondayOnOrBefore, addDays, dateKey } = require('./planning-calendar');
const { loadByResource, availabilityForWindow, WEEKLY_TARGET_HOURS } = require('./team-load');
const { normalizeName, matchOwner } = require('./match-resource');
const { PLACEHOLDER } = require('./planning-model');

const DEFAULT_DAYS = 28;
const MAX_PERIOD_WEEKS = 26;
const WEEK_GRAIN_MAX = 8;
const MAX_CANDIDATES = 10;
const PERSON_PROJECTS = 5;
const PERSON_TASKS = 5;
const OVERVIEW_LIMIT = { def: 10, max: 30 };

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

// ── By Owner ────────────────────────────────────────────────────────────────────────────────

function ownerModel(ctx, period, asOf) {
  return computePlanningModel(ctx.data, null, {
    view: 'owner', projectIds: [...ctx.data.projects.keys()], teams: [],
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
    if (m.kind === 'alias' || m.kind === 'matched') continue;
    unlinkedHours += sumWeekly(om.weekTotals);
  }

  return {
    basis: basisOf('By Owner', period, asOf),
    rows: rows.slice(0, limit),
    morePeople: Math.max(0, rows.length - limit),
    totals: { people: rows.length, overloaded: rows.filter(r => r.overloadedWeeks > 0).length, unlinkedHours: r1(unlinkedHours) },
  };
}

module.exports = {
  resolvePeriod, resolvePerson, resolveProject, personLoad, loadOverview,
  // shared with the other tools of this module
  periodBuckets, valuesOf, unknownValues, basisOf, r1, invalid, lc,
};
