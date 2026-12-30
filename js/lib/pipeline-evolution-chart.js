// js/lib/pipeline-evolution-chart.js
// Pure model of the evolution chart of pipeline-reporting.html: the twelve month bands of a year (from
// `buildEvolutionSeries`), scale, Mix, thin on-request columns, target steps, milestones, scheduled change,
// weight markers. Coordinates are in units of the viewBox that `chartBox(width)` returns
// for the measured card width (`CHART_BOX` before the first measure).
// Native ES module with a window bridge; read the bridge only after DOMContentLoaded.
import { formatMoney, formatMoneyCompact } from './money.js?v=8';
import { formatDayText } from './dates.js?v=10';
import { targetInForce } from './pipeline-evolution-series.js?v=3';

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

const WEIGHT_ORDER = ['sip', 'expected', 'anticipated', 'committed'];
const MAX_COLUMN_WIDTH = 56;
const MONTH_NAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September',
  'October', 'November', 'December'];
const THIN_WIDTH = 6;
const THIN_GAP = 1;
const THIN_SEP = 4;    // between the month column and the first on-request column
const BAND_PAD = 2;    // inside the band edges

export const shortDay = (iso) => formatDayText(iso).replace(/, \d{4}$/, '');
const weightsText = (w) => WEIGHT_ORDER.map(k => w[k]).join(' · ');
const sameWeights = (a, b) => WEIGHT_ORDER.every(k => a[k] === b[k]);
const cmp = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
export const pct = (share) => Math.round(share * 100) + '%';
const daysIn = (year, month) => new Date(Date.UTC(year, month, 0)).getUTCDate();

// Smallest 1, 2 or 5 times a power of ten that is >= raw.
export function niceMax(raw) {
  if (!(raw > 0)) return 1;
  const p = Math.pow(10, Math.floor(Math.log10(raw)));
  const m = raw / p;
  const step = [1, 2, 5, 10].find(s => m <= s * (1 + 1e-9));
  return step * p;
}

// The ticks of an amount scale (0-100% in Mix) for a plot box and a scale maximum; shared with the Lines view.
export function scaleTicks({ mix, max, box, compact }) {
  const yOf = (v) => box.bottom - v * (box.bottom - box.top) / max;
  // Round amounts: niceMax is 1, 2 or 5 times a power of ten, so four steps (five when it starts with 5) land on round values.
  // A scale of one euro or less (nothing to draw) keeps only the zero.
  const steps = max <= 1 ? 0 : (Math.abs(max / Math.pow(10, Math.floor(Math.log10(max))) - 5) < 1e-9 ? 5 : 4);
  const amounts = steps === 0 ? [0] : Array.from({ length: steps + 1 }, (_, i) => max * i / steps);
  return (mix ? [0, 25, 50, 75, 100] : amounts).map(v => ({
    y: yOf(v), label: mix ? v + '%' : compact(v),
  }));
}

// Revisions of the target, oldest first by (effectiveDate, enteredAt); scheduled ones apart. Which revision is in
// force at a date is decided only by `targetInForce` of the series module.
function splitTargets(targets) {
  const all = (targets || []).slice().sort((a, b) =>
    cmp(a.effectiveDate, b.effectiveDate) || cmp(String(a.enteredAt), String(b.enteredAt)));
  return {
    revisions: all.filter(t => t.status !== 'scheduled'),
    scheduled: all.filter(t => t.status === 'scheduled'),
  };
}

// Thin on-request columns of one month band.
// The month column keeps the left of the band (monthWidth wide); the thin columns stand in the free space to its
// right, in the order of their days, never over the month column or its value label.
function placeOnRequest(items, bandLeft, slot, monthWidth) {
  const start = bandLeft + BAND_PAD + monthWidth + THIN_SEP;
  const room = bandLeft + slot - BAND_PAD - start;
  const w = Math.min(THIN_WIDTH, Math.max(1.5, (room - (items.length - 1) * THIN_GAP) / items.length));
  return items.map((o, j) => ({ x: start + j * (w + THIN_GAP), width: w }));
}

export function buildEvolutionChart({ series, targets, reading, mix, asOf, currencies, width, year }) {
  const weighted = reading === 'weighted';
  const box = chartBox(width);
  const phone = box.width < COMPACT_BELOW;
  const money = (n) => formatMoney(n, 'EUR', currencies, { rounded: true });
  const compact = (n) => formatMoneyCompact(n, 'EUR', currencies);
  const { revisions, scheduled } = splitTargets(targets);
  const nextScheduled = !mix && scheduled.length ? scheduled[0] : null;
  const hasTarget = !mix && revisions.length + scheduled.length > 0;
  // An upcoming year's Baseline is the first band, before the twelve months; band indexes below count it.
  const base = series.baseline ? { ...series.baseline, month: 0, onRequest: series.baseline.onRequest || [] } : null;
  const off = base ? 1 : 0;
  const list = base ? [base, ...series.months] : series.months;
  const n = list.length;

  // A scheduled revision dated inside the year sits on its month band; one dated after December gets a slot of its own.
  const y0 = year || firstYear(series.months);
  const schedIdx = nextScheduled && y0 && Number(nextScheduled.effectiveDate.slice(0, 4)) === y0
    ? Number(nextScheduled.effectiveDate.slice(5, 7)) - 1 : null;
  const slots = n + (nextScheduled && schedIdx === null ? 1 : 0);
  const slot = (box.right - box.left) / slots;
  const colW = Math.min(slot * 0.6, MAX_COLUMN_WIDTH);
  const bandLeft = (i) => box.left + slot * i;
  const monthToday = series.months.findIndex(m => m.source === 'today');
  const todayIndex = monthToday >= 0 ? monthToday + off : -1;
  const todayX = todayIndex >= 0 ? bandLeft(todayIndex + 1) : null;
  const separatorX = base ? bandLeft(1) : null;
  // The solid steps run up to this band (exclusive): the scheduled month's, or one more when it is Today's, whose
  // band keeps the step in force that its aria-label states.
  const schedBand = schedIdx === null ? null : schedIdx + off;
  const stopIdx = schedBand === null ? n : schedBand + (schedBand === todayIndex ? 1 : 0);

  // scale: amounts, or 0-100 in Mix
  let max;
  if (mix) {
    max = 100;
  } else {
    let maxVal = 0;
    for (const m of list) {
      maxVal = Math.max(maxVal, m.total, m.target || 0);
      for (const o of m.onRequest) maxVal = Math.max(maxVal, o.total);
    }
    if (nextScheduled) maxVal = Math.max(maxVal, nextScheduled.amount);
    max = niceMax(maxVal * 1.1);
  }
  const k = (box.bottom - box.top) / max;
  const yOf = (v) => box.bottom - v * k;
  const ticks = scaleTicks({ mix, max, box, compact });

  // stacked segments of a month or an on-request item
  const segmentsOf = (stages, total) => {
    if (mix ? !(total > 0) : false) return [];
    let acc = 0;
    return stages.map((s) => {
      const value = mix ? (s.share === null ? 0 : s.share * 100) : s.amount;
      acc += value;
      return {
        stage: s.stage, value, y: yOf(acc), height: value * k,
        share: s.share, shareText: s.share === null ? '' : pct(s.share),
      };
    });
  };

  const columns = list.map((m, i) => {
    const has = m.source !== null;
    const isBase = m === base;
    const isToday = m.source === 'today' && !isBase;
    const live = m.source === 'today';
    let dateText = '';
    if (isToday) dateText = phone ? 'Today' : 'Today · ' + shortDay(m.asOf);
    else if (has) dateText = shortDay(m.asOf);
    const name = isBase ? 'Baseline' : MONTH_NAMES[m.month - 1];
    let ariaLabel;
    if (!has) {
      ariaLabel = name + ': no data';
    } else {
      const parts = m.stages.map(s => s.stage + ' ' + (mix ? (s.share === null ? '—' : pct(s.share)) : money(s.amount)));
      parts.push((weighted ? 'Weighted ' : 'Total ') + money(m.total));
      if (!mix) parts.push('target ' + (m.target !== null ? money(m.target) : 'none'));
      ariaLabel = name + ': ' + parts.join(', ') + '. ' + (live ? 'View today' : 'View this snapshot');
    }
    const left = bandLeft(i);
    const beside = m.onRequest.length > 0;   // the month column makes room for the on-request columns
    const monthW = beside ? Math.min(colW, slot * 0.5) : colW;
    const onRequest = beside ? placeOnRequest(m.onRequest, left, slot, monthW).map((p, j) => {
      const o = m.onRequest[j];
      return {
        id: o.id, x: p.x, width: p.width, segments: segmentsOf(o.stages, o.total),
        title: shortDay(o.asOf) + (o.label ? ' · ' + o.label : ''), selected: o.id === asOf,
      };
    }) : [];
    return {
      month: m.month, label: m.label, dateText, ...(isBase ? { kind: 'baseline', sub: dateText } : {}), source: m.source, id: m.snapshotId,
      x: beside ? left + BAND_PAD : left + slot / 2 - colW / 2, width: monthW, hitX: left, hitW: slot,
      segments: has ? segmentsOf(m.stages, m.total) : [],
      valueText: !has ? '' : mix ? (m.total > 0 ? '100%' : '') : compact(m.total),
      selected: m.snapshotId !== null && m.snapshotId === asOf,
      isToday, ariaLabel, onRequest,
    };
  });

  // target line
  let target = null;
  if (hasTarget) {
    const steps = [];
    list.forEach((m, i) => {
      if (m.target === null || i >= stopIdx) return;
      steps.push({ x1: bandLeft(i), x2: bandLeft(i + 1), y: yOf(m.target) });
    });

    // milestones: a non-initial revision dated in month i, on the step of that band
    const milestones = [];
    for (let i = 0; i < series.months.length && y0; i++) {
      const prefix = y0 + '-' + String(i + 1).padStart(2, '0');
      const group = revisions.map((r, idx) => ({ r, idx }))
        .filter(({ r, idx }) => idx > 0 && r.effectiveDate.slice(0, 7) === prefix);
      group.forEach(({ r, idx }, j) => {
        const old = revisions[idx - 1].amount;
        milestones.push({
          x: bandLeft(i + off) + slot / 2 + (j - (group.length - 1) / 2) * 12,
          y: yOf(r.amount),
          label: shortDay(r.effectiveDate) + ' · ' + compact(old) + ' → ' + compact(r.amount),
          title: r.reason || '',
        });
      });
    }

    // the target in force "now": Today's month if drawn, else the last month
    const now = list[todayIndex >= 0 ? todayIndex : n - 1].target;
    let sched = null;
    if (nextScheduled) {
      const cur = targetInForce(targets, '9999-12-31');
      const inYear = schedIdx !== null;
      const x = bandLeft(inYear ? schedBand : n) + slot / 2;
      const label = 'Scheduled · ' + shortDay(nextScheduled.effectiveDate) + ' · '
        + (cur !== null ? compact(cur) + ' → ' : '') + compact(nextScheduled.amount);
      sched = {
        x1: bandLeft(inYear ? stopIdx : n), x2: inYear ? bandLeft(n) : x,
        anchor: inYear && schedIdx < series.months.length / 2 ? 'start' : 'end',
        labelX: inYear && schedIdx < series.months.length / 2 ? x - 10 : x + 10,
        y: yOf(inYear || cur === null ? nextScheduled.amount : cur), x, amount: nextScheduled.amount,
        label, title: nextScheduled.reason || '', dateText: inYear ? '' : shortDay(nextScheduled.effectiveDate),
        monthIndex: schedIdx, stopIndex: inYear ? stopIdx : null,
      };
    }
    target = {
      steps, milestones, scheduled: sched,
      endLabel: now !== null ? (phone ? compact(now) : 'Target ' + money(now)) : null,
      endY: now !== null ? yOf(now) : null,
      endX: box.right, endSub: null, endTitle: null,
    };
    // with a scheduled revision inside the year the line that reaches the right margin is the dashed scheduled level: the label names it
    if (schedIdx !== null && stopIdx < n) {
      const from = shortDay(nextScheduled.effectiveDate);
      target.endY = sched.y;
      target.endLabel = phone ? compact(sched.amount) : 'Target ' + money(sched.amount);
      target.endSub = phone ? null : 'from ' + from;   // the margin holds one short line on a phone, two on a wide chart
      target.endTitle = 'Target ' + money(sched.amount) + ' from ' + from;
    }
  }

  // weight markers: between a month with data and the next one with data whose weights differ
  const weightMarkers = [];
  if (weighted && !mix) {
    let prev = null;
    list.forEach((m, i) => {
      if (!m.weights) return;
      if (prev && !sameWeights(prev.weights, m.weights)) {
        weightMarkers.push({
          x: (columns[prev.i].x + columns[prev.i].width / 2 + columns[i].x + columns[i].width / 2) / 2,
          title: 'Weights changed: ' + weightsText(prev.weights) + ' → ' + weightsText(m.weights),
        });
      }
      prev = { i, weights: m.weights };
    });
  }

  return { months: columns, ticks, max, target, weightMarkers, todayX, separatorX, box };
}

function firstYear(list) {
  for (const m of list) {
    if (m.asOf) return Number(m.asOf.slice(0, 4));
    if (m.onRequest.length) return Number(m.onRequest[0].asOf.slice(0, 4));
  }
  return 0;
}

if (typeof window !== 'undefined') {
  window.CHART_BOX = CHART_BOX;
  window.chartBox = chartBox;
  window.nextChartWidth = nextChartWidth;
  window.buildEvolutionChart = buildEvolutionChart;
}
