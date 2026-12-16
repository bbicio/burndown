'use strict';
// Role attributes (spec 2026-12-16-team-assistant-role-attributes §2): department, discipline, family,
// seniority and description of a role, the move of a whole discipline to a family, and the rule that
// decides whether a job title can stand in for another. Pure.

const TEXT_MAX = 100;
const DESCRIPTION_MAX = 2000;
const TEXT_FIELDS = ['department', 'discipline', 'family'];

const SENIORITY_BELOW = 3;
const SENIORITY_ABOVE = 2;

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
function alternativeAllowed(candidate, required) {
  const c = candidate || {};
  const r = required || {};
  const known = x => key(x.family) && Number.isInteger(x.seniority);
  if (!known(c) || !known(r)) return 'no family or seniority in Master Data';
  if (key(c.family) !== key(r.family)) return 'other family';
  if (c.seniority < r.seniority - SENIORITY_BELOW || c.seniority > r.seniority + SENIORITY_ABOVE) {
    return 'seniority out of range';
  }
  return null;
}

module.exports = { normalizeRoleAttributes, rolesToMove, alternativeAllowed, SENIORITY_BELOW, SENIORITY_ABOVE };
