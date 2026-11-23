import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { commitMoneyCell } from './cg-rates.js';

const root = path.resolve(__dirname, '..', '..');
const html = fs.readFileSync(path.join(root, 'costgrid.html'), 'utf8');

const body = (name) => html.match(new RegExp(name + '\\((?:[a-z, ]*)\\) \\{[\\s\\S]*?\\n    \\},'))?.[0] || '';
const fnOf = (name, args) => {
  const src = body(name);
  const inner = src.slice(src.indexOf('{') + 1, src.lastIndexOf('}'));
  return new Function('window', 'cgScheduleAutoSave', ...args, inner);
};

function makeVm(invalid = {}) {
  const calls = { save: 0 };
  const vm = {
    ptcFocusedTask: null, ptcRaw: '', ptcInvalid: invalid,
    draft: { currency: 'EUR' }, currencies: [],
    moneyInput(v) { return v ? String(v).replace('.', ',') : ''; },
  };
  const win = { commitMoneyCell };
  const run = (name, ...args) => {
    const f = fnOf(name, name === 'onPtcFocus' ? ['task'] : name === 'onPtcInput' ? ['task', 'event'] : ['task']);
    return f.call(vm, win, () => { calls.save++; }, ...args);
  };
  return { vm, calls, run };
}

describe('costgrid.html task PTC input', () => {
  const input = html.match(/<input type="text" class="cg-cell-box cg-cell-box--money"[\s\S]*?@blur="[^"]*">/)?.[0] || '';

  it('no longer uses parseMoney', () => {
    expect(html).not.toContain('parseMoneyInput(');
    expect(html).not.toContain('window.parseMoney(');
  });

  it('is wired to the focus/input/blur handlers with an invalid state and a format hint', () => {
    expect(input).toContain('@focus="onPtcFocus(task)"');
    expect(input).toContain('@input="onPtcInput(task, $event)"');
    expect(input).toContain('@blur="onPtcBlur(task)"');
    expect(input).toContain("'is-invalid': ptcInvalid[task.taskId] !== undefined");
    expect(input).toContain("moneyFormatExample(draft.currency || 'EUR', currencies)");
  });

  it('shows the invalid text kept for a task when the cell is not focused', () => {
    expect(input).toContain('(ptcInvalid[task.taskId] !== undefined ? ptcInvalid[task.taskId] :');
  });

  it('declares its state per task', () => {
    expect(html).toMatch(/ptcInvalid: \{\}/);
    expect(html).not.toMatch(/ptcSnapshot/);
  });

  it('typing keeps the text and writes nothing', () => {
    const { vm, calls, run } = makeVm();
    const task = { taskId: 't1', ptc: 5 };
    run('onPtcFocus', task);
    expect(vm.ptcFocusedTask).toBe('t1');
    run('onPtcInput', task, { target: { value: '12a' } });
    expect(vm.ptcRaw).toBe('12a');
    expect(task.ptc).toBe(5);
    expect(calls.save).toBe(0);
  });

  it('an invalid text on blur is kept by task id and the value is untouched', () => {
    const { vm, calls, run } = makeVm();
    const task = { taskId: 't1', ptc: 5 };
    run('onPtcFocus', task);
    run('onPtcInput', task, { target: { value: '12a' } });
    run('onPtcBlur', task);
    expect(vm.ptcInvalid).toEqual({ t1: '12a' });
    expect(task.ptc).toBe(5);
    expect(calls.save).toBe(0);
    expect(vm.ptcFocusedTask).toBe(null);
    expect(vm.ptcRaw).toBe('');
  });

  it('a valid text on blur writes the value, a blank writes 0, each clearing the mark', () => {
    const { vm, calls, run } = makeVm({ t1: 'zz' });
    const task = { taskId: 't1', ptc: 5 };
    run('onPtcFocus', task);
    expect(vm.ptcRaw).toBe('zz');
    run('onPtcInput', task, { target: { value: '12,5' } });
    run('onPtcBlur', task);
    expect(task.ptc).toBe(12.5);
    expect(vm.ptcInvalid).toEqual({});
    run('onPtcFocus', task);
    run('onPtcInput', task, { target: { value: '' } });
    run('onPtcBlur', task);
    expect(task.ptc).toBe(0);
    expect(calls.save).toBe(2);
  });

  it('an unchanged cell saves nothing', () => {
    const { calls, run } = makeVm();
    const task = { taskId: 't1', ptc: 5 };
    run('onPtcFocus', task);
    run('onPtcBlur', task);
    expect(task.ptc).toBe(5);
    expect(calls.save).toBe(0);
  });
});
