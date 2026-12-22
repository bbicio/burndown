import { describe, it, expect } from 'vitest';
import { isUpcomingYear, upcomingDealList } from './pipeline-upcoming.js';
import { formatMoney } from './money.js';

const C = [
  { code: 'EUR', symbol: '€', locale: 'it-IT' },
  { code: 'USD', symbol: '$', locale: 'en-US' },
];

const deal = (id, name, stage, feeEur, extra = {}) => ({
  costGridId: id,
  proposalName: name,
  stage,
  clientId: 'c1',
  clientName: 'Acme',
  currency: 'EUR',
  currencyRate: 1,
  feeOriginal: feeEur,
  feeEur,
  ...extra,
});

describe('isUpcomingYear', () => {
  it('is true only for a year after the year of today', () => {
    expect(isUpcomingYear(2027, '2026-12-22')).toBe(true);
    expect(isUpcomingYear(2026, '2026-12-22')).toBe(false);
    expect(isUpcomingYear(2025, '2026-12-22')).toBe(false);
  });
  it('is false without today', () => {
    expect(isUpcomingYear(2027, null)).toBe(false);
  });
  it('flips on the first of January', () => {
    expect(isUpcomingYear(2027, '2026-12-31')).toBe(true);
    expect(isUpcomingYear(2027, '2027-01-01')).toBe(false);
  });
});

describe('upcomingDealList', () => {
  it('excludes Canceled and orders by stage then fee descending', () => {
    const r = upcomingDealList([
      deal('a', 'A', 'SIP', 500),
      deal('b', 'B', 'Committed', 100),
      deal('c', 'C', 'Canceled', 9999),
      deal('d', 'D', 'Expected', 300),
      deal('e', 'E', 'Anticipated', 200),
      deal('f', 'F', 'Committed', 400),
    ], { weighted: null, currencies: C });
    expect(r.rows.map((x) => x.costGridId)).toEqual(['f', 'b', 'e', 'd', 'a']);
    expect(r.rows.map((x) => x.short)).toEqual(['Com', 'Com', 'Ant', 'Exp', 'SIP']);
  });

  it('breaks a full tie by name and puts the original amount in the title of a foreign deal', () => {
    const r = upcomingDealList([
      deal('u', 'Zeta', 'Committed', 1000, { currency: 'USD', currencyRate: 0.9, feeOriginal: 1111 }),
      deal('e', 'Alpha', 'Committed', 1000),
    ], { weighted: null, currencies: C });
    expect(r.rows.map((x) => x.costGridId)).toEqual(['e', 'u']);
    expect(r.rows[0].title).toBe('');
    expect(r.rows[1].title).toBe(formatMoney(1111, 'USD', C, { rounded: true }) + ' · USD');
    expect(r.rows[1].feeText).toBe(formatMoney(1000, 'EUR', C, { rounded: true }));
  });

  it('reads a missing client as a dash and keeps markup in a name as is', () => {
    const r = upcomingDealList([deal('a', '<b>x</b>', 'SIP', 10, { clientName: null })], { weighted: null, currencies: C });
    expect(r.rows[0].clientName).toBe('—');
    expect(r.rows[0].name).toBe('<b>x</b>');
  });

  it('totals the fees and formats total and weighted', () => {
    const r = upcomingDealList([deal('a', 'A', 'SIP', 1000.5), deal('b', 'B', 'Committed', 2000)], { weighted: 1500, currencies: C });
    expect(r.total).toBe(3000.5);
    expect(r.totalText).toBe(formatMoney(3000.5, 'EUR', C, { rounded: true }));
    expect(r.weightedText).toBe(formatMoney(1500, 'EUR', C, { rounded: true }));
  });

  it('pins that the list total is the sum of the fees of the non-Canceled deals, equal to a reading total built from the same deals', () => {
    const deals = [
      deal('a', 'A', 'SIP', 1250),
      deal('b', 'B', 'Expected', 3000),
      deal('c', 'C', 'Anticipated', 4500.25),
      deal('d', 'D', 'Committed', 6000),
      deal('x', 'X', 'Canceled', 99999),
    ];
    const reading = { total: 14750.25 };
    const r = upcomingDealList(deals, { weighted: 8000, currencies: C });
    expect(r.total).toBe(14750.25);
    expect(r.total).toBe(reading.total);
    expect(r.totalText).toBe(formatMoney(reading.total, 'EUR', C, { rounded: true }));
  });

  it('has a null weightedText without a weighted value', () => {
    const r = upcomingDealList([deal('a', 'A', 'SIP', 10)], { weighted: null, currencies: C });
    expect(r.weightedText).toBeNull();
  });

  it('returns an empty list for no deals', () => {
    const r = upcomingDealList([], { weighted: null, currencies: C });
    expect(r.rows).toEqual([]);
    expect(r.total).toBe(0);
  });
});
