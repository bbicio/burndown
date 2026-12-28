// js/lib/pipeline-clients.js
// Pure rules for the Clients tab of pipeline-reporting.html: filters, the assignment of each deal to one POT,
// the By client rows (POTs, special POTs, No POT, total, control row) and the By owner rows.
// Spec 2026-12-23 pipeline-reporting-c6a-clients, section 4. Bridged onto `window` for classic scripts.
import { achievement } from './master-pipelines.js?v=2';
import { formatMoney } from './money.js?v=8';
import { formatDayText } from './dates.js?v=9';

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

function daysFields(d, stageSince) {
  const s = (stageSince || {})[d.costGridId];
  if (!s || !s.recorded || s.days === null || s.days === undefined) return { daysText: '—', daysTitle: 'Not recorded' };
  return {
    daysText: `${s.days} ${s.days === 1 ? 'day' : 'days'}`,
    daysTitle: `In ${d.stage} since ${formatDayText(s.day)}`,
  };
}

function proposalRows(deals, currencies, stageSince) {
  return [...deals]
    .sort((a, b) => (STAGE_RANK[a.stage] - STAGE_RANK[b.stage])
      || ((b.feeEur || 0) - (a.feeEur || 0))
      || cmpName(a.proposalName, b.proposalName))
    .map((d) => ({
      costGridId: d.costGridId,
      versionId: d.versionId,
      href: `/costgrid.html?cgId=${encodeURIComponent(d.costGridId)}&verId=${encodeURIComponent(d.versionId)}`,
      ...daysFields(d, stageSince),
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

export function clientsByPot({ deals, pots, clientGroups, filters, pipelineTarget, currencies, stageSince = {} }) {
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
      proposals: proposalRows(own, currencies, stageSince),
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
      proposals: proposalRows(c.list, currencies, stageSince),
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

// potId -> the projects of the POT: a client POT takes its client's, a group POT those of the group's clients that
// have no POT of their own, a special POT none. Ordered by code, then name.
export function projectsByPot(projects, pots, clientGroups) {
  const groups = clientGroups || {};
  const potList = pots || [];
  const clientsWithPot = new Set(potList.filter((p) => p.kind === 'client' && p.clientId).map((p) => p.clientId));
  const entry = (p) => ({
    id: p.id,
    label: `${p.code} ${p.name}`,
    status: p.status,
    href: `/portfolio.html?projectId=${encodeURIComponent(p.id)}`,
  });
  const order = (a, b) => cmpName(a.code, b.code) || cmpName(a.name, b.name);
  const out = new Map();
  for (const pot of potList) {
    let own = [];
    if (pot.kind === 'client') {
      own = (projects || []).filter((p) => p.clientId === pot.clientId);
    } else if (pot.kind === 'group') {
      own = (projects || []).filter((p) => p.clientId && !clientsWithPot.has(p.clientId) && groups[p.clientId] === pot.groupId);
    }
    out.set(pot.id, [...own].sort(order).map(entry));
  }
  return out;
}

const romeDay = (iso) => new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Europe/Rome', year: 'numeric', month: '2-digit', day: '2-digit',
}).format(new Date(iso));

function barParts(c, a, e, s, target) {
  if (!(target > 0)) return { c: 0, a: 0, e: 0, s: 0 };
  let room = 100;
  const out = {};
  for (const [k, v] of [['c', c], ['a', a], ['e', e], ['s', s]]) {
    const w = Math.min(round2((v / target) * 100), room);
    out[k] = w;
    room = round2(room - w);
  }
  return out;
}

// The model of the POT details drawer: the whole POT at the date, no page filter (Canceled out).
export function potDetails({ potId, deals, pots, clientGroups, stageSince = {}, currencies }) {
  const potList = pots || [];
  const pot = potList.find((p) => p.id === potId);
  if (!pot) return null;
  const open = applyFilters(deals, {});
  const assignment = assignDeals(open, potList, clientGroups);
  const own = open.filter((d) => assignment.get(d.costGridId) === potId);
  const stageSum = (stage) => sum(own.filter((d) => d.stage === stage), (d) => d.feeEur);
  const committed = stageSum('Committed');
  const anticipated = stageSum('Anticipated');
  const expected = stageSum('Expected');
  const sip = stageSum('SIP');
  const t = targetFields(pot.target, currencies);
  const ca = round2(committed + anticipated);
  const gap = t.target !== null ? Math.max(0, round2(t.target - ca)) : 0;
  const over = t.target !== null ? Math.max(0, round2(ca - t.target)) : 0;
  const proposals = proposalRows(own, currencies, stageSince);
  if (pot.kind === 'group') {
    const nameOf = new Map(own.map((d) => [d.costGridId, d.clientName || 'No client']));
    for (const p of proposals) p.clientName = nameOf.get(p.costGridId);
  }
  let memberText = 'Special';
  if (pot.kind === 'client') memberText = 'Client';
  else if (pot.kind === 'group') memberText = (pot.memberNames || []).join(', ');
  return {
    name: pot.name,
    kind: pot.kind,
    memberText,
    ...t,
    achievementPct: pot.kind === 'special' ? null : achievement(ca, t.target),
    committed,
    anticipated,
    expected,
    sip,
    committedText: money(committed, currencies),
    anticipatedText: money(anticipated, currencies),
    expectedText: money(expected, currencies),
    sipText: money(sip, currencies),
    bar: barParts(committed, anticipated, expected, sip, t.target),
    gap,
    over,
    gapText: t.target === null ? '—' : money(over > 0 ? over : gap, currencies),
    proposals,
    history: (pot.history || []).map((h) => ({
      dateText: formatDayText(romeDay(h.changedAt)),
      fromText: h.oldValue === null || h.oldValue === undefined ? '—' : money(h.oldValue, currencies),
      toText: money(h.newValue, currencies),
      by: h.changedByName || '',
      note: h.note || '',
    })),
  };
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
  window.projectsByPot = projectsByPot;
  window.potDetails = potDetails;
  window.clientFilterOptions = clientFilterOptions;
}
