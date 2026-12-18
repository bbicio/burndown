// The Team assistant panel of planning.html: its markup, its stylesheet rules and the page methods that drive it.
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { extractBlock } from '../../scripts/lib/extract-source.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const html = readFileSync(join(ROOT, 'planning.html'), 'utf8');
const css = readFileSync(join(ROOT, 'css/planning.css'), 'utf8');
const pageJs = readFileSync(join(ROOT, 'js/pages/planning.js'), 'utf8');

// One method of the page's Vue options, as a plain function to call with a fake `this`.
function pageMethod(head) {
  return new Function(`return { ${extractBlock(pageJs, head)} };`)()[head.replace(/^async /, '').slice(0, head.replace(/^async /, '').indexOf('('))];
}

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


describe('Team assistant panel — header and help popover', () => {
  const panel = panelHtml();
  const header = panel.slice(panel.indexOf('class="ta-header"'), panel.indexOf('class="ta-convo"'));

  it('puts the help button after the title, with its label and state', () => {
    const btn = header.match(/<button[^>]*ref="taHelpBtn"[^>]*>/);
    expect(btn).not.toBeNull();
    expect(header.indexOf('ref="taHelpBtn"')).toBeGreaterThan(header.indexOf('id="taTitle"'));
    expect(btn[0]).toContain('aria-label="How the Team assistant works"');
    expect(btn[0]).toMatch(/:aria-expanded="taHelpOpen/);
    expect(btn[0]).toContain('aria-controls="taHelpPopover"');
    const afterBtn = header.slice(header.indexOf('ref="taHelpBtn"'));
    expect(afterBtn.slice(0, afterBtn.indexOf('</button>'))).toContain('<ph-icon name="info"');
  });

  it('shows TEAM_ASSISTANT_HELP in a popover dialog inside the help box', () => {
    const box = header.slice(header.indexOf('ref="taHelpBox"'));
    const pop = box.match(/<div[^>]*id="taHelpPopover"[^>]*>/);
    expect(pop).not.toBeNull();
    expect(pop[0]).toContain('class="pl-popover');
    expect(pop[0]).toContain('role="dialog"');
    expect(pop[0]).toContain('v-if="taHelpOpen"');
    expect(box).toContain('{{ taHelp.title }}');
    expect(box).toContain('v-for="item in taHelp.items"');
    expect(pageJs).toContain('taHelp() { return window.TEAM_ASSISTANT_HELP; }');
  });

  it('keeps the close button inside .ta-header-actions', () => {
    const actions = header.slice(header.indexOf('class="ta-header-actions"'));
    expect(header.indexOf('class="ta-header-actions"')).toBeGreaterThan(-1);
    expect(actions).toContain('aria-label="Close Team assistant"');
  });

  it('starts with the help closed', () => {
    expect(pageJs).toMatch(/taHelpOpen: false/);
  });
});

describe('Team assistant panel — Esc and click outside', () => {
  const onDocKeydown = pageMethod('onDocKeydown(e) {');
  const onDocClick = pageMethod('onDocClick(e) {');
  const esc = { key: 'Escape' };
  const vm = extra => {
    let focused = 0;
    const self = { legendOpen: false, periodMenuOpen: false, taOpen: true, taHelpOpen: true, taFull: false,
      $refs: { taHelpBtn: { focus: () => { focused++; } } }, ...extra };
    return { self, focused: () => focused };
  };

  it('closes the help first and gives the focus back to its button', () => {
    const { self, focused } = vm();
    onDocKeydown.call(self, esc);
    expect(self.taHelpOpen).toBe(false);
    expect(self.taOpen).toBe(true);
    expect(focused()).toBe(1);
    onDocKeydown.call(self, esc);
    expect(self.taOpen).toBe(false);
  });

  it('keeps full screen chosen when Esc closes the panel', () => {
    const { self } = vm({ taFull: true });
    onDocKeydown.call(self, esc);
    onDocKeydown.call(self, esc);
    expect(self.taOpen).toBe(false);
    expect(self.taFull).toBe(true);
  });

  it('closes the help on a click outside its box, not inside', () => {
    const inside = {};
    const box = { contains: t => t === inside };
    const self = { legendOpen: false, periodMenuOpen: false, taHelpOpen: true, $refs: { taHelpBox: box } };
    onDocClick.call(self, { target: inside });
    expect(self.taHelpOpen).toBe(true);
    onDocClick.call(self, { target: {} });
    expect(self.taHelpOpen).toBe(false);
  });
});

describe('Team assistant panel — full screen', () => {
  const panel = panelHtml();
  const header = panel.slice(panel.indexOf('class="ta-header"'), panel.indexOf('class="ta-convo"'));
  const actions = header.slice(header.indexOf('class="ta-header-actions"'));

  it('puts ta-full on the panel only above the phone layout', () => {
    const open = panel.slice(0, panel.indexOf('>'));
    expect(open).toContain(`'ta-full': taFull && !isPhone`);
    expect(pageJs).toContain('taFull: false');
  });

  it('has a toggle before the close button, hidden on the phone', () => {
    const btn = actions.match(/<button[^>]*@click="taFull = !taFull"[^>]*>[^]*?<\/button>/);
    expect(btn).not.toBeNull();
    const b = btn[0];
    expect(b).toContain('v-if="!isPhone"');
    expect(b).toContain(':aria-pressed="taFull');
    expect(b).toContain('Exit full screen');
    expect(b).toContain('Expand to full screen');
    expect(b).toContain('minimize');
    expect(b).toContain('maximize');
    expect(actions.indexOf('@click="taFull = !taFull"')).toBeLessThan(actions.indexOf('aria-label="Close Team assistant"'));
  });

  it('shows the waiting text in the tables column at full screen only', () => {
    const tables = panel.slice(panel.indexOf('class="ta-tables"'));
    const p = tables.match(/<[a-z]+[^>]*v-if="([^"]*)"[^>]*>\s*The best, alternative and available teams appear here\. Pick a project, then press Calculate team or ask in the chat\.\s*</);
    expect(p).not.toBeNull();
    expect(p[1]).toContain('taFull');
    expect(p[1]).toContain('!taTables');
  });

  it('turns the panel into a two-column grid outside every @media', () => {
    const full = rule('#teamAssistantPanel.ta-full');
    expect(full).toMatch(/display:\s*grid/);
    expect(full).toMatch(/grid-template-columns:\s*minmax\(320px,\s*34%\)\s+1fr/);
    expect(full).toMatch(/grid-template-rows:\s*auto\s+1fr/);
    expect(full).toMatch(/width:\s*100vw/);
    expect(full).toMatch(/right:\s*-100vw/);
    expect(rule('#teamAssistantPanel.ta-full.open')).toMatch(/right:\s*0/);
    expect(rule('.ta-full .ta-header')).toMatch(/grid-column:\s*1\s*\/\s*-1/);
  });

  it('lets the chat fill the left column and both columns scroll on their own', () => {
    expect(rule('.ta-full .ta-chat')).toMatch(/max-height:\s*none/);
    expect(rule('.ta-full .ta-chat')).toMatch(/flex:\s*1/);
    for (const sel of ['.ta-full .ta-convo', '.ta-full .ta-tables']) {
      expect(rule(sel)).toMatch(/min-height:\s*0/);
      expect(rule(sel)).toMatch(/overflow(-y)?:\s*auto/);
    }
  });
});

describe('Team assistant panel — download XLSX', () => {
  const panel = panelHtml();
  const header = panel.slice(panel.indexOf('class="ta-header"'), panel.indexOf('class="ta-convo"'));
  const actions = header.slice(header.indexOf('class="ta-header-actions"'));

  it('has the download button before the full-screen toggle, at every width', () => {
    const btn = actions.match(/<button[^>]*@click="taExport"[^>]*>[^]*?<\/button>/);
    expect(btn).not.toBeNull();
    const b = btn[0];
    expect(b).toContain('aria-label="Download the team tables as XLSX"');
    expect(b).toContain(':disabled="!taTables"');
    expect(b).toContain('<ph-icon name="download"');
    expect(b).toContain('Download XLSX');
    expect(b).not.toContain('v-if');
    expect(actions.indexOf('@click="taExport"')).toBeLessThan(actions.indexOf('@click="taFull = !taFull"'));
  });

  const row = (name, extra = {}) => ({
    resourceId: name, name, roleCode: 'DEV', score: 70.04, roleHours: 10, tags: [], projects: [{ name: '+cmd', hours: 2 }],
    tasks: [], topics: [], freeAvg: 5, freeMin: 1, currentLoad: 3, hoursOnProject: 0, flags: [], rationale: '@why', ...extra,
  });
  const tables = {
    best: [{ role: 'DEV', rows: [row('=HYPERLINK("x")')] }],
    alternative: [{ role: 'QA', rows: [], note: 'No alternative.' }],
    available: [{ role: 'DEV', rows: [row('Sara Conti', { currentLoad: undefined })] }],
    proposed: [{ role: 'DEV', roleLabel: 'Developer', status: 'assigned', neededHours: 40,
      person: { name: '=SUM(A1)', roleLabel: 'Developer', score: 70, table: 'best', freeBefore: 64, freeAfter: 24, rationale: 'r' } }],
  };

  async function runExport(self) {
    await import('./team-assistant-ui.js');
    const sheets = [];
    let saved = null;
    globalThis.ExcelJS = {
      Workbook: class {
        constructor() { this.xlsx = { writeBuffer: async () => new ArrayBuffer(1) }; }
        addWorksheet(name) {
          const ws = { name, rows: [], columns: [], getColumn: () => ({}), addRow(values) {
            ws.rows.push(values);
            return { values, font: null, eachCell: () => {}, getCell: () => ({}) };
          } };
          sheets.push(ws);
          return ws;
        }
      },
    };
    globalThis.localYmd = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    const vm = { saveXlsx: async (buf, name) => { saved = name; }, ...self };
    await pageMethod('async taExport() {').call(vm);
    return { sheets, saved: () => saved };
  }

  it('writes Summary, Proposed team, Best, Alternative and Available from the helpers', async () => {
    const params = { roles: ['DEV'], includeAlternatives: false };
    const { sheets, saved } = await runExport({
      taTables: tables, taParams: params, taProjectId: 'p1',
      taProjectOptions: [{ id: 'p1', label: 'DEMO Valmora – HCP Portal Phase 2' }],
    });
    expect(sheets.map(s => s.name)).toEqual(['Summary', 'Proposed team', 'Best', 'Alternative', 'Available']);
    const summary = sheets[0].rows;
    expect(summary[0]).toEqual(['Project', 'DEMO Valmora – HCP Portal Phase 2']);
    expect(summary[1][0]).toBe('Generated');
    expect(typeof summary[1][1]).toBe('string');
    expect(summary.slice(2).map(r => r[1])).toEqual(window.describeParams(params));
    expect(summary[2][0]).toBe('Constraints');
    ['best', 'alternative', 'available'].forEach((key, i) => {
      expect(sheets[i + 2].rows).toEqual(window.teamSheetRows(tables[key]).map(r => r.values));
    });
    expect(sheets[1].rows).toEqual(window.proposalSheetRows(tables.proposed).map(r => r.values));
    expect(sheets[1].rows[1][1]).toBe('=SUM(A1)');
    for (const s of sheets) for (const r of s.rows) for (const v of r) {
      expect(v === null || typeof v === 'string' || typeof v === 'number').toBe(true);
    }
    expect(sheets[2].rows[2][0]).toBe('=HYPERLINK("x")');
    expect(saved()).toBe(window.teamExportFilename('DEMO Valmora – HCP Portal Phase 2', globalThis.localYmd(new Date())));
  });

  it('writes nothing without tables', async () => {
    const { sheets, saved } = await runExport({ taTables: null, taParams: {}, taProjectId: '', taProjectOptions: [] });
    expect(sheets).toEqual([]);
    expect(saved()).toBeNull();
  });
});

describe('Team assistant panel — phone header (visual check, 2026-12-15)', () => {
  it('keeps the title on one line at 390px: the download button drops its text below 768px', () => {
    const panel = panelHtml();
    expect(panel).toMatch(/<span class="ta-download-text">Download XLSX<\/span>/);
    const phone = css.slice(css.lastIndexOf('@media (max-width: 767.98px)'));
    expect(phone).toMatch(/\.ta-download-text\s*\{[^}]*display:\s*none/);
    expect(phone).toMatch(/\.ta-title\s*\{[^}]*white-space:\s*nowrap/);
  });
});

describe('Team assistant panel — questions without a project (2026-12-18)', () => {
  const panel = panelHtml();

  it('starts on "No project — general questions" and resets the chat from a watcher, not @change', () => {
    expect(panel).toMatch(/<option value="">No project — general questions<\/option>/);
    expect(panel).not.toContain('@change="taNewChat()"');
    expect(pageJs).toMatch(/taProjectId\(next, prev\) \{ if \(!window\.keepsChat\(prev, next\)\) this\.taNewChat\(\); \}/);
  });

  it('keeps the composer without a project; Calculate team still needs one', () => {
    expect(panel).toContain('class="ta-composer"');
    expect(panel).not.toMatch(/class="ta-composer"[^>]*v-if="taProjectId"|v-if="taProjectId"[^>]*class="ta-composer"/);
    expect(panel).toContain(':disabled="!taProjectId || taBusy" @click="taRank()"');
  });

  it('shows the invitation and the starters without a project', () => {
    const hint = panel.match(/<div v-if="!taProjectId" class="ta-hint">([^<]*)<\/div>/);
    expect(hint).not.toBeNull();
    expect(hint[1]).toBe('Ask about workload, project plans, role demand or unplanned work. Pick a project to also build its team.');
    expect(panel).toMatch(/<div v-if="!taMessages\.length" class="ta-starters">/);
    expect(pageJs).toContain('taStarters() { return starterPrompts(this.taRoles, { withProject: !!this.taProjectId }); }');
  });

  it('the filter watcher resets the selection without a second taNewChat', () => {
    const w = (pageJs.match(/taProjectOptions\(\) \{\s*if \(!window\.selectionStillValid[\s\S]*?\n\s*\},/) || [''])[0];
    expect(w).not.toBe('');
    expect(w).toContain("this.taProjectId = '';");
    expect(w).not.toContain('taNewChat');
  });

  async function send(vm0, { reply = 'ok', changeTo } = {}) {
    await import('./team-assistant-ui.js');
    globalThis.localYmd = () => '2099-01-14';
    const bodies = [];
    const vm = {
      taInput: 'Who is free?', taBusy: false, taMessages: [], taParams: {}, taError: null, taChatSeq: 0, $refs: {}, $nextTick: () => {},
      taApply() { this.applied = true; },
      async taCall(kind, body) { bodies.push({ kind, body }); if (changeTo !== undefined) changeTo(this); return { reply }; },
      ...vm0,
    };
    await pageMethod('async taSend() {').call(vm);
    return { vm, bodies };
  }

  it('taSend sends projectId null without a project', async () => {
    const { vm, bodies } = await send({ taProjectId: '' });
    expect(bodies).toHaveLength(1);
    expect(bodies[0].kind).toBe('chat');
    expect(bodies[0].body.projectId).toBe(null);
    expect(vm.taMessages.map(m => m.role)).toEqual(['user', 'assistant']);
  });

  it('keeps a reply sent without a project that arrives after the first project is picked', async () => {
    const { vm } = await send({ taProjectId: '' }, { changeTo: v => { v.taProjectId = 'p1'; } });
    expect(vm.taMessages.map(m => m.role)).toEqual(['user', 'assistant']);
    expect(vm.applied).toBe(true);
  });

  it('drops a reply when the chat was reset meanwhile (another project, New chat)', async () => {
    const { vm } = await send({ taProjectId: '' }, { changeTo: v => { v.taProjectId = 'p2'; v.taChatSeq++; v.taMessages = []; } });
    expect(vm.taMessages).toEqual([]);
    expect(vm.applied).toBeUndefined();
  });
});
