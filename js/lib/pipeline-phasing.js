// js/lib/pipeline-phasing.js
// Pure rules for the Phasing tab of pipeline-reporting.html: the rows of a phasing reading joined with the deals
// (client) and POTs, filters, totals by currency, the deals without dates, the Forecast evolution series and the
// phone month bars. No Intl and no money formatting here: callers format with money.js.
// Spec 2026-12-29 pipeline-reporting-c7-phasing, section 4. Bridged onto `window` for classic scripts.
import { assignDeals } from './pipeline-clients.js?v=6';
import { weighAmount } from './pipeline-reporting-view.js?v=10';

const ACTIVE_STAGES = ['SIP', 'Expected', 'Anticipated', 'Committed'];
const MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const NO_CLIENT = '—';

const cmpName = (a, b) => String(a || '').localeCompare(String(b || ''), 'en');
const monthKeys = (year) => Array.from({ length: 12 }, (_, i) => `${year}-${String(i + 1).padStart(2, '0')}`);

// "2027-03-15" -> "Mar 15" (no year, no Intl).
function dayLabel(iso) {
  const s = String(iso || '').slice(0, 10);
  const mi = Number(s.slice(5, 7)) - 1;
  const d = Number(s.slice(8, 10));
  if (!(mi >= 0 && mi < 12) || !d) return s;
  return `${MONTH_NAMES[mi]} ${d}`;
}

export function phasingRows({ reading, deals, pots, clientGroups }) {
  const kind = reading?.kind === 'project' ? 'project' : 'proposal';
  const dealOf = new Map((deals || []).map((d) => [d.costGridId, d]));
  const potOf = assignDeals(deals || [], pots || [], clientGroups || {});
  const out = [];
  for (const e of reading?.entities || []) {
    if (e.stage === 'Canceled') continue;
    const d = dealOf.get(e.costGridId);
    const clientId = d && d.clientId ? d.clientId : null;
    out.push({
      key: e.entityId,
      kind,
      costGridId: e.costGridId,
      entityId: e.entityId,
      versionId: kind === 'proposal' ? e.entityId : null,
      name: e.name,
      stage: e.stage,
      currency: e.currency,
      currencyRate: e.currencyRate,
      phased: e.phased,
      clientId,
      clientName: clientId ? (d.clientName || NO_CLIENT) : NO_CLIENT,
      potId: d && potOf.has(e.costGridId) ? potOf.get(e.costGridId) : null,
      months: e.months || {},
    });
  }
  return out;
}

// stages: [] = all; stage, client and POT are ANDed.
export function filterPhasing(rows, { stages = [], clientId = '', potId = '' } = {}) {
  return (rows || []).filter((r) =>
    (!stages.length || stages.includes(r.stage))
    && (!clientId || r.clientId === clientId)
    && (!potId || r.potId === potId));
}

export function phasingStageCounts(rows) {
  const out = Object.fromEntries(ACTIVE_STAGES.map((s) => [s, 0]));
  for (const r of rows || []) if (r.stage in out) out[r.stage]++;
  return out;
}

// Clients and POTs present in the rows, by name. `pots` (the /pots answer) supplies the POT names.
export function phasingFilterOptions(rows, pots = []) {
  const clients = new Map();
  const potIds = new Set();
  for (const r of rows || []) {
    if (r.clientId && !clients.has(r.clientId)) clients.set(r.clientId, r.clientName);
    if (r.potId) potIds.add(r.potId);
  }
  const potName = new Map((pots || []).map((p) => [p.id, p.name]));
  return {
    clients: [...clients].map(([id, name]) => ({ id, name })).sort((a, b) => cmpName(a.name, b.name)),
    pots: [...potIds].filter((id) => potName.has(id)).map((id) => ({ id, name: potName.get(id) })).sort((a, b) => cmpName(a.name, b.name)),
  };
}

function emptyTotal(currency, months) {
  return { currency, count: 0, months: Object.fromEntries(months.map((m) => [m, 0])), total: 0 };
}

// mode 'eur': one EUR row from amountEur; 'orig': one row per currency from amountOriginal, EUR first.
// `weights` (null = real values) weighs every cell by the stage of its row.
export function phasingTotalsByCurrency(rows, months, mode, weights = null) {
  const list = rows || [];
  if (mode === 'orig') {
    const by = new Map();
    for (const r of list) {
      const cur = String(r.currency || 'EUR').trim() || 'EUR';
      if (!by.has(cur)) by.set(cur, emptyTotal(cur, months));
      const t = by.get(cur);
      t.count++;
      for (const mo of months) {
        const a = weighAmount(Number(r.months?.[mo]?.amountOriginal) || 0, r.stage, weights);
        t.months[mo] += a;
        t.total += a;
      }
    }
    return [...by.values()].sort((a, b) =>
      (a.currency === 'EUR' ? -1 : b.currency === 'EUR' ? 1 : a.currency.localeCompare(b.currency)));
  }
  const t = emptyTotal('EUR', months);
  for (const r of list) {
    t.count++;
    for (const mo of months) {
      const a = weighAmount(Number(r.months?.[mo]?.amountEur) || 0, r.stage, weights);
      t.months[mo] += a;
      t.total += a;
    }
  }
  return [t];
}

// One table cell: { amount (weighted), real } in EUR (mode 'eur') or the row's own currency (mode 'orig').
export function phasingCell(row, month, mode, weights = null) {
  const field = mode === 'orig' ? 'amountOriginal' : 'amountEur';
  const real = Number(row?.months?.[month]?.[field]) || 0;
  return { amount: weighAmount(real, row?.stage, weights), real };
}

// Proposals whose entity has no phasing in any month; feeEur comes from the deal of the same costGridId.
export function undatedDeals(rows, deals) {
  const dealOf = new Map((deals || []).map((d) => [d.costGridId, d]));
  return (rows || [])
    .filter((r) => r.kind === 'proposal' && r.phased === false)
    .map((r) => ({
      costGridId: r.costGridId,
      versionId: r.versionId,
      name: r.name,
      clientName: r.clientName,
      stage: r.stage,
      feeEur: Number(dealOf.get(r.costGridId)?.feeEur) || 0,
    }))
    .sort((a, b) => cmpName(a.name, b.name));
}

// The month-end snapshots with phasing that feed the Forecast, oldest first: dated inside the year and not after As of;
// for a year not started at As of, those of the 12 months before 1 January. On-request snapshots never.
export function forecastWindow(snapshots, { year, asOfIso }) {
  const jan1 = `${year}-01-01`;
  const lo = asOfIso < jan1 ? `${year - 1}-01-01` : jan1;
  const hiExclusive = asOfIso < jan1 ? jan1 : `${year + 1}-01-01`;
  return (snapshots || [])
    .filter((s) => {
      if (s.kind !== 'month_end' || !s.phasingRecorded) return false;
      const d = String(s.asOf || '').slice(0, 10);
      return d >= lo && d < hiExclusive && d <= asOfIso;
    })
    .sort((a, b) => String(a.asOf).slice(0, 10).localeCompare(String(b.asOf).slice(0, 10)));
}

// Last month of the year that is entirely before the month of As of; null when none.
function closedUntilOf(asOfIso, year) {
  const [y, mo] = String(asOfIso).slice(0, 7).split('-').map(Number);
  const prev = mo === 1 ? `${y - 1}-12` : `${y}-${String(mo - 1).padStart(2, '0')}`;
  if (prev > `${year}-12`) return `${year}-12`;
  if (prev < `${year}-01`) return null;
  return prev;
}

function pointsOf(reading, months, filters, ctx, weights) {
  const rows = filterPhasing(phasingRows({ reading, ...ctx }), filters);
  return months.map((month) => ({
    month,
    amountEur: rows.reduce((sum, r) => sum + phasingCell(r, month, 'eur', weights).amount, 0),
  }));
}

const WEIGHT_KEYS = ['sip', 'expected', 'anticipated', 'committed'];
function sameWeights(a, b) {
  if (!a || !b) return !a && !b;
  return WEIGHT_KEYS.every((k) => a[k] === b[k]);
}

// main: the As of reading, weighed with `weights`; others: [{ id, asOf, reading }] the Forecast snapshots (see
// forecastWindow), each weighed with lineWeights[id] (falls back to `weights`). weightsDiffer: a line's weights
// are not those of the As of line.
export function forecastSeries({ main, others, asOfIso, year, filters, deals, pots, clientGroups, weights = null, lineWeights = {} }) {
  const months = monthKeys(year);
  const ctx = { deals, pots, clientGroups };
  const lw = (id) => (lineWeights && id in lineWeights ? lineWeights[id] : weights);
  return {
    months,
    main: {
      label: `As of ${dayLabel(asOfIso)}`,
      closedUntil: closedUntilOf(asOfIso, year),
      points: pointsOf(main, months, filters, ctx, weights),
    },
    lines: (others || []).map((o) => ({
      id: o.id,
      label: `As of ${dayLabel(o.asOf)}`,
      points: pointsOf(o.reading, months, filters, ctx, lw(o.id)),
    })),
    weightsDiffer: (others || []).some((o) => !sameWeights(lw(o.id), weights)),
  };
}

// Phone bars: EUR per month over the given rows; past = before the month of As of.
export function monthBars(rows, months, asOfIso, weights = null) {
  const asOfMonth = String(asOfIso).slice(0, 7);
  const totals = phasingTotalsByCurrency(rows, months, 'eur', weights)[0];
  return months.map((month) => ({ month, amountEur: totals.months[month], past: month < asOfMonth }));
}

// The rows with a positive real EUR amount in the month (so Total and Weighted list the same deals; a weight of 0
// leaves the row at 0), largest shown amount first (name breaks ties); realEur is the unweighted amount.
export function monthProposals(rows, month, weights = null) {
  return (rows || [])
    .map((r) => {
      const c = phasingCell(r, month, 'eur', weights);
      return { ...r, amountEur: c.amount, realEur: c.real };
    })
    .filter((r) => r.realEur > 0)
    .sort((a, b) => (b.amountEur - a.amountEur) || cmpName(a.name, b.name));
}

// Sold vs planned: two independent sets of rows (no matching), always EUR, each cell weighed by its row's stage.
// mode 'cumulative': proposals/projects accumulate over the months; 'monthly': the month's value.
// difference = projects - proposals on the basis of the point; totals sum the whole period.
export function soldVsPlannedSeries({ proposalRows, projectRows, months, weights = null, mode = 'cumulative' }) {
  const sumOf = (rows, month) => (rows || []).reduce((s, r) => s + phasingCell(r, month, 'eur', weights).amount, 0);
  let accP = 0;
  let accJ = 0;
  const out = months.map((month) => {
    const proposalsMonth = sumOf(proposalRows, month);
    const projectsMonth = sumOf(projectRows, month);
    accP += proposalsMonth;
    accJ += projectsMonth;
    const proposals = mode === 'monthly' ? proposalsMonth : accP;
    const projects = mode === 'monthly' ? projectsMonth : accJ;
    return { month, proposals, projects, proposalsMonth, projectsMonth, difference: projects - proposals };
  });
  return { months: out, totals: { proposals: accP, projects: accJ, difference: accJ - accP } };
}

if (typeof window !== 'undefined') {
  Object.assign(window, {
    phasingRows, filterPhasing, phasingStageCounts, phasingFilterOptions, phasingTotalsByCurrency, undatedDeals,
    forecastWindow, forecastSeries, monthBars, monthProposals, phasingCell, soldVsPlannedSeries,
  });
}
