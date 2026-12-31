'use strict';
// The only code that calls Smartsheet. Error messages are fixed texts: never a response body, a token or a header.
// Logs carry method, path without query and HTTP status only.
const { missingTemplateColumns } = require('../lib/smartsheet-sheet');

const DEFAULT_BASE_URL = 'https://api.smartsheet.com/2.0';
const UNAVAILABLE = 'Smartsheet is not available right now. Try again later';
const REFUSED = 'Smartsheet refused the PDash service account';
const NOT_CONFIGURED = 'Smartsheet is not configured';
const POST_COPY_RETRIES = 5;
const POST_COPY_DELAY_MS = 1000;

class SmartsheetError extends Error {
  constructor(status, code, message, upstream) {
    super(message);
    this.name = 'SmartsheetError';
    this.status = status;
    this.code = code;
    // Not enumerable: never serialized.
    Object.defineProperty(this, 'upstream', { value: upstream, enumerable: false, writable: true });
  }
}

const unavailable = upstream => new SmartsheetError(502, 'SMARTSHEET_UNAVAILABLE', UNAVAILABLE, upstream);
const rule = (message, upstream) => new SmartsheetError(400, 'SMARTSHEET_RULE', message, upstream);

function smartsheetConfig(env = process.env) {
  const token = (env.SMARTSHEET_TOKEN || '').trim();
  const workspaceId = (env.SMARTSHEET_WORKSPACE_ID || '').trim();
  const templateId = (env.SMARTSHEET_TEMPLATE_ID || '').trim();
  return {
    configured: !!(token && workspaceId && templateId),
    baseUrl: ((env.SMARTSHEET_BASE_URL || '').trim() || DEFAULT_BASE_URL).replace(/\/+$/, ''),
    token,
    workspaceId,
    templateId,
    serviceAccount: (env.SMARTSHEET_SERVICE_ACCOUNT || '').trim(),
  };
}

const defaultSleep = ms => new Promise(resolve => setTimeout(resolve, ms));

// Smartsheet reads a plain Finish date as midnight and moves it back a working day.
const finishValue = iso => `${iso}T23:59:59`;

function createClient({ config, fetchImpl = fetch, timeoutMs = 15000, log = console, sleep = defaultSleep,
  postCopyRetries = POST_COPY_RETRIES, postCopyDelayMs = POST_COPY_DELAY_MS } = {}) {
  const cfg = config || smartsheetConfig();

  // → parsed JSON body. A non-2xx is returned as { ok:false, status } only when `passStatus` says so.
  async function request(method, path, { body, query } = {}) {
    if (!cfg.configured) throw new SmartsheetError(503, 'SMARTSHEET_NOT_CONFIGURED', NOT_CONFIGURED);
    const url = `${cfg.baseUrl}${path}${query ? `?${query}` : ''}`;
    const controller = new AbortController();
    let timer;
    const timeout = new Promise((_, reject) => {
      timer = setTimeout(() => { controller.abort(); reject(Object.assign(new Error('timeout'), { timedOut: true })); }, timeoutMs);
    });
    timeout.catch(() => {}); // the race below consumes it; avoids an unhandled rejection after an early return
    try {
      let res;
      try {
        res = await Promise.race([
          fetchImpl(url, {
            method,
            headers: { Authorization: `Bearer ${cfg.token}`, 'Content-Type': 'application/json' },
            body: body === undefined ? undefined : JSON.stringify(body),
            signal: controller.signal,
          }),
          timeout,
        ]);
      } catch (e) {
        log.warn(`smartsheet ${method} ${path} ${e && e.timedOut ? 'timeout' : 'network'}`);
        throw unavailable(e && e.timedOut ? 'timeout' : 'network');
      }
      log.warn(`smartsheet ${method} ${path} ${res.status}`);
      if (!res.ok) {
        // Discard the body unread: it is never put into a message.
        try { const c = res.body && res.body.cancel && res.body.cancel(); if (c && c.catch) c.catch(() => {}); } catch (e) { /* ignored */ }
        return { ok: false, status: res.status };
      }
      // The timeout also covers the body read.
      let json;
      try { json = await Promise.race([res.json(), timeout]); } catch (e) {
        throw unavailable(e && e.timedOut ? 'timeout' : res.status);
      }
      if (json === null || typeof json !== 'object') throw unavailable(res.status);
      return { ok: true, status: res.status, json };
    } finally {
      clearTimeout(timer);
    }
  }

  function failure(status, { onRead = false } = {}) {
    if (onRead && (status === 401 || status === 403 || status === 404)) {
      return rule(`PDash cannot open this sheet. Share it with ${cfg.serviceAccount} and try again`, status);
    }
    if (status === 401 || status === 403) return new SmartsheetError(502, 'SMARTSHEET_UNAVAILABLE', REFUSED, status);
    return unavailable(status);
  }

  async function readSheet(ref) {
    const r = await request('GET', `/sheets/${encodeURIComponent(String(ref))}`, { query: 'pageSize=1' });
    if (!r.ok) return r;
    const s = r.json;
    if (s.columns !== undefined && s.columns !== null && !Array.isArray(s.columns)) throw unavailable(r.status);
    return {
      ok: true,
      sheet: {
        id: s.id,
        name: s.name,
        permalink: s.permalink,
        columns: (s.columns || []).map(c => ({ id: c.id, title: c.title, type: c.type })),
      },
    };
  }

  // Plain read: no retry (a user-supplied reference that is missing is a user error).
  async function getSheet(ref) {
    const r = await readSheet(ref);
    if (!r.ok) throw failure(r.status, { onRead: true });
    return r.sheet;
  }

  // The sheet with every row and cell (one page: the cap is 1000 rows); the schedule rules filter them.
  async function readSchedule(ref) {
    const r = await request('GET', `/sheets/${encodeURIComponent(String(ref))}`, { query: 'pageSize=1000&page=1' });
    if (!r.ok) throw failure(r.status, { onRead: true });
    const s = r.json;
    if (!Array.isArray(s.rows) || !Array.isArray(s.columns)) throw unavailable(r.status);
    return {
      id: s.id,
      name: s.name,
      permalink: s.permalink,
      columns: s.columns.map(c => ({ id: c.id, title: c.title, type: c.type, tags: Array.isArray(c.tags) ? c.tags : [], primary: !!c.primary })),
      rows: s.rows.map(row => ({
        id: row.id,
        parentId: row.parentId,
        cells: (Array.isArray(row.cells) ? row.cells : []).map(c => ({ columnId: c.columnId, value: c.value })),
      })),
      totalRowCount: typeof s.totalRowCount === 'number' ? s.totalRowCount : s.rows.length,
    };
  }

  // The copy can answer 404 for a moment: the read that follows it retries, 1 s apart by default.
  async function copyTemplate(name) {
    const r = await request('POST', `/sheets/${encodeURIComponent(cfg.templateId)}/copy`, {
      body: { destinationType: 'workspace', destinationId: Number(cfg.workspaceId), newName: name },
    });
    if (!r.ok) throw failure(r.status);
    const made = r.json.result;
    if (!made || made.id === undefined || made.id === null) throw unavailable(r.status);
    // From here the copy exists: every error carries its id (non-enumerable) so the caller can delete it.
    const withCopy = e => {
      if (e instanceof SmartsheetError) Object.defineProperty(e, 'copiedSheetId', { value: made.id, enumerable: false, writable: true });
      return e;
    };
    try {
      for (let attempt = 0; ; attempt++) {
        const read = await readSheet(made.id);
        if (read.ok) return read.sheet;
        if (read.status === 404 && attempt < postCopyRetries) { await sleep(postCopyDelayMs); continue; }
        throw failure(read.status);
      }
    } catch (e) { throw withCopy(e); }
  }

  // plan: buildSheetPlan's result. One request for the phase rows, then one per phase (children and
  // milestone): Smartsheet refuses several row locations in one request.
  async function addRows(sheetId, columns, plan) {
    const missing = missingTemplateColumns(columns);
    if (missing.length) throw rule(`The Smartsheet template lacks these columns: ${missing.join(', ')}`);
    const id = title => columns.find(c => c.title === title).id;
    const cell = (title, value) => ({ columnId: id(title), value });
    const path = `/sheets/${encodeURIComponent(String(sheetId))}/rows`;

    async function post(rows) {
      const r = await request('POST', path, { body: rows });
      if (!r.ok) throw failure(r.status);
      const result = r.json.result;
      if (!Array.isArray(result) || result.length !== rows.length) throw unavailable(r.status);
      return result;
    }

    const groups = plan.groups || [];
    if (!groups.length) return;
    const phaseResult = await post(groups.map(g => ({ toBottom: true, cells: [cell('Task Name', g.name)] })));

    for (let i = 0; i < groups.length; i++) {
      const g = groups[i];
      const parentId = phaseResult[i].id;
      const rows = [];
      for (const t of g.tasks || []) {
        const cells = [cell('Task Name', t.name)];
        if (t.start) cells.push(cell('Start', t.start));
        if (t.finish) cells.push(cell('Finish', finishValue(t.finish)));
        if (t.pdashTaskId) cells.push(cell('PDash task ID', String(t.pdashTaskId)));
        rows.push({ parentId, toBottom: true, cells });
      }
      if (g.milestone && g.milestone.date) {
        rows.push({
          parentId, toBottom: true,
          cells: [cell('Task Name', g.milestone.name), cell('Start', g.milestone.date), cell('Duration', '0'), cell('Milestone', true)],
        });
      }
      if (rows.length) await post(rows);
    }
  }

  async function deleteSheet(sheetId) {
    const r = await request('DELETE', `/sheets/${encodeURIComponent(String(sheetId))}`);
    if (!r.ok) throw failure(r.status);
  }

  return { getSheet, readSchedule, copyTemplate, addRows, deleteSheet };
}

module.exports = { smartsheetConfig, createClient, SmartsheetError };
