// js/lib/pipeline-evolution-series.js
// Pure model of the Evolution views of pipeline-reporting.html: the twelve months of a year (January to
// December), each with its stage amounts and shares, Lost, the target in force and the on-request snapshots
// of the month; plus the text of a column's detail (popover, pinned detail, bottom sheet).
// Native ES module with a window bridge; read the bridge only after DOMContentLoaded.
import { formatMoney } from './money.js?v=8';
import { formatDayText } from './dates.js?v=10';

const STACK = ['Committed', 'Anticipated', 'Expected', 'SIP'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

const cents = (n) => Math.round(n * 100) / 100;
const cmp = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
const shortDay = (iso) => formatDayText(iso).replace(/, \d{4}$/, '');
const pad = (n) => String(n).padStart(2, '0');
const lastDayOf = (year, month) => `${year}-${pad(month)}-${pad(new Date(Date.UTC(year, month, 0)).getUTCDate())}`;
const monthOf = (iso) => Number(String(iso).slice(5, 7));
const yearOf = (iso) => Number(String(iso).slice(0, 4));

// The revision in force at a date among the non-scheduled ones: latest effectiveDate <= date, then latest enteredAt.
export function targetInForce(targets, date) {
  const revisions = (targets || []).filter(t => t.status !== 'scheduled')
    .sort((a, b) => cmp(a.effectiveDate, b.effectiveDate) || cmp(String(a.enteredAt), String(b.enteredAt)));
  let found = null;
  for (const r of revisions) if (r.effectiveDate <= date) found = r;
  return found ? found.amount : null;
}

// The four open stages (Committed first) with amount (Weighted: total x weight / 100 to the cent) and share.
function readStages(reading, weighted) {
  const amounts = STACK.map((stage) => {
    const total = reading.stages[stage].total;
    const w = reading.weights[stage.toLowerCase()];
    return { stage, amount: weighted ? cents(total * w / 100) : total };
  });
  const total = cents(amounts.reduce((s, x) => s + x.amount, 0));
  const stages = amounts.map(x => ({ stage: x.stage, amount: x.amount, share: total > 0 ? x.amount / total : null }));
  const lostAmount = reading.stages.Canceled ? reading.stages.Canceled.total : 0;
  return { stages, total, lostAmount };
}

const lostOf = (total, lostAmount) => ({
  amount: lostAmount, share: total + lostAmount > 0 ? lostAmount / (total + lostAmount) : null,
});

function emptyStages() {
  return STACK.map(stage => ({ stage, amount: 0, share: null }));
}

export function buildEvolutionSeries({ year, currentYear, todayIso, snapshots, today, targets, reading, includeOnRequest, showLost, upcoming }) {
  const weighted = reading === 'weighted';
  const isCurrentYear = year === currentYear;
  const list = (snapshots || []).slice().sort((a, b) => cmp(a.asOf, b.asOf) || cmp(String(a.takenAt), String(b.takenAt)));
  const todayMonth = isCurrentYear && todayIso && yearOf(todayIso) === year ? monthOf(todayIso) : 0;

  const months = MONTHS.map((label, i) => {
    const month = i + 1;
    // later (by takenAt) wins when a month has two month_end snapshots
    const own = list.filter(s => s.kind === 'month_end' && yearOf(s.asOf) === year && monthOf(s.asOf) === month).pop() || null;
    let source = null;
    let src = null;
    let asOf = null;
    let snapshotId = null;
    if (own) { source = 'snapshot'; src = own; asOf = own.asOf; snapshotId = own.id; }
    else if (month === todayMonth && today) { source = 'today'; src = today; asOf = todayIso; snapshotId = 'today'; }

    const targetDate = source === 'today' ? todayIso : lastDayOf(year, month);
    const target = targetInForce(targets, targetDate);

    let stages = emptyStages();
    let total = 0;
    let lost = null;
    let weights = null;
    if (src) {
      const r = readStages(src, weighted);
      stages = r.stages; total = r.total; weights = src.weights;
      if (showLost) lost = lostOf(total, r.lostAmount);
    }

    const onRequest = !includeOnRequest ? [] : list
      .filter(s => s.kind === 'on_request' && yearOf(s.asOf) === year && monthOf(s.asOf) === month)
      .map((s) => {
        const r = readStages(s, weighted);
        return {
          id: s.id, asOf: s.asOf, label: s.label, takenAt: s.takenAt, stages: r.stages, total: r.total,
          lost: showLost ? lostOf(r.total, r.lostAmount) : null, weights: s.weights,
          target: targetInForce(targets, s.asOf),
        };
      });

    return { month, label, source, asOf, snapshotId, takenAt: source === 'snapshot' ? src.takenAt : null, stages, total, lost, weights, target, onRequest };
  });

  // An upcoming year has no month yet: its Baseline is the live reading, read like a month with data.
  let baseline = null;
  if (upcoming && today) {
    const r = readStages(today, weighted);
    baseline = {
      kind: 'baseline', label: 'Baseline', source: 'today', snapshotId: 'today', asOf: todayIso,
      stages: r.stages, total: r.total, lost: showLost ? lostOf(r.total, r.lostAmount) : null,
      weights: today.weights, target: null, onRequest: [],
    };
  }

  return { months, isCurrentYear, hasData: months.some(m => m.source !== null), baseline };
}

// Text of a month or an on-request item: { title, rows, totalText, targetText, gapText }.
export function columnDetail(item, { reading, mix, currencies } = {}) {
  const money = (n) => formatMoney(n, 'EUR', currencies, { rounded: true });
  const weighted = reading === 'weighted';
  let title;
  if (item.kind === 'baseline') title = 'Baseline · ' + shortDay(item.asOf);
  else if (item.source === 'today') title = 'Today · ' + shortDay(item.asOf);
  else if (item.source === 'snapshot') title = formatDayText(item.asOf);
  else if (item.month) title = item.label; // an empty month: its name
  else title = formatDayText(item.asOf) + (item.label ? ' · ' + item.label : ''); // an on-request item

  const rows = item.stages.map(s => ({
    stage: s.stage,
    amountText: money(s.amount),
    shareText: s.share === null ? '—' : Math.round(s.share * 100) + '%',
    weightText: weighted && item.weights ? item.weights[s.stage.toLowerCase()] + '%' : '',
  }));
  const hasTarget = item.target !== null && item.target !== undefined;
  let gapText = '';
  if (hasTarget) gapText = item.total >= item.target ? 'Over target' : money(item.target - item.total);
  return {
    title, rows, totalText: money(item.total),
    targetText: hasTarget ? money(item.target) : 'No target', gapText,
  };
}

if (typeof window !== 'undefined') {
  window.buildEvolutionSeries = buildEvolutionSeries;
  window.columnDetail = columnDetail;
  window.targetInForce = targetInForce;
}
