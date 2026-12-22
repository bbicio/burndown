// js/lib/pipeline-evolution-lines.js
// Pure geometry of the "Lines" view of the Evolution card of pipeline-reporting.html: one line per open stage
// on the same scale, end labels, SIP dashed, on-request snapshots as hollow dots, an optional Lost line and the
// thin target step line (Amount only). Same viewBox and month bands as the Stacked chart (`chartBox(width)`);
// the band positions, hit areas and aria-labels come from `buildEvolutionChart`, so the wording is one.
// Stage colours are not in the geometry. Native ES module with a window bridge.
import { formatMoneyCompact } from './money.js?v=8';
import { buildEvolutionChart, niceMax, scaleTicks, shortDay, pct } from './pipeline-evolution-chart.js?v=12';

const STAGES = ['Committed', 'Anticipated', 'Expected', 'SIP'];
const LABEL_GAP = 16;

// y of each label: as close as possible to its point, at least LABEL_GAP apart, inside [top, bottom].
function spreadLabels(items, top, bottom) {
  const sorted = items.slice().sort((a, b) => a.y - b.y);
  for (let i = 0; i < sorted.length; i++) {
    sorted[i].ly = Math.max(sorted[i].y, top);
    if (i > 0) sorted[i].ly = Math.max(sorted[i].ly, sorted[i - 1].ly + LABEL_GAP);
  }
  for (let i = sorted.length - 1; i >= 0; i--) {
    const limit = i === sorted.length - 1 ? bottom : sorted[i + 1].ly - LABEL_GAP;
    sorted[i].ly = Math.min(sorted[i].ly, limit);
  }
}

// Centres of the on-request dots of one month: at least DOT_SPACING apart (a dot, its stroke and a hair of air),
// inside the band, and a hit width that never overlaps the neighbour's. The Stacked thin columns are only
// 1.5 to 7 units apart, so the dots do not follow them when there are several.
const DOT_R = 3.5;
const DOT_SPACING = 2 * DOT_R + 2;
const DOT_HIT = 16;
const DOT_EDGE = DOT_R + 1;   // from the band edge to a dot's centre
function dotXs(cols, band) {
  if (cols.length <= 1) return { xs: cols.map(c => c.x + c.width / 2), hitW: DOT_HIT };
  const m = cols.length;
  const limit = band.hitX + band.hitW - DOT_EDGE;
  let lo = cols[0].x + cols[0].width / 2;
  if (limit - lo < DOT_SPACING * (m - 1)) lo = band.hitX + DOT_EDGE;
  const spacing = Math.min(DOT_SPACING, Math.max(0, (limit - lo) / (m - 1)));
  return { xs: cols.map((c, j) => lo + j * spacing), hitW: Math.min(DOT_HIT, spacing) };
}

export function buildEvolutionLines({ series, targets, reading, mix, showLost, asOf, currencies, width, year }) {
  const chart = buildEvolutionChart({ series, targets, reading, mix, asOf, currencies, width, year });
  const box = chart.box;
  const compact = (n) => formatMoneyCompact(n, 'EUR', currencies);
  // an upcoming year's Baseline is the first band, as in the Stacked model (`month: 0`)
  const base = series.baseline ? { ...series.baseline, month: 0, onRequest: series.baseline.onRequest || [] } : null;
  const list = base ? [base, ...series.months] : series.months;

  // the value of a stage (or of Lost) in a month or on-request item; null = nothing to draw
  const valueOf = (item, stage) => {
    if (stage === 'Lost') {
      if (!item.lost) return null;
      return mix ? item.lost.share : item.lost.amount;
    }
    const s = item.stages.find(x => x.stage === stage);
    if (!s) return null;
    return mix ? (s.share === null ? null : s.share) : s.amount;
  };
  // Mix: shares are 0-1, drawn on the 0-100 scale
  const read = (item, stage) => {
    const v = valueOf(item, stage);
    return mix && v !== null ? v * 100 : v;
  };
  const textOf = (item, stage, v) => (mix ? pct(v / 100) : compact(v));

  const lineStages = showLost ? [...STAGES, 'Lost'] : STAGES;
  const sched = chart.target ? chart.target.scheduled : null;   // drawn on its month band when dated inside the year

  // scale
  let max;
  if (mix) {
    max = 100;
  } else {
    let maxVal = 0;
    for (const m of list) {
      if (m.source !== null) for (const st of lineStages) maxVal = Math.max(maxVal, read(m, st) || 0);
      maxVal = Math.max(maxVal, m.target || 0);
      for (const o of m.onRequest) for (const st of lineStages) maxVal = Math.max(maxVal, read(o, st) || 0);
    }
    if (sched && sched.monthIndex !== null) maxVal = Math.max(maxVal, sched.amount);
    max = niceMax(maxVal * 1.1);
  }
  const k = (box.bottom - box.top) / max;
  const yOf = (v) => box.bottom - v * k;
  const ticks = scaleTicks({ mix, max, box, compact });
  const centreX = (i) => chart.months[i].hitX + chart.months[i].hitW / 2;

  // lines
  const lines = lineStages.map((stage) => {
    const points = [];
    list.forEach((m, i) => {
      if (m.source === null) return;
      const v = read(m, stage);
      if (v === null) return;
      const x = centreX(i);
      const y = yOf(v);
      points.push({
        month: m.month, x, y,
        title: (m === base ? 'Baseline' : m.source === 'today' ? 'Today' : shortDay(m.asOf)) + ' · ' + stage + ' ' + textOf(m, stage, v),
      });
    });
    // the Baseline joins no month but an adjacent January with data
    const path = points.map((p, i) => (i === 0 || (points[i - 1].month === 0 && p.month !== 1) ? 'M' : 'L') + p.x + ' ' + p.y).join(' ');
    return { stage, points, path, dashed: stage === 'SIP', endLabel: null };
  });

  // end labels at the last point of each line, spread vertically
  const ends = lines.filter(l => l.points.length).map((l) => {
    const last = l.points[l.points.length - 1];
    const band = chart.months.find(c => c.month === last.month);   // the label starts after the band, clear of the on-request dots inside it
    return { line: l, y: last.y, x: band ? band.hitX + band.hitW : last.x };
  });
  spreadLabels(ends, box.top, box.bottom);
  for (const e of ends) e.line.endLabel = { x: e.x + 4, y: e.ly, text: e.line.stage };

  // on-request: hollow dots at their date, off the line path
  const onRequestDots = [];
  list.forEach((m, i) => {
    const cols = chart.months[i].onRequest;
    const xs = dotXs(cols, chart.months[i]);
    m.onRequest.forEach((o, j) => {
      const col = cols[j];
      if (!col) return;
      const x = xs.xs[j];
      for (const stage of lineStages) {
        const v = read(o, stage);
        if (v === null) continue;
        onRequestDots.push({
          id: o.id, stage, x, y: yOf(v), hitW: xs.hitW,
          title: shortDay(o.asOf) + (o.label ? ' · ' + o.label : '') + ' · ' + stage + ' ' + textOf(o, stage, v),
        });
      }
    });
  });

  // thin target step line, Amount only
  let target = null;
  if (!mix) {
    const parts = [];
    const inYear = sched && sched.monthIndex !== null;
    list.forEach((m, i) => {
      if (m.target === null || (inYear && i >= sched.stopIndex)) return;
      const y = yOf(m.target);
      parts.push('M' + chart.months[i].hitX + ' ' + y + ' L' + (chart.months[i].hitX + chart.months[i].hitW) + ' ' + y);
    });
    // from its month on, the scheduled amount, dashed
    const scheduledPath = inYear
      ? 'M' + (sched.stopIndex < chart.months.length ? chart.months[sched.stopIndex].hitX : box.right) + ' '+ yOf(sched.amount) + ' L' + box.right + ' ' + yOf(sched.amount) : null;
    if (parts.length || scheduledPath) target = { path: parts.join(' '), scheduledPath };
  }

  const hits = chart.months.map(c => ({
    month: c.month, ...(c.kind ? { kind: c.kind } : {}), id: c.id, x: c.hitX, width: c.hitW, selected: c.selected, ariaLabel: c.ariaLabel,
  }));

  return { lines, onRequestDots, target, hits, ticks, separatorX: chart.separatorX, box };
}

if (typeof window !== 'undefined') {
  window.buildEvolutionLines = buildEvolutionLines;
}
