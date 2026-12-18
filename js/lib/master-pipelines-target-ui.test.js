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

describe('"Open in Pipeline reporting" has no destination yet', () => {
  const at = occurrences('Open in Pipeline reporting');
  it('appears in the row menu, the phone card menu and the POT header', () => {
    expect(at.length).toBe(3);
  });
  it('is a disabled control with no href and no click handler', () => {
    for (const i of at) {
      // the control is the nearest enclosing <button> or <span>: the opening tag before the text, or the one before its inner <span>
      const before = page.slice(Math.max(0, i - 400), i);
      const open = before.slice(before.lastIndexOf('<button'));
      expect(open, 'the text sits inside a <button>').toMatch(/^<button/);
      expect(open).toMatch(/\bdisabled\b/);
      expect(open).not.toMatch(/href=/);
      expect(open).not.toMatch(/@click/);
    }
  });
  it('leaves no link to a reporting page', () => {
    expect(page).not.toMatch(/href="[^"]*pipeline-reporting/i);
    expect(page).not.toMatch(/pipeline-reporting\.html/i);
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
