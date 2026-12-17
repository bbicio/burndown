'use strict';
// The three team tables (best / alternative / available) and the per-row rationale
// (spec 2026-09-29-planning-team-assistant §7, §11). Pure: everything it needs is passed in.
const { getCalendarWeeks, dateKey } = require('./planning-calendar');
const { availabilityForWindow, currentLoad } = require('./team-load');
const { proposeTeam } = require('./team-proposal');
const { scoreResource, matchedTagHours, MIN_ALT_SCORE, LOW_SCORE } = require('./team-scoring');
const { normalizeName } = require('./match-resource');
const { slugify } = require('./slugify');
const { alternativeAllowed, seniorityDistance, DEFAULT_SENIORITY_WINDOW } = require('./role-attributes');

const lc = s => String(s || '').trim().toLowerCase();
const round1 = n => Math.round(n * 10) / 10;
const nameOf = r => `${r.firstName} ${r.lastName}`.trim();
const byName = (a, b) => a.name.localeCompare(b.name);

function rationale(row) {
  const parts = [];
  // roleHours are the hours of the REQUIRED role (an alternative's own job title is another one).
  if (row.roleHours > 0) parts.push(`${Math.round(row.roleHours)} h as ${row.requiredRoleLabel || row.roleLabel || row.roleCode}`);
  if (row.hoursOnProject > 0) parts.push(`${Math.round(row.hoursOnProject)} h already on this project`);
  for (const f of row.flags || []) parts.push(f);
  if (row.tags && row.tags.length) parts.push(`tags: ${row.tags.slice(0, 3).map(t => `${t.value} (${Math.round(t.hours)} h)`).join(', ')}`);
  if (row.projects && row.projects.length) parts.push(`similar projects: ${row.projects.slice(0, 3).map(p => `${p.name} (${Math.round(p.hours)} h)`).join(', ')}`);
  for (const t of (row.topics || []).slice(0, 3)) {
    parts.push(`topic '${t.name}' (${t.kind === 'direct' ? `direct, ${Math.round(t.hours)} h` : 'context'})`);
  }
  parts.push(row.freeAvg == null ? 'availability not computable' : `${Math.round(row.freeAvg)} h/week free`);
  return parts.join('; ');
}

// Shared by rankTeam and explainResource so both always score and filter the same way.
function scoringTags(requirement, params) {
  const preferTags = ((params && params.preferTags) || []).map(t => ({ list: t.list, label: t.value }));
  const all = [...requirement.tags.map(t => ({ slug: t.slug, list: t.listName, itemId: t.itemId, label: t.label })), ...preferTags];
  // A preferred value the project already carries must not weigh twice: de-duplicate by dimension and value.
  const seen = new Set();
  return all.filter(t => {
    const key = `${slugify(t.slug || t.list)}|${lc(t.label)}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}
// infoOf(code) → the role attributes of a job title; departments/families narrow the pool to those job titles.
function poolPredicate(params, excludedIds, infoOf) {
  const mustHave = ((params && params.requireTags) || []).map(t => ({ list: t.list, label: t.value }));
  const setOf = list => (list && list.length ? new Set(list.map(lc)) : null);
  return { mustHave, excludedIds: excludedIds || new Set(), infoOf: infoOf || (() => ({})),
    departments: setOf(params && params.departments), families: setOf(params && params.families) };
}
// null when the resource is in the pool, otherwise the reason it is not.
function poolReason(r, { mustHave, excludedIds, infoOf, departments, families }) {
  if (r.status !== 'active') return 'inactive';
  if (excludedIds.has(r.id)) return 'excluded';
  if (departments && !departments.has(lc(infoOf(r.roleCode).department))) return 'not in the requested departments';
  if (families && !families.has(lc(infoOf(r.roleCode).family))) return 'not in the requested families';
  if (!mustHave.every(t => r.profile && matchedTagHours(r.profile, t) > 0)) return 'does not match requireTags';
  return null;
}

// roleInfo: Map lower-case code → { label, department, discipline, family, seniority } (from roles).
// Codes are compared case-insensitively everywhere else, so the entry is found by the code or its lower case;
// a code without an entry, or without a label, is its own label.
const NO_FAMILY_NOTE = 'This role has no family or seniority in Master Data: no alternatives are proposed.';
const infoFor = roleInfo => code => (roleInfo && (roleInfo.get(lc(code)) || roleInfo.get(code))) || {};
const labelFor = roleInfo => { const infoOf = infoFor(roleInfo); return code => infoOf(code).label || code; };
const attributesOf = i => ({ department: i.department || null, discipline: i.discipline || null, family: i.family || null });

function rankTeam({ requirement, resources, loads, asOf, params, excludedIds, projectHours, roleInfo, seniorityWindow = DEFAULT_SENIORITY_WINDOW }) {
  const topN = params.topN || 3;
  const infoOf = infoFor(roleInfo);
  const labelOf = labelFor(roleInfo);
  const wantRoles = params.roles ? new Set(params.roles.map(lc)) : null;
  const roles = requirement.roles.filter(r => !wantRoles || wantRoles.has(lc(r.code)));
  const reqTags = scoringTags(requirement, params);
  const inPool = poolPredicate(params, excludedIds, infoOf);
  const pool = resources.filter(r => !poolReason(r, inPool));

  const out = { best: [], alternative: [], available: [] };
  const proposalRoles = [];
  for (const role of roles) {
    const weeks = role.window ? getCalendarWeeks(role.window.from, role.window.to, asOf) : [];
    const futureWeeks = weeks.filter(w => !w.isPast).length;
    const neededPerWeek = futureWeeks ? role.neededHours / futureWeeks : 0;

    const makeRow = (r, sc, rankValue) => {
      const av = availabilityForWindow(loads.get(r.id), weeks);
      const flags = [];
      const hoursOnProject = projectHours.get(r.id) || 0;
      if (sc.noProfile) flags.push('no actuals matched');
      else if (lc(r.roleCode) === lc(role.code) && sc.score < LOW_SCORE) {
        flags.push(hoursOnProject > 0 ? 'experience only on this project' : 'no relevant experience');
      }
      if (sc.evidence.topicProvenanceMissing) flags.push('topic provenance not available, recalculate profiles');
      const row = {
        resourceId: r.id, name: nameOf(r), roleCode: r.roleCode, roleLabel: labelOf(r.roleCode), ...attributesOf(infoOf(r.roleCode)),
        requiredRoleLabel: labelOf(role.code), score: sc.score, rank: rankValue == null ? sc.score : rankValue,
        roleHours: sc.evidence.roleHours, tags: sc.evidence.tags, projects: sc.evidence.projects, tasks: sc.evidence.tasks,
        topics: sc.evidence.topics, freeAvg: av ? av.freeAvg : null, freeMin: av ? av.freeMin : null,
        currentLoad: currentLoad(loads.get(r.id), asOf), hoursOnProject, flags,
      };
      row.rationale = rationale(row);
      return { row, av };
    };

    const same = pool.filter(r => lc(r.roleCode) === lc(role.code));
    const other = pool.filter(r => lc(r.roleCode) !== lc(role.code));

    // 1. best: same role, with the role component
    const sameScored = same.map(r => ({ r, sc: scoreResource(r.profile, role, reqTags, { includeRole: true }) }));
    const bestRows = sameScored.map(x => makeRow(x.r, x.sc).row).sort((a, b) => b.score - a.score || byName(a, b)).slice(0, topN);
    out.best.push({ role: role.code, roleLabel: labelOf(role.code), rows: bestRows,
      note: same.length ? null : 'No active resource has this role.' });

    // 2. alternative: other roles of the same family and a near seniority, role component excluded
    const required = infoOf(role.code);
    // The nearer seniority first; a job title of unknown seniority is the farthest.
    const dist = row => seniorityDistance(infoOf(row.roleCode), required, lc(row.roleCode) === lc(role.code));
    const bySeniority = (a, b) => dist(a) - dist(b);
    const requiredKnown = alternativeAllowed(required, required) === null;
    const altScored = other.filter(r => r.profile && alternativeAllowed(infoOf(r.roleCode), required, seniorityWindow) === null)
      .map(r => ({ r, sc: scoreResource(r.profile, role, reqTags, { includeRole: false }) }))
      .filter(x => x.sc.score >= MIN_ALT_SCORE);
    const altRows = params.includeAlternatives === false ? []
      : altScored.map(x => makeRow(x.r, x.sc).row).sort((a, b) => b.score - a.score || bySeniority(a, b) || byName(a, b)).slice(0, topN);
    let altNote = null;
    if (params.includeAlternatives === false) altNote = 'Alternatives are switched off.';
    else if (!requiredKnown) altNote = NO_FAMILY_NOTE;
    else if (!altRows.length) altNote = 'No alternative with relevant experience.';
    out.alternative.push({ role: role.code, roleLabel: labelOf(role.code), rows: altRows, note: altNote });

    // 3. available: same-role (with a profile) ∪ qualifying alternatives, ordered by score × availability factor
    const candidates = [...sameScored.filter(x => !x.sc.noProfile), ...(params.includeAlternatives === false ? [] : altScored)];
    const tableOf = new Map(sameScored.map(x => [x.r.id, 'best']));
    let availRows = candidates.map(x => {
      const av = availabilityForWindow(loads.get(x.r.id), weeks);
      const factor = neededPerWeek <= 0.01 || !av ? 1 : Math.min(1, av.freeAvg / neededPerWeek);
      return makeRow(x.r, x.sc, round1(x.sc.score * factor)).row;
    });
    if (typeof params.minFreeHoursPerWeek === 'number') {
      availRows = availRows.filter(r => r.freeAvg != null && r.freeAvg >= params.minFreeHoursPerWeek);
    }
    // The joint proposal draws on the same candidates as Available (filters included), without the topN cut.
    proposalRoles.push({
      code: role.code, label: labelOf(role.code), neededHours: role.neededHours,
      window: role.window ? { from: dateKey(role.window.from), to: dateKey(role.window.to) } : null,
      weeks: weeks.filter(w => !w.isPast).map(w => w.key),
      candidates: availRows.map(r => ({ resourceId: r.resourceId, name: r.name, roleCode: r.roleCode, roleLabel: r.roleLabel,
        score: r.score, table: tableOf.get(r.resourceId) || 'alternative', rationale: r.rationale })),
    });
    availRows.sort((a, b) => b.rank - a.rank || (b.freeAvg ?? -1) - (a.freeAvg ?? -1) || bySeniority(a, b) || byName(a, b));
    out.available.push({ role: role.code, roleLabel: labelOf(role.code), rows: availRows.slice(0, topN),
      note: availRows.length ? null : 'Nobody matches these constraints.' });
  }
  out.proposed = proposeTeam({ roles: proposalRoles, loads });
  return out;
}

// Why is X (not) among the best for a role? Returns ONE score — the one of the table X is in for that role
// (usedInTable 'best' | 'alternative', or null with the reason) — its breakdown, and availability.
// The tables are recomputed for that role alone, so the answer always agrees with what rankTeam shows.
function explainResource({ requirement, resources, loads, asOf, params, projectHours, name, roleCode, excludedIds = new Set(), roleInfo, seniorityWindow = DEFAULT_SENIORITY_WINDOW }) {
  params = params || {};
  const role = requirement.roles.find(r => lc(r.code) === lc(roleCode));
  if (!role) return { error: `Role "${roleCode}" is not required by this project` };
  const key = normalizeName(name);
  const found = resources.filter(r => normalizeName(nameOf(r)) === key);
  if (found.length === 0) return { error: `No resource named "${name}"` };
  if (found.length > 1) return { error: `"${name}" matches more than one resource` };
  const r = found[0];
  const reqTags = scoringTags(requirement, params);
  const inPool = poolPredicate(params, excludedIds, infoFor(roleInfo));
  const notInPool = poolReason(r, inPool);
  const sc =scoreResource(r.profile, role, reqTags, { includeRole: true });
  const alt = scoreResource(r.profile, role, reqTags, { includeRole: false });
  const weeks = role.window ? getCalendarWeeks(role.window.from, role.window.to, asOf) : [];
  const av = availabilityForWindow(loads.get(r.id), weeks);
  const sameRole = lc(r.roleCode) === lc(role.code);

  const infoOf = infoFor(roleInfo);
  const labelOf = labelFor(roleInfo);
  const tables = rankTeam({ requirement: { ...requirement, roles: [role] }, resources, loads, asOf,
    params: { ...params, roles: undefined, topN: Infinity }, excludedIds, projectHours, roleInfo, seniorityWindow });
  const inTable = t => (tables[t][0] ? tables[t][0].rows.find(x => x.resourceId === r.id) : null);
  const usedInTable = inTable('best') ? 'best' : inTable('alternative') ? 'alternative' : null;
  let reason;
  if (!usedInTable) {
    const notAllowed = sameRole ? null : alternativeAllowed(infoOf(r.roleCode), infoOf(role.code), seniorityWindow);
    if (notInPool) reason = notInPool;
    else if (!r.profile) reason = 'no actuals matched';
    else if (params.includeAlternatives === false) reason = 'alternatives are switched off';
    else if (notAllowed) reason = notAllowed;
    else reason = 'below the alternative threshold';
  }
  const used = sameRole ? sc : alt;
  const availableRow = inTable('available');
  return {
    name: nameOf(r), role: role.code, roleLabel: labelOf(role.code), status: r.status,
    resourceRole: { code: r.roleCode, label: labelOf(r.roleCode), ...attributesOf(infoOf(r.roleCode)) },
    usedInTable, ...(reason ? { reason } : {}),
    score: used.score, noProfile: sc.noProfile,
    availableRank: availableRow ? availableRow.rank : null,
    positionInBest: usedInTable === 'best' ? tables.best[0].rows.findIndex(x => x.resourceId === r.id) + 1 : null,
    ...(notInPool ? { notInPool } : {}),
    components: Object.entries(used.components).map(([component, c]) => ({ component, weight: c.weight, value: Math.round(c.value * 1000) / 1000 })),
    evidence: used.evidence,
    minAlternativeScore: MIN_ALT_SCORE, seniorityWindow: { ...seniorityWindow }, lowScoreThreshold: LOW_SCORE,
    freeAvg: av ? av.freeAvg : null, freeMin: av ? av.freeMin : null,
    currentLoad: currentLoad(loads.get(r.id), asOf), hoursOnProject: projectHours.get(r.id) || 0,
  };
}

module.exports = { rationale, rankTeam, explainResource };
