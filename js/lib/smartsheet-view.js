// Pure state of the Smartsheet menu of the portfolio project view (portfolio.html, js/pages/portfolio.js).
// `status` is the answer of GET /api/projects/:id/smartsheet ({ configured, link }), or null while not loaded.
// Server twin of safePermalink: isOpenablePermalink in api/src/lib/smartsheet-sheet.js.

export const NOT_CONFIGURED_TITLE = 'Smartsheet is not configured';

export function smartsheetMenu({ role, status }) {
  const visible = (role === 'admin' || role === 'sysadmin') && !!status;
  if (!visible) return { visible: false, disabled: false, title: '', items: [] };
  if (status.configured === false) return { visible: true, disabled: true, title: NOT_CONFIGURED_TITLE, items: [] };
  return { visible: true, disabled: false, title: '', items: status.link ? ['open', 'unlink'] : ['create', 'link'] };
}

export function smartsheetStatusLine(link, fmtDate) {
  if (!link) return 'Not connected';
  const verb = link.origin === 'created' ? 'created' : 'linked';
  return `Connected · ${link.sheetName} · ${verb} ${fmtDate(link.linkedAt)} by ${link.linkedBy?.name || ''}`.trimEnd();
}

export function safePermalink(url) {
  if (typeof url !== 'string') return null;
  let u;
  try { u = new URL(url); } catch (e) { return null; }
  if (u.protocol !== 'https:') return null;
  const ok = ['smartsheet.com', 'smartsheet.eu'].some(d => u.hostname === d || u.hostname.endsWith('.' + d));
  return ok ? url : null;
}

window.smartsheetMenu = smartsheetMenu;
window.smartsheetStatusLine = smartsheetStatusLine;
window.safePermalink = safePermalink;
