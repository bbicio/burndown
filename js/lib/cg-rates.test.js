import { describe, it, expect } from 'vitest';
import { commitMoneyCell, invalidCellsMessage, rateCardRow } from './cg-rates.js';

describe('rateCardRow', () => {
  it('marks a rate flagged custom even when it equals the baseline', () => {
    const row = rateCardRow({ roleCode: 'PM', roleLabel: 'Project Manager', rate: 100, rateIsCustom: true }, 100);
    expect(row.cells).toEqual(['PM', 'Project Manager', 100, 100, '✎ custom']);
    expect(row.isCustom).toBe(true);
  });
  it('does not mark a rate that differs from the baseline but is not custom', () => {
    const row = rateCardRow({ roleCode: 'PM', roleLabel: 'Project Manager', rate: 120, rateIsCustom: false }, 100);
    expect(row.cells[4]).toBe('');
    expect(row.isCustom).toBe(false);
  });
  it('shows a dash when there is no baseline', () => {
    const row = rateCardRow({ roleCode: 'X', roleLabel: 'X', rate: 5 }, null);
    expect(row.cells[2]).toBe('—');
    expect(row.cells[4]).toBe('');
  });
});

const C = [{ code: 'EUR', symbol: '€', locale: 'it-IT' }];

describe('commitMoneyCell', () => {
  it('blank text is empty', () => {
    expect(commitMoneyCell('', 'EUR', C)).toEqual({ kind: 'empty' });
    expect(commitMoneyCell('  ', 'EUR', C)).toEqual({ kind: 'empty' });
  });
  it('text that is not an amount is invalid', () => {
    expect(commitMoneyCell('1.', 'EUR', C)).toEqual({ kind: 'invalid' });
    expect(commitMoneyCell('abc', 'EUR', C)).toEqual({ kind: 'invalid' });
  });
  it('an amount in the currency locale is a value', () => {
    expect(commitMoneyCell('1.234,5', 'EUR', C)).toEqual({ kind: 'value', value: 1234.5 });
  });
  it('unchanged text keeps the stored amount', () => {
    expect(commitMoneyCell('1,23', 'EUR', C, { stored: 1.234 })).toEqual({ kind: 'value', value: 1.234 });
  });
});

describe('invalidCellsMessage', () => {
  it('is null with no invalid cell', () => {
    expect(invalidCellsMessage(0, 'EUR', C)).toBeNull();
  });
  it('names the currency and an example', () => {
    expect(invalidCellsMessage(2, 'EUR', C)).toBe('Fix the highlighted amounts before saving: enter amounts in EUR, e.g. 1.234,50.');
  });
});
