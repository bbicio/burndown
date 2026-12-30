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
  const by = link.linkedBy?.name ? ` by ${link.linkedBy.name}` : '';
  return `Connected · ${link.sheetName} · ${verb} ${fmtDate(link.linkedAt)}${by}`;
}

export function safePermalink(url) {
  if (typeof url !== 'string') return null;
  let u;
  try { u = new URL(url); } catch (e) { return null; }
  if (u.protocol !== 'https:') return null;
  const ok = ['smartsheet.com', 'smartsheet.eu'].some(d => u.hostname === d || u.hostname.endsWith('.' + d));
  return ok ? url : null;
}

// What the page shows for a refused Smartsheet write (an apiSave outcome that is not ok).
// A 502/503 of the Smartsheet routes arrives as `unknown` (save.js maps every 5xx there): its own text is shown.
// Any other `unknown` may have written: the status is re-read. A 409 means the state differs: re-read, no retry.
const SERVER_CODES = ['SMARTSHEET_UNAVAILABLE', 'SMARTSHEET_NOT_CONFIGURED'];
export function smartsheetFailure(out) {
  if (out.kind === 'conflict') return { text: out.message, retry: false, reload: true, reread: false };
  if (out.kind === 'unknown') {
    if (SERVER_CODES.includes(out.data?.code) && out.data.error) return { text: out.data.error, retry: true, reload: false, reread: false };
    return { text: out.message, retry: false, reload: true, reread: true };
  }
  if (out.kind === 'error' && out.status === 409) return { text: out.message, retry: false, reload: false, reread: true };
  return { text: out.message, retry: true, reload: false, reread: false };
}

// A timestamp as its Europe/Rome day (YYYY-MM-DD), as the other pages do; a day passes through.
export function romeDay(ts) {
  if (typeof ts === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(ts)) return ts;
  const d = new Date(ts);
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleDateString('en-CA', { timeZone: 'Europe/Rome' });
}

window.smartsheetFailure = smartsheetFailure;
window.romeDay = romeDay;
window.smartsheetMenu = smartsheetMenu;
window.smartsheetStatusLine = smartsheetStatusLine;
window.safePermalink = safePermalink;
