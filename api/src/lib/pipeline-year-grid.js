// Pure pivot of the "Movements over the year" grid (pipeline reporting cycle E2): one row per deal of the
// pipeline year, one column per month of that year. No DB and no clock: the caller passes today as 'YYYY-MM-DD'.

const day = (v) => String(v).slice(0, 10);

function byRecency(a, b) {
  const d = day(b.asOf).localeCompare(day(a.asOf));
  return d !== 0 ? d : String(b.takenAt || '').localeCompare(String(a.takenAt || ''));
}

// monthEnds: [{ snapshotId, asOf, takenAt, rows }]; live: the live deal rows (all years).
// Deal rows: { costGridId, proposalName, stage, clientId, clientName, currency, feeOriginal, feeEur, pipelineYear }.
function buildYearGrid({ year, todayIso, monthEnds, live }) {
  const prefix = `${year}-`;
  const chosen = new Array(12).fill(null);
  for (const s of [...(monthEnds || [])].sort(byRecency)) {
    const a = day(s.asOf);
    if (!a.startsWith(prefix)) continue;
    const i = Number(a.slice(5, 7)) - 1;
    if (i >= 0 && i < 12 && !chosen[i]) chosen[i] = s;
  }

  const today = todayIso ? day(todayIso) : null;
  const todayIdx = today && today.startsWith(prefix) ? Number(today.slice(5, 7)) - 1 : -1;

  const months = [];
  const columns = []; // per month: Map costGridId -> row, or null when the month has no data
  for (let i = 0; i < 12; i++) {
    let source = null;
    let asOf = null;
    let snapshotId = null;
    let rows = null;
    if (chosen[i]) {
      source = 'snapshot';
      asOf = day(chosen[i].asOf);
      snapshotId = chosen[i].snapshotId;
      rows = chosen[i].rows;
    } else if (i === todayIdx) {
      source = 'today';
      asOf = today;
      rows = live;
    }
    months.push({ month: i + 1, asOf, snapshotId, source });
    if (!rows) { columns.push(null); continue; }
    const col = new Map();
    for (const r of rows) {
      if (r.pipelineYear === year && !col.has(r.costGridId)) col.set(r.costGridId, r);
    }
    columns.push(col);
  }

  // An upcoming year (later than the year of today) has a baseline column before January: the live rows of that year.
  const future = !!today && Number(today.slice(0, 4)) < year;
  let baseCol = null;
  if (future) {
    baseCol = new Map();
    for (const r of live || []) {
      if (r.pipelineYear === year && !baseCol.has(r.costGridId)) baseCol.set(r.costGridId, r);
    }
  }

  const ids = new Set();
  if (baseCol) for (const id of baseCol.keys()) ids.add(id);
  for (const col of columns) if (col) for (const id of col.keys()) ids.add(id);

  const deals = [];
  for (const id of ids) {
    const cells = new Array(12).fill(null);
    const b = baseCol && baseCol.get(id);
    const baselineCell = b ? { stage: b.stage, currency: b.currency, feeOriginal: b.feeOriginal, feeEur: b.feeEur, feeChanged: false } : null;
    let prev = b || null;
    let last = b || null;
    let lastMonth = 0;
    for (let i = 0; i < 12; i++) {
      const r = columns[i] && columns[i].get(id);
      if (!r) continue;
      const feeChanged = prev !== null && (prev.feeOriginal !== r.feeOriginal || prev.currency !== r.currency);
      cells[i] = { stage: r.stage, currency: r.currency, feeOriginal: r.feeOriginal, feeEur: r.feeEur, feeChanged };
      prev = r;
      last = r;
      lastMonth = i + 1;
    }
    deals.push({
      costGridId: id, name: last.proposalName, clientId: last.clientId, clientName: last.clientName, currency: last.currency,
      current: { stage: last.stage, feeOriginal: last.feeOriginal, feeEur: last.feeEur, month: lastMonth },
      baselineCell,
      cells,
    });
  }
  deals.sort((a, b) => {
    if (a.name !== b.name) return String(a.name).localeCompare(String(b.name));
    return String(a.costGridId).localeCompare(String(b.costGridId));
  });
  return { year, months, baseline: future ? { asOf: today, source: 'today' } : null, deals };
}

module.exports = { buildYearGrid };
