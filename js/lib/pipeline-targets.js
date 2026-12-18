// Pure helpers of the pipeline target and stage weights on master-pipelines.html. ES module with a window.* bridge.
// validateWeights mirrors api/src/lib/pipeline-reporting.js (same rule, same messages; js/lib/pipeline-targets.test.js
// pins the parity). No other part of the server's calculation library has a client twin.
import { formatDayText, effectiveDateError, todayLocal } from './dates.js?v=9';
import { readMoneyInput } from './money.js?v=6';

const WEIGHT_KEYS = ['sip', 'expected', 'anticipated', 'committed'];
const WEIGHT_LABELS = { sip: 'SIP', expected: 'Expected', anticipated: 'Anticipated', committed: 'Committed' };

// The six stage tiles of the Stage weights card; Draft and Canceled are fixed at 0 and outside every total.
export const STAGE_TILES = [
  { key: 'sip', label: 'SIP', fixed: false },
  { key: 'expected', label: 'Expected', fixed: false },
  { key: 'anticipated', label: 'Anticipated', fixed: false },
  { key: 'committed', label: 'Committed', fixed: false },
  { key: 'draft', label: 'Draft', fixed: true },
  { key: 'canceled', label: 'Canceled', fixed: true },
];

// Integers 0-100, non-decreasing from SIP to Committed. { error, field } for the first violation, else null.
export function validateWeights(w) {
  let previous = null;
  for (const k of WEIGHT_KEYS) {
    const v = w ? w[k] : undefined;
    if (!Number.isInteger(v) || v < 0 || v > 100) return { field: k, error: `${WEIGHT_LABELS[k]} weight must be a whole number from 0 to 100.` };
    if (previous && v < previous.value) return { field: k, error: `Must be at least ${previous.value}%, the ${WEIGHT_LABELS[previous.key]} weight.` };
    previous = { key: k, value: v };
  }
  return null;
}

// The change of a target from the amount before it: the difference and its percentage of that amount.
export function targetChange(amount, previousAmount) {
  if (previousAmount === null || previousAmount === undefined) return { delta: null, pct: null };
  const delta = amount - previousAmount;
  return { delta, pct: previousAmount ? Math.round((delta / previousAmount) * 1000) / 10 : null };
}

// "since Sep 30, 2026" for the target in force; empty without one.
export function sinceLabel(target) {
  return target && target.effectiveDate ? `since ${formatDayText(target.effectiveDate)}` : '';
}

// A date after today: the revision is saved as scheduled and the current target stays in force until then.
export function isScheduled(effectiveDate, today) {
  return effectiveDateError(effectiveDate, today) === null && effectiveDate > today;
}

// The Edit pipeline target form can be submitted: a valid positive amount, a non-blank reason and an
// effective date of today or later. The amount text is read with the currency rules of EUR.
export function canSubmitTarget({ amountText, reason, effectiveDate }, today, currencies) {
  const amount = readMoneyInput(amountText, 'EUR', currencies);
  if (typeof amount !== 'number' || Number.isNaN(amount) || !(amount > 0)) return false;
  if (typeof reason !== 'string' || !reason.trim()) return false;
  return effectiveDateError(effectiveDate, today) === null;
}

// The stages whose weight differs between two sets of weights, old to new, in stage order.
export function weightsDiff(oldW, newW) {
  return WEIGHT_KEYS.filter(k => oldW[k] !== newW[k]).map(k => ({ key: k, label: WEIGHT_LABELS[k], from: oldW[k], to: newW[k] }));
}

// Save is enabled for a valid draft that changes at least one weight.
export function canSaveWeights(draft, stored) {
  return validateWeights(draft) === null && weightsDiff(stored, draft).length > 0;
}

// "1 · 70 · 90 · 100": SIP, Expected, Anticipated, Committed.
export function weightsLine(w) {
  return WEIGHT_KEYS.map(k => w[k]).join(' · ');
}

// "Dec 19, 2026": a YYYY-MM-DD day as it is; a timestamp as its local calendar day, not its UTC day.
export function dayLabel(v) {
  if (!v) return '—';
  const s = String(v);
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return formatDayText(s) || '—';
  const d = new Date(s);
  return (Number.isNaN(d.getTime()) ? formatDayText(s.slice(0, 10)) : formatDayText(todayLocal(d))) || '—';
}

if (typeof window !== 'undefined') {
  window.validateWeights = validateWeights;
  window.targetChange = targetChange;
  window.sinceLabel = sinceLabel;
  window.STAGE_TILES = STAGE_TILES;
  window.isScheduled = isScheduled;
  window.canSubmitTarget = canSubmitTarget;
  window.weightsDiff = weightsDiff;
  window.canSaveWeights = canSaveWeights;
  window.weightsLine = weightsLine;
  window.dayLabel = dayLabel;
}
