import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { extractBlock } from '../../scripts/lib/extract-source.mjs';
import { commitMoneyCell } from './cg-rates.js';

const root = path.resolve(__dirname, '..', '..');
const html = fs.readFileSync(path.join(root, 'costgrid.html'), 'utf8');

describe('costgrid.html role rate input', () => {
  const input = html.match(/<input\b[^>]*class="cg-rate-input"[^>]*>/s)?.[0] || '';

  it('is a text input wired to the focus/input/blur handlers', () => {
    expect(input).toContain('type="text"');
    expect(input).toContain('@focus="onRateFocus(r)"');
    expect(input).toContain('@input="onRateInput(r, $event)"');
    expect(input).toContain('@blur="onRateBlur(r)"');
  });

  it('no longer uses onRateChange', () => {
    expect(html).not.toContain('onRateChange');
  });

  it('reads the typed text only on blur, through commitMoneyCell', () => {
    const inp = html.match(/onRateInput\(role, event\) \{[\s\S]*?\n    \},/)?.[0] || '';
    const blur = html.match(/onRateBlur\(role\) \{[\s\S]*?\n    \},/)?.[0] || '';
    expect(inp).not.toContain('readMoneyInput');
    expect(inp).not.toContain('role.rate');
    expect(blur).toContain('window.commitMoneyCell(');
    expect(html).toContain('<script type="module" src="js/lib/cg-rates.js?v=4"></script>');
  });

  it('shows the invalid text kept for a role when the cell is not focused', () => {
    expect(input).toContain(':value="rateFocusedRole === r.roleCode ? rateRaw : (rateInvalid[r.roleCode] !== undefined ? rateInvalid[r.roleCode] :');
    expect(input).toContain("'is-invalid': rateInvalid[r.roleCode] !== undefined");
  });

  it('decides "missing" only through cgRateIsMissing', () => {
    const lines = html.split('\n').filter(l => /cg-rate-cell"|cg-role-col-header/.test(l) && l.includes('is-zero'));
    expect(lines.length).toBe(2);
    lines.forEach(l => expect(l).toMatch(/'is-zero':\s*cgRateIsMissing\(/));
    expect(html).not.toContain('!r.rate || r.rate === 0');
    const calls = html.match(/cgRateIsMissing\([^)]*\)/g) || [];
    expect(calls.length).toBe(4);
    calls.forEach(c => expect(c).toBe('cgRateIsMissing(r)'));
  });

  it('role-picker badge does not print the raw effective rate', () => {
    expect(html).not.toContain('{{ row.effectiveRate }}');
  });

  it('blur resets only after an edit, and input marks the edit', () => {
    const blur = html.match(/onRateBlur\(role\) \{[\s\S]*?\n    \},/)?.[0] || '';
    const inp = html.match(/onRateInput\(role, event\) \{[\s\S]*?\n    \},/)?.[0] || '';
    expect(blur).toMatch(/else if \(this\.rateEdited\)/);
    expect(blur).toMatch(/out\.kind === 'empty'\) this\.resetRoleRate\(role\)/);
    expect(blur).toContain('this.rateEdited = false');
    expect(inp).toContain('this.rateEdited = true');
  });

  describe('the cell commits on blur', () => {
    const src = (head) => extractBlock(html, head);
    function setup({ text, rate = 50, custom = false, baseline = 50, invalid = {} }) {
      const calls = { save: 0, reset: 0 };
      const win = { commitMoneyCell: (t, c, cur, o) => commitMoneyCell(t, c, cur, o), formatMoneyInput: (v) => String(v).replace('.', ',') };
      const vm = {
        rateFocusedRole: null, rateRaw: '', rateEdited: false, rateSnapshot: null, rateInvalid: invalid,
        draft: { currency: 'EUR' }, currencies: [],
        roleBaseline: () => ({ effectiveRate: baseline }),
        resetRoleRate: () => { calls.reset++; },
      };
      const make = (head) => new Function('window', 'cgScheduleAutoSave', `return { ${src(head)} };`)(win, () => { calls.save++; });
      const m = { ...make('onRateFocus(role) {'), ...make('onRateInput(role, event) {'), ...make('onRateBlur(role) {') };
      const role = { roleCode: 'R1', rate, rateIsCustom: custom };
      const type = (t) => { m.onRateFocus.call(vm, role); m.onRateInput.call(vm, role, { target: { value: t } }); };
      return { vm, role, calls, m, type, blur: () => m.onRateBlur.call(vm, role) };
    }

    it('the blur commits synchronously, so Save clicked from the focused cell sends the typed value', () => {
      // mousedown on Save blurs the cell before the click: the value must be in the draft by then.
      for (const head of ['onRateBlur(role) {', 'onPtcBlur(task) {']) {
        expect(src(head)).not.toMatch(/await |setTimeout|\$nextTick|Promise/);
      }
      const s = setup({});
      s.type('70');
      s.blur();
      expect(s.role.rate).toBe(70);
    });

    it('typing writes nothing to the role', () => {
      const s = setup({});
      s.type('70');
      expect(s.role.rate).toBe(50);
      expect(s.calls.save).toBe(0);
      expect(s.vm.rateRaw).toBe('70');
    });

    it('a valid text sets the rate and rateIsCustom against the baseline read on focus', () => {
      const s = setup({});
      s.type('70');
      s.blur();
      expect(s.role).toMatchObject({ rate: 70, rateIsCustom: true });
      expect(s.calls.save).toBe(1);
      const same = setup({ rate: 60, custom: true, baseline: 50 });
      same.type('50');
      same.blur();
      expect(same.role).toMatchObject({ rate: 50, rateIsCustom: false });
    });

    it('an invalid text is kept by role code and the rate is untouched', () => {
      const s = setup({});
      s.type('abc');
      s.blur();
      expect(s.vm.rateInvalid).toEqual({ R1: 'abc' });
      expect(s.role.rate).toBe(50);
      expect(s.calls.save).toBe(0);
      expect(s.vm.rateFocusedRole).toBe(null);
    });

    it('two invalid roles stay marked and a corrected one leaves the mark', () => {
      const s = setup({ invalid: { R2: 'x' } });
      s.type('abc');
      s.blur();
      expect(Object.keys(s.vm.rateInvalid).sort()).toEqual(['R1', 'R2']);
      s.type('80');
      s.blur();
      expect(s.vm.rateInvalid).toEqual({ R2: 'x' });
      expect(s.role.rate).toBe(80);
    });

    it('focus shows the invalid text kept for the role', () => {
      const s = setup({ invalid: { R1: 'abc' } });
      s.m.onRateFocus.call(s.vm, s.role);
      expect(s.vm.rateRaw).toBe('abc');
    });

    it('a blank text after an edit resets the rate and clears the mark', () => {
      const s = setup({ invalid: { R1: 'abc' } });
      s.type('');
      s.blur();
      expect(s.calls.reset).toBe(1);
      expect(s.vm.rateInvalid).toEqual({});
    });

    it('a focus and blur without an edit changes nothing', () => {
      const s = setup({ custom: true });
      s.m.onRateFocus.call(s.vm, s.role);
      s.blur();
      expect(s.calls).toEqual({ save: 0, reset: 0 });
      expect(s.role).toMatchObject({ rate: 50, rateIsCustom: true });
    });
  });

  it('focus formats a custom rate with keepZero, not a hand-written stored-0 rule', () => {
    const foc = html.match(/onRateFocus\(role\) \{[\s\S]*?\n    \},/)?.[0] || '';
    expect(foc).toContain('{ keepZero: true }');
    expect(foc).toContain('role.rateIsCustom');
    expect(foc).not.toMatch(/=== 0\) \? '0'/);
  });
});
