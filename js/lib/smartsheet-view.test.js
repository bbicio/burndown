import { describe, it, expect } from 'vitest';
import { smartsheetMenu, smartsheetStatusLine, safePermalink, smartsheetFailure, romeDay } from './smartsheet-view.js';

const link = { sheetName: 'Plan', origin: 'created', linkedAt: '2026-12-30', linkedBy: { name: 'Ada Rossi' } };

describe('smartsheetMenu', () => {
  it('is hidden for a user and before the status is loaded', () => {
    expect(smartsheetMenu({ role: 'user', status: { configured: true, link: null } }).visible).toBe(false);
    const m = smartsheetMenu({ role: 'admin', status: null });
    expect(m.visible).toBe(false);
    expect(m.items).toEqual([]);
  });
  it('offers Create and Link without a link, Open and Unlink with one', () => {
    expect(smartsheetMenu({ role: 'admin', status: { configured: true, link: null } }).items).toEqual(['create', 'link']);
    expect(smartsheetMenu({ role: 'sysadmin', status: { configured: true, link } }).items).toEqual(['open', 'unlink']);
  });
  it('is disabled with a title when not configured', () => {
    const m = smartsheetMenu({ role: 'admin', status: { configured: false, link: null } });
    expect(m).toMatchObject({ visible: true, disabled: true, title: 'Smartsheet is not configured' });
  });
});

describe('smartsheetStatusLine', () => {
  const fmt = () => '30 Dec 2026';
  it('says Not connected without a link', () => expect(smartsheetStatusLine(null, fmt)).toBe('Not connected'));
  it('describes a created and a linked sheet', () => {
    expect(smartsheetStatusLine(link, fmt)).toBe('Connected · Plan · created 30 Dec 2026 by Ada Rossi');
    expect(smartsheetStatusLine({ ...link, origin: 'linked' }, fmt)).toBe('Connected · Plan · linked 30 Dec 2026 by Ada Rossi');
  });
});

describe('safePermalink', () => {
  it('refuses a javascript: url and other hosts', () => {
    expect(safePermalink('javascript:alert(1)')).toBeNull();
    expect(safePermalink('https://evil.example/smartsheet.com')).toBeNull();
    expect(safePermalink('http://app.smartsheet.com/sheets/x')).toBeNull();
    expect(safePermalink(null)).toBeNull();
  });
  it('keeps a smartsheet url unchanged', () => {
    expect(safePermalink('https://app.smartsheet.com/sheets/x')).toBe('https://app.smartsheet.com/sheets/x');
    expect(safePermalink('https://app.smartsheet.eu/sheets/x')).toBe('https://app.smartsheet.eu/sheets/x');
  });
});

describe('smartsheetFailure', () => {
  const UNK = "The server's answer was lost — the change may have been saved. Reload to check.";
  it('shows the text of a 502/503 of the Smartsheet routes, with Try again', () => {
    for (const code of ['SMARTSHEET_UNAVAILABLE', 'SMARTSHEET_NOT_CONFIGURED']) {
      expect(smartsheetFailure({ kind: 'unknown', message: UNK, status: 502, data: { error: 'The sheet could not be created. Try again', code } }))
        .toEqual({ text: 'The sheet could not be created. Try again', retry: true, reload: false, reread: false });
    }
    expect(smartsheetFailure({ kind: 'unknown', message: UNK, status: 502, data: { error: 'The sheet could not be completed and PDash could not delete it: Plan', code: 'SMARTSHEET_UNAVAILABLE' } }).text)
      .toBe('The sheet could not be completed and PDash could not delete it: Plan');
  });
  it('treats any other unknown as possibly written: the unknown text, Reload, a re-read, no Try again', () => {
    expect(smartsheetFailure({ kind: 'unknown', message: UNK, status: undefined, data: null })).toEqual({ text: UNK, retry: false, reload: true, reread: true });
    expect(smartsheetFailure({ kind: 'unknown', message: UNK, status: 500, data: { error: 'x' } }).retry).toBe(false);
  });
  it('re-reads on a 409 instead of offering Try again, and offers Reload on a stale version', () => {
    expect(smartsheetFailure({ kind: 'error', status: 409, message: 'This project is already linked to a Smartsheet sheet', data: {} })).toMatchObject({ retry: false, reread: true });
    expect(smartsheetFailure({ kind: 'conflict', message: 'stale', version: 2 })).toMatchObject({ reload: true, retry: false });
  });
  it('offers Try again for a rule refusal', () => {
    expect(smartsheetFailure({ kind: 'rule', code: 'SMARTSHEET_RULE', message: 'm' })).toMatchObject({ text: 'm', retry: true });
  });
});

describe('romeDay', () => {
  it('turns a timestamp into its Europe/Rome day and lets a day pass', () => {
    expect(romeDay('2026-12-30T23:30:00Z')).toBe('2026-12-31');
    expect(romeDay('2026-12-30T10:00:00Z')).toBe('2026-12-30');
    expect(romeDay('2026-12-30')).toBe('2026-12-30');
    expect(romeDay('nope')).toBe('');
  });
});

describe('smartsheetStatusLine without a name', () => {
  it('omits "by" when linkedBy is missing or has no name', () => {
    const base = { sheetName: 'Plan', origin: 'linked', linkedAt: '2026-12-30' };
    expect(smartsheetStatusLine({ ...base, linkedBy: null }, () => 'D')).toBe('Connected · Plan · linked D');
    expect(smartsheetStatusLine({ ...base, linkedBy: { name: '' } }, () => 'D')).toBe('Connected · Plan · linked D');
  });
});
