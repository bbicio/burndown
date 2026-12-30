// js/lib/pipeline-reporting-view.js
// Pure view logic of pipeline-reporting.html: URL state, Compare candidates and default, year pill.
// Native ES module with a window bridge per export; read the bridges only after DOMContentLoaded.
import { resolvePipelineYear } from './pipeline-year.js?v=1';
import { formatMoney, formatMoneyCompact, currencyInfo } from './money.js?v=8';
import { formatDayText } from './dates.js?v=10';

const READINGS = ['total', 'weighted'];
const EVO_VIEWS = ['stacked', 'lines', 'table'];

export function parseReportingUrl(search) {
  const p = new URLSearchParams(search || '');
  const year = p.get('year');
  return {
    year: year !== null && /^\d{4}$/.test(year) ? Number(year) : null,
    asOf: p.get('asOf'),
    compare: p.get('compare'),
    reading: p.get('reading'),
    tab: p.get('tab'),
    cview: p.get('cview'),
    evo: p.get('evo'),
    mix: p.get('mix'),
    ondemand: p.get('ondemand'),
    lost: p.get('lost'),
    mov: p.get('mov'),
    phk: p.get('phk'),
    amt: p.get('amt'),
    phc: p.get('phc'),
    phm: p.get('phm'),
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
  const tab = u.tab === 'snapshots' || u.tab === 'clients' || u.tab === 'phasing' ? u.tab : 'overview';
  const cview = u.cview === 'owner' ? 'owner' : 'pot';
  const evo = {
    view: EVO_VIEWS.includes(u.evo) ? u.evo : 'stacked',
    mix: u.mix === '1',
    onRequest: u.ondemand === '1',
    lost: u.lost === '1',
  };
  const mov = u.mov === 'year' ? 'year' : 'between';
  const phk = u.phk === 'project' ? 'project' : 'proposal';
  const amt = u.amt === 'orig' ? 'orig' : 'eur';
  const phc = u.phc === 'svp' ? 'svp' : 'forecast';
  const phm = u.phm === 'monthly' ? 'monthly' : 'cumulative';
  return { year, asOf, compare, reading, tab, cview, evo, mov, phk, amt, phc, phm };
}

export function reportingSearch(state, snapshots) {
  const parts = ['year=' + encodeURIComponent(state.year)];
  if (state.asOf !== 'today') parts.push('asOf=' + encodeURIComponent(state.asOf));
  if (state.compare && state.compare !== defaultCompare(snapshots, state.asOf)) {
    parts.push('compare=' + encodeURIComponent(state.compare));
  }
  if (state.reading !== 'total') parts.push('reading=' + encodeURIComponent(state.reading));
  if (state.tab === 'snapshots') parts.push('tab=snapshots');
  if (state.tab === 'clients') parts.push('tab=clients');
  if (state.tab === 'phasing') {
    parts.push('tab=phasing');
    if (state.phk === 'project') parts.push('phk=project');
    if (state.amt === 'orig') parts.push('amt=orig');
    if (state.phc === 'svp') parts.push('phc=svp');
    if (state.phm === 'monthly') parts.push('phm=monthly');
  }
  if (state.cview === 'owner') parts.push('cview=owner');
  const evo = state.evo;
  if (evo) {
    if (evo.view === 'lines' || evo.view === 'table') parts.push('evo=' + evo.view);
    if (evo.mix) parts.push('mix=1');
    if (evo.onRequest) parts.push('ondemand=1');
    if (evo.lost) parts.push('lost=1');
  }
  if (state.mov === 'year') parts.push('mov=year');
  return '?' + parts.join('&');
}

export function yearPill(py, currentYear) {
  if (py.active === false) return 'Hidden';
  if (py.year < currentYear) return 'Closed';
  return py.year > currentYear ? 'Upcoming' : 'Current';
}

export function offersLabel(py) {
  if (typeof py.offers !== 'number') return '';
  return py.offers === 1 ? '1 offer' : py.offers + ' offers';
}

// A request counter: a response is shown only while its token is the latest one issued, so a quick
// series of selections never ends on the data of an earlier selection that answered late.
export function createRequestCounter() {
  let last = 0;
  return {
    next() { last += 1; return last; },
    isLatest(token) { return token === last; },
  };
}

// The amount weighed by the weight of its stage (a whole-number percentage); no weights or a stage
// outside the four weighted ones leaves the real amount. Never rounded: rounding is for display.
const WEIGHT_KEY = { SIP: 'sip', Expected: 'expected', Anticipated: 'anticipated', Committed: 'committed' };
export function weighAmount(amount, stage, weights) {
  const k = WEIGHT_KEY[stage];
  if (!weights || !k || typeof weights[k] !== 'number') return amount;
  return amount * weights[k] / 100;
}

export function weightsNoteText(w) {
  return 'Weighted · SIP ' + w.sip + ' · Exp ' + w.expected + ' · Ant ' + w.anticipated + ' · Com ' + w.committed + ' %';
}

// ---- Overview tiles and stage bar ----
const STAGES_BAR = ['Committed', 'Anticipated', 'Expected', 'SIP'];
const WEIGHT_ORDER = ['sip', 'expected', 'anticipated', 'committed'];
const MINUS = '−';

const shortDay = (iso) => formatDayText(iso).replace(/, \d{4}$/, '');
const pct = (part, whole) => Math.round(part * 100 / whole);
const dealWord = (n) => n + (n === 1 ? ' deal' : ' deals');
const weightsText = (w) => WEIGHT_ORDER.map(k => w[k]).join(' · ');
const sameWeights = (a, b) => WEIGHT_ORDER.every(k => a[k] === b[k]);
const fourStageCount = (r) => STAGES_BAR.reduce((n, k) => n + (r.stages[k].count || 0), 0);

// Signed change text. A zero (at whole euros) reads "No change vs …". `sign` overrides the direction of
// the shown change (the gap tile shows the change of what it displays, not of target - amount).
function moneyChange(delta, vs, tone, currencies) {
  if (Math.round(Math.abs(delta)) === 0) return { text: 'No change ' + vs, arrow: null, tone: 'neutral' };
  const up = delta > 0;
  return {
    text: (up ? '+ ' : MINUS + ' ') + formatMoney(Math.abs(delta), 'EUR', currencies, { rounded: true }) + ' ' + vs,
    arrow: up ? '▲' : '▼',
    tone: tone === 'neutral' ? 'neutral' : (tone === 'up' ? (up ? 'good' : 'bad') : (up ? 'bad' : 'good')),
  };
}

function coverageText(c, currencies) {
  return c.toLocaleString(currencyInfo('EUR', currencies).locale, { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + 'x';
}

export function buildTiles({ now, then, reading, currencies }) {
  const weighted = reading === 'weighted';
  const vs = then ? 'vs ' + shortDay(then.asOf) : null;
  const money = (n) => formatMoney(n, 'EUR', currencies, { rounded: true });
  const target = now.target;
  const thenTarget = then ? then.target : null;
  const shown = weighted ? now.weighted : now.total;
  const committed = now.stages.Committed;

  let weightsNote = null;
  if (weighted && then && !sameWeights(now.weights, then.weights)) {
    weightsNote = 'Weights differ between these dates · each date is read with its own weights: '
      + shortDay(then.asOf) + ' ' + weightsText(then.weights) + ' %, '
      + shortDay(now.asOf) + ' ' + weightsText(now.weights) + ' %';
  }

  // target
  const tTile = { key: 'target', label: 'Pipeline target', value: '', sub: '', link: null, change: null, over: false, note: null };
  if (target) {
    tTile.value = money(target.amount);
    tTile.sub = 'In force since ' + formatDayText(target.effectiveDate);
    if (thenTarget) tTile.change = moneyChange(target.amount - thenTarget.amount, vs, 'neutral', currencies);
  } else {
    tTile.value = 'No target set';
    tTile.link = { text: 'Set it in Master Data', href: '/master-pipelines.html' };
  }

  // committed
  const cTile = {
    key: 'committed', label: 'Committed', value: money(committed.total),
    sub: target ? pct(committed.total, target.amount) + '% of target · ' + dealWord(committed.count) : dealWord(committed.count),
    link: null, change: null, over: false, note: null,
  };
  if (then) cTile.change = moneyChange(committed.total - then.stages.Committed.total, vs, 'up', currencies);

  // amount
  const aTile = {
    key: 'amount', label: weighted ? 'Weighted amount' : 'Total amount', value: money(shown),
    sub: weighted ? 'Weights ' + weightsText(now.weights) + ' %' : dealWord(fourStageCount(now)) + ' in four stages',
    link: null, change: null, over: false, note: null,
  };
  if (then) aTile.change = moneyChange(shown - (weighted ? then.weighted : then.total), vs, 'up', currencies);

  // coverage (always on total)
  const covOk = target && typeof now.coverage === 'number';
  const vTile = {
    key: 'coverage', label: 'Coverage', value: covOk ? coverageText(now.coverage, currencies) : '—',
    sub: 'Total amount / target · always on total', link: null, change: null, over: false, note: null,
  };
  if (covOk && then && thenTarget && typeof then.coverage === 'number') {
    const d = Math.round(now.coverage * 100) - Math.round(then.coverage * 100);
    if (d === 0) vTile.change = { text: 'No change ' + vs, arrow: null, tone: 'neutral' };
    else {
      vTile.change = {
        text: (d > 0 ? '+' : MINUS) + coverageText(Math.abs(d) / 100, currencies) + ' ' + vs,
        arrow: d > 0 ? '▲' : '▼',
        tone: d > 0 ? 'good' : 'bad',
      };
    }
  }

  // to be identified / over target
  const tbi = target && now.toBeIdentified ? now.toBeIdentified[weighted ? 'weighted' : 'total'] : null;
  const over = !!(tbi && tbi.over);
  const suffix = weighted ? 'weighted' : 'total';
  const gTile = {
    key: 'gap', label: (over ? 'Over target · ' : 'To be identified · ') + suffix, value: '—', sub: '',
    link: null, change: null, over, note: null,
  };
  if (tbi) {
    gTile.value = over ? '+ ' + money(tbi.surplus) : money(tbi.gap);
    gTile.sub = over
      ? pct(tbi.surplus, target.amount) + '% above target'
      : pct(tbi.gap, target.amount) + '% of target still to find';
    if (then && thenTarget) {
      // favourable = a decrease of (target - amount shown); the text shows the change of the shown figure
      const dm = (target.amount - shown) - (thenTarget.amount - (weighted ? then.weighted : then.total));
      const c = moneyChange(over ? -dm : dm, vs, 'up', currencies);
      if (c.arrow) c.tone = dm < 0 ? 'good' : 'bad';
      gTile.change = c;
    }
    if (thenTarget && thenTarget.amount !== target.amount) {
      gTile.note = 'Target changed ' + formatMoneyCompact(thenTarget.amount, 'EUR', currencies) + ' → '
        + formatMoneyCompact(target.amount, 'EUR', currencies) + ' on ' + formatDayText(target.effectiveDate)
        + ': part of this change is the target, not the deals';
    } else if (then && !thenTarget) {
      gTile.note = 'Target set on ' + formatDayText(target.effectiveDate);
    }
  }

  return { tiles: [tTile, cTile, aTile, vTile, gTile], weightsNote };
}

export function buildStageBar(now, reading, currencies) {
  const weighted = reading === 'weighted';
  const target = now.target;
  const shown = weighted ? now.weighted : now.total;
  const cents = (n) => Math.round(n * 100) / 100;
  const money = (n) => formatMoney(n, 'EUR', currencies, { rounded: true });
  const dealCount = fourStageCount(now);
  const scale = Math.max(target ? target.amount : 0, shown) * 1.04;

  const base = {
    empty: dealCount === 0, scale, achievement: null, segments: [], gap: null,
    target: target && scale > 0 ? { label: 'Target ' + formatMoneyCompact(target.amount, 'EUR', currencies), pct: target.amount / scale * 100 } : null,
    ariaLabel: (weighted ? 'Weighted amount ' : 'Total amount ') + money(shown)
      + (target ? ' against target ' + money(target.amount) : ' with no target set'),
  };
  if (dealCount === 0) return { ...base, scale: 0, target: null };

  const segments = STAGES_BAR.map((stage) => {
    const st = now.stages[stage];
    const w = now.weights[stage.toLowerCase()];
    const value = weighted ? cents(st.total * w / 100) : st.total;
    return {
      stage, count: st.count, value, pct: value / scale * 100,
      legend: weighted ? '(' + money(st.total) + ' × ' + w + '%)' : '',
    };
  });
  const tbi = target && now.toBeIdentified ? now.toBeIdentified[weighted ? 'weighted' : 'total'] : null;
  return {
    ...base,
    segments,
    achievement: target ? pct(shown, target.amount) + '%' : null,
    gap: tbi && !tbi.over && tbi.gap > 0 ? { value: tbi.gap, pct: tbi.gap / scale * 100 } : null,
    ariaLabel: base.ariaLabel + ': ' + segments.map(s => s.stage + ' ' + money(s.value) + ' (' + dealWord(s.count) + ')').join(', '),
  };
}

// ---- Snapshots table ----
const ROME = 'Europe/Rome';
const romeStamp = (iso) => {
  const d = new Date(iso);
  const day = d.toLocaleDateString('en-CA', { timeZone: ROME });
  const time = d.toLocaleTimeString('en-GB', { timeZone: ROME, hour: '2-digit', minute: '2-digit' });
  return formatDayText(day) + ' · ' + time;
};

// Rows of the Snapshots table, newest first (the list comes newest first). A failed month-end attempt
// is one extra row placed by its date; its numbers are null.
export function buildSnapshotRows(snapshots, failedMonthEnd, currencies) {
  const rows = (snapshots || []).map(s => ({
    key: s.id,
    asOf: s.asOf,
    asOfText: formatDayText(s.asOf),
    kind: s.kind,
    kindText: s.kind === 'month_end' ? 'Month end' : 'On request',
    late: !!s.late,
    failed: false,
    label: s.label,
    takenText: romeStamp(s.takenAt),
    takenBy: s.takenBy && s.takenBy.name ? s.takenBy.name : 'Automatic',
    deals: s.deals,
    total: s.total,
    weighted: s.weighted,
    weights: weightsText(s.weights),
  }));
  if (failedMonthEnd) {
    const f = failedMonthEnd;
    const row = {
      key: 'failed-' + f.asOf,
      asOf: f.asOf,
      asOfText: formatDayText(f.asOf),
      kind: 'month_end',
      kindText: 'Month end',
      late: false,
      failed: true,
      label: f.error,
      takenText: 'Attempted ' + romeStamp(f.attemptedAt),
      takenBy: 'Automatic',
      deals: null,
      total: null,
      weighted: null,
      weights: null,
    };
    const at = rows.findIndex(r => r.asOf < f.asOf);
    rows.splice(at === -1 ? rows.length : at, 0, row);
  }
  return rows;
}

// ---- Evolution table ----
// Rows of the Evolution card's Table view from the series of buildEvolutionSeries, newest first: the
// month-end columns and Today, with the on-request snapshots placed among them by date. An empty month
// has no row. In Mix the stage and Lost cells are whole percentages, Total stays an amount and there is
// no Target column.
export function buildEvolutionRows(series, { reading, mix, showLost, asOf, currencies } = {}) {
  const money = (n) => formatMoney(n, 'EUR', currencies, { rounded: true });
  const share = (s) => (s === null || s === undefined ? '—' : Math.round(s * 100) + '%');
  const columns = ['Committed', 'Anticipated', 'Expected', 'SIP', reading === 'weighted' ? 'Weighted' : 'Total'];
  if (!mix) columns.push('Target');
  if (showLost) columns.push('Lost');

  const cellsOf = (item) => {
    const cells = item.stages.map(s => (mix ? share(s.share) : money(s.amount)));
    cells.push(money(item.total));
    if (!mix) cells.push(item.target === null || item.target === undefined ? '—' : money(item.target));
    if (showLost) cells.push(!item.lost ? '—' : (mix ? share(item.lost.share) : money(item.lost.amount)));
    return cells;
  };

  const items = [];
  for (const m of (series && series.months) || []) {
    if (m.source !== null) {
      const today = m.source === 'today';
      items.push({
        asOf: m.asOf, rank: today ? 1 : 0, takenAt: today ? '' : String(m.takenAt),
        row: {
          id: m.snapshotId, kind: today ? 'today' : 'month',
          dateText: today ? 'Today · ' + shortDay(m.asOf) : shortDay(m.asOf),
          label: '', cells: cellsOf(m), selected: m.snapshotId === asOf,
        },
      });
    }
    for (const o of m.onRequest || []) {
      items.push({
        asOf: o.asOf, rank: 0, takenAt: String(o.takenAt),
        row: {
          id: o.id, kind: 'onRequest', dateText: shortDay(o.asOf), label: o.label || '',
          cells: cellsOf(o), selected: o.id === asOf,
        },
      });
    }
  }
  // newest first: by day, Today before anything of its day, then by the time the snapshot was taken
  const desc = (x, y) => (x < y ? 1 : x > y ? -1 : 0);
  items.sort((a, b) => desc(a.asOf, b.asOf) || desc(a.rank, b.rank) || desc(a.takenAt, b.takenAt));
  const rows = items.map(i => i.row);
  // the Baseline of an upcoming year comes before every other row
  const base = series && series.baseline;
  if (base) {
    rows.unshift({
      id: 'today', kind: 'baseline', dateText: 'Baseline · ' + shortDay(base.asOf),
      label: '', cells: cellsOf(base), selected: asOf === 'today',
    });
  }
  return { columns, rows };
}

if (typeof window !== 'undefined') {
  window.buildEvolutionRows = buildEvolutionRows;
  window.buildSnapshotRows = buildSnapshotRows;
  window.parseReportingUrl = parseReportingUrl;
  window.resolveReportingState = resolveReportingState;
  window.reportingSearch = reportingSearch;
  window.compareCandidates = compareCandidates;
  window.defaultCompare = defaultCompare;
  window.yearPill = yearPill;
  window.offersLabel = offersLabel;
  window.createRequestCounter = createRequestCounter;
  window.buildTiles = buildTiles;
  window.buildStageBar = buildStageBar;
  window.weighAmount = weighAmount;
  window.weightsNoteText = weightsNoteText;
}
