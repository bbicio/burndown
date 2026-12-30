// The single browser date module. Storage formats: months 'YYYYMM', days 'YYYYMMDD'
// (in memory in costgrid: ISO 'YYYY-MM-DD'). All calendar arithmetic goes through
// Date.UTC — a local-timezone Date constructor shifts the day in negative-offset zones.
// Server twin: api/src/lib/dates.js.

function daysInMonth(year, month) {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

function splitDay(v) {
  if (typeof v !== 'string') return null;
  let m = v.match(/^(\d{4})(\d{2})(\d{2})$/) || v.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return null;
  const y = Number(m[1]);
  const mo = Number(m[2]);
  const d = Number(m[3]);
  if (mo < 1 || mo > 12 || d < 1 || d > daysInMonth(y, mo)) return null;
  return [m[1], m[2], m[3]];
}

function isEmpty(v) {
  return v === '' || v === null || v === undefined;
}

export function isMonth(v) {
  return typeof v === 'string' && /^\d{6}$/.test(v) && Number(v.slice(4)) >= 1 && Number(v.slice(4)) <= 12;
}

export function isDay(v) {
  return splitDay(v) !== null;
}

export function toYmd(v) {
  const p = splitDay(v);
  return p ? p.join('') : null;
}

export function toIso(v) {
  const p = splitDay(v);
  return p ? p.join('-') : null;
}

export function monthFirstDay(ym) {
  if (!isMonth(ym)) return null;
  return `${ym.slice(0, 4)}-${ym.slice(4)}-01`;
}

export function monthLastDay(ym) {
  if (!isMonth(ym)) return null;
  const last = daysInMonth(Number(ym.slice(0, 4)), Number(ym.slice(4)));
  return `${ym.slice(0, 4)}-${ym.slice(4)}-${String(last).padStart(2, '0')}`;
}

// Normalises a value to a comparable key: months stay 'YYYYMM', days become 'YYYYMMDD'.
// Returns null when invalid. Months and days are never mixed by callers.
function key(v) {
  if (isMonth(v)) return v;
  return toYmd(v);
}

export function isOrdered(start, end) {
  if (isEmpty(start) || isEmpty(end)) {
    // A non-empty side must still be valid.
    if (!isEmpty(start) && key(start) === null) return false;
    if (!isEmpty(end) && key(end) === null) return false;
    return true;
  }
  const a = key(start);
  const b = key(end);
  if (a === null || b === null) return false;
  return b >= a;
}

export function periodError(start, end, { kind, label }) {
  const isValid = kind === 'month' ? isMonth : isDay;
  const expected = kind === 'month' ? 'YYYYMM' : 'YYYY-MM-DD';
  const shown = v => (kind === 'month' ? `${v.slice(0, 4)}-${v.slice(4)}` : toIso(v));
  for (const [name, v] of [['start', start], ['end', end]]) {
    if (!isEmpty(v) && !isValid(v)) return `Invalid ${label} ${name} date "${v}": expected ${expected}.`;
  }
  if (!isEmpty(start) && !isEmpty(end) && !isOrdered(start, end)) {
    const cap = label.charAt(0).toUpperCase() + label.slice(1);
    return `${cap} end date (${shown(end)}) is before its start date (${shown(start)}).`;
  }
  return null;
}

const periodSide = v => (v === null || v === undefined ? '' : String(v).trim());

// The two helpers below are used only by periodState, the one place that derives "invalid" and "range".
// A period (YYYYMM sides, either may be empty) is invalid when a side is not a month or the start is after the end.
function isPeriodInvalid(ps, pe) {
  return (ps !== '' && !isMonth(ps)) || (pe !== '' && !isMonth(pe)) || (ps !== '' && pe !== '' && ps > pe);
}

// The period as shown in a message: `2026-04 – 2026-12`, an empty side as `…`, a side that is not a month as typed.
function periodRangeText(ps, pe) {
  const show = v => (v === '' ? '…' : isMonth(v) ? `${v.slice(0, 4)}-${v.slice(4)}` : v);
  return `${show(ps)} – ${show(pe)}`;
}

export function taskPeriodError(start, end, periodStart, periodEnd, { label, parent }) {
  const ps = periodSide(periodStart);
  const pe = periodSide(periodEnd);
  if ((!isEmpty(start) && !isDay(start)) || (!isEmpty(end) && !isDay(end))) return null;
  if (isEmpty(start) && isEmpty(end)) return null;
  const { invalid, range } = periodState(ps, pe);
  if (invalid) {
    return `The ${parent} period (${range}) is not valid: fix it before setting task dates.`;
  }
  const first = ps === '' ? null : monthFirstDay(ps);
  const last = pe === '' ? null : monthLastDay(pe);
  const s = isEmpty(start) ? null : toIso(start);
  const e = isEmpty(end) ? null : toIso(end);
  const out = (word, iso, dir) => `Task "${String(label || '').trim() || 'Untitled task'}" ${word} on ${iso}, ${dir} the ${parent} period (${range}).`;
  if (s !== null && first !== null && s < first) return out('starts', s, 'before');
  if (s !== null && last !== null && s > last) return out('starts', s, 'after');
  if (e !== null && last !== null && e > last) return out('ends', e, 'after');
  if (e !== null && first !== null && e < first) return out('ends', e, 'before');
  return null;
}

function minOf(a, b) {
  return a !== '' && (b === '' || a < b) ? a : b;
}

function maxOf(a, b) {
  return a !== '' && (b === '' || a > b) ? a : b;
}

/** Picker limits for a task date: the period's first/last day, tightened by the task's other date (twin). */
export function taskDateBounds(periodStart, periodEnd, twin, side) {
  const first = monthFirstDay(isEmpty(periodStart) ? '' : String(periodStart).trim()) || '';
  const last = monthLastDay(isEmpty(periodEnd) ? '' : String(periodEnd).trim()) || '';
  let t = toIso(twin) || '';
  // A twin outside the period no longer narrows the picker (it would leave min > max): it bounds nothing until moved inside.
  // An inverted period (start after end) still locks it, by design: taskPeriodError asks to fix the period first.
  if (t !== '' && (side === 'start' ? first !== '' && t < first : last !== '' && t > last)) t = '';
  if (side === 'start') return { min: first, max: last === '' ? t : t === '' ? last : minOf(t, last) };
  return { min: first === '' ? t : t === '' ? first : maxOf(t, first), max: last };
}

/** Picker limits for a period month: it must still contain every task date; the twin month bounds the other side. */
export function periodBounds(taskDates, side, twin) {
  const keys = (taskDates || []).map(toYmd).filter(k => k !== null).sort();
  const t = typeof twin === 'string' && isMonth(twin.trim()) ? twin.trim() : '';
  if (side === 'start') {
    const m = keys.length ? keys[0].slice(0, 6) : '';
    return { min: '', max: t === '' ? m : m === '' ? t : minOf(t, m) };
  }
  const m = keys.length ? keys[keys.length - 1].slice(0, 6) : '';
  return { min: t === '' ? m : m === '' ? t : maxOf(t, m), max: '' };
}

/** The tasks ({ name, start, end, ref? }) that leave the period, each with its taskPeriodError and its ref. */
export function outOfPeriodTasks(tasks, periodStart, periodEnd, parent) {
  const out = [];
  for (const t of tasks || []) {
    const error = taskPeriodError(t.start, t.end, periodStart, periodEnd, { label: t.name, parent });
    if (error !== null) out.push({ name: t.name, error, ref: t.ref });
  }
  return out;
}

/**
 * Two facts about a period (YYYYMM sides, either may be empty): `invalid` (a side is not a month, or the start is
 * after the end) and `range` (the text to show, `2026-04 – 2026-12`, an empty side as `…`).
 */
export function periodState(periodStart, periodEnd) {
  const ps = periodSide(periodStart);
  const pe = periodSide(periodEnd);
  return { invalid: isPeriodInvalid(ps, pe), range: periodRangeText(ps, pe) };
}

/** The banner text for tasks that leave the period; noun is 'proposal' or 'project'. */
export function outOfPeriodMessage({ list, start, end, noun }) {
  if (!list || !list.length) return '';
  const s = periodSide(start);
  const e = periodSide(end);
  if (periodState(s, e).invalid) return list[0].error;
  const n = list.length;
  const show = v => (v === '' ? '…' : formatMonthText(v));
  return n + ' ' + (n === 1 ? 'task is' : 'tasks are') + ' outside the ' + noun + ' period (' + show(s) + ' – ' + show(e)
    + '). Tasks and the period are not saved until the tasks are moved inside it or the period is widened; other changes are saved.';
}

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August',
  'September', 'October', 'November', 'December'];

const MONTHS_LOWER = MONTHS.map(n => n.toLowerCase());

// 1-based month number for an English month name, its 3-letter abbreviation or 'Sept' (any case), else 0.
function monthNumber(word) {
  const w = word.toLowerCase();
  if (w === 'sept') return 9;
  return MONTHS_LOWER.findIndex(n => n === w || n.slice(0, 3) === w) + 1;
}

function normText(text) {
  return typeof text === 'string' ? text.trim().replace(/\s+/g, ' ') : null;
}

function dayFrom(y, mo, d) {
  if (!mo) return null;
  const iso = `${y}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
  return isDay(iso) ? iso : null;
}

/** 'Dec 1, 2025' (also 'Dec 1 2025', '1 Dec 2025', full month names, ISO) -> 'YYYY-MM-DD', null when not a real date. */
export function parseDayText(text) {
  const s = normText(text);
  if (s === null) return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return isDay(s) ? s : null;
  let m = s.match(/^([a-z]+) (\d{1,2})(?:st|nd|rd|th)?(?:,\s?|\s)(\d{4})$/i);
  if (m) return dayFrom(m[3], monthNumber(m[1]), m[2]);
  m = s.match(/^(\d{1,2})(?:st|nd|rd|th)? ([a-z]+)(?:,\s?|\s)(\d{4})$/i);
  if (m) return dayFrom(m[3], monthNumber(m[2]), m[1]);
  return null;
}

/** 'YYYY-MM-DD' -> 'Dec 1, 2025', '' when the input is falsy or malformed. */
export function formatDayText(iso) {
  if (typeof iso !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(iso) || !isDay(iso)) return '';
  const [y, m, d] = iso.split('-');
  return `${MONTHS[Number(m) - 1].slice(0, 3)} ${Number(d)}, ${y}`;
}

/** 'Dec 2025' (also full month names, 'YYYY-MM') -> 'YYYYMM', null when not a real month. */
export function parseMonthText(text) {
  const s = normText(text);
  if (s === null) return null;
  let ym = null;
  let m = s.match(/^(\d{4})-(\d{2})$/);
  if (m) ym = m[1] + m[2];
  else if ((m = s.match(/^([a-z]+) (\d{4})$/i))) {
    const mo = monthNumber(m[1]);
    if (mo) ym = m[2] + String(mo).padStart(2, '0');
  }
  return ym !== null && isMonth(ym) ? ym : null;
}

/** 'YYYYMM' -> 'Dec 2025', '' when the input is falsy or malformed. */
export function formatMonthText(ym) {
  if (!isMonth(ym)) return '';
  return `${MONTHS[Number(ym.slice(4)) - 1].slice(0, 3)} ${ym.slice(0, 4)}`;
}

/** True when value lies within the inclusive limits; empty limits are ignored. */
export function isWithin(value, min, max) {
  if (!isEmpty(min) && value < min) return false;
  if (!isEmpty(max) && value > max) return false;
  return true;
}

export function parseDateInput(text, { mode, min, max } = {}) {
  if (typeof text !== 'string' || text.trim() === '') return { value: '' };
  const isMonthMode = mode === 'month';
  const value = isMonthMode ? parseMonthText(text) : parseDayText(text);
  if (value === null) {
    return { error: isMonthMode ? 'Enter a month like Dec 2025.' : 'Enter a date like Dec 1, 2025.' };
  }
  const fmt = isMonthMode ? formatMonthText : formatDayText;
  if (!isEmpty(min) && value < min) return { error: 'Must be on or after ' + fmt(min) + '.' };
  if (!isEmpty(max) && value > max) return { error: 'Must be on or before ' + fmt(max) + '.' };
  return { value };
}

// A timesheet (actual) date as a Date. 'YYYY-MM-DD' is a calendar day, so it is read as local
// midnight of that day, never as UTC midnight (which falls on the previous day west of UTC);
// any other non-empty value keeps the old reading, new Date(v). Empty gives null.
export function actualDay(v) {
  if (isEmpty(v)) return null;
  const m = typeof v === 'string' ? v.match(/^(\d{4})-(\d{2})-(\d{2})$/) : null;
  if (m) return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  return new Date(v);
}

// The local calendar day, YYYY-MM-DD: the `min` of an effective-date picker.
export function todayLocal(now = new Date()) {
  const p = n => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${p(now.getMonth() + 1)}-${p(now.getDate())}`;
}

// An effective date must be a real YYYY-MM-DD day, today or later (a past target in force never changes).
export function effectiveDateError(date, today) {
  if (typeof date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(date) || toIso(date) === null) {
    return 'Effective date is not a valid date (expected YYYY-MM-DD).';
  }
  return date < today ? 'Effective date must be today or later.' : null;
}
// A timestamp as its Europe/Rome day (YYYY-MM-DD); a plain day passes through, an unreadable value gives ''.
export function toRomeDay(ts) {
  if (typeof ts === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(ts)) return ts;
  const d = new Date(ts);
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleDateString('en-CA', { timeZone: 'Europe/Rome' });
}

if (typeof window !== 'undefined') {
  window.toRomeDay = toRomeDay;
  window.todayLocal = todayLocal;
  window.effectiveDateError = effectiveDateError;
  window.actualDay = actualDay;
  window.isMonth = isMonth;
  window.isDay = isDay;
  window.toYmd = toYmd;
  window.toIso = toIso;
  window.monthFirstDay = monthFirstDay;
  window.monthLastDay = monthLastDay;
  window.isOrdered = isOrdered;
  window.periodError = periodError;
  window.parseDayText = parseDayText;
  window.formatDayText = formatDayText;
  window.parseMonthText = parseMonthText;
  window.formatMonthText = formatMonthText;
  window.parseDateInput = parseDateInput;
  window.isWithin = isWithin;
  window.taskPeriodError = taskPeriodError;
  window.taskDateBounds = taskDateBounds;
  window.periodBounds = periodBounds;
  window.outOfPeriodTasks = outOfPeriodTasks;
  window.periodState = periodState;
  window.outOfPeriodMessage = outOfPeriodMessage;
}
