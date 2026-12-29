import { describe, it, expect } from 'vitest';
import { pipelineTotals } from './pipeline-weights.js';

const four = { SIP: 1000, Expected: 1000, Anticipated: 1000, Committed: 1000 };

describe('pipelineTotals', () => {
  it('sums the four stages and weighs each by its own weight', () => {
    const r = pipelineTotals(four, { sip: 1, expected: 70, anticipated: 90, committed: 100 });
    expect(r.total).toBe(4000);
    expect(r.weighted).toBe(2610);
  });
  it('weights all 100 give weighted equal to total', () => {
    const r = pipelineTotals(four, { sip: 100, expected: 100, anticipated: 100, committed: 100 });
    expect(r.weighted).toBe(r.total);
  });
  it('no weights give a null weighted and the real total', () => {
    expect(pipelineTotals(four, null)).toEqual({ total: 4000, weighted: null });
    expect(pipelineTotals(four, undefined)).toEqual({ total: 4000, weighted: null });
  });
  it('an empty object is zero', () => {
    expect(pipelineTotals({}, { sip: 1, expected: 70, anticipated: 90, committed: 100 })).toEqual({ total: 0, weighted: 0 });
  });
  it('numeric strings are summed as numbers', () => {
    const r = pipelineTotals({ Committed: '250.5', SIP: '100' }, { sip: 100, expected: 100, anticipated: 100, committed: 100 });
    expect(r.total).toBe(350.5);
    expect(r.weighted).toBe(350.5);
  });
  it('ignores a stage outside the four', () => {
    const r = pipelineTotals({ ...four, Canceled: 999 }, { sip: 100, expected: 100, anticipated: 100, committed: 100 });
    expect(r.total).toBe(4000);
    expect(r.weighted).toBe(4000);
  });
});
