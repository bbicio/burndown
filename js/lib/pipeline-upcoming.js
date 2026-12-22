// js/lib/pipeline-upcoming.js
// Pure rules for the upcoming pipeline year of pipeline-reporting.html: when a year counts as upcoming, and the
// deal list shown in Movements · Between dates. Spec 2026-12-22 pipeline-reporting-baseline, sections 4 and 6.
// Bridged onto `window` for classic scripts.
import { formatMoney } from './money.js?v=8';

const STAGE_RANK = { Committed: 0, Anticipated: 1, Expected: 2, SIP: 3 };
const STAGE_SHORT = { SIP: 'SIP', Expected: 'Exp', Anticipated: 'Ant', Committed: 'Com' };

// A year after the year of today (the date of the live reading). Without a date: false.
export function isUpcomingYear(year, todayIso) {
  if (typeof todayIso !== 'string' || !/^\d{4}-/.test(todayIso)) return false;
  return Number(year) > Number(todayIso.slice(0, 4));
}

// The open deals of an upcoming year (Canceled excluded), Committed first, then by fee descending, then name.
export function upcomingDealList(deals, { weighted = null, currencies } = {}) {
  const open = (deals || []).filter((d) => d && STAGE_RANK[d.stage] !== undefined);
  open.sort((a, b) => (
    STAGE_RANK[a.stage] - STAGE_RANK[b.stage]
    || (b.feeEur || 0) - (a.feeEur || 0)
    || String(a.proposalName || '').localeCompare(String(b.proposalName || ''), 'en')
  ));
  const rows = open.map((d) => ({
    costGridId: d.costGridId,
    name: d.proposalName,
    clientName: d.clientName || '—',
    stage: d.stage,
    short: STAGE_SHORT[d.stage],
    feeText: formatMoney(d.feeEur, 'EUR', currencies, { rounded: true }),
    title: d.currency && d.currency !== 'EUR'
      ? `${formatMoney(d.feeOriginal, d.currency, currencies, { rounded: true })} · ${d.currency}`
      : '',
  }));
  const total = open.reduce((s, d) => Math.round((s + (d.feeEur || 0)) * 100) / 100, 0);
  return {
    rows,
    total,
    totalText: formatMoney(total, 'EUR', currencies, { rounded: true }),
    weightedText: weighted == null ? null : formatMoney(weighted, 'EUR', currencies, { rounded: true }),
  };
}

if (typeof window !== 'undefined') {
  window.isUpcomingYear = isUpcomingYear;
  window.upcomingDealList = upcomingDealList;
}
