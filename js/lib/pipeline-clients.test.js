import { describe, it, expect } from 'vitest';
import {
  applyFilters, assignDeals, clientsByPot, clientsByOwner, clientFilterOptions,
} from './pipeline-clients.js';
import { formatMoney } from './money.js';

const C = [
  { code: 'EUR', symbol: '€', locale: 'it-IT' },
  { code: 'GBP', symbol: '£', locale: 'en-GB' },
];
const eur = (n) => formatMoney(n, 'EUR', C, { rounded: true });

let seq = 0;
const deal = (name, stage, feeEur, extra = {}) => ({
  costGridId: `cg${++seq}`,
  versionId: `v${seq}`,
  proposalName: name,
  versionLabel: 'v1',
  stage,
  clientId: 'c1',
  clientName: 'Acme',
  clientGroupId: null,
  ownerId: 'o1',
  ownerName: 'Ada Lovelace',
  currency: 'EUR',
  currencyRate: 1,
  feeOriginal: feeEur,
  feeEur,
  ...extra,
});

const clientPot = (id, clientId, name, target) => ({
  id, kind: 'client', name, clientId, groupId: null, specialLabel: null, target, memberNames: [],
});
const groupPot = (id, groupId, name, target, memberNames = []) => ({
  id, kind: 'group', name, clientId: null, groupId, specialLabel: null, target, memberNames,
});
const specialPot = (id, label, target) => ({
  id, kind: 'special', name: label, clientId: null, groupId: null, specialLabel: label, target, memberNames: [],
});

const NO_FILTERS = { stages: [], ownerId: null, currency: null };
const run = (over) => clientsByPot({
  deals: [], pots: [], clientGroups: {}, filters: NO_FILTERS, pipelineTarget: null, currencies: C, ...over,
});

describe('applyFilters', () => {
  const deals = [
    deal('a', 'Committed', 100),
    deal('b', 'Canceled', 50),
    deal('c', 'SIP', 10, { ownerId: 'o2', ownerName: 'Bob', currency: 'GBP' }),
  ];
  it('drops Canceled with no filters', () => {
    expect(applyFilters(deals, NO_FILTERS).map((d) => d.proposalName)).toEqual(['a', 'c']);
  });
  it('combines stage, owner and currency', () => {
    expect(applyFilters(deals, { stages: ['SIP', 'Committed'], ownerId: 'o2', currency: null }).map((d) => d.proposalName)).toEqual(['c']);
    expect(applyFilters(deals, { stages: [], ownerId: null, currency: 'GBP' }).map((d) => d.proposalName)).toEqual(['c']);
    expect(applyFilters(deals, { stages: ['Committed'], ownerId: 'o2', currency: null })).toEqual([]);
  });
});

describe('assignDeals', () => {
  const pots = [clientPot('pc', 'c1', 'Acme', 10), groupPot('pg', 'g1', 'Group One', 20)];
  it('uses the client POT first', () => {
    const d = deal('a', 'Committed', 1);
    expect(assignDeals([d], pots, { c1: 'g1' }).get(d.costGridId)).toBe('pc');
  });
  it('falls back to the group POT of today, not the group stored on the deal', () => {
    const d = deal('a', 'Committed', 1, { clientId: 'c2', clientGroupId: 'gOld' });
    expect(assignDeals([d], pots, { c2: 'g1' }).get(d.costGridId)).toBe('pg');
  });
  it('gives null when neither POT exists', () => {
    const d = deal('a', 'Committed', 1, { clientId: 'c9' });
    expect(assignDeals([d], pots, { c9: 'g9' }).get(d.costGridId)).toBeNull();
    const n = deal('n', 'Committed', 1, { clientId: null });
    expect(assignDeals([n], pots, {}).get(n.costGridId)).toBeNull();
  });
});

describe('clientsByPot rows', () => {
  it('counts a deal once, in the client POT', () => {
    const d1 = deal('a', 'Committed', 100);
    const d2 = deal('b', 'Expected', 50, { clientId: 'c2', clientName: 'Beta' });
    const r = run({
      deals: [d1, d2],
      pots: [clientPot('pc', 'c1', 'Acme', 200), groupPot('pg', 'g1', 'Group One', 300, ['Acme', 'Beta'])],
      clientGroups: { c1: 'g1', c2: 'g1' },
    });
    const acme = r.rows.find((x) => x.potId === 'pc');
    const grp = r.rows.find((x) => x.potId === 'pg');
    expect(acme.total).toBe(100);
    expect(grp.total).toBe(50);
    expect(r.total.total).toBe(150);
  });

  it('builds the sub texts', () => {
    const r = run({
      deals: [deal('a', 'Committed', 1), deal('b', 'SIP', 1, { clientId: 'c2' }), deal('c', 'SIP', 1, { clientId: 'c2' })],
      pots: [clientPot('pc', 'c1', 'Acme', 5), groupPot('pg', 'g1', 'G', 5, ['A', 'B'])],
      clientGroups: { c2: 'g1' },
    });
    expect(r.rows.find((x) => x.potId === 'pc').sub).toBe('Client · 1 deal');
    expect(r.rows.find((x) => x.potId === 'pg').sub).toBe('Group · A, B · 2 deals');
  });

  it('computes amounts, achievement and the text fields', () => {
    const r = run({
      deals: [deal('a', 'Committed', 100), deal('b', 'Anticipated', 50), deal('c', 'Expected', 25)],
      pots: [clientPot('pc', 'c1', 'Acme', 300)],
    });
    const row = r.rows[0];
    expect(row.committed).toBe(100);
    expect(row.anticipated).toBe(50);
    expect(row.total).toBe(175);
    expect(row.achievementPct).toBe(50);
    expect(row.targetText).toBe(eur(300));
    expect(row.totalText).toBe(eur(175));
  });

  it('has a null achievement for a row without target', () => {
    const r = run({ deals: [deal('a', 'Committed', 100)], pots: [clientPot('pc', 'c1', 'Acme', null)] });
    expect(r.rows[0].achievementPct).toBeNull();
    expect(r.rows[0].targetText).toBe('—');
  });

  it('excludes Canceled', () => {
    const r = run({ deals: [deal('a', 'Canceled', 100)], pots: [clientPot('pc', 'c1', 'Acme', 10)] });
    expect(r.rows[0].total).toBe(0);
    expect(r.noPot.dealCount).toBe(0);
    expect(r.total.total).toBe(0);
  });

  it('orders rows by Total descending then name', () => {
    const r = run({
      deals: [
        deal('a', 'Committed', 10, { clientId: 'c1' }),
        deal('b', 'Committed', 50, { clientId: 'c2' }),
      ],
      pots: [clientPot('p1', 'c1', 'Zed', 1), clientPot('p2', 'c2', 'Mid', 1), clientPot('p3', 'c3', 'Alpha', 1)],
    });
    expect(r.rows.map((x) => x.name)).toEqual(['Mid', 'Zed', 'Alpha']);
    const tie = run({
      deals: [],
      pots: [clientPot('p1', 'c1', 'Beta', 1), clientPot('p2', 'c2', 'Alpha', 1)],
    });
    expect(tie.rows.map((x) => x.name)).toEqual(['Alpha', 'Beta']);
  });

  it('orders proposals by stage, fee descending, then name', () => {
    const r = run({
      deals: [
        deal('z', 'SIP', 500),
        deal('b', 'Committed', 10),
        deal('a', 'Committed', 10),
        deal('c', 'Committed', 90),
        deal('d', 'Anticipated', 5),
        deal('e', 'Expected', 5),
      ],
      pots: [clientPot('pc', 'c1', 'Acme', 1)],
    });
    expect(r.rows[0].proposals.map((p) => p.name)).toEqual(['c', 'a', 'b', 'd', 'e', 'z']);
  });

  it('lists the non-EUR currencies and titles a GBP proposal', () => {
    const r = run({
      deals: [
        deal('a', 'Committed', 115, { currency: 'GBP', currencyRate: 1.15, feeOriginal: 100 }),
        deal('b', 'Committed', 10),
      ],
      pots: [clientPot('pc', 'c1', 'Acme', 1)],
    });
    expect(r.rows[0].currencies).toEqual(['GBP']);
    const gbp = r.rows[0].proposals.find((p) => p.name === 'a');
    expect(gbp.title).toBe(`${formatMoney(100, 'GBP', C, { rounded: true })} · GBP`);
    expect(gbp.feeText).toBe(eur(115));
    expect(r.rows[0].proposals.find((p) => p.name === 'b').title).toBe('');
    expect(gbp.ownerName).toBe('Ada Lovelace');
    expect(gbp.stage).toBe('Committed');
  });

  it('keeps a POT with a target but no deal under a stage filter, with zero amounts', () => {
    const r = run({
      deals: [deal('a', 'Committed', 100)],
      pots: [clientPot('pc', 'c1', 'Acme', 400)],
      filters: { stages: ['SIP'], ownerId: null, currency: null },
    });
    expect(r.rows).toHaveLength(1);
    expect(r.rows[0].total).toBe(0);
    expect(r.rows[0].committed).toBe(0);
    expect(r.rows[0].achievementPct).toBe(0);
  });

  it('omits a POT without target and without deals', () => {
    const r = run({ deals: [], pots: [clientPot('pc', 'c1', 'Acme', null), clientPot('pz', 'c2', 'Zero', 0)] });
    expect(r.rows).toEqual([]);
  });
});

describe('clientsByPot specials', () => {
  it('lists special POTs with their target, zero amounts and no proposals, by name', () => {
    const r = run({
      deals: [deal('a', 'Committed', 100)],
      pots: [specialPot('s2', 'Zeta', 70), specialPot('s1', 'General', 30)],
    });
    expect(r.specials.map((s) => s.name)).toEqual(['General', 'Zeta']);
    expect(r.specials[0].target).toBe(30);
    expect(r.specials[0].total).toBe(0);
    expect(r.specials[0].committed).toBe(0);
    expect(r.specials[0].proposals).toEqual([]);
    expect(r.rows).toEqual([]);
    expect(r.total.target).toBe(100);
    expect(r.noPot.dealCount).toBe(1);
  });
});

describe('clientsByPot No POT', () => {
  const deals = [
    deal('a', 'Committed', 10, { clientId: 'c5', clientName: 'Small' }),
    deal('b', 'Anticipated', 90, { clientId: 'c6', clientName: 'Big' }),
    deal('c', 'SIP', 5, { clientId: 'c6', clientName: 'Big' }),
    deal('d', 'Expected', 7, { clientId: null, clientName: null }),
  ];
  it('groups the deals without a POT by client, ordered by Total then name', () => {
    const r = run({ deals });
    expect(r.noPot.clientCount).toBe(3);
    expect(r.noPot.dealCount).toBe(4);
    expect(r.noPot.committed).toBe(10);
    expect(r.noPot.anticipated).toBe(90);
    expect(r.noPot.total).toBe(112);
    expect(r.noPot.clients.map((c) => c.name)).toEqual(['Big', 'Small', 'No client']);
    expect(r.noPot.clients[0].deals).toBe(2);
    expect(r.noPot.clients[0].proposals.map((p) => p.name)).toEqual(['b', 'c']);
    expect(r.noPot.clients[2].clientId).toBeNull();
  });
});

describe('clientsByPot total', () => {
  const deals = [deal('a', 'Committed', 100), deal('b', 'SIP', 50, { clientId: 'c9' })];
  const pots = [clientPot('pc', 'c1', 'Acme', 200), specialPot('s', 'General', 50)];
  it('sums the filtered deals and the targets, and equals the pipeline without filters', () => {
    const r = run({ deals, pots });
    expect(r.total.total).toBe(150);
    expect(r.total.totalText).toBe(eur(150));
    expect(r.total.target).toBe(250);
    expect(r.total.equalsPipeline).toBe(true);
  });
  it('does not equal the pipeline with a filter', () => {
    const r = run({ deals, pots, filters: { stages: ['Committed'], ownerId: null, currency: null } });
    expect(r.total.total).toBe(100);
    expect(r.total.equalsPipeline).toBe(false);
  });
});

describe('clientsByPot control', () => {
  const pots = [clientPot('p1', 'c1', 'Acme', 6000000), groupPot('p2', 'g1', 'G', 2000000), specialPot('s', 'General', 1300000)];
  it('shows the unallocated target and the mismatch sentence', () => {
    const r = run({ pots, pipelineTarget: 12000000 });
    expect(r.control.unallocated).toBe(2700000);
    expect(r.control.pipelineTarget).toBe(12000000);
    expect(r.control.potTargets).toBe(9300000);
    expect(r.control.mismatch).toBe(true);
    expect(r.control.text).toBe(
      `Unallocated target ${eur(2700000)} = Pipeline target ${eur(12000000)} − POT targets ${eur(9300000)}.`
      + ' POT targets no longer add up to the pipeline target.',
    );
  });
  it('has no mismatch when the targets add up', () => {
    const r = run({ pots, pipelineTarget: 9300000 });
    expect(r.control.unallocated).toBe(0);
    expect(r.control.mismatch).toBe(false);
    expect(r.control.text).toBe(
      `Unallocated target ${eur(0)} = Pipeline target ${eur(9300000)} − POT targets ${eur(9300000)}.`,
    );
  });
  it('is not changed by a filter', () => {
    const a = run({ deals: [deal('a', 'Committed', 1)], pots, pipelineTarget: 12000000 });
    const b = run({
      deals: [deal('a', 'Committed', 1)], pots, pipelineTarget: 12000000,
      filters: { stages: ['SIP'], ownerId: 'nobody', currency: 'GBP' },
    });
    expect(b.control).toEqual(a.control);
  });
  it('is null without a pipeline target', () => {
    expect(run({ pots, pipelineTarget: null }).control).toBeNull();
  });
});

describe('clientsByOwner', () => {
  const deals = [
    deal('a', 'Committed', 60, { ownerId: 'o1', ownerName: 'Ada Lovelace' }),
    deal('b', 'Anticipated', 20, { ownerId: 'o2', ownerName: 'Bob Stone' }),
    deal('c', 'SIP', 20, { ownerId: null, ownerName: null }),
    deal('x', 'Canceled', 999, { ownerId: 'o2', ownerName: 'Bob Stone' }),
  ];
  it('builds one row per owner with integer shares', () => {
    const r = clientsByOwner({ deals, filters: NO_FILTERS, currencies: C });
    expect(r.rows.map((x) => x.ownerName)).toEqual(['Ada Lovelace', 'Bob Stone', 'No owner']);
    expect(r.rows.map((x) => x.share)).toEqual([60, 20, 20]);
    expect(r.rows[0].initials).toBe('AL');
    expect(r.rows[0].deals).toBe(1);
    expect(r.rows[0].committedText).toBe(eur(60));
    expect(r.rows[2].ownerId).toBeNull();
    expect(r.total.total).toBe(100);
    expect(r.total.deals).toBe(3);
  });
  it('rounds shares to integers', () => {
    const r = clientsByOwner({
      deals: [
        deal('a', 'Committed', 1, { ownerId: 'o1', ownerName: 'A' }),
        deal('b', 'Committed', 1, { ownerId: 'o2', ownerName: 'B' }),
        deal('c', 'Committed', 1, { ownerId: 'o3', ownerName: 'C' }),
      ],
      filters: NO_FILTERS,
      currencies: C,
    });
    expect(r.rows.every((x) => Number.isInteger(x.share))).toBe(true);
    expect(r.rows[0].share).toBe(33);
  });
  it('applies the filters', () => {
    const r = clientsByOwner({ deals, filters: { stages: ['Committed'], ownerId: null, currency: null }, currencies: C });
    expect(r.rows).toHaveLength(1);
    expect(r.rows[0].share).toBe(100);
  });
});

describe('clientFilterOptions', () => {
  it('lists the stages, owners and currencies of the open deals', () => {
    const o = clientFilterOptions([
      deal('a', 'SIP', 1, { currency: 'GBP' }),
      deal('b', 'Committed', 1, { ownerId: 'o2', ownerName: 'Bob' }),
      deal('c', 'Canceled', 1, { ownerId: 'o3', ownerName: 'Gone', currency: 'USD' }),
      deal('d', 'SIP', 1, { ownerId: null, ownerName: null }),
    ]);
    expect(o.stages).toEqual(['Committed', 'SIP']);
    expect(o.owners).toEqual([{ id: 'o1', name: 'Ada Lovelace' }, { id: 'o2', name: 'Bob' }]);
    expect(o.currencies).toEqual(['EUR', 'GBP']);
  });
});

describe('names with markup', () => {
  it('are returned as text, untouched', () => {
    const r = run({
      deals: [deal('<i>p</i>', 'Committed', 1, { clientId: 'c7', clientName: '<u>k</u>', ownerName: '<s>o</s>' })],
      pots: [clientPot('pc', 'c1', '<b>x</b>', 1)],
    });
    expect(r.rows[0].name).toBe('<b>x</b>');
    expect(r.noPot.clients[0].name).toBe('<u>k</u>');
    expect(r.noPot.clients[0].proposals[0].name).toBe('<i>p</i>');
    expect(r.noPot.clients[0].proposals[0].ownerName).toBe('<s>o</s>');
  });
});
