import { describe, it, expect, beforeAll } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { rawReadFileSync } from '../../scripts/lib/page-source.setup.mjs';

const page = readFileSync(join(process.cwd(), 'master-pipelines.html'), 'utf8');
const js = readFileSync(join(process.cwd(), 'js/pages/master-pipelines.js'), 'utf8');

const between = (src, from, to) => src.slice(src.indexOf(from), src.indexOf(to, src.indexOf(from)));
const listTable = between(page, 'class="mdp-table mdp-list-table"', '</table>');
const potTable = between(page, 'class="mdp-table mdp-pot-table"', '</table>');
const drawerTiles = between(page, '<div class="mdp-dr-tiles">', 'Proposals ·');

// Build the page's methods on a fake `this`, evaluating the method bodies from the source.
function methods(sw) {
  const grab = name => {
    const m = new RegExp('\\r?\\n    ' + name + '\\(([^)]*)\\) \\{([\\s\\S]*?)\\r?\\n    \\},?\\r?\\n').exec(js);
    if (!m) throw new Error('method not found: ' + name);
    return new Function(...m[1].split(',').map(s => s.trim()).filter(Boolean), m[2]);
  };
  const ctx = { sw: { stored: sw }, yearTotals: {}, activeCurrencies: [] };
  for (const n of ['figures', 'weightedText', 'yearStageTotals', 'potStageTotals']) ctx[n] = grab(n).bind(ctx);
  return ctx;
}

describe('Pipeline list', () => {
  it('has Pipeline and Weighted columns after POT target', () => {
    const iPot = listTable.indexOf('<th class="is-num mdp-col-pot">POT target</th>');
    const iPipe = listTable.indexOf('<th class="is-num">Pipeline</th>');
    const iWt = listTable.indexOf('<th class="is-num mdp-col-wt">Weighted</th>');
    expect(iPot).toBeGreaterThan(-1);
    expect(iPipe).toBeGreaterThan(iPot);
    expect(iWt).toBeGreaterThan(iPipe);
  });

  it('has the Weighted cell and an inline copy under Pipeline', () => {
    expect(listTable).toContain('mdp-col-wt');
    expect(listTable).toContain('mdp-wt-inline');
    expect(listTable).toContain('figures(yearStageTotals(py.year))');
  });

  it('hides the column and shows the inline copy below 1280px', () => {
    const css = between(page, '@media (max-width: 1279.98px)', '@media (min-width: 1024px)');
    expect(css).toContain('.mdp-col-wt');
    expect(css).toContain('.mdp-wt-inline, .mdp-pot-wt-inline { display: block; }');
    expect(page).toContain('.mdp-wt-inline, .mdp-pot-wt-inline { display: none; }');
  });

  it('spans the inline target/history row across every column', () => {
    const cols = (between(listTable, '<thead>', '</thead>').match(/<th[\s>]/g) || []).length;
    const m = /<tr class="mdp-inline-row"[^>]*><td colspan="(\d+)">/.exec(listTable);
    expect(m).not.toBeNull();
    expect(Number(m[1])).toBe(cols);
  });

  it('leaves achievement on committed + anticipated', () => {
    expect(listTable).toContain('achievement(yearTotals[py.year].achieved_total, yearTotals[py.year].pot_total)');
  });
});

describe('POT table', () => {
  it('has the two columns before Achievement', () => {
    const iPipe = potTable.indexOf('<th class="is-num">Pipeline</th>');
    const iWt = potTable.indexOf('<th class="is-num mdp-pot-col-wt">Weighted</th>');
    const iAch = potTable.indexOf('<th>Achievement');
    expect(iPipe).toBeGreaterThan(-1);
    expect(iWt).toBeGreaterThan(iPipe);
    expect(iAch).toBeGreaterThan(iWt);
    expect(potTable).toContain('figures(potStageTotals(pot))');
  });

  it('folds Weighted under Pipeline below 1280px only', () => {
    expect(potTable).toContain('<td class="is-num mdp-pot-col-wt">');
    expect(potTable).toContain('mdp-pot-wt-inline');
    const below = between(page, '@media (max-width: 1279.98px)', '@media (min-width: 1280px) and (max-width: 1439.98px)');
    expect(below).toContain('.mdp-pot-col-wt');
    expect(below).toContain('.mdp-wt-inline, .mdp-pot-wt-inline { display: block; }');
    const wide = between(page, '@media (min-width: 1280px) and (max-width: 1439.98px)', '@media (min-width: 1024px) and (max-width: 1279.98px)');
    expect(wide).toContain('.mdp-col-wt');
    expect(wide).not.toContain('mdp-pot-col-wt');
    expect(wide).not.toContain('mdp-pot-wt-inline');
  });

  it('leaves achievement unchanged', () => {
    expect(potTable).toContain('achievement(+pot.achieved_total || 0, pot.amount)');
  });
});

describe('POT drawer', () => {
  it('has Pipeline and Weighted tiles', () => {
    expect(drawerTiles.match(/class="mdp-dr-tile"/g).length).toBe(5);
    expect(drawerTiles).toMatch(/mdp-eyebrow">Pipeline</);
    expect(drawerTiles).toMatch(/mdp-eyebrow">Weighted</);
    expect(drawerTiles).toContain('figures(potStageTotals(drawerState.data))');
  });

  it('keeps the gap expressions', () => {
    expect(page).toContain('drawerGap.over');
    expect(js).toContain('gapToTarget(d.pot.amount');
    expect(js).toContain('window.achievement((+d.committed_total || 0) + (+d.anticipated_total || 0)');
  });
});

describe('smartphone cards', () => {
  it('do not show Weighted', () => {
    for (const cls of ['mdp-cards', 'mdp-pot-cards']) {
      const i = page.indexOf('class="' + cls);
      if (i < 0) continue;
      const block = page.slice(i, i + 3000);
      expect(block).not.toContain('Weighted');
    }
  });
});

describe('methods', () => {
  const W = { sip: 1, expected: 70, anticipated: 90, committed: 100 };

  it('figures without weights leaves weighted null and weightedText shows a dash', async () => {
    await import('./pipeline-weights.js');
    const m = methods(null);
    expect(m.figures({ Committed: 100 }).weighted).toBeNull();
    expect(m.weightedText(null)).toBe('—');
  });

  it('marks the dash with the unavailable title', () => {
    expect(page).toContain('title="Stage weights not available"');
  });

  it('figures with weights gives total and weighted', async () => {
    await import('./pipeline-weights.js');
    const f = methods(W).figures({ SIP: 100, Expected: 100, Anticipated: 100, Committed: 100 });
    expect(f.total).toBe(400);
    expect(f.weighted).toBeCloseTo(261, 5);
  });

  it('yearStageTotals gives zeros for an absent year', () => {
    expect(methods(W).yearStageTotals(2031)).toEqual({ SIP: 0, Expected: 0, Anticipated: 0, Committed: 0 });
  });

  it('potStageTotals reads the *_total fields', () => {
    expect(methods(W).potStageTotals({ sip_total: '1', expected_total: 2, anticipated_total: 3, committed_total: 4 }))
      .toEqual({ SIP: 1, Expected: 2, Anticipated: 3, Committed: 4 });
  });
});

// The summary computeds on a fake `this`: state in, getters out.
function summary({ weights, target, pots, stages }) {
  const grab = name => {
    const m = new RegExp('\\r?\\n    ' + name + '\\(\\) \\{ ([^\\n]*) \\},?\\r?\\n').exec(js)
      || new RegExp('\\r?\\n    ' + name + '\\(\\) \\{\\r?\\n([\\s\\S]*?)\\r?\\n    \\},?\\r?\\n').exec(js);
    if (!m) throw new Error('computed not found: ' + name);
    return new Function(m[1]);
  };
  const rows = Object.entries(stages).map(([pipeline, total]) => ({ pipeline, total }));
  const ctx = {
    sw: { stored: weights }, activeCurrencies: [], pots, pipelineSummary: rows,
    activePipeline: { year: 2027, target: target == null ? null : { amount: target } },
    stageTotal(s) { const r = rows.find(x => x.pipeline === s); return r ? +r.total || 0 : 0; },
  };
  Object.assign(ctx, methods(weights));
  ctx.sw = { stored: weights };
  for (const n of ['potTotal', 'caTotal', 'summaryStageTotals', 'summaryKpis', 'scaleMax']) {
    const fn = grab(n);
    Object.defineProperty(ctx, n, { get: () => fn.call(ctx) });
  }
  return ctx;
}

const summaryCard = between(page, '<!-- Summary card -->', '<!-- POT targets table -->');
const W2 = { sip: 1, expected: 70, anticipated: 90, committed: 100 };
const STAGES = { Committed: 100, Anticipated: 50, Expected: 30, SIP: 20, Canceled: 999 };

describe('Pipeline summary (layout A)', () => {
  beforeAll(async () => {
    await import('./pipeline-weights.js');
    await import('./master-pipelines.js');
  });

  it('has five figures in order, then the bar with two ticks and the stage tiles', () => {
    expect(summaryCard.match(/class="mdp-kpi"/g).length).toBe(5);
    const order = ['Pipeline target</div>', 'POT total</div>', 'mdp-eyebrow">Pipeline</div>', 'mdp-eyebrow">Weighted</div>', 'Committed + Anticipated</div>'].map(s => summaryCard.indexOf(s));
    expect(order.every(i => i > -1)).toBe(true);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
    expect(summaryCard.indexOf('class="mdp-kpis"')).toBeLessThan(summaryCard.indexOf('class="mdp-track"'));
    expect(summaryCard.indexOf('class="mdp-track"')).toBeLessThan(summaryCard.indexOf('class="mdp-stage-tiles"'));
    expect(summaryCard.match(/<span class="mdp-tick[ "]/g).length).toBe(2);
    expect(summaryCard).toContain('mdp-tick-label">POT total<');
    expect(summaryCard).toContain('mdp-tick-label">Pipeline target<');
  });

  it('carries the pinned copy and no is-empty on the summary', () => {
    expect(summaryCard).toContain('Progress and gaps count Committed + Anticipated only. Pipeline and Weighted include SIP and Expected.');
    expect(summaryCard).toContain('all stages');
    expect(summaryCard).toContain("at today's weights");
    expect(summaryCard).toContain('title="Stage weights not available"');
    expect(summaryCard).not.toContain('is-empty');
    expect(summaryCard).not.toContain('v-if="pots.length"');
    expect(page).not.toContain('Total POT target');
  });

  it('offers Set target, which opens the target form, when the year has none', () => {
    expect(summaryCard).toMatch(/class="mdp-link mdp-gap-link" @click="openTargetFromSummary\(\)">Set target</);
  });

  it('Set target keeps the year when going to the list (activePipeline becomes null) and opens the form', () => {
    const grab = name => {
      const m = new RegExp('\\r?\\n    ' + name + '\\(([^)]*)\\) \\{\\r?\\n([\\s\\S]*?)\\r?\\n    \\},?\\r?\\n').exec(js);
      return new Function(...m[1].split(',').map(s => s.trim()).filter(Boolean), m[2]);
    };
    const ctx = {
      level: 'pots', year: 2027, hist: {}, tf: { show: false, yearId: null }, todayLocal: '',
      get activePipeline() { return this.level === 'list' ? null : { id: 'py-1', year: 2027 }; },
      go() { this.level = 'list'; },
      closeHistory() {},
    };
    ctx.openTargetForm = grab('openTargetForm').bind(ctx);
    ctx.openTargetFromSummary = grab('openTargetFromSummary').bind(ctx);
    window.todayLocal = () => '2026-12-30';
    ctx.openTargetFromSummary();
    expect(ctx.level).toBe('list');
    expect(ctx.tf.show).toBe(true);
    expect(ctx.tf.yearId).toBe('py-1');
  });

  it('pipeline is the sum of the four stages, equal to the tiles without Canceled', () => {
    const c = summary({ weights: W2, target: 400, pots: [{ amount: 300 }], stages: STAGES });
    expect(c.summaryKpis.pipeline).toBe(200);
    const tiles = ['SIP', 'Expected', 'Anticipated', 'Committed'].reduce((s, k) => s + STAGES[k], 0);
    expect(c.summaryKpis.pipeline).toBe(tiles);
  });

  it('gaps and percentages are gapToTarget / achievement on Committed + Anticipated', () => {
    const c = summary({ weights: W2, target: 400, pots: [{ amount: 100 }, { amount: 200 }], stages: STAGES });
    const k = c.summaryKpis;
    expect(k.ca).toBe(150);
    expect(k.pipelineTarget).toMatchObject({ amount: 400, gap: 250, over: 0, pct: 38 });
    expect(k.potTotal).toMatchObject({ amount: 300, count: 2, gap: 150, over: 0, pct: 50 });
    expect(k.weighted).toBeCloseTo(100 + 45 + 21 + 0.2, 5);
  });

  it('shows over a target already exceeded', () => {
    const k = summary({ weights: W2, target: 100, pots: [{ amount: 120 }], stages: STAGES }).summaryKpis;
    expect(k.pipelineTarget).toMatchObject({ gap: 0, over: 50, pct: 150 });
    expect(k.potTotal).toMatchObject({ gap: 0, over: 30 });
  });

  it('without POTs the POT figures are null; without a target so is the Pipeline target', () => {
    const k = summary({ weights: W2, target: null, pots: [], stages: STAGES }).summaryKpis;
    expect(k.potTotal).toMatchObject({ amount: null, gap: null, over: null, pct: null, count: 0 });
    expect(k.pipelineTarget.amount).toBeNull();
    expect(k.pipeline).toBe(200);
  });

  it('without weights Weighted is null', () => {
    expect(summary({ weights: null, target: 1, pots: [], stages: STAGES }).summaryKpis.weighted).toBeNull();
  });

  it('scale is the maximum of Pipeline target, POT total and the full pipeline, at least 1', () => {
    expect(summary({ weights: W2, target: 900, pots: [{ amount: 300 }], stages: STAGES }).scaleMax).toBe(900);
    expect(summary({ weights: W2, target: 10, pots: [{ amount: 300 }], stages: STAGES }).scaleMax).toBe(300);
    expect(summary({ weights: W2, target: 10, pots: [{ amount: 30 }], stages: STAGES }).scaleMax).toBe(200);
    expect(summary({ weights: W2, target: null, pots: [], stages: {} }).scaleMax).toBe(1);
  });
});

describe('scripts', () => {
  it('loads pipeline-weights before the page, at the bumped version', () => {
    const raw = rawReadFileSync(join(process.cwd(), 'master-pipelines.html'), 'utf8');
    const w = raw.indexOf('<script type="module" src="js/lib/pipeline-weights.js?v=1"></script>');
    const p = raw.indexOf('<script type="module" src="js/pages/master-pipelines.js?v=6"></script>');
    expect(w).toBeGreaterThan(-1);
    expect(p).toBeGreaterThan(w);
    expect(raw).not.toContain('master-pipelines.js?v=5');
  });
});
