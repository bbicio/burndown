import { describe, it, expect } from 'vitest';
import { yearGridRows, monthsInStage } from './pipeline-year-grid.js';
import { formatMoney } from './money.js';

const C = [
  { code: 'EUR', symbol: '€', locale: 'it-IT' },
  { code: 'USD', symbol: '$', locale: 'en-US' },
];

// Jan-Nov snapshots, Dec = today. Month 12 is the last data column.
const months = (over = {}) => Array.from({ length: 12 }, (_, i) => ({
  month: i + 1,
  asOf: null,
  snapshotId: null,
  source: i < 11 ? 'snapshot' : 'today',
  ...(over[i + 1] || {}),
}));
const cell = (stage, fee = 1000, feeChanged = false) => ({ stage, feeOriginal: fee, feeEur: fee, feeChanged });
const full = (stage, fee = 1000) => Array.from({ length: 12 }, () => cell(stage, fee));

const deal = (id, name, stage, fee, extra = {}) => ({
  costGridId: id,
  name,
  clientId: 'c1',
  clientName: 'Acme',
  currency: 'EUR',
  current: { stage, feeOriginal: fee, feeEur: fee, month: 12 },
  cells: full(stage, fee),
  ...extra,
});

const grid = (deals, m = months()) => ({ year: 2026, months: m, deals });
const names = (g, opts = {}) => yearGridRows(g, { currencies: C, ...opts }).rows.map((r) => r.name);

describe('months', () => {
  it('labels the twelve months and Today', () => {
    const r = yearGridRows(grid([]), { currencies: C });
    expect(r.months).toHaveLength(12);
    expect(r.months[0]).toEqual({ month: 1, label: 'Jan', source: 'snapshot', isToday: false });
    expect(r.months[11]).toEqual({ month: 12, label: 'Today', source: 'today', isToday: true });
  });
});

describe('sort', () => {
  const left = deal('l', 'Left', 'Committed', 9999, { cells: [...full('Committed').slice(0, 8), ...Array(4).fill(null)], current: { stage: 'Committed', feeOriginal: 9999, feeEur: 9999, month: 8 } });
  const deals = [
    deal('1', 'Sip', 'SIP', 500),
    deal('2', 'Lost', 'Canceled', 700),
    deal('3', 'Com small', 'Committed', 100),
    deal('4', 'Com big', 'Committed', 900),
    deal('5', 'Exp', 'Expected', 300),
    deal('6', 'Ant', 'Anticipated', 200),
    left,
    deal('7', 'Com big', 'Committed', 900),
  ];
  it('orders by stage, then fee desc, then name; left deals last', () => {
    const r = yearGridRows(grid(deals), { currencies: C }).rows;
    expect(r.map((x) => x.costGridId)).toEqual(['4', '7', '3', '6', '5', '1', '2', 'l']);
  });
  it('unknown sort falls back to stage', () => {
    expect(names(grid(deals), { sort: 'bogus' })).toEqual(names(grid(deals), { sort: 'stage' }));
  });
  it('sorts by fee desc', () => {
    expect(names(grid(deals), { sort: 'fee' })[0]).toBe('Left');
  });
  it('sorts by months in stage desc', () => {
    const a = deal('a', 'A', 'SIP', 1, { cells: [null, null, cell('SIP'), cell('SIP'), ...Array(8).fill(cell('SIP'))] });
    const b = deal('b', 'B', 'SIP', 1, { cells: [...Array(11).fill(cell('Expected')), cell('SIP')] });
    expect(yearGridRows(grid([b, a]), { currencies: C, sort: 'months' }).rows.map((r) => r.name)).toEqual(['A', 'B']);
  });
  it('sorts by name', () => {
    expect(names(grid([deal('1', 'Zed', 'SIP', 1), deal('2', 'Abe', 'SIP', 1)]), { sort: 'name' })).toEqual(['Abe', 'Zed']);
  });
});

describe('filters', () => {
  const left = deal('l', 'Left', 'Committed', 10, { cells: [...full('Committed').slice(0, 8), ...Array(4).fill(null)], current: { stage: 'Committed', feeOriginal: 10, feeEur: 10, month: 8 } });
  const deals = [deal('1', 'Sip', 'SIP', 1), deal('2', 'Com', 'Committed', 2), left];
  it('empty or missing stages mean all', () => {
    expect(yearGridRows(grid(deals), { currencies: C }).shown).toBe(3);
    expect(yearGridRows(grid(deals), { currencies: C, stages: [] }).shown).toBe(3);
  });
  it('filters by stage; a left deal is not matched by its stage', () => {
    expect(names(grid(deals), { stages: ['Committed'] })).toEqual(['Com']);
  });
  it('filters by the left entry', () => {
    expect(names(grid(deals), { stages: ['left'] })).toEqual(['Left']);
    expect(names(grid(deals), { stages: ['SIP', 'left'] })).toEqual(['Sip', 'Left']);
  });
  it('filters by client and by none; total and shown', () => {
    const nc = deal('3', 'Orphan', 'SIP', 5, { clientId: null, clientName: null });
    const other = deal('4', 'Other', 'SIP', 5, { clientId: 'c2', clientName: 'Beta' });
    const g = grid([...deals, nc, other]);
    const byClient = yearGridRows(g, { currencies: C, client: 'c2' });
    expect(byClient.rows.map((r) => r.name)).toEqual(['Other']);
    expect(byClient.total).toBe(5);
    expect(byClient.shown).toBe(1);
    expect(names(g, { client: 'none' })).toEqual(['Orphan']);
  });
  it('lists clients alphabetically with No client last, from unfiltered rows', () => {
    const nc = deal('3', 'Orphan', 'SIP', 5, { clientId: null, clientName: null });
    const other = deal('4', 'Other', 'SIP', 5, { clientId: 'c2', clientName: 'Beta' });
    const r = yearGridRows(grid([...deals, nc, other]), { currencies: C, stages: ['SIP'], client: 'c2' });
    expect(r.clients).toEqual([
      { id: 'c1', name: 'Acme' },
      { id: 'c2', name: 'Beta' },
      { id: 'none', name: 'No client' },
    ]);
  });
  it('no None entry without a client-less deal', () => {
    expect(yearGridRows(grid(deals), { currencies: C }).clients).toEqual([{ id: 'c1', name: 'Acme' }]);
  });
});

describe('rows and cells', () => {
  it('shows a client-less deal with a dash client', () => {
    const nc = deal('3', 'Orphan', 'SIP', 5, { clientId: null, clientName: null });
    expect(yearGridRows(grid([nc]), { currencies: C }).rows[0].clientName).toBe('—');
  });
  it('builds feeText, currentStage, left, monthsInStage', () => {
    const r = yearGridRows(grid([deal('1', 'D', 'Committed', 1234)]), { currencies: C }).rows[0];
    expect(r.feeText).toBe(formatMoney(1234, 'EUR', C, { rounded: true }));
    expect(r.currentStage).toBe('Committed');
    expect(r.left).toBe(false);
    expect(r.monthsInStage).toBe(12);
  });
  it('distinguishes stage, absent and unrecorded cells', () => {
    const m = months({ 3: { source: null }, 4: { source: null } });
    const cells = full('Committed');
    cells[0] = null;
    cells[2] = null;
    cells[3] = null;
    cells[5] = null;
    cells[11] = { stage: 'Canceled', feeOriginal: 1000, feeEur: 1000, feeChanged: true };
    const d = deal('1', 'D', 'Canceled', 1000, { cells });
    const r = yearGridRows(grid([d], m), { currencies: C }).rows[0].cells;
    expect(r[0]).toMatchObject({ kind: 'before', stage: null, title: 'Jan: not in the pipeline yet' });
    expect(r[5]).toMatchObject({ kind: 'absent', stage: null, title: 'Jun: not in the pipeline' });
    expect(r[1]).toMatchObject({ kind: 'stage', stage: 'Committed', short: 'Com', compact: 'C', feeChanged: false });
    expect(r[2]).toMatchObject({ kind: 'unrecorded', title: 'Mar: no month-end snapshot' });
    expect(r[11]).toMatchObject({ kind: 'stage', stage: 'Canceled', short: 'Lost', compact: 'L', feeChanged: true });
    expect(r[11].title).toBe(`Today: Lost, ${formatMoney(1000, 'EUR', C)}, fee changed`);
    expect(r[1].title).toBe(`Feb: Committed, ${formatMoney(1000, 'EUR', C)}`);
  });
  it('writes the title fee in the deal currency', () => {
    const d = deal('1', 'D', 'SIP', 900, { currency: 'USD', cells: [{ stage: 'SIP', feeOriginal: 1234.5, feeEur: 900, feeChanged: false }, ...Array(11).fill(null)] });
    expect(yearGridRows(grid([d]), { currencies: C }).rows[0].cells[0].title).toBe(`Jan: SIP, ${formatMoney(1234.5, 'USD', C)}`);
  });
  it('flags a deal without a cell in the last data column as left', () => {
    const cells = full('SIP');
    cells[11] = null;
    const d = deal('1', 'D', 'SIP', 1, { cells, current: { stage: 'SIP', feeOriginal: 1, feeEur: 1, month: 11 } });
    expect(yearGridRows(grid([d]), { currencies: C }).rows[0].left).toBe(true);
  });
  it('uses the last month with data as the last data column when Today is absent', () => {
    const m = months({ 12: { source: null } });
    const cells = full('SIP');
    cells[11] = null;
    const d = deal('1', 'D', 'SIP', 1, { cells, current: { stage: 'SIP', feeOriginal: 1, feeEur: 1, month: 11 } });
    expect(yearGridRows(grid([d], m), { currencies: C }).rows[0].left).toBe(false);
  });
  it('returns markup in a name as plain text', () => {
    const r = yearGridRows(grid([deal('1', '<b>x</b>', 'SIP', 1)]), { currencies: C }).rows[0];
    expect(r.name).toBe('<b>x</b>');
  });
});

describe('cells before the first appearance', () => {
  it('are blank in data columns only; unrecorded months stay hatched and the first cell ends the blank run', () => {
    const m = months({ 2: { source: null } });
    const cells = [null, null, cell('SIP'), null, ...Array(8).fill(cell('SIP'))];
    const d = deal('1', 'D', 'SIP', 1, { cells });
    const r = yearGridRows(grid([d], m), { currencies: C }).rows[0].cells;
    expect(r.map((c) => c.kind).slice(0, 4)).toEqual(['before', 'unrecorded', 'stage', 'absent']);
  });
  it('a Canceled deal keeps its Lost pill and later gaps stay dashes', () => {
    const cells = [cell('SIP'), cell('Canceled'), null, ...Array(9).fill(null)];
    const r = yearGridRows(grid([deal('1', 'D', 'Canceled', 1, { cells })]), { currencies: C }).rows[0].cells;
    expect(r[1]).toMatchObject({ kind: 'stage', short: 'Lost' });
    expect(r[2].kind).toBe('absent');
  });
});

describe('baseline column of an upcoming year', () => {
  const upMonths = Array.from({ length: 12 }, (_, i) => ({ month: i + 1, asOf: null, snapshotId: null, source: null }));
  const up = (deals) => ({ year: 2027, baseline: { asOf: '2026-12-22', source: 'today' }, months: upMonths, deals });
  const bd = (id, name, stage, fee, extra = {}) => ({
    costGridId: id, name, clientId: 'c1', clientName: 'Acme', currency: 'EUR',
    current: { stage, feeOriginal: fee, feeEur: fee, month: 0 },
    baselineCell: cell(stage, fee), cells: Array(12).fill(null), ...extra,
  });
  it('prepends a Baseline column and cell, months stay unrecorded', () => {
    const r = yearGridRows(up([bd('1', 'D', 'Expected', 500)]), { currencies: C });
    expect(r.months).toHaveLength(13);
    expect(r.months[0]).toEqual({ month: 0, label: 'Baseline', source: 'today', isToday: true, baseline: true });
    expect(r.months[1]).toMatchObject({ label: 'Jan', source: null });
    const cells = r.rows[0].cells;
    expect(cells).toHaveLength(13);
    expect(cells[0]).toMatchObject({ kind: 'stage', stage: 'Expected', short: 'Exp' });
    expect(cells[0].title).toBe(`Baseline: Expected, ${formatMoney(500, 'EUR', C)}`);
    expect(cells[1].kind).toBe('unrecorded');
    expect(r.rows[0].left).toBe(false);
    expect(r.rows[0].monthsInStage).toBe(1);
  });
  it('titles the blank baseline cell with Baseline', () => {
    const r = yearGridRows(up([bd('1', 'D', 'Expected', 500, { baselineCell: null, cells: [cell('SIP'), ...Array(11).fill(null)] })]), { currencies: C });
    expect(r.rows[0].cells[0].title).toBe('Baseline: not in the pipeline yet');
  });
  it('a deal absent from the baseline is blank there; a deal that left a later snapshot is left', () => {
    const m = upMonths.map((x) => (x.month === 1 ? { ...x, source: 'snapshot' } : x));
    const stay = bd('1', 'Stay', 'SIP', 1, { cells: [cell('SIP'), ...Array(11).fill(null)] });
    const gone = bd('2', 'Gone', 'SIP', 1);
    const late = bd('3', 'Late', 'SIP', 1, { baselineCell: null, cells: [cell('SIP'), ...Array(11).fill(null)] });
    const r = yearGridRows({ year: 2027, baseline: { asOf: '2026-12-22', source: 'today' }, months: m, deals: [stay, gone, late] }, { currencies: C, sort: 'name' }).rows;
    expect(r.map((x) => [x.name, x.left])).toEqual([['Gone', true], ['Late', false], ['Stay', false]]);
    expect(r[2].cells[0].kind).toBe('stage');
    expect(r[1].cells[0].kind).toBe('before');
  });
  it('without a baseline the months stay twelve', () => {
    expect(yearGridRows(grid([]), { currencies: C }).months).toHaveLength(12);
  });
});

describe('monthsInStage', () => {
  it('skips unrecorded months and stops at a change of stage', () => {
    const m = months({ 11: { source: null }, 12: { source: null } });
    const cells = [...Array(6).fill(cell('Expected')), ...Array(3).fill(cell('SIP')), cell('SIP'), null, null];
    const d = { current: { stage: 'SIP' }, cells };
    expect(monthsInStage(d, m)).toBe(4);
  });
  it('skips an unrecorded month inside the run', () => {
    const m = months({ 10: { source: null } });
    const cells = [...Array(8).fill(cell('Expected')), cell('SIP'), null, cell('SIP'), cell('SIP')];
    expect(monthsInStage({ current: { stage: 'SIP' }, cells }, m)).toBe(3);
  });
  it('a null cell in a data column breaks the run', () => {
    const cells = [cell('SIP'), cell('SIP'), null, cell('SIP'), cell('SIP'), ...Array(7).fill(cell('SIP'))];
    expect(monthsInStage({ current: { stage: 'SIP' }, cells }, months())).toBe(9);
  });
  it('is 0 without any cell', () => {
    expect(monthsInStage({ current: { stage: 'SIP' }, cells: Array(12).fill(null) }, months())).toBe(0);
  });
});

describe('a currency change and name order', () => {
  it('formats each cell with its own currency, the deal currency only as a fallback', () => {
    const d = deal('a', 'Alpha', 'SIP', 1000, {
      currency: 'USD',
      cells: [{ stage: 'SIP', currency: 'EUR', feeOriginal: 100000, feeEur: 100000, feeChanged: false }, { stage: 'SIP', currency: 'USD', feeOriginal: 100000, feeEur: 90000, feeChanged: true }, ...Array(10).fill({ stage: 'SIP', feeOriginal: 5, feeEur: 5, feeChanged: false })],
    });
    const r = yearGridRows(grid([d]), { currencies: C }).rows[0];
    expect(r.cells[0].title).toBe(`Jan: SIP, ${formatMoney(100000, 'EUR', C)}`);
    expect(r.cells[1].title).toBe(`Feb: SIP, ${formatMoney(100000, 'USD', C)}, fee changed`);
    expect(r.cells[2].title).toBe(`Mar: SIP, ${formatMoney(5, 'USD', C)}`);
    expect(formatMoney(100000, 'EUR', C)).not.toBe(formatMoney(100000, 'USD', C));
  });
  it('orders names and clients without regard to case or accents', () => {
    const a = deal('1', 'abbvie study', 'SIP', 1000, { clientId: 'x', clientName: 'élan' });
    const b = deal('2', 'Zeta', 'SIP', 1000, { clientId: 'y', clientName: 'Zeta Co' });
    const r = yearGridRows(grid([b, a]), { currencies: C, sort: 'name' });
    expect(r.rows.map((x) => x.name)).toEqual(['abbvie study', 'Zeta']);
    expect(r.clients.map((c) => c.name)).toEqual(['élan', 'Zeta Co']);
  });
});

describe('weighted fee', () => {
  const W = { sip: 10, expected: 50, anticipated: 80, committed: 100 };
  const g = grid([deal('a', 'A', 'Expected', 1000), deal('b', 'B', 'Canceled', 500)]);
  it('weighs the fee with the current stage and titles both amounts', () => {
    const r = yearGridRows(g, { currencies: C, weights: W }).rows;
    const a = r.find((x) => x.name === 'A');
    expect(a.feeShown).toBe(formatMoney(500, 'EUR', C, { rounded: true }));
    expect(a.feeTitle).toBe(`${formatMoney(500, 'EUR', C, { rounded: true })} weighted · ${formatMoney(1000, 'EUR', C, { rounded: true })} real`);
    expect(a.feeText).toBe(formatMoney(1000, 'EUR', C, { rounded: true }));
  });
  it('a stage outside the four stays real', () => {
    const b = yearGridRows(g, { currencies: C, weights: W }).rows.find((x) => x.name === 'B');
    expect(b.feeShown).toBe(b.feeText);
  });
  it('sorts by the weighted fee in Weighted and by the real fee otherwise', () => {
    const d = grid([deal('a', 'Big SIP', 'SIP', 100000), deal('b', 'Small Com', 'Committed', 90000)]);
    expect(names(d, { sort: 'fee', weights: W })).toEqual(['Small Com', 'Big SIP']);
    expect(names(d, { sort: 'fee' })).toEqual(['Big SIP', 'Small Com']);
    expect(yearGridRows(d, { currencies: C, weights: W }).rows[0]).not.toHaveProperty('sortEur');
  });
  it('without weights the fee is the real one', () => {
    const a = yearGridRows(g, { currencies: C }).rows.find((x) => x.name === 'A');
    expect(a.feeShown).toBe(a.feeText);
    expect(a.feeTitle).toBe(a.feeText);
  });
});
