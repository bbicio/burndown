import { describe, it, expect } from 'vitest';
import {
  applyFilters, assignDeals, clientsByPot, clientsByOwner, clientFilterOptions, potDetails,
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
  deals: [], pots: [], clientGroups: {}, filters: NO_FILTERS, pipelineTarget: null, currencies: C, stageSince: {}, ...over,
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

describe('proposal links and days in stage', () => {
  it('builds the cost grid link with encoded ids', () => {
    const d = deal('a', 'Committed', 100, { costGridId: 'cg a/1', versionId: 'v&2' });
    const r = run({ deals: [d], pots: [clientPot('pc', 'c1', 'Acme', 1)] });
    expect(r.rows[0].proposals[0].versionId).toBe('v&2');
    expect(r.rows[0].proposals[0].href).toBe('/costgrid.html?cgId=cg%20a%2F1&verId=v%262');
  });

  it('words the days, with the not recorded fallback', () => {
    const d0 = deal('a', 'Committed', 400, { costGridId: 'g0' });
    const d1 = deal('b', 'Committed', 300, { costGridId: 'g1' });
    const d12 = deal('c', 'Committed', 200, { costGridId: 'g12' });
    const dn = deal('d', 'Committed', 100, { costGridId: 'gn' });
    const stageSince = {
      g0: { day: '2026-12-01', days: 0, recorded: true },
      g1: { day: '2026-11-30', days: 1, recorded: true },
      g12: { day: '2026-11-19', days: 12, recorded: true },
    };
    const r = run({ deals: [d0, d1, d12, dn], pots: [clientPot('pc', 'c1', 'Acme', 1)], stageSince });
    const p = r.rows[0].proposals;
    expect(p.map((x) => x.daysText)).toEqual(['0 days', '1 day', '12 days', '—']);
    expect(p[0].daysTitle).toBe('In Committed since Dec 1, 2026');
    expect(p[3].daysTitle).toBe('Not recorded');
  });

  it('also applies to the proposals of a No POT client', () => {
    const d = deal('a', 'Anticipated', 50, { costGridId: 'gx', clientId: 'c9', clientName: 'Zed' });
    const r = run({ deals: [d], stageSince: { gx: { day: '2026-12-01', days: 5, recorded: true } } });
    const p = r.noPot.clients[0].proposals[0];
    expect(p.daysText).toBe('5 days');
    expect(p.daysTitle).toBe('In Anticipated since Dec 1, 2026');
    expect(p.href).toBe('/costgrid.html?cgId=gx&verId=' + encodeURIComponent(d.versionId));
  });

  it('shows not recorded when stageSince is absent', () => {
    const r = run({ deals: [deal('a', 'SIP', 1)], pots: [clientPot('pc', 'c1', 'Acme', 1)] });
    expect(r.rows[0].proposals[0].daysText).toBe('—');
  });

  it('uses the member names received for the group sub', () => {
    const r = run({
      deals: [deal('a', 'SIP', 1, { clientId: 'c2' })],
      pots: [groupPot('pg', 'g1', 'Grp', 1, ['Beta', 'Gamma'])],
      clientGroups: { c2: 'g1' },
    });
    expect(r.rows[0].sub).toBe('Group · Beta, Gamma · 1 deal');
  });
});

describe('potDetails projects under the proposals', () => {
  const pots = [{ ...clientPot('pc1', 'c1', 'Acme', 1000), history: [] }];
  const prj = (id, code, name, versionIds, extra = {}) => ({
    id, code, name, status: 'Started', clientId: 'c1', versionIds, programId: null, programName: null, ...extra,
  });
  const da = deal('Prop A', 'Committed', 10);
  const db = deal('Prop B', 'Committed', 5);
  const run = (projects) => potDetails({
    potId: 'pc1', deals: [da, db], pots, clientGroups: {}, stageSince: {}, projects, currencies: C,
  });
  const of = (d, deal0) => d.proposals.find((p) => p.costGridId === deal0.costGridId).projects;

  it('lists under each proposal the projects of its own version only', () => {
    const d = run([prj('p1', 'A-1', 'One', [da.versionId]), prj('p2', 'B-1', 'Two', [db.versionId]), prj('p3', 'C-1', 'Three', ['other'])]);
    expect(of(d, da).map((p) => p.id)).toEqual(['p1']);
    expect(of(d, db).map((p) => p.id)).toEqual(['p2']);
  });

  it('shows a project linked to two versions under both and orders by code then name', () => {
    const d = run([
      prj('p1', 'B-2', 'Zeta', [da.versionId, db.versionId]),
      prj('p2', 'B-1', 'Alpha', [da.versionId]),
      prj('p3', 'B-1', 'Aardvark', [da.versionId]),
    ]);
    expect(of(d, da).map((p) => p.id)).toEqual(['p3', 'p2', 'p1']);
    expect(of(d, db).map((p) => p.id)).toEqual(['p1']);
  });

  it('leaves the list empty without projects and tolerates a missing projects argument', () => {
    expect(of(run([]), da)).toEqual([]);
    const d = potDetails({ potId: 'pc1', deals: [da], pots, clientGroups: {}, stageSince: {}, currencies: C });
    expect(d.proposals[0].projects).toEqual([]);
  });

  it('builds label as the name with the code in parentheses, the name alone without a code, the status and the reporting link', () => {
    const d = run([
      prj('a b/1', null, 'No code', [da.versionId], { status: 'Completed' }),
      prj('p2', '', 'Blank code', [db.versionId]),
    ]);
    expect(of(d, da)[0]).toEqual({
      id: 'a b/1', label: 'No code', status: 'Completed', href: '/portfolio.html?projectId=a%20b%2F1', program: null,
    });
    expect(of(d, db)[0].label).toBe('Blank code');
    const withCode = run([prj('p3', 'ACM-1', 'Alpha', [da.versionId])]);
    expect(of(withCode, da)[0].label).toBe('Alpha (ACM-1)');
  });

  it('builds the programme link from the programme uid', () => {
    const d = run([prj('p1', 'A-1', 'One', [da.versionId], {
      programId: 'prg 1/x', programUid: '11111111-2222-3333-4444-555555555555', programName: 'Prog',
    })]);
    expect(of(d, da)[0].program).toEqual({
      id: 'prg 1/x', name: 'Prog', href: '/program.html?programId=11111111-2222-3333-4444-555555555555',
    });
  });

  it('returns markup in a name as plain text', () => {
    const d = run([prj('p1', '<i>C</i>', '<b>N</b>', [da.versionId])]);
    expect(of(d, da)[0].label).toBe('<b>N</b> (<i>C</i>)');
  });

  it('gives a special POT no proposals and so no projects', () => {
    const sp = [{ ...specialPot('ps', 'Misc', 1), history: [] }];
    const d = potDetails({ potId: 'ps', deals: [da], pots: sp, clientGroups: {}, stageSince: {}, projects: [prj('p1', 'A', 'B', [da.versionId])], currencies: C });
    expect(d.proposals).toEqual([]);
  });
});

describe('potDetails', () => {
  const pots = [
    { ...clientPot('pc1', 'c1', 'Acme', 4000000), history: [] },
    { ...groupPot('pg', 'g1', 'Grp', 1000, ['Beta', 'Gamma']), history: [] },
    {
      ...specialPot('ps', 'Misc', 500),
      history: [
        { changedAt: '2026-11-30T23:30:00Z', oldValue: null, newValue: 500, note: '<b>x</b>', changedByName: '<i>Ann</i>' },
      ],
    },
  ];
  const base = (over) => potDetails({
    potId: 'pc1', deals: [], pots, clientGroups: { c2: 'g1' }, stageSince: {}, currencies: C, ...over,
  });

  it('returns null for an unknown POT', () => {
    expect(base({ potId: 'nope' })).toBeNull();
  });

  it('computes the whole POT, gap and bar', () => {
    const d = base({
      deals: [
        deal('a', 'Committed', 900000),
        deal('b', 'Anticipated', 1100000),
        deal('c', 'Expected', 400000),
        deal('d', 'SIP', 200000),
        deal('e', 'Canceled', 777),
      ],
    });
    expect(d.name).toBe('Acme');
    expect(d.kind).toBe('client');
    expect(d.memberText).toBe('Client');
    expect([d.committed, d.anticipated, d.expected, d.sip]).toEqual([900000, 1100000, 400000, 200000]);
    expect(d.committedText).toBe(eur(900000));
    expect(d.achievementPct).toBe(50);
    expect(d.gap).toBe(2000000);
    expect(d.over).toBe(0);
    expect(d.gapText).toBe(eur(2000000));
    expect(d.bar).toEqual({ c: 22.5, a: 27.5, e: 10, s: 5 });
    expect(d.proposals).toHaveLength(4);
  });

  it('is the whole POT whatever the page filters are', () => {
    const deals = [deal('a', 'Committed', 10, { ownerId: 'o9' }), deal('b', 'SIP', 5)];
    expect(base({ deals }).proposals).toHaveLength(2);
  });

  it('reports over target with a bar capped at 100', () => {
    const d = base({
      deals: [deal('a', 'Committed', 3000000), deal('b', 'Anticipated', 2000000), deal('c', 'SIP', 1000000)],
    });
    expect(d.over).toBe(1000000);
    expect(d.gap).toBe(0);
    expect(d.bar.c + d.bar.a + d.bar.e + d.bar.s).toBe(100);
    expect(d.bar.s).toBe(0);
  });

  it('has no achievement and an empty bar without target', () => {
    const d = base({
      potId: 'pc1',
      pots: [{ ...clientPot('pc1', 'c1', 'Acme', null), history: [] }],
      deals: [deal('a', 'Committed', 10)],
    });
    expect(d.achievementPct).toBeNull();
    expect(d.targetText).toBe('—');
    expect(d.bar).toEqual({ c: 0, a: 0, e: 0, s: 0 });
    expect(d.gap).toBe(0);
  });

  it('names the client on the proposals of a group POT and joins the members', () => {
    const d = base({
      potId: 'pg',
      deals: [deal('a', 'Committed', 10, { clientId: 'c2', clientName: 'Beta' })],
    });
    expect(d.memberText).toBe('Beta, Gamma');
    expect(d.proposals[0].clientName).toBe('Beta');
  });

  it('gives a special POT its history, no proposals and no achievement', () => {
    const d = base({ potId: 'ps', deals: [deal('a', 'Committed', 10)] });
    expect(d.memberText).toBe('Special');
    expect(d.proposals).toEqual([]);
    expect(d.achievementPct).toBeNull();
    expect(d.history).toEqual([
      { dateText: 'Dec 1, 2026', fromText: '—', toText: eur(500), by: '<i>Ann</i>', note: '<b>x</b>' },
    ]);
  });

  it('shows the from value when there was one and blanks a missing author', () => {
    const d = base({
      potId: 'ps',
      pots: [{ ...specialPot('ps', 'Misc', 600), history: [
        { changedAt: '2026-06-10T10:00:00Z', oldValue: 500, newValue: 600, note: null, changedByName: null },
      ] }],
    });
    expect(d.history[0].fromText).toBe(eur(500));
    expect(d.history[0].by).toBe('');
    expect(d.history[0].note).toBe('');
  });
});

describe('weighted totals', () => {
  const W = { sip: 10, expected: 50, anticipated: 80, committed: 100 };
  const deals = [
    deal('a', 'Committed', 100),
    deal('b', 'Anticipated', 100),
    deal('c', 'Expected', 100),
    deal('d', 'SIP', 100),
  ];
  const pots = [clientPot('p1', 'c1', 'Acme', 200)];

  it('adds weighted and weightedText to every total and keeps the real figures', () => {
    const r = run({ deals, pots, weights: W });
    const row = r.rows[0];
    expect(row.total).toBe(400);
    expect(row.weighted).toBe(100 + 80 + 50 + 10);
    expect(row.weightedText).toBe(eur(240));
    expect(row.committed).toBe(100);
    expect(row.anticipated).toBe(100);
    expect(r.total.weighted).toBe(240);
    expect(r.total.weightedText).toBe(eur(240));
  });

  it('leaves the POT achievement on real Committed + Anticipated', () => {
    const w = run({ deals, pots, weights: W }).rows[0].achievementPct;
    const real = run({ deals, pots, weights: null }).rows[0].achievementPct;
    expect(w).toBe(real);
  });

  it('weighs No POT and owner rows', () => {
    const r = run({ deals, pots: [], weights: W });
    expect(r.noPot.weighted).toBe(240);
    expect(r.noPot.clients[0].weighted).toBe(240);
    const o = clientsByOwner({ deals, filters: NO_FILTERS, currencies: C, weights: W });
    expect(o.rows[0].weighted).toBe(240);
    expect(o.rows[0].weightedText).toBe(eur(240));
    expect(o.total.weighted).toBe(240);
    expect(o.rows[0].total).toBe(400);
  });

  it('weighs the POT drawer and keeps its achievement', () => {
    const d = potDetails({ potId: 'p1', deals, pots, clientGroups: {}, currencies: C, weights: W });
    expect(d.weighted).toBe(240);
    expect(d.weightedText).toBe(eur(240));
    expect(d.achievementPct).toBe(potDetails({ potId: 'p1', deals, pots, clientGroups: {}, currencies: C }).achievementPct);
  });

  it('orders the rows by the weighted amount in Weighted and by the total otherwise', () => {
    const rowsOf = [
      deal('big', 'SIP', 1000, { clientId: 'c1', clientName: 'Acme', ownerId: 'o1', ownerName: 'Ada Lovelace' }),
      deal('small', 'Committed', 900, { clientId: 'c2', clientName: 'Birch', ownerId: 'o2', ownerName: 'Bob Blue' }),
    ];
    const ps = [clientPot('p1', 'c1', 'Acme', 0), clientPot('p2', 'c2', 'Birch', 0)];
    expect(run({ deals: rowsOf, pots: ps }).rows.map((r) => r.name)).toEqual(['Acme', 'Birch']);
    expect(run({ deals: rowsOf, pots: ps, weights: W }).rows.map((r) => r.name)).toEqual(['Birch', 'Acme']);
    expect(run({ deals: rowsOf, pots: [], weights: W }).noPot.clients.map((c) => c.name)).toEqual(['Birch', 'Acme']);
    const byOwner = (w) => clientsByOwner({ deals: rowsOf, filters: NO_FILTERS, currencies: C, weights: w }).rows.map((r) => r.ownerName);
    expect(byOwner(null)).toEqual(['Ada Lovelace', 'Bob Blue']);
    expect(byOwner(W)).toEqual(['Bob Blue', 'Ada Lovelace']);
  });
  it('without weights no weighted field exists', () => {
    const r = run({ deals, pots });
    expect(r.rows[0]).not.toHaveProperty('weighted');
    expect(r.total).not.toHaveProperty('weightedText');
  });
});
