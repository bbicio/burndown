import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { rawReadFileSync } from '../../scripts/lib/page-source.setup.mjs';

const root = path.resolve(__dirname, '..', '..');
const read = f => fs.readFileSync(path.join(root, f), 'utf8');
const html = read('portfolio.html');
const js = read('js/pages/portfolio.js');

const actions = html.slice(html.indexOf('<div class="ph-actions">'));
const menu = actions.slice(actions.indexOf('<div v-if="ssMenu.visible" class="dropdown pr-ss-menu"'), actions.indexOf('</ul>', actions.indexOf('pr-ss-menu')));
const smartsheetNodes = [
  menu,
  html.slice(html.indexOf('pr-ss-status'), html.indexOf('pr-ss-status') + 200),
  html.slice(html.indexOf('id="smartsheetLinkModal"'), html.indexOf('id="smartsheetLinkModal"') + 900),
];

describe('portfolio Smartsheet menu', () => {
  it('puts the Smartsheet button in the ph-actions row, gated by smartsheetMenu', () => {
    expect(menu).toContain('v-if="ssMenu.visible"');
    expect(menu).toContain('>Smartsheet</button>');
    expect(js).toContain('window.smartsheetMenu(');
  });
  it('uses the exact menu texts', () => {
    for (const t of ['Create in Smartsheet', 'Link existing sheet…', 'Open in Smartsheet', '>Unlink<']) expect(menu).toContain(t);
    expect(html).toContain('Link a Smartsheet sheet');
    expect(html).toContain('Sheet link or ID');
  });
  it('renders Smartsheet text with text bindings only', () => {
    smartsheetNodes.forEach(n => { expect(n.length).toBeGreaterThan(0); expect(n).not.toContain('v-html'); });
  });
  it('opens the permalink in a new tab, noopener, only when safe', () => {
    expect(menu).toContain('target="_blank"');
    expect(menu).toContain('rel="noopener"');
    expect(menu).toContain(':href="ssPermalink"');
    expect(js).toContain('window.safePermalink(');
  });
  it('writes through apiSave and confirms Unlink with showConfirm', () => {
    expect(js).toMatch(/apiSave\('POST', this\.ssPath\('\/create'\)\)/);
    expect(js).toMatch(/apiSave\('POST', this\.ssPath\('\/link'\)/);
    expect(js).toMatch(/apiSave\('DELETE', this\.ssPath\(''\)/);
    expect(js).toContain('showConfirm(`Unlink this project from "${link.sheetName}"? The sheet stays in Smartsheet.`');
    expect(js).not.toMatch(/\b(alert|confirm)\(/);
  });
  it('leaves the button absent when the read fails', () => {
    const load = js.slice(js.indexOf('async loadSmartsheet'), js.indexOf('ssReload()'));
    const caught = load.slice(load.indexOf('catch (e)'));
    expect(caught).not.toMatch(/this\.ss\w+\s*=/);
    expect(load).toMatch(/if \(!keep\) \{ this\.ssStatus = null;/);
  });
  it('shows a refused write through smartsheetFailure, never the raw outcome message', () => {
    const fns = js.slice(js.indexOf('async ssCreate'), js.indexOf('async loadDashboardTags'));
    expect(fns.match(/this\.ssFail\(out, /g)).toHaveLength(3);
    expect(fns).toMatch(/await this\.ssFail\(out, null\);\s*if \(this\.ssStatus\?\.link\) this\.closeLinkModal\(\)/);
    expect(fns).not.toContain('out.message');
    expect(js).toContain('window.smartsheetFailure(out)');
  });
  it('adopts a write answer only while the same project is open', () => {
    const adopt = js.slice(js.indexOf('ssAdopt(out, pid, created) {'), js.indexOf('async ssCreate'));
    expect(adopt).toContain('if (this.dashboardProjectId !== pid) return;');
    const fns = js.slice(js.indexOf('async ssCreate'), js.indexOf('async loadDashboardTags'));
    expect(fns.match(/const pid = this\.dashboardProjectId;/g)).toHaveLength(3);
    expect(fns.match(/this\.ssAdopt\(out, pid(, true)?\)/g)).toHaveLength(3);
    expect(js).not.toMatch(/this\.ssAdopt\(out\)/);
  });
  it('keeps the "by <name>" part of the status line on one line', () => {
    expect(html).toMatch(/class="text-nowrap">\{\{ ssStatusTail \}\}/);
  });
  it('carries the cache-busting versions', () => {
    const served = rawReadFileSync(path.join(root, 'portfolio.html'), 'utf8');
    expect(served).toContain('js/lib/smartsheet-view.js?v=2');
    expect(served).toContain('js/pages/portfolio.js?v=5');
    expect(served).toContain('js/lib/save.js?v=');
  });
});
