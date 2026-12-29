import { describe, it, expect } from 'vitest';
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
    expect(css).toContain('.mdp-wt-inline { display: block; }');
    expect(page).toMatch(/\.mdp-wt-inline \{ display: none; \}/);
  });

  it('leaves achievement on committed + anticipated', () => {
    expect(listTable).toContain('achievement(yearTotals[py.year].achieved_total, yearTotals[py.year].pot_total)');
  });
});

describe('POT table', () => {
  it('has the two columns before Achievement', () => {
    const iPipe = potTable.indexOf('<th class="is-num">Pipeline</th>');
    const iWt = potTable.indexOf('<th class="is-num">Weighted</th>');
    const iAch = potTable.indexOf('<th>Achievement');
    expect(iPipe).toBeGreaterThan(-1);
    expect(iWt).toBeGreaterThan(iPipe);
    expect(iAch).toBeGreaterThan(iWt);
    expect(potTable).toContain('figures(potStageTotals(pot))');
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
