// Pure KPI + burndown-series math extracted from js/dashboard.js's renderKPIs (:78-130)
// and renderBurndown (:148-340). billableData/billableTasks/findRate are plain globals
// defined in js/core.js today (confirmed: js/core.js:264 findRate, :275 billableTasks,
// :280 billableData) — not js/lib/* ES exports — so they are injected as parameters
// here rather than imported, keeping this module pure/DOM-free.

// The one definition of a project's sold and spent amounts (Dashboard, Program Dashboard, portfolio
// cards): sold = Σ soldHours × hourlyRate of the billable tasks, no PTC and no proposal-fee fallback;
// spent = Σ hours × rate of the billable rows, with no limit on months or dates. A missing
// soldHours/hourlyRate counts 0. A project without `tasks` sells and spends 0: no rate is known,
// and js/core.js's billableTasks/findRate would throw on it.
export function projectMoney(cfg, rows, { billableTasks, billableData, findRate }) {
  const hasTasks = !!(cfg && cfg.tasks);
  const bTasks = hasTasks ? billableTasks(cfg) : [];
  const soldMoney = bTasks.reduce((s, t) => s + (t.resources || []).reduce((ss, r) => ss + (r.soldHours || 0) * (r.hourlyRate || 0), 0), 0);
  const spentMoney = hasTasks ? billableData(rows, cfg).reduce((s, r) => s + r.hours * (findRate(r, cfg) ?? 0), 0) : 0;
  return { soldMoney, spentMoney, hasBudget: soldMoney > 0 };
}

// A program's amounts: the sum of its children's projectMoney results. A child without sold money
// still brings its spend (the same rule as program-calc.js's programTotals), so the portfolio's
// program card and the Program Dashboard show the same totals.
export function sumProjectMoney(list) {
  const soldMoney = list.reduce((s, m) => s + m.soldMoney, 0);
  const spentMoney = list.reduce((s, m) => s + m.spentMoney, 0);
  return { soldMoney, spentMoney, hasBudget: soldMoney > 0 };
}

// `today` (optional, B-080): futureHours = the billable hours dated after it, which the Hours tile
// counts and the burndown's Today pill does not; null without `today`.
export function computeKpis(data, cfg, billableData, billableTasks, findRate, today = null) {
  const bData = billableData(data, cfg);
  const consumedHours = bData.reduce((s, r) => s + r.hours, 0);
  const maxDate = bData.length ? bData.reduce((max, r) => r.date > max ? r.date : max, bData[0].date) : null;
  const futureHours = today ? bData.filter(r => r.date > today).reduce((s, r) => s + r.hours, 0) : null;

  if (!cfg) {
    return { consumedHours, maxDate, soldHours: null, budgetTotal: null, consumedEur: null, hoursLeft: null, budgetLeft: null, feesOnly: null, feesLeft: null, totalPtc: null, futureHours };
  }

  const bTasks = billableTasks(cfg);
  const soldHours = bTasks.reduce((s, t) => s + t.resources.reduce((ss, r) => ss + r.soldHours, 0), 0);
  const { soldMoney: feesOnly, spentMoney: consumedEur } = projectMoney(cfg, data, { billableTasks, billableData, findRate });
  const totalPtc = (cfg.ptc || []).reduce((s, p) => s + (p.amount || 0), 0);
  const budgetTotal = feesOnly + totalPtc;
  const hoursLeft = soldHours - consumedHours;
  const budgetLeft = budgetTotal - consumedEur;
  // The Budget tile measures fees only (B-072): consumedEur never includes PTC.
  const feesLeft = feesOnly - consumedEur;

  return { consumedHours, maxDate, soldHours, budgetTotal, consumedEur, hoursLeft, budgetLeft, feesOnly, feesLeft, totalPtc, futureHours };
}

// Local replicas of js/core.js's pad()/fmtDateLabel() (core.js:297-300): the brief's
// draft used a toLocaleDateString('en-US', {month:'short', day:'numeric'}) placeholder
// for the non-quarterly/monthly (weekly/biweekly) label format, but the real
// js/dashboard.js renderBurndown (:211) calls the real fmtDateLabel(d), which formats
// as `dd/mm/yy` (zero-padded day/month, 2-digit year) — not an English month name.
// Reproduced verbatim here (rather than injected as a parameter) since it is a trivial,
// dependency-free pure function with no DOM/global state.
function pad(n) { return String(n).padStart(2, '0'); }
function fmtDateLabel(d) { return d ? `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${String(d.getFullYear()).slice(2)}` : ''; }

// Index of the last axis point on or before today; null before the axis, or beyond the
// last point by more than one interval (31 days with a single point). With `bounds`
// ({ start, end }, the burndown's axisStart/axisEnd), today must instead fall inside
// [start, end] — end counts as a whole day — since the last interval can be longer
// than the step between the last two points (a 31-day month after a 28-day one).
export function todayIndex(points, today, bounds) {
  if (!points || !points.length || !today) return null;
  if (bounds && bounds.start && bounds.end) {
    const endOfDay = new Date(bounds.end.getFullYear(), bounds.end.getMonth(), bounds.end.getDate() + 1);
    if (today < bounds.start || today >= endOfDay) return null;
  }
  let idx = null;
  for (let i = 0; i < points.length; i++) if (points[i] <= today) idx = i;
  if (idx === null) return null;
  const last = points.length - 1;
  if (idx === last && !(bounds && bounds.start && bounds.end)) {
    const step = points.length > 1 ? points[last] - points[last - 1] : 31 * 24 * 3600 * 1000;
    if (today - points[last] > step) return null;
  }
  return idx;
}

// The burndown's rows (billable, optionally one task) and its hours budget (null without cfg).
function burndownRows(data, cfg, taskFilter, billableData) {
  const bData = billableData(data, cfg);
  return taskFilter ? bData.filter(r => r.task.toLowerCase() === taskFilter.toLowerCase()) : bData;
}
// The task a burndown filter names (lower-case match); the hours and the € budget both read it (B-081).
function filteredTask(cfg, taskFilter) {
  return cfg.tasks.find(t => t.name.toLowerCase() === taskFilter.toLowerCase());
}
function burndownBudget(cfg, taskFilter, billableTasks) {
  if (!cfg) return null;
  return taskFilter
    ? (filteredTask(cfg, taskFilter)?.resources.reduce((s, r) => s + r.soldHours, 0) ?? 0)
    : billableTasks(cfg).reduce((s, t) => s + t.resources.reduce((ss, r) => ss + r.soldHours, 0), 0);
}

// Remaining hours as of `date` (sold − hours dated on or before it, clamped at 0), or the
// cumulative hours without cfg — the burndown's own rule, at an arbitrary date (B-071).
export function remainingAsOf(data, cfg, taskFilter, date, billableData, billableTasks) {
  const consumed = burndownRows(data, cfg, taskFilter, billableData).filter(r => r.date <= date).reduce((s, r) => s + r.hours, 0);
  const budget = burndownBudget(cfg, taskFilter, billableTasks);
  return budget !== null ? Math.max(0, budget - consumed) : consumed;
}

// `today` (optional, B-071): for a project with dates, the point whose interval contains today
// takes the value as of today and the later points are null, so the actual line stops at today;
// with today before the axis every point is null. Without `today` the series is the
// start-of-interval one, unchanged.
export function computeBurndownPoints(data, cfg, taskFilter, interval, billableData, billableTasks, findRate, today = null) {
  const filteredData = burndownRows(data, cfg, taskFilter, billableData);
  const budget = burndownBudget(cfg, taskFilter, billableTasks);

  let axisStart, axisEnd;
  if (cfg?.startDate && cfg?.endDate) {
    const sy = parseInt(cfg.startDate.slice(0, 4)), sm = parseInt(cfg.startDate.slice(4, 6));
    const ey = parseInt(cfg.endDate.slice(0, 4)), em = parseInt(cfg.endDate.slice(4, 6));
    axisStart = new Date(sy, sm - 1, 1);
    axisEnd = new Date(ey, em, 0);
  } else {
    const allDates = (filteredData.length ? filteredData : data).map(r => r.date);
    const minDate = allDates.reduce((a, b) => a < b ? a : b);
    axisStart = new Date(minDate.getFullYear(), minDate.getMonth(), 1);
    axisEnd = new Date(axisStart);
    axisEnd.setMonth(axisEnd.getMonth() + 14);
  }

  const points = [];
  if (interval === 'quarterly') {
    let cur = new Date(axisStart.getFullYear(), Math.floor(axisStart.getMonth() / 3) * 3, 1);
    while (cur <= axisEnd) { points.push(new Date(cur)); cur.setMonth(cur.getMonth() + 3); }
  } else if (interval === 'weekly') {
    const weekStart = new Date(axisStart);
    weekStart.setDate(weekStart.getDate() - ((weekStart.getDay() + 6) % 7));
    for (let d = new Date(weekStart); d <= axisEnd; d.setDate(d.getDate() + 7)) points.push(new Date(d));
  } else if (interval === 'monthly') {
    let cur = new Date(axisStart.getFullYear(), axisStart.getMonth(), 1);
    while (cur <= axisEnd) { points.push(new Date(cur)); cur.setMonth(cur.getMonth() + 1); }
  } else { // biweekly
    for (let d = new Date(axisStart); d <= axisEnd; d.setDate(d.getDate() + 14)) points.push(new Date(d));
  }

  const burnValues = points.map(d => {
    const consumed = filteredData.filter(r => r.date <= d).reduce((s, r) => s + r.hours, 0);
    return budget !== null ? Math.max(0, budget - consumed) : consumed;
  });

  let idealData = null;
  let totalBudgetEur = 0;
  if (budget !== null) {
    totalBudgetEur = cfg
      ? (taskFilter ? [filteredTask(cfg, taskFilter)].filter(Boolean) : billableTasks(cfg)).reduce((s, t) => s + t.resources.reduce((ss, r) => ss + r.soldHours * r.hourlyRate, 0), 0)
      : 0;
    const usePhasingIdeal = !taskFilter && cfg?.phasing && Object.keys(cfg.phasing).length > 0 && totalBudgetEur > 0;
    idealData = points.map(d => {
      if (usePhasingIdeal) {
        let cumPhasing = 0;
        Object.entries(cfg.phasing).forEach(([ym, val]) => {
          const y = parseInt(ym.slice(0, 4)), m = parseInt(ym.slice(4, 6));
          if (new Date(y, m - 1, 1) <= d) cumPhasing += val;
        });
        return { y: parseFloat(Math.max(0, budget * (1 - cumPhasing / totalBudgetEur)).toFixed(2)), phasingEur: cumPhasing };
      } else {
        const span = axisEnd - axisStart, elapsed = d - axisStart;
        return { y: parseFloat(Math.max(0, budget * (1 - elapsed / span)).toFixed(2)), phasingEur: null };
      }
    });
  }

  const tooltipBudgetConsumed = cfg
    ? points.map(d => filteredData.filter(r => r.date <= d).reduce((s, r) => s + r.hours * (findRate(r, cfg) ?? 0), 0))
    : null;
  const tooltipPhasingEur = idealData ? idealData.map(v => v.phasingEur) : null;

  let todayIdx = null, todayValue = null;
  if (today && cfg?.startDate && cfg?.endDate) {
    todayValue = remainingAsOf(data, cfg, taskFilter, today, billableData, billableTasks);
    todayIdx = todayIndex(points, today, { start: axisStart, end: axisEnd });
    const cutFrom = todayIdx !== null ? todayIdx + 1 : (today < axisStart ? 0 : points.length);
    if (todayIdx !== null) {
      burnValues[todayIdx] = todayValue;
      if (tooltipBudgetConsumed) tooltipBudgetConsumed[todayIdx] = filteredData.filter(r => r.date <= today).reduce((s, r) => s + r.hours * (findRate(r, cfg) ?? 0), 0);
    }
    for (let j = cutFrom; j < points.length; j++) {
      burnValues[j] = null;
      if (tooltipBudgetConsumed) tooltipBudgetConsumed[j] = null;
    }
  }

  return {
    points, budget, axisStart, axisEnd, interval,
    burnValues,
    idealValues: idealData ? idealData.map(v => v.y) : null,
    hasPhasingEur: idealData ? idealData.some(v => v.phasingEur !== null) : false,
    todayIndex: todayIdx,
    todayValue,
    totalBudgetEur,
    tooltipBudgetConsumed,
    tooltipPhasingEur,
    labels: interval === 'quarterly'
      ? points.map(d => `Q${Math.floor(d.getMonth() / 3) + 1} '${String(d.getFullYear()).slice(2)}`)
      : interval === 'monthly'
      ? points.map(d => d.toLocaleDateString('en-US', { month: 'short', year: '2-digit' }))
      : points.map(d => fmtDateLabel(d)), // weekly/biweekly — matches js/dashboard.js:211's real fmtDateLabel(d) call, not the brief's placeholder format
  };
}

// Generic pivot builder shared by portfolio.html's "Summary by task/role/functional
// area" cards — extracted verbatim (Vue's `this.filterRange`/`this.dashboardProject`
// become explicit `filterRange`/`cfg` parameters) from the former Vue method of the
// same name. `entries` is the caller-built list of {key, label, soldHours, soldEur}
// columns; `byKeyFn(row)` must return the same string as an entry's own `key` for a
// row to count toward that column — callers decide whether that key is a single
// dimension (role, or task) or a composite one (`role + '|' + task`), this function
// itself is agnostic to which.
export function buildSummaryCols(rows, byKeyFn, entries, filterRange, cfg, findRate) {
  const { start, end } = filterRange;
  return entries.map(({ key, label, soldHours, soldEur }) => {
    const keyRows = rows.filter(r => byKeyFn(r) === key);
    const totalConsumed = keyRows.reduce((s, r) => s + r.hours, 0);
    const totalConsumedEur = keyRows.reduce((s, r) => s + r.hours * (findRate(r, cfg) ?? 0), 0);
    const periodRows = keyRows.filter(r => (!start || r.date >= start) && (!end || r.date <= end));
    const inPeriod = periodRows.reduce((s, r) => s + r.hours, 0);
    const inPeriodEur = periodRows.reduce((s, r) => s + r.hours * (findRate(r, cfg) ?? 0), 0);
    return { label, soldHours, soldEur, totalConsumed, totalConsumedEur, inPeriod, inPeriodEur };
  });
}

// Functional-area group membership. A group's `entries` is the precise, current
// shape: [{role, task}], where task === '' means "any task" (a wildcard). Legacy
// projects only have `roles: string[]` (no task association at all) -- normalized
// here to wildcard entries so old group definitions keep working unchanged until
// someone re-edits them in project-config.html's per-(role,task) form. No DB
// migration needed: both shapes are read transparently through this one function.
export function normalizeGroupEntries(grp) {
  if (grp.entries && grp.entries.length) return grp.entries;
  return (grp.roles || []).map(role => ({ role, task: '' }));
}

// True if a timesheet row's (role, task) is claimed by one of a group's entries --
// case-insensitive on both, wildcard entries (task: '') match any task. This is
// the precision mechanism that replaces per-task column splitting for "Summary by
// functional area": a group can claim a role's hours on one task but not another
// (the Bayer case -- same role label, 168/h on Overall Coordination, 130/h on
// Project Management) by adding only the entry it actually wants, instead of the
// report having to guess by fragmenting its own output.
export function entryMatchesRow(entries, role, task) {
  const roleLower = (role || '').toLowerCase();
  const taskLower = (task || '').toLowerCase();
  return entries.some(e => (e.role || '').toLowerCase() === roleLower && (!e.task || e.task.toLowerCase() === taskLower));
}

// Currency code to show a total that sums several projects' amounts (which are in each project's own
// currency): the shared code when every project has the same one, else EUR (no single meaningful currency).
export function commonCurrency(cfgs) {
  const codes = new Set((cfgs || []).map(c => c.currency || 'EUR'));
  return codes.size === 1 ? [...codes][0] : 'EUR';
}

// Overview redesign (Cycle 1) — row model, card metrics and layout helpers for
// portfolio.html's Card/List views. See docs/superpowers/specs/2026-10-08-portfolio-overview-cycle1-views-design.md.

// Sorts a copy of `rows` ('client': clientName asc, then programs before projects
// within the same client, then name; 'name': name only, kind ignored). localeCompare
// throughout so an empty clientName sorts first without throwing.
export function buildPortfolioRows(rows, sortMode) {
  const copy = [...rows];
  if (sortMode === 'name') {
    return copy.sort((a, b) => a.name.localeCompare(b.name));
  }
  return copy.sort((a, b) => {
    const clientCmp = (a.clientName || '').localeCompare(b.clientName || '');
    if (clientCmp !== 0) return clientCmp;
    const kindCmp = (a.kind === 'program' ? 0 : 1) - (b.kind === 'program' ? 0 : 1);
    if (kindCmp !== 0) return kindCmp;
    return a.name.localeCompare(b.name);
  });
}

// Percentage of `sold` consumed by `spent`. null when there is nothing sold to
// measure against (Review Focus 4: sold > 0 and spent === 0 is 0%, not null).
export function spentPercent(spent, sold) {
  if (!sold || sold <= 0) return null;
  return Math.round((spent / sold) * 100);
}

// Bar color state for a spentPercent() result, thresholds from spec §6.3 (85/100).
export function spentBarState(pct) {
  if (pct === null || pct === undefined) return 'none';
  if (pct < 85) return 'normal';
  if (pct <= 100) return 'warning';
  return 'danger';
}

// Count of a program's children currently "Started At Risk" (exact spelling from
// js/lib/status-rules.js's statusFilterOptions).
export function programAtRisk(children) {
  return (children || []).filter(c => c.status === 'Started At Risk').length;
}

// Validates a stored 'PDash_portfolioLayout' value, falling back to 'card' for
// anything else (Review Focus 1: missing/invalid storage opens in Card, not blank).
export function readLayoutPreference(raw) {
  return raw === 'list' ? 'list' : 'card';
}

// Grid column count for a given container width, thresholds from spec §13.
export function columnsForWidth(width) {
  if (width >= 1000) return 3;
  if (width >= 640) return 2;
  return 1;
}

// Resolves the currently-expanded program id against the live row set (Review Focus
// 2: a program removed by a filter must not leave the children panel orphaned).
export function resolveExpandedProgramId(currentId, rows) {
  if (!currentId) return null;
  const stillPresent = (rows || []).some(r => r.kind === 'program' && r.id === currentId);
  return stillPresent ? currentId : null;
}

// Keeps the two views' expansion state in step when the layout switches. The Card shows
// one program at a time and the List several, so the mapping is asymmetric: going to the
// List moves the card's open program to the END of the list's order, and coming back to
// the Card adopts whatever is last. Moving rather than merely inserting is what makes the
// round trip honour the user's latest choice: an id already in the set would otherwise
// keep its old position and some other program would still be "last". The set is never
// pruned, so switching back and forth never closes the other programs.
export function syncExpansionOnLayoutChange(layout, expandedProgramId, listExpandedIds) {
  const ids = [...(listExpandedIds || [])];
  if (layout === 'list') {
    if (!expandedProgramId) return { expandedProgramId, listExpandedIds: ids };
    return { expandedProgramId, listExpandedIds: ids.filter(x => x !== expandedProgramId).concat(expandedProgramId) };
  }
  return { expandedProgramId: ids.length ? ids[ids.length - 1] : null, listExpandedIds: ids };
}

// The Card's expand/collapse toggle, keeping the List's set in step as it goes. Opening
// moves the program to the end of the list order (so a later switch to Card adopts it);
// closing removes it, which is what makes a collapse propagate — otherwise the id stayed
// in the set and the next round trip silently re-opened the panel the user just closed.
export function toggleCardExpansion(id, expandedProgramId, listExpandedIds) {
  const rest = [...(listExpandedIds || [])].filter(x => x !== id);
  if (expandedProgramId === id) return { expandedProgramId: null, listExpandedIds: rest };
  return { expandedProgramId: id, listExpandedIds: rest.concat(id) };
}

window.toggleCardExpansion = toggleCardExpansion;
window.syncExpansionOnLayoutChange = syncExpansionOnLayoutChange;
window.buildPortfolioRows = buildPortfolioRows;
window.projectMoney = projectMoney;
window.sumProjectMoney = sumProjectMoney;
window.spentPercent = spentPercent;
window.spentBarState = spentBarState;
window.programAtRisk = programAtRisk;
window.readLayoutPreference = readLayoutPreference;
window.columnsForWidth = columnsForWidth;
window.resolveExpandedProgramId = resolveExpandedProgramId;

window.commonCurrency = commonCurrency;
window.computeKpis = computeKpis;
window.computeBurndownPoints = computeBurndownPoints;
window.remainingAsOf = remainingAsOf;
window.buildSummaryCols = buildSummaryCols;
window.normalizeGroupEntries = normalizeGroupEntries;
window.entryMatchesRow = entryMatchesRow;
