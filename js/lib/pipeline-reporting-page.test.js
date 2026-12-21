// Source guard of pipeline-reporting.html (shell, header, general states) plus the behaviour of the
// request counter that discards a superseded response. The pure view logic is pinned by
// pipeline-reporting-view.test.js; the Overview body belongs to the next task.
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { createRequestCounter } from './pipeline-reporting-view.js';

const page = readFileSync('pipeline-reporting.html', 'utf8').replace(/\r\n/g, '\n');
const css = readFileSync('css/pipeline-reporting.css', 'utf8').replace(/\r\n/g, '\n');

describe('pipeline-reporting.html source', () => {
  it('has a v-cloak Vue root inside the shell and no v-html', () => {
    expect(page).toMatch(/<div id="app"[^>]*\bv-cloak/);
    expect(page).toContain('<div id="app-shell">');
    expect(page).toContain('<div id="nav-container"></div>');
    expect(page).toContain('<div id="app-main">');
    expect(page).not.toContain('v-html');
  });

  it('shows Clients and Phasing disabled with a tooltip and no activation handler', () => {
    for (const tab of ['Clients', 'Phasing']) {
      const m = new RegExp('<button[^>]*role="tab"[^>]*>\\s*' + tab + '\\s*<').exec(page);
      expect(m, tab).not.toBeNull();
      expect(m[0], tab).toContain('aria-disabled="true"');
      expect(m[0], tab).toContain('title="Coming soon"');
      expect(m[0], tab).not.toMatch(/@click|@keydown/);
    }
  });

  it('sends a non-admin back to the pipeline right after initNav', () => {
    const i = page.indexOf("initNav('pipelinereporting'");
    expect(i).toBeGreaterThan(-1);
    const j = page.indexOf("['admin', 'sysadmin'].includes(user.role)", i);
    expect(j).toBeGreaterThan(i);
    expect(page.slice(j, j + 140)).toContain("window.location.href = '/pipeline.html'");
  });

  it('loads its libraries as versioned modules', () => {
    for (const f of ['js/lib/pipeline-reporting-view.js', 'js/lib/pipeline-movements.js', 'js/lib/pipeline-year.js',
      'js/lib/money.js', 'js/lib/dates.js']) {
      expect(page, f).toMatch(new RegExp('<script type="module" src="' + f.replace(/[./]/g, '\\$&') + '\\?v=\\d+">'));
    }
  });

  it('lists the viewer rows only through text bindings', () => {
    expect(page).toContain('{{ snapshotLabel(s) }}');
    expect(page).not.toMatch(/innerHTML|insertAdjacentHTML/);
  });

  it('has the loading, error and read-only states', () => {
    expect(page).toContain('aria-busy="true"');
    expect(page).toContain('role="alert"');
    expect(page).toContain('Retry');
    expect(page).toContain('Back to today');
    expect(page).toContain('read only');
  });

  it('stylesheet reads tokens only and stops the skeleton under reduced motion', () => {
    expect(css).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
    expect(css).toMatch(/@media \(prefers-reduced-motion: reduce\)/);
  });
});

describe('pipeline-reporting.html Overview source', () => {
  const script = readFileSync('js/pages/pipeline-reporting.js', 'utf8').replace(/\r\n/g, '\n');

  it('draws the Movements rows from classifyMovements and shows its total, never a sum of its own', () => {
    expect(script).toContain('window.classifyMovements(');
    expect(page).toContain('v-for="row in movements.rows"');
    expect(page).toContain('movements.total');
    expect(page).not.toMatch(/\.reduce\(|\bsum\(/);
    expect(script).not.toMatch(/rows\.reduce|\.reduce\(\(s/);
  });

  it('links a deal name to its proposal, except in the Removed row', () => {
    expect(page).toMatch(/<a [^>]*:href="'\/costgrid\.html\?cgId=' \+ encodeURIComponent\(d\.costGridId\) \+ '&verId=' \+ encodeURIComponent\(d\.versionId\)"[^>]*>\{\{ d\.proposalName \}\}<\/a>/);
    expect(page).toMatch(/v-if="row\.key !== 'removed'"/);
    expect(page).toMatch(/v-else[^>]*>\{\{ d\.proposalName \}\}/);
  });

  it('expands a row with aria-expanded and leaves a row without deals closed', () => {
    expect(page).toMatch(/<button[^>]*:aria-expanded="[^"]*"[^>]*:disabled="row\.count === 0"|<button[^>]*:disabled="row\.count === 0"[^>]*:aria-expanded="/);
  });

  it('gives the stage bar role img, an aria-label and the Master Data link', () => {
    expect(page).toMatch(/role="img"[^>]*:aria-label="bar\.ariaLabel"|:aria-label="bar\.ariaLabel"[^>]*role="img"/);
    // the link comes from the tile model; the page binds it
    const view = readFileSync('js/lib/pipeline-reporting-view.js', 'utf8');
    expect(view).toContain("href: '/master-pipelines.html'");
    expect(view).toContain("'Set it in Master Data'");
    expect(page).toContain(':href="t.link.href"');
    expect(page).toContain('{{ t.link.text }}');
  });

  it('carries the exact empty-state copy and no v-html', () => {
    for (const t of [
      'No snapshots yet. The first one is taken automatically at the end of the month.',
      'Movements appear once there is an earlier snapshot to compare with.',
      'No earlier snapshot to compare with',
      'Progress to target',
      'Fees only, in EUR (other currencies at each version’s rate). Draft and Canceled are outside every total. Coverage is always Total amount / target.',
    ]) expect(page, t).toContain(t);
    expect(page).not.toContain('v-html');
  });

  it('keeps the new CSS on tokens', () => {
    expect(css).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
    expect(css).toContain('.pr-tiles');
    expect(css).toContain('.pr-movement');
  });
});

describe('pipeline-reporting.html tabs, Snapshots tab and failed month-end banner source', () => {
  const script = readFileSync('js/pages/pipeline-reporting.js', 'utf8').replace(/\r\n/g, '\n');

  it('has four tabs with id and aria-controls, a roving tabindex and arrow-key handling on the tablist', () => {
    const tablist = /<div[^>]*role="tablist"[^>]*>/.exec(page);
    expect(tablist).not.toBeNull();
    expect(tablist[0]).toContain('@keydown="onTabKeydown"');
    for (const [id, panel] of [['pr-tab-overview', 'pr-panel-overview'], ['pr-tab-clients', 'pr-panel-clients'],
      ['pr-tab-phasing', 'pr-panel-phasing'], ['pr-tab-snapshots', 'pr-panel-snapshots']]) {
      const m = new RegExp('<button[^>]*role="tab"[^>]*id="' + id + '"[^>]*>|<button[^>]*id="' + id + '"[^>]*role="tab"[^>]*>').exec(page);
      expect(m, id).not.toBeNull();
      expect(m[0], id).toContain('aria-controls="' + panel + '"');
    }
    expect(page.match(/:tabindex="/g).length).toBeGreaterThanOrEqual(4);
    expect(page).toContain(":tabindex=\"state.tab === 'overview' ? 0 : -1\"");
    expect(page).toContain(":tabindex=\"state.tab === 'snapshots' ? 0 : -1\"");
    for (const k of ['ArrowLeft', 'ArrowRight', 'Home', 'End']) expect(script, k).toContain(k);
    expect(script).toContain('selectTab(');
  });

  it('has two tabpanels labelled by their tab', () => {
    expect(page.match(/role="tabpanel"/g)).toHaveLength(2);
    expect(page).toMatch(/role="tabpanel"[^>]*aria-labelledby="pr-tab-overview"|aria-labelledby="pr-tab-overview"[^>]*role="tabpanel"/);
    expect(page).toMatch(/role="tabpanel"[^>]*aria-labelledby="pr-tab-snapshots"|aria-labelledby="pr-tab-snapshots"[^>]*role="tabpanel"/);
  });

  it('puts the failed month-end banner outside both panels, only for As of Today, error text bound as text with a title', () => {
    const banner = page.indexOf('class="pr-banner is-warn pr-failed-banner"');
    expect(banner).toBeGreaterThan(-1);
    const firstPanel = page.indexOf('role="tabpanel"');
    expect(banner).toBeLessThan(firstPanel);
    const tag = page.slice(page.lastIndexOf('<div', banner), banner + 200);
    expect(tag).toContain("state.asOf === 'today'");
    expect(page).toContain('{{ failedErrorText }}');
    expect(page).toContain(':title="failedMonthEnd.error"');
    expect(script).toContain('160');
    expect(page).not.toContain('v-html');
  });

  it('retries with apiSave POST /pipeline-snapshots/retry and handles the three outcomes', () => {
    expect(script).toContain("window.apiSave('POST', '/pipeline-snapshots/retry')");
    expect(script).toContain('SNAPSHOT_EXISTS');
    expect(script).toContain('SNAPSHOT_BUSY');
    expect(page).toMatch(/Retry snapshot/);
    expect(page).toMatch(/:disabled="retrying"/);
    expect(script).toContain('invalidateAfterWrite()');
    expect(page).not.toMatch(/\bfetch\(|apiFetch/);
    expect(script).not.toMatch(/\bfetch\(|apiFetch\(/);
  });

  it('exposes the extension points of the later tasks', () => {
    for (const s of ['selectTab(', 'invalidateAfterWrite()', 'this._historyCache', 'statusMessage', 'targets:', 'Api.pipelineYears.targets(']) {
      expect(script, s).toContain(s);
    }
    expect(page).toMatch(/role="status"[^>]*>\s*\{\{ statusMessage \}\}/);
  });

  it('renders the snapshot table from buildSnapshotRows with text bindings only', () => {
    expect(script).toContain('window.buildSnapshotRows(');
    expect(page).toContain('No snapshots yet.');
    expect(page).toContain('Snapshots are taken at every month-end and on request. They are never edited or deleted.');
    expect(page).toContain('Weights are shown as SIP · Expected · Anticipated · Committed, in %. Each snapshot is read with the weights it was taken with.');
    expect(page).toContain('{{ r.label }}');
    expect(page).toContain('Target history');
    expect(page).toContain('Initial target · set when the pipeline was created');
    expect(page).toContain('Set it in Master Data');
    expect(page).not.toMatch(/innerHTML|insertAdjacentHTML/);
  });

  it('clears the status line on every selection', () => {
    for (const fn of ['selectYear', 'selectAsOf', 'selectCompare']) {
      const i = script.indexOf(fn + '(');
      expect(script.slice(i, i + 260), fn).toContain("this.statusMessage = ''");
    }
  });

  it('keeps the new CSS on tokens', () => {
    expect(css).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
    for (const c of ['.pr-snap-table', '.pr-snap-card', '.pr-target-card', '.pr-failed-banner']) expect(css, c).toContain(c);
  });
});

describe('createRequestCounter', () => {
  it('only the latest token is current', () => {
    const c = createRequestCounter();
    const a = c.next();
    expect(c.isLatest(a)).toBe(true);
    const b = c.next();
    expect(c.isLatest(a)).toBe(false);
    expect(c.isLatest(b)).toBe(true);
  });

  it('a superseded request response is discarded, the last selection wins', async () => {
    const c = createRequestCounter();
    const view = { shown: null };
    const fetchLater = (label, ms) => new Promise(r => setTimeout(() => r(label), ms));
    async function select(label, ms) {
      const token = c.next();
      const data = await fetchLater(label, ms);
      if (!c.isLatest(token)) return;
      view.shown = data;
    }
    // the first selection answers after the second one
    await Promise.all([select('first', 30), select('second', 5)]);
    expect(view.shown).toBe('second');
  });
});
