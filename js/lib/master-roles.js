// js/lib/master-roles.js
// Pure helpers of master-roles.html ("Roles & rates"): team of a code, list filter and groups, rate
// columns, € fallback of a missing currency rate, Team + Role code over the single `code` field. Loaded as
// an ES module (<script type="module" src="js/lib/master-roles.js?v=N">) and bridged onto `window`.
import { resolveRoleRate } from './costgrid-calc.js?v=16';

const SEP = ' - ';

// Prefix before the first " - "; else the first token. Resource Planning filters use the same rule.
export function extractTeam(code) {
  if (!code) return '—';
  const idx = code.indexOf(SEP);
  return idx > 0 ? code.slice(0, idx).trim() : (code.split(/[\s_-]/)[0] || '—');
}

// The list shows 0 and null alike as "No rate"; 0 stays saveable.
export function isMissingRate(rate) {
  return rate == null || Number(rate) === 0;
}

export function rateColumns(currencies) {
  const list = currencies || [];
  const eur = list.find(c => c.code === 'EUR') || { code: 'EUR' };
  return [eur, ...list.filter(c => c.code !== 'EUR' && c.active)];
}

export function filterRoles(roles, { query = '', missingOnly = false } = {}) {
  const q = String(query ?? '').trim().toLowerCase();
  return (roles || []).filter(r =>
    (!q || String(r.label).toLowerCase().includes(q) || String(r.code).toLowerCase().includes(q))
    && (!missingOnly || isMissingRate(r.rate)));
}

export function groupRoles(roles) {
  const byTeam = new Map();
  for (const r of roles || []) {
    const t = extractTeam(r.code);
    if (!byTeam.has(t)) byTeam.set(t, []);
    byTeam.get(t).push(r);
  }
  return [...byTeam.keys()].sort((a, b) => a.localeCompare(b)).map(team => {
    const list = byTeam.get(team).sort((a, b) => String(a.label).localeCompare(String(b.label)));
    return { team, roles: list, missing: list.filter(r => isMissingRate(r.rate)).length };
  });
}

// What a proposal in `currency` would use for a role with no override: € rate × current rate.
export function fallbackRate(role, currency) {
  const rate = Number(currency?.current_rate);
  if (isMissingRate(role?.rate) || !(rate > 0)) return null;
  return resolveRoleRate({ roleId: role.id, globalRate: Number(role.rate), currency: currency.code, currencyRate: rate }).effectiveRate;
}

export function splitCode(code) {
  const c = String(code ?? '');
  const idx = c.indexOf(SEP);
  if (idx > 0) return { team: extractTeam(c), role: c.slice(idx + SEP.length).trim() };
  return { team: '', role: c.trim() };
}

export function joinCode(team, role) {
  const t = String(team ?? '').trim();
  const r = String(role ?? '').trim();
  return t ? t + SEP + r : r;
}

export function teamOptions(roles) {
  const teams = new Set((roles || []).filter(r => String(r.code ?? '').includes(SEP)).map(r => extractTeam(r.code)));
  return [...teams].sort((a, b) => a.localeCompare(b));
}

// ── Role attributes: department, discipline, family, seniority, description ──
// Texts are the same value whatever their case and outer spaces, as on the server.
const key = s => String(s ?? '').trim().toLowerCase();

// The values of `field` in use over the roles, once each, sorted (the first spelling met is kept).
export function valueOptions(roles, field) {
  const byKey = new Map();
  for (const r of roles || []) {
    const v = String(r?.[field] ?? '').trim();
    if (v && !byKey.has(key(v))) byKey.set(key(v), v);
  }
  return [...byKey.values()].sort((a, b) => a.localeCompare(b));
}

// The family of a discipline already in use, or null.
export function familyForDiscipline(roles, discipline) {
  const d = key(discipline);
  if (!d) return null;
  const found = (roles || []).find(r => key(r?.discipline) === d && key(r?.family));
  return found ? String(found.family).trim() : null;
}

// How many other roles of the discipline the save moves to `family` (api/src/lib/role-attributes.js rolesToMove).
export function disciplineMoveCount(roles, roleId, discipline, family) {
  const d = key(discipline), f = key(family);
  if (!d || !f) return 0;
  return (roles || []).filter(r => r && r.id !== roleId && key(r.discipline) === d && key(r.family) !== f).length;
}

// The family to fill in when the Discipline field settles on `discipline`: only when it differs from the
// discipline of the last fill (`filledFor`, compared without case), so a family typed on purpose is not overwritten
// by leaving an unchanged discipline. The role itself does not count. → the family, or null to leave it.
export function familyToFill(roles, roleId, discipline, filledFor) {
  if (key(discipline) === key(filledFor)) return null;
  return familyForDiscipline((roles || []).filter(r => r && r.id !== roleId), discipline);
}

// The move confirmation.
export function moveMessage(count, family) {
  return `${count} other ${count === 1 ? 'role' : 'roles'} with this discipline will move to the ${family} family`;
}

// The server's limits (normalizeRoleAttributes), in the panel's words. seniority: '' / null or 1-9.
export function roleAttributesError(form) {
  const f = form || {};
  for (const [field, label, max] of [['department', 'Department', 100], ['discipline', 'Discipline', 100], ['family', 'Family', 100], ['description', 'Description', 2000]]) {
    if (String(f[field] ?? '').trim().length > max) return `${label} must be at most ${max} characters.`;
  }
  const s = f.seniority;
  if (s !== '' && s != null) {
    const n = Number(s);
    if (!Number.isInteger(n) || n < 1 || n > 9) return 'Seniority must be a whole number from 1 to 9.';
  }
  return null;
}

if (typeof window !== 'undefined') {
  Object.assign(window, {
    extractTeam, isMissingRate, rateColumns, filterRoles, groupRoles, fallbackRate, splitCode, joinCode, teamOptions,
    valueOptions, familyForDiscipline, disciplineMoveCount, roleAttributesError, familyToFill, moveMessage,
  });
}
