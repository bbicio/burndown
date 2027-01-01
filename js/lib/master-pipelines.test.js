import { describe, it, expect } from 'vitest';
import {
  parseMdpUrl, buildMdpUrl, resolvePot, potCountByYear, achievement, gapToTarget, outsidePotCommitted,
  potClientIds, availableTargets, mdpDrawerDismiss,
} from './master-pipelines.js';

describe('parseMdpUrl / buildMdpUrl', () => {
  it('reads each level', () => {
    expect(parseMdpUrl('')).toEqual({ year: null, pot: null });
    expect(parseMdpUrl('?year=2026')).toEqual({ year: 2026, pot: null });
    expect(parseMdpUrl('?year=2026&pot=abc')).toEqual({ year: 2026, pot: 'abc' });
  });
  it('rejects invalid pieces', () => {
    expect(parseMdpUrl('?year=abc')).toEqual({ year: null, pot: null });
    expect(parseMdpUrl('?year=1999')).toEqual({ year: null, pot: null });
    expect(parseMdpUrl('?pot=abc')).toEqual({ year: null, pot: null });
  });
  it('ignores the old phasing parameter and keeps the pot', () => {
    expect(parseMdpUrl('?year=2026&phasing=project')).toEqual({ year: 2026, pot: null });
    expect(parseMdpUrl('?year=2026&pot=abc&phasing=proposal')).toEqual({ year: 2026, pot: 'abc' });
    expect(parseMdpUrl('?year=2026&phasing=x')).toEqual({ year: 2026, pot: null });
    expect(parseMdpUrl('?phasing=proposal')).toEqual({ year: null, pot: null });
  });
  it('round-trips', () => {
    for (const s of [{}, { year: 2026 }, { year: 2026, pot: 'abc' }]) {
      expect(parseMdpUrl(buildMdpUrl(s))).toEqual({ year: s.year ?? null, pot: s.pot ?? null });
    }
    expect(buildMdpUrl({})).toBe('');
    expect(buildMdpUrl({ year: 2026 })).toBe('?year=2026');
    expect(buildMdpUrl({ year: 2026, pot: 'x' })).toBe('?year=2026&pot=x');
    expect(buildMdpUrl({ year: 2026, phasing: 'proposal' })).toBe('?year=2026');
  });
});

describe('the phasing switch is gone', () => {
  it('the module no longer bridges the phasing entries switch', () => {
    expect(window['MD_PHASING_' + 'ENTRIES_ENABLED']).toBeUndefined();
  });
});

describe('resolvePot / potCountByYear', () => {
  const pots = [{ id: 'a', year: 2026 }, { id: 'b', year: 2026 }, { id: 'c', year: 2025 }];
  it('finds a POT or returns null for a missing / other-year id', () => {
    expect(resolvePot(pots, 'b')).toBe(pots[1]);
    expect(resolvePot(pots, 'zzz')).toBeNull();
    expect(resolvePot(pots.filter(p => p.year === 2026), 'c')).toBeNull();
    expect(resolvePot(pots, null)).toBeNull();
  });
  it('counts per year', () => {
    expect(potCountByYear(pots)).toEqual({ 2026: 2, 2025: 1 });
    expect(potCountByYear([])).toEqual({});
  });
});

describe('achievement / gapToTarget / outsidePotCommitted', () => {
  it('achievement is a whole percent, null without a target', () => {
    expect(achievement(50, 0)).toBeNull();
    expect(achievement(50, -1)).toBeNull();
    expect(achievement(50, Infinity)).toBeNull();
    expect(achievement(306670, 510000)).toBe(60);
  });
  it('gap and over', () => {
    expect(gapToTarget(510000, 298170)).toEqual({ gap: 211830, over: 0 });
    expect(gapToTarget(60000, 60020)).toEqual({ gap: 0, over: 20 });
  });
  it('outside-POT Committed', () => {
    const summary = [{ pipeline: 'Committed', count: 3, total: 90040 }, { pipeline: 'SIP', count: 1, total: 5 }];
    const pots = [{ committed_total: 60020 }, { committed_total: 21520 }];
    expect(outsidePotCommitted(summary, pots)).toBe(8500);
    expect(outsidePotCommitted(summary, [{ committed_total: 90040 }])).toBeNull();
    // float residue below one cent is not an amount outside the POTs
    expect(outsidePotCommitted([{ pipeline: 'Committed', total: 0.3 }], [{ committed_total: 0.1 }, { committed_total: 0.2 }])).toBeNull();
    expect(outsidePotCommitted(summary, [{ committed_total: 100000 }])).toBeNull();
    expect(outsidePotCommitted([], pots)).toBeNull();
  });
});

describe('potClientIds', () => {
  const groups = [{ id: 'g1', clients: [{ id: 'c1' }, { id: 'c2' }] }];
  it('client, group and General POTs', () => {
    expect([...potClientIds({ client_id: 'c9' }, groups)]).toEqual(['c9']);
    expect([...potClientIds({ client_group_id: 'g1' }, groups)].sort()).toEqual(['c1', 'c2']);
    expect(potClientIds({ special_label: 'New Biz' }, groups).size).toBe(0);
    expect(potClientIds({ client_group_id: 'gX' }, groups).size).toBe(0);
  });
});

describe('availableTargets', () => {
  const clients = [{ id: 'c2', name: 'Beta' }, { id: 'c1', name: 'Alpha' }, { id: 'c3', name: 'Gamma' }];
  const groups = [{ id: 'g2', name: 'Zed' }, { id: 'g1', name: 'Acme' }];
  it('client: specials, separator, then clients by name', () => {
    expect(availableTargets({ type: 'client', pots: [], clients, groups })).toEqual([
      { value: '__unassigned__', label: 'Unassigned / To be Identified' },
      { value: '__newbiz__', label: 'New Biz' },
      { value: '__sep__', label: '──────────', disabled: true },
      { value: 'c1', label: 'Alpha' }, { value: 'c2', label: 'Beta' }, { value: 'c3', label: 'Gamma' },
    ]);
  });
  it('hides targets that already have a POT', () => {
    const pots = [{ client_id: 'c1' }, { special_label: 'New Biz' }, { client_group_id: 'g2' }];
    const c = availableTargets({ type: 'client', pots, clients, groups }).map(o => o.value);
    expect(c).toEqual(['__unassigned__', '__sep__', 'c2', 'c3']);
    expect(availableTargets({ type: 'group', pots, clients, groups })).toEqual([{ value: 'g1', label: 'Acme' }]);
    const u = availableTargets({ type: 'client', pots: [{ special_label: 'Unassigned / To be Identified' }], clients, groups });
    expect(u.map(o => o.value)).not.toContain('__unassigned__');
  });
});

describe('mdpDrawerDismiss', () => {
  it('does nothing while a save is running', () => {
    expect(mdpDrawerDismiss({ potfShow: true, hasDetails: true, loading: true })).toBe('none');
  });
  it('does nothing while a save is running, even with the close button', () => {
    expect(mdpDrawerDismiss({ pyfShow: true, loading: true, closeAll: true })).toBe('none');
  });
  it('closes the whole drawer with the close button over the details', () => {
    expect(mdpDrawerDismiss({ potfShow: true, hasDetails: true, closeAll: true })).toBe('close-drawer');
  });
  it('closes the details when no form is open', () => {
    expect(mdpDrawerDismiss({ hasDetails: true })).toBe('close-drawer');
  });
  it('goes back to the details from the edit form', () => {
    expect(mdpDrawerDismiss({ potfShow: true, hasDetails: true })).toBe('back-to-details');
  });
  it('closes a POT form opened on its own', () => {
    expect(mdpDrawerDismiss({ potfShow: true })).toBe('close-form');
  });
  it('closes the new-year form', () => {
    expect(mdpDrawerDismiss({ pyfShow: true })).toBe('close-form');
  });
  it('closes the drawer with the close button over the new-year form', () => {
    expect(mdpDrawerDismiss({ pyfShow: true, closeAll: true })).toBe('close-drawer');
  });
  it('does nothing when nothing is open', () => {
    expect(mdpDrawerDismiss({})).toBe('none');
  });
});

