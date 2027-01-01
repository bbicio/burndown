// Source guard of pipeline-reporting.html (shell, header, general states) plus the behaviour of the
// request counter that discards a superseded response. The pure view logic is pinned by
// pipeline-reporting-view.test.js; the Overview body belongs to the next task.
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { createRequestCounter } from './pipeline-reporting-view.js';
import { rawReadFileSync } from '../../scripts/lib/page-source.setup.mjs';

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

  it('makes Phasing a selectable tab like Clients, without aria-disabled or Coming soon', () => {
    const m = /<button[^>]*role="tab"[^>]*id="pr-tab-phasing"[^>]*>\s*Phasing\s*</.exec(page);
    expect(m).not.toBeNull();
    expect(m[0]).not.toContain('aria-disabled');
    expect(m[0]).not.toContain('Coming soon');
    expect(m[0]).toContain("@click=\"selectTab('phasing')\"");
    expect(m[0]).toContain(":aria-selected=\"state.tab === 'phasing'\"");
    expect(m[0]).toContain(":tabindex=\"state.tab === 'phasing' ? 0 : -1\"");
  });

  it('makes Clients a selectable tab, without aria-disabled or Coming soon', () => {
    const m = /<button[^>]*role="tab"[^>]*id="pr-tab-clients"[^>]*>\s*Clients\s*</.exec(page);
    expect(m).not.toBeNull();
    expect(m[0]).not.toContain('aria-disabled');
    expect(m[0]).not.toContain('Coming soon');
    expect(m[0]).toContain("@click=\"selectTab('clients')\"");
    expect(m[0]).toContain(":aria-selected=\"state.tab === 'clients'\"");
    expect(m[0]).toContain(":tabindex=\"state.tab === 'clients' ? 0 : -1\"");
    expect(page).not.toContain('Coming soon');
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

  it('opens the deal history from a deal name button in every row, Removed included, with no link left to the proposal', () => {
    expect(page).toMatch(/<button [^>]*@click="openDeal\(d\.costGridId, \$event\)"[^>]*>\{\{ d\.proposalName \}\}<\/button>/);
    expect(page).not.toMatch(/v-if="row\.key !== 'removed'"/);
    // the only costgrid.html references are the Phasing tab's name links (phLink, phUndatedLink)
    const refs = page.match(/costgrid\.html/g) || [];
    expect(refs).toHaveLength(2);
    expect(page).toContain("'/costgrid.html?cgId=' + encodeURIComponent(r.costGridId)");
    expect(page).toContain("'/costgrid.html?cgId=' + encodeURIComponent(d.costGridId)");
    expect(page).not.toMatch(/href="\/?costgrid/);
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
      'The first month-end snapshot, as of {{ monthEndText }}, is taken automatically. Until then there is nothing to compare with and the chart shows only today.',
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

  it('has four tabpanels labelled by their tab', () => {
    expect(page.match(/role="tabpanel"/g)).toHaveLength(4);
    expect(page).toMatch(/role="tabpanel"[^>]*aria-labelledby="pr-tab-phasing"|aria-labelledby="pr-tab-phasing"[^>]*role="tabpanel"/);
    expect(page).toMatch(/role="tabpanel"[^>]*aria-labelledby="pr-tab-clients"|aria-labelledby="pr-tab-clients"[^>]*role="tabpanel"/);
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

  it('keeps a space between the new target and its change label (Vue drops whitespace that holds a newline)', () => {
    const amount = '<strong>{{ money(rev.amount) }}</strong>';
    const i = page.indexOf(amount);
    expect(i).toBeGreaterThan(-1);
    const gap = page.slice(i + amount.length, page.indexOf('<span', i + amount.length));
    expect(gap).toBe(' ');
    const label = page.indexOf('class="pr-target-change">initial</span>');
    expect(page.slice(label, page.indexOf('class="pr-target-change" :class', label))).not.toContain('\n');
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

describe('pipeline-reporting.html evolution chart and Take snapshot source', () => {
  const script = readFileSync('js/pages/pipeline-reporting.js', 'utf8').replace(/\r\n/g, '\n');

  it('loads the chart module before the page script', () => {
    const raw = rawReadFileSync('pipeline-reporting.html', 'utf8');
    const chart = raw.indexOf('src="js/lib/pipeline-evolution-chart.js?v=12"');
    expect(chart).toBeGreaterThan(-1);
    expect(raw.slice(raw.lastIndexOf('<script', chart), chart)).toContain('type="module"');
    expect(chart).toBeLessThan(raw.indexOf('src="js/pages/pipeline-reporting.js'));
  });

  it('puts the Evolution card between the stage bar and Movements, drawn from buildEvolutionChart', () => {
    const bar = page.indexOf('aria-label="Progress by stage"');
    const evo = page.indexOf('aria-label="Evolution"');
    const mv = page.indexOf('aria-label="Movements"');
    expect(bar).toBeGreaterThan(-1);
    expect(evo).toBeGreaterThan(bar);
    expect(mv).toBeGreaterThan(evo);
    expect(script).toContain('window.buildEvolutionChart(');
    expect(page).toMatch(/<svg[^>]*:view-box.camel="'0 0 ' \+ box.width[^>]*role="group"|<svg[^>]*role="group"[^>]*viewBox="0 0 1000 300"/);
    expect(page).toContain('<pattern');
    expect(page).toContain('The first month-end snapshot');
  });

  it('makes every month band a keyboard-operable button that selects its snapshot', () => {
    const g = /<g[^>]*v-if="c\.id"[^>]*>/.exec(page);
    expect(g).not.toBeNull();
    expect(g[0]).toContain('role="button"');
    expect(g[0]).toContain('tabindex="0"');
    expect(g[0]).toContain(':aria-label="c.ariaLabel"');
    expect(g[0]).toContain('@click="selectEvo(c.id)"');
    expect(g[0]).toMatch(/@keydown\.enter[^"]*="selectEvo\(c\.id\)"/);
    expect(g[0]).toMatch(/@keydown\.space[^"]*="selectEvo\(c\.id\)"/);
  });

  it('draws the target, its milestones, the scheduled change and the W marker with titles as text', () => {
    for (const s of ['stacked.target.steps', 'stacked.target.milestones', 'stacked.target.scheduled', 'stacked.weightMarkers',
      'stacked.todayX', 'stacked.target.endLabel', '<title>{{ m.title || m.label }}</title>', '<title>{{ w.title }}</title>']) {
      expect(page, s).toContain(s);
    }
  });

  it('has the head button disabled when read only or not ready, with a title, and the phone button at the bottom of Snapshots', () => {
    const btn = /<button[^>]*class="pr-take[^"]*"[^>]*>/.exec(page);
    expect(btn).not.toBeNull();
    expect(btn[0]).toContain(':disabled="readOnly || controlsDisabled"');
    expect(btn[0]).toContain(':title=');
    expect(btn[0]).toContain('aria-label="Take snapshot"');
    expect(page).toContain('Go back to today to take a snapshot');
    expect(page).toContain('Take first snapshot');
    expect(page).toMatch(/class="pr-take-bottom[^"]*"/);
  });

  it('has an accessible modal with a 80 character label field and one submit', () => {
    const dlg = /<div[^>]*role="dialog"[^>]*>/.exec(page);
    expect(dlg).not.toBeNull();
    expect(dlg[0]).toContain('aria-modal="true"');
    expect(page).toMatch(/<input[^>]*maxlength="80"[^>]*>/);
    expect(page).toContain('A snapshot cannot be edited or deleted.');
    expect(page).toContain('e.g. Board review prep');
    expect(page).toMatch(/:disabled="snapModal\.sending"/);
    expect(script).toContain("window.apiSave('POST', '/pipeline-snapshots', { label:");
    expect(script).toContain('You have taken several snapshots in a short time. Try again in a few minutes.');
    expect(page).not.toContain('v-html');
    expect(page).not.toMatch(/\balert\(|\bconfirm\(/);
  });

  it('keeps the new CSS on tokens', () => {
    expect(css).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
    for (const c of ['.pr-evo', '.pr-take', '.pr-modal']) expect(css, c).toContain(c);
  });

  it('versions the page files with a new number', () => {
    const raw = rawReadFileSync('pipeline-reporting.html', 'utf8');
    expect(raw).toMatch(/css\/pipeline-reporting\.css\?v=([7-9]|\d{2,})"/);
    expect(raw).toMatch(/js\/pages\/pipeline-reporting\.js\?v=(\d{2,})"/);
  });
});

describe('pipeline-reporting.html Evolution views source', () => {
  const script = readFileSync('js/pages/pipeline-reporting.js', 'utf8').replace(/\r\n/g, '\n');
  const tag = (re) => { const m = re.exec(page); expect(m, String(re)).not.toBeNull(); return m[0]; };

  it('loads the series and lines modules as modules before the page script', () => {
    const raw = rawReadFileSync('pipeline-reporting.html', 'utf8');
    const pageAt = raw.indexOf('src="js/pages/pipeline-reporting.js');
    for (const f of ['js/lib/pipeline-evolution-series.js?v=3', 'js/lib/pipeline-evolution-lines.js?v=9']) {
      const at = raw.indexOf('src="' + f + '"');
      expect(at, f).toBeGreaterThan(-1);
      expect(raw.slice(raw.lastIndexOf('<script', at), at), f).toContain('type="module"');
      expect(at, f).toBeLessThan(pageAt);
    }
  });

  it('has two aria-pressed button groups and two native checkboxes in the card head', () => {
    const head = page.slice(page.indexOf('aria-label="Evolution"'), page.indexOf('class="pr-evo-legend"'));
    expect(head.match(/role="group"/g)).toHaveLength(2);
    expect(head).toMatch(/aria-label="Evolution view"/);
    expect(head).toMatch(/aria-label="Evolution amounts"/);
    expect(head.match(/:aria-pressed="/g)).toHaveLength(5);
    for (const t of ['Stacked', 'Lines', 'Table', 'Amount', 'Mix']) expect(head, t).toContain('>' + t + '<');
    expect(head.match(/<input[^>]*type="checkbox"/g)).toHaveLength(2);
    expect(head).toContain('Include on-request snapshots');
    for (const fn of ['setEvoView(', 'setEvoMix(', 'setEvoOnRequest(', 'setEvoLost(']) expect(head, fn).toContain(fn);
  });

  it('shows Show Lost only with Lines or Table', () => {
    const label = tag(/<label[^>]*>\s*<input[^>]*setEvoLost[^>]*>[\s\S]*?<\/label>/);
    expect(label).toContain('Show Lost');
    const open = tag(/<label[^>]*>(?=\s*<input[^>]*setEvoLost)/);
    expect(open).toMatch(/v-if="state\.evo\.view !== 'stacked'"/);
  });

  it('draws Stacked, Lines and Table, each conditioned on the view', () => {
    expect(page).toMatch(/<svg[^>]*v-if="stacked"[^>]*role="group"/);
    expect(page).toMatch(/<svg[^>]*v-else-if="lines"[^>]*role="group"/);
    expect(page).toMatch(/<table[^>]*class="pr-evo-table"/);
    expect(page).toMatch(/<th[^>]*scope="col"/);
    expect(page).toContain("state.evo.view === 'table'");
  });

  it('makes the month bands, the on-request columns, the Lines hit areas and the Table rows keyboard buttons', () => {
    const shapes = [
      /<g[^>]*v-if="c\.id"[^>]*>/, /<g[^>]*v-for="o in c\.onRequest"[^>]*>/,
      /<g[^>]*v-if="h\.id"[^>]*>/, /<g[^>]*v-for="g in linesOnRequest"[^>]*>/,
    ];
    for (const re of shapes) {
      const t = tag(re);
      expect(t, String(re)).toContain('role="button"');
      expect(t, String(re)).toContain('tabindex="0"');
      expect(t, String(re)).toMatch(/:aria-label="[^"]+"/);
      expect(t, String(re)).toMatch(/@click="selectEvo\(/);
      expect(t, String(re)).toMatch(/@keydown\.enter\.prevent="selectEvo\(/);
      expect(t, String(re)).toMatch(/@keydown\.space\.prevent="selectEvo\(/);
    }
  });

  it('keeps the table rows plain rows, with a real button in the first cell as the keyboard target', () => {
    const tr = tag(/<tr[^>]*v-for="r in evoRows\.rows"[^>]*>/);
    expect(tr).not.toContain('role=');
    expect(tr).not.toContain('tabindex');
    expect(tr).toContain('@click="selectEvo(r.id)"');
    const btn = tag(/<button[^>]*class="pr-evo-rowbtn"[^>]*>/);
    expect(btn).toContain('type="button"');
    expect(btn).toContain(':aria-label="rowLabel(r)"');
    expect(btn).toContain('@click.stop="selectEvo(r.id)"');
  });

  it('gives the Lines points and on-request dots native titles', () => {
    expect(page).toContain('<title>{{ p.title }}</title>');
    expect(page).toContain('<title>{{ d.title }}</title>');
    expect(css).toMatch(/\.pr-evo-or\.is-selected [^{]*\{[^}]*var\(--/);
  });

  it('writes the empty-year sentences as text and has no v-html', () => {
    expect(page).toContain('{{ evoEmptyText }}');
    expect(script).toContain("' has not started yet.'");
    expect(script).toContain("'No month-end snapshot of '");
    expect(script).toContain('Months fill in as each month ends.');
    expect(page).not.toContain('v-html');
    expect(page).not.toMatch(/innerHTML|insertAdjacentHTML/);
  });

  it('styles the Upcoming pill and the new views on tokens', () => {
    expect(css).toMatch(/\.pr-pill\.is-upcoming\s*\{[^}]*var\(--/);
    for (const c of ['.pr-evo-controls', '.pr-evo-line', '.pr-evo-table', '.pr-check']) expect(css, c).toContain(c);
    expect(css).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
    expect(css).not.toMatch(/(?:fill|stroke)\s*[:=]\s*"?#/);
  });
});

describe('pipeline-reporting Evolution views behaviour', () => {
  const src = readFileSync('js/pages/pipeline-reporting.js', 'utf8');
  function loadOpts() {
    let o = null;
    const app = { component() { return app; }, mount() { return app; } };
    new Function('Vue', 'window', 'document', 'initNav', 'Api', src)({ createApp(x) { o = x; return app; } }, window, document, () => null, {});
    return o;
  }
  const opts = loadOpts();
  const evo = (over = {}) => ({ view: 'stacked', mix: false, onRequest: false, lost: false, ...over });
  const stateOf = (e = evo()) => ({ year: 2026, asOf: 'today', compare: null, reading: 'total', tab: 'overview', evo: e });

  it('the four setters write state.evo and the URL and never load', () => {
    const ctx = { state: stateOf(), syncUrl: vi.fn(), load: vi.fn() };
    ctx.setEvo = opts.methods.setEvo.bind(ctx);
    opts.methods.setEvoView.call(ctx, 'lines');
    expect(ctx.state.evo.view).toBe('lines');
    opts.methods.setEvoMix.call(ctx, true);
    expect(ctx.state.evo.mix).toBe(true);
    opts.methods.setEvoOnRequest.call(ctx, true);
    expect(ctx.state.evo.onRequest).toBe(true);
    opts.methods.setEvoLost.call(ctx, true);
    expect(ctx.state.evo).toEqual({ view: 'lines', mix: true, onRequest: true, lost: true });
    expect(ctx.syncUrl).toHaveBeenCalledTimes(4);
    expect(ctx.load).not.toHaveBeenCalled();
  });

  it('refuses an unknown view', () => {
    const ctx = { state: stateOf(), syncUrl: vi.fn() };
    ctx.setEvo = opts.methods.setEvo.bind(ctx);
    opts.methods.setEvoView.call(ctx, 'pie');
    expect(ctx.state.evo.view).toBe('stacked');
    expect(ctx.syncUrl).not.toHaveBeenCalled();
  });

  it('selectEvo selects As of and pins the detail', () => {
    const ctx = { selectAsOf: vi.fn(() => 'p'), pinnedDetail: null };
    expect(opts.methods.selectEvo.call(ctx, 'snap-1')).toBe('p');
    expect(ctx.selectAsOf).toHaveBeenCalledWith('snap-1');
    expect(ctx.pinnedDetail).toBe('snap-1');
  });

  it('currentUrl keeps the evo choices, so a reload does not reset them', () => {
    const ctx = { state: stateOf(evo({ view: 'table', mix: true, onRequest: true, lost: true })) };
    expect(opts.methods.currentUrl.call(ctx)).toMatchObject({ evo: 'table', mix: '1', ondemand: '1', lost: '1' });
    const dflt = opts.methods.currentUrl.call({ state: stateOf() });
    expect(dflt).toMatchObject({ evo: null, mix: null, ondemand: null, lost: null });
  });

  describe('series', () => {
    const reading = (n) => ({
      asOf: '2026-12-21', weights: { sip: 10, expected: 30, anticipated: 60, committed: 100 },
      stages: { SIP: { count: 1, total: n }, Expected: { count: 1, total: n }, Anticipated: { count: 1, total: n }, Committed: { count: 1, total: n }, Canceled: { count: 0, total: 0 } },
    });
    const ctx = (year) => ({
      todayReading: reading(100), now: reading(100), state: { ...stateOf(), year }, currentYear: 2026, todayIso: '2026-12-21',
      snapshots: [], targetRevisions: [], currencies: [],
    });
    beforeEach(async () => { await import('./pipeline-evolution-series.js'); });

    it('puts the live reading in the current year only', () => {
      const cur = opts.computed.series.call(ctx(2026));
      expect(cur.months).toHaveLength(12);
      expect(cur.months[11].source).toBe('today');
      const up = opts.computed.series.call(ctx(2027));
      expect(up.hasData).toBe(false);
      expect(up.months.every(m => m.source === null)).toBe(true);
    });

    it('has no series before the live reading is in', () => {
      expect(opts.computed.series.call({ todayReading: null, now: null })).toBeNull();
    });

    it('says what an empty year lacks', () => {
      const text = (year, months) => opts.computed.evoEmptyText.call({ series: { months }, state: { year }, currentYear: 2026 });
      const snap = [{ source: 'snapshot' }];
      expect(text(2027, [{ source: null }])).toBe('2027 has not started yet.');
      expect(text(2026, [{ source: 'today' }])).toBe('No month-end snapshot of 2026 yet. Months fill in as each month ends.');
      expect(text(2025, [{ source: null }])).toBe('No month-end snapshot of 2025.');
      expect(text(2026, snap)).toBe('');
    });
  });
});

describe('pipeline-reporting Baseline column of an upcoming year', () => {
  const src = readFileSync('js/pages/pipeline-reporting.js', 'utf8').replace(/\r\n/g, '\n');
  const raw = rawReadFileSync('pipeline-reporting.html', 'utf8');
  let opts;
  const loadOpts = () => {
    let o = null;
    const app = { component() { return app; }, mount() { return app; } };
    new Function('Vue', 'window', 'document', 'initNav', 'Api', src)({ createApp(x) { o = x; return app; } }, window, document, () => null, {});
    return o;
  };
  const reading = (n) => ({
    asOf: '2026-12-22', weights: { sip: 10, expected: 30, anticipated: 60, committed: 100 },
    stages: { SIP: { count: 1, total: n }, Expected: { count: 1, total: n }, Anticipated: { count: 1, total: n }, Committed: { count: 1, total: n }, Canceled: { count: 0, total: 0 } },
  });
  const up = (year, todayIso) => opts.computed.upcoming.call({ state: { year }, todayIso });
  const seriesCtx = (year, todayIso = '2026-12-22') => {
    const ctx = {
      todayReading: reading(100), now: reading(100), state: { year, asOf: 'today', reading: 'total', evo: { view: 'stacked', mix: false, onRequest: false, lost: false } },
      currentYear: 2026, todayIso, snapshots: [], targetRevisions: [], currencies: [],
    };
    ctx.upcoming = up(year, todayIso);
    return ctx;
  };
  beforeEach(async () => {
    await import('./pipeline-upcoming.js');
    await import('./pipeline-evolution-series.js');
    opts = loadOpts();
  });

  it('upcoming is the pipeline year after the year of the live reading', () => {
    expect(up(2027, '2026-12-22')).toBe(true);
    expect(up(2026, '2026-12-22')).toBe(false);
    expect(up(2027, '2027-01-01')).toBe(false);
    expect(up(2027, null)).toBe(false);
  });

  it('series gets upcoming and carries the Baseline only for an upcoming year', () => {
    expect(src).toMatch(/buildEvolutionSeries\(\{[^}]*upcoming: this\.upcoming/);
    const s = opts.computed.series.call(seriesCtx(2027));
    expect(s.baseline).not.toBeNull();
    expect(s.baseline.snapshotId).toBe('today');
    expect(opts.computed.series.call(seriesCtx(2026)).baseline).toBeNull();
  });

  it('finds the Baseline by the id today in an upcoming year, and the month of today otherwise', () => {
    const ctx = seriesCtx(2027);
    ctx.series = opts.computed.series.call(ctx);
    expect(opts.methods.findEvoItem.call(ctx, 'today').kind).toBe('baseline');
    const cur = seriesCtx(2026);
    cur.series = opts.computed.series.call(cur);
    expect(opts.methods.findEvoItem.call(cur, 'today').month).toBe(12);
  });

  it('a click on the Baseline selects As of Today and pins its detail', () => {
    const ctx = { selectAsOf: vi.fn(() => 'p'), pinnedDetail: null, hoverDetail: null, phone: false };
    opts.methods.selectEvo.call(ctx, 'today');
    expect(ctx.selectAsOf).toHaveBeenCalledWith('today');
    expect(ctx.pinnedDetail).toBe('today');
  });

  it('names the band of a Lines hit: the Baseline, or the month of the series', () => {
    const ctx = seriesCtx(2027);
    ctx.series = opts.computed.series.call(ctx);
    ctx.shortDay = opts.methods.shortDay;
    expect(opts.methods.lineBandLabel.call(ctx, { month: 0 })).toBe('Baseline');
    expect(opts.methods.lineBandLabel.call(ctx, { month: 1 })).toBe('Jan');
    expect(opts.methods.lineBandLabel.call(ctx, { month: 12 })).toBe('Dec');
    expect(opts.methods.lineBandSub.call(ctx, { month: 0 })).toBe('Dec 22');
    expect(opts.methods.lineBandSub.call(ctx, { month: 3 })).toBe('');
  });

  it('loads pipeline-upcoming.js as a module before the page script', () => {
    const at = raw.indexOf('src="js/lib/pipeline-upcoming.js?v=1"');
    expect(at).toBeGreaterThan(-1);
    expect(raw.slice(raw.lastIndexOf('<script', at), at)).toContain('type="module"');
    expect(at).toBeLessThan(raw.indexOf('src="js/pages/pipeline-reporting.js'));
  });

  it('draws the Baseline label with its date, the separator in both charts and the Baseline table row, as text', () => {
    expect(page).toContain('c.month === 0');
    expect(page).toContain('{{ c.label }}');
    expect(page).toContain('{{ c.sub }}');
    expect(page).toMatch(/<line v-if="stacked\.separatorX !== null" class="pr-evo-sep"[^>]*aria-hidden="true"/);
    expect(page).toMatch(/<line v-if="lines\.separatorX !== null" class="pr-evo-sep"[^>]*aria-hidden="true"/);
    expect(page).toContain('{{ lineBandLabel(h) }}');
    expect(page).toContain("r.kind === 'baseline'");
    expect(page).not.toContain('v-html');
  });

  it('no longer indexes the series months by the month of a Lines point', () => {
    expect(page).not.toContain('selectEvo(series.months[p.month - 1]');
    expect(page).not.toContain('series.months[i]');
    expect(page).toContain("selectEvo(p.month === 0 ? 'today' : series.months[p.month - 1].snapshotId)");
  });

  it('keeps the months alternating as before (odd months are the alternate ones) and keeps the Baseline label on a phone', () => {
    expect(page).toContain("'is-alt': h.month % 2 === 1");
    expect(css).toContain('.pr-evo-col:not(.is-today):not(.is-baseline):not(.is-selected) .pr-evo-date');
    expect(css).toMatch(/\.pr-evo-sep\s*\{[^}]*var\(--border-light\)/);
    expect(css).toMatch(/\.pr-evo-date\.is-baseline/);
  });
});

describe('pipeline-reporting deal list of an upcoming year', () => {
  const src = readFileSync('js/pages/pipeline-reporting.js', 'utf8').replace(/\r\n/g, '\n');
  const between = /<template v-if="state\.mov !== 'year'">[\s\S]*?<!-- over the year -->/.exec(page)[0];
  const list = /<template v-if="upcomingList">[\s\S]*?<\/template>\s*<div v-else-if="!then"/.exec(between);
  let opts;
  const loadOpts = () => {
    let o = null;
    const app = { component() { return app; }, mount() { return app; } };
    new Function('Vue', 'window', 'document', 'initNav', 'Api', src)({ createApp(x) { o = x; return app; } }, window, document, () => null, {});
    return o;
  };
  const deal = (id, name, stage, fee, extra = {}) => ({ costGridId: id, proposalName: name, clientName: 'Acme', stage, feeEur: fee, currency: 'EUR', feeOriginal: fee, ...extra });
  beforeEach(async () => {
    await import('./pipeline-upcoming.js');
    opts = loadOpts();
  });

  it('draws a table with Deal, Client, Stage and Fee headers and a row header button that opens the drawer', () => {
    expect(list).not.toBeNull();
    const t = list[0];
    expect(t).toMatch(/<table class="pr-ul-table"/);
    for (const h of ['Deal', 'Stage', 'Fee']) expect(t).toContain('scope="col" class="pr-ul-' + h.toLowerCase() + '">' + h + '</th>');
    expect(t).toMatch(/<th v-if="!phone" scope="col" class="pr-ul-client">Client<\/th>/);
    expect(t).toMatch(/<th scope="row" class="pr-ul-deal"><button type="button" class="pr-ul-open"[^>]*@click="openDeal\(r\.costGridId, \$event\)">\{\{ r\.name \}\}<\/button><\/th>/);
    expect(t).toContain(':title="phone ? r.name + \' · \' + r.clientName : r.name"');
    expect(t).toContain(':title="r.title"');
    expect(t).toContain('{{ r.feeText }}');
    expect(t).toMatch(/<span class="pr-stagepill" :class="stageClass\(r\.stage\)">\{\{ r\.stage \}\}<\/span>/);
  });

  it('aligns the Total amount label with the deal names on a phone', () => {
    const m = /@media \(max-width: 767\.98px\) \{([^}]*\{[^}]*\}\s*)+\}/.exec(css.slice(css.indexOf('.pr-ul-table .pr-ul-total')));
    expect(m).not.toBeNull();
    expect(m[0]).toMatch(/\.pr-ul-deal \{[^}]*padding-left: 16px/);
    expect(m[0]).toMatch(/\.pr-ul-total \{[^}]*padding-left: 16px/);
  });

  it('shows the Total amount row, the Weighted row only in Weighted, and the empty sentence, all as text', () => {
    const t = list[0];
    expect(t).toContain('Total amount');
    expect(t).toContain('{{ upcomingList.totalText }}');
    expect(t).toMatch(/v-if="upcomingList\.weightedText[^"]*"[^>]*>[\s\S]*?Weighted[\s\S]*?\{\{ upcomingList\.weightedText \}\}/);
    expect(t).toContain('No deals in {{ state.year }} yet.');
    expect(t).not.toContain('v-html');
  });

  it('replaces the movement rows and the reconciliation, and hides Compare with', () => {
    expect(between).toContain('<div v-else-if="!then" class="pr-movements-empty">');
    expect(page).toMatch(/<span v-if="!upcoming" class="pr-compare-label"/);
    expect(page).toMatch(/<div v-if="!upcoming" class="pr-menu pr-menu-compare">/);
  });

  it('styles its columns under the table class, on tokens', () => {
    for (const c of ['deal', 'client', 'stage', 'fee']) expect(css).toMatch(new RegExp('\\.pr-ul-table \\.pr-ul-' + c + '\\b'));
    expect(css).toMatch(/\.pr-ul-table \.pr-ul-fee\s*\{[^}]*text-align: right/);
    expect(css).toMatch(/\.pr-ul-table \.pr-ul-fee\s*\{[^}]*tabular-nums/);
    expect(css).not.toMatch(/\.pr-ul-table (th|td)\s*,\s*(th|td)/);
  });

  it('upcomingList is null for a started year and built from the deals of As of, with the weighted amount only in Weighted', () => {
    const ctx = (over) => ({
      upcoming: true, nowDeals: { deals: [deal('a', 'Alpha', 'SIP', 100), deal('b', 'Beta', 'Committed', 50)] },
      now: { weighted: 80 }, state: { reading: 'total' }, currencies: [], ...over,
    });
    expect(opts.computed.upcomingList.call(ctx({ upcoming: false }))).toBeNull();
    const total = opts.computed.upcomingList.call(ctx());
    expect(total.rows.map(r => r.name)).toEqual(['Beta', 'Alpha']);
    expect(total.weightedText).toBeNull();
    expect(opts.computed.upcomingList.call(ctx({ state: { reading: 'weighted' } })).weightedText).not.toBeNull();
  });

  it('an As of snapshot with no deal of the year gives an empty list', () => {
    const l = opts.computed.upcomingList.call({ upcoming: true, nowDeals: { deals: [] }, now: { weighted: 0 }, state: { reading: 'total' }, currencies: [] });
    expect(l.rows).toEqual([]);
  });

  describe('load of an upcoming year', () => {
    const reading = (asOf) => ({ asOf, weighted: 10, weights: { sip: 10, expected: 30, anticipated: 60, committed: 100 }, stages: {} });
    const run = async (year) => {
      const st = { year, asOf: 'today', compare: 's1', reading: 'total', tab: 'overview', mov: 'between' };
      const saved = window.resolveReportingState;
      const savedYear = window.resolvePipelineYear;
      window.resolveReportingState = () => st;
      window.resolvePipelineYear = () => year;
      window.readStoredPipelineYear = () => null;
      const ctx = {
        _counter: { next: () => 1, isLatest: () => true }, _clientsCounter: { next: () => 1, isLatest: () => true }, _phasingCounter: { next: () => 1, isLatest: () => true }, years: [{ year, id: 'y' }], currencies: [{ code: 'EUR' }], snapshots: [], targets: {}, currentYear: 2026,
        getSnapshots: async () => ({ snapshots: [], failedMonthEnd: null }), getTargets: async () => [],
        getReading: async (y, a) => ({ reading: reading(a === 'today' ? '2026-12-22' : '2026-11-30'), deals: { deals: [deal('a', 'Alpha', 'SIP', 1)] } }),
        syncUrl() {}, loadYearGrid() {}, closePotDetails() {}, todayIso: null, expanded: {},
        get upcoming() { return window.isUpcomingYear(this.state.year, this.todayIso); },
      };
      try { await opts.methods.load.call(ctx, { year, asOf: null, compare: 's1' }); } finally {
        window.resolveReportingState = saved; window.resolvePipelineYear = savedYear;
      }
      ctx.state = st;
      return ctx;
    };
    it('drops the Compare reading, so there is no vs on the tiles, and keeps the compare state', async () => {
      const up = await run(2027);
      expect(up.then).toBeNull();
      expect(up.thenDeals).toBeNull();
      expect(up.state.compare).toBe('s1');
      const cur = await run(2026);
      expect(cur.then).not.toBeNull();
      expect(cur.thenDeals).not.toBeNull();
    });
  });

  it('keeps the movement rows and the reconciliation of a started year as they were', () => {
    expect(between).toContain('class="pr-mv-cols pr-lbl"');
    expect(between).toContain('class="pr-recon"');
    expect(between).toContain('v-for="row in movements.rows"');
  });
});

describe('pipeline-reporting.html Evolution column detail source', () => {
  const src = readFileSync('js/pages/pipeline-reporting.js', 'utf8');

  it('has one tooltip popover with a stable id, inside the Evolution card, bound as text', () => {
    const card = page.slice(page.indexOf('ref="evoCard"'), page.indexOf('<!-- movements -->'));
    expect(card).toMatch(/id="pr-evo-pop"[^>]*role="tooltip"|role="tooltip"[^>]*id="pr-evo-pop"/);
    expect(card).toContain('v-if="hoverModel && !phone"');
    expect(card).toContain('{{ hoverModel.title }}');
    expect(card).toContain('{{ r.amountText }}');
    expect(page).not.toContain('v-html');
  });

  it('points aria-describedby of each chart shape at the popover only while it is shown', () => {
    expect(page).toContain(':aria-describedby="describedBy(c.id)"');
    expect(page).toContain(':aria-describedby="describedBy(h.id)"');
    expect(page).toMatch(/@mouseenter="showHover\(c\.id, \$event\)"/);
    expect(page).toMatch(/@focus="showHover\(c\.id, \$event\)"/);
    expect(page).toMatch(/@blur="hideHover"/);
    expect(page).toMatch(/@mouseleave="hideHover"/);
  });

  it('puts the pinned detail between the Evolution card and Movements as a named region with a close button', () => {
    const at = page.indexOf('id="pr-evo-detail"');
    expect(at).toBeGreaterThan(page.indexOf('ref="evoCard"'));
    expect(at).toBeLessThan(page.indexOf('<!-- movements -->'));
    const block = page.slice(at - 200, page.indexOf('<!-- movements -->'));
    expect(block).toContain(":role=\"phone ? 'dialog' : 'region'\"");
    expect(block).toContain(":aria-label=\"detailModel.title + ' detail'\"");
    expect(block).toContain(':aria-modal="phone ? \'true\' : null"');
    expect(block).toContain('{{ detailModel.title }}');
    expect(block).toContain('ref="detailClose"');
    expect(block).toContain('@click="closeDetail"');
    expect(block).toContain('class="pr-sheet-scrim"');
  });

  it('every shape that selects carries its id, so the focus can come back to it', () => {
    expect((page.match(/:data-evo-id="/g) || []).length).toBeGreaterThanOrEqual(5);
  });

  it('decides the phone layout once, from the 768px media query, and clears the pinned detail on any other As of change', () => {
    expect(src).toContain("PHONE_QUERY = '(max-width: 767.98px)'");
    expect(src).toContain('matchMedia(PHONE_QUERY)');
    expect(css).toContain('@media (max-width: 767.98px)');
    expect(src).toMatch(/selectAsOf\(asOf\) \{\s*this\.closeMenu\(true\);\s*this\.pinnedDetail = null;/);
  });

  it('styles the popover, region and sheet on tokens and locks the page scroll under the sheet', () => {
    expect(css).toContain('.pr-evo-pop');
    expect(css).toContain('.pr-evo-detail');
    expect(css).toContain('.pr-sheet-scrim');
    expect(css).toContain('body.pr-sheet-open');
    expect(css).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
  });
});

describe('pipeline-reporting Evolution column detail behaviour', () => {
  const src = readFileSync('js/pages/pipeline-reporting.js', 'utf8');
  let opts;
  const loadOpts = () => {
    let o = null;
    const app = { component() { return app; }, mount() { return app; } };
    new Function('Vue', 'window', 'document', 'initNav', 'Api', src)({ createApp(x) { o = x; return app; } }, window, document, () => null, {});
    return o;
  };
  function instance(extra = {}) {
    const ctx = { hoverDetail: null, pinnedDetail: null, phone: false, potDrawer: { open: false, potId: null }, drawer: { open: false }, $refs: {}, $nextTick: (f) => f() };
    for (const [k, f] of Object.entries(opts.methods)) ctx[k] = f.bind(ctx);
    return Object.assign(ctx, extra);   // the test's own stubs replace the page's methods
  }
  const rect = (left, top, width, height) => ({ left, top, width, height, right: left + width, bottom: top + height });
  beforeEach(async () => { await import('./pipeline-evolution-series.js'); opts = loadOpts(); });

  it('shows a popover for a shape, never takes the focus, and describes only the shown shape', () => {
    const shape = { getBoundingClientRect: () => rect(300, 120, 40, 200), focus: vi.fn() };
    const card = { getBoundingClientRect: () => rect(100, 100, 800, 400) };
    const ctx = instance({ $refs: { evoCard: card } });
    ctx.showHover('snap-1', { currentTarget: shape });
    expect(ctx.hoverDetail.id).toBe('snap-1');
    expect(shape.focus).not.toHaveBeenCalled();
    expect(ctx.describedBy('snap-1')).toBe('pr-evo-pop');
    expect(ctx.describedBy('snap-2')).toBeNull();
    ctx.hideHover();
    expect(ctx.hoverDetail).toBeNull();
    expect(ctx.describedBy('snap-1')).toBeNull();
  });

  it('keeps the popover inside the card edges at both ends', () => {
    const card = { getBoundingClientRect: () => rect(100, 100, 800, 400) };
    const at = (left) => {
      const ctx = instance({ $refs: { evoCard: card } });
      ctx.showHover('a', { currentTarget: { getBoundingClientRect: () => rect(left, 120, 30, 200) } });
      return ctx.hoverDetail;
    };
    const first = at(100);
    expect(first.left).toBeGreaterThanOrEqual(8);
    const last = at(870);
    expect(last.left + 240).toBeLessThanOrEqual(800 - 8);
    expect(first.top).toBeGreaterThanOrEqual(8);
  });

  it('clamps the popover again by its measured height once it is shown', () => {
    const card = { getBoundingClientRect: () => rect(100, 100, 800, 400) };
    const pop = document.createElement('div');
    pop.id = 'pr-evo-pop';
    Object.defineProperty(pop, 'offsetHeight', { value: 300 });
    document.body.appendChild(pop);
    try {
      const ctx = instance({ $refs: { evoCard: card } });
      ctx.showHover('a', { currentTarget: { getBoundingClientRect: () => rect(300, 300, 30, 100) } });
      expect(ctx.hoverDetail.top).toBeLessThanOrEqual(400 - 300 - 8);   // card height - measured - margin
      expect(ctx.hoverDetail.top).toBeGreaterThanOrEqual(8);
    } finally { pop.remove(); }
  });

  it('keeps the estimate when the popover has no height to measure', () => {
    const card = { getBoundingClientRect: () => rect(100, 100, 800, 400) };
    const ctx = instance({ $refs: { evoCard: card } });
    ctx.showHover('a', { currentTarget: { getBoundingClientRect: () => rect(300, 120, 30, 200) } });
    expect(ctx.hoverDetail.top).toBe(48);
  });

  it('shows no popover on a phone or for a month without a snapshot', () => {
    const card = { getBoundingClientRect: () => rect(0, 0, 400, 400) };
    const shape = { getBoundingClientRect: () => rect(10, 10, 20, 100) };
    const phone = instance({ phone: true, $refs: { evoCard: card } });
    phone.showHover('a', { currentTarget: shape });
    expect(phone.hoverDetail).toBeNull();
    const ctx = instance({ $refs: { evoCard: card } });
    ctx.showHover(null, { currentTarget: shape });
    expect(ctx.hoverDetail).toBeNull();
  });

  it('Esc hides the popover; it closes a sheet only on a phone', () => {
    const ctx = instance({ hoverDetail: { id: 'a', left: 0, top: 0 }, pinnedDetail: 'a' });
    const e = { key: 'Escape', preventDefault: vi.fn() };
    ctx.onEscape(e);
    expect(ctx.hoverDetail).toBeNull();
    expect(ctx.pinnedDetail).toBe('a');
    ctx.phone = true;
    ctx.onEscape(e);
    expect(ctx.pinnedDetail).toBeNull();
  });

  it('the document Esc handler closes an open POT drawer or Deal history drawer even with the focus outside it', () => {
    const origin = document.createElement('button');
    document.body.appendChild(origin);
    const pot = instance({ potDrawer: { open: true, potId: 'p1' }, _potOrigin: origin });
    const e = { key: 'Escape', preventDefault: vi.fn() };
    pot.onEscape(e);
    expect(pot.potDrawer.open).toBe(false);
    expect(e.preventDefault).toHaveBeenCalled();
    expect(document.activeElement).toBe(origin);
    const deal = instance({ drawer: { open: true, loading: false, error: '', costGridId: 'x', answer: null }, _dealToken: 0 });
    deal.onEscape({ key: 'Escape', preventDefault: vi.fn() });
    expect(deal.drawer.open).toBe(false);
  });

  it('closeDetail clears the pin and returns the focus to the shape that opened it', () => {
    document.body.innerHTML = '<div id="root"><g tabindex="0" data-evo-id="snap-1"></g></div>';
    const shape = document.querySelector('[data-evo-id="snap-1"]');
    const ctx = instance({ pinnedDetail: 'snap-1', $el: document.getElementById('root') });
    ctx.closeDetail();
    expect(ctx.pinnedDetail).toBeNull();
    expect(document.activeElement).toBe(shape);
  });

  it('selectEvo on a phone puts the focus on the sheet close button once loaded', async () => {
    const close = { focus: vi.fn() };
    const ctx = instance({ phone: true, selectAsOf: vi.fn(() => Promise.resolve()), $refs: { detailClose: close }, hoverDetail: { id: 'x' } });
    await ctx.selectEvo('snap-1');
    expect(ctx.pinnedDetail).toBe('snap-1');
    expect(ctx.hoverDetail).toBeNull();
    expect(close.focus).toHaveBeenCalled();
  });

  it('any As of change not made by selectEvo, and a year change, clears the pinned detail', () => {
    const ctx = instance({ pinnedDetail: 'snap-1', state: { asOf: 'today', year: 2026, evo: {} }, statusMessage: '', retryMessage: '', closeMenu: vi.fn(), load: vi.fn(), currentUrl: () => ({}) });
    ctx.selectAsOf('snap-2');
    expect(ctx.pinnedDetail).toBeNull();
    ctx.pinnedDetail = 'snap-1';
    ctx.selectYear(2025);
    expect(ctx.pinnedDetail).toBeNull();
  });

  it('names the region "<title> detail" through its aria-label binding', () => {
    expect(page).toContain(":aria-label=\"detailModel.title + ' detail'\"");
    expect(page).not.toContain('aria-labelledby="pr-evo-detail-title"');
  });

  it('the sheetOpen watcher sets the body class on open and removes it on close', () => {
    document.body.className = '';
    opts.watch.sheetOpen(true);
    expect(document.body.classList.contains('pr-sheet-open')).toBe(true);
    opts.watch.sheetOpen(false);
    expect(document.body.classList.contains('pr-sheet-open')).toBe(false);
    // closeDetail and an As of change both end with sheetOpen false: the pin is null
    const ctx = instance({ pinnedDetail: 'a', phone: true });
    ctx.closeDetail();
    expect(opts.computed.sheetOpen.call({ phone: true, pinnedDetail: ctx.pinnedDetail, detailModel: { title: 't' } })).toBe(false);
  });

  it('drops a pinned item that is no longer drawn, but not while loading', () => {
    const ctx = { pinnedDetail: 'or-1', series: { months: [] }, loading: false };
    opts.watch.detailModel.call(ctx, null);
    expect(ctx.pinnedDetail).toBeNull();
    const loading = { pinnedDetail: 'or-1', series: null, loading: true };
    opts.watch.detailModel.call(loading, null);
    expect(loading.pinnedDetail).toBe('or-1');
  });

  it('keeps Tab on the close button while the sheet is open', () => {
    const ctx = instance({ phone: true });
    const e = { key: 'Tab', shiftKey: false, preventDefault: vi.fn() };
    ctx.onSheetKeydown(e);
    expect(e.preventDefault).toHaveBeenCalled();
  });

  it('the detail text comes from columnDetail and a label with markup stays a plain string', () => {
    const label = '<img src=x onerror=1>';
    const item = { asOf: '2026-05-10', label, stages: [], total: 0, target: null, weights: null };
    const model = window.columnDetail(item, { reading: 'total', mix: false, currencies: [] });
    expect(model.title).toContain(label);
    const ctx = {
      hoverDetail: { id: 'or-1' }, pinnedDetail: 'or-1', state: { reading: 'total', evo: { mix: false } }, currencies: [],
      series: { months: [{ snapshotId: null, onRequest: [{ id: 'or-1', ...item }] }] },
    };
    ctx.findEvoItem = opts.methods.findEvoItem.bind(ctx);
    expect(opts.computed.hoverModel.call(ctx).title).toContain(label);
    expect(opts.computed.detailModel.call(ctx).title).toContain(label);
  });
});

// Behaviour: the page script is run with a stub of Vue.createApp that hands back its options, so the
// computed properties and methods can be called on a minimal instance without a CDN build of Vue.
describe('pipeline-reporting page script behaviour', () => {
  const src = readFileSync('js/pages/pipeline-reporting.js', 'utf8');
  const apiStub = {};   // a test sets apiStub.pipelineReporting before calling a method that reads it
  function options() {
    let opts = null;
    const app = { component() { return app; }, mount() { return app; } };
    new Function('Vue', 'window', 'document', 'initNav', 'Api', src)({ createApp(o) { opts = o; return app; } }, window, document, () => null, apiStub);
    return opts;
  }
  const opts = options();

  describe('failed month-end banner text', () => {
    it('cuts a 200 character error to at most 160 and leaves the whole text for the title', () => {
      const error = 'x'.repeat(200);
      const ctx = { failedMonthEnd: { error } };
      const text = opts.computed.failedErrorText.call(ctx);
      expect(text.length).toBeLessThanOrEqual(160);
      expect(text.length).toBeGreaterThan(100);
      expect(ctx.failedMonthEnd.error).toHaveLength(200);
      expect(page).toContain(':title="failedMonthEnd.error"');
    });

    it('leaves a short error alone', () => {
      expect(opts.computed.failedErrorText.call({ failedMonthEnd: { error: 'boom' } })).toBe('boom');
      expect(opts.computed.failedErrorText.call({ failedMonthEnd: null })).toBe('');
    });

    it('keeps markup in the error as text: the binding is a {{ }} interpolation, which sets textContent', () => {
      const error = '<img src=x onerror=alert(1)>';
      const text = opts.computed.failedErrorText.call({ failedMonthEnd: { error } });
      expect(text).toBe(error);
      expect(page).toContain('{{ failedErrorText }}');
      const span = document.createElement('span');
      span.textContent = text;   // what Vue's text interpolation does
      expect(span.querySelector('img')).toBeNull();
      expect(span.children).toHaveLength(0);
      expect(span.textContent).toBe(error);
    });
  });

  describe('retry and the caches', () => {
    it('retry loads the current selection, so the tab chosen after the failure is kept', async () => {
      const load = vi.fn();
      const ctx = { ready: true, _lastUrl: { year: 2026, tab: null }, state: { year: 2026, asOf: 'today', compare: null, reading: 'total', tab: 'snapshots' }, load };
      ctx.currentUrl = opts.methods.currentUrl.bind(ctx);
      await opts.methods.retry.call(ctx);
      expect(load).toHaveBeenCalledWith(expect.objectContaining({ year: 2026, tab: 'snapshots' }));
    });

    it('retry of a failed first load asks for the deep link again', async () => {
      const load = vi.fn();
      const ctx = { ready: false, _lastUrl: { year: 2025, tab: 'snapshots' }, state: { year: 2026, asOf: 'today', compare: null, reading: 'total', tab: 'overview' }, load };
      ctx.currentUrl = opts.methods.currentUrl.bind(ctx);
      await opts.methods.retry.call(ctx);
      expect(load).toHaveBeenCalledWith({ year: 2025, tab: 'snapshots' });
    });

    it('a tab picked while the first load has failed is kept by Retry', async () => {
      const load = vi.fn();
      const ctx = { ready: false, _lastUrl: { year: 2025, tab: null }, state: { year: 2025, asOf: 'today', compare: null, reading: 'total', tab: 'overview' }, load, syncUrl() {} };
      ctx.currentUrl = opts.methods.currentUrl.bind(ctx);
      opts.methods.selectTab.call(ctx, 'snapshots');
      await opts.methods.retry.call(ctx);
      expect(load).toHaveBeenCalledWith({ year: 2025, tab: 'snapshots' });
    });

    it('invalidateAfterWrite drops the cached target histories, and so does an explicit year change', async () => {
      const ctx = {
        _snapshotCache: new Map(), _readingCache: new Map(), _historyCache: new Map(), _yearGrids: new Map(), targets: { 2026: [{ x: 1 }] },
        state: { year: 2026, asOf: 'today', compare: null, reading: 'total', tab: 'overview' },
        closeMenu() {}, closePotDetails() {}, load: vi.fn(), statusMessage: '', retryMessage: '', snapshots: [], failedMonthEnd: null,
      };
      ctx.currentUrl = opts.methods.currentUrl.bind(ctx);
      opts.methods.invalidateAfterWrite.call(ctx);
      expect(ctx.targets).toEqual({});
      ctx.targets = { 2026: [{ x: 1 }], 2027: [] };
      window.storePipelineYear = vi.fn();
      await opts.methods.selectYear.call(ctx, 2027);
      expect(ctx.targets).toEqual({});
      expect(ctx.load).toHaveBeenCalled();
    });

    it('observes the chart card with a ResizeObserver and disconnects it on unmount, with no resize handler of the chart', () => {
      expect(src).toContain('new ResizeObserver(');
      expect(src).toContain('this._chartObserver.disconnect()');
      expect(src).not.toMatch(/addEventListener\('resize', this\._(onResize|chart)/);
      expect(page).toContain('ref="evoCard"');
    });
  });

  describe('onTabKeydown', () => {
    const tablistHtml = /<div class="pr-tabs"[\s\S]*?<\/div>/.exec(page)[0];
    let list; let tabs;
    const press = (key) => {
      const e = { key, currentTarget: list, defaultPrevented: false, preventDefault() { this.defaultPrevented = true; } };
      opts.methods.onTabKeydown.call({}, e);
      return e;
    };
    const names = () => tabs.map(t => t.id.replace('pr-tab-', ''));
    beforeEach(() => {
      document.body.innerHTML = '<div id="host">' + tablistHtml + '</div>';
      list = document.querySelector('.pr-tabs');
      tabs = [...list.querySelectorAll('[role="tab"]')];
    });

    it('has the four tabs in order', () => {
      expect(names()).toEqual(['overview', 'clients', 'phasing', 'snapshots']);
    });

    it('ArrowRight wraps from the last tab to the first', () => {
      tabs[3].focus();
      const e = press('ArrowRight');
      expect(document.activeElement).toBe(tabs[0]);
      expect(e.defaultPrevented).toBe(true);
    });

    it('ArrowLeft wraps from the first tab to the last', () => {
      tabs[0].focus();
      press('ArrowLeft');
      expect(document.activeElement).toBe(tabs[3]);
    });

    it('Home and End go to the first and the last', () => {
      tabs[2].focus();
      press('End');
      expect(document.activeElement).toBe(tabs[3]);
      press('Home');
      expect(document.activeElement).toBe(tabs[0]);
    });

    it('reaches the Clients and Phasing tabs with the arrows', () => {
      tabs[0].focus();
      press('ArrowRight');
      expect(document.activeElement).toBe(tabs[1]);
      press('ArrowRight');
      expect(document.activeElement).toBe(tabs[2]);
    });

    it('Enter and Space are not handled by the arrows (the button click activates), and an unknown tab never activates', () => {
      tabs[1].focus();
      for (const key of ['Enter', ' ']) {
        const e = press(key);
        expect(e.defaultPrevented).toBe(false);
        expect(document.activeElement).toBe(tabs[1]);
      }
      const ctx = { state: { tab: 'overview' }, syncUrl: vi.fn() };
      opts.methods.selectTab.call(ctx, 'reports');
      expect(ctx.state.tab).toBe('overview');
      expect(ctx.syncUrl).not.toHaveBeenCalled();
      opts.methods.selectTab.call(ctx, 'snapshots');
      expect(ctx.state.tab).toBe('snapshots');
      expect(ctx.syncUrl).toHaveBeenCalledTimes(1);
    });
  });

  describe('Take snapshot submit', () => {
    function instance(out) {
      const ctx = {
        readOnly: false, controlsDisabled: false, todayIso: '2026-12-21', statusMessage: '',
        snapModal: { open: true, label: 'Board review prep', sending: false, error: '', unknown: false },
        reloadAfterWrite: vi.fn(async () => {}),
        closeSnapshotModal: vi.fn(),
      };
      window.apiSave = vi.fn(async () => out);
      window.formatDayText = (iso) => 'D:' + iso;
      return ctx;
    }
    const submit = (ctx) => opts.methods.submitSnapshot.call(ctx);

    it('posts the label as written and, on ok, closes, reloads and says so', async () => {
      const ctx = instance({ kind: 'ok', data: { asOf: '2026-12-21' } });
      await submit(ctx);
      expect(window.apiSave).toHaveBeenCalledWith('POST', '/pipeline-snapshots', { label: 'Board review prep' });
      expect(ctx.closeSnapshotModal).toHaveBeenCalled();
      expect(ctx.reloadAfterWrite).toHaveBeenCalled();
      expect(ctx.statusMessage).toBe('Snapshot of D:2026-12-21 taken.');
    });

    it('sends no second POST while one is in flight', async () => {
      const ctx = instance({ kind: 'ok', data: {} });
      ctx.snapModal.sending = true;
      await submit(ctx);
      expect(window.apiSave).not.toHaveBeenCalled();
    });

    it('keeps the modal open with the server message on a rule refusal', async () => {
      const ctx = instance({ kind: 'rule', code: 'SNAPSHOT_RULE', message: 'Label is too long' });
      await submit(ctx);
      expect(ctx.snapModal.error).toBe('Label is too long');
      expect(ctx.snapModal.sending).toBe(false);
      expect(ctx.closeSnapshotModal).not.toHaveBeenCalled();
    });

    it('explains a 429, offers Reload on an unknown outcome and shows another error as it is', async () => {
      let ctx = instance({ kind: 'error', status: 429, message: 'x', data: { code: 'SNAPSHOT_RATE' } });
      await submit(ctx);
      expect(ctx.snapModal.error).toBe('You have taken several snapshots in a short time. Try again in a few minutes.');
      ctx = instance({ kind: 'unknown', message: 'The server answer was lost' });
      await submit(ctx);
      expect(ctx.snapModal.unknown).toBe(true);
      expect(ctx.snapModal.error).toBe('The server answer was lost');
      ctx = instance({ kind: 'error', status: 500, message: 'Boom', data: null });
      await submit(ctx);
      expect(ctx.snapModal.error).toBe('Boom');
      expect(ctx.snapModal.unknown).toBe(false);
    });
  });
});

describe('pipeline-reporting.html deal history drawer source', () => {
  const script = readFileSync('js/pages/pipeline-reporting.js', 'utf8').replace(/\r\n/g, '\n');

  it('is a modal dialog labelled by the deal name', () => {
    const dlg = /<(?:aside|div)[^>]*class="pr-drawer"[^>]*>/.exec(page);
    expect(dlg).not.toBeNull();
    expect(dlg[0]).toContain('role="dialog"');
    expect(dlg[0]).toContain('aria-modal="true"');
    expect(dlg[0]).toContain('aria-labelledby="pr-drawer-title"');
    expect(dlg[0]).toContain('@keydown="onDrawerKeydown"');
    expect(page).toMatch(/id="pr-drawer-title"[^>]*>\{\{ dealModel\.header\.name \}\}/);
    expect(page).toMatch(/class="pr-drawer-scrim"[^>]*@(?:mousedown|click)(?:\.self)?="closeDeal"/);
  });

  it('opens the cost grid in a new tab, only when there is a href', () => {
    const a = /<a [^>]*>[^<]*Open cost grid[^<]*<\/a>/.exec(page);
    expect(a).not.toBeNull();
    expect(a[0]).toContain('target="_blank"');
    expect(a[0]).toContain('rel="noopener"');
    expect(a[0]).toContain(':href="dealModel.costGridHref"');
    expect(a[0]).toContain('v-if="dealModel.costGridHref"');
  });

  it('draws the fee line on a 520x110 box with the empty-history sentence, and the phone back arrow', () => {
    expect(page).toMatch(/<svg[^>]*viewBox="0 0 520 110"/);
    expect(page).toContain('Not enough history for a line yet.');
    expect(page).toContain('Deal history · Pipeline {{ state.year }}');
    expect(page).toMatch(/class="pr-drawer-back"[^>]*>[\s\S]*?Movements/);
    expect(page).toContain('Snapshots and stage changes');
    // the "Not in the pipeline" tile text comes from the model (pipeline-deal-history.js), bound as text
    expect(page).toContain('{{ dealModel.tiles.stageText }}');
  });

  it('shows the loading skeleton and an error banner with Retry inside the drawer', () => {
    expect(page).toMatch(/class="pr-drawer-body"[\s\S]*?aria-busy="true"/);
    expect(page).toMatch(/class="pr-banner is-danger"[^>]*role="alert"[\s\S]*?@click="retryDeal"/);
  });

  it('loads the history module and binds every name and label as text', () => {
    expect(page).toMatch(/<script type="module" src="js\/lib\/pipeline-deal-history\.js\?v=4">/);
    expect(script).toContain('window.buildDealHistory(');
    expect(script).toContain('Api.pipelineReporting.dealHistory(');
    expect(script).not.toMatch(/innerHTML/);
    expect(page).not.toContain('v-html');
  });

  it('shows the weighted amount only through the model titles and keeps the drawer CSS on tokens', () => {
    const drawer = page.slice(page.indexOf('class="pr-drawer-scrim"'));
    const markup = drawer.slice(0, drawer.indexOf('<!-- /drawer -->'));
    // the "weighted · real" text comes from the model (buildDealHistory with weighted), never written in the markup
    expect(markup).not.toMatch(/weighted/i);
    expect(markup).toContain(':title="dealModel.tiles.feeTitle"');
    expect(markup).toContain(':title="it.feeTitle"');
    expect(css).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
    for (const c of ['.pr-drawer', '.pr-drawer-scrim', '.pr-dh-line', '.pr-dh-item']) expect(css, c).toContain(c);
    expect(css).not.toMatch(/(?:fill|stroke)\s*[:=]\s*"?#/);
  });
});

describe('pipeline-reporting deal history drawer behaviour', () => {
  const src = readFileSync('js/pages/pipeline-reporting.js', 'utf8');
  const apiStub = {};
  let opts;
  const loadOpts = () => {
    let o = null;
    const app = { component() { return app; }, mount() { return app; } };
    new Function('Vue', 'window', 'document', 'initNav', 'Api', src)({ createApp(x) { o = x; return app; } }, window, document, () => null, apiStub);
    return o;
  };
  // a minimal instance whose methods are the page's own, bound to it
  function instance(extra = {}) {
    const ctx = {
      drawer: { open: false, loading: false, error: '', costGridId: null, answer: null }, potDrawer: { open: false, potId: null }, 
      _historyCache: new Map(), _dealToken: 0, $refs: {}, $nextTick: (f) => f(),
      ...extra,
    };
    for (const [k, f] of Object.entries(opts.methods)) ctx[k] = f.bind(ctx);
    return ctx;
  }
  const answer = (name) => ({ costGridId: 'cg-1', proposalName: name, events: [] });
  beforeEach(() => { opts = loadOpts(); apiStub.pipelineReporting = { dealHistory: vi.fn(async () => answer('AURORA')) }; });

  it('opens, loads once and serves the second open from the cache', async () => {
    const ctx = instance();
    const btn = document.createElement('button');
    await ctx.openDeal('cg-1', { currentTarget: btn });
    expect(ctx.drawer.open).toBe(true);
    expect(ctx.drawer.loading).toBe(false);
    expect(ctx.drawer.answer.proposalName).toBe('AURORA');
    expect(ctx._drawerOrigin).toBe(btn);
    ctx.closeDeal();
    await ctx.openDeal('cg-1', { currentTarget: btn });
    expect(apiStub.pipelineReporting.dealHistory).toHaveBeenCalledTimes(1);
  });

  it('shows the error in the drawer, does not cache it, and Retry asks again', async () => {
    apiStub.pipelineReporting.dealHistory = vi.fn()
      .mockRejectedValueOnce(Object.assign(new Error('Deal not found'), { status: 404 }))
      .mockResolvedValueOnce(answer('AURORA'));
    const ctx = instance();
    await ctx.openDeal('cg-1', { currentTarget: document.createElement('button') });
    expect(ctx.drawer.open).toBe(true);
    expect(ctx.drawer.error).toBe('Deal not found');
    expect(ctx.drawer.answer).toBeNull();
    await ctx.retryDeal();
    expect(ctx.drawer.error).toBe('');
    expect(ctx.drawer.answer.proposalName).toBe('AURORA');
    expect(apiStub.pipelineReporting.dealHistory).toHaveBeenCalledTimes(2);
  });

  it('ignores a slow answer for a deal that was replaced or closed', async () => {
    let release;
    apiStub.pipelineReporting.dealHistory = vi.fn(() => new Promise(r => { release = () => r(answer('SLOW')); }));
    const ctx = instance();
    const p = ctx.openDeal('cg-1', { currentTarget: document.createElement('button') });
    ctx.closeDeal();
    release();
    await p;
    expect(ctx.drawer.open).toBe(false);
    expect(ctx.drawer.answer).toBeNull();
  });

  it('Esc closes and returns the focus to the deal name button; Tab stays inside', async () => {
    document.body.innerHTML = '<button id="origin">AURORA</button><div id="dlg"><button id="a">x</button><a id="b" href="#x">l</a></div>';
    const origin = document.getElementById('origin');
    const ctx = instance();
    await ctx.openDeal('cg-1', { currentTarget: origin });
    const dlg = document.getElementById('dlg');
    const press = (key, shiftKey = false) => {
      const e = { key, shiftKey, currentTarget: dlg, preventDefault: vi.fn(), stopPropagation: vi.fn() };
      ctx.onDrawerKeydown(e);
      return e;
    };
    document.getElementById('b').focus();
    expect(press('Tab').preventDefault).toHaveBeenCalled();
    expect(document.activeElement.id).toBe('a');
    expect(press('Tab', true).preventDefault).toHaveBeenCalled();
    expect(document.activeElement.id).toBe('b');
    const esc = press('Escape');
    expect(esc.preventDefault).toHaveBeenCalled();
    expect(ctx.drawer.open).toBe(false);
    expect(document.activeElement).toBe(origin);
  });
});

describe('pipeline-reporting.html Movements over the year source', () => {
  const script = readFileSync('js/pages/pipeline-reporting.js', 'utf8').replace(/\r\n/g, '\n');
  const raw = rawReadFileSync('pipeline-reporting.html', 'utf8');
  const card = page.slice(page.indexOf('aria-label="Movements"'), page.indexOf('<!-- /movements -->'));
  const gridAt = card.indexOf('class="pr-yg"');
  const grid = card.slice(card.indexOf('<!-- over the year -->'));
  const tag = (re, src = card) => { const m = re.exec(src); expect(m, String(re)).not.toBeNull(); return m[0]; };

  it('loads the grid model as a module before the page script', () => {
    const at = raw.indexOf('src="js/lib/pipeline-year-grid.js?v=2"');
    expect(at).toBeGreaterThan(-1);
    expect(raw.slice(raw.lastIndexOf('<script', at), at)).toContain('type="module"');
    expect(at).toBeLessThan(raw.indexOf('src="js/pages/pipeline-reporting.js'));
  });

  it('has an aria-pressed Between dates | Over the year group in the card head', () => {
    const head = card.slice(0, card.indexOf('pr-movements-empty'));
    const group = tag(/<div[^>]*class="md-seg[^"]*"[^>]*>[\s\S]*?<\/div>/, head);
    expect(group).toContain('role="group"');
    expect(group).toContain('aria-label="Movements view"');
    expect(group.match(/:aria-pressed="/g)).toHaveLength(2);
    expect(group).toContain(">Between dates<");
    expect(group).toContain(">Over the year<");
    expect(group).toContain("setMovView('between')");
    expect(group).toContain("setMovView('year')");
  });

  it('keeps the Between dates body as it was, shown unless Over the year is chosen', () => {
    expect(card).toContain('v-for="row in movements.rows"');
    expect(card).toContain('movements.total');
    expect(card).toMatch(/<template v-if="state\.mov !== 'year'">/);
    expect(card).toContain('{{ movementsEmptyText }}');
  });

  it('shows an error banner with Retry and a skeleton while the grid loads', () => {
    expect(grid).toMatch(/class="pr-banner is-danger[^"]*"[^>]*role="alert"|role="alert"[^>]*class="pr-banner is-danger/);
    expect(grid).toContain('@click="retryYearGrid"');
    expect(grid).toMatch(/aria-busy="true"/);
  });

  it('draws a table with column headers, the Today label and a scrolling container', () => {
    expect(gridAt).toBeGreaterThan(-1);
    expect(grid).toMatch(/<div[^>]*class="pr-yg-scroll">\s*<table/);
    for (const t of ['Deal', 'Client']) expect(grid, t).toMatch(new RegExp('<th[^>]*scope="col"[^>]*>' + t + '</th>'));
    expect(grid).toMatch(/<th[^>]*scope="col"[^>]*class="pr-yg-fee">\{\{ gridWeights \? 'Weighted fee' : 'Fee' \}\}<\/th>/);
    const month = tag(/<th[^>]*v-for="m in gridModel\.months"[^>]*>/, grid);
    expect(month).toContain('scope="col"');
    expect(month).toMatch(/is-today.*m\.isToday|m\.isToday.*is-today/);
    expect(grid).toContain('{{ m.label }}');
  });

  it('gives each row a row header with a button that opens the drawer, and makes the row clickable', () => {
    const tr = tag(/<tr[^>]*v-for="r in gridModel\.rows"[^>]*>/, grid);
    expect(tr).toContain('@click="openGridRow(r.costGridId, $event)"');
    expect(tr).not.toContain('role=');
    const th = tag(/<th scope="row"[^>]*>[\s\S]*?<\/th>/, grid);
    const btn = tag(/<button[^>]*>/, th);
    expect(btn).toContain('type="button"');
    expect(btn).toContain('@click.stop="openDeal(r.costGridId, $event)"');
    expect(th).toContain('{{ r.name }}');
  });

  it('draws stage pills on the stage classes, a fee changed dot, a dash and a hatched cell, all as text bindings', () => {
    expect(grid).toMatch(/class="pr-yg-pill"[^>]*:class="stageClass\(c\.stage\)"|:class="stageClass\(c\.stage\)"[^>]*class="pr-yg-pill"/);
    expect(grid).toContain("c.kind === 'stage'");
    expect(grid).toContain("c.kind === 'absent'");
    expect(grid).toContain("c.kind === 'before'");
    expect(grid).toContain('Blank: before the deal entered the pipeline');
    expect(grid).toContain('class="pr-yg-hatch"');
    expect(grid).toContain('pr-yg-dot');
    expect(grid).toContain('v-if="c.feeChanged"');
    expect(grid).toContain('{{ c.short }}');
    expect(grid).toContain(':title="c.title"');
    expect(grid).toContain('{{ r.feeShown }}');
    expect(grid).toContain('{{ r.clientName }}');
    expect(page).not.toContain('v-html');
  });

  it('styles the grid on tokens: sticky Deal column, scrolling container, pills, hatch, Today tint', () => {
    expect(css).toMatch(/\.pr-yg-scroll\s*\{[^}]*overflow-x:\s*auto/);
    expect(css).toMatch(/\.pr-yg-deal\s*\{[^}]*position:\s*sticky;[^}]*left:\s*0/);
    for (const s of ['sip', 'expected', 'anticipated', 'committed', 'canceled']) {
      expect(css, s).toMatch(new RegExp('\\.pr-yg-pill\\.is-' + s + '\\s*\\{[^}]*var\\(--pipeline-' + s + '-bg\\)[^}]*var\\(--pipeline-' + s + '-color\\)'));
    }
    expect(css).toMatch(/\.pr-yg-hatch\s*\{[^}]*repeating-linear-gradient\(135deg[^}]*var\(--border/);
    expect(css).toMatch(/color-mix\(in srgb, var\(--brand-magenta\)/);
    expect(css).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
  });

  it('keeps the screen-reader text inside the scrolling container and the Today header tinted over its strip with an AA colour', () => {
    expect(css).toMatch(/\.pr-yg-scroll\s*\{[^}]*position:\s*relative/);
    expect(css).toMatch(/(^|\n)\.pr-yg-controls \.pr-listbox \{[^}]*min-width:\s*240px/);
    expect(css).toMatch(/\.pr-yg-table thead \.pr-yg-month\.is-today\s*\{[^}]*color:\s*var\(--brand-magenta-active\)[^}]*color-mix\(in srgb, var\(--brand-magenta\) 6%, var\(--surface-light\)\)/);
  });

  it('keeps the Deal column padding out of reach of the table-wide cell padding, and has no dead is-left row class', () => {
    expect(css).toMatch(/(^|\n)\.pr-yg-table \.pr-yg-deal \{[^}]*padding-left: 18px/);
    expect(css).toMatch(/@media \(max-width: 767\.98px\) \{[^@]*\.pr-yg-table \.pr-yg-deal \{[^}]*padding-left: 16px/);
    expect(page).not.toContain('is-left');
  });

  it('aligns Fee right and the month cells centre with a selector that beats the table-wide left alignment', () => {
    expect(css).toMatch(/\.pr-yg-table th, \.pr-yg-table td \{[^}]*text-align: left/);
    expect(css).toMatch(/(^|\n)\.pr-yg-table \.pr-yg-fee \{[^}]*text-align: right/);
    expect(css).toMatch(/(^|\n)\.pr-yg-table \.pr-yg-month, \.pr-yg-table \.pr-yg-cell \{[^}]*text-align: center/);
    expect(css).not.toMatch(/(^|\n)\.pr-yg-(fee|month|cell)\b[^{]*\{[^}]*text-align/);
  });

  it('asks for the grid when the view opens, on load with mov=year, and keeps the sort and filter state for the next task', () => {
    expect(script).toContain("if (state.mov === 'year') this.loadYearGrid(state.year)");
    expect(script).toContain("gridSort: 'stage'");
    expect(script).toContain('gridStages: []');
    expect(script).toContain('gridClient: null');
    expect(script).toContain('window.yearGridRows(');
    expect(script).toContain('Api.pipelineReporting.yearGrid(');
  });

  it('has a Sort by menu, Stage checkboxes, a Client menu, the count and Clear filters above the grid', () => {
    const bar = grid.slice(grid.indexOf('pr-yg-controls'), grid.indexOf('class="pr-yg-scroll"'));
    expect(bar).toContain('Sort by');
    expect(bar).toContain("toggleMenu('gsort')");
    expect(bar).toContain('v-for="o in gridSortOptions"');
    expect(bar).toContain('@click="setGridSort(o.key)"');
    expect(bar).toContain('role="group"');
    expect(bar).toContain('v-for="s in gridStageOptions"');
    expect(bar).toContain('type="checkbox"');
    expect(bar).toContain(':checked="gridStageOn(s.key)"');
    expect(bar).toContain('@change="toggleGridStage(s.key)"');
    expect(bar).toContain("toggleMenu('gclient')");
    expect(bar).toContain('All clients');
    expect(bar).toContain('v-for="c in gridModel.clients"');
    expect(bar).toContain('@click="selectGridClient(c.id)"');
    expect(bar).toContain('{{ gridModel.shown }} of {{ gridModel.total }} deals');
    expect(bar).toContain('@click="clearGridFilters"');
    expect(bar).toContain('Clear filters');
    expect(bar).toContain('{{ c.name }}');
  });

  it('says why the grid is empty, and shows the no-snapshot sentence above the grid', () => {
    expect(grid).toContain('{{ gridNoSnapshotText }}');
    expect(grid.indexOf('gridNoSnapshotText')).toBeLessThan(grid.indexOf('class="pr-yg-scroll"'));
    expect(grid).toContain('No deals in {{ state.year }}.');
    expect(grid).toContain('No deals match the filters.');
    expect(grid).toMatch(/v-if="gridModel\.rows\.length"[^>]*class="pr-yg-scroll"|class="pr-yg-scroll"[^>]*v-if="gridModel\.rows\.length"/);
  });

  it('drops Client and Fee from the table on a phone and puts them in the name title, with compact pills', () => {
    expect(grid).toMatch(/<th v-if="!phone" scope="col" class="pr-yg-client">Client<\/th>/);
    expect(grid).toMatch(/<th v-if="!phone" scope="col" class="pr-yg-fee">\{\{ gridWeights \? 'Weighted fee' : 'Fee' \}\}<\/th>/);
    expect(grid).toMatch(/<td v-if="!phone" class="pr-yg-client">/);
    expect(grid).toMatch(/<td v-if="!phone" class="pr-yg-fee"/);
    expect(grid).toContain("phone ? r.name + ' · ' + r.clientName + ' · ' + r.feeTitle : r.name");
    expect(grid).toContain('{{ c.compact }}');
    expect(grid).toContain('{{ c.short }}');
    expect(css).toMatch(/@media \(max-width: 767\.98px\) \{[^@]*\.pr-yg-controls[^@]*\.pr-yg-deal/);
  });

  it('keeps sort and filters out of the URL', () => {
    expect(script).not.toMatch(/gridSort[^\n]*syncUrl|syncUrl[^\n]*gridSort/);
    expect(readFileSync('js/lib/pipeline-reporting-view.js', 'utf8')).not.toMatch(/gridSort|gridStages|gridClient/);
  });

  it('bumps the stylesheet and the page script', () => {
    expect(raw).toMatch(/css\/pipeline-reporting\.css\?v=(1[1-9]|[2-9]\d)"/);
    expect(raw).toMatch(/js\/pages\/pipeline-reporting\.js\?v=(1[4-9]|[2-9]\d)"/);
  });
});

describe('pipeline-reporting Movements over the year behaviour', () => {
  const src = readFileSync('js/pages/pipeline-reporting.js', 'utf8');
  const apiStub = {};
  let opts;
  const loadOpts = () => {
    let o = null;
    const app = { component() { return app; }, mount() { return app; } };
    new Function('Vue', 'window', 'document', 'initNav', 'Api', src)({ createApp(x) { o = x; return app; } }, window, document, () => null, apiStub);
    return o;
  };
  const grid = (year, over = {}) => ({
    year,
    months: Array.from({ length: 12 }, (_, i) => ({ month: i + 1, source: i === 11 ? 'today' : null })),
    deals: [{ costGridId: 'cg-1', name: 'AURORA', clientId: 'c1', clientName: 'Acme', currency: 'EUR',
      current: { stage: 'Committed', feeEur: 84000, month: 12 }, cells: Array.from({ length: 12 }, (_, i) => (i === 11 ? { stage: 'Committed', feeOriginal: 84000, feeEur: 84000, feeChanged: false } : null)) }],
    ...over,
  });
  const state = (over = {}) => ({ year: 2026, asOf: 'today', compare: null, reading: 'total', tab: 'overview', mov: 'between', evo: { view: 'stacked', mix: false, onRequest: false, lost: false }, ...over });
  function instance(extra = {}) {
    const ctx = {
      state: state(), syncUrl: vi.fn(), _lastUrl: { year: 2026 }, currencies: [], potDrawer: { open: false, potId: null }, 
      yearGrid: { year: null, loading: false, error: null, data: null },
      _yearGrids: new Map(), _yearToken: 0, gridSort: 'stage', gridStages: [], gridClient: null,
      drawer: { open: false, loading: false, error: '', costGridId: null, answer: null },
      _historyCache: new Map(), _dealToken: 0, $refs: {}, $nextTick: (f) => f(),
      ...extra,
    };
    for (const [k, f] of Object.entries(opts.methods)) if (!(k in ctx)) ctx[k] = f.bind(ctx);
    return ctx;
  }
  beforeEach(async () => {
    await import('./pipeline-year-grid.js');
    opts = loadOpts();
    apiStub.pipelineReporting = { yearGrid: vi.fn(async (y) => grid(y)), dealHistory: vi.fn() };
  });

  it('setMovView writes the state and the URL, and loads the grid for Over the year only', () => {
    const ctx = instance({ loadYearGrid: vi.fn() });
    ctx.setMovView('year');
    expect(ctx.state.mov).toBe('year');
    expect(ctx._lastUrl.mov).toBe('year');
    expect(ctx.syncUrl).toHaveBeenCalledTimes(1);
    expect(ctx.loadYearGrid).toHaveBeenCalledWith(2026);
    ctx.setMovView('between');
    expect(ctx.state.mov).toBe('between');
    expect(ctx.loadYearGrid).toHaveBeenCalledTimes(1);
    ctx.setMovView('between');
    ctx.setMovView('weekly');
    expect(ctx.syncUrl).toHaveBeenCalledTimes(2);
  });

  it('currentUrl carries mov only for Over the year', () => {
    expect(opts.methods.currentUrl.call({ state: state({ mov: 'year' }) }).mov).toBe('year');
    expect(opts.methods.currentUrl.call({ state: state() }).mov).toBeNull();
  });

  it('asks the server once per year and serves a return to the same year from the cache', async () => {
    const ctx = instance();
    await ctx.loadYearGrid(2026);
    expect(ctx.yearGrid).toMatchObject({ year: 2026, loading: false, error: null });
    expect(ctx.yearGrid.data.year).toBe(2026);
    await ctx.loadYearGrid(2025);
    expect(ctx.yearGrid.year).toBe(2025);
    await ctx.loadYearGrid(2026);
    expect(ctx.yearGrid.year).toBe(2026);
    expect(apiStub.pipelineReporting.yearGrid).toHaveBeenCalledTimes(2);
    expect(apiStub.pipelineReporting.yearGrid.mock.calls.map(c => c[0])).toEqual([2026, 2025]);
  });

  it('shows the loading state while the request runs', async () => {
    let release;
    apiStub.pipelineReporting.yearGrid = vi.fn(() => new Promise(r => { release = () => r(grid(2026)); }));
    const ctx = instance();
    const p = ctx.loadYearGrid(2026);
    expect(ctx.yearGrid).toMatchObject({ year: 2026, loading: true, error: null, data: null });
    release();
    await p;
    expect(ctx.yearGrid.loading).toBe(false);
  });

  it('a failed request is a banner state, is not cached, and Retry asks again', async () => {
    apiStub.pipelineReporting.yearGrid = vi.fn().mockRejectedValueOnce(new Error('boom')).mockResolvedValueOnce(grid(2026));
    const ctx = instance();
    await ctx.loadYearGrid(2026);
    expect(ctx.yearGrid).toMatchObject({ year: 2026, loading: false, data: null });
    expect(ctx.yearGrid.error).toBeTruthy();
    await ctx.retryYearGrid();
    expect(ctx.yearGrid.error).toBeNull();
    expect(ctx.yearGrid.data.year).toBe(2026);
    expect(apiStub.pipelineReporting.yearGrid).toHaveBeenCalledTimes(2);
  });

  it('discards the answer of a year that was replaced meanwhile', async () => {
    const release = {};
    apiStub.pipelineReporting.yearGrid = vi.fn((y) => new Promise(r => { release[y] = () => r(grid(y)); }));
    const ctx = instance();
    const first = ctx.loadYearGrid(2025);
    const second = ctx.loadYearGrid(2026);
    release[2026]();
    await second;
    release[2025]();
    await first;
    expect(ctx.yearGrid.year).toBe(2026);
    expect(ctx.yearGrid.data.year).toBe(2026);
  });

  it('an answer asked before a write is neither cached nor drawn', async () => {
    let release;
    apiStub.pipelineReporting.yearGrid = vi.fn(() => new Promise(r => { release = () => r(grid(2026)); }));
    const ctx = instance({ _snapshotCache: new Map(), _readingCache: new Map(), targets: {} });
    const p = ctx.loadYearGrid(2026);
    ctx.invalidateAfterWrite();
    release();
    await p;
    expect(ctx._yearGrids.size).toBe(0);
    expect(ctx.yearGrid.data).toBeNull();
  });

  it('drops the Client filter when the loaded grid no longer has that client', () => {
    const ctx = instance({ gridClient: 'c9', gridModel: { clients: [{ id: 'c1', name: 'Acme' }] } });
    ctx.dropGoneGridClient();
    expect(ctx.gridClient).toBeNull();
    const kept = instance({ gridClient: 'c1', gridModel: { clients: [{ id: 'c1', name: 'Acme' }] } });
    kept.dropGoneGridClient();
    expect(kept.gridClient).toBe('c1');
  });

  it('takes the year of the grid sentences from the date of the live reading, and the Evolution sentence from currentYear like its chart', () => {
    const near = (year, todayIso) => ({ state: state({ year }), currentYear: 2025, todayIso, gridModel: { months: Array.from({ length: 12 }, () => ({ source: null })) } });
    expect(opts.computed.gridNoSnapshotText.call(near(2026, '2026-01-01'))).toBe('No month-end snapshot of 2026 yet. Months fill in as each month ends.');
    expect(opts.computed.gridNoSnapshotText.call(near(2026, '2025-12-31'))).toBe('2026 has not started yet.');
    expect(opts.computed.evoEmptyText.call({ series: { months: [{ source: null }] }, state: { year: 2026 }, currentYear: 2025, todayIso: '2026-01-01' })).toBe('2026 has not started yet.');
  });

  it('leaves the gap between Evolution and Movements to the panel gap', () => {
    expect(css).not.toContain('.pr-overview-mv');
    expect(css).toMatch(/\.pr-panel\s*\{[^}]*gap:\s*14px/);
    expect(css).toMatch(/\.pr-overview\s*\{[^}]*gap:\s*14px/);
    const at = page.indexOf('<!-- movements -->');
    expect(page.slice(at, at + 500)).not.toContain('pr-overview-mv');
  });

  it('keeps the Movements card mounted while the Overview reloads under Over the year', () => {
    expect(opts.computed.keepYearGrid.call({ state: state({ mov: 'year' }), gridModel: { rows: [] } })).toBe(true);
    expect(opts.computed.keepYearGrid.call({ state: state({ mov: 'between' }), gridModel: { rows: [] } })).toBe(false);
    expect(opts.computed.keepYearGrid.call({ state: state({ mov: 'year' }), gridModel: null })).toBe(false);
    const at = page.indexOf('<!-- movements -->');
    expect(page.slice(at, at + 400)).toContain('v-if="!error && (now || (loading && keepYearGrid))"');
    expect(page.slice(page.indexOf('<!-- Overview body'), at)).not.toContain('class="pr-card pr-movements"');
  });

  it('a write drops the cached grids', () => {
    const ctx = instance({ _snapshotCache: new Map(), _readingCache: new Map(), targets: {} });
    ctx._yearGrids.set(2026, grid(2026));
    ctx.invalidateAfterWrite();
    expect(ctx._yearGrids.size).toBe(0);
  });

  it('a change of year with Over the year asks for the new year', async () => {
    await import('./pipeline-year.js');
    await import('./pipeline-reporting-view.js');
    window.storePipelineYear = vi.fn();
    window.readStoredPipelineYear = () => null;
    const reading = { asOf: '2026-12-22', weights: {}, stages: {} };
    apiStub.currencies = { active: async () => [{ code: 'EUR' }] };
    apiStub.pipelineYears = { list: async () => [{ id: 'y26', year: 2026, active: true }, { id: 'y25', year: 2025, active: true }], targets: async () => [] };
    apiStub.pipelineReporting.snapshots = vi.fn(async () => ({ snapshots: [], failedMonthEnd: null }));
    apiStub.pipelineReporting.reading = vi.fn(async () => reading);
    apiStub.pipelineReporting.deals = vi.fn(async () => ({ deals: [] }));
    const ctx = instance({
      _counter: window.createRequestCounter(), _clientsCounter: window.createRequestCounter(), _phasingCounter: window.createRequestCounter(), _snapshotCache: new Map(), _readingCache: new Map(), currentYear: 2026,
      years: [], snapshots: [], targets: {}, expanded: {}, closeMenu: vi.fn(), pruneClientFilters: vi.fn(), statusMessage: '', retryMessage: '', pinnedDetail: null, hoverDetail: null,
      state: state({ mov: 'year' }),
    });
    await ctx.load({ year: 2026, mov: 'year' });
    expect(apiStub.pipelineReporting.yearGrid).toHaveBeenCalledTimes(1);
    expect(apiStub.pipelineReporting.yearGrid).toHaveBeenLastCalledWith(2026);
    await ctx.selectYear(2025);
    expect(apiStub.pipelineReporting.yearGrid).toHaveBeenCalledTimes(2);
    expect(apiStub.pipelineReporting.yearGrid).toHaveBeenLastCalledWith(2025);
    // Between dates never asks
    apiStub.pipelineReporting.yearGrid.mockClear();
    ctx.state = { ...ctx.state, mov: 'between' };
    await ctx.load({ year: 2025 });
    expect(apiStub.pipelineReporting.yearGrid).not.toHaveBeenCalled();
  });

  it('gridModel reads the loaded year with the default sort and filters, and is empty for another year', () => {
    const base = { state: state(), currencies: [], gridSort: 'stage', gridStages: [], gridClient: null };
    const loaded = { ...base, yearGrid: { year: 2026, loading: false, error: null, data: grid(2026) } };
    const m = opts.computed.gridModel.call(loaded);
    expect(m.months).toHaveLength(12);
    expect(m.rows.map(r => r.name)).toEqual(['AURORA']);
    expect(opts.computed.gridModel.call({ ...base, yearGrid: { year: 2025, loading: false, error: null, data: grid(2025) } })).toBeNull();
    expect(opts.computed.gridModel.call({ ...base, yearGrid: { year: null, loading: false, error: null, data: null } })).toBeNull();
  });

  it('a row click opens the drawer through the row button, and a deal that answers 404 leaves the grid as it is', async () => {
    apiStub.pipelineReporting.dealHistory = vi.fn().mockRejectedValue(Object.assign(new Error('Deal not found'), { status: 404 }));
    const ctx = instance({ yearGrid: { year: 2026, loading: false, error: null, data: grid(2026) } });
    document.body.innerHTML = '<table><tr id="row"><th><button class="pr-yg-open">AURORA</button></th></tr></table>';
    const before = ctx.yearGrid;
    const dataBefore = before.data;
    await ctx.openGridRow('cg-1', { currentTarget: document.getElementById('row') });
    expect(apiStub.pipelineReporting.dealHistory).toHaveBeenCalledWith('cg-1');
    expect(ctx._drawerOrigin).toBe(document.querySelector('.pr-yg-open'));
    expect(ctx.drawer.error).toBe('Deal not found');
    expect(ctx.yearGrid).toBe(before);
    expect(ctx.yearGrid.data).toBe(dataBefore);
    expect(ctx.yearGrid.error).toBeNull();
    expect(opts.computed.gridModel.call({ ...ctx, state: state(), currencies: [] }).rows).toHaveLength(1);
  });

  // three deals: a Committed (Acme), an Expected (Beta, 2 months), a SIP with no client that left the year
  const multi = () => {
    const mk = (n, stage, fee) => ({ stage, feeOriginal: fee, feeEur: fee, feeChanged: false });
    const cells = (list) => Array.from({ length: 12 }, (_, i) => list[i] || null);
    return {
      year: 2026,
      months: Array.from({ length: 12 }, (_, i) => ({ month: i + 1, source: i < 3 ? 'snapshot' : null })),
      deals: [
        { costGridId: 'a', name: 'Alpha', clientId: 'c1', clientName: 'Acme', currency: 'EUR', current: { stage: 'Committed', feeEur: 50000, month: 3 }, cells: cells([mk(0, 'Committed', 50000), mk(0, 'Committed', 50000), mk(0, 'Committed', 50000)]) },
        { costGridId: 'b', name: 'Beta', clientId: 'c2', clientName: 'Zed', currency: 'EUR', current: { stage: 'Expected', feeEur: 90000, month: 3 }, cells: cells([null, mk(0, 'SIP', 90000), mk(0, 'Expected', 90000)]) },
        { costGridId: 'c', name: 'Gamma', clientId: null, clientName: null, currency: 'EUR', current: { stage: 'SIP', feeEur: 10000, month: 1 }, cells: cells([mk(0, 'SIP', 10000)]) },
      ],
    };
  };
  const model = (ctx) => opts.computed.gridModel.call({ state: state(), currencies: [], yearGrid: { year: 2026, loading: false, error: null, data: multi() }, gridSort: ctx.gridSort, gridStages: ctx.gridStages, gridClient: ctx.gridClient });

  it('offers the four sorts, the five stages with Lost and Left the year, and sorts by each', () => {
    const ctx = instance();
    const sortOpts = opts.computed.gridSortOptions.call(ctx);
    expect(sortOpts.map(o => o.label)).toEqual(['Current stage', 'Fee', 'Months in stage', 'Name']);
    expect(opts.computed.gridStageOptions.call(ctx).map(o => o.label)).toEqual(['SIP', 'Expected', 'Anticipated', 'Committed', 'Lost', 'Left the year']);
    expect(model(ctx).rows.map(r => r.name)).toEqual(['Alpha', 'Beta', 'Gamma']);
    ctx.setGridSort('fee');
    expect(ctx.gridSort).toBe('fee');
    expect(model(ctx).rows.map(r => r.name)).toEqual(['Beta', 'Alpha', 'Gamma']);
    ctx.setGridSort('months');
    expect(model(ctx).rows.map(r => r.name)).toEqual(['Alpha', 'Beta', 'Gamma']);
    ctx.setGridSort('name');
    expect(model(ctx).rows.map(r => r.name)).toEqual(['Alpha', 'Beta', 'Gamma']);
    ctx.setGridSort('bogus');
    expect(ctx.gridSort).toBe('name');
    expect(opts.computed.gridSortLabel.call(ctx)).toBe('Name');
  });

  it('Stage checkboxes start all ticked, untick narrow the rows, and re-ticking everything is the default again', () => {
    const ctx = instance();
    const on = (k) => ctx.gridStageOn(k);
    expect(['SIP', 'Expected', 'Anticipated', 'Committed', 'Canceled', 'left'].every(on)).toBe(true);
    ctx.toggleGridStage('left');
    expect(on('left')).toBe(false);
    expect(on('Committed')).toBe(true);
    expect(model(ctx).rows.map(r => r.name)).toEqual(['Alpha', 'Beta']);
    ctx.toggleGridStage('Committed');
    expect(model(ctx).rows.map(r => r.name)).toEqual(['Beta']);
    ctx.toggleGridStage('Committed');
    ctx.toggleGridStage('left');
    expect(ctx.gridStages).toEqual([]);
    expect(model(ctx).shown).toBe(3);
  });

  it('unticking the last stage shows no deal, not all of them', () => {
    const ctx = instance();
    for (const k of ['SIP', 'Expected', 'Anticipated', 'Committed', 'Canceled', 'left']) ctx.toggleGridStage(k);
    expect(model(ctx)).toMatchObject({ shown: 0, total: 3 });
    expect(['SIP', 'left'].some(k => ctx.gridStageOn(k))).toBe(false);
  });

  it('the Client menu filters by client, No client included, and Clear filters restores the default', () => {
    const ctx = instance({ gridClient: null });
    expect(model(ctx).clients.map(c => c.name)).toEqual(['Acme', 'Zed', 'No client']);
    ctx.selectGridClient('c2');
    expect(model(ctx).rows.map(r => r.name)).toEqual(['Beta']);
    ctx.selectGridClient('none');
    expect(model(ctx).rows.map(r => r.name)).toEqual(['Gamma']);
    ctx.toggleGridStage('left');
    expect(model(ctx)).toMatchObject({ shown: 0, total: 3 });
    expect(opts.computed.gridFiltered.call(ctx)).toBe(true);
    ctx.setGridSort('fee');
    ctx.clearGridFilters();
    expect(ctx.gridClient).toBeNull();
    expect(ctx.gridStages).toEqual([]);
    expect(ctx.gridSort).toBe('fee');
    expect(opts.computed.gridFiltered.call(ctx)).toBe(false);
    expect(model(ctx).shown).toBe(3);
  });

  it('the menu buttons say the current choice', () => {
    const ctx = instance({ gridClient: 'c2' });
    const m = model(ctx);
    const view = { gridClient: 'c2', gridModel: m };
    expect(opts.computed.gridClientLabel.call(view)).toBe('Zed');
    expect(opts.computed.gridClientLabel.call({ gridClient: null, gridModel: m })).toBe('All clients');
    expect(opts.computed.gridClientLabel.call({ gridClient: 'none', gridModel: m })).toBe('No client');
  });

  it('a year change drops the client filter of the year left', async () => {
    const ctx = instance({ gridClient: 'c2' });
    await ctx.loadYearGrid(2026);
    expect(ctx.gridClient).toBeNull();
  });

  it('says what a year without month-end snapshots lacks, with the E1 sentences', () => {
    const none = (year) => ({ state: state({ year }), currentYear: 2026, gridModel: { months: Array.from({ length: 12 }, () => ({ source: null })) } });
    expect(opts.computed.gridNoSnapshotText.call(none(2026))).toBe('No month-end snapshot of 2026 yet. Months fill in as each month ends.');
    expect(opts.computed.gridNoSnapshotText.call(none(2027))).toBe('2027 has not started yet.');
    expect(opts.computed.gridNoSnapshotText.call(none(2025))).toBe('No month-end snapshot of 2025.');
    const withSnap = { ...none(2026), gridModel: { months: [{ source: 'snapshot' }, { source: null }] } };
    expect(opts.computed.gridNoSnapshotText.call(withSnap)).toBe('');
    expect(opts.computed.gridNoSnapshotText.call({ ...none(2026), gridModel: null })).toBe('');
  });
});

describe('pipeline-reporting.html Clients tab, By client source', () => {
  const raw = rawReadFileSync('pipeline-reporting.html', 'utf8').replace(/\r\n/g, '\n');
  const script = readFileSync('js/pages/pipeline-reporting.js', 'utf8').replace(/\r\n/g, '\n');
  const at = page.indexOf('id="pr-panel-clients"');
  const panel = page.slice(at, page.indexOf('id="pr-panel-snapshots"'));

  it('has a Clients tabpanel between the Overview and Snapshots panels, shown with v-show', () => {
    expect(at).toBeGreaterThan(page.indexOf('id="pr-panel-overview"'));
    expect(at).toBeLessThan(page.indexOf('id="pr-panel-snapshots"'));
    const tag = page.slice(page.lastIndexOf('<div', at), page.indexOf('>', at) + 1);
    expect(tag).toContain('role="tabpanel"');
    expect(tag).toContain('aria-labelledby="pr-tab-clients"');
    expect(tag).toContain("v-show=\"state.tab === 'clients'\"");
  });

  it('makes Clients selectable in the script and loads it through loadClients', () => {
    expect(script).toMatch(/TAB_SELECTABLE = \['overview', 'clients', 'phasing', 'snapshots'\]/);
    expect(script).toContain('async loadClients()');
    expect(script).toContain('Api.pipelineReporting.pots(');
    expect(script).toContain('window.clientsByPot(');
    expect(script).toContain("clientFilters: { stages: [], ownerId: null, currency: null }");
  });

  it('loads pipeline-clients.js as a versioned module before the page script, and bumps the versions', () => {
    const clients = raw.indexOf('<script type="module" src="js/lib/pipeline-clients.js?v=5"></script>');
    const phasing = raw.indexOf('<script type="module" src="js/lib/pipeline-phasing.js?v=3"></script>');
    const pageScript = raw.indexOf('<script type="module" src="js/pages/pipeline-reporting.js?v=19"></script>');
    expect(clients).toBeGreaterThan(-1);
    expect(phasing).toBeGreaterThan(clients);
    expect(pageScript).toBeGreaterThan(phasing);
    expect(raw).toContain('<script type="module" src="js/lib/pipeline-reporting-view.js?v=10"></script>');
    expect(raw).toContain('<link rel="stylesheet" href="css/pipeline-reporting.css?v=16">');
    expect(raw).not.toMatch(/pipeline-reporting-view\.js\?v=7|pipeline-reporting\.js\?v=1[678]|pipeline-reporting\.css\?v=1[345]/);
  });

  it('draws the By client table with the columns of PR-15', () => {
    expect(panel).toContain('<table class="pr-cl-table"');
    const byClient = panel.slice(panel.indexOf('<!-- By client -->'));
    const head = byClient.slice(byClient.indexOf('<thead>'), byClient.indexOf('</thead>'));
    for (const [cls, text] of [['pr-cl-name', 'Client / group'], ['pr-cl-target', 'POT target'], ['pr-cl-committed', 'Committed'],
      ['pr-cl-anticipated', 'Anticipated']]) {
      expect(head, cls).toMatch(new RegExp('<th[^>]*class="' + cls + '"[^>]*>\\s*' + text.replace(/[+·]/g, '\\$&') + '\\s*</th>'));
    }
    // the total column and the achievement header follow the reading (clTotalHead: Total amount | Weighted)
    expect(head).toMatch(/<th[^>]*class="pr-cl-total"[^>]*>\{\{ clTotalHead \}\}<\/th>/);
    expect(head).toMatch(/<th[^>]*class="pr-cl-ach"[^>]*>\{\{ clAchHead \}\}<\/th>/);
  });

  it('gives each POT row a toggle button with aria-expanded and aria-controls, text bindings only', () => {
    const row = panel.slice(panel.indexOf('v-for="r in clientsModel.rows"', panel.indexOf('<!-- By client -->')));
    const btn = /<button[^>]*class="pr-cl-toggle"[^>]*>/.exec(row);
    expect(btn).not.toBeNull();
    expect(btn[0]).toContain(':aria-expanded="isClOpen(');
    expect(btn[0]).toContain(':aria-controls="clId(');
    for (const b of ['{{ r.name }}', '{{ r.sub }}', '{{ r.targetText }}', '{{ r.committedText }}', '{{ r.anticipatedText }}',
      '{{ clTot(r) }}', '{{ r.achievementPct }}%', '{{ cur }}']) expect(panel, b).toContain(b);
    expect(panel).toContain('No target');
    expect(panel).not.toMatch(/v-html|innerHTML/);
  });

  it('a special POT row has no No target next to its target, and the empty message counts open deals', () => {
    const at = panel.lastIndexOf('v-for="s in clientsModel.specials"');
    const row = panel.slice(at, panel.indexOf('</tr>', at));
    expect(row).toContain('{{ s.targetText }}');
    expect(row).not.toContain('No target');
    expect(panel).toContain('v-if="!clOpenDeals"');
    expect(panel).not.toContain('!nowDeals.deals.length');
  });

  it('draws a proposal table with Proposal, Owner, Stage pill and Fee with the original currency as title', () => {
    for (const t of ['Proposal', 'Owner', 'Stage', 'Fee']) expect(panel, t).toMatch(new RegExp('<th[^>]*>\\s*' + t + '\\s*</th>'));
    expect(panel).toContain('{{ p.name }}');
    expect(panel).toContain('{{ p.ownerName }}');
    expect(panel).toMatch(/<span class="pr-stagepill" :class="stageClass\(p\.stage\)">\{\{ p\.stage \}\}<\/span>/);
    expect(panel).toMatch(/<td[^>]*class="pr-cl-fee"[^>]*:title="p\.title"[^>]*>\{\{ p\.feeText \}\}<\/td>/);
  });

  it('draws the special rows after the POT rows, without a button', () => {
    const table = panel.indexOf('<!-- By client -->');
    const i = panel.indexOf('v-for="s in clientsModel.specials"', table);
    expect(i).toBeGreaterThan(panel.indexOf('v-for="r in clientsModel.rows"', table));
    const row = panel.slice(i, panel.indexOf('</tr>', i));
    expect(row).not.toContain('pr-cl-toggle');
    expect(row).not.toContain('aria-expanded');
    expect(row).toContain('{{ s.name }}');
    expect(row).toContain('{{ s.targetText }}');
  });

  it('draws No POT on two levels: the clients, then the proposals of each client', () => {
    const i = panel.indexOf('No POT');
    expect(i).toBeGreaterThan(-1);
    const block = panel.slice(i);
    expect(block).toContain('{{ noPotSub }}');
    expect(block).toContain('v-for="c in clientsModel.noPot.clients"');
    expect(block).toMatch(/<th[^>]*>\s*Client without a POT\s*<\/th>/);
    expect(block).toMatch(/<th[^>]*>\s*Deals\s*<\/th>/);
    expect(block).toContain('{{ c.name }}');
    expect(block).toContain('{{ c.deals }}');
    expect(block).toMatch(/<button[^>]*:aria-expanded="isClOpen\(clientKey\(c\)\)"/);
    expect(block).toContain('v-for="p in c.proposals"');
  });

  it('closes with the total row and the control row, the equality note only without filters', () => {
    expect(panel).toContain('Total · Pipeline {{ state.year }}');
    expect(panel).toMatch(/<span v-if="clientsModel\.total\.equalsPipeline"[^>]*>Equals the pipeline's \{\{ clWeights \? 'Weighted' : 'Total' \}\} amount<\/span>/);
    expect(panel).toContain('{{ clientsModel.total.targetText }}');
    expect(panel).toContain('{{ clTot(clientsModel.total) }}');
    expect(panel).toContain('{{ clientsModel.control.text }}');
    expect(panel).toContain('No pipeline target set.');
    expect(panel).toMatch(/v-if="clientsModel\.control"/);
  });

  it('has the loading, error and empty states', () => {
    expect(panel).toMatch(/class="pr-skeleton"[^>]*aria-busy="true"/);
    expect(panel).toMatch(/class="pr-banner is-danger"[^>]*role="alert"/);
    expect(panel).toContain('@click="loadClients"');
    expect(panel).toContain('Retry');
    expect(panel).toContain('No deals in {{ state.year }}.');
    expect(panel).not.toContain('Real values · weighting not applied here yet');
  });

  it('pins the column classes at two-class specificity and keeps the stylesheet on tokens', () => {
    for (const col of ['name', 'target', 'committed', 'anticipated', 'total', 'ach', 'deals', 'client', 'prop', 'owner', 'stage', 'fee', 'days', 'actions']) {
      expect(css, col).toContain('.pr-cl-table .pr-cl-' + col);
    }
    expect(css).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
    expect(css).toMatch(/\.pr-sk-clients/);
  });

  it('reads the pot, group and stage pills from tokens', () => {
    expect(css).toMatch(/\.pr-cl-kind\.is-group\s*\{[^}]*var\(--/);
    expect(css).toMatch(/\.pr-cl-bar-c\s*\{[^}]*var\(--pipeline-committed-color\)/);
    expect(css).toMatch(/\.pr-cl-bar-a\s*\{[^}]*var\(--pipeline-anticipated-color\)/);
  });
});

describe('pipeline-reporting Clients tab behaviour', () => {
  const src = readFileSync('js/pages/pipeline-reporting.js', 'utf8');
  const apiStub = {};
  let opts;
  const loadOpts = () => {
    let o = null;
    const app = { component() { return app; }, mount() { return app; } };
    new Function('Vue', 'window', 'document', 'initNav', 'Api', src)({ createApp(x) { o = x; return app; } }, window, document, () => null, apiStub);
    return o;
  };
  const state = (over = {}) => ({ year: 2027, asOf: 'today', compare: null, reading: 'total', tab: 'overview', cview: 'pot', mov: 'between', evo: { view: 'stacked', mix: false, onRequest: false, lost: false }, ...over });
  const pots = (tag) => ({ asOf: '2026-12-23', snapshotId: null, tag, pots: [], clientGroups: {} });
  const D = (name, stage, feeEur, over = {}) => ({
    costGridId: 'cg-' + name, versionId: 'v-' + name, proposalName: name, versionLabel: 'v1', stage, clientId: 'c1', clientName: 'Acme',
    clientGroupId: null, ownerId: 'o1', ownerName: 'Ada', currency: 'EUR', currencyRate: 1, feeOriginal: feeEur, feeEur, ...over,
  });
  function instance(extra = {}) {
    const ctx = {
      state: state(), syncUrl: vi.fn(), _lastUrl: { year: 2027 }, currencies: [], potDrawer: { open: false, potId: null }, loading: false, now: null, nowDeals: null,
      clientsPots: null, clientsKey: null, clientsLoading: false, clientsError: null,
      clientFilters: { stages: [], ownerId: null, currency: null }, clExpanded: {},
      _clientsCounter: window.createRequestCounter(), _phasingCounter: window.createRequestCounter(), $refs: {}, $nextTick: (f) => f(),
      ...extra,
    };
    for (const [k, f] of Object.entries(opts.methods)) if (!(k in ctx)) ctx[k] = f.bind(ctx);
    for (const [k, f] of Object.entries(opts.computed)) if (!(k in ctx)) Object.defineProperty(ctx, k, { get: () => f.call(ctx), configurable: true });
    return ctx;
  }
  beforeEach(async () => {
    await import('./pipeline-reporting-view.js');
    await import('./pipeline-year.js');
    await import('./pipeline-clients.js');
    opts = loadOpts();
    apiStub.pipelineReporting = { pots: vi.fn(async () => pots('a')) };
  });

  it('leaving the Phasing tab or switching the chart clears the Sold vs planned tooltip', () => {
    const tab = instance({ loadClients: vi.fn(), svpHover: { month: '2027-01', left: 1, top: 1 } });
    tab.selectTab('clients');
    expect(tab.svpHover).toBeNull();
    const chart = instance({ ensureSvp: vi.fn(), svpHover: { month: '2027-01', left: 1, top: 1 } });
    chart.state = { ...chart.state, phc: 'svp' };
    chart.selectPhasingChart('forecast');
    expect(chart.svpHover).toBeNull();
  });

  it('every reset of the Deal-history/Evolution hover also resets the Sold vs planned tooltip (phone change, year)', () => {
    const src = readFileSync('js/pages/pipeline-reporting.js', 'utf8').replace(/\r\n/g, '\n');
    expect(src).toContain('this.hoverDetail = null; this.svpHover = null;\n          if (this.pinnedDetail)');
    expect(src).toContain('this.pinnedDetail = null; this.hoverDetail = null; this.svpHover = null;');
  });

  it('selectTab opens Clients, writes the URL and reads the POTs once on the first opening', () => {
    const ctx = instance({ loadClients: vi.fn() });
    ctx.selectTab('clients');
    expect(ctx.state.tab).toBe('clients');
    expect(ctx._lastUrl.tab).toBe('clients');
    expect(ctx.syncUrl).toHaveBeenCalledTimes(1);
    expect(ctx.loadClients).toHaveBeenCalledTimes(1);
    ctx.selectTab('overview');
    ctx.clientsPots = pots('a');
    ctx.clientsKey = '2027|today';
    ctx.selectTab('clients');
    expect(ctx.loadClients).toHaveBeenCalledTimes(1);
  });

  it('selectTab reads again when the POTs belong to another selection or the last read failed, never while loading', () => {
    const stale = instance({ loadClients: vi.fn(), clientsPots: pots('a'), clientsKey: '2026|today' });
    stale.selectTab('clients');
    expect(stale.loadClients).toHaveBeenCalledTimes(1);
    const failed = instance({ loadClients: vi.fn(), clientsPots: null, clientsError: new Error('x') });
    failed.selectTab('clients');
    expect(failed.loadClients).toHaveBeenCalledTimes(1);
    const busy = instance({ loadClients: vi.fn(), loading: true });
    busy.selectTab('clients');
    expect(busy.state.tab).toBe('clients');
    expect(busy.loadClients).not.toHaveBeenCalled();
  });

  it('selectTab opens Phasing, writes the URL and reads its figures without reading the Clients tab', () => {
    const ctx = instance({ loadClients: vi.fn(), ensurePhasing: vi.fn() });
    ctx.selectTab('phasing');
    expect(ctx.state.tab).toBe('phasing');
    expect(ctx._lastUrl.tab).toBe('phasing');
    expect(ctx.syncUrl).toHaveBeenCalledTimes(1);
    expect(ctx.ensurePhasing).toHaveBeenCalledTimes(1);
    expect(ctx.loadClients).not.toHaveBeenCalled();
  });

  it('loadClients asks for the year and As of of the page and keeps the answer with its selection', async () => {
    const ctx = instance({ state: state({ tab: 'clients', year: 2027, asOf: 'snap-1' }) });
    await ctx.loadClients();
    expect(apiStub.pipelineReporting.pots).toHaveBeenCalledWith(2027, 'snap-1');
    expect(ctx.clientsPots.tag).toBe('a');
    expect(ctx.clientsKey).toBe('2027|snap-1');
    expect(ctx.clientsLoading).toBe(false);
    expect(ctx.clientsError).toBeNull();
  });

  it('shows the loading state while the request runs', async () => {
    let release;
    apiStub.pipelineReporting.pots = vi.fn(() => new Promise(r => { release = () => r(pots('a')); }));
    const ctx = instance({ state: state({ tab: 'clients' }) });
    const p = ctx.loadClients();
    expect(ctx.clientsLoading).toBe(true);
    release();
    await p;
    expect(ctx.clientsLoading).toBe(false);
  });

  it('keeps the model of the second call when the first answers after it (Review Focus 4)', async () => {
    const release = {};
    apiStub.pipelineReporting.pots = vi.fn((y, a) => new Promise(r => { release[a] = () => r(pots(a)); }));
    const ctx = instance({ state: state({ tab: 'clients', asOf: 'first' }) });
    const first = ctx.loadClients();
    ctx.state = state({ tab: 'clients', asOf: 'second' });
    const second = ctx.loadClients();
    release.second();
    await second;
    release.first();
    await first;
    expect(ctx.clientsPots.tag).toBe('second');
    expect(ctx.clientsKey).toBe('2027|second');
    expect(ctx.clientsLoading).toBe(false);
  });

  it('a failed request is a banner state with no model, and Retry asks again', async () => {
    apiStub.pipelineReporting.pots = vi.fn().mockRejectedValueOnce(new Error('boom')).mockResolvedValueOnce(pots('ok'));
    const ctx = instance({ state: state({ tab: 'clients' }) });
    await ctx.loadClients();
    expect(ctx.clientsError).toBeTruthy();
    expect(ctx.clientsPots).toBeNull();
    expect(ctx.clientsLoading).toBe(false);
    await ctx.loadClients();
    expect(ctx.clientsError).toBeNull();
    expect(ctx.clientsPots.tag).toBe('ok');
    expect(apiStub.pipelineReporting.pots).toHaveBeenCalledTimes(2);
  });

  it('clientsModel is null until the POTs of this selection and the deals are in', () => {
    const deals = { deals: [D('a', 'Committed', 100)] };
    expect(instance({ nowDeals: deals, clientsPots: null }).clientsModel).toBeNull();
    expect(instance({ nowDeals: deals, clientsPots: pots('a'), clientsKey: '2026|today' }).clientsModel).toBeNull();
    expect(instance({ nowDeals: null, clientsPots: pots('a'), clientsKey: '2027|today' }).clientsModel).toBeNull();
    expect(instance({ nowDeals: deals, clientsPots: pots('a'), clientsKey: '2027|today', loading: true }).clientsModel).toBeNull();
    expect(instance({ nowDeals: deals, clientsPots: pots('a'), clientsKey: '2027|today' }).clientsModel).not.toBeNull();
  });

  it('clientsModel reads the deals of the page, the filters and the pipeline target of the date (Review Focus 5)', () => {
    const nowDeals = { deals: [D('a', 'Committed', 100), D('b', 'SIP', 50, { ownerId: 'o2', ownerName: 'Bob' })] };
    const ctx = instance({ nowDeals, clientsPots: pots('a'), clientsKey: '2027|today', now: { target: { amount: 1000 } } });
    const m = ctx.clientsModel;
    expect(m.total.total).toBe(150);
    expect(m.total.equalsPipeline).toBe(true);
    expect(m.noPot.dealCount).toBe(2);
    expect(m.control.pipelineTarget).toBe(1000);
    expect(m.control.unallocated).toBe(1000);
    ctx.clientFilters = { stages: [], ownerId: 'o2', currency: null };
    expect(ctx.clientsModel.total.total).toBe(50);
    expect(ctx.clientsModel.total.equalsPipeline).toBe(false);
    expect(ctx.clientsModel.control.unallocated).toBe(1000);
    const noTarget = instance({ nowDeals, clientsPots: pots('a'), clientsKey: '2027|today', now: { target: null } });
    expect(noTarget.clientsModel.control).toBeNull();
  });

  it('currentUrl carries the Clients tab and cview=owner only for By owner', () => {
    expect(opts.methods.currentUrl.call({ state: state({ tab: 'clients' }) })).toMatchObject({ tab: 'clients', cview: null });
    expect(opts.methods.currentUrl.call({ state: state({ tab: 'clients', cview: 'owner' }) })).toMatchObject({ tab: 'clients', cview: 'owner' });
    expect(opts.methods.currentUrl.call({ state: state({ tab: 'snapshots' }) })).toMatchObject({ tab: 'snapshots', cview: null });
    expect(opts.methods.currentUrl.call({ state: state() }).tab).toBeNull();
  });

  it('opens and closes a row, one key each, without touching the Movements rows', () => {
    const ctx = instance({ expanded: { x: true } });
    expect(ctx.isClOpen('pot:p1')).toBe(false);
    ctx.toggleClRow('pot:p1');
    expect(ctx.isClOpen('pot:p1')).toBe(true);
    ctx.toggleClRow('nopot');
    ctx.toggleClRow('pot:p1');
    expect(ctx.isClOpen('pot:p1')).toBe(false);
    expect(ctx.isClOpen('nopot')).toBe(true);
    expect(ctx.expanded).toEqual({ x: true });
  });

  it('gives each row an element id that is a valid id, and the No POT clients their own key', () => {
    const ctx = instance();
    expect(ctx.clId('pot:abc-1')).toBe('pr-cl-d-pot-abc-1');
    expect(ctx.clientKey({ clientId: 'c1' })).toBe('nopot:c1');
    expect(ctx.clientKey({ clientId: null })).toBe('nopot:none');
  });

  it('writes the No POT sentence with singular and plural', () => {
    const sub = (clientCount, dealCount) => instance({ clientsModel: { noPot: { clientCount, dealCount } } }).noPotSub;
    expect(sub(5, 32)).toBe('5 clients without a POT target · 32 deals');
    expect(sub(1, 1)).toBe('1 client without a POT target · 1 deal');
  });

  it('draws the achievement bar from committed and anticipated, never past the full width', () => {
    const ctx = instance();
    expect(ctx.achBar({ target: 1000, committed: 200, anticipated: 300 })).toEqual({ c: 20, a: 30 });
    expect(ctx.achBar({ target: 1000, committed: 900, anticipated: 900 })).toEqual({ c: 90, a: 10 });
    expect(ctx.achBar({ target: 1000, committed: 1500, anticipated: 0 })).toEqual({ c: 100, a: 0 });
    expect(ctx.achBar({ target: null, committed: 5, anticipated: 5 })).toEqual({ c: 0, a: 0 });
  });

  it('load() reads the POTs once its selection is in, only with the Clients tab open, and drops an answer still on its way', async () => {
    await import('./pipeline-upcoming.js');
    window.storePipelineYear = vi.fn();
    window.readStoredPipelineYear = () => null;
    const reading = { asOf: '2026-12-22', weights: {}, stages: {}, target: { amount: 5000 } };
    apiStub.currencies = { active: async () => [{ code: 'EUR' }] };
    apiStub.pipelineYears = { list: async () => [{ id: 'y26', year: 2026, active: true }], targets: async () => [] };
    apiStub.pipelineReporting.snapshots = vi.fn(async () => ({ snapshots: [], failedMonthEnd: null }));
    apiStub.pipelineReporting.reading = vi.fn(async () => reading);
    apiStub.pipelineReporting.deals = vi.fn(async () => ({ deals: [D('a', 'Committed', 100)] }));
    const ctx = instance({
      _counter: window.createRequestCounter(), _snapshotCache: new Map(), _readingCache: new Map(), currentYear: 2026,
      years: [], snapshots: [], targets: {}, expanded: {}, loadYearGrid: vi.fn(), statusMessage: '', retryMessage: '', pinnedDetail: null, hoverDetail: null,
    });
    ctx.potDrawer = { open: true, potId: 'p1' };
    await ctx.load({ year: 2026, tab: 'clients' });
    expect(ctx.potDrawer.open).toBe(false);   // a reload closes the POT drawer
    expect(ctx.state.tab).toBe('clients');
    expect(apiStub.pipelineReporting.pots).toHaveBeenCalledTimes(1);
    expect(apiStub.pipelineReporting.pots).toHaveBeenLastCalledWith(2026, 'today');
    await new Promise(r => setTimeout(r, 0));
    expect(ctx.clientsModel.total.total).toBe(100);
    expect(ctx.clientsModel.control.pipelineTarget).toBe(5000);
    apiStub.pipelineReporting.pots.mockClear();
    await ctx.load({ year: 2026 });
    expect(ctx.state.tab).toBe('overview');
    expect(apiStub.pipelineReporting.pots).not.toHaveBeenCalled();
    expect(ctx.clientsPots).toBeNull();
    // a read still on its way when load() starts is dropped
    let release;
    apiStub.pipelineReporting.pots = vi.fn(() => new Promise(r => { release = () => r(pots('late')); }));
    const pending = ctx.loadClients();
    await ctx.load({ year: 2026 });
    release();
    await pending;
    expect(ctx.clientsPots).toBeNull();
    expect(ctx.clientsLoading).toBe(false);
  });

  it('load() reads the POTs when the Clients tab is opened during the load itself', async () => {
    await import('./pipeline-upcoming.js');
    window.storePipelineYear = vi.fn();
    window.readStoredPipelineYear = () => null;
    apiStub.currencies = { active: async () => [{ code: 'EUR' }] };
    apiStub.pipelineYears = { list: async () => [{ id: 'y26', year: 2026, active: true }], targets: async () => [] };
    apiStub.pipelineReporting.snapshots = vi.fn(async () => ({ snapshots: [], failedMonthEnd: null }));
    apiStub.pipelineReporting.reading = vi.fn(async () => ({ asOf: '2026-12-22', weights: {}, stages: {} }));
    let ctx;
    // the tab is opened while the readings are on their way, after the selection was resolved
    apiStub.pipelineReporting.deals = vi.fn(async () => { ctx.selectTab('clients'); return { deals: [D('a', 'Committed', 100)] }; });
    ctx = instance({
      _counter: window.createRequestCounter(), _snapshotCache: new Map(), _readingCache: new Map(), currentYear: 2026,
      years: [], snapshots: [], targets: {}, expanded: {}, loadYearGrid: vi.fn(), statusMessage: '', retryMessage: '', pinnedDetail: null, hoverDetail: null,
    });
    await ctx.load({ year: 2026 });
    expect(ctx.state.tab).toBe('clients');
    expect(apiStub.pipelineReporting.pots).toHaveBeenCalledTimes(1);
    await new Promise(r => setTimeout(r, 0));
    expect(ctx.clientsModel).not.toBeNull();
  });

  it('a year change resets the filters and the opened rows', () => {
    const ctx = instance({
      clientFilters: { stages: ['SIP'], ownerId: 'o1', currency: 'GBP' }, clExpanded: { nopot: true },
      closeMenu: vi.fn(), load: vi.fn(), years: [], snapshots: [], targets: {}, failedMonthEnd: null,
      statusMessage: '', retryMessage: '', pinnedDetail: null, hoverDetail: null,
    });
    ctx.selectYear(2028);
    expect(ctx.clientFilters).toEqual({ stages: [], ownerId: null, currency: null });
    expect(ctx.clExpanded).toEqual({});
  });

  async function loadable(extra = {}) {
    await import('./pipeline-upcoming.js');
    window.storePipelineYear = vi.fn();
    window.readStoredPipelineYear = () => null;
    apiStub.currencies = { active: async () => [{ code: 'EUR' }] };
    apiStub.pipelineYears = { list: async () => [{ id: 'y26', year: 2026, active: true }], targets: async () => [] };
    apiStub.pipelineReporting.snapshots = vi.fn(async () => ({ snapshots: [], failedMonthEnd: null }));
    apiStub.pipelineReporting.reading = vi.fn(async () => ({ asOf: '2026-12-22', weights: {}, stages: {} }));
    return instance({
      _counter: window.createRequestCounter(), _snapshotCache: new Map(), _readingCache: new Map(), currentYear: 2026,
      years: [], snapshots: [], targets: {}, expanded: {}, loadYearGrid: vi.fn(), statusMessage: '', retryMessage: '', pinnedDetail: null, hoverDetail: null,
      closeMenu: vi.fn(), ...extra,
    });
  }

  it('an As of change drops the filter values the new deals no longer offer and keeps the ones still offered', async () => {
    const ctx = await loadable({ clientFilters: { stages: ['SIP', 'Committed'], ownerId: 'o2', currency: 'GBP' } });
    apiStub.pipelineReporting.deals = vi.fn(async () => ({ deals: [D('a', 'Committed', 100), D('b', 'Committed', 50, { currency: 'GBP', ownerId: 'o1' })] }));
    await ctx.selectAsOf('2026-11-30');
    expect(ctx.clientFilters).toEqual({ stages: ['Committed'], ownerId: null, currency: 'GBP' });
    expect(ctx.clOwnerLabel).toBe('All');
    expect(ctx.clEmptyFiltered).toBe(false);
  });

  it('a tab or view chosen while a load is resolving survives the load', async () => {
    const ctx = await loadable({ state: state({ year: 2026 }), ready: true });
    let release;
    const gate = new Promise(r => { release = r; });
    apiStub.pipelineReporting.snapshots = vi.fn(async () => { await gate; return { snapshots: [], failedMonthEnd: null }; });
    apiStub.pipelineReporting.deals = vi.fn(async () => ({ deals: [D('a', 'Committed', 100)] }));
    ctx.loadClients = vi.fn();
    const loading = ctx.load({ year: 2026 });
    ctx.loading = true;
    ctx.selectTab('clients');
    ctx.setClView('owner');
    release();
    await loading;
    expect(ctx.state.tab).toBe('clients');
    expect(ctx.state.cview).toBe('owner');
    expect(ctx.syncUrl).toHaveBeenLastCalledWith();
    const snap = await loadable({ state: state({ year: 2026 }), ready: true });
    apiStub.pipelineReporting.snapshots = vi.fn(async () => { await gate; return { snapshots: [], failedMonthEnd: null }; });
    apiStub.pipelineReporting.deals = vi.fn(async () => ({ deals: [D('a', 'Committed', 100)] }));
    const p2 = snap.load({ year: 2026, tab: 'clients' });
    snap.selectTab('snapshots');
    await p2;
    expect(snap.state.tab).toBe('snapshots');
  });

  it('counts the open deals only: a year with Canceled deals alone is empty', async () => {
    const ctx = instance({ nowDeals: { deals: [D('a', 'Canceled', 100)] } });
    expect(ctx.clOpenDeals).toBe(0);
    ctx.nowDeals = { deals: [D('a', 'Canceled', 100), D('b', 'SIP', 10)] };
    expect(ctx.clOpenDeals).toBe(1);
  });
});

describe('pipeline-reporting.html Clients tab, By owner, filters and phone cards source', () => {
  const at = page.indexOf('id="pr-panel-clients"');
  const panel = page.slice(at, page.indexOf('id="pr-panel-snapshots"'));
  const owner = panel.slice(panel.indexOf('pr-cl-card pr-cl-owners"'), panel.indexOf('By client, below 768px'));

  it('has the By client | By owner segmented control writing cview', () => {
    const seg = panel.slice(panel.indexOf('aria-label="Clients view"') - 80, panel.indexOf('aria-label="Clients view"') + 900);
    expect(seg).toContain('class="md-seg pr-seg pr-cl-seg"');
    expect(seg).toMatch(/:aria-pressed="state\.cview !== 'owner'"[^>]*@click="setClView\('pot'\)">By client</);
    expect(seg).toMatch(/:aria-pressed="state\.cview === 'owner'"[^>]*@click="setClView\('owner'\)">By owner</);
  });

  it('has the Stage, Owner and Currency menus as listboxes, Stage multiple', () => {
    for (const [label, name] of [['Stage', 'clstage'], ['Owner', 'clowner'], ['Currency', 'clcur']]) {
      expect(panel, label).toContain('aria-label="' + label + '" @keydown="onListKeydown"');
      expect(panel, name).toContain("toggleMenu('" + name + "')");
      expect(panel, name).toContain("openMenu === '" + name + "'");
    }
    expect(panel).toMatch(/role="listbox" aria-multiselectable="true" aria-label="Stage"/);
    expect(panel.slice(0, panel.indexOf('<!-- By owner -->')).match(/role="listbox"/g).length).toBe(3);
    expect(panel).toContain('@click="toggleClStage(s)"');
    expect(panel).toContain('@click="setClOwner(o.id)"');
    expect(panel).toContain('@click="setClCurrency(c)"');
  });

  it('draws the By owner table with its columns, avatar, share, total row and the no-target sentence', () => {
    expect(owner).toContain('<table class="pr-cl-table pr-cl-owners-table"');
    const head = owner.slice(owner.indexOf('<thead>'), owner.indexOf('</thead>'));
    for (const [cls, text] of [['pr-cl-name', 'Account owner'], ['pr-cl-deals', 'Deals'], ['pr-cl-committed', 'Committed'],
      ['pr-cl-anticipated', 'Anticipated'], ['pr-cl-share', 'Share of Total amount']]) {
      expect(head, cls).toMatch(new RegExp('<th[^>]*class="' + cls + '"[^>]*>\\s*' + text + '\\s*</th>'));
    }
    expect(head).toMatch(/<th[^>]*class="pr-cl-total"[^>]*>\{\{ clTotalHead \}\}<\/th>/);
    for (const b of ['{{ o.initials }}', '{{ o.ownerName }}', '{{ o.deals }}', '{{ o.committedText }}', '{{ o.anticipatedText }}',
      '{{ clTot(o) }}', '{{ o.share }}%', 'Total · Pipeline {{ state.year }}', '{{ clTot(ownerModel.total) }}',
      'POT targets are per client, so By owner has no target column']) expect(owner, b).toContain(b);
    expect(owner).toContain('v-for="o in ownerModel.rows"');
    expect(owner).not.toMatch(/POT target</);
  });

  it('says so when the filters hide every deal, in both views, and keeps the control row', () => {
    expect(panel.match(/No deals match the filters\./g).length).toBeGreaterThanOrEqual(2);
    expect(panel).toContain('v-if="clEmptyFiltered"');
    expect(panel).toContain('@click="clearClFilters"');
    // the control row is outside the empty message
    const msg = panel.indexOf('v-if="clEmptyFiltered"');
    expect(panel.indexOf('class="pr-cl-control"', msg)).toBeGreaterThan(msg);
  });

  it('draws one card per POT below 768px in place of the table, one open at a time, text only', () => {
    const cards = panel.slice(panel.indexOf('pr-cl-card pr-cl-phone"'), panel.indexOf('<!-- By client -->'));
    expect(panel).toMatch(/<div v-else-if="phone" class="pr-card pr-cl-card pr-cl-phone">/);
    expect(panel.indexOf('<!-- By client -->')).toBeGreaterThan(panel.indexOf('pr-cl-phone'));
    expect(cards).toContain('v-for="r in clientsModel.rows"');
    expect(cards).toMatch(/<button[^>]*class="pr-cl-card-toggle"[^>]*:aria-expanded="isClOpen\('pot:' \+ r\.potId\)"/);
    expect(cards).toContain('@click="toggleClCard(');
    for (const b of ['{{ r.name }}', '{{ clTot(r) }}', '{{ r.targetText }}', '{{ r.achievementPct }}%', '{{ noPotSub }}', '{{ p.name }}']) {
      expect(cards, b).toContain(b);
    }
    expect(panel).not.toMatch(/v-html|innerHTML/);
  });

  it('shows the weights note, only in Weighted, in the head of the tab and no "Real values" note in any reading', () => {
    expect(panel).not.toContain('Real values · weighting not applied here yet');
    expect(panel).toContain('<span v-if="clWeights" class="pr-cl-note">{{ clWeightsNote }}</span>');
    expect(panel.indexOf('clWeightsNote')).toBeLessThan(panel.indexOf('Clients view'));
  });

  it('pins the new column and card classes in the stylesheet, on tokens', () => {
    for (const col of ['share']) expect(css, col).toContain('.pr-cl-table .pr-cl-' + col);
    for (const c of ['.pr-cl-controls', '.pr-cl-cards', '.pr-cl-card-toggle', '.pr-cl-avatar']) expect(css, c).toContain(c);
    expect(css).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
  });
});

describe('pipeline-reporting Clients tab, By owner and filters behaviour', () => {
  const src = readFileSync('js/pages/pipeline-reporting.js', 'utf8');
  const apiStub = {};
  let opts;
  const loadOpts = () => {
    let o = null;
    const app = { component() { return app; }, mount() { return app; } };
    new Function('Vue', 'window', 'document', 'initNav', 'Api', src)({ createApp(x) { o = x; return app; } }, window, document, () => null, apiStub);
    return o;
  };
  const D = (name, stage, feeEur, over = {}) => ({
    costGridId: 'cg-' + name, versionId: 'v-' + name, proposalName: name, versionLabel: 'v1', stage, clientId: 'c1', clientName: 'Acme',
    clientGroupId: null, ownerId: 'o1', ownerName: 'Ada Lovelace', currency: 'EUR', currencyRate: 1, feeOriginal: feeEur, feeEur, ...over,
  });
  const deals = [
    D('a', 'Committed', 100), D('b', 'Anticipated', 50, { ownerId: 'o2', ownerName: 'Bob Roe' }),
    D('c', 'SIP', 30, { currency: 'GBP', feeOriginal: 26, currencyRate: 1.15 }), D('d', 'Canceled', 999),
  ];
  const potsAnswer = { asOf: '2026-12-23', snapshotId: null, pots: [], clientGroups: {} };
  function instance(extra = {}) {
    const ctx = {
      state: { year: 2027, asOf: 'today', compare: null, reading: 'total', tab: 'clients', cview: 'pot', mov: 'between', evo: { view: 'stacked', mix: false, onRequest: false, lost: false } },
      syncUrl: vi.fn(), _lastUrl: { year: 2027 }, currencies: [], loading: false, now: { target: { amount: 1000 } }, nowDeals: { deals },
      clientsPots: potsAnswer, clientsKey: '2027|today', clientsLoading: false, clientsError: null, phone: false, openMenu: null,
      clientFilters: { stages: [], ownerId: null, currency: null }, clExpanded: {}, $refs: {}, $nextTick: (f) => f(),
      ...extra,
    };
    for (const [k, f] of Object.entries(opts.methods)) if (!(k in ctx)) ctx[k] = f.bind(ctx);
    for (const [k, f] of Object.entries(opts.computed)) if (!(k in ctx)) Object.defineProperty(ctx, k, { get: () => f.call(ctx), configurable: true });
    return ctx;
  }
  beforeEach(async () => {
    await import('./pipeline-reporting-view.js');
    await import('./pipeline-year.js');
    await import('./pipeline-clients.js');
    opts = loadOpts();
  });

  it('setClView writes cview to the state and the URL, ignores the current and unknown views', () => {
    const ctx = instance();
    ctx.setClView('owner');
    expect(ctx.state.cview).toBe('owner');
    expect(ctx._lastUrl.cview).toBe('owner');
    expect(ctx.syncUrl).toHaveBeenCalledTimes(1);
    ctx.setClView('owner');
    ctx.setClView('nope');
    expect(ctx.syncUrl).toHaveBeenCalledTimes(1);
    ctx.setClView('pot');
    expect(ctx.state.cview).toBe('pot');
    expect(ctx._lastUrl.cview).toBeNull();
    expect(ctx.syncUrl).toHaveBeenCalledTimes(2);
  });

  it('By owner has one row per owner and the filters change its rows and total', () => {
    const ctx = instance({ state: { ...instance().state, cview: 'owner' } });
    expect(ctx.ownerModel.rows.map(r => r.ownerName)).toEqual(['Ada Lovelace', 'Bob Roe']);
    expect(ctx.ownerModel.total.deals).toBe(3);
    ctx.setClOwner('o2');
    expect(ctx.ownerModel.rows.map(r => r.ownerName)).toEqual(['Bob Roe']);
    expect(ctx.ownerModel.total.total).toBe(50);
  });

  it('the Stage filter is multiple and toggles, All clears it', () => {
    const ctx = instance();
    ctx.toggleClStage('Committed');
    ctx.toggleClStage('SIP');
    expect(ctx.clientFilters.stages).toEqual(['Committed', 'SIP']);
    expect(ctx.clientsModel.total.total).toBe(130);
    ctx.toggleClStage('Committed');
    expect(ctx.clientFilters.stages).toEqual(['SIP']);
    ctx.clearClStages();
    expect(ctx.clientFilters.stages).toEqual([]);
  });

  it('Owner and Currency are single choices that close their menu; a second pick replaces the first', () => {
    const ctx = instance({ openMenu: 'clowner' });
    ctx.setClOwner('o1');
    expect(ctx.clientFilters.ownerId).toBe('o1');
    expect(ctx.openMenu).toBeNull();
    ctx.setClOwner(null);
    expect(ctx.clientFilters.ownerId).toBeNull();
    ctx.setClCurrency('GBP');
    expect(ctx.clientFilters.currency).toBe('GBP');
    expect(ctx.clientsModel.total.total).toBe(30);
    ctx.setClCurrency('EUR');
    expect(ctx.clientFilters.currency).toBe('EUR');
  });

  it('a filter changes rows and totals and not the control row', () => {
    const ctx = instance();
    const before = ctx.clientsModel.control;
    ctx.setClCurrency('GBP');
    expect(ctx.clientsModel.total.total).toBe(30);
    expect(ctx.clientsModel.control).toEqual(before);
  });

  it('the menus offer what the open deals contain, and read their choice', () => {
    const ctx = instance();
    expect(ctx.clientOptions.stages).toEqual(['Committed', 'Anticipated', 'SIP']);
    expect(ctx.clientOptions.owners).toEqual([{ id: 'o1', name: 'Ada Lovelace' }, { id: 'o2', name: 'Bob Roe' }]);
    expect(ctx.clientOptions.currencies).toEqual(['EUR', 'GBP']);
    expect([ctx.clStageLabel, ctx.clOwnerLabel, ctx.clCurrencyLabel]).toEqual(['All', 'All', 'All']);
    ctx.toggleClStage('SIP');
    ctx.setClOwner('o2');
    ctx.setClCurrency('GBP');
    expect([ctx.clStageLabel, ctx.clOwnerLabel, ctx.clCurrencyLabel]).toEqual(['SIP', 'Bob Roe', 'GBP']);
    ctx.toggleClStage('Committed');
    expect(ctx.clStageLabel).toBe('2 stages');
    expect(ctx.clFiltered).toBe(true);
    ctx.clearClFilters();
    expect(ctx.clientFilters).toEqual({ stages: [], ownerId: null, currency: null });
    expect(ctx.clFiltered).toBe(false);
  });

  it('clEmptyFiltered is true only when a filter hides every deal', () => {
    const ctx = instance();
    expect(ctx.clEmptyFiltered).toBe(false);
    ctx.setClOwner('o2');
    expect(ctx.clEmptyFiltered).toBe(false);
    ctx.setClCurrency('GBP');
    expect(ctx.clEmptyFiltered).toBe(true);
    ctx.clearClFilters();
    expect(ctx.clEmptyFiltered).toBe(false);
  });

  it('the By owner phrase is not shown as a number and Weighted does not change the amounts', () => {
    const ctx = instance();
    const total = ctx.clientsModel.total.total;
    ctx.state = { ...ctx.state, reading: 'weighted' };
    expect(ctx.clientsModel.total.total).toBe(total);
  });

  it('a phone card opens one at a time and a second tap closes it', () => {
    const ctx = instance({ phone: true });
    ctx.toggleClCard('pot:p1');
    expect(ctx.isClOpen('pot:p1')).toBe(true);
    ctx.toggleClCard('nopot');
    expect(ctx.isClOpen('pot:p1')).toBe(false);
    expect(ctx.isClOpen('nopot')).toBe(true);
    ctx.toggleClCard('nopot');
    expect(ctx.clExpanded).toEqual({});
  });

  it('closeMenu returns the focus to the button of each Clients menu', () => {
    const btn = (n) => ({ focus: vi.fn(), n });
    const refs = { clStageBtn: btn('s'), clOwnerBtn: btn('o'), clCurBtn: btn('c') };
    for (const [menu, ref] of [['clstage', 'clStageBtn'], ['clowner', 'clOwnerBtn'], ['clcur', 'clCurBtn']]) {
      const ctx = instance({ openMenu: menu, $refs: refs });
      ctx.closeMenu(true);
      expect(refs[ref].focus, menu).toHaveBeenCalled();
    }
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

describe('pipeline-reporting.html Clients tab, POT actions, Days in stage source', () => {
  const at = page.indexOf('id="pr-panel-clients"');
  const panel = page.slice(at, page.indexOf('id="pr-panel-snapshots"'));
  const table = panel.slice(panel.indexOf('<!-- By client -->'));
  const phoneCards = panel.slice(panel.indexOf('pr-cl-card pr-cl-phone"'), panel.indexOf('<!-- By client -->'));
  const potRow = table.slice(table.indexOf('v-for="r in clientsModel.rows"'), table.indexOf('<!-- special POTs'));
  const specialRow = table.slice(table.indexOf('v-for="s in clientsModel.specials"'), table.indexOf('<!-- deals whose client'));
  const noPotRow = table.slice(table.indexOf('<!-- deals whose client'), table.indexOf('<tfoot>'));

  it('heads the table with an Actions column and a Days in stage column in both proposal tables', () => {
    const head = table.slice(table.indexOf('<thead>'), table.indexOf('</thead>'));
    expect(head).toMatch(/<th[^>]*class="pr-cl-actions"[^>]*>\s*<span class="visually-hidden">Actions<\/span>\s*<\/th>/);
    expect(table.match(/<th scope="col" class="pr-cl-days">Days in stage<\/th>/g)).toHaveLength(2);
    expect(table.match(/<td class="pr-cl-days" :title="p\.daysTitle">\{\{ p\.daysText \}\}<\/td>/g)).toHaveLength(2);
    expect(table).not.toContain('<td colspan="6">');
  });

  it('gives a client or group POT row only POT details, in a cell that does not open the row', () => {
    expect(/<td[^>]*class="pr-cl-actions"[^>]*>/.exec(potRow)).not.toBeNull();
    // the row toggle is a different element: the cell is a sibling of the th that holds it
    expect(potRow.indexOf('class="pr-cl-actions"')).toBeGreaterThan(potRow.indexOf('</th>'));
    const det = /<button[^>]*@click\.stop="openPotDetails\(r\.potId, \$event\)"[^>]*>\s*POT details\s*<\/button>/.exec(potRow);
    expect(det).not.toBeNull();
    expect(det[0]).toContain('@keydown.enter.stop');
    expect(det[0]).toContain('@keydown.space.stop');
    expect(potRow.match(/<button[^>]*class="pr-cl-act"/g)).toHaveLength(1);
    expect(page).not.toContain('Linked projects');
    expect(page).not.toContain('clProjBtn-');
    expect(page).not.toContain('clMenuStyle');
  });

  it('gives the truncated name and sub line of a POT row of the table their full text as title', () => {
    expect(potRow).toContain('<span class="pr-cl-title" :title="r.name">{{ r.name }}</span>');
    expect(potRow).toContain('<span class="pr-cl-sub-line" :title="r.sub">{{ r.sub }}</span>');
  });

  it('draws no listbox in the POT rows and no raw html in the panel', () => {
    expect(potRow).not.toContain('role="listbox"');
    expect(panel).not.toMatch(/v-html|innerHTML/);
  });

  it('gives a special POT only POT details, and No POT and the total row no action', () => {
    expect(specialRow).toMatch(/class="pr-cl-actions"/);
    expect(specialRow).toContain('@click.stop="openPotDetails(s.potId, $event)"');
    expect(specialRow).not.toContain('role="listbox"');
    expect(noPotRow).toMatch(/<td class="pr-cl-actions"><\/td>/);
    expect(noPotRow).not.toContain('openPotDetails');
    const foot = table.slice(table.indexOf('<tfoot>'), table.indexOf('</tfoot>'));
    expect(foot).toMatch(/<td class="pr-cl-actions"><\/td>/);
    expect(foot).not.toContain('openPotDetails');
  });

  it('makes the proposal name a link to its cost grid, also under No POT', () => {
    const links = table.match(/<th scope="row" class="pr-cl-prop"><a :href="p\.href" target="_blank" rel="noopener" title="Open in the cost grid">\{\{ p\.name \}\}<\/a><\/th>/g);
    expect(links).toHaveLength(2);
  });

  it('shows the open phone card the POT details button only and Owner and days in stage per proposal', () => {
    expect(phoneCards).toContain('openPotDetails(r.potId, $event)');
    expect(phoneCards).not.toContain('toggleMenu(');
    expect(phoneCards).not.toContain('role="listbox"');
    expect(phoneCards).toMatch(/class="pr-cl-pactions"/);
    expect(phoneCards).toContain('{{ phoneDays(p) }}');
    expect(phoneCards).toMatch(/<a :href="p\.href"[^>]*title="Open in the cost grid"[^>]*>\{\{ p\.name \}\}<\/a>/);
    expect(phoneCards).not.toMatch(/v-html|innerHTML/);
  });

  it('pins the new column and action classes in the stylesheet, on tokens, with 44px phone buttons', () => {
    for (const col of ['days', 'actions']) expect(css, col).toContain('.pr-cl-table .pr-cl-' + col);
    expect(css).not.toContain('has-menu');
    expect(page).not.toContain('has-menu');
    expect(css).toMatch(/not\(\.pr-cl-owners-table\)\s*\{\s*min-width: 1020px/);
    expect(css).toMatch(/\.pr-cl-table \.pr-cl-actions\s*\{\s*width: 110px/);
    for (const c of ['.pr-cl-act', '.pr-cl-acts', '.pr-cl-pactions', '.pr-cl-status']) expect(css, c).toContain(c);
    for (const c of ['.pr-cl-proj', '.pr-cl-menu-empty', 'pr-menu-clproj', 'position: fixed; width: 320px']) expect(css, c).not.toContain(c);
    expect(css).toMatch(/\.pr-cl-pactions \.pr-cl-act\s*\{[^}]*min-height: 44px/);
    expect(css).toMatch(/\.pr-cl-status\.is-at-risk\s*\{[^}]*var\(--status-at-risk-bg\)/);
    expect(css).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
  });

  it('passes stageSince to clientsByPot and has no trace of the removed Linked projects menu', () => {
    const script = readFileSync('js/pages/pipeline-reporting.js', 'utf8');
    expect(script).toContain('stageSince: this.clientsPots.stageSince');
    for (const gone of ['projectsByPot', 'potProjects', 'clMenuStyle', 'placeClMenu', 'onClMenuMove', '_onClMenuMove', 'clproj:']) {
      expect(script, gone).not.toContain(gone);
    }
    expect(script).toContain('Only one .pr-listbox exists at a time');
  });
});

describe('pipeline-reporting Clients tab, POT actions behaviour', () => {
  const src = readFileSync('js/pages/pipeline-reporting.js', 'utf8');
  let opts;
  const loadOpts = () => {
    let o = null;
    const app = { component() { return app; }, mount() { return app; } };
    new Function('Vue', 'window', 'document', 'initNav', 'Api', src)({ createApp(x) { o = x; return app; } }, window, document, () => null, {});
    return o;
  };
  function instance(extra = {}) {
    const ctx = {
      state: { year: 2027, asOf: 'today', tab: 'clients', cview: 'pot' }, openMenu: null, clExpanded: {}, loading: false, currencies: [], potDrawer: { open: false, potId: null }, drawer: { open: false },
      clientsPots: null, clientsKey: null, nowDeals: null, now: null, clientFilters: { stages: [], ownerId: null, currency: null },
      $refs: {}, $nextTick: (f) => f(), $el: document.body, ...extra,
    };
    for (const [k, f] of Object.entries(opts.methods)) if (!(k in ctx)) ctx[k] = f.bind(ctx);
    for (const [k, f] of Object.entries(opts.computed)) if (!(k in ctx)) Object.defineProperty(ctx, k, { get: () => f.call(ctx), configurable: true });
    return ctx;
  }
  beforeEach(async () => {
    await import('./pipeline-reporting-view.js');
    await import('./pipeline-year.js');
    await import('./pipeline-clients.js');
    opts = loadOpts();
    document.body.innerHTML = '';
  });

  it('maps a project status to a class and writes the days of a phone proposal', () => {
    const ctx = instance();
    expect(ctx.projectStatusClass('Started At Risk')).toBe('is-at-risk');
    expect(ctx.projectStatusClass('Put on hold')).toBe('is-on-hold');
    expect(ctx.projectStatusClass('Completed')).toBe('is-completed');
    expect(ctx.projectStatusClass('Started')).toBe('is-started');
    expect(ctx.projectStatusClass('Not started yet')).toBe('is-not-started');
    expect(ctx.projectStatusClass(undefined)).toBe('is-not-started');
    expect(ctx.phoneDays({ daysText: '47 days' })).toBe('47 days in stage');
    expect(ctx.phoneDays({ daysText: '1 day' })).toBe('1 day in stage');
    expect(ctx.phoneDays({ daysText: '—' })).toBe('Days in stage not recorded');
  });

  it('a click that starts an action leaves the opened row alone (Review Focus 4)', () => {
    const ctx = instance({ clExpanded: { 'pot:p1': true } });
    ctx.openPotDetails('p1', { currentTarget: document.createElement('button') });
    expect(ctx.openMenu).toBeNull();
    expect(ctx.clExpanded).toEqual({ 'pot:p1': true });
  });

  it('Esc closes a filter menu and puts the focus back on its button', () => {
    const btn = document.createElement('button');
    document.body.appendChild(btn);
    const ctx = instance({ $refs: { clCurBtn: btn } });
    ctx.toggleMenu('clcur', { currentTarget: btn });
    expect(ctx.openMenu).toBe('clcur');
    expect(document.activeElement).not.toBe(btn);
    ctx.closeMenu(true);
    expect(ctx.openMenu).toBeNull();
    expect(document.activeElement).toBe(btn);
  });

  it('a second click on the button closes the menu and keeps the focus there', () => {
    const btn = document.createElement('button');
    document.body.appendChild(btn);
    const ctx = instance({ $refs: { clCurBtn: btn } });
    ctx.toggleMenu('clcur', { currentTarget: btn });
    ctx.toggleMenu('clcur', { currentTarget: btn });
    expect(ctx.openMenu).toBeNull();
    expect(document.activeElement).toBe(btn);
  });
});

describe('pipeline-reporting.html POT details drawer source', () => {
  const script = readFileSync('js/pages/pipeline-reporting.js', 'utf8').replace(/\r\n/g, '\n');
  const at = page.indexOf('<!-- POT details drawer -->');
  const drawer = at < 0 ? '' : page.slice(at, page.indexOf('<!-- /pot drawer -->'));

  it('is a modal dialog labelled by the POT name, on its own scrim, closed by the scrim, Esc and the X', () => {
    expect(at).toBeGreaterThan(-1);
    const dlg = /<aside[^>]*class="pr-drawer pr-pot-drawer"[^>]*>/.exec(drawer);
    expect(dlg).not.toBeNull();
    expect(dlg[0]).toContain('role="dialog"');
    expect(dlg[0]).toContain('aria-modal="true"');
    expect(dlg[0]).toContain('aria-labelledby="pr-pot-title"');
    expect(dlg[0]).toContain('@keydown="onPotKeydown"');
    expect(drawer).toMatch(/class="pr-drawer-scrim"[^>]*@mousedown\.self="closePotDetails\(true\)"/);
    expect(drawer).toMatch(/id="pr-pot-title"[^>]*>\{\{ potDrawerModel\.name \}\}/);
    expect(drawer).toMatch(/class="pr-drawer-back"[^>]*ref="potBack"[^>]*>[\s\S]*?<span>Clients<\/span>/);
    expect(drawer).toMatch(/class="pr-drawer-close"[^>]*ref="potClose"[^>]*aria-label="Close"/);
  });

  it('heads it with the year, the name, the kind pill and the members, and has no Edit or Delete', () => {
    expect(drawer).toContain('POT · Pipeline {{ state.year }}');
    expect(drawer).toMatch(/<span class="pr-cl-kind" :class="'is-' \+ potDrawerModel\.kind">/);
    expect(drawer).toContain('{{ potDrawerModel.memberText }}');
    expect(drawer).not.toMatch(/Edit|Delete/);
  });

  it('shows the achievement, the C/A/E/SIP bar, the three boxes, the proposals and the target history', () => {
    expect(drawer).toContain('of {{ potDrawerModel.targetText }} target reached by Committed + Anticipated');
    for (const s of ['c', 'a', 'e', 's']) expect(drawer, s).toContain(`potDrawerModel.bar.${s}`);
    for (const [k, stage] of [['c', 'committed'], ['a', 'anticipated'], ['e', 'expected'], ['s', 'sip']]) expect(css, stage).toContain('.pr-pot-bar-' + k + ' { height: 100%; background: var(--pipeline-' + stage + '-color); }');
    expect(drawer).toContain('Gap to target');
    expect(drawer).toContain('Over target');
    expect(drawer).toContain('Proposals · {{ potDrawerModel.proposals.length }}');
    expect(drawer).toContain('<section v-if="potDrawerModel.kind !== \'special\'" class="pr-pot-props" aria-label="Proposals">');
    expect(drawer).toMatch(/<a :href="p\.href" target="_blank" rel="noopener" title="Open in the cost grid">\{\{ p\.name \}\}<\/a>/);
    expect(drawer).toContain('Target history');
    expect(drawer).toContain('{{ h.fromText }} → {{ h.toText }}');
    expect(drawer).toContain('{{ h.note }}');
    expect(drawer).toContain('{{ h.by }}');
  });

  it('lists under each proposal its projects with the status, the reporting link and the programme link, as text', () => {
    const list = drawer.slice(drawer.indexOf('<ul v-if="p.projects.length"'), drawer.indexOf('</ul>', drawer.indexOf('<ul v-if="p.projects.length"')));
    expect(list).toContain('v-for="pr in p.projects"');
    expect(list).toContain('{{ pr.label }}');
    expect(list).toMatch(/<span class="pr-cl-status" :class="projectStatusClass\(pr\.status\)">\{\{ pr\.status \}\}<\/span>/);
    expect(list).toMatch(/<a :href="pr\.href" target="_blank" rel="noopener"[^>]*>Reporting ↗<\/a>/);
    expect(list).toMatch(/<a v-if="pr\.program" :href="pr\.program\.href" target="_blank" rel="noopener"[^>]*>Program: \{\{ pr\.program\.name \}\} ↗<\/a>/);
    expect(script).toContain("projects: this.clientsPots.projects || []");
    for (const c of ['.pr-pot-projects', '.pr-pot-project', '.pr-pot-project-link']) expect(css, c).toContain(c);
    expect(css).toMatch(/\.pr-pot-projects\s*\{[^}]*list-style: disc[^}]*gap: 12px/);
    expect(css).toMatch(/\.pr-pot-project\s*\{[^}]*display: list-item/);
  });

  it('says that filters are not applied only with a filter active, and shows no Over target without a target', () => {
    expect(drawer).toMatch(/<p v-if="clFiltered"[^>]*>Filters are not applied here\.<\/p>/);
    expect(drawer).toContain('potHasTarget');
    expect(drawer).toMatch(/v-if="potHasTarget && potDrawerModel\.over > 0"/);
  });

  it('binds every datum as text, and takes the model from the unfiltered deals', () => {
    expect(page).not.toContain('v-html');
    expect(script).not.toMatch(/innerHTML/);
    expect(script).toMatch(/window\.potDetails\(\{[\s\S]*deals: this\.nowDeals\.deals/);
    expect(script).not.toMatch(/potDetails\(\{[^}]*filters/);
  });

  it('keeps the CSS on tokens', () => {
    expect(css).toContain('.pr-pot-drawer');
    expect(css).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
  });
});

describe('pipeline-reporting POT details drawer behaviour', () => {
  const src = readFileSync('js/pages/pipeline-reporting.js', 'utf8');
  let opts;
  const loadOpts = () => {
    let o = null;
    const app = { component() { return app; }, mount() { return app; } };
    new Function('Vue', 'window', 'document', 'initNav', 'Api', src)({ createApp(x) { o = x; return app; } }, window, document, () => null, {});
    return o;
  };
  const deal = (id, clientId, stage, fee, extra = {}) => ({
    costGridId: id, versionId: 'v' + id, clientId, clientName: 'Client ' + clientId, stage, feeEur: fee, currency: 'EUR', feeOriginal: fee,
    proposalName: 'P' + id, ownerId: 'o1', ownerName: 'Ann', ...extra,
  });
  const POTS = [
    { id: 'pot1', kind: 'client', name: 'Acme POT', clientId: 'c1', target: 1000, history: [], memberNames: [] },
    { id: 'pot0', kind: 'client', name: 'Zero POT', clientId: 'c2', target: 0, history: [], memberNames: [] },
    { id: 'potn', kind: 'client', name: 'Open POT', clientId: 'c3', target: null, history: [], memberNames: [] },
  ];
  const DEALS = [deal('a', 'c1', 'Committed', 300), deal('b', 'c1', 'Anticipated', 200), deal('c', 'c1', 'Expected', 100, { ownerId: 'o2', ownerName: 'Bob' }),
    deal('z', 'c2', 'Committed', 400), deal('n', 'c3', 'Committed', 50)];
  function instance(extra = {}) {
    const ctx = {
      state: { year: 2027, asOf: 'today', compare: null, tab: 'clients', cview: 'pot' }, openMenu: null, clExpanded: {}, loading: false, currencies: [],
      clientsPots: { pots: POTS, clientGroups: {}, stageSince: {}, projects: [] }, clientsKey: '2027|today', nowDeals: { deals: DEALS }, now: null,
      clientFilters: { stages: [], ownerId: null, currency: null }, potDrawer: { open: false, potId: null },
      drawer: { open: false, loading: false, error: '', costGridId: null, answer: null }, pinnedDetail: null, hoverDetail: null,
      statusMessage: '', retryMessage: '', targets: {}, snapshots: [], years: [], failedMonthEnd: null,
      _dealToken: 0, $refs: {}, $nextTick: (f) => f(), $el: document.body, ...extra,
    };
    for (const [k, f] of Object.entries(opts.methods)) if (!(k in ctx)) ctx[k] = f.bind(ctx);
    for (const [k, f] of Object.entries(opts.computed)) if (!(k in ctx)) Object.defineProperty(ctx, k, { get: () => f.call(ctx), configurable: true });
    return ctx;
  }
  beforeEach(async () => {
    await import('./pipeline-reporting-view.js');
    await import('./pipeline-year.js');
    await import('./pipeline-clients.js');
    opts = loadOpts();
    document.body.innerHTML = '';
  });

  it('opens on the POT, stores the button, and has no model until it is open', () => {
    const ctx = instance();
    expect(ctx.potDrawerModel).toBeNull();
    const btn = document.createElement('button');
    ctx.openPotDetails('pot1', { currentTarget: btn });
    expect(ctx.potDrawer).toEqual({ open: true, potId: 'pot1' });
    expect(ctx._potOrigin).toBe(btn);
    expect(ctx.potDrawerModel.name).toBe('Acme POT');
  });

  it('builds the figures from the unfiltered deals: a filter that hides a deal does not change the drawer (T3-R1)', () => {
    const ctx = instance({ clientFilters: { stages: [], ownerId: 'o1', currency: null } });
    ctx.openPotDetails('pot1', { currentTarget: document.createElement('button') });
    expect(ctx.clFiltered).toBe(true);
    // Bob's Expected deal is outside the filter and inside the drawer
    expect(ctx.potDrawerModel.expected).toBe(100);
    expect(ctx.potDrawerModel.proposals).toHaveLength(3);
    expect(ctx.potDrawerModel.committed).toBe(300);
    const plain = instance();
    plain.openPotDetails('pot1', { currentTarget: document.createElement('button') });
    expect(plain.clFiltered).toBe(false);
    expect(plain.potDrawerModel.expected).toBe(100);
  });

  it('has no target to be over with a target of 0 or none, and an Over target with a real one', () => {
    const z = instance();
    z.openPotDetails('pot0', { currentTarget: document.createElement('button') });
    expect(z.potDrawerModel.target).toBe(0);
    expect(z.potHasTarget).toBe(false);
    const n = instance();
    n.openPotDetails('potn', { currentTarget: document.createElement('button') });
    expect(n.potHasTarget).toBe(false);
    const ok = instance();
    ok.openPotDetails('pot1', { currentTarget: document.createElement('button') });
    expect(ok.potHasTarget).toBe(true);
  });

  it('Esc or the X closes it and the focus goes back to the POT details button; Tab stays inside', () => {
    document.body.innerHTML = '<button id="origin">POT details</button><div id="dlg"><button id="a">x</button><a id="b" href="#x">l</a></div>';
    const origin = document.getElementById('origin');
    const ctx = instance();
    ctx.openPotDetails('pot1', { currentTarget: origin });
    const dlg = document.getElementById('dlg');
    const press = (key, shiftKey = false) => {
      const e = { key, shiftKey, currentTarget: dlg, preventDefault: vi.fn(), stopPropagation: vi.fn() };
      ctx.onPotKeydown(e);
      return e;
    };
    document.getElementById('b').focus();
    expect(press('Tab').preventDefault).toHaveBeenCalled();
    expect(document.activeElement.id).toBe('a');
    expect(press('Tab', true).preventDefault).toHaveBeenCalled();
    expect(document.activeElement.id).toBe('b');
    press('Escape');
    expect(ctx.potDrawer.open).toBe(false);
    expect(document.activeElement).toBe(origin);
    ctx.openPotDetails('pot1', { currentTarget: origin });
    ctx.closePotDetails(true);
    expect(ctx.potDrawer.open).toBe(false);
    expect(document.activeElement).toBe(origin);
  });

  it('opening one drawer closes the other', async () => {
    const ctx = instance({ drawer: { open: true, loading: false, error: '', costGridId: 'x', answer: null } });
    ctx.openPotDetails('pot1', { currentTarget: document.createElement('button') });
    expect(ctx.drawer.open).toBe(false);
    expect(ctx.potDrawer.open).toBe(true);
    const ctx2 = instance();
    ctx2._historyCache = new Map();
    ctx2.openPotDetails('pot1', { currentTarget: document.createElement('button') });
    ctx2.loadDeal = vi.fn(async () => {});
    await ctx2.openDeal('cg-1', { currentTarget: document.createElement('button') });
    expect(ctx2.potDrawer.open).toBe(false);
    expect(ctx2.drawer.open).toBe(true);
  });

  it('a year or As of change closes it, the control used keeps the focus, no figure stays (Review Focus 5)', () => {
    document.body.innerHTML = '<button id="origin">POT details</button><button id="yearBtn">2027</button><button id="asOfBtn">Today</button>';
    const yearBtn = document.getElementById('yearBtn');
    const asOfBtn = document.getElementById('asOfBtn');
    const ctx = instance({ years: [{ year: 2027 }, { year: 2026 }], $refs: { yearBtn, asOfBtn } });
    ctx.load = vi.fn(async () => {});
    ctx.openMenu = 'year';
    ctx.openPotDetails('pot1', { currentTarget: document.getElementById('origin') });
    expect(ctx.potDrawerModel).not.toBeNull();
    ctx.openMenu = 'year';
    ctx.selectYear(2026);
    expect(ctx.potDrawer.open).toBe(false);
    expect(ctx.potDrawerModel).toBeNull();
    expect(document.activeElement).toBe(yearBtn);
    ctx.openPotDetails('pot1', { currentTarget: document.getElementById('origin') });
    ctx.openMenu = 'asof';
    ctx.selectAsOf('snap-1');
    expect(ctx.potDrawer.open).toBe(false);
    expect(ctx.potDrawerModel).toBeNull();
    expect(document.activeElement).toBe(asOfBtn);
  });

  it('shows no figure while the selection it belongs to is not the one loaded', () => {
    const ctx = instance();
    ctx.openPotDetails('pot1', { currentTarget: document.createElement('button') });
    expect(ctx.potDrawerModel).not.toBeNull();
    ctx.clientsKey = '2026|today';
    expect(ctx.potDrawerModel).toBeNull();
  });
});

describe('pipeline-reporting.html Phasing tab source', () => {
  const raw = rawReadFileSync('pipeline-reporting.html', 'utf8').replace(/\r\n/g, '\n');
  const script = readFileSync('js/pages/pipeline-reporting.js', 'utf8').replace(/\r\n/g, '\n');
  const at = page.indexOf('id="pr-panel-phasing"');
  const panel = page.slice(at, page.indexOf('id="pr-panel-snapshots"'));

  it('has a Phasing tabpanel between the Clients and Snapshots panels, shown with v-show', () => {
    expect(at).toBeGreaterThan(page.indexOf('id="pr-panel-clients"'));
    expect(at).toBeLessThan(page.indexOf('id="pr-panel-snapshots"'));
    const tag = page.slice(page.lastIndexOf('<div', at), page.indexOf('>', at) + 1);
    expect(tag).toContain('role="tabpanel"');
    expect(tag).toContain('aria-labelledby="pr-tab-phasing"');
    expect(tag).toContain("v-show=\"state.tab === 'phasing'\"");
  });

  it('makes Phasing selectable in the script and loads it through ensurePhasing and its own counter', () => {
    expect(script).toMatch(/TAB_SELECTABLE = \['overview', 'clients', 'phasing', 'snapshots'\]/);
    expect(script).toContain('async ensurePhasing()');
    expect(script).toContain('Api.pipelineReporting.phasing(');
    expect(script).toContain('this._phasingCounter = window.createRequestCounter()');
    expect(raw).toContain('<script type="module" src="js/lib/pipeline-phasing.js?v=3"></script>');
  });

  it('has the toolbar: Proposal | Project, four stage chips without Canceled, Client, POT, Clear and amounts', () => {
    expect(panel).toMatch(/role="group" aria-label="Phasing view"/);
    expect(panel).toContain("selectPhasingKind('proposal')");
    expect(panel).toContain("selectPhasingKind('project')");
    expect(panel).toContain('Proposal phasing');
    expect(panel).toContain('Project phasing');
    expect(panel).toContain('v-for="s in phStages"');
    expect(script).toMatch(/PH_STAGES = \['SIP', 'Expected', 'Anticipated', 'Committed'\]/);
    expect(panel).toContain("toggleMenu('phclient')");
    expect(panel).toContain("toggleMenu('phpot')");
    expect(panel).toMatch(/<button[^>]*v-if="phFilterCount[^"]*"[^>]*@click="clearPhFilters"/);
    expect(panel).toContain("selectPhasingAmounts('eur')");
    expect(panel).toContain("selectPhasingAmounts('orig')");
    expect(panel).toContain('All in EUR');
    expect(panel).toContain('Original currency');
    expect(panel).not.toContain('pr-ph-reserved');
    expect(panel).toContain('<span v-if="phWeights" class="pr-cl-note">{{ phWeightsNote }}</span>');
  });

  it('has the compact tablet toolbar: a Filters button with the count and a short not phased label', () => {
    expect(panel).toMatch(/class="pr-btn pr-ph-filters-btn"/);
    expect(panel).toContain('Filters · {{ phFilterCount }}');
    expect(panel).toMatch(/class="pr-ph-long">\{\{ phUndatedText \}\}</);
    expect(panel).toMatch(/class="pr-ph-short"[^>]*>\{\{ phUndated\.length \}\} not phased</);
  });

  it('shows the deals-without-dates button only in Proposal with N above zero, and closes its popover with Esc and focus back', () => {
    expect(panel).toMatch(/<button[^>]*v-if="state\.phk !== 'project' && phUndated\.length > 0"[^>]*@click="togglePhUndated"/);
    expect(panel).toMatch(/aria-haspopup="dialog"/);
    expect(panel).toContain('v-for="d in phUndated"');
    expect(panel).toContain('{{ d.name }}');
    expect(panel).toContain('{{ d.clientName }}');
    expect(panel).toContain('{{ d.stage }}');
    expect(panel).toContain('phFee(d)');
    expect(panel).toContain('target="_blank" rel="noopener"');
    expect(script).toContain('closePhUndated(');
  });

  it('draws the table with a sticky first column, the Total rows by currency, links and titled cells', () => {
    expect(panel).toContain('<table class="pr-ph-table"');
    expect(panel).toMatch(/<th[^>]*class="pr-ph-name"[^>]*>/);
    expect(panel).toContain("state.phk === 'project' ? 'Project · client' : 'Proposal · client'");
    expect(panel).toContain('v-for="t in phTotals"');
    expect(panel).toContain('v-for="r in phFiltered"');
    expect(panel).toMatch(/<a[^>]*:href="phLink\(r\)"[^>]*target="_blank" rel="noopener"/);
    expect(panel).toMatch(/<td[^>]*:title="phCellTitle\(r, m\)"/);
    expect(panel).toContain('{{ phCell(r, m) }}');
    expect(panel).toContain('Converted to € at the version rate');
    expect(panel).toContain("state.amt !== 'orig'");
    expect(css).toMatch(/\.pr-ph-table \.pr-ph-name\s*\{[^}]*position: sticky/);
    expect(css).not.toContain('.pr-ph-reserved');
  });

  it('has the loading, error, no-recording and empty states with their exact copy', () => {
    expect(panel).toMatch(/class="pr-skeleton"[^>]*aria-busy="true"/);
    expect(panel).toMatch(/class="pr-banner is-danger"[^>]*role="alert"/);
    expect(panel).toContain('@click="retryPhasing"');
    expect(panel).toContain('This snapshot has no phasing recorded.');
    expect(panel).toContain('No {{ state.phk === \'project\' ? \'projects\' : \'proposals\' }} in Pipeline {{ state.year }}.');
    expect(panel).toContain('No rows match the current filters.');
    expect(panel).toContain("{{ phFiltered.length }} of {{ phRows.length }} {{ state.phk === 'project' ? 'projects' : 'proposals' }} shown · rounded to the unit");
  });

  it('writes every text as a binding, never as markup, and has no export in the panel', () => {
    expect(panel).not.toContain('v-html');
    expect(panel).not.toContain('/api/exports');
    expect(panel).not.toMatch(/alert\(|confirm\(/);
  });

  it('keeps the no-recording message ahead of the error banner so Retry cannot be stuck behind a POT failure', () => {
    const noRec = panel.indexOf('v-else-if="phNoRecording && !error"');
    const err = panel.indexOf('v-else-if="(phasing.error || clientsError) && !error"');
    expect(noRec).toBeGreaterThan(-1);
    expect(err).toBeGreaterThan(-1);
    expect(noRec).toBeLessThan(err);
  });

  it('names a stage chip with its count after a comma for a screen reader', () => {
    expect(panel).toMatch(/class="pr-ph-chip"[^>]*:aria-label="s \+ ', ' \+ phCounts\[s\]"/);
  });

  it('lays the controls out as on PR-18: row 1 on top, the Forecast card, row 2 above the table', () => {
    const row1 = panel.indexOf('class="pr-ph-toolbar"');
    const seg = panel.indexOf('aria-label="Phasing view"');
    const undated = panel.indexOf('class="pr-ph-undated"');
    const note = panel.indexOf('{{ phWeightsNote }}');
    const forecast = panel.indexOf('aria-label="Forecast evolution"');
    const row2 = panel.indexOf('class="pr-ph-filterbar"');
    const chips = panel.indexOf('v-for="s in phStages"');
    const amounts = panel.lastIndexOf('aria-label="Amounts"');   // the row 2 switch; row 1 has a tablet copy
    const table = panel.indexOf('<table class="pr-ph-table"');
    expect(row1).toBeGreaterThan(-1);
    expect(row1).toBeLessThan(seg);
    expect(seg).toBeLessThan(undated);
    expect(undated).toBeLessThan(note);
    expect(note).toBeLessThan(forecast);
    expect(forecast).toBeLessThan(row2);
    expect(row2).toBeLessThan(chips);
    expect(chips).toBeLessThan(amounts);
    expect(amounts).toBeLessThan(table);
  });

  it('puts the currency switch in row 1 and opens the Filters panel under row 1 on a tablet (PR-23)', () => {
    // markup: a tablet copy of the switch in row 1, the Filters button controlling the row 2 element
    const row1 = panel.slice(panel.indexOf('class="pr-ph-toolbar"'), panel.indexOf('aria-label="Forecast evolution"'));
    expect(row1).toMatch(/class="md-seg pr-seg pr-ph-seg pr-ph-amt-top"[^>]*aria-label="Amounts"/);
    expect(row1).toContain('aria-controls="pr-ph-filterbar"');
    expect(panel).toMatch(/<div v-if="phRows\.length" id="pr-ph-filterbar" class="pr-ph-filterbar" :class="\{ 'is-open': phFiltersOpen \}">/);
    // row 2 is a sibling of the Forecast card and of the table card, not inside the card
    const bar = panel.indexOf('id="pr-ph-filterbar"');
    expect(panel.lastIndexOf('<div v-if="phRows.length" class="pr-card pr-ph-card">')).toBeGreaterThan(bar);
    expect(panel.slice(panel.lastIndexOf('<div v-if="phRows.length" class="pr-card pr-ph-card">') - 12)).not.toContain('pr-ph-filterbar');
    // css: desktop hides the copy; on a tablet the copy shows, row 2 is hidden until Filters opens it and sits right under row 1
    expect(css).toMatch(/\.pr-ph-amt-top\s*\{\s*display: none;/);
    const at = css.indexOf('@media (max-width: 1279.98px)', css.indexOf('.pr-ph-card {'));
    const tablet = css.slice(at, css.indexOf('@media (max-width: 767.98px)', at));
    expect(tablet).toMatch(/\.pr-ph-amt-top\s*\{\s*display: inline-flex;/);
    expect(tablet).toMatch(/\.pr-ph-filterbar\s*\{\s*display: none;\s*order: -1;/);
    expect(tablet).toMatch(/\.pr-ph-toolbar\s*\{\s*order: -2;/);
    expect(tablet).toMatch(/\.pr-ph-filterbar\.is-open\s*\{\s*display: flex;/);
    expect(tablet).toMatch(/\.pr-ph-filterbar > \.pr-ph-seg\s*[,{]/);   // the row 2 switch is hidden there
  });

  it('keeps the weights note visible on a tablet', () => {
    const tablet = css.slice(css.indexOf('@media (max-width: 1279.98px)', css.indexOf('.pr-ph-card')));
    const block = tablet.slice(0, tablet.indexOf('@media (max-width: 767.98px)'));
    expect(block).toContain('.pr-ph-label');   // the block is the tablet one
    expect(block).not.toContain('pr-cl-note');
  });

  it('draws the Forecast evolution as an SVG with a titled point per line and month and one legend entry per line', () => {
    const at = panel.indexOf('aria-label="Forecast evolution"');
    const card = panel.slice(panel.lastIndexOf('<section', at), panel.indexOf('</section>', at));
    expect(card).toContain('v-if="!phone && phRows.length && phForecast && state.phc !== \'svp\'"');
    expect(card).toContain('ref="phForecastCard"');
    expect(card).toContain('Forecast evolution');
    expect(card).toContain('all in EUR');
    expect(card).toMatch(/<svg[^>]*class="pr-ph-fc-svg"/);
    expect(card).toMatch(/v-for="p in phForecast\.points"/);
    expect(card).not.toContain('<title>');
    expect(card).toContain('v-for="m in phForecast.months"');
    expect(card).toContain('tabindex="0"');
    expect(card).toContain(':aria-label="m.ariaLabel"');
    expect(card).toContain('@mouseenter="showSvpHover(m, $event)"');
    expect(card).toContain('@focus="showSvpHover(m, $event)"');
    expect(card).toContain('@blur="hideSvpHover"');
    expect(card).toContain('id="pr-svp-pop"');
    expect(card).toContain('role="tooltip"');
    expect(card).toContain('{{ r.amountText }}');
    expect(card).not.toContain('v-html');
    expect(css).toMatch(/\.pr-ph-fc \{[^}]*position: relative/);
    expect(css).toMatch(/\.pr-ph-fc-pt \{[^}]*pointer-events: none/);
    expect(card).toMatch(/v-for="l in phForecast\.lines"/);
    expect(card).toContain('{{ l.label }}');
    expect(card).toContain('phForecast.mainSolidPath');
    expect(card).toContain('phForecast.mainDashedPath');
    expect(card).toContain('{{ phForecast.note }}');
    expect(card).not.toContain('v-html');
  });

  it('loads the Forecast module before the page script, at the page script and stylesheet versions of this cycle', () => {
    const mod = raw.indexOf('<script type="module" src="js/lib/pipeline-forecast-chart.js?v=2"></script>');
    expect(mod).toBeGreaterThan(-1);
    expect(mod).toBeLessThan(raw.indexOf('js/pages/pipeline-reporting.js?v=19'));
    expect(raw).toContain('css/pipeline-reporting.css?v=16');
  });

  it('reads the Forecast snapshots through the same counter and observes its card for the width', () => {
    expect(script).toContain('window.forecastWindow(');
    expect(script).toContain('this.readPhasing(');
    expect(script).toContain('new ResizeObserver');
    expect(script).toContain('phForecastCard');
  });

  describe('phone (below 768px, PR-23)', () => {
    const phoneAt = panel.indexOf('<template v-if="phone">');
    const phoneBlock = panel.slice(phoneAt);
    const sheetAt = phoneBlock.indexOf('class="pr-card pr-evo-detail is-sheet pr-ph-sheet"');
    const sheet = phoneBlock.slice(sheetAt);
    const phoneCss = css.slice(css.lastIndexOf('@media (max-width: 767.98px)'));

    it('draws neither the table nor the chart on a phone: the desktop block is under v-if="!phone"', () => {
      const wide = panel.indexOf('<template v-if="!phone">');
      expect(wide).toBeGreaterThan(-1);
      expect(wide).toBeLessThan(panel.indexOf('class="pr-ph-toolbar"'));
      expect(wide).toBeLessThan(panel.indexOf('<table class="pr-ph-table"'));
      expect(phoneAt).toBeGreaterThan(panel.indexOf('<table class="pr-ph-table"'));
      expect(phoneBlock).not.toContain('<table');
      expect(phoneBlock).not.toContain('pr-ph-fc');
    });

    it('has the Proposal phasing menu, the Filters button and the counter row, 44px high', () => {
      expect(phoneBlock).toMatch(/ref="phKindBtn"[^>]*@click="toggleMenu\('phkind'\)"|@click="toggleMenu\('phkind'\)"[^>]*ref="phKindBtn"/);
      expect(phoneBlock).toContain("openMenu === 'phkind'");
      expect(phoneBlock).toContain("pickPhKind('proposal')");
      expect(phoneBlock).toContain("pickPhKind('project')");
      expect(phoneBlock).toContain("phKind === 'project' ? 'Project phasing' : 'Proposal phasing'");
      expect(phoneBlock).toMatch(/<button[^>]*@click="openPhSheet\('filters', \$event\)"/);
      expect(phoneBlock).not.toContain('ref="phFiltersBtn"');
      expect(phoneBlock).not.toContain('ref="phUndatedPhoneBtn"');
      expect(phoneBlock).toMatch(/<button[^>]*v-if="phKind === 'proposal' && phUndated\.length > 0"[^>]*@click="openPhSheet\('undated', \$event\)"/);
      expect(phoneBlock).toContain('{{ phUndatedText }}');
      expect(phoneCss).toMatch(/\.pr-ph-phone-btn[^{]*\{[^}]*min-height: 44px/);
    });

    it('draws a bar per month with the compact amount, past months marked, 44px high, and the exact notes', () => {
      expect(phoneBlock).toContain('{{ state.year }} by month · all in EUR');
      expect(phoneBlock).toContain('Tap a month to see its proposals.<template v-if="phWeights">{{ \' \' + phWeightsNote }}</template>');
      expect(phoneBlock).not.toContain('Real values · weighting not applied here yet');
      expect(phoneBlock).toMatch(/v-for="b in phBars"/);
      expect(phoneBlock).toMatch(/class="pr-ph-bar"[^>]*:class="\{ 'is-past': b\.past \}"|:class="\{ 'is-past': b\.past \}"[^>]*class="pr-ph-bar"/);
      expect(phoneBlock).toContain('{{ phBarText(b) }}');
      expect(phoneBlock).toContain("@click=\"openPhSheet({ month: b.month }, $event)\"");
      expect(phoneBlock).toContain('No rows match the current filters.');
      expect(phoneBlock).toMatch(/No \{\{ state\.phk === 'project' \? 'projects' : 'proposals' \}\} in Pipeline \{\{ state\.year \}\}\./);
      expect(phoneCss).toMatch(/\.pr-ph-bar\s*\{[^}]*min-height: 44px/);
      expect(css).toMatch(/\.pr-ph-bar\.is-past[^{]*\{[^}]*var\(--/);
    });

    it('opens one bottom sheet for Filters, the undated list and a month, with a scrim, a close button and a dialog role', () => {
      expect(sheetAt).toBeGreaterThan(-1);
      expect(phoneBlock).toMatch(/<div v-if="phSheet" class="pr-sheet-scrim" @mousedown\.self="closePhSheet">/);
      expect(sheet).toContain('role="dialog"');
      expect(sheet).toContain('aria-modal="true"');
      expect(sheet).toContain('@keydown="onPhSheetKeydown"');
      expect(sheet).toMatch(/class="pr-evo-detail-close"[^>]*ref="phSheetClose"[^>]*@click="closePhSheet"|ref="phSheetClose"[^>]*@click="closePhSheet"/);
      // filters
      expect(sheet).toContain("phSheet === 'filters'");
      expect(sheet).toContain('v-for="s in phStages"');
      expect(sheet).toContain('togglePhStage(s)');
      expect(sheet).toContain('setPhClient(');
      expect(sheet).toContain('setPhPot(');
      expect(sheet).toContain("selectPhasingAmounts('eur')");
      expect(sheet).toContain("selectPhasingAmounts('orig')");
      expect(sheet).toContain('clearPhFilters');
      // undated list
      expect(sheet).toContain("phSheet === 'undated'");
      expect(sheet).toContain('v-for="d in phUndated"');
      expect(sheet).toContain('phUndatedLink(d)');
      // month proposals
      expect(sheet).toContain('v-for="r in phMonthRows"');
      expect(sheet).toContain(':href="phLink(r)"');
      expect(sheet).toContain('{{ r.clientName }}');
      expect(sheet).toContain('{{ r.stage }}');
      expect(sheet).toContain('{{ phSheetAmount(r) }}');
      expect(sheet.match(/target="_blank" rel="noopener"/g).length).toBeGreaterThanOrEqual(2);
      expect(phoneBlock).not.toContain('v-html');
      expect(phoneBlock).not.toMatch(/alert\(|confirm\(/);
    });

    it('gives the sheet controls 44px targets on tokens', () => {
      expect(phoneCss).toMatch(/\.pr-ph-sheet[^{]*(button|\.pr-option|\.pr-ph-chip)[^{]*\{[^}]*min-height: 44px/);
      expect(phoneCss).toMatch(/\.pr-ph-sheet-link[^{]*\{[^}]*min-height: 44px/);
    });
  });

  it('keeps the stylesheet on tokens with .pr-ph- classes', () => {
    expect(css).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
    expect(css).toMatch(/\.pr-ph-chip\.is-sip\s*\{[^}]*var\(--pipeline-sip-bg\)/);
    expect(css).toMatch(/\.pr-ph-scroll\s*\{[^}]*overflow-x: auto/);
  });
});

describe('pipeline-reporting Phasing tab behaviour', () => {
  const src = readFileSync('js/pages/pipeline-reporting.js', 'utf8');
  const apiStub = {};
  let opts;
  const loadOpts = () => {
    let o = null;
    const app = { component() { return app; }, mount() { return app; } };
    new Function('Vue', 'window', 'document', 'initNav', 'Api', src)({ createApp(x) { o = x; return app; } }, window, document, () => null, apiStub);
    return o;
  };
  const CUR = [{ code: 'EUR', symbol: '€', locale: 'it-IT' }, { code: 'GBP', symbol: '£', locale: 'en-GB' }, { code: 'JPY', symbol: '¥', locale: 'ja-JP' }];
  const MONTHS = Array.from({ length: 12 }, (_, i) => '2027-' + String(i + 1).padStart(2, '0'));
  const state = (over = {}) => ({ year: 2027, asOf: 'today', compare: null, reading: 'total', tab: 'phasing', cview: 'pot', mov: 'between', phk: 'proposal', amt: 'eur', evo: { view: 'stacked', mix: false, onRequest: false, lost: false }, ...over });
  const mo = (eur, orig = eur) => ({ hours: null, amountOriginal: orig, amountEur: eur });
  const entity = (name, stage, over = {}) => ({
    costGridId: 'cg-' + name, entityId: 'v-' + name, name, stage, currency: 'EUR', currencyRate: 1, phased: true,
    months: { '2027-01': mo(1000.4), '2027-02': mo(0) }, ...over,
  });
  const reading = (entities, over = {}) => ({ asOf: '2026-12-29', snapshotId: null, kind: 'proposal', phasingRecorded: true, months: MONTHS, entities, totals: {}, ...over });
  const deal = (name, over = {}) => ({ costGridId: 'cg-' + name, versionId: 'v-' + name, proposalName: name, stage: 'SIP', clientId: 'c1', clientName: 'Acme', ownerId: 'o1', ownerName: 'Ada', currency: 'EUR', currencyRate: 1, feeOriginal: 5000, feeEur: 5000, ...over });
  const potsAnswer = () => ({ asOf: '2026-12-29', snapshotId: null, pots: [], clientGroups: {} });
  const deferred = () => { let resolve, reject; const promise = new Promise((a, b) => { resolve = a; reject = b; }); return { promise, resolve, reject }; };

  function instance(extra = {}) {
    const ctx = {
      state: state(), syncUrl: vi.fn(), _lastUrl: { year: 2027 }, currencies: CUR, loading: false, now: null, nowDeals: null, snapshots: [],
      clientsPots: potsAnswer(), clientsKey: '2027|today', clientsLoading: false, clientsError: null, loadClients: vi.fn(),
      phasing: { cache: {}, loading: false, error: null }, phFilter: { stages: [], clientId: '', potId: '' },
      phUndatedOpen: false, phFiltersOpen: false, openMenu: null,
      _phasingCounter: window.createRequestCounter(), _phasingToken: 0, _clientsCounter: window.createRequestCounter(),
      $refs: {}, $nextTick: (f) => f(),
      ...extra,
    };
    for (const [k, f] of Object.entries(opts.methods)) if (!(k in ctx)) ctx[k] = f.bind(ctx);
    for (const [k, f] of Object.entries(opts.computed)) if (!(k in ctx)) Object.defineProperty(ctx, k, { get: () => f.call(ctx), configurable: true });
    return ctx;
  }
  beforeEach(async () => {
    await import('./pipeline-reporting-view.js');
    await import('./pipeline-year.js');
    await import('./pipeline-clients.js');
    await import('./money.js');
    await import('./pipeline-phasing.js');
    await import('./pipeline-forecast-chart.js');
    opts = loadOpts();
    apiStub.pipelineReporting = { phasing: vi.fn(async (year, asOf, kind) => reading([entity('A', 'SIP')], { kind })) };
  });

  it('ensurePhasing reads the year, As of and kind once and keeps the answer under year|asOf|kind', async () => {
    const ctx = instance({ state: state({ year: 2027, asOf: 'snap-1', phk: 'project' }) });
    await ctx.ensurePhasing();
    expect(apiStub.pipelineReporting.phasing).toHaveBeenCalledTimes(1);
    expect(apiStub.pipelineReporting.phasing).toHaveBeenCalledWith(2027, 'snap-1', 'project');
    expect(Object.keys(ctx.phasing.cache)).toEqual(['2027|snap-1|project']);
    expect(ctx.phasing.loading).toBe(false);
    expect(ctx.phasing.error).toBeNull();
    await ctx.ensurePhasing();
    expect(apiStub.pipelineReporting.phasing).toHaveBeenCalledTimes(1);
  });

  it('ensurePhasing waits for the page load and reads the POTs of the selection when it has none', async () => {
    const busy = instance({ loading: true });
    await busy.ensurePhasing();
    expect(apiStub.pipelineReporting.phasing).not.toHaveBeenCalled();
    const noPots = instance({ clientsPots: null, clientsKey: null });
    await noPots.ensurePhasing();
    expect(noPots.loadClients).toHaveBeenCalledTimes(1);
    const have = instance();
    await have.ensurePhasing();
    expect(have.loadClients).not.toHaveBeenCalled();
  });

  it('does not read a snapshot that recorded no phasing and says so', async () => {
    const ctx = instance({ state: state({ asOf: 's1' }), snapshots: [{ id: 's1', asOf: '2026-10-31', kind: 'month_end', phasingRecorded: false }] });
    await ctx.ensurePhasing();
    expect(apiStub.pipelineReporting.phasing).not.toHaveBeenCalled();
    expect(ctx.phNoRecording).toBe(true);
  });

  it('a failed read keeps no figures and Retry asks again', async () => {
    apiStub.pipelineReporting.phasing = vi.fn()
      .mockRejectedValueOnce(new Error('boom'))
      .mockResolvedValueOnce(reading([entity('A', 'SIP')]));
    const ctx = instance();
    await ctx.ensurePhasing();
    expect(ctx.phasing.error.message).toBe('boom');
    expect(ctx.phasing.loading).toBe(false);
    expect(ctx.phReading).toBeNull();
    await ctx.retryPhasing();
    expect(ctx.phasing.error).toBeNull();
    expect(ctx.phReading).not.toBeNull();
  });

  it('a late answer of the old selection never reaches the visible cache (Review Focus 1)', async () => {
    const slow = deferred();
    apiStub.pipelineReporting.phasing = vi.fn((year, asOf, kind) =>
      (kind === 'proposal' ? slow.promise : Promise.resolve(reading([entity('P', 'Committed')], { kind }))));
    const ctx = instance();
    const first = ctx.ensurePhasing();
    ctx.state = state({ phk: 'project' });
    await ctx.ensurePhasing();
    slow.resolve(reading([entity('OLD', 'SIP')]));
    await first;
    expect(Object.keys(ctx.phasing.cache)).toEqual(['2027|today|project']);
    expect(ctx.phReading.entities[0].name).toBe('P');
    expect(ctx.phasing.loading).toBe(false);
    // a late failure of the old selection shows no banner either
    const late = deferred();
    apiStub.pipelineReporting.phasing = vi.fn(() => late.promise);
    const ctx2 = instance();
    const old = ctx2.ensurePhasing();
    ctx2.state = state({ asOf: 's9' });
    apiStub.pipelineReporting.phasing = vi.fn(async () => reading([entity('NEW', 'SIP')]));
    await ctx2.ensurePhasing();
    late.reject(new Error('old failure'));
    await old;
    expect(ctx2.phasing.error).toBeNull();
    expect(ctx2.phReading.entities[0].name).toBe('NEW');
  });

  it('selectPhasingKind and selectPhasingAmounts write the state, the URL and read the missing kind only', async () => {
    const ctx = instance({ _lastUrl: { year: 2027, tab: 'phasing' } });
    await ctx.ensurePhasing();
    ctx.selectPhasingKind('project');
    expect(ctx.state.phk).toBe('project');
    expect(ctx._lastUrl.phk).toBe('project');
    expect(ctx.syncUrl).toHaveBeenCalledTimes(1);
    await Promise.resolve(); await Promise.resolve();
    expect(apiStub.pipelineReporting.phasing).toHaveBeenLastCalledWith(2027, 'today', 'project');
    const calls = apiStub.pipelineReporting.phasing.mock.calls.length;
    ctx.selectPhasingKind('project');
    expect(ctx.syncUrl).toHaveBeenCalledTimes(1);
    ctx.selectPhasingAmounts('orig');
    expect(ctx.state.amt).toBe('orig');
    expect(ctx._lastUrl.amt).toBe('orig');
    expect(ctx.syncUrl).toHaveBeenCalledTimes(2);
    expect(apiStub.pipelineReporting.phasing.mock.calls.length).toBe(calls);
    ctx.selectPhasingAmounts('eur');
    expect(ctx._lastUrl.amt).toBeNull();
    ctx.selectPhasingKind('bogus');
    expect(ctx.state.phk).toBe('project');
  });

  it('builds rows without Canceled, filters them and counts the chips by client and POT only', async () => {
    const entities = [entity('A', 'SIP'), entity('B', 'Committed'), entity('C', 'Canceled'), entity('D', 'SIP', { costGridId: 'cg-none' })];
    const ctx = instance({ nowDeals: { deals: [deal('A'), deal('B', { clientId: 'c2', clientName: 'Beta' })] } });
    ctx.phasing = { cache: { '2027|today|proposal': reading(entities) }, loading: false, error: null };
    expect(ctx.phRows.map((r) => r.name)).toEqual(['A', 'B', 'D']);
    expect(ctx.phRows.find((r) => r.name === 'D').clientName).toBe('—');
    expect(ctx.phFiltered).toHaveLength(3);
    ctx.phFilter = { stages: ['SIP'], clientId: '', potId: '' };
    expect(ctx.phFiltered.map((r) => r.name)).toEqual(['A', 'D']);
    expect(ctx.phCounts).toEqual({ SIP: 2, Expected: 0, Anticipated: 0, Committed: 1 });
    ctx.phFilter = { stages: [], clientId: 'c2', potId: '' };
    expect(ctx.phFiltered.map((r) => r.name)).toEqual(['B']);
    expect(ctx.phCounts).toEqual({ SIP: 0, Expected: 0, Anticipated: 0, Committed: 1 });
    expect(ctx.phOptions.clients.map((c) => c.name)).toEqual(['Acme', 'Beta']);
    expect(ctx.phFilterCount).toBe(1);
    ctx.clearPhFilters();
    expect(ctx.phFilter).toEqual({ stages: [], clientId: '', potId: '' });
    ctx.togglePhStage('Expected');
    ctx.togglePhStage('SIP');
    ctx.togglePhStage('Expected');
    expect(ctx.phFilter.stages).toEqual(['SIP']);
  });

  it('shows no rows until the deals and the POTs of the selection are in', () => {
    const e = [entity('A', 'SIP')];
    const base = { nowDeals: { deals: [deal('A')] } };
    const cache = { '2027|today|proposal': reading(e) };
    const noPots = instance({ ...base, clientsKey: '2026|today', phasing: { cache, loading: false, error: null } });
    expect(noPots.phReady).toBe(false);
    const noDeals = instance({ nowDeals: null, phasing: { cache, loading: false, error: null } });
    expect(noDeals.phReady).toBe(false);
    const ok = instance({ ...base, phasing: { cache, loading: false, error: null } });
    expect(ok.phReady).toBe(true);
  });

  it('formats cells with the currency of the row, no symbol, the full amount in the title and a dash for zero', () => {
    const entities = [
      entity('E', 'SIP', { currency: 'EUR', months: { '2027-01': mo(1234.5), '2027-02': mo(0) } }),
      entity('G', 'SIP', { currency: 'GBP', currencyRate: 1.2, months: { '2027-01': mo(1200, 1000) } }),
      entity('J', 'SIP', { currency: 'JPY', currencyRate: 0.006, months: { '2027-01': mo(600, 100000) } }),
    ];
    const ctx = instance({ nowDeals: { deals: [] } });
    ctx.phasing = { cache: { '2027|today|proposal': reading(entities) }, loading: false, error: null };
    const [e, g, j] = ctx.phFiltered;
    expect(ctx.phCell(e, '2027-01')).toBe('1.235');
    expect(ctx.phCellTitle(e, '2027-01')).toBe(window.formatMoney(1234.5, 'EUR', CUR));
    expect(ctx.phCell(e, '2027-02')).toBe('—');
    expect(ctx.phCell(e, '2027-03')).toBe('—');
    expect(ctx.phCell(g, '2027-01')).toBe('1.200');
    ctx.state = state({ amt: 'orig' });
    expect(ctx.phCell(g, '2027-01')).toBe('1,000');
    expect(ctx.phCellTitle(g, '2027-01')).toBe(window.formatMoney(1000, 'GBP', CUR));
    expect(ctx.phCell(j, '2027-01')).toBe('100,000');
    expect(ctx.phCellTitle(j, '2027-01')).toBe('¥ 100,000');
    expect(ctx.phTotals.map((t) => t.currency)).toEqual(['EUR', 'GBP', 'JPY']);
    expect(ctx.phTotalCell(ctx.phTotals[2], '2027-01')).toBe('100,000');
    expect(ctx.phTotalCell(ctx.phTotals[2], 'total')).toBe('100,000');
    expect(ctx.phRowTotal(j)).toBe('100,000');
    ctx.state = state({ amt: 'eur' });
    expect(ctx.phTotals.map((t) => t.currency)).toEqual(['EUR']);
    expect(ctx.phRowTotal(g)).toBe('1.200');
  });

  it('links a proposal to its cost grid version and a project to its reporting, encoded', () => {
    const ctx = instance();
    expect(ctx.phLink({ kind: 'proposal', costGridId: 'a b', entityId: 'v&1' })).toBe('/costgrid.html?cgId=a%20b&verId=v%261');
    expect(ctx.phLink({ kind: 'project', costGridId: 'x', entityId: 'p/1' })).toBe('/portfolio.html?projectId=p%2F1');
  });

  it('lists the undated proposals only in Proposal and not at all when there are none', () => {
    const entities = [entity('A', 'SIP', { phased: false, months: {} }), entity('B', 'SIP')];
    const ctx = instance({ nowDeals: { deals: [deal('A', { feeEur: 7000 }), deal('B')] } });
    ctx.phasing = { cache: { '2027|today|proposal': reading(entities) }, loading: false, error: null };
    expect(ctx.phUndated.map((d) => d.name)).toEqual(['A']);
    expect(ctx.phFee(ctx.phUndated[0])).toBe(window.formatMoney(7000, 'EUR', CUR, { rounded: true }));
    ctx.state = state({ phk: 'project' });
    ctx.phasing = { cache: { '2027|today|project': reading(entities, { kind: 'project' }) }, loading: false, error: null };
    expect(ctx.phUndated).toEqual([]);
  });

  it('keeps an unphased proposal out of the rows, the chips, the filters, N of M and the month list, in the popover only', () => {
    const entities = [
      entity('A', 'SIP', { phased: false, months: {}, costGridId: 'cg-A' }),
      entity('B', 'SIP', { months: { '2027-02': mo(900) } }),
      entity('C', 'Committed', { months: { '2027-02': mo(100) } }),
    ];
    const ctx = instance({ nowDeals: { deals: [deal('A', { clientId: 'cx', clientName: 'OnlyUndated' }), deal('B'), deal('C')] } });
    ctx.phasing = { cache: { '2027|today|proposal': reading(entities) }, loading: false, error: null };
    expect(ctx.phRows.map((r) => r.name)).toEqual(['B', 'C']);
    expect(ctx.phFiltered.map((r) => r.name)).toEqual(['B', 'C']);
    expect(ctx.phCounts.SIP).toBe(1);
    expect(ctx.phOptions.clients.map((c) => c.name)).not.toContain('OnlyUndated');
    expect(ctx.phFiltered.length + ' of ' + ctx.phRows.length).toBe('2 of 2');
    expect(ctx.phUndated.map((d) => d.name)).toEqual(['A']);
    expect(window.monthProposals(ctx.phFiltered, '2027-02').map((r) => r.name)).toEqual(['B', 'C']);
  });

  it('closes the undated popover on Esc and on a click outside, and returns the focus to its button', () => {
    const btn = document.createElement('button');
    document.body.appendChild(btn);
    const focus = vi.spyOn(btn, 'focus');
    const ctx = instance({ $refs: { phUndatedBtn: btn } });
    ctx.togglePhUndated();
    expect(ctx.phUndatedOpen).toBe(true);
    ctx.closePhUndated(true);
    expect(ctx.phUndatedOpen).toBe(false);
    expect(focus).toHaveBeenCalledTimes(1);
    ctx.togglePhUndated();
    const e = { preventDefault: vi.fn() };
    ctx.onEscape(e);
    expect(ctx.phUndatedOpen).toBe(false);
    expect(e.preventDefault).toHaveBeenCalled();
    expect(focus).toHaveBeenCalledTimes(2);
    ctx.togglePhUndated();
    ctx.onPhDocClick({ target: document.body });
    expect(ctx.phUndatedOpen).toBe(false);
    ctx.togglePhUndated();
    const inside = document.createElement('div');
    inside.className = 'pr-ph-undated';
    ctx.onPhDocClick({ target: inside });
    expect(ctx.phUndatedOpen).toBe(true);
    btn.remove();
  });

  describe('Forecast evolution', () => {
    const snaps = [
      { id: 'm-dec', asOf: '2027-12-31', kind: 'month_end', phasingRecorded: true },
      { id: 'od', asOf: '2027-02-10', kind: 'on_request', phasingRecorded: true },
      { id: 'm-feb', asOf: '2027-02-28', kind: 'month_end', phasingRecorded: true },
      { id: 'm-jan', asOf: '2027-01-31', kind: 'month_end', phasingRecorded: true },
      { id: 'm-old', asOf: '2026-12-31', kind: 'month_end', phasingRecorded: false },
    ];
    const at = (iso, extra = {}) => instance({
      state: state({ asOf: 'today' }), todayIso: iso, snapshots: snaps, nowDeals: { deals: [deal('A')] }, ...extra,
    });

    it('reads the month-end snapshots of the window with the same kind and keys them year|id|kind', async () => {
      const ctx = at('2027-03-15');
      await ctx.ensurePhasing();
      const calls = apiStub.pipelineReporting.phasing.mock.calls.map((c) => c[1]).sort();
      expect(calls).toEqual(['m-feb', 'm-jan', 'today']);
      expect(apiStub.pipelineReporting.phasing.mock.calls.every((c) => c[0] === 2027 && c[2] === 'proposal')).toBe(true);
      expect(Object.keys(ctx.phasing.cache).sort()).toEqual(['2027|m-feb|proposal', '2027|m-jan|proposal', '2027|today|proposal']);
      await ctx.ensurePhasing();
      expect(apiStub.pipelineReporting.phasing).toHaveBeenCalledTimes(3);
    });

    it('draws a line per snapshot of the window and the As of line, never the As of snapshot twice', async () => {
      const ctx = at('2027-03-15');
      await ctx.ensurePhasing();
      const f = ctx.phForecast;
      expect(f.lines.filter((l) => l.kind === 'snapshot').map((l) => l.label)).toEqual(['As of Jan 31', 'As of Feb 28']);
      expect(f.lines.filter((l) => l.kind === 'main').map((l) => l.label)).toEqual(['As of Mar 15']);
      expect(f.note).toBeNull();
      const onSnap = instance({ state: state({ asOf: 'm-feb' }), clientsKey: '2027|m-feb', todayIso: '2027-03-15', snapshots: snaps, nowDeals: { deals: [deal('A')] } });
      await onSnap.ensurePhasing();
      expect(onSnap.phForecast.lines.filter((l) => l.kind === 'snapshot').map((l) => l.id)).toEqual(['m-jan']);
      expect(onSnap.phForecast.lines.find((l) => l.kind === 'main').label).toBe('As of Feb 28');
    });

    it('takes the table filters and a year not started at As of (no month closed, the note shown) (Review Focus 4)', async () => {
      const ctx = at('2026-12-29', { snapshots: [{ id: 'm-nov', asOf: '2026-11-30', kind: 'month_end', phasingRecorded: true }] });
      await ctx.ensurePhasing();
      const f = ctx.phForecast;
      expect(f.note).toMatch(/^No 2027 month has passed yet/);
      expect(f.mainSolidPath).toBe('');
      expect(f.lines.filter((l) => l.kind === 'snapshot').map((l) => l.label)).toEqual(['As of Nov 30']);
      const jan = (c) => c.phForecast.points.find((p) => p.lineId === 'main' && p.title.includes('Jan 2027')).title;
      expect(jan(ctx)).toContain(window.formatMoney(1000.4, 'EUR', CUR, { rounded: true }));
      ctx.phFilter = { stages: ['Committed'], clientId: '', potId: '' };
      expect(jan(ctx)).toContain(window.formatMoney(0, 'EUR', CUR, { rounded: true }));
    });

    it('a failed Forecast read leaves no partial numbers: the error shows and Retry reads again', async () => {
      apiStub.pipelineReporting.phasing = vi.fn(async (year, asOf, kind) => {
        if (asOf === 'm-jan' && apiStub.pipelineReporting.phasing.mock.calls.filter((c) => c[1] === 'm-jan').length === 1) throw new Error('boom');
        return reading([entity('A', 'SIP')], { kind });
      });
      const ctx = at('2027-03-15');
      await ctx.ensurePhasing();
      expect(ctx.phasing.error.message).toBe('boom');
      expect(ctx.phReady).toBe(false);
      expect(ctx.phForecast).toBeNull();
      await ctx.retryPhasing();
      expect(ctx.phasing.error).toBeNull();
      expect(ctx.phReady).toBe(true);
      expect(ctx.phForecast.lines).toHaveLength(3);
    });

    it('a late Forecast answer of the old selection reaches neither the cache nor the error (Review Focus 1)', async () => {
      const slow = deferred();
      apiStub.pipelineReporting.phasing = vi.fn((year, asOf, kind) => (asOf === 'm-jan' && kind === 'proposal' ? slow.promise : Promise.resolve(reading([entity('P', 'Committed')], { kind }))));
      const ctx = at('2027-03-15');
      const first = ctx.ensurePhasing();
      await Promise.resolve();
      ctx.state = state({ phk: 'project' });
      apiStub.pipelineReporting.phasing.mockImplementation(async (year, asOf, kind) => reading([entity('Q', 'Committed')], { kind }));
      await ctx.ensurePhasing();
      // the stale read now ANSWERS with data: only the isLatest guard of readPhasing keeps it out of the cache
      slow.resolve(reading([entity('STALE', 'Committed')], { kind: 'proposal' }));
      await first;
      expect(ctx.phasing.error).toBeNull();
      expect(ctx.phasing.cache['2027|m-jan|proposal']).toBeUndefined();
      expect(ctx.phasing.cache['2027|m-jan|project']).toBeDefined();
      expect(ctx.phForecast.lines.filter((l) => l.kind === 'snapshot')).toHaveLength(2);
    });

    it('a late Forecast failure of the old selection shows no error banner', async () => {
      const slow = deferred();
      apiStub.pipelineReporting.phasing = vi.fn((year, asOf, kind) => (asOf === 'm-jan' && kind === 'proposal' ? slow.promise : Promise.resolve(reading([entity('P', 'Committed')], { kind }))));
      const ctx = at('2027-03-15');
      const first = ctx.ensurePhasing();
      await Promise.resolve();
      ctx.state = state({ phk: 'project' });
      await ctx.ensurePhasing();
      slow.reject(new Error('old failure'));
      await first;
      expect(ctx.phasing.error).toBeNull();
      expect(ctx.phasing.loading).toBe(false);
    });

    it('has no Forecast without a date for As of, and on a snapshot that recorded no phasing', async () => {
      expect(at(null).phForecast).toBeNull();
      const noRec = instance({ state: state({ asOf: 'x' }), todayIso: '2027-03-15', snapshots: [{ id: 'x', asOf: '2027-03-01', kind: 'month_end', phasingRecorded: false }], nowDeals: { deals: [] } });
      await noRec.ensurePhasing();
      expect(noRec.phForecast).toBeNull();
    });

    it('with a Clients POT read already failed, a snapshot without phasing shows no error and Retry stays harmless', async () => {
      const ctx = instance({
        state: state({ asOf: 's1' }), snapshots: [{ id: 's1', asOf: '2026-10-31', kind: 'month_end', phasingRecorded: false }],
        clientsError: new Error('pots'), phasing: { cache: {}, loading: false, error: new Error('stale') },
      });
      await ctx.retryPhasing();
      expect(ctx.phasing.error).toBeNull();
      expect(ctx.phNoRecording).toBe(true);
      expect(apiStub.pipelineReporting.phasing).not.toHaveBeenCalled();
      expect(ctx.loadClients).not.toHaveBeenCalled();
    });

    it('sets the singular copy for one undated deal and the plural otherwise', () => {
      const one = instance({ nowDeals: { deals: [deal('A')] } });
      one.phasing = { cache: { '2027|today|proposal': reading([entity('A', 'SIP', { phased: false, months: {} })]) }, loading: false, error: null };
      expect(one.phUndatedText).toBe('1 deal without dates is not phased');
      const two = instance({ nowDeals: { deals: [deal('A'), deal('B')] } });
      two.phasing = { cache: { '2027|today|proposal': reading([entity('A', 'SIP', { phased: false, months: {} }), entity('B', 'SIP', { phased: false, months: {} })]) }, loading: false, error: null };
      expect(two.phUndatedText).toBe('2 deals without dates are not phased');
    });

    it('sizes the chart from the measured width, lower on a tablet width', () => {
      const ctx = at('2027-03-15');
      ctx.phChartWidth = 1100;
      const wide = ctx.phChartHeight;
      ctx.phChartWidth = 700;
      expect(ctx.phChartHeight).toBeLessThan(wide);
    });
  });

  describe('phone', () => {
    const snaps = [
      { id: 'm-jan', asOf: '2027-01-31', kind: 'month_end', phasingRecorded: true },
      { id: 'm-feb', asOf: '2027-02-28', kind: 'month_end', phasingRecorded: true },
    ];
    const ents = [
      entity('Small', 'SIP', { months: { '2027-01': mo(2000), '2027-03': mo(10) } }),
      entity('Big', 'Committed', { months: { '2027-01': mo(1500000), '2027-03': mo(40000) } }),
      entity('Mid', 'Expected', { months: { '2027-01': mo(50000) } }),
      entity('Gone', 'Canceled', { months: { '2027-01': mo(9e6) } }),
    ];
    const withRows = (extra = {}) => {
      const ctx = instance({
        phone: true, state: state({ asOf: 'today' }), todayIso: '2027-03-15', snapshots: snaps,
        nowDeals: { deals: [deal('Big', { clientName: 'Beta' }), deal('Mid'), deal('Small')] }, ...extra,
      });
      ctx.phasing = { cache: { '2027|today|proposal': reading(ents) }, loading: false, error: null };
      return ctx;
    };

    it('reads no Forecast snapshot on a phone and is ready without them, so a failed month-end read cannot replace the bars', async () => {
      apiStub.pipelineReporting.phasing = vi.fn(async (year, asOf, kind) => {
        if (asOf !== 'today') throw new Error('month-end read failed');
        return reading(ents, { kind });
      });
      const ctx = instance({ phone: true, state: state(), todayIso: '2027-03-15', snapshots: snaps, nowDeals: { deals: [deal('Big')] } });
      await ctx.ensurePhasing();
      expect(apiStub.pipelineReporting.phasing.mock.calls.map((c) => c[1])).toEqual(['today']);
      expect(ctx.phasing.error).toBeNull();
      expect(ctx.phForecastSnapshots).toEqual([]);
      expect(ctx.phReady).toBe(true);
    });

    it('reads the Forecast snapshots once the width becomes non-phone and only on the Phasing tab', async () => {
      const ctx = instance({ phone: true, state: state(), todayIso: '2027-03-15', snapshots: snaps, nowDeals: { deals: [deal('Big')] } });
      await ctx.ensurePhasing();
      expect(apiStub.pipelineReporting.phasing).toHaveBeenCalledTimes(1);
      ctx.phone = false;
      expect(ctx.phReady).toBe(false);
      opts.watch.phone.call(ctx, false);
      await Promise.resolve(); await Promise.resolve(); await Promise.resolve();
      expect(apiStub.pipelineReporting.phasing.mock.calls.map((c) => c[1]).sort()).toEqual(['m-feb', 'm-jan', 'today']);
      expect(ctx.phReady).toBe(true);
      expect(ctx.phForecast.lines.filter((l) => l.kind === 'snapshot')).toHaveLength(2);
      const other = instance({ phone: false, state: state({ tab: 'overview' }), todayIso: '2027-03-15', snapshots: snaps });
      apiStub.pipelineReporting.phasing.mockClear();
      opts.watch.phone.call(other, false);
      expect(apiStub.pipelineReporting.phasing).not.toHaveBeenCalled();
    });

    it('clears a Forecast read error left by a wide screen when the width becomes phone, so the bars come back', async () => {
      apiStub.pipelineReporting.phasing = vi.fn(async (year, asOf, kind) => {
        if (asOf !== 'today') throw new Error('month-end read failed');
        return reading(ents, { kind });
      });
      const ctx = instance({ phone: false, state: state(), todayIso: '2027-03-15', snapshots: snaps, nowDeals: { deals: [deal('Big')] } });
      await ctx.ensurePhasing();
      expect(ctx.phasing.error).toBeTruthy();
      expect(ctx.phReady).toBe(false);
      ctx.phone = true;
      opts.watch.phone.call(ctx, true);
      await Promise.resolve(); await Promise.resolve(); await Promise.resolve();
      expect(ctx.phasing.error).toBeNull();
      expect(ctx.phReady).toBe(true);
      const other = instance({ phone: true, state: state({ tab: 'overview' }), todayIso: '2027-03-15', snapshots: snaps });
      other.phasing = { cache: {}, loading: false, error: new Error('x') };
      apiStub.pipelineReporting.phasing.mockClear();
      opts.watch.phone.call(other, true);
      expect(apiStub.pipelineReporting.phasing).not.toHaveBeenCalled();
    });

    it('a Forecast read still running when the width becomes phone cannot later replace the bars with its error', async () => {
      let failMonthEnd;
      apiStub.pipelineReporting.phasing = vi.fn((year, asOf, kind) => {
        if (asOf === 'today') return Promise.resolve(reading(ents, { kind }));
        return new Promise((resolve, reject) => { failMonthEnd = reject; });
      });
      const ctx = instance({ phone: false, state: state(), todayIso: '2027-03-15', snapshots: snaps, nowDeals: { deals: [deal('Big')] } });
      const wide = ctx.ensurePhasing();
      await Promise.resolve(); await Promise.resolve();
      expect(ctx.phasing.loading).toBe(true);
      ctx.phone = true;
      opts.watch.phone.call(ctx, true);
      await Promise.resolve(); await Promise.resolve(); await Promise.resolve();
      expect(ctx.phasing.loading).toBe(false);
      expect(ctx.phReady).toBe(true);
      failMonthEnd(new Error('month-end read failed'));
      await wide;
      expect(ctx.phasing.error).toBeNull();
      expect(ctx.phReady).toBe(true);
    });

    it('draws twelve month bars in EUR with the compact amount, scaled on the highest month, past months marked', () => {
      const ctx = withRows();
      const bars = ctx.phBars;
      expect(bars).toHaveLength(12);
      expect(bars.map((b) => b.past).slice(0, 4)).toEqual([true, true, false, false]);
      expect(ctx.phBarText(bars[0])).toBe(window.formatMoneyCompact(1552000, 'EUR', CUR));
      expect(ctx.phBarText(bars[2])).toBe(window.formatMoneyCompact(40010, 'EUR', CUR));
      expect(ctx.phBarText(bars[5])).toBe('—');
      expect(ctx.phBarWidth(bars[0])).toBe('100%');
      expect(ctx.phBarWidth(bars[5])).toBe('0%');
      expect(parseFloat(ctx.phBarWidth(bars[2]))).toBeCloseTo((40010 / 1552000) * 100, 3);
    });

    it('bars follow the table filters and ignore the currency choice (always EUR)', () => {
      const ctx = withRows();
      ctx.phFilter = { stages: ['SIP'], clientId: '', potId: '' };
      expect(ctx.phBarText(ctx.phBars[0])).toBe(window.formatMoneyCompact(2000, 'EUR', CUR));
      ctx.state = state({ amt: 'orig' });
      expect(ctx.phBarText(ctx.phBars[0])).toBe(window.formatMoneyCompact(2000, 'EUR', CUR));
    });

    it('opens the month sheet with the proposals of the month, largest first, linked, and Esc closes it with the focus back on the bar', () => {
      const bar = document.createElement('button');
      document.body.appendChild(bar);
      const focus = vi.spyOn(bar, 'focus');
      const ctx = withRows();
      ctx.openPhSheet({ month: '2027-01' }, { currentTarget: bar });
      expect(ctx.phSheet).toEqual({ month: '2027-01' });
      expect(ctx.phMonthRows.map((r) => r.name)).toEqual(['Big', 'Mid', 'Small']);
      expect(ctx.phSheetAmount(ctx.phMonthRows[0])).toBe(window.formatMoney(1500000, 'EUR', CUR, { rounded: true }));
      expect(ctx.phLink(ctx.phMonthRows[0])).toBe('/costgrid.html?cgId=cg-Big&verId=v-Big');
      expect(ctx.phSheetTitle).toBe('January 2027 · proposals');
      const e = { preventDefault: vi.fn() };
      ctx.onEscape(e);
      expect(ctx.phSheet).toBeNull();
      expect(e.preventDefault).toHaveBeenCalled();
      expect(focus).toHaveBeenCalledTimes(1);
      bar.remove();
    });

    it('a project month lists projects with the project link', () => {
      const ctx = withRows({ state: state({ phk: 'project' }) });
      ctx.phasing = { cache: { '2027|today|project': reading([entity('P1', 'SIP', { months: { '2027-02': mo(900) } })], { kind: 'project' }) }, loading: false, error: null };
      ctx.openPhSheet({ month: '2027-02' }, null);
      expect(ctx.phSheetTitle).toBe('February 2027 · projects');
      expect(ctx.phLink(ctx.phMonthRows[0])).toBe('/portfolio.html?projectId=v-P1');
    });

    it('opens Filters and the undated list as sheets, closing returns the focus to the opener unless told not to', () => {
      const btn = document.createElement('button');
      const other = document.createElement('button');
      document.body.append(btn, other);
      const focusBtn = vi.spyOn(btn, 'focus');
      const ctx = withRows();
      ctx.openPhSheet('filters', { currentTarget: btn });
      expect(ctx.phSheet).toBe('filters');
      ctx.closePhSheet();
      expect(ctx.phSheet).toBeNull();
      expect(focusBtn).toHaveBeenCalledTimes(1);
      ctx.openPhSheet('undated', { currentTarget: other });
      expect(ctx.phSheet).toBe('undated');
      ctx.closePhSheet(false);
      expect(ctx.phSheet).toBeNull();
      expect(focusBtn).toHaveBeenCalledTimes(1);
      btn.remove(); other.remove();
    });

    it('moves the focus to the close button on open and keeps Tab inside the sheet', () => {
      const close = document.createElement('button');
      const first = document.createElement('button');
      const sheetEl = document.createElement('div');
      sheetEl.append(first, close);
      document.body.appendChild(sheetEl);
      const focusClose = vi.spyOn(close, 'focus');
      const ctx = withRows({ $refs: { phSheetClose: close } });
      ctx.openPhSheet('filters', null);
      expect(focusClose).toHaveBeenCalledTimes(1);
      first.focus();
      const tab = { key: 'Tab', shiftKey: false, currentTarget: sheetEl, preventDefault: vi.fn() };
      ctx.onPhSheetKeydown({ ...tab, target: first });
      expect(tab.preventDefault).not.toHaveBeenCalled();
      close.focus();
      const wrap = { key: 'Tab', shiftKey: false, currentTarget: sheetEl, preventDefault: vi.fn() };
      ctx.onPhSheetKeydown(wrap);
      expect(wrap.preventDefault).toHaveBeenCalled();
      expect(document.activeElement).toBe(first);
      sheetEl.remove();
    });

    it('the sheet closes when the tab, the year, the As of date or the width changes, and the page stops scrolling while it is open', () => {
      const ctx = withRows({ closeMenu: vi.fn(), closePotDetails: vi.fn(), load: vi.fn(), currentUrl: () => ({}) });
      ctx.openPhSheet('filters', null);
      ctx.selectTab('overview');
      expect(ctx.phSheet).toBeNull();
      ctx.openPhSheet('filters', null);
      ctx.selectAsOf('s1');
      expect(ctx.phSheet).toBeNull();
      ctx.openPhSheet('filters', null);
      ctx.selectYear(2028);
      expect(ctx.phSheet).toBeNull();
      ctx.openPhSheet('filters', null);
      opts.watch.phone.call(ctx, false);
      expect(ctx.phSheet).toBeNull();
      opts.watch.phSheet.call(ctx, 'filters');
      expect(document.body.classList.contains('pr-sheet-open')).toBe(true);
      opts.watch.phSheet.call(ctx, null);
      expect(document.body.classList.contains('pr-sheet-open')).toBe(false);
    });

    it('the phone kind menu picks Proposal or Project, closes with the focus on its button and writes the URL once', async () => {
      const ctx = withRows({ _lastUrl: { year: 2027, tab: 'phasing' }, openMenu: 'phkind' });
      ctx.pickPhKind('project');
      expect(ctx.openMenu).toBeNull();
      expect(ctx.state.phk).toBe('project');
      expect(ctx.syncUrl).toHaveBeenCalledTimes(1);
      ctx.openMenu = 'phkind';
      ctx.pickPhKind('project');
      expect(ctx.openMenu).toBeNull();
      expect(ctx.syncUrl).toHaveBeenCalledTimes(1);
    });

    it('the counter row counts the undated deals with the singular and plural copy', () => {
      const ctx = withRows({ nowDeals: { deals: [deal('A'), deal('B')] } });
      ctx.phasing = { cache: { '2027|today|proposal': reading([entity('A', 'SIP', { phased: false, months: {} }), entity('B', 'SIP', { phased: false, months: {} })]) }, loading: false, error: null };
      expect(ctx.phUndatedText).toBe('2 deals without dates are not phased');
    });
  });

  it('currentUrl keeps the Phasing tab and its choices', () => {
    const ctx = instance({ state: state({ phk: 'project', amt: 'orig' }) });
    const u = ctx.currentUrl();
    expect(u.tab).toBe('phasing');
    expect(u.phk).toBe('project');
    expect(u.amt).toBe('orig');
    const d = instance({ state: state() }).currentUrl();
    expect(d.phk).toBeNull();
    expect(d.amt).toBeNull();
  });
});

describe('pipeline-reporting Total / Weighted across the tabs (behaviour)', () => {
  const src = readFileSync('js/pages/pipeline-reporting.js', 'utf8');
  const apiStub = {};
  let opts;
  const loadOpts = () => {
    let o = null;
    const app = { component() { return app; }, mount() { return app; } };
    new Function('Vue', 'window', 'document', 'initNav', 'Api', src)({ createApp(x) { o = x; return app; } }, window, document, () => null, apiStub);
    return o;
  };
  const CUR = [{ code: 'EUR', symbol: '€', locale: 'it-IT' }];
  const W = { sip: 10, expected: 50, anticipated: 90, committed: 100 };
  const W2 = { sip: 20, expected: 50, anticipated: 90, committed: 100 };
  const MONTHS = Array.from({ length: 12 }, (_, i) => '2027-' + String(i + 1).padStart(2, '0'));
  const state = (over = {}) => ({ year: 2027, asOf: 'today', compare: null, reading: 'weighted', tab: 'phasing', cview: 'pot', mov: 'between', phk: 'proposal', amt: 'eur', evo: { view: 'stacked', mix: false, onRequest: false, lost: false }, ...over });
  const entity = (name, stage, eur) => ({
    costGridId: 'cg-' + name, entityId: 'v-' + name, name, stage, currency: 'EUR', currencyRate: 1, phased: true,
    months: { '2027-01': { hours: null, amountOriginal: eur, amountEur: eur } },
  });
  const phReading = (entities, weights, over = {}) => ({ asOf: '2027-01-15', snapshotId: null, kind: 'proposal', phasingRecorded: true, weights, months: MONTHS, entities, totals: {}, ...over });
  const deal = (name, stage, fee) => ({ costGridId: 'cg-' + name, versionId: 'v-' + name, proposalName: name, stage, clientId: 'c1', clientName: 'Acme', ownerId: 'o1', ownerName: 'Ada', currency: 'EUR', currencyRate: 1, feeOriginal: fee, feeEur: fee });
  const fm = (v) => window.formatMoney(v, 'EUR', CUR);
  const fr = (v) => window.formatMoney(v, 'EUR', CUR, { rounded: true });

  function instance(extra = {}) {
    const ctx = {
      state: state(), syncUrl: vi.fn(), _lastUrl: { year: 2027 }, currencies: CUR, loading: false, phone: false, phChartWidth: 800,
      now: { asOf: '2027-01-15', weights: W, target: null }, todayIso: '2027-01-15', snapshots: [],
      nowDeals: { deals: [deal('A', 'SIP', 1000), deal('B', 'Committed', 2000)] },
      clientsPots: { pots: [], clientGroups: {}, stageSince: {} }, clientsKey: '2027|today', clientsLoading: false, clientsError: null,
      clientFilters: { stages: [], ownerId: null, currency: null },
      phasing: { cache: { '2027|today|proposal': phReading([entity('A', 'SIP', 1000), entity('B', 'Committed', 2000)], W) }, loading: false, error: null },
      phFilter: { stages: [], clientId: '', potId: '' },
      yearGrid: { year: 2027, loading: false, error: null, data: null }, gridSort: 'stage', gridStages: [], gridClient: null,
      drawer: { open: false, answer: null }, potDrawer: { open: false, potId: null }, targets: {},
      ...extra,
    };
    for (const [k, f] of Object.entries(opts.methods)) if (!(k in ctx)) ctx[k] = f.bind(ctx);
    for (const [k, f] of Object.entries(opts.computed)) if (!(k in ctx)) Object.defineProperty(ctx, k, { get: () => f.call(ctx), configurable: true });
    return ctx;
  }
  beforeEach(async () => {
    for (const m of ['pipeline-reporting-view', 'pipeline-year', 'pipeline-clients', 'money', 'pipeline-phasing', 'pipeline-forecast-chart', 'pipeline-year-grid', 'pipeline-deal-history']) await import('./' + m + '.js');
    opts = loadOpts();
  });

  it('Phasing in Weighted: cells, Total row and title are weighted, with both amounts in the title and the weights note', () => {
    const ctx = instance();
    expect(ctx.phWeights).toEqual(W);
    expect(ctx.phWeightsNote).toBe('Weighted · SIP 10 · Exp 50 · Ant 90 · Com 100 %');
    const a = ctx.phFiltered.find(r => r.name === 'A');
    expect(ctx.phAmount(a, '2027-01')).toBeCloseTo(100, 6);
    expect(ctx.phCellTitle(a, '2027-01')).toBe(fm(100) + ' weighted · ' + fm(1000) + ' real');
    expect(ctx.phTotals[0].total).toBeCloseTo(2100, 6);
    expect(ctx.phTotalTitle(ctx.phTotals[0], 'total')).toBe(fm(2100) + ' weighted · ' + fm(3000) + ' real');
    expect(ctx.phBars[0].amountEur).toBeCloseTo(2100, 6);
    ctx.phSheet = { month: '2027-01' };
    const row = ctx.phMonthRows.find(r => r.name === 'A');
    expect(row.amountEur).toBeCloseTo(100, 6);
    expect(ctx.phSheetRowTitle(row)).toBe(fm(100) + ' weighted · ' + fm(1000) + ' real');
  });

  it('Phasing in Total keeps the real figures, a plain title and no weights note', () => {
    const ctx = instance({ state: state({ reading: 'total' }) });
    expect(ctx.phWeights).toBeNull();
    expect(ctx.phWeightsNote).toBe('');
    const a = ctx.phFiltered.find(r => r.name === 'A');
    expect(ctx.phAmount(a, '2027-01')).toBe(1000);
    expect(ctx.phCellTitle(a, '2027-01')).toBe(fm(1000));
    expect(ctx.phTotals[0].total).toBe(3000);
    expect(ctx.phSheetRowTitle({ amountEur: 1, realEur: 1 })).toBeNull();
  });

  it('weights all at 100 give Weighted = Total to the cent in Phasing, and the note stays (Review Focus 4)', () => {
    const all = { sip: 100, expected: 100, anticipated: 100, committed: 100 };
    const ctx = instance({ phasing: { cache: { '2027|today|proposal': phReading([entity('A', 'SIP', 1000.55), entity('B', 'Committed', 2000)], all) }, loading: false, error: null } });
    expect(ctx.phTotals[0].total).toBeCloseTo(3000.55, 6);
    expect(ctx.phWeightsNote).toBe('Weighted · SIP 100 · Exp 100 · Ant 100 · Com 100 %');
  });

  it('a snapshot with no phasing recorded keeps its message and shows no weights note (Review Focus 3)', () => {
    const ctx = instance({
      state: state({ asOf: 's1' }), snapshots: [{ id: 's1', asOf: '2026-10-31', kind: 'month_end', phasingRecorded: false, weights: W }],
      phasing: { cache: {}, loading: false, error: null },
    });
    expect(ctx.phNoRecording).toBe(true);
    expect(ctx.phWeights).toBeNull();
    const html = readFileSync('pipeline-reporting.html', 'utf8').replace(/\r\n/g, '\n');
    const at = html.indexOf('v-else-if="phNoRecording && !error"');
    const section = html.slice(at, html.indexOf('<!-- a read failed: no numbers -->', at));
    expect(at).toBeGreaterThan(-1);
    expect(section).toContain('This snapshot has no phasing recorded.');
    expect(section).not.toContain('phWeightsNote');
    expect(section).not.toContain('phWeights');
  });

  it('Forecast: each snapshot line uses the weights of its snapshot, the As of line those of its reading, and a difference is flagged', () => {
    const snaps = [{ id: 's1', asOf: '2027-01-10', kind: 'month_end', phasingRecorded: true, weights: W2 }];
    const cache = {
      '2027|today|proposal': phReading([entity('A', 'SIP', 1000)], W),
      '2027|s1|proposal': phReading([entity('A', 'SIP', 1000)], W2, { asOf: '2027-01-10', snapshotId: 's1' }),
    };
    const ctx = instance({ snapshots: snaps, phasing: { cache, loading: false, error: null } });
    const s = ctx.phForecastSeries;
    expect(s.main.points[0].amountEur).toBeCloseTo(100, 6);
    expect(s.lines[0].points[0].amountEur).toBeCloseTo(200, 6);
    expect(s.weightsDiffer).toBe(true);
    expect(ctx.phForecastWeightsDiffer).toBe(true);
    const same = instance({ snapshots: [{ ...snaps[0], weights: W }], phasing: { cache, loading: false, error: null } });
    expect(same.phForecastWeightsDiffer).toBe(false);
    const total = instance({ state: state({ reading: 'total' }), snapshots: snaps, phasing: { cache, loading: false, error: null } });
    expect(total.phForecastSeries.main.points[0].amountEur).toBe(1000);
    expect(total.phForecastWeightsDiffer).toBe(false);
  });

  it('Clients in Weighted: only the Total column is weighted, headed Weighted; Committed, Anticipated and achievement stay real', () => {
    const ctx = instance({ state: state({ tab: 'clients' }) });
    const m = ctx.clientsModel;
    expect(ctx.clWeights).toEqual(W);
    expect(ctx.clWeightsNote).toBe('Weighted · SIP 10 · Exp 50 · Ant 90 · Com 100 %');
    expect(ctx.clTotalHead).toBe('Weighted');
    expect(ctx.clAchHead).toBe('POT achievement · C + A · real values');
    expect(ctx.clTot(m.total)).toBe(fr(2100));
    expect(m.total.committedText).toBe(fr(2000));
    const t = instance({ state: state({ tab: 'clients', reading: 'total' }) });
    expect(t.clTotalHead).toBe('Total amount');
    expect(t.clAchHead).toBe('POT achievement · C + A');
    expect(t.clTot(t.clientsModel.total)).toBe(fr(3000));
    expect(t.clientsModel.total.committedText).toBe(m.total.committedText);
    expect(t.clientsModel.total.anticipatedText).toBe(m.total.anticipatedText);
    expect(ctx.clTot(ctx.ownerModel.total)).toBe(fr(2100));
    expect(t.clTot(t.ownerModel.total)).toBe(fr(3000));
  });

  it('Over the year in Weighted: the Weighted fee column and the fee title with both amounts', () => {
    const data = {
      year: 2027, weights: W, months: [{ month: 1, source: 'snapshot' }],
      deals: [{ costGridId: 'cg-A', name: 'A', clientId: 'c1', clientName: 'Acme', currency: 'EUR', current: { stage: 'Expected', feeEur: 1000 }, cells: [null] }],
    };
    const ctx = instance({ state: state({ tab: 'overview', mov: 'year' }), yearGrid: { year: 2027, loading: false, error: null, data } });
    expect(ctx.gridWeights).toEqual(W);
    const r = ctx.gridModel.rows[0];
    expect(r.feeShown).toBe(fr(500));
    expect(r.feeTitle).toBe(fr(500) + ' weighted · ' + fr(1000) + ' real');
    const t = instance({ state: state({ tab: 'overview', mov: 'year', reading: 'total' }), yearGrid: { year: 2027, loading: false, error: null, data } });
    expect(t.gridWeights).toBeNull();
    expect(t.gridModel.rows[0].feeShown).toBe(fr(1000));
  });

  it('the deal history drawer is weighted with the weight of each entry, and real in Total', () => {
    const answer = {
      costGridId: 'cg-A', proposalName: 'A', current: { stage: 'SIP', feeEur: 1000, currency: 'EUR', feeOriginal: 1000, weight: 10 },
      events: [], snapshots: [], inStageSince: null,
    };
    const ctx = instance({ drawer: { open: true, answer } });
    expect(ctx.dealModel.tiles.fee).toBe(fr(100));
    expect(ctx.dealModel.tiles.feeTitle).toBe(fr(100) + ' weighted · ' + fr(1000) + ' real');
    const t = instance({ state: state({ reading: 'total' }), drawer: { open: true, answer } });
    expect(t.dealModel.tiles.fee).toBe(fr(1000));
    expect(t.dealModel.tiles.feeTitle).toBeUndefined();
  });

  it('on the Snapshots tab the switch does nothing and the reading stays', () => {
    const ctx = instance({ state: state({ tab: 'snapshots', reading: 'weighted' }) });
    ctx.setReading('total');
    expect(ctx.state.reading).toBe('weighted');
    expect(ctx.syncUrl).not.toHaveBeenCalled();
    const o = instance({ state: state({ tab: 'overview', reading: 'weighted' }) });
    o.setReading('total');
    expect(o.state.reading).toBe('total');
  });

  it('the toggle and the notes in the markup: disabled with its title on Snapshots, no inline weighted copy, no .pr-ph-reserved', () => {
    const html = readFileSync('pipeline-reporting.html', 'utf8').replace(/\r\n/g, '\n');
    expect(html).toContain(":disabled=\"controlsDisabled || state.tab === 'snapshots'\" :title=\"state.tab === 'snapshots' ? 'Snapshots show both Total and Weighted' : null\" @click=\"setReading('total')\"");
    expect(html).toContain(":disabled=\"controlsDisabled || state.tab === 'snapshots'\" :title=\"state.tab === 'snapshots' ? 'Snapshots show both Total and Weighted' : null\" @click=\"setReading('weighted')\"");
    expect(html).toContain('Weights differ between these dates · each line is read with its own weights');
    expect(html).not.toContain('Real values · weighting not applied here yet');
    expect(html).not.toContain('pr-ph-reserved');
    expect(html).not.toContain('v-html');
    expect(src).not.toMatch(/Intl\.NumberFormat|toLocaleString\([^)]*currency/);
  });
});

describe('pipeline-reporting Sold vs planned in the Phasing chart card', () => {
  const src = readFileSync('js/pages/pipeline-reporting.js', 'utf8');
  const html = readFileSync('pipeline-reporting.html', 'utf8').replace(/\r\n/g, '\n');
  const apiStub = {};
  let opts;
  const loadOpts = () => {
    let o = null;
    const app = { component() { return app; }, mount() { return app; } };
    new Function('Vue', 'window', 'document', 'initNav', 'Api', src)({ createApp(x) { o = x; return app; } }, window, document, () => null, apiStub);
    return o;
  };
  const CUR = [{ code: 'EUR', symbol: '€', locale: 'it-IT' }];
  const W = { sip: 10, expected: 50, anticipated: 90, committed: 100 };
  const MONTHS = Array.from({ length: 12 }, (_, i) => '2027-' + String(i + 1).padStart(2, '0'));
  const state = (over = {}) => ({ year: 2027, asOf: 'today', compare: null, reading: 'total', tab: 'phasing', cview: 'pot', mov: 'between', phk: 'proposal', amt: 'eur', phc: 'svp', phm: 'cumulative', evo: { view: 'stacked', mix: false, onRequest: false, lost: false }, ...over });
  const entity = (name, stage, eur, month = '2027-01') => ({
    costGridId: 'cg-' + name, entityId: 'v-' + name, name, stage, currency: 'EUR', currencyRate: 1, phased: true,
    months: { [month]: { hours: null, amountOriginal: eur, amountEur: eur } },
  });
  const reading = (kind, entities, weights = null) => ({ asOf: '2027-01-15', snapshotId: null, kind, phasingRecorded: true, weights, months: MONTHS, entities, totals: {} });
  const deal = (name, stage, fee) => ({ costGridId: 'cg-' + name, versionId: 'v-' + name, proposalName: name, stage, clientId: 'c1', clientName: 'Acme', ownerId: 'o1', ownerName: 'Ada', currency: 'EUR', currencyRate: 1, feeOriginal: fee, feeEur: fee });
  const money = (v) => window.formatMoney(v, 'EUR', CUR, { rounded: true });
  const PROPOSALS = () => reading('proposal', [entity('A', 'SIP', 1000), entity('B', 'Committed', 2000, '2027-02')], W);
  const PROJECTS = () => reading('project', [entity('B', 'Committed', 500, '2027-02')], W);

  function instance(extra = {}) {
    const ctx = {
      state: state(), syncUrl: vi.fn(), _lastUrl: { year: 2027 }, currencies: CUR, loading: false, phone: false, phChartWidth: 800,
      now: { asOf: '2027-01-15', weights: W, target: null }, todayIso: '2027-01-15', snapshots: [],
      nowDeals: { deals: [deal('A', 'SIP', 1000), deal('B', 'Committed', 2000)] },
      clientsPots: { pots: [], clientGroups: {}, stageSince: {} }, clientsKey: '2027|today', clientsLoading: false, clientsError: null,
      clientFilters: { stages: [], ownerId: null, currency: null },
      phasing: { cache: { '2027|today|proposal': PROPOSALS() }, loading: false, error: null },
      svp: { loading: false, error: null },
      phFilter: { stages: [], clientId: '', potId: '' },
      drawer: { open: false, answer: null }, potDrawer: { open: false, potId: null }, targets: {},
      ...extra,
    };
    ctx._phasingCounter = window.createRequestCounter();
    ctx._phasingToken = ctx._phasingCounter.next();
    for (const [k, f] of Object.entries(opts.methods)) if (!(k in ctx)) ctx[k] = f.bind(ctx);
    for (const [k, f] of Object.entries(opts.computed)) if (!(k in ctx)) Object.defineProperty(ctx, k, { get: () => f.call(ctx), configurable: true });
    return ctx;
  }
  const withBoth = (extra = {}) => instance({ phasing: { cache: { '2027|today|proposal': PROPOSALS(), '2027|today|project': PROJECTS() }, loading: false, error: null }, ...extra });
  beforeEach(async () => {
    for (const m of ['pipeline-reporting-view', 'pipeline-year', 'pipeline-clients', 'money', 'pipeline-phasing', 'pipeline-forecast-chart', 'pipeline-year-grid', 'pipeline-deal-history']) await import('./' + m + '.js');
    opts = loadOpts();
  });

  it('the page carries phc and phm in the state, the URL and the reload path', () => {
    expect(src).toMatch(/phc: 'forecast', phm: 'cumulative'/);
    expect(src).toContain('phc: keep.phc, phm: keep.phm');
    const on = instance({ state: state({ phm: 'monthly' }) }).currentUrl();
    expect(on.phc).toBe('svp');
    expect(on.phm).toBe('monthly');
    const off = instance({ state: state({ phc: 'forecast', phm: 'cumulative' }) }).currentUrl();
    expect(off.phc).toBeNull();
    expect(off.phm).toBeNull();
    // ?tab=phasing&phc=svp&phm=monthly reopens the view
    const parsed = window.parseReportingUrl('?tab=phasing&phc=svp&phm=monthly');
    const resolved = window.resolveReportingState({ url: parsed, years: [2027], snapshots: [], storedYear: null, currentYear: 2027 });
    expect(resolved.phc).toBe('svp');
    expect(resolved.phm).toBe('monthly');
  });

  it('selectPhasingChart and selectSvpMode set the state, keep the reload URL and write the address', () => {
    apiStub.pipelineReporting = { phasing: vi.fn().mockResolvedValue(PROJECTS()) };
    const ctx = instance({ state: state({ phc: 'forecast' }) });
    ctx.selectPhasingChart('svp');
    expect(ctx.state.phc).toBe('svp');
    expect(ctx._lastUrl.phc).toBe('svp');
    expect(ctx.syncUrl).toHaveBeenCalled();
    ctx.selectSvpMode('monthly');
    expect(ctx.state.phm).toBe('monthly');
    expect(ctx._lastUrl.phm).toBe('monthly');
    ctx.selectSvpMode('nonsense');
    expect(ctx.state.phm).toBe('monthly');
    ctx.selectPhasingChart('forecast');
    expect(ctx.state.phc).toBe('forecast');
    expect(ctx._lastUrl.phc).toBeNull();
  });

  it('opening Sold vs planned with only the proposal reading cached asks for kind=project once', async () => {
    const phasing = vi.fn().mockResolvedValue(PROJECTS());
    apiStub.pipelineReporting = { phasing };
    const ctx = instance({ state: state({ phc: 'forecast' }) });
    ctx.selectPhasingChart('svp');
    await ctx.ensureSvp();
    expect(phasing).toHaveBeenCalledTimes(1);
    expect(phasing).toHaveBeenCalledWith(2027, 'today', 'project');
    expect(ctx.phasing.cache['2027|today|project']).toBeTruthy();
    expect(ctx.svp.loading).toBe(false);
    expect(ctx.svp.error).toBeNull();
    await ctx.ensureSvp();
    expect(phasing).toHaveBeenCalledTimes(1);
  });

  it('with Project phasing selected it asks for the proposal reading instead', async () => {
    const phasing = vi.fn().mockResolvedValue(PROPOSALS());
    apiStub.pipelineReporting = { phasing };
    const ctx = instance({ state: state({ phk: 'project' }), phasing: { cache: { '2027|today|project': PROJECTS() }, loading: false, error: null } });
    await ctx.ensureSvp();
    expect(phasing).toHaveBeenCalledTimes(1);
    expect(phasing).toHaveBeenCalledWith(2027, 'today', 'proposal');
  });

  it('a late answer of the selection left does not replace the lines', async () => {
    let resolve;
    apiStub.pipelineReporting = { phasing: vi.fn(() => new Promise((r) => { resolve = r; })) };
    const ctx = instance();
    const p = ctx.ensureSvp();
    expect(ctx.svpSeries).toBeNull();
    // the selection changes meanwhile (As of, year, kind): the token moves on and the cache is not written
    ctx._phasingToken = ctx._phasingCounter.next();
    ctx.phasing = { cache: { '2027|today|proposal': PROPOSALS() }, loading: false, error: null };
    resolve(PROJECTS());
    await p;
    expect(ctx.phasing.cache['2027|today|project']).toBeUndefined();
    expect(ctx.svpSeries).toBeNull();
    expect(ctx.svp.error).toBeNull();
  });

  it('a failed read puts the banner state in the card and leaves the rest of the tab alone, Retry asks again', async () => {
    const phasing = vi.fn().mockRejectedValueOnce(new Error('boom')).mockResolvedValueOnce(PROJECTS());
    apiStub.pipelineReporting = { phasing };
    const ctx = instance();
    await ctx.ensureSvp();
    expect(ctx.svp.error).toBeTruthy();
    expect(ctx.svp.loading).toBe(false);
    expect(ctx.phasing.error).toBeNull();
    expect(ctx.phReady).toBe(true);
    expect(ctx.svpSeries).toBeNull();
    await ctx.retrySvp();
    expect(phasing).toHaveBeenCalledTimes(2);
    expect(ctx.svp.error).toBeNull();
    expect(ctx.svpSeries).not.toBeNull();
  });

  it('does nothing on a phone, on the Forecast view or on a snapshot with no phasing recorded', async () => {
    const phasing = vi.fn().mockResolvedValue(PROJECTS());
    apiStub.pipelineReporting = { phasing };
    await instance({ phone: true }).ensureSvp();
    await instance({ state: state({ phc: 'forecast' }) }).ensureSvp();
    await instance({ state: state({ asOf: 's1' }), snapshots: [{ id: 's1', asOf: '2026-10-31', kind: 'month_end', phasingRecorded: false, weights: W }], phasing: { cache: {}, loading: false, error: null } }).ensureSvp();
    expect(phasing).not.toHaveBeenCalled();
  });

  it('series: two independent sets, cumulative by default, monthly on request, the summary in the exact copy', () => {
    const ctx = withBoth();
    const s = ctx.svpSeries;
    expect(s.months[0].proposals).toBe(1000);
    expect(s.months[1].proposals).toBe(3000);
    expect(s.months[1].projects).toBe(500);
    expect(ctx.svpSummary).toBe('Proposals ' + money(3000) + ' · Projects ' + money(500) + ' · Difference ' + money(-2500));
    const m = withBoth({ state: state({ phm: 'monthly' }) });
    expect(m.svpSeries.months[1].proposals).toBe(2000);
    expect(m.svpChart.months[1].ariaLabel).not.toContain('cumulative');
    expect(ctx.svpChart.months[1].ariaLabel).toContain('cumulative');
    expect(ctx.svpChart.lines.map(l => l.key)).toEqual(['proposals', 'projects']);
  });

  it('series in Weighted uses the reading weights, in Total real values', () => {
    const w = withBoth({ state: state({ reading: 'weighted' }) });
    expect(w.svpSeries.months[0].proposals).toBeCloseTo(100, 6);
    expect(w.svpSeries.totals.projects).toBeCloseTo(500, 6);
    expect(withBoth().svpSeries.months[0].proposals).toBe(1000);
  });

  it('the filters apply to both sets', () => {
    const ctx = withBoth({ phFilter: { stages: ['SIP'], clientId: '', potId: '' } });
    expect(ctx.svpSeries.totals.proposals).toBe(1000);
    expect(ctx.svpSeries.totals.projects).toBe(0);
  });

  it('no project row: the Projects line is zero and the note says so', () => {
    const none = instance({ phasing: { cache: { '2027|today|proposal': PROPOSALS(), '2027|today|project': reading('project', [], W) }, loading: false, error: null } });
    expect(none.svpNoProjects).toBe(true);
    expect(none.svpSeries.totals.projects).toBe(0);
    expect(none.svpNoProjectsText).toBe('No project phasing in 2027.');
    expect(withBoth().svpNoProjects).toBe(false);
  });

  it('the markup: selectors, summary, legend, month areas and the banner in the card, never on a phone', () => {
    expect(html).toContain('aria-label="Sold vs planned"');
    expect(html).toContain('aria-label="Chart view"');
    expect(html).toContain("selectPhasingChart('forecast')");
    expect(html).toContain("selectPhasingChart('svp')");
    expect(html).toContain('>Forecast evolution</button>');
    expect(html).toContain('>Sold vs planned</button>');
    expect(html).toContain("selectSvpMode('cumulative')");
    expect(html).toContain("selectSvpMode('monthly')");
    expect(html).toContain('>Cumulative</button>');
    expect(html).toContain('>Monthly</button>');
    const at = html.indexOf('aria-label="Sold vs planned"');
    const section = html.slice(at, html.indexOf('</section>', at));
    expect(section).toContain('v-for="m in svpChart.months"');
    expect(section).toContain('tabindex="0"');
    expect(section).toContain(':aria-label="m.ariaLabel"');
    expect(section).not.toContain('<title>{{ m.title }}</title>');
    expect(section).not.toContain('<title>');
    expect(section).toContain('@mouseenter="showSvpHover(m, $event)"');
    expect(section).toContain('@focus="showSvpHover(m, $event)"');
    expect(section).toContain('@mouseleave="hideSvpHover"');
    expect(section).toContain('@blur="hideSvpHover"');
    expect(section).toContain(':aria-describedby="svpDescribedBy(m.month)"');
    expect(section).toContain('id="pr-svp-pop"');
    expect(section).toContain('class="pr-evo-pop pr-svp-pop" role="tooltip"');
    expect(section).toContain('v-if="svpHoverModel && !phone"');
    expect(section).toContain('{{ svpHoverModel.heading }}');
    expect(section).toContain('{{ r.monthText }}');
    expect(section).toContain('{{ r.cumulativeText }}');
    expect(section).not.toContain('v-html');
    expect(section).toContain('{{ svpSummary }}');
    expect(section).toContain('>Proposals<');
    expect(section).toContain('>Projects<');
    expect(section).toContain('@click="retrySvp"');
    expect(section).toContain('{{ svpNoProjectsText }}');
    const opening = html.slice(html.lastIndexOf('<section', at), at);
    expect(opening).toContain('!phone');
    expect(opening).toContain("state.phc === 'svp'");
    expect(html).toContain('phc !== \'svp\'');
    expect(html).not.toContain('v-html');
  });

  it('the month areas are drawn before the lines and the lines let the pointer through', () => {
    const at = html.indexOf('aria-label="Sold vs planned"');
    const section = html.slice(at, html.indexOf('</section>', at));
    expect(section.indexOf('v-for="m in svpChart.months"')).toBeGreaterThan(-1);
    expect(section.indexOf('v-for="m in svpChart.months"')).toBeLessThan(section.indexOf('v-for="l in svpChart.lines"'));
    expect(css).toMatch(/\.pr-svp-line \{[^}]*pointer-events: none/);
    expect(css).toMatch(/\.pr-svp \{[^}]*position: relative/);
    expect(css).toMatch(/\.pr-svp-pop \{[^}]*width: min\(340px/);
  });

  it('the card stays for Project phasing with no projects: proposals line, "No project phasing", neutral banner copy', () => {
    const ctx = instance({
      state: state({ phk: 'project' }),
      phasing: { cache: { '2027|today|project': reading('project', [], W), '2027|today|proposal': PROPOSALS() }, loading: false, error: null },
    });
    expect(ctx.phRows).toHaveLength(0);
    expect(ctx.svpProposalsAll.length).toBeGreaterThan(0);
    expect(ctx.svpNoProjects).toBe(true);
    expect(ctx.svpSeries.totals.proposals).toBe(3000);
    const at = html.indexOf('aria-label="Sold vs planned"');
    const opening = html.slice(html.lastIndexOf('<section', at), at);
    expect(opening).toContain('svpProposalsAll.length');
    expect(opening).toContain('svpProjectsAll.length');
    expect(opening).not.toMatch(/&& phRows\.length &&/);
    expect(html).toContain('Couldn’t load the phasing for Sold vs planned');
    expect(html).not.toContain('Couldn’t load the project phasing');
  });

  it('the styles: classes .pr-svp-, tokens only', () => {
    expect(css).toContain('.pr-svp-line.is-proposals');
    expect(css).toMatch(/\.pr-svp-line\.is-proposals \{[^}]*var\(--chart-phasing\)/);
    expect(css).toMatch(/\.pr-svp-line\.is-projects \{[^}]*var\(--chart-committed\)/);
    const block = css.slice(css.indexOf('/* Sold vs planned'));
    expect(block).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
  });
});
