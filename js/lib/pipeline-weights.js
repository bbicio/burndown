// js/lib/pipeline-weights.js
// Pure total and weighted figure of a pipeline (Committed + Anticipated + Expected + SIP).
// Native ES module with a window bridge per export; read the bridges only after DOMContentLoaded.
import { weighAmount } from './pipeline-reporting-view.js?v=10';

const STAGES = ['SIP', 'Expected', 'Anticipated', 'Committed'];

function num(x) {
  const n = typeof x === 'number' ? x : parseFloat(x);
  return Number.isFinite(n) ? n : 0;
}

// stageTotals: { SIP?, Expected?, Anticipated?, Committed? } (numbers or numeric strings, absent = 0);
// weights: { sip, expected, anticipated, committed } or null. Stages outside the four are ignored.
// weighted is null when there are no weights. Never rounded: rounding is for display.
export function pipelineTotals(stageTotals, weights) {
  const t = stageTotals || {};
  let total = 0;
  let weighted = 0;
  STAGES.forEach(stage => {
    const v = num(t[stage]);
    total += v;
    weighted += weighAmount(v, stage, weights);
  });
  return { total, weighted: weights ? weighted : null };
}

window.pipelineTotals = pipelineTotals;
