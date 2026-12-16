'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const {
  normalizeRoleAttributes, rolesToMove, alternativeAllowed, SENIORITY_BELOW, SENIORITY_ABOVE,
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

test('alternativeAllowed', () => {
  assert.equal(SENIORITY_BELOW, 3);
  assert.equal(SENIORITY_ABOVE, 2);
  const req = { family: 'Medical', seniority: 4 };
  for (const s of [1, 2, 3, 4, 5, 6]) assert.equal(alternativeAllowed({ family: 'medical ', seniority: s }, req), null, String(s));
  assert.equal(alternativeAllowed({ family: 'Medical', seniority: 7 }, req), 'seniority out of range');
  assert.equal(alternativeAllowed({ family: 'Medical', seniority: 0 }, req), 'seniority out of range');
  assert.equal(alternativeAllowed({ family: 'Account', seniority: 4 }, req), 'other family');
  const missing = 'no family or seniority in Master Data';
  assert.equal(alternativeAllowed({ family: null, seniority: 4 }, req), missing);
  assert.equal(alternativeAllowed({ family: 'Medical', seniority: null }, req), missing);
  assert.equal(alternativeAllowed({ family: 'Medical', seniority: 4 }, { family: '', seniority: 4 }), missing);
  assert.equal(alternativeAllowed({ family: 'Medical', seniority: 4 }, { family: 'Medical', seniority: null }), missing);
  assert.equal(alternativeAllowed(null, req), missing);
  assert.equal(alternativeAllowed({ family: 'Medical', seniority: 4 }, undefined), missing);
});
