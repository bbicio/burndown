import { describe, it, expect } from 'vitest';
import { createRequire } from 'node:module';
import { validateWeights, targetChange, sinceLabel, STAGE_TILES, canSubmitTarget, isScheduled, weightsDiff, canSaveWeights, weightsLine, dayLabel } from './pipeline-targets.js';

const server = createRequire(import.meta.url)('../../api/src/lib/pipeline-reporting.js');

const W = { sip: 1, expected: 70, anticipated: 90, committed: 100 };

describe('validateWeights', () => {
  it('accepts the defaults and equal weights', () => {
    expect(validateWeights(W)).toBeNull();
    expect(validateWeights({ sip: 100, expected: 100, anticipated: 100, committed: 100 })).toBeNull();
  });
  it('names the field and the weight before it', () => {
    expect(validateWeights({ ...W, anticipated: 60 })).toEqual({ field: 'anticipated', error: 'Must be at least 70%, the Expected weight.' });
    expect(validateWeights({ sip: 1, expected: 70, anticipated: 90, committed: 80 })).toEqual({ field: 'committed', error: 'Must be at least 90%, the Anticipated weight.' });
  });
  it('refuses out-of-range, fractional and non-numeric values', () => {
    for (const bad of [{ ...W, committed: 101 }, { ...W, sip: -1 }, { ...W, sip: 1.5 }, { ...W, expected: '70' }, { ...W, sip: null }, { sip: 1, expected: 70, anticipated: 90 }]) {
      expect(validateWeights(bad)).not.toBeNull();
    }
  });
  it('gives the same answer as the server rule for every case', () => {
    const cases = [W, { ...W, anticipated: 60 }, { ...W, committed: 101 }, { ...W, sip: -1 }, { ...W, sip: 1.5 }, { ...W, expected: '70' },
      { ...W, sip: 71 }, { sip: 1, expected: 70, anticipated: 90 }, { sip: 100, expected: 100, anticipated: 100, committed: 100 }, {}];
    for (const c of cases) expect(validateWeights(c)).toEqual(server.validateWeights(c));
  });
});

describe('targetChange', () => {
  it('is the difference and its percentage from the previous amount', () => {
    expect(targetChange(12000000, 10000000)).toEqual({ delta: 2000000, pct: 20 });
    expect(targetChange(9000000, 10000000)).toEqual({ delta: -1000000, pct: -10 });
  });
  it('has no change without a previous amount', () => {
    expect(targetChange(100, null)).toEqual({ delta: null, pct: null });
  });
});

describe('sinceLabel', () => {
  it('reads the day of the revision in force', () => {
    expect(sinceLabel({ amount: 1, effectiveDate: '2026-09-30' })).toBe('since Sep 30, 2026');
  });
  it('is empty without a target', () => {
    expect(sinceLabel(null)).toBe('');
  });
});

describe('STAGE_TILES', () => {
  it('lists the four weighted stages, then the two fixed ones', () => {
    expect(STAGE_TILES.map(t => t.key)).toEqual(['sip', 'expected', 'anticipated', 'committed', 'draft', 'canceled']);
    expect(STAGE_TILES.filter(t => t.fixed).map(t => t.label)).toEqual(['Draft', 'Canceled']);
  });
});

describe("canSubmitTarget", () => {
  const today = "2026-12-18";
  const ok = { amountText: "12500000", reason: "Budget approved", effectiveDate: "2027-01-01" };
  it("is true for a valid amount, a reason and an effective date of today or later", () => {
    expect(canSubmitTarget(ok, today, [])).toBe(true);
    expect(canSubmitTarget({ ...ok, effectiveDate: today }, today, [])).toBe(true);
  });
  it("is false for a blank, invalid or zero amount", () => {
    for (const amountText of ["", "  ", "abc", "0", "-5"]) expect(canSubmitTarget({ ...ok, amountText }, today, [])).toBe(false);
  });
  it("is false for a blank or whitespace-only reason", () => {
    for (const reason of ["", "   ", null, undefined]) expect(canSubmitTarget({ ...ok, reason }, today, [])).toBe(false);
  });
  it("is false for a past, missing or invalid date", () => {
    for (const effectiveDate of ["2026-12-17", "", null, "2027-02-30"]) expect(canSubmitTarget({ ...ok, effectiveDate }, today, [])).toBe(false);
  });
});

describe("isScheduled", () => {
  it("is true only for a date after today", () => {
    expect(isScheduled("2027-01-01", "2026-12-18")).toBe(true);
    expect(isScheduled("2026-12-18", "2026-12-18")).toBe(false);
    expect(isScheduled("", "2026-12-18")).toBe(false);
  });
});

describe("weightsDiff", () => {
  it("lists only the changed stages, old to new", () => {
    expect(weightsDiff(W, { ...W, sip: 5, committed: 95 })).toEqual([
      { key: "sip", label: "SIP", from: 1, to: 5 },
      { key: "committed", label: "Committed", from: 100, to: 95 },
    ]);
  });
  it("is empty when nothing changed", () => {
    expect(weightsDiff(W, { ...W })).toEqual([]);
  });
});

describe("canSaveWeights", () => {
  it("needs a valid draft that differs from the stored weights", () => {
    expect(canSaveWeights({ ...W, sip: 5 }, W)).toBe(true);
    expect(canSaveWeights({ ...W }, W)).toBe(false);
    expect(canSaveWeights({ ...W, anticipated: 60 }, W)).toBe(false);
    expect(canSaveWeights({ ...W, sip: "" }, W)).toBe(false);
  });
});

describe("weightsLine", () => {
  it("joins the four weights", () => {
    expect(weightsLine(W)).toBe("1 · 70 · 90 · 100");
  });
});

describe('dayLabel', () => {
  it('reads a calendar day as that day', () => {
    expect(dayLabel('2026-12-19')).toBe('Dec 19, 2026');
  });
  it('reads a timestamp as its local calendar day, not its UTC day', () => {
    const ts = new Date(2026, 11, 19, 0, 30).toISOString();
    expect(dayLabel(ts)).toBe('Dec 19, 2026');
  });
  it('gives a dash for an empty value', () => {
    expect(dayLabel(null)).toBe('—');
    expect(dayLabel('')).toBe('—');
    expect(dayLabel('not a date')).toBe('—');
  });
});
