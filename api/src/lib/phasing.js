// The phasing calculation (spec 2026-12-21-pipeline-reporting-c3-snapshot-phasing §3.1), one copy shared by
// /api/reporting/phasing, /api/reporting/project-phasing, /api/exports/phasing, the snapshot capture and the
// "as of" phasing reading. task_roles.days stores HOURS: a month's hours are the stored hours spread evenly over
// the months of the task, or of the version when the task has no dates. Everything works on the whole arc of
// months; clipToYear cuts it to one year where a caller needs it.

const pad = (m) => String(m).padStart(2, '0');
const round1 = (n) => Math.round(n * 10) / 10;
const round2 = (n) => Math.round(n * 100) / 100;
const rateOf = (r) => parseFloat(r) || 1;

// 'YYYY-MM' months from start to end (YYYYMM…, first six characters), both included; [] when one is missing.
function monthsBetween(start, end) {
  if (!start || !end || start.length < 6 || end.length < 6) return [];
  let y = parseInt(start.slice(0, 4), 10), m = parseInt(start.slice(4, 6), 10);
  const ey = parseInt(end.slice(0, 4), 10), em = parseInt(end.slice(4, 6), 10);
  const out = [];
  while (y < ey || (y === ey && m <= em)) {
    out.push(`${y}-${pad(m)}`);
    if (++m > 12) { m = 1; y++; }
  }
  return out;
}

// { month: hours } — the task's months when it has both dates, else the version's, else nothing.
function distribute(hours, taskStart, taskEnd, verStart, verEnd) {
  let months = monthsBetween(taskStart, taskEnd);
  const taskDated = taskStart && taskEnd && taskStart.length >= 6 && taskEnd.length >= 6;
  if (!taskDated) months = monthsBetween(verStart, verEnd);
  if (!months.length) return {};
  const per = parseFloat(hours) / months.length;
  const out = {};
  for (const mo of months) out[mo] = (out[mo] || 0) + per;
  return out;
}

// Task-role rows → Map versionId → { meta, months: { month: { hours, amount } } }, amounts in the version's
// currency, unrounded, over the whole arc. A version whose rows have no dates is listed with months {}.
// { perRowRate: true } (the phasing export): each row's amount is divided by the version's rate before it is
// added, so the months are in EUR in the export's own conversion order.
function phasingByVersion(rows, { perRowRate = false } = {}) {
  const versions = new Map();
  for (const r of rows) {
    if (!versions.has(r.version_id)) {
      versions.set(r.version_id, {
        cgId: r.cg_id, versionId: r.version_id,
        name: r.cg_name, versionLabel: r.version_label,
        pipeline: r.pipeline,
        currency: r.currency || 'EUR',
        currencyRate: rateOf(r.currency_rate),
        clientId: r.client_id || null,
        startDate: r.ver_start || '', endDate: r.ver_end || '',
        months: {},
      });
    }
    const v = versions.get(r.version_id);
    const rate = parseFloat(r.hourly_rate) || 0;
    const fx = rateOf(r.currency_rate);
    for (const [mo, h] of Object.entries(distribute(r.days, r.task_start, r.task_end, r.ver_start, r.ver_end))) {
      if (!v.months[mo]) v.months[mo] = { hours: 0, amount: 0 };
      v.months[mo].hours += h;
      v.months[mo].amount += perRowRate ? (h * rate) / fx : h * rate;
    }
  }
  return versions;
}

// Only the months 'year-01'…'year-12'.
function clipToYear(months, year) {
  const lo = `${year}-01`, hi = `${year}-12`;
  return Object.fromEntries(Object.entries(months || {}).filter(([mo]) => mo >= lo && mo <= hi));
}

// projects.phasing { YYYYMM: amount } → { 'YYYY-MM': number }, whole arc.
function projectMonths(phasing) {
  const out = {};
  for (const [k, v] of Object.entries(phasing || {})) out[`${k.slice(0, 4)}-${k.slice(4, 6)}`] = parseFloat(v) || 0;
  return out;
}

// One stored month: hours to 1 decimal (null stays null), amounts to 2; a missing or zero rate counts as 1.
function roundMonth({ hours, amount }, rate) {
  return {
    hours: hours == null ? null : round1(hours),
    amountOriginal: round2(amount),
    amountEur: round2(amount / rateOf(rate)),
  };
}

// The phasing reading of one year from deals (readDeals shape, already of that year) and rounded rows
// (pipeline_snapshot_phasing in camelCase, already of that kind). Proposals: one entity per deal, phased when it
// has a row anywhere on the arc. Projects: one entity per project found in the rows of a listed deal. Totals:
// the year's rows of the entities that are not Canceled.
function phasingReading({ year, kind, phasingRecorded, deals, rows }) {
  const months = Array.from({ length: 12 }, (_, i) => `${year}-${pad(i + 1)}`);
  const isProject = kind === 'project';
  const totals = Object.fromEntries(months.map((m) => [m, { hours: isProject ? null : 0, amountEur: 0 }]));
  if (!phasingRecorded) return { phasingRecorded: false, months, entities: [], totals };

  const inYear = new Set(months);
  const monthsOf = (list) => Object.fromEntries(list.filter((r) => inYear.has(r.month))
    .sort((x, y) => (x.month < y.month ? -1 : x.month > y.month ? 1 : 0))
    .map((r) => [r.month, { hours: r.hours, amountOriginal: r.amountOriginal, amountEur: r.amountEur }]));

  const entities = [];
  if (isProject) {
    const byDeal = new Map(deals.map((d) => [d.costGridId, d]));
    const byProject = new Map();
    for (const r of rows) {
      if (!byDeal.has(r.costGridId)) continue;
      if (!byProject.has(r.entityId)) byProject.set(r.entityId, []);
      byProject.get(r.entityId).push(r);
    }
    const projectIds = [...byProject.keys()].sort();
    for (const d of deals) {
      for (const entityId of projectIds) {
        const list = byProject.get(entityId);
        if (list[0].costGridId !== d.costGridId) continue;
        entities.push({
          costGridId: d.costGridId, entityId, name: list[0].entityName, stage: d.stage, currency: list[0].currency,
          currencyRate: d.currencyRate, phased: true, months: monthsOf(list),
        });
      }
    }
  } else {
    const byVersion = new Map();
    for (const r of rows) {
      if (!byVersion.has(r.entityId)) byVersion.set(r.entityId, []);
      byVersion.get(r.entityId).push(r);
    }
    for (const d of deals) {
      const list = byVersion.get(d.versionId) || [];
      entities.push({
        costGridId: d.costGridId, entityId: d.versionId, name: d.proposalName, stage: d.stage, currency: d.currency,
        currencyRate: d.currencyRate, phased: list.length > 0, months: monthsOf(list),
      });
    }
  }

  for (const e of entities) {
    if (e.stage === 'Canceled') continue;
    for (const [mo, v] of Object.entries(e.months)) {
      if (!isProject) totals[mo].hours = round1(totals[mo].hours + (v.hours || 0));
      totals[mo].amountEur = round2(totals[mo].amountEur + v.amountEur);
    }
  }
  return { phasingRecorded: true, months, entities, totals };
}

module.exports = { monthsBetween, distribute, phasingByVersion, clipToYear, projectMonths, roundMonth, phasingReading };
