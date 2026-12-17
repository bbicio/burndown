#!/usr/bin/env node
'use strict';
// Prints the alternative and available tables of the Team assistant for some projects, one line per row, so a
// run before and after a change of the alternatives rule can be diffed (spec 2026-12-17-team-assistant-alternatives-window).
// Read-only (login, GET /api/projects, POST /api/planning-assistant/rank), so it may point at the main stack.
//   SEED_URL=http://localhost SEED_EMAIL=... SEED_PASSWORD=... [PDASH_DEVICE=...] node src/scripts/team-alternatives-dump.js <project> [<project>...] [--as-of YYYY-MM-DD]
// `project` is a project's exact id or exact name; the account must be an admin or sysadmin.
// Exit codes: 2 usage, 1 an HTTP error, 0 ok.
const USAGE = [
  'Usage: SEED_URL=<stack url> SEED_EMAIL=<admin email> SEED_PASSWORD=<password> [PDASH_DEVICE=<trusted device>] \\',
  '         node src/scripts/team-alternatives-dump.js <project id or name> [<project>...] [--as-of YYYY-MM-DD]',
].join('\n');
const TABLES = ['alternative', 'available'];
const TOP_N = 10;

const pad = n => String(n).padStart(2, '0');
const localToday = () => { const d = new Date(); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
function validDate(s) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s || '');
  if (!m) return false;
  const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
  return d.getUTCMonth() === +m[2] - 1 && d.getUTCDate() === +m[3];
}

// argv: process.argv.slice(2). Never echoes a credential back.
function parseArgs(argv, env) {
  const fail = why => ({ ok: false, usage: `${why}\n${USAGE}` });
  const projects = [];
  let asOf = localToday();
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--as-of') {
      asOf = argv[++i];
      if (!validDate(asOf)) return fail('--as-of needs a valid YYYY-MM-DD date.');
    } else projects.push(argv[i]);
  }
  if (!projects.length) return fail('Missing the project.');
  const missing = ['SEED_URL', 'SEED_EMAIL', 'SEED_PASSWORD'].filter(k => !env[k]);
  if (missing.length) return fail(`Missing environment variables: ${missing.join(', ')}.`);
  return { ok: true, projects, asOf, url: env.SEED_URL, email: env.SEED_EMAIL, password: env.SEED_PASSWORD, device: env.PDASH_DEVICE || '' };
}

// tables: the `tables` of a /rank answer. → the project name, then one line per row of each table and role.
function formatTables(projectName, tables) {
  const lines = [projectName];
  for (const t of TABLES) {
    for (const section of (tables && tables[t]) || []) {
      if (!section.rows.length) { lines.push(`  ${t} ${section.roleLabel}: —`); continue; }
      for (const r of section.rows) lines.push(`  ${t} ${section.roleLabel}: ${r.name} (${r.roleLabel}, ${r.family || '—'}, ${r.score})`);
    }
  }
  return lines;
}

async function main() {
  const args = parseArgs(process.argv.slice(2), process.env);
  if (!args.ok) { console.error(args.usage); return 2; }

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

  const login = await api('POST', '/api/auth/login', { email: args.email, password: args.password });
  if (login.status !== 200) { console.error(`Login failed (HTTP ${login.status})`); return 1; }
  if (login.data && login.data.twoStep) { console.error('Login needs a trusted device: set PDASH_DEVICE (node src/trust-device.js <email> on that stack)'); return 2; }

  const list = await api('GET', '/api/projects');
  if (list.status !== 200 || !Array.isArray(list.data)) { console.error(`GET /api/projects failed (HTTP ${list.status})`); return 1; }
  console.log(`Alternatives on ${base}, as of ${args.asOf}`);
  for (const wanted of args.projects) {
    const byId = list.data.filter(p => p.id === wanted);
    const found = byId.length ? byId : list.data.filter(p => p.name === wanted);
    if (found.length !== 1) { console.error(found.length ? `Project "${wanted}" is ambiguous; use its id` : `Project "${wanted}" not found`); return 2; }
    const r = await api('POST', '/api/planning-assistant/rank', { projectId: found[0].id, asOf: args.asOf, params: { topN: TOP_N } });
    if (r.status !== 200) { console.error(`${found[0].name}: /rank failed (HTTP ${r.status})`); return 1; }
    for (const line of formatTables(found[0].name, r.data.tables)) console.log(line);
  }
  return 0;
}

if (require.main === module) {
  main().then(code => process.exit(code), err => { console.error(err.message); process.exit(1); });
}

module.exports = { parseArgs, formatTables };
