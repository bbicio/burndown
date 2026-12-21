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

  it('shows the three later tabs disabled with a tooltip and no Take snapshot', () => {
    for (const tab of ['Clients', 'Phasing', 'Snapshots']) {
      const m = new RegExp('<[^>]*role="tab"[^>]*>\\s*' + tab + '\\s*<').exec(page);
      expect(m, tab).not.toBeNull();
      expect(m[0], tab).toContain('aria-disabled="true"');
      expect(m[0], tab).toContain('title="Coming soon"');
      expect(m[0], tab).toContain('tabindex="0"');
    }
    expect(page).not.toContain('Take snapshot');
    expect(page).not.toContain('Take first snapshot');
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
