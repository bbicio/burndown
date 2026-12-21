// js/lib/pipeline-evolution-chart.js
// Pure model of the evolution chart of pipeline-reporting.html: columns, scale, target steps, milestones,
// scheduled change, weight markers. Coordinates are in units of the viewBox that `chartBox(width)` returns
// for the measured card width (`CHART_BOX` before the first measure).
// Native ES module with a window bridge; read the bridge only after DOMContentLoaded.
import { formatMoney, formatMoneyCompact } from './money.js?v=8';
import { formatDayText } from './dates.js?v=9';

export const CHART_BOX = { width: 1000, height: 300, left: 64, right: 880, top: 36, bottom: 260 };
// The box for a measured card width: 1 unit = 1 CSS px, so the labels keep their size at every width.
// Under 700 units the chart is compact: smaller margins, a shorter plot, "Today" and a compact end label.
export const COMPACT_BELOW = 700;
export function chartBox(width) {
  if (!(width > 0)) return CHART_BOX;
  if (width >= COMPACT_BELOW) return { width, height: 300, left: 64, right: width - 120, top: 36, bottom: 260 };
  return { width, height: 230, left: 40, right: width - 56, top: 30, bottom: 196 };
}

// The width the page keeps after a measure: a change of 2 px or less is ignored, and a compact chart goes back to
// full only once the card is wider than COMPACT_BELOW by more than a scrollbar (the taller chart may be what
// adds the scrollbar), so the chart cannot flip back and forth near the switch.
const SCROLLBAR_GAP = 24;
export function nextChartWidth(prev, measured) {
  if (!(measured > 0)) return prev;
  const wasCompact = prev > 0 && prev < COMPACT_BELOW;
  const target = wasCompact && measured >= COMPACT_BELOW && measured < COMPACT_BELOW + SCROLLBAR_GAP
    ? COMPACT_BELOW - 1 : measured;
  return prev > 0 && Math.abs(target - prev) <= 2 ? prev : target;
}

const STACK = ['Committed', 'Anticipated', 'Expected', 'SIP'];
const WEIGHT_ORDER = ['sip', 'expected', 'anticipated', 'committed'];
const MAX_COLUMNS = 12;
const MAX_COLUMN_WIDTH = 56;

const shortDay = (iso) => formatDayText(iso).replace(/, \d{4}$/, '');
const cents = (n) => Math.round(n * 100) / 100;
const weightsText = (w) => WEIGHT_ORDER.map(k => w[k]).join(' · ');
const sameWeights = (a, b) => WEIGHT_ORDER.every(k => a[k] === b[k]);
const cmp = (a, b) => (a < b ? -1 : a > b ? 1 : 0);

// Smallest 1, 2 or 5 times a power of ten that is >= raw.
function niceMax(raw) {
  if (!(raw > 0)) return 1;
  const p = Math.pow(10, Math.floor(Math.log10(raw)));
  const m = raw / p;
  const step = [1, 2, 5, 10].find(s => m <= s * (1 + 1e-9));
  return step * p;
}

function stageValues(reading, weighted) {
  return STACK.map((stage) => {
    const total = reading.stages[stage].total;
    const w = reading.weights[stage.toLowerCase()];
    return { stage, value: weighted ? cents(total * w / 100) : total };
  });
}

// Revisions of the target, oldest first by (effectiveDate, enteredAt); scheduled ones apart.
function splitTargets(targets) {
  const all = (targets || []).slice().sort((a, b) =>
    cmp(a.effectiveDate, b.effectiveDate) || cmp(String(a.enteredAt), String(b.enteredAt)));
  return {
    revisions: all.filter(t => t.status !== 'scheduled'),
    scheduled: all.filter(t => t.status === 'scheduled'),
  };
}

// The revision in force at a date: latest effectiveDate <= date, then latest enteredAt.
function inForce(revisions, date) {
  let found = null;
  for (const r of revisions) if (r.effectiveDate <= date) found = r;
  return found;
}

export function buildEvolutionChart({ snapshots, today, targets, reading, asOf, currencies, width }) {
  const weighted = reading === 'weighted';
  const box = chartBox(width);
  const phone = box.width < COMPACT_BELOW;
  const money = (n) => formatMoney(n, 'EUR', currencies, { rounded: true });
  const compact = (n) => formatMoneyCompact(n, 'EUR', currencies);
  const { revisions, scheduled } = splitTargets(targets);
  const hasTarget = revisions.length + scheduled.length > 0;

  const monthEnds = (snapshots || [])
    .filter(s => s.kind === 'month_end')
    .sort((a, b) => cmp(a.asOf, b.asOf) || cmp(String(a.takenAt), String(b.takenAt)))
    .slice(-MAX_COLUMNS);
  const sources = monthEnds.map(s => ({ id: s.id, isToday: false, date: s.asOf, r: s }))
    .concat([{ id: 'today', isToday: true, date: today.asOf, r: today }]);
  const n = sources.length;

  const nextScheduled = scheduled.length ? scheduled[0] : null;
  const slots = n + (nextScheduled ? 1 : 0);
  const slot = (box.right - box.left) / slots;
  const colW = Math.min(slot * 0.6, MAX_COLUMN_WIDTH);
  const todayX = box.left + n * slot;
  const centerOf = (i) => box.left + slot * (i + 0.5);

  const items = sources.map((src) => {
    const segs = stageValues(src.r, weighted);
    const value = cents(segs.reduce((s, x) => s + x.value, 0));
    const tgt = inForce(revisions, src.date);
    return { src, segs, value, tgt };
  });

  // scale
  let maxVal = 0;
  for (const it of items) maxVal = Math.max(maxVal, it.value, it.tgt ? it.tgt.amount : 0);
  if (nextScheduled) maxVal = Math.max(maxVal, nextScheduled.amount);
  const max = niceMax(maxVal * 1.1);
  const k = (box.bottom - box.top) / max;
  const yOf = (v) => box.bottom - v * k;
  const ticks = [0, 1, 2, 3].map(i => {
    const v = max * i / 3;
    return { y: yOf(v), label: compact(v) };
  });

  const columns = items.map((it, i) => {
    let acc = 0;
    const segments = it.segs.map((s) => {
      acc += s.value;
      return { stage: s.stage, value: s.value, y: yOf(acc), height: s.value * k };
    });
    const dateText = it.src.isToday ? (phone ? 'Today' : 'Today · ' + shortDay(it.src.date)) : shortDay(it.src.date);
    const kind = weighted ? 'Weighted' : 'Total';
    return {
      id: it.src.id, isToday: it.src.isToday, dateText, valueText: compact(it.value), value: it.value,
      x: centerOf(i) - colW / 2, width: colW, hitX: centerOf(i) - slot / 2, hitW: slot, segments,
      selected: it.src.id === asOf,
      ariaLabel: dateText + ': ' + kind + ' amount ' + money(it.value) + ', target '
        + (it.tgt ? money(it.tgt.amount) : 'none') + '. ' + (it.src.isToday ? 'View today' : 'View this snapshot'),
    };
  });

  // target line
  let target = null;
  if (hasTarget) {
    const steps = [];
    items.forEach((it, i) => {
      if (!it.tgt) return;
      steps.push({
        x1: i === 0 ? box.left : box.left + slot * i,
        x2: box.left + slot * (i + 1),
        y: yOf(it.tgt.amount),
      });
    });

    // milestones: a non-initial revision dated after column i-1 and up to column i, on the step between them
    const milestones = [];
    for (let i = 1; i < n; i++) {
      const prevDate = items[i - 1].src.date;
      const date = items[i].src.date;
      const group = revisions.map((r, idx) => ({ r, idx }))
        .filter(({ r, idx }) => idx > 0 && r.effectiveDate > prevDate && r.effectiveDate <= date);
      group.forEach(({ r, idx }, j) => {
        const old = revisions[idx - 1].amount;
        milestones.push({
          x: box.left + slot * i + (j - (group.length - 1) / 2) * 12,
          y: yOf(r.amount),
          label: shortDay(r.effectiveDate) + ' · ' + compact(old) + ' → ' + compact(r.amount),
          title: r.reason || '',
        });
      });
    }

    let sched = null;
    if (nextScheduled) {
      const cur = items[n - 1].tgt;
      const x = box.left + slot * (n + 0.5);
      const label = 'Scheduled · ' + shortDay(nextScheduled.effectiveDate) + ' · '
        + (cur ? compact(cur.amount) + ' → ' : '') + compact(nextScheduled.amount);
      sched = {
        x1: todayX, x2: x, y: yOf(cur ? cur.amount : nextScheduled.amount), x,
        label, title: nextScheduled.reason || '', dateText: shortDay(nextScheduled.effectiveDate),
      };
    }
    const now = items[n - 1].tgt;
    target = {
      steps, milestones, scheduled: sched,
      endLabel: now ? (phone ? compact(now.amount) : 'Target ' + money(now.amount)) : null,
      endY: now ? yOf(now.amount) : null,
    };
  }

  const weightMarkers = [];
  if (weighted) {
    for (let i = 0; i + 1 < n; i++) {
      const a = items[i].src.r.weights;
      const b = items[i + 1].src.r.weights;
      if (!sameWeights(a, b)) {
        weightMarkers.push({
          x: box.left + slot * (i + 1),
          title: 'Weights changed: ' + weightsText(a) + ' → ' + weightsText(b),
        });
      }
    }
  }

  return { columns, ticks, max, target, weightMarkers, todayX, box };
}

if (typeof window !== 'undefined') {
  window.CHART_BOX = CHART_BOX;
  window.chartBox = chartBox;
  window.nextChartWidth = nextChartWidth;
  window.buildEvolutionChart = buildEvolutionChart;
}
