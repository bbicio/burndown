import { describe, it, expect } from 'vitest';
import { smartsheetMenu, smartsheetStatusLine, safePermalink } from './smartsheet-view.js';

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
