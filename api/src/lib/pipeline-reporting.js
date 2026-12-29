// Pipeline reporting rules, pure (no DB, no Express): the target in force, the weighted amount, the
// "to be identified" gap, the coverage ratio and the stage-weights validation.

const { amountError, MAX_NUMERIC_14_2 } = require('./money-rules');
const { addDays, previousMonthEnd, todayInRome } = require('./dates');
const STAGE_LABELS = { sip: 'SIP', expected: 'Expected', anticipated: 'Anticipated', committed: 'Committed' };
const STAGE_KEYS = ['sip', 'expected', 'anticipated', 'committed'];

// The revision with the latest effectiveDate <= date; on the same date, the one entered last. Null if none.
function targetInForce(revisions, date) {
  let best = null;
  for (const r of revisions || []) {
    if (r.effectiveDate > date) continue;
    if (!best
      || r.effectiveDate > best.effectiveDate
      || (r.effectiveDate === best.effectiveDate && new Date(r.enteredAt) > new Date(best.enteredAt))) best = r;
  }
  return best;
}

// Sum over the four stages of total x weight / 100.
function weightedAmount(stageTotals, weights) {
  return STAGE_KEYS.reduce((sum, k) => sum + (Number(stageTotals[k]) || 0) * weights[k] / 100, 0);
}

// What is missing to reach the target (gap) or how far past it the pipeline is (surplus).
function toBeIdentified(target, shown) {
  if (target === null || target === undefined) return { gap: null, over: false, surplus: 0 };
  return { gap: Math.max(0, target - shown), over: shown > target, surplus: Math.max(0, shown - target) };
}

// total / target rounded to two decimals; null without a target.
function coverage(total, target) {
  if (!target) return null;
  return Math.round((total / target) * 100) / 100;
}

// Integers 0-100, non-decreasing from SIP to Committed. { error, field } for the first violation, else null.
function validateWeights(w) {
  let previous = null;
  for (const k of STAGE_KEYS) {
    const v = w ? w[k] : undefined;
    if (!Number.isInteger(v) || v < 0 || v > 100) return { field: k, error: `${STAGE_LABELS[k]} weight must be a whole number from 0 to 100.` };
    if (previous && v < previous.value) return { field: k, error: `Must be at least ${previous.value}%, the ${STAGE_LABELS[previous.key]} weight.` };
    previous = { key: k, value: v };
  }
  return null;
}

// A pipeline target is a positive EUR amount that fits NUMERIC(14,2); null when allowed, else the message.
function targetAmountError(value) {
  const err = amountError(value, 'EUR', 'Pipeline target', { max: MAX_NUMERIC_14_2 });
  if (err) return err;
  return value > 0 ? null : 'Pipeline target must be greater than 0.';
}
// ---- Snapshots (cycle 2) ----
const CATCH_UP_DAYS = 7;
const LABEL_MAX = 80;
const DEAL_STAGES = ['SIP', 'Expected', 'Anticipated', 'Committed', 'Canceled'];

const cents = (v) => Math.round(v * 100) / 100;

// The month end a snapshot job targets on a given Rome day: the last day of the previous month.
function lastMonthEnd(todayIso) {
  return previousMonthEnd(todayIso);
}

// Due only without a snapshot, without a recorded failure, and at most CATCH_UP_DAYS after the month end.
function monthEndDue({ today, hasSnapshot, hasFailure }) {
  const asOf = lastMonthEnd(today);
  const due = !hasSnapshot && !hasFailure && today <= addDays(asOf, CATCH_UP_DAYS);
  return { due, asOf };
}

// True when the Rome calendar day of takenAt is later than the day after asOf.
function isLate(asOf, takenAt) {
  return todayInRome(new Date(takenAt)) > addDays(asOf, 1);
}

// Per-stage count and total (Canceled included), total and weighted over the four stages only.
function aggregateDeals(rows, weights) {
  const stages = Object.fromEntries(DEAL_STAGES.map((s) => [s, { count: 0, total: 0 }]));
  for (const r of rows || []) {
    const s = stages[r.stage];
    if (!s) continue;
    s.count += 1;
    s.total = cents(s.total + (Number(r.feeEur) || 0));
  }
  const byKey = Object.fromEntries(STAGE_KEYS.map((k) => [k, stages[STAGE_LABELS[k]].total]));
  const total = cents(STAGE_KEYS.reduce((sum, k) => sum + byKey[k], 0));
  return { stages, total, weighted: cents(weightedAmount(byKey, weights)) };
}

// An optional label: absent or blank is fine, otherwise text of at most LABEL_MAX characters.
function snapshotLabelError(label) {
  if (label === undefined || label === null) return null;
  if (typeof label !== 'string') return 'Label must be text.';
  return label.trim().length > LABEL_MAX ? `Label must be at most ${LABEL_MAX} characters.` : null;
}

const DEFAULT_WEIGHTS = { sip: 1, expected: 70, anticipated: 90, committed: 100 };

// The stage weights in force at an instant: the row with the latest effectiveFrom <= at ('-infinity' is
// always in force). An empty history answers the defaults.
function weightsAt(history, at) {
  const time = (v) => {
    if (typeof v === 'number') return v;
    if (v === '-infinity') return -Infinity;
    if (v instanceof Date) return v.getTime();
    return new Date(v).getTime();
  };
  const t = new Date(at).getTime();
  let best = null;
  for (const r of history || []) {
    const from = time(r.effectiveFrom);
    if (Number.isNaN(from) || from > t) continue;
    if (!best || from > best.from) best = { from, row: r };
  }
  const w = best ? best.row : DEFAULT_WEIGHTS;
  return Object.fromEntries(STAGE_KEYS.map((k) => [k, w[k]]));
}

module.exports = {
  DEFAULT_WEIGHTS, weightsAt,
  STAGE_KEYS, targetAmountError, targetInForce, weightedAmount, toBeIdentified, coverage, validateWeights,
  CATCH_UP_DAYS, LABEL_MAX, lastMonthEnd, monthEndDue, isLate, aggregateDeals, snapshotLabelError
};
