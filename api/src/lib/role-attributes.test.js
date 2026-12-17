'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const {
  normalizeRoleAttributes, rolesToMove, alternativeAllowed, DEFAULT_SENIORITY_WINDOW,
  normalizeSeniorityWindow, seniorityDistance, seniorityWindowOf, loadSeniorityWindow,
} = require('./role-attributes');

test('empty strings become null', () => {
  const r = normalizeRoleAttributes({ department: '', discipline: '   ', family: '', description: '' });
  assert.equal(r.error, null);
  assert.deepEqual(r.value, { department: null, discipline: null, family: null, description: null });
});

test('only the keys present are returned', () => {
  const r = normalizeRoleAttributes({ family: ' Medical ', label: 'ignored' });
  assert.equal(r.error, null);
  assert.deepEqual(r.value, { family: 'Medical' });
  assert.deepEqual(normalizeRoleAttributes({}).value, {});
  assert.deepEqual(normalizeRoleAttributes(null).value, {});
});

test('trims and limits', () => {
  assert.equal(normalizeRoleAttributes({ department: ' ' + 'a'.repeat(100) + ' ' }).error, null);
  assert.match(normalizeRoleAttributes({ department: 'a'.repeat(101) }).error, /department/);
  assert.match(normalizeRoleAttributes({ discipline: 'a'.repeat(101) }).error, /discipline/);
  assert.match(normalizeRoleAttributes({ family: 'a'.repeat(101) }).error, /family/);
  assert.equal(normalizeRoleAttributes({ description: 'a'.repeat(2000) }).error, null);
  assert.match(normalizeRoleAttributes({ description: 'a'.repeat(2001) }).error, /description/);
  assert.match(normalizeRoleAttributes({ family: 5 }).error, /family/);
  assert.equal(normalizeRoleAttributes({ family: null }).value.family, null);
});

test('seniority 1-9 only', () => {
  for (const bad of [0, 10, 4.5, '4', -1, true]) {
    assert.match(normalizeRoleAttributes({ seniority: bad }).error, /seniority/, String(bad));
  }
  assert.equal(normalizeRoleAttributes({ seniority: null }).error, null);
  assert.equal(normalizeRoleAttributes({ seniority: null }).value.seniority, null);
  assert.equal(normalizeRoleAttributes({ seniority: 1 }).value.seniority, 1);
  assert.equal(normalizeRoleAttributes({ seniority: 9 }).value.seniority, 9);
});

test('rolesToMove finds the other roles of the discipline with another family, case- and space-insensitive', () => {
  const roles = [
    { id: 'r1', code: 'MED - WRITER', discipline: 'Medical writing', family: 'Medical' },
    { id: 'r2', code: 'MED - SENIOR WRITER', discipline: 'medical writing', family: 'Medical' },
    { id: 'r3', code: 'MED - LEAD WRITER', discipline: 'Medical writing', family: 'Creative' },
    { id: 'r4', code: 'CRE - COPY', discipline: 'Copy', family: 'Creative' },
    { id: 'r5', code: 'MED - NOFAM', discipline: 'Medical Writing ', family: null },
  ];
  assert.deepEqual(rolesToMove('r1', 'medical writing ', 'Medical', roles),
    [{ id: 'r3', code: 'MED - LEAD WRITER' }, { id: 'r5', code: 'MED - NOFAM' }]);
  // same family written differently is the same family
  assert.deepEqual(rolesToMove('r1', 'Medical writing', ' medical', roles).map(r => r.id), ['r3', 'r5']);
  assert.deepEqual(rolesToMove('r3', 'Medical writing', 'Creative', roles).map(r => r.id), ['r1', 'r2', 'r5']);
  // no discipline or no family: nothing moves
  assert.deepEqual(rolesToMove('r1', null, 'Medical', roles), []);
  assert.deepEqual(rolesToMove('r1', 'Medical writing', null, roles), []);
  assert.deepEqual(rolesToMove('r1', 'Medical writing', 'Medical', null), []);
});

test('alternativeAllowed — default window 2 below, 1 above', () => {
  assert.deepEqual(DEFAULT_SENIORITY_WINDOW, { below: 2, above: 1 });
  const req = { family: 'Medical', seniority: 4 };
  for (const s of [2, 3, 4, 5]) assert.equal(alternativeAllowed({ family: 'medical ', seniority: s }, req), null, String(s));
  assert.equal(alternativeAllowed({ family: 'Medical', seniority: 1 }, req),
    'seniority out of range: 1 is not within 2–5 (2 below, 1 above the required 4)');
  assert.equal(alternativeAllowed({ family: 'Medical', seniority: 6 }, req),
    'seniority out of range: 6 is not within 2–5 (2 below, 1 above the required 4)');
});
test('alternativeAllowed — a passed window', () => {
  const req = { family: 'Medical', seniority: 4 };
  assert.equal(alternativeAllowed({ family: 'Medical', seniority: 4 }, req, { below: 0, above: 0 }), null);
  assert.match(alternativeAllowed({ family: 'Medical', seniority: 5 }, req, { below: 0, above: 0 }), /^seniority out of range: 5 is not within 4–4 \(0 below, 0 above the required 4\)$/);
  assert.equal(alternativeAllowed({ family: 'Medical', seniority: 1 }, req, { below: 3, above: 2 }), null);
});
test('the reason clamps the allowed range to 1..9', () => {
  assert.equal(alternativeAllowed({ family: 'M', seniority: 3 }, { family: 'M', seniority: 1 }),
    'seniority out of range: 3 is not within 1–2 (2 below, 1 above the required 1)');
  assert.equal(alternativeAllowed({ family: 'M', seniority: 6 }, { family: 'M', seniority: 9 }),
    'seniority out of range: 6 is not within 7–9 (2 below, 1 above the required 9)');
});
test('normalizeSeniorityWindow refuses strings and missing fields', () => {
  assert.deepEqual(normalizeSeniorityWindow({ seniorityBelow: 0, seniorityAbove: 8 }), { value: { below: 0, above: 8 }, error: null });
  const below = 'seniorityBelow must be a whole number from 0 to 8';
  const above = 'seniorityAbove must be a whole number from 0 to 8';
  for (const b of ['2', 2.5, -1, 9, null, undefined]) assert.equal(normalizeSeniorityWindow({ seniorityBelow: b, seniorityAbove: 1 }).error, below, String(b));
  assert.equal(normalizeSeniorityWindow({ seniorityBelow: 2 }).error, above);
  assert.equal(normalizeSeniorityWindow(null).error, below);
});
test('seniorityDistance', () => {
  assert.equal(seniorityDistance({ seniority: 2 }, { seniority: 4 }, false), 2);
  assert.equal(seniorityDistance({ seniority: 5 }, { seniority: 4 }, false), 1);
  assert.equal(seniorityDistance({}, { seniority: 4 }, true), 0);
  assert.equal(seniorityDistance({}, { seniority: 4 }, false), Infinity);
});
test('seniorityWindowOf falls back to the default', () => {
  assert.deepEqual(seniorityWindowOf(undefined), { below: 2, above: 1 });
  assert.deepEqual(seniorityWindowOf({ seniority_below: 0, seniority_above: 3 }), { below: 0, above: 3 });
});
test('loadSeniorityWindow: the stored row, the default without it or without the table, other errors thrown', async () => {
  const q = rows => async () => ({ rows });
  assert.deepEqual(await loadSeniorityWindow(q([{ seniority_below: 0, seniority_above: 3, version: 4 }])), { below: 0, above: 3, version: 4 });
  assert.deepEqual(await loadSeniorityWindow(q([])), { below: 2, above: 1, version: 0 });
  const noTable = async () => { throw Object.assign(new Error('relation "team_assistant_settings" does not exist'), { code: '42P01' }); };
  assert.deepEqual(await loadSeniorityWindow(noTable), { below: 2, above: 1, version: 0 });
  const down = async () => { throw Object.assign(new Error('connection refused'), { code: 'ECONNREFUSED' }); };
  await assert.rejects(loadSeniorityWindow(down), /connection refused/);
});
test('alternativeAllowed — other family and missing data', () => {
  const req = { family: 'Medical', seniority: 4 };
  assert.equal(alternativeAllowed({ family: 'Account', seniority: 4 }, req), 'other family');
  const missing = 'no family or seniority in Master Data';
  assert.equal(alternativeAllowed({ family: null, seniority: 4 }, req), missing);
  assert.equal(alternativeAllowed({ family: 'Medical', seniority: null }, req), missing);
  assert.equal(alternativeAllowed({ family: 'Medical', seniority: 4 }, { family: '', seniority: 4 }), missing);
  assert.equal(alternativeAllowed({ family: 'Medical', seniority: 4 }, { family: 'Medical', seniority: null }), missing);
  assert.equal(alternativeAllowed(null, req), missing);
  assert.equal(alternativeAllowed({ family: 'Medical', seniority: 4 }, undefined), missing);
});
