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
    cells[11] = { stage: 'Canceled', feeOriginal: 1000, feeEur: 1000, feeChanged: true };
    const d = deal('1', 'D', 'Canceled', 1000, { cells });
    const r = yearGridRows(grid([d], m), { currencies: C }).rows[0].cells;
    expect(r[0]).toMatchObject({ kind: 'absent', stage: null, title: 'Jan: not in the pipeline' });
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
