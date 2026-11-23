import { describe, it, expect, vi, beforeEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { extractBlock } from '../../scripts/lib/extract-source.mjs';

// Save contract cycle 2: the editor says whether the draft is saved, asks before leaving a draft that is not, and
// asks "Save first?" before the four actions that start from the saved version. The page's Vue methods are cut out
// of costgrid.html (its js/pages/ script inlined by the test setup), the actions out of js/costgrid.js.
const html = readFileSync('costgrid.html', 'utf8');
const js = readFileSync('js/costgrid.js', 'utf8');

const LEAVE = ['You have unsaved changes. Leave without saving?', 'Leave', 'Stay'];
const SAVE_FIRST = ['You have unsaved changes. Save them first?', 'Save and continue', 'Cancel'];

function method(head, stubs) {
  const names = Object.keys(stubs);
  const src = `const o = { ${extractBlock(html, head)} }; return o;`;
  return new Function(...names, 'window', src)(...names.map(n => stubs[n]), stubs.window || window);
}

describe('leaving the editor', () => {
  let dirty, blocked, cgAsk, loc, ctx, writes;
  const pageStubs = () => ({
    cgNeedsSaveFirst: () => dirty || blocked,
    cgAsk,
    showDashboardView: vi.fn(id => { loc.href = '/portfolio.html#' + id; }),
    cgAutoSave: vi.fn(() => { writes++; }),
    cgSaveVersion: vi.fn(() => { writes++; }),
    window: { location: loc },
  });
  beforeEach(() => {
    dirty = false; blocked = false; writes = 0;
    cgAsk = vi.fn();
    loc = { href: '/costgrid.html' };
    ctx = { verId: 'v1', cgId: 'cg1', openVersion: vi.fn(async () => {}), backSaving: false };
  });

  const methods = () => {
    const s = pageStubs();
    return {
      s,
      goBack: method('async goBack() {', s).goBack,
      switchVersion: method('async switchVersion(verId) {', s).switchVersion,
      openLinkedProject: method('openLinkedProject(projId) {', s).openLinkedProject,
    };
  };

  it('goBack, switchVersion and openLinkedProject ask before leaving a dirty draft and do not ask on a clean one', async () => {
    const m = methods();
    await m.goBack.call(ctx);
    await m.switchVersion.call(ctx, 'v2');
    m.openLinkedProject.call(ctx, 'p1');
    expect(cgAsk).not.toHaveBeenCalled();
    expect(ctx.openVersion).toHaveBeenCalledWith('cg1', 'v2');
    expect(m.s.showDashboardView).toHaveBeenCalledWith('p1');

    dirty = true;
    const d = methods();
    ctx.openVersion.mockClear();
    loc.href = '/costgrid.html';
    await d.goBack.call(ctx);
    await d.switchVersion.call(ctx, 'v2');
    d.openLinkedProject.call(ctx, 'p1');
    expect(cgAsk).toHaveBeenCalledTimes(3);
    for (const call of cgAsk.mock.calls) expect(call.slice(0, 3)).toEqual(LEAVE);
    expect(loc.href).toBe('/costgrid.html');
    expect(ctx.openVersion).not.toHaveBeenCalled();
    expect(d.s.showDashboardView).not.toHaveBeenCalled();
  });

  it('a clean draft with only an invalid cell still asks before leaving, and beforeunload prevents', async () => {
    blocked = true;
    const m = methods();
    await m.goBack.call(ctx);
    await m.switchVersion.call(ctx, 'v2');
    m.openLinkedProject.call(ctx, 'p1');
    expect(cgAsk).toHaveBeenCalledTimes(3);
    for (const call of cgAsk.mock.calls) expect(call.slice(0, 3)).toEqual(LEAVE);
    expect(ctx.openVersion).not.toHaveBeenCalled();
    const { onBeforeUnload } = method('onBeforeUnload(e) {', pageStubs());
    const ev = { preventDefault: vi.fn(), returnValue: undefined };
    onBeforeUnload.call({}, ev);
    expect(ev.preventDefault).toHaveBeenCalled();
  });

  it('Leave proceeds without any write', async () => {
    dirty = true;
    const m = methods();
    await m.goBack.call(ctx);
    await m.switchVersion.call(ctx, 'v2');
    m.openLinkedProject.call(ctx, 'p1');
    expect(cgAsk).toHaveBeenCalledTimes(3);
    expect(loc.href).toBe('/costgrid.html');
    for (const call of cgAsk.mock.calls) await call[3]();
    expect(loc.href).toBe('/portfolio.html#p1');
    expect(ctx.openVersion).toHaveBeenCalledWith('cg1', 'v2');
    expect(writes).toBe(0);
    expect(m.s.cgAutoSave).not.toHaveBeenCalled();
  });

  it('goBack goes straight to the pipeline, with no wait', async () => {
    vi.useFakeTimers();
    const m = methods();
    m.goBack.call(ctx);
    expect(loc.href).toBe('/pipeline.html');
    vi.useRealTimers();
  });

  it('beforeunload prevents only when dirty', () => {
    const { onBeforeUnload } = method('onBeforeUnload(e) {', pageStubs());
    const ev = () => ({ preventDefault: vi.fn(), returnValue: undefined });
    const clean = ev();
    onBeforeUnload.call({}, clean);
    expect(clean.preventDefault).not.toHaveBeenCalled();
    dirty = true;
    const d = ev();
    const { onBeforeUnload: f } = method('onBeforeUnload(e) {', pageStubs());
    f.call({}, d);
    expect(d.preventDefault).toHaveBeenCalled();
    expect(d.returnValue).toBe('');
    const leaving = ev();
    f.call({ leaving: true }, leaving);
    expect(leaving.preventDefault).not.toHaveBeenCalled();
  });
});

describe('the save status', () => {
  const text = status => {
    const { saveStateText } = new Function(`return { ${extractBlock(html, 'saveStateText() {')} };`)();
    return saveStateText.call({ saveState: status });
  };

  it('the status element shows each of the four texts', () => {
    expect(text({ status: 'saved' })).toBe('All changes saved');
    expect(text({ status: 'dirty' })).toBe('Unsaved changes');
    expect(text({ status: 'saving' })).toBe('Saving…');
    expect(text({ status: 'failed', message: 'Task "T" is outside the version period.' })).toBe('Not saved: Task "T" is outside the version period.');
  });

  it('sits in the page head before Save, as a role="status" element, with Reload only for a reloadable failure', () => {
    const actions = html.slice(html.indexOf('<div class="ph-actions">'), html.indexOf('id="btnCgSave"'));
    expect(actions).toMatch(/role="status"/);
    expect(actions).toMatch(/v-if="saveState\.status === 'failed' && saveState\.reloadable"[^>]*@click="reloadVersion"/);
    expect(html).toMatch(/id="btnCgSave"[^>]*:disabled="saveState\.status === 'saved'"/);
  });

  it('Reload asks before discarding and reopens the version from the server', async () => {
    const cgAsk = vi.fn();
    const pending = new Set(['v1']);
    const stubs = { cgAsk, cgSyncFromApi: vi.fn(async () => {}), _cgCurrencyChangePending: pending };
    const { reloadVersion } = method('reloadVersion() {', stubs);
    const ctx = { cgId: 'cg1', verId: 'v1', openVersion: vi.fn(async () => {}) };
    reloadVersion.call(ctx);
    expect(cgAsk.mock.calls[0].slice(0, 3)).toEqual(['Discard your unsaved changes and reload this version?', 'Reload', 'Cancel']);
    expect(ctx.openVersion).not.toHaveBeenCalled();
    await cgAsk.mock.calls[0][3]();
    expect(stubs.cgSyncFromApi).toHaveBeenCalled();
    expect(ctx.openVersion).toHaveBeenCalledWith('cg1', 'v1');
    expect(pending.has('v1')).toBe(false);
  });
});

describe('Save first?', () => {
  function confirmWith({ dirty, outcome }) {
    const cgAsk = vi.fn();
    const stubs = { cgNeedsSaveFirst: () => dirty, cgAsk, cgSaveVersion: vi.fn(async () => outcome) };
    const names = Object.keys(stubs);
    const fn = new Function(...names, `${extractBlock(js, 'function cgConfirmSaveFirst(')}; return cgConfirmSaveFirst;`)(...names.map(n => stubs[n]));
    return { fn, cgAsk, stubs };
  }

  it('a clean draft proceeds at once', () => {
    const { fn, cgAsk } = confirmWith({ dirty: false });
    const proceed = vi.fn();
    fn(proceed);
    expect(proceed).toHaveBeenCalledTimes(1);
    expect(cgAsk).not.toHaveBeenCalled();
  });

  it('Save and continue saves, then proceeds on ok', async () => {
    const { fn, cgAsk, stubs } = confirmWith({ dirty: true, outcome: { kind: 'ok' } });
    const proceed = vi.fn();
    fn(proceed);
    expect(cgAsk.mock.calls[0].slice(0, 3)).toEqual(SAVE_FIRST);
    expect(proceed).not.toHaveBeenCalled();
    await cgAsk.mock.calls[0][3]();
    expect(stubs.cgSaveVersion).toHaveBeenCalledTimes(1);
    expect(proceed).toHaveBeenCalledTimes(1);
  });

  it('a failed Save and continue does not run the action', async () => {
    for (const outcome of [{ kind: 'rule', message: 'm' }, { kind: 'unknown', message: 'u' }, { kind: 'conflict', message: 'c' }, { kind: 'none' }]) {
      const { fn, cgAsk } = confirmWith({ dirty: true, outcome });
      const proceed = vi.fn();
      const abort = vi.fn();
      fn(proceed, abort);
      await cgAsk.mock.calls[0][3]();
      expect(proceed).not.toHaveBeenCalled();
      expect(abort).toHaveBeenCalledTimes(1);
    }
  });

  it('Cancel runs the abort and not the action', () => {
    const { fn, cgAsk } = confirmWith({ dirty: true });
    const proceed = vi.fn();
    const abort = vi.fn();
    fn(proceed, abort);
    cgAsk.mock.calls[0][4]();
    expect(proceed).not.toHaveBeenCalled();
    expect(abort).toHaveBeenCalledTimes(1);
  });

  it('Generate, Publish, New version and Clone of the open version ask "Save first?" when dirty', async () => {
    const asked = [];
    const base = {
      cgIsDraftDirty: () => true, cgNeedsSaveFirst: () => true,
      cgConfirmSaveFirst: vi.fn((proceed, abort) => { asked.push('ask'); if (abort) abort(); }),
      _cgActiveCgId: 'cg1', _cgActiveVersionId: 'v1',
      _cgDraft: { versionId: 'v1', pipeline: 'Draft', projectName: 'P', phases: [], linkedProjects: [] },
      cgSyncHeaderFromForm: () => {}, showInfo: vi.fn(), showConfirm: vi.fn(),
      cgLoad: () => ({ id: 'cg1', versions: [{ versionId: 'v1', pipeline: 'Draft' }], myPermission: 'owner' }),
      Api: { costGrids: { create: vi.fn(), versions: { duplicate: vi.fn(), publish: vi.fn() } } },
      _cgNewVersionInFlight: false, _cgCloneInFlight: false,
    };
    const names = Object.keys(base);
    const run = head => new Function(...names, 'window', `${extractBlock(js, head)}; return ${head.match(/function (\w+)/)[1]};`)(...names.map(n => base[n]), window);

    run('function cgGenerateProject(')();
    await run('async function cgPublishDraft(')();
    await run('async function cgCreateNewVersionDirect(')();
    expect(await run('async function cgCloneGrid(')('cg1', 'v1')).toBe(false);
    expect(asked).toEqual(['ask', 'ask', 'ask', 'ask']);
    expect(base.showConfirm).not.toHaveBeenCalled();
    expect(base.showInfo).not.toHaveBeenCalled();
    expect(base.Api.costGrids.versions.duplicate).not.toHaveBeenCalled();
    expect(base.Api.costGrids.create).not.toHaveBeenCalled();
  });

  it('Clone of another version than the open one does not ask', async () => {
    const ask = vi.fn();
    const stubs = {
      cgIsDraftDirty: () => true, cgNeedsSaveFirst: () => true, cgConfirmSaveFirst: ask,
      _cgActiveCgId: 'cg1', _cgActiveVersionId: 'v1', _cgCloneInFlight: false,
      cgLoadStructureFromApi: vi.fn(async () => false), showInfo: vi.fn(), cgLoad: () => null,
    };
    const names = Object.keys(stubs);
    const clone = new Function(...names, 'window', `${extractBlock(js, 'async function cgCloneGrid(')}; return cgCloneGrid;`)(...names.map(n => stubs[n]), window);
    await clone('cg2', 'v9');
    expect(ask).not.toHaveBeenCalled();
  });
});

describe('Save blocked by a cell that is not an amount', () => {
  function editor({ dirty = true } = {}) {
    const stubs = { dirty, _cgVueApp: null, cgAutoSave: vi.fn(async () => ({ kind: 'ok' })), clearTimeout: () => {}, _cgAutoSaveTimer: null };
    const src = ['function cgSetSaveState(', 'function cgRefreshSaveState(', 'function cgSetSaveBlock(', 'async function cgSaveVersion(']
      .map(h => extractBlock(js, h)).join('\n');
    const make = new Function('stubs', `
      const { _cgVueApp, cgAutoSave, clearTimeout, _cgAutoSaveTimer } = stubs;
      const cgIsDraftDirty = () => stubs.dirty;
      let _cgSaving = false;
      let _cgSaveBlock = null;
      const cgSaveState = { status: 'saved', message: '', reloadable: false };
      ${src}
      return { cgSetSaveBlock, cgSaveVersion, cgRefreshSaveState, cgSaveState, setSaving: v => { _cgSaving = v; } };`);
    return { ...make(stubs), stubs };
  }

  it('a blocked Save answers a rule outcome, sends nothing and shows the message as failed', async () => {
    const e = editor();
    e.cgSetSaveBlock('m');
    expect(e.cgSaveState).toMatchObject({ status: 'failed', message: 'm', blocked: true });
    expect(await e.cgSaveVersion()).toEqual({ kind: 'rule', message: 'm' });
    expect(e.stubs.cgAutoSave).not.toHaveBeenCalled();
    expect(e.cgSaveState.status).toBe('failed');
  });

  it('a block set while a Save is in flight is shown when that Save ends', () => {
    const e = editor();
    e.setSaving(true);
    e.cgSaveState.status = 'saving';
    e.cgSetSaveBlock('m');
    expect(e.cgSaveState.status).toBe('saving');
    e.setSaving(false);
    e.cgRefreshSaveState(); // what the end of a successful Save calls (js/api-sync.js)
    expect(e.cgSaveState).toMatchObject({ status: 'failed', message: 'm', blocked: true });
  });

  it('lifting the block returns the state to dirty, then Save saves', async () => {
    const e = editor();
    e.cgSetSaveBlock('m');
    e.cgSetSaveBlock(null);
    expect(e.cgSaveState).toMatchObject({ status: 'dirty', message: '', blocked: false });
    expect(await e.cgSaveVersion()).toEqual({ kind: 'ok' });
    expect(e.stubs.cgAutoSave).toHaveBeenCalledTimes(1);
    const clean = editor({ dirty: false });
    clean.cgSetSaveBlock('m');
    clean.cgSetSaveBlock(null);
    expect(clean.cgSaveState.status).toBe('saved');
  });

  it('cgNeedsSaveFirst is true for a dirty draft or an active block, and the four gates use it', () => {
    const make = (dirty) => new Function('cgIsDraftDirty', `let _cgSaveBlock = null; ${extractBlock(js, 'function cgNeedsSaveFirst(')}; return { cgNeedsSaveFirst, set: m => { _cgSaveBlock = m; } };`)(() => dirty);
    const clean = make(false);
    expect(clean.cgNeedsSaveFirst()).toBe(false);
    clean.set('m');
    expect(clean.cgNeedsSaveFirst()).toBe(true);
    expect(make(true).cgNeedsSaveFirst()).toBe(true);
    for (const head of ['async function cgPublishDraft(', 'async function cgCreateNewVersionDirect(', 'async function cgCloneGrid(', 'function cgGenerateProject(']) {
      const src = extractBlock(js, head);
      expect(src).toContain('cgNeedsSaveFirst()');
      expect(src).not.toContain('cgIsDraftDirty()');
    }
  });

  it('Save first? does not proceed on a clean draft while a block is active', async () => {
    const cgAsk = vi.fn();
    const stubs = { cgNeedsSaveFirst: () => true, cgAsk, cgSaveVersion: vi.fn(async () => ({ kind: 'rule', message: 'm' })) };
    const names = Object.keys(stubs);
    const fn = new Function(...names, `${extractBlock(js, 'function cgConfirmSaveFirst(')}; return cgConfirmSaveFirst;`)(...names.map(n => stubs[n]));
    const proceed = vi.fn();
    const abort = vi.fn();
    fn(proceed, abort);
    expect(proceed).not.toHaveBeenCalled();
    expect(cgAsk).toHaveBeenCalledTimes(1);
    await cgAsk.mock.calls[0][3]();
    expect(proceed).not.toHaveBeenCalled();
    expect(abort).toHaveBeenCalledTimes(1);
  });
});

describe('removing a cell with an invalid text lifts its mark', () => {
  const pruneInvalid = extractBlock(html, 'pruneInvalid() {');
  const syncSaveBlock = extractBlock(html, 'syncSaveBlock() {');
  const make = (draft, rateInvalid, ptcInvalid) => {
    const calls = [];
    const win = { invalidCellsMessage: (n) => (n ? 'blocked' : null) };
    const stubs = { cgSetSaveBlock: m => calls.push(m), cgScheduleAutoSave: () => {}, showConfirm: (m, ok) => ok(), showInfo: () => {}, window: win };
    const names = Object.keys(stubs);
    const o = new Function(...names, `return { ${pruneInvalid}, ${syncSaveBlock},
      ${extractBlock(html, 'onRemoveColumnClick(role) {')},
      ${extractBlock(html, 'deleteTask(phase, task) {')} };`)(...names.map(n => stubs[n]));
    const vm = { draft, rateInvalid, ptcInvalid, isReadOnly: false, removeColumnConfirm: 'R1', openRoleMenuCode: null, isTaskAssigned: () => false };
    Object.assign(vm, o);
    return { vm, calls };
  };

  it('removing the column of an invalid rate leaves no block', () => {
    const draft = { roles: [{ roleCode: 'R1' }, { roleCode: 'R2' }], phases: [{ tasks: [{ taskId: 't1', hours: {} }] }] };
    const { vm, calls } = make(draft, { R1: 'abc' }, {});
    vm.syncSaveBlock();
    expect(calls.at(-1)).toBe('blocked');
    vm.onRemoveColumnClick({ roleCode: 'R1' });
    expect(vm.rateInvalid).toEqual({});
    vm.syncSaveBlock();
    expect(calls.at(-1)).toBe(null);
  });

  it('deleting the task of an invalid PTC leaves no block', () => {
    const phase = { tasks: [{ taskId: 't1', hours: {} }, { taskId: 't2', hours: {} }] };
    const draft = { roles: [], phases: [phase] };
    const { vm, calls } = make(draft, {}, { t1: 'abc' });
    vm.syncSaveBlock();
    expect(calls.at(-1)).toBe('blocked');
    vm.deleteTask(phase, phase.tasks[0]);
    expect(vm.ptcInvalid).toEqual({});
    vm.syncSaveBlock();
    expect(calls.at(-1)).toBe(null);
  });

  it('"Change role…" on a role with an invalid rate drops its mark', () => {
    const draft = { roles: [{ roleCode: 'A', roleLabel: 'A', rate: 10 }], phases: [{ tasks: [{ taskId: 't1', hours: { A: 2 } }] }] };
    const { vm, calls } = make(draft, { A: '107.5' }, {});
    vm.syncSaveBlock();
    expect(calls.at(-1)).toBe('blocked');
    const cb = { value: 'B', dataset: { label: 'B', rate: '20' } };
    const stubs = {
      document: { querySelectorAll: () => [cb], getElementById: () => ({}) },
      bootstrap: { Modal: { getInstance: () => ({ hide: () => {} }) } },
      alert: () => {}, renderCgEditor: () => {}, cgScheduleAutoSave: () => {},
      _cgRoleModalMode: 'change', _cgRoleModalSourceCode: 'A', _cgDraft: draft, _cgVueApp: vm,
    };
    const names = Object.keys(stubs);
    new Function(...names, `${extractBlock(js, 'function cgAddSelectedRoles(')}; cgAddSelectedRoles();`)(...names.map(n => stubs[n]));
    expect(draft.roles[0].roleCode).toBe('B');
    expect(vm.rateInvalid).toEqual({});
    vm.syncSaveBlock();
    expect(calls.at(-1)).toBe(null);
  });

  it('opening a version empties both maps', () => {
    const open = extractBlock(html, 'async openVersion(cgId, versionId) {');
    expect(open).toContain('this.rateInvalid = {}; this.ptcInvalid = {};');
  });

  it('a mark of a cell still in the draft stays', () => {
    const draft = { roles: [{ roleCode: 'R1' }], phases: [] };
    const { vm, calls } = make(draft, { R1: 'abc', GONE: 'x' }, {});
    vm.syncSaveBlock();
    expect(vm.rateInvalid).toEqual({ R1: 'abc' });
    expect(calls.at(-1)).toBe('blocked');
  });
});

describe('round 1 fixes', () => {
  const openSrc = extractBlock(html, 'async openVersion(cgId, versionId) {');

  it('openVersion captures the base after the never-saved role rates are priced', () => {
    expect(openSrc.indexOf('cgCaptureBase()')).toBeGreaterThan(openSrc.indexOf('await cgUpdateActiveRatecardMap()'));
  });

  it('a structure that failed to load opens nothing: no draft, no base, an error', async () => {
    const stubs = {
      cgLoad: () => ({ id: 'cg1', versions: [{ versionId: 'v1', phases: [] }] }),
      cgLoadStructureFromApi: vi.fn(async () => false),
      cgCaptureBase: vi.fn(),
      cgMigrateVersion: vi.fn(v => v),
    };
    const { openVersion } = method('async openVersion(cgId, versionId) {', stubs);
    const ctx = { loading: false, loadError: null };
    await openVersion.call(ctx, 'cg1', 'v1');
    expect(ctx.loadError).toMatch(/could not be loaded/i);
    expect(ctx.loading).toBe(false);
    expect(stubs.cgMigrateVersion).not.toHaveBeenCalled();
    expect(stubs.cgCaptureBase).not.toHaveBeenCalled();
  });

  it('typing refreshes the save state at once, not on blur', () => {
    const cgRefreshSaveState = vi.fn();
    const { onAnyInput } = method('onAnyInput() {', { cgRefreshSaveState });
    onAnyInput.call({ draft: {} });
    expect(cgRefreshSaveState).toHaveBeenCalledTimes(1);
    expect(readFileSync('js/pages/costgrid.js', 'utf8')).toMatch(/addEventListener\('input', \(\) => this\.onAnyInput\(\)\)/);
  });

  it('Clone of the open version by a viewer never asks "Save first?"', async () => {
    const ask = vi.fn();
    const stubs = {
      cgIsDraftDirty: () => true, cgNeedsSaveFirst: () => true, cgConfirmSaveFirst: ask,
      _cgActiveCgId: 'cg1', _cgActiveVersionId: 'v1', _cgCloneInFlight: false,
      cgLoadStructureFromApi: vi.fn(async () => false), showInfo: vi.fn(),
      cgLoad: () => ({ id: 'cg1', myPermission: 'viewer', versions: [] }),
    };
    const names = Object.keys(stubs);
    const clone = new Function(...names, 'window', `${extractBlock(js, 'async function cgCloneGrid(')}; return cgCloneGrid;`)(...names.map(n => stubs[n]), window);
    await clone('cg1', 'v1');
    expect(ask).not.toHaveBeenCalled();
  });
});

describe('round 2 fix', () => {
  it('a successful Publish leaves the draft clean before reloading, so no "Leave site?" dialog', async () => {
    const order = [];
    let draft = { versionId: 'v1', pipeline: 'Draft' };
    const stubs = {
      _cgActiveCgId: 'cg1', _cgActiveVersionId: 'v1',
      get _cgDraft() { return draft; },
      cgIsDraftDirty: () => false, cgNeedsSaveFirst: () => false,
      cgLoad: () => ({ id: 'cg1', versions: [{ versionId: 'v1', pipeline: 'Draft', versionLabel: 'v1' }] }),
      cgSave: () => {},
      showConfirm: (msg, ok) => ok(),
      Api: { costGrids: { versions: { publish: async () => ({ pipeline_year: 2026 }), delete: async () => {} } } },
      cgCaptureBase: vi.fn(() => order.push('base')),
      window: { location: { reload: () => order.push('reload') } },
    };
    const names = Object.keys(stubs).filter(n => n !== '_cgDraft');
    const fn = new Function(...names, '_cgDraftRef', `let _cgDraft = _cgDraftRef; ${extractBlock(js, 'async function cgPublishDraft(')}; return cgPublishDraft;`)(...names.map(n => stubs[n]), draft);
    await fn();
    await new Promise(r => setTimeout(r, 0));
    expect(order).toEqual(['base', 'reload']);
  });
});
