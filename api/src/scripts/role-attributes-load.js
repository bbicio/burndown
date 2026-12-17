#!/usr/bin/env node
'use strict';
// Loads the role attributes (department, discipline, family, seniority, description) from the rate-card
// CSV into a running stack through the roles API (spec 2026-12-16-team-assistant-role-attributes §2), so
// every write goes through the save contract and leaves a change_log row. Without --apply it only prints
// what would change.
//   SEED_URL=http://localhost SEED_EMAIL=... SEED_PASSWORD=... PDASH_DEVICE=... node src/scripts/role-attributes-load.js <file.csv> [--apply]
// The CSV stays outside the repo: columns code, department, discipline, seniority, description (others ignored).
// The account must be an admin or sysadmin. Exit codes: 2 usage, file or request error, 1 a write refused, 0 otherwise.
const fs = require('fs');
const { normalizeRoleAttributes } = require('../lib/role-attributes');

const USAGE = [
  'Usage: SEED_URL=<stack url> SEED_EMAIL=<admin email> SEED_PASSWORD=<password> PDASH_DEVICE=<trusted device> \\',
  '         node src/scripts/role-attributes-load.js <file.csv> [--apply]',
].join('\n');
const FIELDS = ['department', 'discipline', 'family', 'seniority', 'description'];
const CASELESS = ['department', 'discipline', 'family'];
const lc = s => String(s || '').trim().toLowerCase();

// The family of each discipline (spec §3, narrowed by the user's decision 2026-12-17: a family holds only
// the disciplines that can stand in for each other), by lower-case discipline. Used only here: after the
// load, disciplines and families are managed from the Roles page.
const FAMILY_TABLE = {
  'Medical writing': ['Medical writing'],
  'Medical science': ['Medical science'],
  Copywriting: ['Copy'],
  Content: ['Content'],
  'Visual design': ['Design'],
  UX: ['UX'],
  Video: ['Video'],
  'Creative direction': ['Creative direction'],
  Account: ['Account', 'Executive'],
  Development: ['Development'],
  QA: ['QA'],
  Data: ['Data'],
  'Health innovation': ['Health innovation'],
  'Project management': ['Project management'],
  Planning: ['Planning'],
  Media: ['Media'],
};
const FAMILIES = Object.fromEntries(Object.entries(FAMILY_TABLE).flatMap(([family, ds]) => ds.map(d => [lc(d), family])));

// Fixed corrections of the rate card (user decisions 2026-12-16 and 2026-12-17), by lower-case code.
const CORRECTIONS = {
  hwgdev: { seniority: '1' },
  'hwgintern - medical': { discipline: 'Medical science' },
  'hwgcreat - content specialist': { discipline: 'Content' },
  'hwgmedical - sr strategist': { discipline: 'Medical writing' },
};

// argv: process.argv.slice(2). Never echoes a credential back.
function parseArgs(argv, env) {
  const fail = why => ({ ok: false, code: 2, usage: `${why}\n${USAGE}` });
  let file = null, apply = false;
  for (const a of argv) {
    if (a === '--apply') apply = true;
    else if (a.startsWith('--')) return fail(`Unknown option "${a}".`);
    else if (!file) file = a;
    else return fail(`Unexpected argument "${a}".`);
  }
  if (!file) return fail('Missing the CSV file.');
  // PDASH_DEVICE is required: a login without a trusted device emails a code to the account, even on a dry run.
  const missing = ['SEED_URL', 'SEED_EMAIL', 'SEED_PASSWORD', 'PDASH_DEVICE'].filter(k => !env[k]);
  if (missing.length) return fail(`Missing environment variables: ${missing.join(', ')}.`);
  return { ok: true, file, apply, url: env.SEED_URL, email: env.SEED_EMAIL, password: env.SEED_PASSWORD, device: env.PDASH_DEVICE };
}

// RFC 4180 text → one object per data row, keyed by the header. A leading BOM is dropped.
function parseCsv(text) {
  const s = String(text).replace(/^﻿/, '');
  const records = [];
  let rec = [], field = '', quoted = false;
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (quoted) {
      if (ch === '"' && s[i + 1] === '"') { field += '"'; i++; }
      else if (ch === '"') quoted = false;
      else field += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ',') { rec.push(field); field = ''; }
    else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && s[i + 1] === '\n') i++;
      rec.push(field); records.push(rec); rec = []; field = '';
    } else field += ch;
  }
  if (field !== '' || rec.length) { rec.push(field); records.push(rec); }
  const [header, ...rows] = records.filter(r => !(r.length === 1 && r[0] === ''));
  if (!header) return [];
  return rows.map(r => Object.fromEntries(header.map((h, i) => [h.trim(), r[i] ?? ''])));
}

// csvRows: parseCsv output; dbRoles: GET /api/roles rows. → the PATCH bodies that align the roles with the file.
function planChanges(csvRows, dbRoles) {
  const byCode = new Map(dbRoles.map(r => [lc(r.code), r]));
  const seen = new Set();
  const changes = [], missingInDb = [], unknownDisciplines = [];
  for (const raw of csvRows) {
    const key = lc(raw.code);
    if (!key) continue;
    seen.add(key);
    const role = byCode.get(key);
    if (!role) { missingInDb.push(String(raw.code).trim()); continue; }
    const src = { ...raw, ...(CORRECTIONS[key] || {}) };
    const discipline = String(src.discipline || '').trim();
    const family = discipline ? FAMILIES[lc(discipline)] || null : null;
    if (discipline && !family) unknownDisciplines.push(`${role.code}: ${discipline}`);
    const seniorityText = String(src.seniority || '').trim();
    const { value, error } = normalizeRoleAttributes({
      department: String(src.department || ''), discipline, family,
      seniority: seniorityText === '' ? null : Number(seniorityText), description: String(src.description || ''),
    });
    if (error) throw new Error(`${role.code}: ${error}`);
    const set = {};
    // Department, discipline and family are the same value whatever their case.
    const same = (f, a, b) => (CASELESS.includes(f) && a != null && b != null ? lc(a) === lc(b) : a === b);
    for (const f of FIELDS) if (!same(f, role[f] ?? null, value[f])) set[f] = value[f];
    if (Object.keys(set).length) changes.push({ id: role.id, code: role.code, version: role.version, set });
  }
  const missingInCsv = dbRoles.filter(r => !seen.has(lc(r.code))).map(r => r.code);
  return { changes, missingInDb, missingInCsv, unknownDisciplines };
}

const show = v => (v == null ? '—' : typeof v === 'string' && v.length > 40 ? `${JSON.stringify(v.slice(0, 40))}…` : JSON.stringify(v));

// One run against a stack. fetch, readFile and log are injected for the tests. → exit code.
async function run({ args, fetch, readFile, log }) {
  let csvRows;
  try { csvRows = parseCsv(readFile(args.file)); }
  catch (err) { log(err.code === 'ENOENT' ? `Cannot read ${args.file}` : err.message); return 2; }

  const base = args.url.replace(/\/+$/, '');
  let cookie = args.device ? `pdash_device=${args.device}` : '';
  const api = async (method, path, body) => {
    const res = await fetch(`${base}${path}`, { method, headers: { 'Content-Type': 'application/json', Cookie: cookie }, body: body ? JSON.stringify(body) : undefined });
    const setCookie = res.headers.get('set-cookie');
    if (setCookie) cookie = setCookie.split(';')[0];
    let data = null;
    try { data = await res.json(); } catch { /* not JSON */ }
    return { status: res.status, data };
  };
  const getRoles = async () => {
    const r = await api('GET', '/api/roles');
    if (r.status !== 200 || !Array.isArray(r.data)) throw new Error(`GET /api/roles failed (HTTP ${r.status})`);
    return r.data;
  };

  const login = await api('POST', '/api/auth/login', { email: args.email, password: args.password });
  if (login.status !== 200) { log(`Login failed (HTTP ${login.status})`); return 2; }
  if (login.data && login.data.twoStep) { log('Login needs a trusted device: set PDASH_DEVICE (node src/trust-device.js <email> on that stack)'); return 2; }

  let plan;
  try { plan = planChanges(csvRows, await getRoles()); } catch (err) { log(err.message); return 2; }

  log(`${args.apply ? 'Applying' : 'Dry run (no --apply): nothing is written'} — ${plan.changes.length} role(s) to change on ${base}`);
  for (const c of plan.changes) log(`  ${c.code}: ${Object.entries(c.set).map(([f, v]) => `${f} → ${show(v)}`).join(', ')}`);
  if (plan.missingInDb.length) log(`In the file, not in the roles: ${plan.missingInDb.join(', ')}`);
  if (plan.missingInCsv.length) log(`In the roles, not in the file: ${plan.missingInCsv.join(', ')}`);
  if (plan.unknownDisciplines.length) log(`Disciplines without a family (left without one): ${plan.unknownDisciplines.join(', ')}`);
  if (!args.apply) return 0;

  // A save that sets a discipline's family moves the other roles of that discipline (and bumps their
  // version), so each role is re-read and re-planned just before its own write.
  let written = 0, refused = 0;
  for (const c of plan.changes) {
    const fresh = planChanges(csvRows.filter(r => lc(r.code) === lc(c.code)), await getRoles()).changes[0];
    if (!fresh) { log(`  ${c.code}: already aligned`); continue; }
    const r = await api('PATCH', `/api/roles/${fresh.id}`, { version: fresh.version, ...fresh.set });
    if (r.status === 200) {
      written++;
      const moved = r.data && Array.isArray(r.data.moved) && r.data.moved.length ? ` (moved: ${r.data.moved.join(', ')})` : '';
      log(`  ${c.code}: written${moved}`);
    } else {
      refused++;
      log(`  ${c.code}: refused (HTTP ${r.status}${r.data && r.data.error ? `: ${r.data.error}` : ''})`);
    }
  }
  log(`Total: ${written} written, ${refused} refused`);
  return refused ? 1 : 0;
}

if (require.main === module) {
  const args = parseArgs(process.argv.slice(2), process.env);
  if (!args.ok) { console.error(args.usage); process.exit(2); }
  run({ args, fetch: globalThis.fetch, readFile: f => fs.readFileSync(f, 'utf8'), log: s => console.log(s) })
    .then(code => process.exit(code), err => { console.error(err.message); process.exit(2); });
}

module.exports = { parseArgs, parseCsv, planChanges, FAMILIES, run };
