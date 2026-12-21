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

describe('pipeline-reporting.html evolution chart and Take snapshot source', () => {
  const script = readFileSync('js/pages/pipeline-reporting.js', 'utf8').replace(/\r\n/g, '\n');

  it('loads the chart module before the page script', () => {
    const raw = rawReadFileSync('pipeline-reporting.html', 'utf8');
    const chart = raw.indexOf('src="js/lib/pipeline-evolution-chart.js?v=1"');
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
    expect(page).toMatch(/<svg[^>]*viewBox="0 0 1000 300"[^>]*role="group"|<svg[^>]*role="group"[^>]*viewBox="0 0 1000 300"/);
    expect(page).toContain('<pattern');
    expect(page).toContain('The first month-end snapshot');
  });

  it('makes every column a keyboard-operable button that selects its snapshot', () => {
    const g = /<g[^>]*v-for="c in chart\.columns"[^>]*>/.exec(page);
    expect(g).not.toBeNull();
    expect(g[0]).toContain('role="button"');
    expect(g[0]).toContain('tabindex="0"');
    expect(g[0]).toContain(':aria-label="c.ariaLabel"');
    expect(g[0]).toContain('@click="selectAsOf(c.id)"');
    expect(g[0]).toMatch(/@keydown\.enter[^"]*="selectAsOf\(c\.id\)"/);
    expect(g[0]).toMatch(/@keydown\.space[^"]*="selectAsOf\(c\.id\)"/);
  });

  it('draws the target, its milestones, the scheduled change and the W marker with titles as text', () => {
    for (const s of ['chart.target.steps', 'chart.target.milestones', 'chart.target.scheduled', 'chart.weightMarkers',
      'chart.todayX', 'chart.target.endLabel', '<title>{{ m.title || m.label }}</title>', '<title>{{ w.title }}</title>']) {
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
    expect(raw).toMatch(/css\/pipeline-reporting\.css\?v=([3-9]|\d{2,})"/);
    expect(raw).toMatch(/js\/pages\/pipeline-reporting\.js\?v=([3-9]|\d{2,})"/);
  });
});

// Behaviour: the page script is run with a stub of Vue.createApp that hands back its options, so the
// computed properties and methods can be called on a minimal instance without a CDN build of Vue.
describe('pipeline-reporting page script behaviour', () => {
  const src = readFileSync('js/pages/pipeline-reporting.js', 'utf8');
  function options() {
    let opts = null;
    const app = { component() { return app; }, mount() { return app; } };
    new Function('Vue', 'window', 'document', 'initNav', 'Api', src)({ createApp(o) { opts = o; return app; } }, window, document, () => null, {});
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

    it('reaches the disabled Clients and Phasing tabs with the arrows', () => {
      tabs[0].focus();
      press('ArrowRight');
      expect(document.activeElement).toBe(tabs[1]);
      press('ArrowRight');
      expect(document.activeElement).toBe(tabs[2]);
    });

    it('Enter and Space are not handled by the arrows (the button click activates), and a disabled tab never activates', () => {
      tabs[1].focus();
      for (const key of ['Enter', ' ']) {
        const e = press(key);
        expect(e.defaultPrevented).toBe(false);
        expect(document.activeElement).toBe(tabs[1]);
      }
      const ctx = { state: { tab: 'overview' }, syncUrl: vi.fn() };
      opts.methods.selectTab.call(ctx, 'clients');
      opts.methods.selectTab.call(ctx, 'phasing');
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
