// js/lib/pipeline-year-grid.js
// Pure model of the "Movements over the year" grid of pipeline-reporting.html: rows, sort, filters and cell titles
// from the answer of GET /api/pipeline-reporting/year-grid. Spec 2026-12-22 pipeline-reporting-e2, sections 4-5.
// Bridged onto `window` for classic scripts.
import { formatMoney } from './money.js?v=8';
import { weighAmount } from './pipeline-reporting-view.js?v=10';

const MONTH_LABELS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const STAGE_RANK = { Committed: 0, Anticipated: 1, Expected: 2, SIP: 3, Canceled: 4 };
const STAGE_WORD = { SIP: 'SIP', Expected: 'Expected', Anticipated: 'Anticipated', Committed: 'Committed', Canceled: 'Lost' };
const STAGE_SHORT = { SIP: 'SIP', Expected: 'Exp', Anticipated: 'Ant', Committed: 'Com', Canceled: 'Lost' };
const STAGE_COMPACT = { SIP: 'S', Expected: 'E', Anticipated: 'A', Committed: 'C', Canceled: 'L' };
const SORTS = ['stage', 'fee', 'months', 'name'];

const hasData = (m) => m && (m.source === 'snapshot' || m.source === 'today');

// Consecutive data columns, newest backwards from the most recent one where the deal has a cell,
// holding the deal's current stage. Unrecorded months are skipped; a null cell in a data column ends the run.
export function monthsInStage(deal, months) {
  const cells = (deal && deal.cells) || [];
  const stage = deal && deal.current && deal.current.stage;
  let i = months.length - 1;
  while (i >= 0 && !(hasData(months[i]) && cells[i])) i--;
  let n = 0;
  for (; i >= 0; i--) {
    if (!hasData(months[i])) continue;
    const c = cells[i];
    if (!c || c.stage !== stage) break;
    n++;
  }
  return n;
}

// Names and clients order without regard to case or accents, like the server.
const text = (a, b) => String(a).localeCompare(String(b), 'en', { sensitivity: 'base' });
const byName = (a, b) => text(a.name, b.name);

function compare(sort) {
  // the fee orders as shown: the weighted one in Weighted
  if (sort === 'fee') return (a, b) => b.sortEur - a.sortEur || byName(a, b);
  if (sort === 'months') return (a, b) => b.monthsInStage - a.monthsInStage || b.sortEur - a.sortEur || byName(a, b);
  if (sort === 'name') return (a, b) => byName(a, b);
  const group = (r) => (r.left ? 5 : STAGE_RANK[r.currentStage] ?? 4);
  return (a, b) => group(a) - group(b) || b.sortEur - a.sortEur || byName(a, b);
}

function buildCell(c, m, label, currency, currencies, before) {
  const word = m.baseline ? 'Baseline' : m.isToday ? 'Today' : label;
  if (!hasData(m)) {
    return { kind: 'unrecorded', stage: null, short: null, compact: null, feeChanged: false, title: `${word}: no month-end snapshot` };
  }
  if (!c && before) {
    return { kind: 'before', stage: null, short: null, compact: null, feeChanged: false, title: `${word}: not in the pipeline yet` };
  }
  if (!c) {
    return { kind: 'absent', stage: null, short: null, compact: null, feeChanged: false, title: `${word}: not in the pipeline` };
  }
  // the fee of a month is in the currency of that month, which a currency change leaves different from the deal's current one
  const fee = formatMoney(c.feeOriginal, c.currency || currency, currencies);
  return {
    kind: 'stage',
    stage: c.stage,
    short: STAGE_SHORT[c.stage] || c.stage,
    compact: STAGE_COMPACT[c.stage] || String(c.stage).charAt(0),
    feeChanged: !!c.feeChanged,
    title: `${word}: ${STAGE_WORD[c.stage] || c.stage}, ${fee}${c.feeChanged ? ', fee changed' : ''}`,
  };
}

export function yearGridRows(grid, { sort, stages, client, currencies, weights = null } = {}) {
  // An upcoming year has a leading baseline column ("Baseline", the live pipeline) before January.
  const baseline = !!(grid && grid.baseline);
  const gm = [
    ...(baseline ? [{ month: 0, source: 'today', baseline: true }] : []),
    ...((grid && grid.months) || []),
  ];
  const months = gm.map((m, i) => (m.baseline
    ? { month: 0, label: 'Baseline', source: 'today', isToday: true, baseline: true }
    : {
      month: m.month,
      label: m.source === 'today' ? 'Today' : MONTH_LABELS[(m.month || i + 1) - 1],
      source: m.source,
      isToday: m.source === 'today',
    }));
  let last = -1;
  months.forEach((m, i) => { if (hasData(m)) last = i; });

  const all = ((grid && grid.deals) || []).map((d) => {
    const cells = baseline ? [d.baselineCell || null, ...(d.cells || [])] : (d.cells || []);
    const first = cells.findIndex((c) => !!c);
    const left = last >= 0 && !cells[last];
    const cur = d.current || {};
    const realText = formatMoney(cur.feeEur, 'EUR', currencies, { rounded: true });
    // the fee of the deal's current stage, weighed with the current weights when given
    const shown = weights ? formatMoney(weighAmount(Number(cur.feeEur) || 0, cur.stage, weights), 'EUR', currencies, { rounded: true }) : realText;
    return {
      costGridId: d.costGridId,
      name: d.name,
      clientId: d.clientId == null ? 'none' : d.clientId,
      clientName: d.clientName == null ? '—' : d.clientName,
      feeEur: Number(cur.feeEur) || 0,
      sortEur: weights ? weighAmount(Number(cur.feeEur) || 0, cur.stage, weights) : Number(cur.feeEur) || 0,
      feeText: realText,
      feeShown: shown,
      feeTitle: weights ? `${shown} weighted · ${realText} real` : realText,
      currentStage: cur.stage,
      left,
      monthsInStage: monthsInStage({ current: d.current, cells }, gm),
      cells: months.map((m, i) => buildCell(cells[i], m, m.baseline ? 'Baseline' : MONTH_LABELS[(m.month || i + 1) - 1], d.currency, currencies, first < 0 || i < first)),
    };
  });

  const clientMap = new Map();
  for (const r of all) if (!clientMap.has(r.clientId)) clientMap.set(r.clientId, r.clientName);
  const clients = [...clientMap].filter(([id]) => id !== 'none').map(([id, name]) => ({ id, name }))
    .sort((a, b) => text(a.name, b.name));
  if (clientMap.has('none')) clients.push({ id: 'none', name: 'No client' });

  const picked = Array.isArray(stages) && stages.length ? new Set(stages) : null;
  const filtered = all.filter((r) => {
    if (client != null && r.clientId !== client) return false;
    if (picked && !picked.has(r.left ? 'left' : r.currentStage)) return false;
    return true;
  });
  filtered.sort(compare(SORTS.includes(sort) ? sort : 'stage'));

  const rows = filtered.map(({ feeEur, sortEur, clientId, ...r }) => r);
  return { months, rows, clients, total: all.length, shown: rows.length };
}

if (typeof window !== 'undefined') {
  window.yearGridRows = yearGridRows;
  window.monthsInStage = monthsInStage;
}
