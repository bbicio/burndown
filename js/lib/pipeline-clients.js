// js/lib/pipeline-clients.js
// Pure rules for the Clients tab of pipeline-reporting.html: filters, the assignment of each deal to one POT,
// the By client rows (POTs, special POTs, No POT, total, control row) and the By owner rows.
// Spec 2026-12-23 pipeline-reporting-c6a-clients, section 4. Bridged onto `window` for classic scripts.
import { achievement } from './master-pipelines.js?v=2';
import { formatMoney } from './money.js?v=8';

const OPEN_STAGES = ['SIP', 'Expected', 'Anticipated', 'Committed'];
const STAGE_RANK = { Committed: 0, Anticipated: 1, Expected: 2, SIP: 3 };

const cmpName = (a, b) => String(a || '').localeCompare(String(b || ''), 'en');
const round2 = (n) => Math.round(n * 100) / 100;
const sum = (list, pick) => list.reduce((s, x) => round2(s + (pick(x) || 0)), 0);

function money(n, currencies) {
  return formatMoney(n, 'EUR', currencies, { rounded: true });
}

// Open deals (Canceled out), then the chosen stages, owner and currency.
export function applyFilters(deals, filters = {}) {
  const stages = Array.isArray(filters.stages) ? filters.stages : [];
  const ownerId = filters.ownerId || null;
  const currency = filters.currency || null;
  return (deals || []).filter((d) => d
    && OPEN_STAGES.includes(d.stage)
    && (stages.length === 0 || stages.includes(d.stage))
    && (ownerId === null || d.ownerId === ownerId)
    && (currency === null || d.currency === currency));
}

function hasFilters(filters = {}) {
  return (Array.isArray(filters.stages) && filters.stages.length > 0)
    || !!filters.ownerId || !!filters.currency;
}

// costGridId -> potId | null: the client POT, else the POT of the client's group of today, else No POT.
export function assignDeals(deals, pots, clientGroups) {
  const byClient = new Map();
  const byGroup = new Map();
  for (const p of pots || []) {
    if (p.kind === 'client' && p.clientId) byClient.set(p.clientId, p.id);
    else if (p.kind === 'group' && p.groupId) byGroup.set(p.groupId, p.id);
  }
  const groups = clientGroups || {};
  const out = new Map();
  for (const d of deals || []) {
    let potId = null;
    if (d.clientId && byClient.has(d.clientId)) potId = byClient.get(d.clientId);
    else if (d.clientId && groups[d.clientId] && byGroup.has(groups[d.clientId])) potId = byGroup.get(groups[d.clientId]);
    out.set(d.costGridId, potId);
  }
  return out;
}

function proposalRows(deals, currencies) {
  return [...deals]
    .sort((a, b) => (STAGE_RANK[a.stage] - STAGE_RANK[b.stage])
      || ((b.feeEur || 0) - (a.feeEur || 0))
      || cmpName(a.proposalName, b.proposalName))
    .map((d) => ({
      costGridId: d.costGridId,
      name: d.proposalName,
      ownerName: d.ownerName || 'No owner',
      stage: d.stage,
      feeText: money(d.feeEur || 0, currencies),
      title: d.currency && d.currency !== 'EUR'
        ? `${formatMoney(d.feeOriginal, d.currency, currencies, { rounded: true })} · ${d.currency}`
        : '',
    }));
}

function amounts(deals, currencies) {
  const committed = sum(deals.filter((d) => d.stage === 'Committed'), (d) => d.feeEur);
  const anticipated = sum(deals.filter((d) => d.stage === 'Anticipated'), (d) => d.feeEur);
  const total = sum(deals, (d) => d.feeEur);
  return {
    committed,
    anticipated,
    total,
    committedText: money(committed, currencies),
    anticipatedText: money(anticipated, currencies),
    totalText: money(total, currencies),
  };
}

function targetFields(target, currencies) {
  const t = Number.isFinite(Number(target)) && target !== null ? Number(target) : null;
  return { target: t, targetText: t === null ? '—' : money(t, currencies) };
}

function dealsLabel(n) {
  return `${n} ${n === 1 ? 'deal' : 'deals'}`;
}

export function clientsByPot({ deals, pots, clientGroups, filters, pipelineTarget, currencies }) {
  const potList = pots || [];
  const filtered = applyFilters(deals, filters);
  const assignment = assignDeals(filtered, potList, clientGroups);

  const dealsOf = new Map();
  const noPotDeals = [];
  for (const d of filtered) {
    const potId = assignment.get(d.costGridId);
    if (potId === null || potId === undefined) { noPotDeals.push(d); continue; }
    if (!dealsOf.has(potId)) dealsOf.set(potId, []);
    dealsOf.get(potId).push(d);
  }

  const rows = [];
  for (const p of potList) {
    if (p.kind !== 'client' && p.kind !== 'group') continue;
    const own = dealsOf.get(p.id) || [];
    const hasTarget = p.target !== null && p.target !== undefined && Number(p.target) !== 0;
    if (own.length === 0 && !hasTarget) continue;
    const a = amounts(own, currencies);
    const t = targetFields(p.target, currencies);
    const sub = p.kind === 'group'
      ? ['Group', ...(((p.memberNames || []).length) ? [(p.memberNames || []).join(', ')] : []), dealsLabel(own.length)].join(' · ')
      : `Client · ${dealsLabel(own.length)}`;
    rows.push({
      potId: p.id,
      kind: p.kind,
      name: p.name,
      sub,
      currencies: [...new Set(own.map((d) => d.currency).filter((c) => c && c !== 'EUR'))].sort(),
      ...t,
      ...a,
      achievementPct: achievement(a.committed + a.anticipated, t.target),
      proposals: proposalRows(own, currencies),
    });
  }
  rows.sort((a, b) => (b.total - a.total) || cmpName(a.name, b.name));

  const specials = potList
    .filter((p) => p.kind === 'special')
    .map((p) => {
      const t = targetFields(p.target, currencies);
      return {
        potId: p.id,
        kind: 'special',
        name: p.name,
        sub: 'Special POT',
        currencies: [],
        ...t,
        ...amounts([], currencies),
        achievementPct: achievement(0, t.target),
        proposals: [],
      };
    })
    .sort((a, b) => cmpName(a.name, b.name));

  const byClient = new Map();
  for (const d of noPotDeals) {
    const key = d.clientId || null;
    if (!byClient.has(key)) byClient.set(key, { clientId: key, name: d.clientName || 'No client', list: [] });
    byClient.get(key).list.push(d);
  }
  const clients = [...byClient.values()]
    .map((c) => ({
      clientId: c.clientId,
      name: c.name,
      deals: c.list.length,
      ...amounts(c.list, currencies),
      proposals: proposalRows(c.list, currencies),
    }))
    .sort((a, b) => (b.total - a.total) || cmpName(a.name, b.name));
  const noPot = {
    clientCount: clients.length,
    dealCount: noPotDeals.length,
    ...amounts(noPotDeals, currencies),
    clients,
  };

  const totalTarget = sum([...rows, ...specials], (r) => r.target);
  const all = amounts(filtered, currencies);
  const total = {
    target: totalTarget,
    targetText: money(totalTarget, currencies),
    committed: all.committed,
    anticipated: all.anticipated,
    total: all.total,
    committedText: all.committedText,
    anticipatedText: all.anticipatedText,
    totalText: all.totalText,
    equalsPipeline: !hasFilters(filters),
  };

  let control = null;
  if (pipelineTarget !== null && pipelineTarget !== undefined && Number.isFinite(Number(pipelineTarget))) {
    const potTargets = sum(potList, (p) => p.target);
    const unallocated = round2(Number(pipelineTarget) - potTargets);
    const mismatch = unallocated !== 0;
    const u = money(unallocated, currencies);
    const pt = money(Number(pipelineTarget), currencies);
    const tt = money(potTargets, currencies);
    control = {
      unallocated,
      pipelineTarget: Number(pipelineTarget),
      potTargets,
      mismatch,
      text: `Unallocated target ${u} = Pipeline target ${pt} − POT targets ${tt}.`
        + (mismatch ? ' POT targets no longer add up to the pipeline target.' : ''),
    };
  }

  return { rows, specials, noPot, total, control };
}

function initialsOf(name) {
  const words = String(name || '').trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return '—';
  return words.slice(0, 2).map((w) => w[0].toUpperCase()).join('');
}

export function clientsByOwner({ deals, filters, currencies }) {
  const filtered = applyFilters(deals, filters);
  const groups = new Map();
  for (const d of filtered) {
    const key = d.ownerId || null;
    if (!groups.has(key)) groups.set(key, { ownerId: key, ownerName: d.ownerName || 'No owner', list: [] });
    groups.get(key).list.push(d);
  }
  const grand = sum(filtered, (d) => d.feeEur);
  const rows = [...groups.values()]
    .map((g) => {
      const a = amounts(g.list, currencies);
      return {
        ownerId: g.ownerId,
        ownerName: g.ownerName,
        initials: g.ownerId === null && g.ownerName === 'No owner' ? '—' : initialsOf(g.ownerName),
        deals: g.list.length,
        ...a,
        share: grand > 0 ? Math.round((a.total / grand) * 100) : 0,
      };
    })
    .sort((a, b) => (b.total - a.total) || cmpName(a.ownerName, b.ownerName));
  const a = amounts(filtered, currencies);
  return { rows, total: { deals: filtered.length, ...a, share: grand > 0 ? 100 : 0 } };
}

// Stages, owners and currencies present among the open deals, for the filter menus.
export function clientFilterOptions(deals) {
  const open = (deals || []).filter((d) => d && OPEN_STAGES.includes(d.stage));
  const stages = ['Committed', 'Anticipated', 'Expected', 'SIP'].filter((s) => open.some((d) => d.stage === s));
  const owners = new Map();
  for (const d of open) if (d.ownerId && !owners.has(d.ownerId)) owners.set(d.ownerId, d.ownerName || 'No owner');
  return {
    stages,
    owners: [...owners.entries()].map(([id, name]) => ({ id, name })).sort((a, b) => cmpName(a.name, b.name)),
    currencies: [...new Set(open.map((d) => d.currency).filter(Boolean))].sort(),
  };
}

if (typeof window !== 'undefined') {
  window.applyFilters = applyFilters;
  window.assignDeals = assignDeals;
  window.clientsByPot = clientsByPot;
  window.clientsByOwner = clientsByOwner;
  window.clientFilterOptions = clientFilterOptions;
}
