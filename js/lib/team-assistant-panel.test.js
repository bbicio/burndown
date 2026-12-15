// The Team assistant panel of planning.html: its markup, its stylesheet rules and the page methods that drive it.
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const html = readFileSync(join(ROOT, 'planning.html'), 'utf8');
const css = readFileSync(join(ROOT, 'css/planning.css'), 'utf8');

// From `<div id="teamAssistantPanel"` to the `</div>` that closes it.
function panelHtml() {
  const start = html.indexOf('<div id="teamAssistantPanel"');
  if (start < 0) throw new Error('teamAssistantPanel not found');
  const tag = /<div\b|<\/div>/g;
  tag.lastIndex = start;
  let depth = 0;
  for (let m; (m = tag.exec(html));) {
    depth += m[0] === '</div>' ? -1 : 1;
    if (depth === 0) return html.slice(start, m.index + m[0].length);
  }
  throw new Error('teamAssistantPanel is not closed');
}

// The stylesheet without its @media blocks.
function topLevelCss() {
  let out = '';
  let i = 0;
  while (i < css.length) {
    const at = css.indexOf('@media', i);
    if (at < 0) { out += css.slice(i); break; }
    out += css.slice(i, at);
    let j = css.indexOf('{', at);
    let depth = 0;
    for (; j < css.length; j++) {
      if (css[j] === '{') depth++;
      else if (css[j] === '}' && --depth === 0) { j++; break; }
    }
    i = j;
  }
  return out;
}

// The declarations of the top-level rule whose selector list is exactly `selector`.
function rule(selector) {
  const src = topLevelCss();
  const re = /([^{}]+)\{([^{}]*)\}/g;
  for (let m; (m = re.exec(src));) {
    const sel = m[1].replace(/\/\*[\s\S]*?\*\//g, '').trim();
    if (sel === selector) return m[2];
  }
  throw new Error(`${selector} not found`);
}

describe('Team assistant panel — structure of the drawer', () => {
  const panel = panelHtml();
  const at = s => panel.indexOf(s);

  it('keeps header, setup, chat, composer and tables in this order', () => {
    const order = ['class="ta-header"', 'class="ta-setup"', 'class="ta-chat"', 'class="ta-composer"', 'class="ta-tables"'].map(at);
    order.forEach(i => expect(i).toBeGreaterThan(-1));
    expect([...order].sort((a, b) => a - b)).toEqual(order);
  });

  it('keeps the close button and the project select', () => {
    expect(panel).toContain('aria-label="Close Team assistant"');
    expect(panel).toContain('ref="taSelect"');
  });

  it('keeps the drawer chat height and the scrolling tables', () => {
    expect(rule('.ta-chat')).toMatch(/max-height:\s*34vh/);
    expect(rule('.ta-tables')).toMatch(/flex:\s*1/);
    expect(rule('.ta-tables')).toMatch(/overflow:\s*auto/);
  });

  it('groups setup, chat and composer in .ta-convo, with .ta-tables after it', () => {
    const convo = at('class="ta-convo"');
    expect(convo).toBeGreaterThan(-1);
    expect(convo).toBeLessThan(at('class="ta-setup"'));
    // .ta-convo closes after the composer and before .ta-tables
    const open = panel.lastIndexOf('<div', convo);
    const rest = panel.slice(open);
    const tag = /<div\b|<\/div>/g;
    let depth = 0, end = -1;
    for (let m; (m = tag.exec(rest));) {
      depth += m[0] === '</div>' ? -1 : 1;
      if (depth === 0) { end = open + m.index; break; }
    }
    expect(end).toBeGreaterThan(at('class="ta-composer"'));
    expect(end).toBeLessThan(at('class="ta-tables"'));
  });
});

