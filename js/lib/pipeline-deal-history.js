// js/lib/pipeline-deal-history.js
// Pure view model of the deal-history drawer of pipeline-reporting.html, from the answer of
// GET /api/pipeline-reporting/deal-history. With `weighted`, each fee is weighed with the weight recorded on its
// own entry (`fee × weight / 100`); an entry whose weight is null stays real.
// Native ES module with a window bridge; read the bridge only after DOMContentLoaded.
import { formatMoney } from './money.js?v=8';
import { formatDayText } from './dates.js?v=10';

export const LINE_BOX = { width: 520, height: 90 };

const LABEL_GAP = 84;   // units of LINE_BOX: closer labels would overlap
const shortDay = (iso) => formatDayText(iso).replace(/, \d{4}$/, '');
// A day ('YYYY-MM-DD') passes through; a timestamp becomes its Europe/Rome day, like snapshot dates and today.
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const dayOf = (ts) => (DAY.test(String(ts)) ? String(ts)
  : new Date(ts).toLocaleDateString('en-CA', { timeZone: 'Europe/Rome' }));
const who = (name) => name || 'unknown user';

// The end of a Europe/Rome day as an instant in ms (its twin on the server is romeDayEnd in api/src/lib/deal-history.js).
function romeDayEnd(day) {
  const [y, m, d] = day.split('-').map(Number);
  const noon = new Date(Date.UTC(y, m - 1, d, 12));
  const hourInRome = Number(new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Rome', hour: '2-digit', hourCycle: 'h23' }).format(noon));
  return Date.UTC(y, m - 1, d, 23, 59, 59, 999) - (hourInRome - 12) * 3600000;
}
// Order key of an event, an instant: a snapshot counts as the end of its Rome day, any other event as its own time.
const keyOf = (e) => (e.type === 'snapshot' ? romeDayEnd(e.date) : Date.parse(e.at));
const dayOfEvent = (e) => (e.type === 'snapshot' ? e.date : dayOf(e.at));

// The fee as shown, and its `title` (weighted · real), from a fee and the weight recorded with it.
function feeOf(fee, weight, weighted, money) {
  if (typeof fee !== 'number') return { fee: money(fee), title: null };
  if (!weighted) return { fee: money(fee), title: null };
  if (typeof weight !== 'number') return { fee: money(fee), title: money(fee) };
  const w = fee * weight / 100;
  return { fee: money(w), title: money(w) + ' weighted · ' + money(fee) + ' real' };
}
const withTitle = (f) => (f.title === null ? { fee: f.fee } : { fee: f.fee, feeTitle: f.title });

function eventItem(e, labelOf, money, weighted) {
  const tag = (t) => (labelOf ? t + ' · ' + e.versionLabel : t);
  const base = { dateText: formatDayText(dayOfEvent(e)) };
  if (e.type === 'snapshot') {
    const f = typeof e.feeEur === 'number' ? withTitle(feeOf(e.feeEur, e.weight, weighted, money)) : { fee: null };
    return {
      ...base, kind: 'snapshot',
      title: e.kind === 'on_request' ? 'on-request snapshot' + (e.label ? ' · ' + e.label : '') : 'month-end snapshot',
      sub: typeof e.weight === 'number' ? 'Weight in force ' + e.weight + '%' : '',
      stage: e.stage, ...f,
    };
  }
  if (e.type === 'stage') {
    return {
      ...base, kind: 'stage', title: tag('stage change'),
      sub: 'Moved by ' + who(e.by) + ' · ' + (weighted ? 'Real fee ' : 'fee ') + money(e.feeBefore) + ' → ' + money(e.feeAfter),
      stage: e.to, ...withTitle(feeOf(e.feeAfter, e.weight, weighted, money)),
    };
  }
  if (e.type === 'published') {
    return { ...base, kind: 'published', title: tag('created'), sub: 'Published by ' + who(e.by), stage: e.stage, ...withTitle(feeOf(e.fee, e.weight, weighted, money)) };
  }
  return {
    ...base, kind: 'versionCreated',
    title: labelOf ? 'version ' + e.versionLabel + ' created' : 'version created',
    sub: 'by ' + who(e.by), stage: e.stage, ...withTitle(feeOf(e.fee, e.weight, weighted, money)),
  };
}

// The value a line point takes from an event, or null when the event has no fee.
function pointOf(e) {
  const day = dayOfEvent(e);
  if (e.type === 'snapshot') return typeof e.feeEur === 'number' ? { key: keyOf(e), day, stage: e.stage, fee: e.feeEur, weight: e.weight } : null;
  if (e.type === 'stage') return { key: keyOf(e), day, stage: e.to, fee: e.feeAfter, weight: e.weight };
  return { key: keyOf(e), day, stage: e.stage, fee: e.fee, weight: e.weight };
}

function buildLine(answer, todayIso, money, weighted) {
  const raw = answer.events.map(pointOf).filter(p => p && typeof p.fee === 'number');
  if (answer.current) raw.push({ key: romeDayEnd(todayIso) + 1, day: todayIso, stage: answer.current.stage, fee: answer.current.feeEur, weight: answer.current.weight });
  // the plotted value: weighed with the point's own weight when asked and recorded, else the real fee
  for (const p of raw) p.shown = weighted && typeof p.weight === 'number' ? p.fee * p.weight / 100 : p.fee;
  raw.sort((a, b) => a.key - b.key);

  const dayNum = (d) => Date.parse(d + 'T00:00:00Z') / 86400000;
  const t0 = raw.length ? dayNum(raw[0].day) : 0;
  const span = raw.length ? dayNum(raw[raw.length - 1].day) - t0 : 0;
  const fees = raw.map(p => p.shown);
  const lo = Math.min(...fees);
  const hi = Math.max(...fees);
  const padY = 8;
  const points = raw.map((p, i) => ({
    x: span > 0 ? Math.round((dayNum(p.day) - t0) / span * LINE_BOX.width * 100) / 100
      : (raw.length > 1 ? Math.round(i / (raw.length - 1) * LINE_BOX.width) : LINE_BOX.width / 2),
    y: hi > lo
      ? Math.round((LINE_BOX.height - padY - (p.shown - lo) / (hi - lo) * (LINE_BOX.height - 2 * padY)) * 100) / 100
      : LINE_BOX.height / 2,
    stage: p.stage,
    dateText: shortDay(p.day),
    title: shortDay(p.day) + ' · ' + p.stage + ' · '
      + (weighted && typeof p.weight === 'number' ? money(p.shown) + ' weighted · ' + money(p.fee) + ' real' : money(p.fee)),
  }));

  const labels = [];
  if (points.length) {
    // Up to six labels, each at least LABEL_GAP from the one before; the first and the last always stay.
    const last = points.length - 1;
    const pick = [0];
    for (let i = 1; i < last && pick.length < 5; i++) {
      if (points[i].x - points[pick[pick.length - 1]].x >= LABEL_GAP && points[last].x - points[i].x >= LABEL_GAP) pick.push(i);
    }
    if (last > 0) pick.push(last);
    for (const i of pick) labels.push({ x: points[i].x, text: points[i].dateText });
  }
  return { enough: points.length >= 2, points, labels };
}

export function buildDealHistory(answer, { todayIso, currencies, weighted = false }) {
  const money = (n) => (typeof n === 'number' ? formatMoney(n, 'EUR', currencies, { rounded: true }) : '—');
  const cur = answer.current;
  const events = answer.events || [];
  const a = { ...answer, events };

  const versions = new Set(events.filter(e => e.versionId).map(e => e.versionId));
  const labelOf = versions.size > 1;

  const header = {
    name: answer.proposalName || 'Untitled proposal',
    meta: [answer.clientName || 'No client', answer.pot ? answer.pot.name + ' POT' : 'No POT',
      answer.ownerName ? 'owner ' + answer.ownerName : null].filter(Boolean).join(' · '),
  };

  const curFee = cur ? feeOf(cur.feeEur, cur.weight, weighted, money) : null;
  const since = answer.inStageSince;
  const tiles = {
    stage: cur ? cur.stage : null,
    stageText: cur ? cur.stage : 'Not in the pipeline',
    fee: cur ? curFee.fee : '—',
    ...(weighted && cur ? { feeTitle: curFee.title } : {}),
    feeOriginal: cur && cur.currency !== 'EUR' ? formatMoney(cur.feeOriginal, cur.currency, currencies) : null,
    since: since && since.recorded ? formatDayText(dayOf(since.date)) : 'Not recorded',
    sinceSub: answer.historyStartsAt ? 'History starts ' + formatDayText(dayOf(answer.historyStartsAt)) : 'No history recorded',
  };

  const sorted = events.slice().sort((x, y) => keyOf(y) - keyOf(x));
  const items = [];
  if (cur) {
    items.push({
      kind: 'today', dateText: formatDayText(todayIso), title: 'today', sub: '', stage: cur.stage, ...withTitle(curFee),
    });
  }
  for (const e of sorted) items.push(eventItem(e, labelOf, money, weighted));

  let recordedFrom = null;
  if (answer.historyStartsAt && events.length) {
    const oldest = events.reduce((m, e) => (dayOfEvent(e) < m ? dayOfEvent(e) : m), dayOfEvent(events[0]));
    const start = dayOf(answer.historyStartsAt);
    if (start > oldest) recordedFrom = 'Stage changes are recorded from ' + formatDayText(start) + '.';
  }

  return {
    header, tiles, line: buildLine(a, todayIso, money, weighted), items, recordedFrom,
    costGridHref: cur ? '/costgrid.html?cgId=' + encodeURIComponent(answer.costGridId) + '&verId=' + encodeURIComponent(cur.versionId) : null,
  };
}

if (typeof window !== 'undefined') {
  window.buildDealHistory = buildDealHistory;
}
