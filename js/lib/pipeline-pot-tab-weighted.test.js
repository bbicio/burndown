import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { pbPotView } from './pipeline-calc.js';

const page = readFileSync(join(process.cwd(), 'pipeline.html'), 'utf8');
const js = readFileSync(join(process.cwd(), 'js/pages/pipeline.js'), 'utf8');

const potGrid = page.slice(page.indexOf('<div class="pb-pot-grid">'), page.indexOf('CONTRIBUTING PROPOSALS'));

describe('POT tab markup', () => {
  it('has the Pipeline and Weighted boxes', () => {
    expect(potGrid).toContain('PIPELINE (ALL STAGES)');
    expect(potGrid).toContain('WEIGHTED');
    expect(potGrid).toContain('all stages');
    expect(potGrid).toContain("at today's weights");
    expect(potGrid).toContain("formatMoney(potState.view.pipeline, 'EUR', currencies)");
    expect(potGrid).toContain("formatMoney(potState.view.weighted, 'EUR', currencies)");
  });

  it('shows a dash with the unavailable title when weighted is null', () => {
    expect(potGrid).toContain('v-if="potState.view.weighted === null"');
    expect(potGrid).toContain('title="Stage weights not available"');
  });

  it('keeps the gap and total boxes', () => {
    expect(potGrid).toContain('TOTAL (C+A)');
    expect(potGrid).toContain('GAP TO TARGET');
  });
});

// Evaluate loadPotSection from the page source on a fake `this`.
function loadPot({ summary, weights }) {
  const m = /\r?\n    async loadPotSection\(([^)]*)\) \{([\s\S]*?)\r?\n    \},?\r?\n/.exec(js);
  if (!m) throw new Error('loadPotSection not found');
  const AsyncFunction = Object.getPrototypeOf(async function () {}).constructor;
  const calls = { summary: 0, weights: 0 };
  const Api = {
    pots: { summary: async () => { calls.summary++; return summary(); } },
    stageWeights: { get: async () => { calls.weights++; return weights(); } },
  };
  const fn = new AsyncFunction('Api', 'pbPotView', 'config', 'getClientName', ...m[1].split(',').map(s => s.trim()), m[2]);
  const ctx = { selectedCgId: 'cg', potRequestSeq: 1, potState: null, stageWeights: null, clientGroups: [] };
  const open = () => fn.call(ctx, Api, pbPotView, { projects: [] }, () => 'Client', { pipelineYear: 2026, clientId: 'c1', linkedProjects: [] }, 'Committed', 1);
  return { ctx, calls, open };
}

const SUMMARY = () => ({
  pot: { target: 1000 },
  stageTotals: { Committed: 100, Anticipated: 50, Expected: 40, SIP: 10 },
  proposals: [],
});
const WEIGHTS = () => ({ sip: 0.1, expected: 0.5, anticipated: 0.8, committed: 1 });

describe('loadPotSection', () => {
  it('survives a weights failure: ok state, weighted null', async () => {
    const t = loadPot({ summary: SUMMARY, weights: () => { throw new Error('403'); } });
    await t.open();
    expect(t.ctx.potState.kind).toBe('ok');
    expect(t.ctx.potState.view.weighted).toBeNull();
    expect(t.ctx.stageWeights).toBeNull();
  });

  it('gives a numeric weighted when both succeed', async () => {
    const t = loadPot({ summary: SUMMARY, weights: WEIGHTS });
    await t.open();
    expect(t.ctx.potState.kind).toBe('ok');
    expect(typeof t.ctx.potState.view.weighted).toBe('number');
  });

  it('reads the weights once across two successful openings', async () => {
    const t = loadPot({ summary: SUMMARY, weights: WEIGHTS });
    await t.open();
    await t.open();
    expect(t.calls.weights).toBe(1);
    expect(t.calls.summary).toBe(2);
  });

  it('retries the weights on the next opening after a failure', async () => {
    let fail = true;
    const t = loadPot({ summary: SUMMARY, weights: () => { if (fail) throw new Error('x'); return WEIGHTS(); } });
    await t.open();
    expect(t.ctx.potState.view.weighted).toBeNull();
    fail = false;
    await t.open();
    expect(t.calls.weights).toBe(2);
    expect(typeof t.ctx.potState.view.weighted).toBe('number');
  });

  it('still errors when the summary fails', async () => {
    const t = loadPot({ summary: () => { throw new Error('500'); }, weights: WEIGHTS });
    await t.open();
    expect(t.ctx.potState.kind).toBe('error');
  });
});
