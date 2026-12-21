// js/lib/pipeline-deal-history.js
// Pure view model of the deal-history drawer of pipeline-reporting.html, from the answer of
// GET /api/pipeline-reporting/deal-history. No weighted value is ever produced here.
// Native ES module with a window bridge; read the bridge only after DOMContentLoaded.
import { formatMoney } from './money.js?v=8';
import { formatDayText } from './dates.js?v=9';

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

function eventItem(e, labelOf, money) {
  const tag = (t) => (labelOf ? t + ' · ' + e.versionLabel : t);
  const base = { dateText: formatDayText(dayOfEvent(e)) };
  if (e.type === 'snapshot') {
    return {
      ...base, kind: 'snapshot',
      title: e.kind === 'on_request' ? 'on-request snapshot' + (e.label ? ' · ' + e.label : '') : 'month-end snapshot',
      sub: typeof e.weight === 'number' ? 'Weight in force ' + e.weight + '%' : '',
      stage: e.stage, fee: typeof e.feeEur === 'number' ? money(e.feeEur) : null,
    };
  }
  if (e.type === 'stage') {
    return {
      ...base, kind: 'stage', title: tag('stage change'),
      sub: 'Moved by ' + who(e.by) + ' · fee ' + money(e.feeBefore) + ' → ' + money(e.feeAfter),
      stage: e.to, fee: money(e.feeAfter),
    };
  }
  if (e.type === 'published') {
    return { ...base, kind: 'published', title: tag('created'), sub: 'Published by ' + who(e.by), stage: e.stage, fee: money(e.fee) };
  }
  return {
    ...base, kind: 'versionCreated',
    title: labelOf ? 'version ' + e.versionLabel + ' created' : 'version created',
    sub: 'by ' + who(e.by), stage: e.stage, fee: money(e.fee),
  };
}

// The value a line point takes from an event, or null when the event has no fee.
function pointOf(e) {
  const day = dayOfEvent(e);
  if (e.type === 'snapshot') return typeof e.feeEur === 'number' ? { key: keyOf(e), day, stage: e.stage, fee: e.feeEur } : null;
  if (e.type === 'stage') return { key: keyOf(e), day, stage: e.to, fee: e.feeAfter };
  return { key: keyOf(e), day, stage: e.stage, fee: e.fee };
}

function buildLine(answer, todayIso, money) {
  const raw = answer.events.map(pointOf).filter(p => p && typeof p.fee === 'number');
  if (answer.current) raw.push({ key: romeDayEnd(todayIso) + 1, day: todayIso, stage: answer.current.stage, fee: answer.current.feeEur });
  raw.sort((a, b) => a.key - b.key);

  const dayNum = (d) => Date.parse(d + 'T00:00:00Z') / 86400000;
  const t0 = raw.length ? dayNum(raw[0].day) : 0;
  const span = raw.length ? dayNum(raw[raw.length - 1].day) - t0 : 0;
  const fees = raw.map(p => p.fee);
  const lo = Math.min(...fees);
  const hi = Math.max(...fees);
  const padY = 8;
  const points = raw.map((p, i) => ({
    x: span > 0 ? Math.round((dayNum(p.day) - t0) / span * LINE_BOX.width * 100) / 100
      : (raw.length > 1 ? Math.round(i / (raw.length - 1) * LINE_BOX.width) : LINE_BOX.width / 2),
    y: hi > lo
      ? Math.round((LINE_BOX.height - padY - (p.fee - lo) / (hi - lo) * (LINE_BOX.height - 2 * padY)) * 100) / 100
      : LINE_BOX.height / 2,
    stage: p.stage,
    dateText: shortDay(p.day),
    title: shortDay(p.day) + ' · ' + p.stage + ' · ' + money(p.fee),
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

export function buildDealHistory(answer, { todayIso, currencies }) {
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

  const since = answer.inStageSince;
  const tiles = {
    stage: cur ? cur.stage : null,
    stageText: cur ? cur.stage : 'Not in the pipeline',
    fee: cur ? money(cur.feeEur) : '—',
    feeOriginal: cur && cur.currency !== 'EUR' ? formatMoney(cur.feeOriginal, cur.currency, currencies) : null,
    since: since && since.recorded ? formatDayText(dayOf(since.date)) : 'Not recorded',
    sinceSub: answer.historyStartsAt ? 'History starts ' + formatDayText(dayOf(answer.historyStartsAt)) : 'No history recorded',
  };

  const sorted = events.slice().sort((x, y) => keyOf(y) - keyOf(x));
  const items = [];
  if (cur) {
    items.push({
      kind: 'today', dateText: formatDayText(todayIso), title: 'today', sub: '', stage: cur.stage, fee: money(cur.feeEur),
    });
  }
  for (const e of sorted) items.push(eventItem(e, labelOf, money));

  let recordedFrom = null;
  if (answer.historyStartsAt && events.length) {
    const oldest = events.reduce((m, e) => (dayOfEvent(e) < m ? dayOfEvent(e) : m), dayOfEvent(events[0]));
    const start = dayOf(answer.historyStartsAt);
    if (start > oldest) recordedFrom = 'Stage changes are recorded from ' + formatDayText(start) + '.';
  }

  return {
    header, tiles, line: buildLine(a, todayIso, money), items, recordedFrom,
    costGridHref: cur ? '/costgrid.html?cgId=' + encodeURIComponent(answer.costGridId) + '&verId=' + encodeURIComponent(cur.versionId) : null,
  };
}

if (typeof window !== 'undefined') {
  window.buildDealHistory = buildDealHistory;
}
