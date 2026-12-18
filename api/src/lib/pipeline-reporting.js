// Pipeline reporting rules, pure (no DB, no Express): the target in force, the weighted amount, the
// "to be identified" gap, the coverage ratio and the stage-weights validation.

const { amountError, MAX_NUMERIC_14_2 } = require('./money-rules');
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
module.exports = { STAGE_KEYS, targetAmountError, targetInForce, weightedAmount, toBeIdentified, coverage, validateWeights };
