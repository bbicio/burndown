import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(__dirname, '..', '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');

describe('cgExportXls Rate Card sheet', () => {
  const src = read('js/costgrid.js');
  const fn = src.slice(src.indexOf('async function cgExportXls()'), src.indexOf('// ── IMPORT / EXPORT ALL'));

  it('writes the row through rateCardRow with the version baseline', () => {
    expect(fn).toContain('rateCardRow(');
    expect(fn).toContain('resolveRoleRate(');
    expect(fn).toContain('ratecardMap: _cgActiveRatecardMap');
    expect(fn).toContain('ratecardOverrides: _cgActiveRatecardOverrides');
    expect(fn).toContain('currencyRate');
  });

  it('no longer derives the custom flag from the global rate', () => {
    expect(fn).not.toContain('r.rate !== globalRate');
  });
});

describe('confirmRefreshRate text', () => {
  const src = read('js/pages/pipeline.js');
  it('says what really happens', () => {
    expect(src).toContain('Role rates already saved in this version keep their value. The new rate applies to roles added afterwards, to a change of ratecard and to resetting a custom rate.');
    expect(src).not.toContain('a rate reset uses the new rate');
  });
});
