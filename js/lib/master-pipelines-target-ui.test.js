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

describe('the phasing entries stay', () => {
  it('keeps both entries in the row menu, the card menu and the POT header', () => {
    expect(occurrences("go({ year: py.year, phasing: 'proposal' })").length).toBeGreaterThanOrEqual(2);
    expect(occurrences("go({ year: py.year, phasing: 'project' })").length).toBeGreaterThanOrEqual(2);
    expect(page).toContain("go({ year: year, phasing: 'proposal' })");
    expect(page).toContain("go({ year: year, phasing: 'project' })");
    expect(page).toContain('mdp-phasing-btn');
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
