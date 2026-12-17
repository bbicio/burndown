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

// What the list can be grouped by; the page remembers the choice.
export const GROUP_BY_FIELDS = Object.freeze(['department', 'family', 'team']);
export const GROUP_BY_LABELS = Object.freeze({ department: 'Department', family: 'Family', team: 'Team' });

// A stored choice → a valid one; anything else is the default.
export function readGroupBy(value) {
  return GROUP_BY_FIELDS.includes(value) ? value : 'department';
}

const NOT_SET = 'Not set';
const emptySeniority = s => s === '' || s == null;

// Groups of the roles by `field`, same value whatever case and outer spaces (the first spelling is the name),
// sorted by name with "Not set" last. Inside a group: seniority descending (none last), then label.
export function groupRoles(roles, field = 'team') {
  const value = r => {
    if (field !== 'team') return String(r?.[field] ?? '').trim();
    const t = extractTeam(r?.code);
    return t === '—' ? '' : t;
  };
  const byKey = new Map();
  for (const r of roles || []) {
    const v = value(r), k = key(v);
    if (!byKey.has(k)) byKey.set(k, { key: k, name: v || NOT_SET, notSet: !v, roles: [] });
    byKey.get(k).roles.push(r);
  }
  const groups = [...byKey.values()].sort((a, b) => (a.notSet - b.notSet) || a.name.localeCompare(b.name));
  for (const g of groups) {
    g.roles.sort((a, b) => {
      const ea = emptySeniority(a.seniority), eb = emptySeniority(b.seniority);
      if (ea !== eb) return ea ? 1 : -1;
      if (!ea && Number(a.seniority) !== Number(b.seniority)) return Number(b.seniority) - Number(a.seniority);
      return String(a.label).localeCompare(String(b.label));
    });
    g.missing = g.roles.filter(r => isMissingRate(r.rate)).length;
  }
  return groups;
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

// Where the info popover goes: below the button, left-aligned, kept `margin` inside the viewport; above the
// button when there is no room below. Fitting on neither side, it takes the side with more room and is pushed
// back inside the viewport. anchor: the button's rect, pop: the popover's size.
export function infoPopPosition(anchor, pop, viewport, margin = 8) {
  const left = Math.max(margin, Math.min(anchor.left, viewport.width - pop.width - margin));
  const below = anchor.bottom + margin, above = anchor.top - margin - pop.height;
  const fitsBelow = below + pop.height <= viewport.height - margin;
  const fitsAbove = above >= margin;
  const useAbove = !fitsBelow && (fitsAbove || anchor.top > viewport.height - anchor.bottom);
  const top = useAbove ? above : below;
  return { top: Math.max(margin, Math.min(top, viewport.height - pop.height - margin)), left, above: useAbove };
}

// The info popovers of the attribute headers and panel labels.
export const ATTRIBUTE_INFO_FIELDS = Object.freeze(['department', 'discipline', 'family', 'seniority']);
export const ATTRIBUTE_LABELS = Object.freeze({ department: 'Department', discipline: 'Discipline', family: 'Family', seniority: 'Seniority' });

export function attributeInfo(field, { below, above } = {}) {
  switch (field) {
    case 'department': return 'The part of the agency the role belongs to. The Team assistant can look for people of a department.';
    case 'discipline': return 'The craft of the role. A discipline belongs to one family: picking one already in use fills in its family, and giving it another family moves its other roles too.';
    case 'family': return 'Roles that can stand in for one another. The Team assistant proposes alternatives only from the same family; a role without a family gets none.';
    case 'seniority': return `From 1 (most junior) to 9 (most senior). The Team assistant proposes as alternatives roles of the same family from ${below} levels below to ${above} above the required one; a role without a seniority gets none. Set the window in Team assistant alternatives below.`;
    default: return '';
  }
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
    GROUP_BY_FIELDS, GROUP_BY_LABELS, readGroupBy, ATTRIBUTE_INFO_FIELDS, ATTRIBUTE_LABELS, attributeInfo, infoPopPosition,
  });
}
