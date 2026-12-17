'use strict';
// Role attributes (spec 2026-12-16-team-assistant-role-attributes §2): department, discipline, family,
// seniority and description of a role, the move of a whole discipline to a family, and the rule that
// decides whether a job title can stand in for another. Pure.

const TEXT_MAX = 100;
const DESCRIPTION_MAX = 2000;
const TEXT_FIELDS = ['department', 'discipline', 'family'];

// The seniority window of the alternatives (spec 2026-12-17-team-assistant-alternatives-window §1): how
// many levels below and above the required role a job title may sit. Stored in team_assistant_settings.
const DEFAULT_SENIORITY_WINDOW = Object.freeze({ below: 2, above: 1 });
const WINDOW_MAX = 8;

const key = s => (typeof s === 'string' ? s.trim().toLowerCase() : '');

// The attribute keys present in `input`, trimmed, an empty text as null.
// → { value, error }: error is the first invalid field's message, or null.
function normalizeRoleAttributes(input) {
  const src = input && typeof input === 'object' ? input : {};
  const value = {};
  const has = k => Object.prototype.hasOwnProperty.call(src, k);
  for (const field of [...TEXT_FIELDS, 'description']) {
    if (!has(field)) continue;
    const raw = src[field];
    if (raw === null || raw === undefined) { value[field] = null; continue; }
    if (typeof raw !== 'string') return { value, error: `${field} must be text` };
    const text = raw.trim();
    const max = field === 'description' ? DESCRIPTION_MAX : TEXT_MAX;
    if (text.length > max) return { value, error: `${field} must be at most ${max} characters` };
    value[field] = text || null;
  }
  if (has('seniority')) {
    const s = src.seniority;
    if (s === null || s === undefined) value.seniority = null;
    else if (typeof s !== 'number' || !Number.isInteger(s) || s < 1 || s > 9) {
      return { value, error: 'seniority must be a whole number from 1 to 9' };
    } else value.seniority = s;
  }
  return { value, error: null };
}

// The other roles of `discipline` whose family is not `family`: saving a role with discipline D and
// family F moves the whole of D to F. No discipline or no family moves nothing.
function rolesToMove(roleId, discipline, family, roles) {
  const d = key(discipline);
  const f = key(family);
  if (!d || !f || !Array.isArray(roles)) return [];
  return roles
    .filter(r => r && r.id !== roleId && key(r.discipline) === d && key(r.family) !== f)
    .map(r => ({ id: r.id, code: r.code }));
}

// null when `candidate` may be an alternative for `required`, else the reason it may not.
function alternativeAllowed(candidate, required, window = DEFAULT_SENIORITY_WINDOW) {
  const c = candidate || {};
  const r = required || {};
  const known = x => key(x.family) && Number.isInteger(x.seniority);
  if (!known(c) || !known(r)) return 'no family or seniority in Master Data';
  if (key(c.family) !== key(r.family)) return 'other family';
  const { below, above } = window;
  if (c.seniority < r.seniority - below || c.seniority > r.seniority + above) {
    const from = Math.max(1, r.seniority - below);
    const to = Math.min(9, r.seniority + above);
    return `seniority out of range: ${c.seniority} is not within ${from}–${to} (${below} below, ${above} above the required ${r.seniority})`;
  }
  return null;
}

// → { value: { below, above } | null, error }: reads `seniorityBelow`/`seniorityAbove`, whole numbers 0..8.
function normalizeSeniorityWindow(input) {
  const src = input && typeof input === 'object' ? input : {};
  const out = {};
  for (const [field, name] of [['seniorityBelow', 'below'], ['seniorityAbove', 'above']]) {
    const n = src[field];
    if (typeof n !== 'number' || !Number.isInteger(n) || n < 0 || n > WINDOW_MAX) {
      return { value: null, error: `${field} must be a whole number from 0 to ${WINDOW_MAX}` };
    }
    out[name] = n;
  }
  return { value: out, error: null };
}

// How far the candidate's seniority is from the required one: 0 for the same job title, Infinity when unknown.
function seniorityDistance(candidateInfo, requiredInfo, sameRole) {
  if (sameRole) return 0;
  const c = candidateInfo && candidateInfo.seniority;
  const r = requiredInfo && requiredInfo.seniority;
  return Number.isInteger(c) && Number.isInteger(r) ? Math.abs(c - r) : Infinity;
}

// The window of a team_assistant_settings row; the default when the row is missing.
function seniorityWindowOf(row) {
  if (!row) return { ...DEFAULT_SENIORITY_WINDOW };
  return { below: row.seniority_below, above: row.seniority_above };
}

// The stored window with its version, read through `query` (the db client's). A missing row or a missing table
// (a stack where migration 040 is not applied yet) gives the default with version 0; any other error is thrown.
async function loadSeniorityWindow(query) {
  let row;
  try {
    ({ rows: [row] } = await query('SELECT seniority_below, seniority_above, version FROM team_assistant_settings WHERE id = 1'));
  } catch (err) {
    if (err && err.code === '42P01') row = undefined;
    else throw err;
  }
  return { ...seniorityWindowOf(row), version: row ? row.version : 0 };
}

module.exports = {
  normalizeRoleAttributes, rolesToMove, alternativeAllowed, DEFAULT_SENIORITY_WINDOW,
  normalizeSeniorityWindow, seniorityDistance, seniorityWindowOf, loadSeniorityWindow,
};
