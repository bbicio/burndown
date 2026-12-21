import { describe, it, expect } from 'vitest';
import { MOVEMENT_ROWS, classifyMovements } from './pipeline-movements.js';

// Movement classification between two readings of the pipeline (Spec 2026-12-21 pipeline-reporting-c4, section 4).
// A deal lands in the first row that describes it; the row deltas add up to total(As of) - total(Compare) to the cent.
const deal = (id, stage, feeEur, extra = {}) => ({
  costGridId: id, versionId: `v-${id}`, proposalName: `Deal ${id}`, versionLabel: 'v1', stage,
  clientName: `Client ${id}`, currency: 'EUR', feeOriginal: feeEur, feeEur, ...extra,
});
const row = (res, key) => res.rows.find((r) => r.key === key);
const only = (res) => res.rows.filter((r) => r.count > 0);

describe('classifyMovements, one case per row', () => {
  it('lost', () => {
    const r = classifyMovements([deal('a', 'Expected', 100)], [deal('a', 'Canceled', 100)]);
    expect(only(r).map((x) => x.key)).toEqual(['lost']);
    expect(row(r, 'lost').delta).toBe(-100);
    expect(row(r, 'lost').deals[0]).toMatchObject({ fromStage: 'Expected', toStage: 'Canceled', delta: -100, note: null });
  });
  it('won', () => {
    const r = classifyMovements([deal('a', 'Anticipated', 100)], [deal('a', 'Committed', 120)]);
    expect(only(r).map((x) => x.key)).toEqual(['won']);
    expect(row(r, 'won').delta).toBe(20);
  });
  it('new', () => {
    const r = classifyMovements([], [deal('a', 'SIP', 50)]);
    expect(only(r).map((x) => x.key)).toEqual(['new']);
    expect(row(r, 'new').delta).toBe(50);
    expect(row(r, 'new').deals[0]).toMatchObject({ fromStage: null, toStage: 'SIP' });
  });
  it('advanced', () => {
    const r = classifyMovements([deal('a', 'SIP', 10)], [deal('a', 'Expected', 15)]);
    expect(only(r).map((x) => x.key)).toEqual(['advanced']);
    expect(row(r, 'advanced').delta).toBe(5);
  });
  it('moved back', () => {
    const r = classifyMovements([deal('a', 'Committed', 100)], [deal('a', 'Anticipated', 90)]);
    expect(only(r).map((x) => x.key)).toEqual(['movedBack']);
    expect(row(r, 'movedBack').delta).toBe(-10);
  });
  it('value changed', () => {
    const r = classifyMovements([deal('a', 'Expected', 100)], [deal('a', 'Expected', 110)]);
    expect(only(r).map((x) => x.key)).toEqual(['valueChanged']);
    expect(row(r, 'valueChanged').delta).toBe(10);
  });
  it('removed', () => {
    const r = classifyMovements([deal('a', 'Expected', 100)], []);
    expect(only(r).map((x) => x.key)).toEqual(['removed']);
    expect(row(r, 'removed').delta).toBe(-100);
    expect(row(r, 'removed').deals[0]).toMatchObject({ fromStage: 'Expected', toStage: null });
  });
});

describe('classifyMovements, edge cases', () => {
  it('a stage change at an unchanged fee still counts as a movement', () => {
    const adv = classifyMovements([deal('a', 'SIP', 10)], [deal('a', 'Expected', 10)]);
    expect(row(adv, 'advanced').count).toBe(1);
    expect(row(adv, 'advanced').delta).toBe(0);
    const won = classifyMovements([deal('a', 'Anticipated', 100)], [deal('a', 'Committed', 100)]);
    expect(row(won, 'won').count).toBe(1);
    expect(row(won, 'won').delta).toBe(0);
    const same = classifyMovements([deal('a', 'Expected', 100)], [deal('a', 'Expected', 100)]);
    expect(only(same)).toEqual([]);
  });
  it('won is read literally: from absent and from Canceled', () => {
    const fromAbsent = classifyMovements([], [deal('a', 'Committed', 70)]);
    expect(only(fromAbsent).map((x) => x.key)).toEqual(['won']);
    expect(row(fromAbsent, 'won').delta).toBe(70);
    const fromCanceled = classifyMovements([deal('a', 'Canceled', 40)], [deal('a', 'Committed', 40)]);
    expect(only(fromCanceled).map((x) => x.key)).toEqual(['won']);
    expect(row(fromCanceled, 'won').delta).toBe(40);
  });
  it('Canceled to an open stage is New; Canceled or absent on both sides is nothing', () => {
    const r = classifyMovements([deal('a', 'Canceled', 40)], [deal('a', 'Expected', 40)]);
    expect(only(r).map((x) => x.key)).toEqual(['new']);
    expect(row(r, 'new').delta).toBe(40);
    expect(only(classifyMovements([deal('a', 'Canceled', 40)], [deal('a', 'Canceled', 40)]))).toEqual([]);
    expect(only(classifyMovements([deal('a', 'Canceled', 40)], []))).toEqual([]);
    expect(only(classifyMovements([], [deal('a', 'Canceled', 40)]))).toEqual([]);
  });
  it('the same proposal with another version is one deal, with the As of version id', () => {
    const r = classifyMovements(
      [deal('a', 'Expected', 100, { versionId: 'old' })],
      [deal('a', 'Expected', 130, { versionId: 'new' })],
    );
    expect(row(r, 'valueChanged').count).toBe(1);
    expect(row(r, 'valueChanged').deals[0].versionId).toBe('new');
  });
  it('flags a value change caused by the exchange rate only', () => {
    const usd = (fee, eur) => deal('a', 'Expected', eur, { currency: 'USD', feeOriginal: fee });
    const fx = classifyMovements([usd(1000, 900)], [usd(1000, 910)]);
    expect(row(fx, 'valueChanged').deals[0]).toMatchObject({ delta: 10, note: 'exchange rate only' });
    const fee = classifyMovements([usd(1000, 900)], [usd(1100, 910)]);
    expect(row(fee, 'valueChanged').deals[0].note).toBeNull();
  });
  it('always returns the seven rows in order, empty ones at zero', () => {
    const r = classifyMovements([], []);
    expect(r.rows.length).toBe(7);
    expect(r.rows.map((x) => x.key)).toEqual(MOVEMENT_ROWS.map((x) => x.key));
    expect(r.rows.every((x) => x.count === 0 && x.delta === 0 && x.deals.length === 0)).toBe(true);
    expect(r.total).toBe(0);
    expect(r.rows[0]).toMatchObject({ label: 'Lost', hint: 'Moved to Canceled' });
  });
  it('orders the deals by absolute delta, then by name', () => {
    const r = classifyMovements([], [deal('b', 'SIP', 10), deal('a', 'SIP', 10), deal('c', 'SIP', 30)]);
    expect(row(r, 'new').deals.map((d) => d.costGridId)).toEqual(['c', 'a', 'b']);
  });
  it('adds in cents: 0.1 + 0.2 is 0.3', () => {
    const r = classifyMovements([], [deal('a', 'Expected', 0.1), deal('b', 'SIP', 0.2)]);
    expect(r.total).toBe(0.3);
    expect(row(r, 'new').delta).toBe(0.3);
  });
});

describe('classifyMovements, reconciliation on generated data', () => {
  const cents = (v) => Math.round(v * 100) / 100;
  const OPEN = ['SIP', 'Expected', 'Anticipated', 'Committed'];
  function mulberry32(a) {
    return () => {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  // the sum of aggregateDeals: rounded to the cent at every addition, open stages only
  const sumOpen = (deals) => deals.reduce((s, d) => (OPEN.includes(d.stage) ? cents(s + d.feeEur) : s), 0);
  const STAGES = [...OPEN, 'Canceled', null];

  it('rows sum to total and to the difference of the two readings', () => {
    const rnd = mulberry32(20261221);
    for (let it = 0; it < 200; it++) {
      const side = () => {
        const out = [];
        for (let i = 0; i < 30; i++) {
          const stage = STAGES[Math.floor(rnd() * STAGES.length)];
          if (stage) out.push(deal(`d${i}`, stage, Math.round(rnd() * 1000000) / 100));
        }
        return out;
      };
      const compare = side();
      const asOf = side();
      const r = classifyMovements(compare, asOf);
      const rowSum = r.rows.reduce((s, x) => cents(s + x.delta), 0);
      expect(r.total).toBe(rowSum);
      expect(r.total).toBe(cents(sumOpen(asOf) - sumOpen(compare)));
      expect(r.asOfTotal).toBe(sumOpen(asOf));
      expect(r.compareTotal).toBe(sumOpen(compare));
      expect(r.total).toBe(cents(r.asOfTotal - r.compareTotal));
    }
  });
  it('returns the open-stage sum of each side, ignoring Canceled', () => {
    const r = classifyMovements([deal('a', 'SIP', 10.1), deal('b', 'Canceled', 99)], [deal('a', 'Committed', 10.2), deal('c', 'Expected', 5)]);
    expect(r.compareTotal).toBe(10.1);
    expect(r.asOfTotal).toBe(15.2);
    expect(r.total).toBe(5.1);
  });
});
