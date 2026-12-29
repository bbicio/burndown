import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const html = readFileSync(join(process.cwd(), 'master-pipelines.html'), 'utf8');

describe('master-pipelines.html: Open in Pipeline reporting', () => {
  it('has no "Not available yet." left', () => {
    expect(html).not.toContain('Not available yet.');
  });

  it('the two row menus link to the row year', () => {
    const re = /<a class="dropdown-item mdp-menu-item" :href="'\/pipeline-reporting\.html\?year=' \+ py\.year">/g;
    expect((html.match(re) || []).length).toBe(2);
  });

  it('the POT targets header links to the Phasing tab of the page year', () => {
    expect(html).toMatch(/<a class="btn btn-outline-secondary btn-sm mdp-open-pr" :href="'\/pipeline-reporting\.html\?year=' \+ year \+ '&tab=phasing'">(?:(?!<\/a>)[\s\S])*Open in Pipeline reporting<\/a>/);
  });

  it('no Open in Pipeline reporting entry is a disabled button', () => {
    expect(html).not.toMatch(/<button[^>]*disabled[^>]*>(?:(?!<\/button>)[\s\S])*Open in Pipeline reporting/);
  });
});
