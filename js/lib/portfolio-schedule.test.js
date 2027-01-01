import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { rawReadFileSync } from '../../scripts/lib/page-source.setup.mjs';

const root = path.resolve(__dirname, '..', '..');
const read = f => fs.readFileSync(path.join(root, f), 'utf8');
const html = read('portfolio.html');
const js = read('js/pages/portfolio.js');
const css = read('css/portfolio.css');

const start = html.indexOf('<div class="pr-card pr-sched"');
const end = html.indexOf('<div class="pr-card" v-if="breakdown">');
const card = html.slice(start, end);

describe('portfolio Schedule card', () => {
  it('sits between the Progress and Breakdown cards', () => {
    expect(start).toBeGreaterThan(html.indexOf('<!-- /pr-progress -->'));
    expect(end).toBeGreaterThan(start);
    expect(card).toContain('>Schedule</span>');
  });
  it('shows only for a linked project or an admin', () => {
    expect(card.slice(0, 200)).toMatch(/v-if="scheduleVisible"/);
    expect(js).toMatch(/scheduleVisible\(\) \{[^}]*schedule\.linked[^}]*isAdmin/s);
  });
  it('renders sheet text with text bindings only', () => {
    expect(card).not.toContain('v-html');
    expect(card).toContain('{{ row.name }}');
  });
  it('shows the bar tooltip as one HTML element with text bindings, not a native title', () => {
    expect(card).not.toMatch(/:title="row\.title"/);
    expect(card.match(/class="pr-sched-tip"/g)).toHaveLength(1);
    expect(card).toContain('{{ scheduleTip.tip.name }}');
    expect(card).toContain('{{ scheduleTip.tip.slip.text }}');
    expect(card).toContain(':aria-label="row.title"');
    expect(card).toContain('tabindex="0"');
    expect(card).toContain('@mouseenter="scheduleTipShow(row, $event)"');
    expect(card).toContain('@mouseleave="scheduleTipHide()"');
    expect(card).toContain('@blur="scheduleTipHide()"');
    expect(card).toContain('@scroll="scheduleTipHide()"');
    expect(js).not.toMatch(/innerHTML/);
    expect(js).toMatch(/resetSchedule\(\) \{\s*this\.scheduleTip = null;/);
    expect(css).toMatch(/\.pr-sched-tip\s*\{[^}]*position:\s*fixed[^}]*var\(--z-tooltip\)/);
  });
  it('names the sheet, draws groups as thin bars and baseline milestones as hollow diamonds, marks phone milestones', () => {
    expect(card).toContain('{{ schedule.sheetName }}');
    expect(card).toContain(":class=\"{ 'pr-sched-bar--group': row.hasKids }\"");
    expect(card).toContain('pr-sched-ghost-diamond');
    expect(card).toContain('pr-sched-pmark');
    expect(css).toMatch(/\.pr-sched-bar--group\s*\{[^}]*height:\s*6px/);
    expect(css).toMatch(/\.pr-sched-ghost-diamond\s*\{[^}]*background:\s*transparent/);
  });
  it('measures the tooltip hidden before placing it, and hides it when the answer changes', () => {
    expect(js).toMatch(/scheduleTip = \{ tip: row\.tip, x: 0, y: 0, ready: false \}/);
    expect(card).toContain("visibility: scheduleTip.ready ? 'visible' : 'hidden'");
    expect(js).toMatch(/watch: \{\s*\/\/[^\n]*\n\s*schedule\(\) \{ this\.scheduleTip = null; \}/);
    expect(css).toMatch(/\.pr-sched-tip\s*\{[^}]*width:\s*max-content/);
  });
  it('does not read the sheet again in the view that just Created it', () => {
    expect(js).toMatch(/ssAdopt\(out, pid, created\)/);
    expect(js).toMatch(/this\.scheduleNoAuto = created \? pid : null/);
    expect(js).toMatch(/ssAdopt\(out, pid, true\)/);
    expect(js).toMatch(/this\.scheduleAutoTried !== pid && this\.scheduleNoAuto !== pid/);
  });
  it('opens the permalink in a new tab, noopener, only when safe', () => {
    expect(card).toContain('target="_blank"');
    expect(card).toContain('rel="noopener"');
    expect(card).toContain(':href="schedulePermalink"');
    expect(js).toContain('window.safePermalink(this.schedule?.permalink)');
  });
  it('refreshes through apiSave and reads through apiFetch', () => {
    expect(js).toMatch(/apiSave\('POST', this\.ssPath\('\/refresh'\)/);
    expect(js).toMatch(/apiFetch\(`\/projects\/\$\{encodeURIComponent\(pid\)\}\/smartsheet\/schedule`/);
    expect(js).not.toMatch(/\b(alert|confirm)\(/);
  });
  it('uses the exact texts', () => {
    for (const t of [
      'Not connected to Smartsheet', 'Create in Smartsheet', 'Link existing sheet…', 'Open in Smartsheet',
      '>Refresh<', 'Sheet dates', 'PDash baseline', '>Milestone<', '>Today<',
      'Link broken — PDash can no longer open this sheet. Share it with ',
      ' or unlink it.', '>Unlink<',
      'Could not reach Smartsheet.', 'Showing the reading of ',
      'Showing the first 1000 rows of the sheet.', 'The sheet has no dated rows.', 'The sheet has not been read yet.',

    ]) expect(card, t).toContain(t);
    expect(card).toMatch(/title="[^"]*'Smartsheet is not configured'/);
    expect(js).toContain('`Try again in ${');
    expect(js).toContain('`Synced ${');
  });
  it('limits the timeline to a scroll container and the phone list to a media query', () => {
    expect(card).toContain('pr-sched-scroll');
    expect(css).toMatch(/\.pr-sched-scroll\s*\{[^}]*overflow-x:\s*auto/);
    expect(css).toMatch(/@media \(max-width: 767\.98px\)[^{]*\{[\s\S]*?\.pr-sched-phone/);
    expect(js).not.toContain('innerWidth');
  });
  it('colours only through tokens', () => {
    const block = css.slice(css.indexOf('/* ---- Schedule card'));
    expect(block.length).toBeGreaterThan(0);
    expect(block).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
    expect(block).toContain('var(--chart-actual)');
    expect(block).toContain('var(--chart-phasing)');
  });
  it('carries the cache-busting versions', () => {
    const served = rawReadFileSync(path.join(root, 'portfolio.html'), 'utf8');
    expect(served).toContain('js/lib/schedule-view.js?v=1');
    expect(served).toContain('js/pages/portfolio.js?v=7');
    expect(served.indexOf('schedule-view.js?v=1')).toBeLessThan(served.indexOf('js/pages/portfolio.js?v=7'));
    expect(served).toContain('css/portfolio.css?v=12');
    expect(read('program.html')).toContain('css/portfolio.css?v=12');
  });
});
