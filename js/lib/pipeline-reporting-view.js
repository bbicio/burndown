// js/lib/pipeline-reporting-view.js
// Pure view logic of pipeline-reporting.html: URL state, Compare candidates and default, year pill.
// Native ES module with a window bridge per export; read the bridges only after DOMContentLoaded.
import { resolvePipelineYear } from './pipeline-year.js?v=1';

const READINGS = ['total', 'weighted'];

export function parseReportingUrl(search) {
  const p = new URLSearchParams(search || '');
  const year = p.get('year');
  return {
    year: year !== null && /^\d{4}$/.test(year) ? Number(year) : null,
    asOf: p.get('asOf'),
    compare: p.get('compare'),
    reading: p.get('reading'),
    tab: p.get('tab'),
  };
}

const key = (s) => String(s.asOf) + '|' + String(s.takenAt);

// Snapshots earlier than the As of point, ordered by (asOf, takenAt), latest first.
export function compareCandidates(snapshots, asOf) {
  const list = snapshots || [];
  let out = list;
  if (asOf !== 'today') {
    const ref = list.find(s => s.id === asOf);
    out = ref ? list.filter(s => key(s) < key(ref)) : [];
  }
  return out.slice().sort((a, b) => (key(a) < key(b) ? 1 : key(a) > key(b) ? -1 : 0));
}

// Latest month_end dated before the As of date; else the latest candidate of any kind; else null.
export function defaultCompare(snapshots, asOf) {
  const cands = compareCandidates(snapshots, asOf);
  if (!cands.length) return null;
  const ref = asOf === 'today' ? null : (snapshots || []).find(s => s.id === asOf);
  const monthEnd = cands.find(s => s.kind === 'month_end' && (!ref || s.asOf < ref.asOf));
  return (monthEnd || cands[0]).id;
}

export function resolveReportingState({ url, years, snapshots, storedYear, currentYear }) {
  const u = url || {};
  const snaps = snapshots || [];
  const year = resolvePipelineYear({ urlYear: u.year, storedYear, availableYears: years, currentYear });
  const asOf = typeof u.asOf === 'string' && snaps.some(s => s.id === u.asOf) ? u.asOf : 'today';
  const cands = compareCandidates(snaps, asOf);
  const compare = typeof u.compare === 'string' && cands.some(s => s.id === u.compare)
    ? u.compare : defaultCompare(snaps, asOf);
  const reading = READINGS.includes(u.reading) ? u.reading : 'total';
  return { year, asOf, compare, reading, tab: 'overview' };
}

export function reportingSearch(state, snapshots) {
  const parts = ['year=' + encodeURIComponent(state.year)];
  if (state.asOf !== 'today') parts.push('asOf=' + encodeURIComponent(state.asOf));
  if (state.compare && state.compare !== defaultCompare(snapshots, state.asOf)) {
    parts.push('compare=' + encodeURIComponent(state.compare));
  }
  if (state.reading !== 'total') parts.push('reading=' + encodeURIComponent(state.reading));
  return '?' + parts.join('&');
}

export function yearPill(py, currentYear) {
  if (py.active === false) return 'Hidden';
  return py.year < currentYear ? 'Closed' : 'Current';
}

export function offersLabel(py) {
  if (typeof py.offers !== 'number') return '';
  return py.offers === 1 ? '1 offer' : py.offers + ' offers';
}

if (typeof window !== 'undefined') {
  window.parseReportingUrl = parseReportingUrl;
  window.resolveReportingState = resolveReportingState;
  window.reportingSearch = reportingSearch;
  window.compareCandidates = compareCandidates;
  window.defaultCompare = defaultCompare;
  window.yearPill = yearPill;
  window.offersLabel = offersLabel;
}
