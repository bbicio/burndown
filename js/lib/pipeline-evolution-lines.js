// js/lib/pipeline-evolution-lines.js
// Pure geometry of the "Lines" view of the Evolution card of pipeline-reporting.html: one line per open stage
// on the same scale, end labels, SIP dashed, on-request snapshots as hollow dots, an optional Lost line and the
// thin target step line (Amount only). Same viewBox and month bands as the Stacked chart (`chartBox(width)`);
// the band positions, hit areas and aria-labels come from `buildEvolutionChart`, so the wording is one.
// Stage colours are not in the geometry. Native ES module with a window bridge.
import { formatMoneyCompact } from './money.js?v=8';
import { formatDayText } from './dates.js?v=9';
import { buildEvolutionChart } from './pipeline-evolution-chart.js?v=4';

const STAGES = ['Committed', 'Anticipated', 'Expected', 'SIP'];
const LABEL_GAP = 16;

const shortDay = (iso) => formatDayText(iso).replace(/, \d{4}$/, '');
const pct = (share) => Math.round(share * 100) + '%';

// Smallest 1, 2 or 5 times a power of ten that is >= raw.
function niceMax(raw) {
  if (!(raw > 0)) return 1;
  const p = Math.pow(10, Math.floor(Math.log10(raw)));
  const m = raw / p;
  return [1, 2, 5, 10].find(s => m <= s * (1 + 1e-9)) * p;
}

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

export function buildEvolutionLines({ series, targets, reading, mix, showLost, asOf, currencies, width, year }) {
  const chart = buildEvolutionChart({ series, targets, reading, mix, asOf, currencies, width, year });
  const box = chart.box;
  const compact = (n) => formatMoneyCompact(n, 'EUR', currencies);
  const list = series.months;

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
    max = niceMax(maxVal * 1.1);
  }
  const k = (box.bottom - box.top) / max;
  const yOf = (v) => box.bottom - v * k;
  const ticks = (mix ? [0, 25, 50, 75, 100] : [0, 1, 2, 3].map(i => max * i / 3)).map(v => ({
    y: yOf(v), label: mix ? v + '%' : compact(v),
  }));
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
        title: (m.source === 'today' ? 'Today' : shortDay(m.asOf)) + ' · ' + stage + ' ' + textOf(m, stage, v),
      });
    });
    const path = points.map((p, i) => (i === 0 ? 'M' : 'L') + p.x + ' ' + p.y).join(' ');
    return { stage, points, path, dashed: stage === 'SIP', endLabel: null };
  });

  // end labels at the last point of each line, spread vertically
  const ends = lines.filter(l => l.points.length).map((l) => {
    const last = l.points[l.points.length - 1];
    return { line: l, y: last.y, x: last.x };
  });
  spreadLabels(ends, box.top, box.bottom);
  for (const e of ends) e.line.endLabel = { x: e.x + 8, y: e.ly, text: e.line.stage };

  // on-request: hollow dots at their date, off the line path
  const onRequestDots = [];
  list.forEach((m, i) => {
    m.onRequest.forEach((o, j) => {
      const col = chart.months[i].onRequest[j];
      if (!col) return;
      const x = col.x + col.width / 2;
      for (const stage of lineStages) {
        const v = read(o, stage);
        if (v === null) continue;
        onRequestDots.push({
          id: o.id, stage, x, y: yOf(v),
          title: shortDay(o.asOf) + (o.label ? ' · ' + o.label : '') + ' · ' + stage + ' ' + textOf(o, stage, v),
        });
      }
    });
  });

  // thin target step line, Amount only
  let target = null;
  if (!mix) {
    const parts = [];
    list.forEach((m, i) => {
      if (m.target === null) return;
      const y = yOf(m.target);
      parts.push('M' + chart.months[i].hitX + ' ' + y + ' L' + (chart.months[i].hitX + chart.months[i].hitW) + ' ' + y);
    });
    if (parts.length) target = { path: parts.join(' ') };
  }

  const hits = chart.months.map(c => ({
    month: c.month, id: c.id, x: c.hitX, width: c.hitW, selected: c.selected, ariaLabel: c.ariaLabel,
  }));

  return { lines, onRequestDots, target, hits, ticks, box };
}

if (typeof window !== 'undefined') {
  window.buildEvolutionLines = buildEvolutionLines;
}
