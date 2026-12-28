import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const page = readFileSync(join(process.cwd(), 'master-pipelines.html'), 'utf8');

// The opening tag that contains the position `at`.
function tagAt(at) {
  const start = page.lastIndexOf('<', at);
  return page.slice(start, page.indexOf('>', at) + 1);
}
function occurrences(text) {
  const out = [];
  for (let i = page.indexOf(text); i !== -1; i = page.indexOf(text, i + 1)) out.push(i);
  return out;
}

// Where its links point: master-pipelines-reporting-link.test.js.
describe('"Open in Pipeline reporting"', () => {
  it('appears in the row menu, the phone card menu and the POT header', () => {
    expect(occurrences('Open in Pipeline reporting').length).toBe(3);
  });
});

// The nearest enclosing element of `at` that carries v-if="phasingEntries" (null when none does).
function guardedAt(at) {
  const re = /<(\w+)[^>]*\sv-if="phasingEntries"[^>]*>/g;
  let found = null;
  for (let m = re.exec(page); m && m.index < at; m = re.exec(page)) {
    const close = '</' + m[1] + '>';
    const open = '<' + m[1];
    let depth = 1; let i = m.index + m[0].length;
    while (depth > 0 && i < page.length) {
      const o = page.indexOf(open, i); const c = page.indexOf(close, i);
      if (c === -1) break;
      if (o !== -1 && o < c) { depth++; i = o + open.length; } else { depth--; i = c + close.length; }
    }
    if (at < i) found = m.index;
  }
  return found;
}

describe('the phasing entries are behind MD_PHASING_ENTRIES_ENABLED', () => {
  it('exports the switch as false and bridges it', async () => {
    const mod = await import('./master-pipelines.js');
    expect(mod.MD_PHASING_ENTRIES_ENABLED).toBe(false);
    expect(window.MD_PHASING_ENTRIES_ENABLED).toBe(false);
  });

  it('the page reads it as the phasingEntries property', () => {
    const js = readFileSync(join(process.cwd(), 'js/pages/master-pipelines.js'), 'utf8');
    expect(js).toMatch(/phasingEntries:\s*window\.MD_PHASING_ENTRIES_ENABLED/);
  });

  it('every go to a phasing level sits in a v-if="phasingEntries" element', () => {
    const all = [
      ...occurrences("go({ year: py.year, phasing: 'proposal' })"),
      ...occurrences("go({ year: py.year, phasing: 'project' })"),
      ...occurrences("go({ year: year, phasing: 'proposal' })"),
      ...occurrences("go({ year: year, phasing: 'project' })"),
    ];
    expect(all.length).toBe(8);
    for (const at of all) expect(guardedAt(at), 'unguarded phasing entry at ' + at).not.toBeNull();
  });

  it('the Phasing menu and the phasing buttons are guarded', () => {
    for (const cls of ['class="dropdown mdp-phasing-menu"', 'class="btn btn-outline-secondary btn-sm mdp-phasing-btn"']) {
      const spots = occurrences(cls);
      expect(spots.length).toBeGreaterThan(0);
      for (const at of spots) expect(page.slice(page.lastIndexOf('<', at), page.indexOf('>', at)), cls).toContain('v-if="phasingEntries"');
    }
  });

  it('the divider before the entries in the card menu goes with them', () => {
    const at = occurrences("go({ year: py.year, phasing: 'proposal' })")[1];
    const tpl = guardedAt(at);
    expect(page.slice(tpl, page.indexOf('>', tpl) + 1)).toContain('<template');
    expect(page.slice(tpl, at)).toContain('dropdown-divider');
  });

  it('keeps the phasing level and its Export XLS', () => {
    expect(page).toContain("level === 'phasing'");
    expect(page).toContain('Export XLS');
  });

  it('the card subtitle no longer mentions phasing', () => {
    expect(page).toContain('Manage pipeline years and POT targets.');
    expect(page).not.toContain('POT targets and phasing');
  });
});

describe('small screens', () => {
  it('hides the table-only panel rows on a phone, where the card carries them', () => {
    expect(page).toMatch(/\.mdp-list-table \.mdp-inline-row\s*\{\s*display:\s*none/);
  });
  it('turns the card form into a bottom sheet', () => {
    expect(page).toMatch(/\.mdp-pcard-panels \.mdp-tform-panel\s*\{[^}]*position:\s*fixed[^}]*bottom:\s*0/);
  });
  it('moves the two target actions into the menu below 1280px and shows the POT target under the pipeline target', () => {
    expect(page).toMatch(/\.mdp-act-wide\s*\{\s*display:\s*none/);
    expect(page).toContain('mdp-pot-inline');
    expect(page).toContain('mdp-menu-narrow');
  });
});
