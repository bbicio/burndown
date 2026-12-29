// js/lib/pipeline-forecast-chart.js
// Pure geometry of the Forecast evolution chart of the Phasing tab of pipeline-reporting.html: twelve month ticks,
// an amount scale in EUR, one dashed grey line per month-end snapshot and the As of line, solid on the months that
// have closed and dashed after. The input is the series of `forecastSeries` (js/lib/pipeline-phasing.js); the
// coordinates are in units of a viewBox of `width` x `height`, 1 unit = 1 CSS px. No Intl: amounts go through money.js.
// Native ES module with a window bridge; read the bridge only after DOMContentLoaded.
import { formatMoney, formatMoneyCompact } from './money.js?v=8';
import { niceMax, scaleTicks } from './pipeline-evolution-chart.js?v=12';

const MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const SHADES = 3;   // how many greys the snapshot lines share, the oldest the lightest

// The plot box of a measured card width and a chart height: the margin on the left holds the scale labels, the
// strip under the plot holds the month names.
export function forecastBox(width, height) {
  const w = width > 0 ? width : 1000;
  const h = height > 0 ? height : 170;
  const left = w < 480 ? 46 : 56;
  return { width: w, height: h, left, right: w - 12, top: 10, bottom: h - 24 };
}

const round1 = (n) => Math.round(n * 10) / 10;
const pathOf = (pts) => pts.map((p, i) => (i === 0 ? 'M' : 'L') + p.x + ' ' + p.y).join(' ');

export function buildForecastChart({ series, width, height, currencies }) {
  const box = forecastBox(width, height);
  const months = series.months;
  const slot = (box.right - box.left) / months.length;
  const xOf = (i) => round1(box.left + slot * (i + 0.5));
  const compact = (n) => formatMoneyCompact(n, 'EUR', currencies);
  const money = (n) => formatMoney(n, 'EUR', currencies, { rounded: true });

  const all = [...series.lines, series.main];
  let maxVal = 0;
  for (const l of all) for (const p of l.points) maxVal = Math.max(maxVal, Number(p.amountEur) || 0);
  const max = niceMax(maxVal * 1.1);
  const yOf = (v) => round1(Math.min(box.bottom, Math.max(box.top, box.bottom - (v || 0) * (box.bottom - box.top) / max)));
  const yTicks = scaleTicks({ mix: false, max, box, compact }).map((t) => ({ y: round1(t.y), label: t.label }));
  const xTicks = months.map((m, i) => ({ x: xOf(i), label: MONTH_NAMES[Number(m.slice(5, 7)) - 1] }));

  const place = (line) => line.points.map((p, i) => ({ x: xOf(i), y: yOf(Number(p.amountEur) || 0), month: p.month, amountEur: Number(p.amountEur) || 0 }));
  const lines = [];
  const points = [];
  const addPoints = (line, id, kind, pts) => {
    for (const p of pts) {
      const [yy, mm] = p.month.split('-');
      points.push({ x: p.x, y: p.y, lineId: id, kind, amountEur: p.amountEur, title: line.label + ' · ' + MONTH_NAMES[Number(mm) - 1] + ' ' + yy + ' · ' + money(p.amountEur) });
    }
  };

  series.lines.forEach((line, i) => {
    const pts = place(line);
    const shade = series.lines.length <= 1 ? SHADES - 1 : Math.round(i * (SHADES - 1) / (series.lines.length - 1));
    lines.push({ id: line.id, label: line.label, path: pathOf(pts), dashed: true, kind: 'snapshot', shade });
    addPoints(line, line.id, 'snapshot', pts);
  });

  const mainPts = place(series.main);
  const closed = series.main.closedUntil ? months.indexOf(series.main.closedUntil) : -1;
  lines.push({ id: 'main', label: series.main.label, path: pathOf(mainPts), dashed: closed < 0, kind: 'main', shade: SHADES });
  addPoints(series.main, 'main', 'main', mainPts);
  // solid on the closed months (up to and including closedUntil), dashed from there on; none closed: all dashed
  const mainSolidPath = closed >= 0 ? pathOf(mainPts.slice(0, closed + 1)) : '';
  const mainDashedPath = closed < 0 ? pathOf(mainPts) : (closed < mainPts.length - 1 ? pathOf(mainPts.slice(closed)) : '');

  const year = months.length ? months[0].slice(0, 4) : '';
  const note = closed < 0
    ? 'No ' + year + ' month has passed yet, so every line is a forecast. Past months will be drawn in solid ink from January.'
    : null;

  // One full-height hover/focus band per month for the page's HTML tooltip: the As of line first, then the snapshots.
  const swatchOf = (l) => (l.kind === 'main' ? 'pr-ph-fc-line is-main' + (l.dashed ? ' is-dashed' : '') : 'pr-ph-fc-line is-shade-' + l.shade + ' is-dashed');
  const ordered = [lines[lines.length - 1], ...lines.slice(0, -1)];
  const cols = months.map((month, i) => {
    const heading = MONTH_NAMES[Number(month.slice(5, 7)) - 1] + ' ' + month.slice(0, 4);
    const rows = ordered.map((l) => {
      const p = points.find((q) => q.lineId === l.id && q.x === xOf(i));
      return { key: l.id, label: l.label, swatch: swatchOf(l), amountText: money(p ? p.amountEur : 0) };
    });
    return {
      month, x: round1(box.left + slot * i), w: round1(slot), heading, rows,
      ariaLabel: heading + ' · ' + rows.map((r) => r.label + ' ' + r.amountText).join(' · '),
    };
  });

  return { width: box.width, height: box.height, box, xTicks, yTicks, lines, mainSolidPath, mainDashedPath, points, months: cols, note };
}

// Sold vs planned: two lines (Proposals, Projects) over the year's months, on the Forecast's box and margins. The input
// is the answer of `soldVsPlannedSeries` (pipeline-phasing.js); months before `asOfMonth` ('YYYY-MM') are `past`.
// Each month also carries a full-height hover band (x, w) and the text of its aria-label / title: in Cumulative the
// month's own value is followed by "(cumulative …)", in Monthly the month's value alone.
// `mode` ('cumulative' | 'monthly') says which one the series is; without it the mode is inferred from the series.
export function buildSoldPlannedChart({ series, width, height, currencies, asOfMonth, mode }) {
  const box = forecastBox(width, height);
  const months = series.months;
  const slot = (box.right - box.left) / months.length;
  const xOf = (i) => round1(box.left + slot * (i + 0.5));
  const compact = (n) => formatMoneyCompact(n, 'EUR', currencies);
  const money = (n) => formatMoney(n, 'EUR', currencies, { rounded: true });

  let maxVal = 0;
  for (const m of months) maxVal = Math.max(maxVal, Number(m.proposals) || 0, Number(m.projects) || 0);
  const max = niceMax(maxVal * 1.1);
  const yOf = (v) => round1(Math.min(box.bottom, Math.max(box.top, box.bottom - (v || 0) * (box.bottom - box.top) / max)));
  const yTicks = scaleTicks({ mix: false, max, box, compact }).map((t) => ({ y: round1(t.y), label: t.label }));
  const xLabels = months.map((m, i) => ({ x: xOf(i), label: MONTH_NAMES[Number(m.month.slice(5, 7)) - 1] }));

  const line = (key) => ({ key, d: pathOf(months.map((m, i) => ({ x: xOf(i), y: yOf(Number(m[key]) || 0) }))) });
  const cumulative = mode === 'cumulative' || mode === 'monthly'
    ? mode === 'cumulative'
    : months.some((m) => m.proposals !== m.proposalsMonth || m.projects !== m.projectsMonth);
  const part = (label, monthly, point) => label + ' ' + money(monthly) + (cumulative ? ' (cumulative ' + money(point) + ')' : '');

  const cols = months.map((m, i) => {
    const text = MONTH_NAMES[Number(m.month.slice(5, 7)) - 1] + ' ' + m.month.slice(0, 4)
      + ' · ' + part('Proposals', m.proposalsMonth, m.proposals)
      + ' · ' + part('Projects', m.projectsMonth, m.projects)
      + ' · ' + part('Difference', m.projectsMonth - m.proposalsMonth, m.difference);
    const row = (key, label, monthly, point) => ({
      key, label, swatch: key === 'difference' ? '' : 'pr-svp-line is-' + key, monthText: money(monthly), cumulativeText: cumulative ? money(point) : null,
    });
    return {
      month: m.month, x: round1(box.left + slot * i), w: round1(slot), past: !!asOfMonth && m.month < asOfMonth, ariaLabel: text, title: text,
      heading: MONTH_NAMES[Number(m.month.slice(5, 7)) - 1] + ' ' + m.month.slice(0, 4),
      rows: [
        row('proposals', 'Proposals', m.proposalsMonth, m.proposals),
        row('projects', 'Projects', m.projectsMonth, m.projects),
        row('difference', 'Difference', m.projectsMonth - m.proposalsMonth, m.difference),
      ],
    };
  });

  return { width: box.width, height: box.height, box, yTicks, xLabels, lines: [line('proposals'), line('projects')], months: cols };
}

if (typeof window !== 'undefined') {
  window.forecastBox = forecastBox;
  window.buildForecastChart = buildForecastChart;
  window.buildSoldPlannedChart = buildSoldPlannedChart;
}
