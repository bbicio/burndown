// js/lib/pipeline-movements.js
// Classifies the deals of two readings (Compare, As of) into seven exclusive movement rows.
// Rules and order: Spec 2026-12-21 pipeline-reporting-c4, section 4. Pure; bridged onto `window` for classic scripts.

export const MOVEMENT_ROWS = [
  { key: 'lost', label: 'Lost', hint: 'Moved to Canceled' },
  { key: 'won', label: 'Won', hint: 'Reached Committed' },
  { key: 'new', label: 'New', hint: 'Entered the totals: created, left Draft or Canceled, or moved from another year' },
  { key: 'advanced', label: 'Advanced', hint: 'Moved to a later stage' },
  { key: 'movedBack', label: 'Moved back', hint: 'Moved to an earlier stage' },
  { key: 'valueChanged', label: 'Value changed', hint: 'Same stage, different EUR amount (fee or exchange rate)' },
  { key: 'removed', label: 'Removed', hint: 'Deleted, moved back to Draft, or moved to another pipeline year' },
];

const cents = (v) => Math.round(v * 100) / 100;
const RANK = { SIP: 0, Expected: 1, Anticipated: 2, Committed: 3 };
const isOpen = (stage) => Object.prototype.hasOwnProperty.call(RANK, stage);

// What a deal adds to the totals: its EUR fee in an open stage, nothing when Canceled or absent.
const contribution = (d) => (d && isOpen(d.stage) ? Number(d.feeEur) || 0 : 0);

// The row key of one deal, in the order of the spec table; null when it moves nothing.
function rowKey(c, a, delta) {
  const co = !!c && isOpen(c.stage);
  const ao = !!a && isOpen(a.stage);
  const aCanceled = !!a && a.stage === 'Canceled';
  if (co && aCanceled) return 'lost';
  if (ao && a.stage === 'Committed' && !(co && c.stage === 'Committed')) return 'won';
  if (!co && ao) return 'new';
  if (co && ao) {
    if (RANK[a.stage] > RANK[c.stage]) return 'advanced';
    if (RANK[a.stage] < RANK[c.stage]) return 'movedBack';
    return delta !== 0 ? 'valueChanged' : null;
  }
  if (co && !a) return 'removed';
  return null;
}

export function classifyMovements(compareDeals, asOfDeals) {
  const compare = new Map((compareDeals || []).map((d) => [d.costGridId, d]));
  const asOf = new Map((asOfDeals || []).map((d) => [d.costGridId, d]));
  const rows = MOVEMENT_ROWS.map((r) => ({ ...r, count: 0, delta: 0, deals: [] }));
  const byKey = Object.fromEntries(rows.map((r) => [r.key, r]));

  for (const id of new Set([...compare.keys(), ...asOf.keys()])) {
    const c = compare.get(id) || null;
    const a = asOf.get(id) || null;
    const delta = cents(contribution(a) - contribution(c));
    const key = rowKey(c, a, delta);
    if (!key) continue;
    const src = a || c;
    const fxOnly = key === 'valueChanged' && c.currency === a.currency && c.feeOriginal === a.feeOriginal;
    byKey[key].deals.push({
      costGridId: id,
      versionId: src.versionId,
      proposalName: src.proposalName,
      clientName: src.clientName,
      fromStage: c ? c.stage : null,
      toStage: a ? a.stage : null,
      delta,
      note: fxOnly ? 'exchange rate only' : null,
    });
  }

  const openSum = (m) => [...m.values()].reduce((s, d) => cents(s + contribution(d)), 0);
  let total = 0;
  for (const r of rows) {
    r.deals.sort((x, y) => Math.abs(y.delta) - Math.abs(x.delta) || String(x.proposalName).localeCompare(String(y.proposalName)));
    r.count = r.deals.length;
    r.delta = r.deals.reduce((s, d) => cents(s + d.delta), 0);
    total = cents(total + r.delta);
  }
  return { rows, total, compareTotal: openSum(compare), asOfTotal: openSum(asOf) };
}

if (typeof window !== 'undefined') {
  window.MOVEMENT_ROWS = MOVEMENT_ROWS;
  window.classifyMovements = classifyMovements;
}
