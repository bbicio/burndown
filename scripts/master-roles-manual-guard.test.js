// Fails when the user manual's info-icon texts of Roles and rates differ from the ones the page shows.
// The texts live in js/lib/master-roles.js (attributeInfo); the manual repeats them with the default window (2 below, 1 above).
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { attributeInfo } from '../js/lib/master-roles.js';

const manual = fs.readFileSync(path.resolve(__dirname, '..', 'handbook', 'public', 'manual.md'), 'utf8');

describe('manual: Roles and rates info icons', () => {
  it('carries the same four texts as the page', () => {
    for (const f of ['department', 'discipline', 'family', 'seniority']) {
      expect(manual).toContain(attributeInfo(f, { below: 2, above: 1 }));
    }
  });
});
