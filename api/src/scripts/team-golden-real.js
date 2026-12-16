#!/usr/bin/env node
'use strict';
// Runs a file of golden cases (the format of api/src/eval/team-golden.fixtures.js) against the team
// tables of a running stack and prints the metric. Read-only (login, GET /api/projects,
// POST /api/planning-assistant/rank), so it may point at the main stack: the real cases live only there.
//   SEED_URL=http://localhost SEED_EMAIL=... SEED_PASSWORD=... [PDASH_DEVICE=...] node src/scripts/team-golden-real.js <cases.json> [--as-of YYYY-MM-DD]
// The cases file stays outside the repo. `project` is a project's exact id or exact name. The account
// must be an admin or sysadmin. Exit codes: 2 usage, 1 an unmarked assertion failed, 0 otherwise.
const fs = require('fs');
const { evaluateCase, summarize } = require('../eval/team-golden');

const USAGE = [
  'Usage: SEED_URL=<stack url> SEED_EMAIL=<admin email> SEED_PASSWORD=<password> [PDASH_DEVICE=<trusted device>] \\',
  '         node src/scripts/team-golden-real.js <cases.json> [--as-of YYYY-MM-DD]',
].join('\n');
const TYPES = ['expect', 'forbid'];
const TABLES = ['best', 'alternative', 'available'];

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
  let file = null, asOf = localToday();
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--as-of') {
      asOf = argv[++i];
      if (!validDate(asOf)) return fail('--as-of needs a valid YYYY-MM-DD date.');
    } else if (!file) file = argv[i];
    else return fail(`Unexpected argument "${argv[i]}".`);
  }
  if (!file) return fail('Missing the cases file.');
  const missing = ['SEED_URL', 'SEED_EMAIL', 'SEED_PASSWORD'].filter(k => !env[k]);
  if (missing.length) return fail(`Missing environment variables: ${missing.join(', ')}.`);
  return { ok: true, file, asOf, url: env.SEED_URL, email: env.SEED_EMAIL, password: env.SEED_PASSWORD, device: env.PDASH_DEVICE || '' };
}

// The text of a cases file → the cases; every error names the case (or its position) and the assertion.
function parseCases(text) {
  let data;
  try { data = JSON.parse(text); } catch (err) { throw new Error(`The cases file is not valid JSON: ${err.message}`); }
  if (!Array.isArray(data)) throw new Error('The cases file must hold a JSON array of cases');
  const ids = new Set();
  data.forEach((c, i) => {
    const where = c && typeof c.id === 'string' && c.id ? `case ${c.id}` : `case ${i + 1}`;
    if (!c || typeof c !== 'object' || typeof c.id !== 'string' || !c.id) throw new Error(`${where}: "id" is required`);
    if (ids.has(c.id)) throw new Error(`${where}: the id is used twice`);
    ids.add(c.id);
    if (typeof c.project !== 'string' || !c.project) throw new Error(`${where}: "project" is required`);
    if (c.params != null && (typeof c.params !== 'object' || Array.isArray(c.params))) throw new Error(`${where}: "params" must be an object`);
    if (!Array.isArray(c.assertions) || !c.assertions.length) throw new Error(`${where}: "assertions" must be a non-empty array`);
    c.assertions.forEach((a, j) => {
      const at = `${where}, assertion ${j + 1}`;
      if (!a || !TYPES.includes(a.type)) throw new Error(`${at}: "type" must be ${TYPES.join(' or ')}`);
      if (!TABLES.includes(a.table)) throw new Error(`${at}: "table" must be ${TABLES.join(', ')}`);
      if (typeof a.role !== 'string' || !a.role || typeof a.name !== 'string' || !a.name) throw new Error(`${at}: "role" and "name" are required`);
      if (a.within != null && !(Number.isInteger(a.within) && a.within >= 1)) throw new Error(`${at}: "within" must be a positive integer`);
      if (a.known && !a.why) throw new Error(`${at}: a "known" mark needs its "why"`);
    });
  });
  return data;
}

// projects: GET /api/projects rows. → Map caseId → projectId.
function resolveProjects(cases, projects) {
  const out = new Map();
  for (const c of cases) {
    const byId = projects.filter(p => p.id === c.project);
    const found = byId.length ? byId : projects.filter(p => p.name === c.project);
    if (found.length === 0) throw new Error(`Project "${c.project}" not found (case ${c.id})`);
    if (found.length > 1) throw new Error(`Project "${c.project}" is ambiguous: ${found.length} projects have that name (case ${c.id}); use its id`);
    out.set(c.id, found[0].id);
  }
  return out;
}

async function main() {
  const args = parseArgs(process.argv.slice(2), process.env);
  if (!args.ok) { console.error(args.usage); return 2; }

  let cases;
  try { cases = parseCases(fs.readFileSync(args.file, 'utf8')); }
  catch (err) { console.error(err.code === 'ENOENT' ? `Cannot read ${args.file}` : err.message); return 2; }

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
  if (login.status !== 200) { console.error(`Login failed (HTTP ${login.status})`); return 2; }
  if (login.data && login.data.twoStep) { console.error('Login needs a trusted device: set PDASH_DEVICE (node src/trust-device.js <email> on that stack)'); return 2; }

  const list = await api('GET', '/api/projects');
  if (list.status !== 200 || !Array.isArray(list.data)) { console.error(`GET /api/projects failed (HTTP ${list.status})`); return 2; }
  let projectIds;
  try { projectIds = resolveProjects(cases, list.data); } catch (err) { console.error(err.message); return 2; }

  const evaluations = [];
  for (const c of cases) {
    const r = await api('POST', '/api/planning-assistant/rank', { projectId: projectIds.get(c.id), asOf: args.asOf, params: c.params || {} });
    if (r.status !== 200) {
      const why = r.data && r.data.fields ? ` ${JSON.stringify(r.data.fields)}` : '';
      console.error(`${c.id}: /rank failed (HTTP ${r.status})${why}`);
      return 2;
    }
    evaluations.push({ id: c.id, results: evaluateCase(c, r.data.tables) });
  }

  const s = summarize(evaluations);
  console.log(`Golden cases on ${base}, as of ${args.asOf}`);
  for (const pc of s.perCase) console.log(`  ${pc.id} ${pc.passed}/${pc.total}`);
  console.log(`Total ${s.passed}/${s.total} (${Math.round(s.ratio * 100)}%), known ${s.known.total}${s.known.nowPassing.length ? `, known now passing: ${s.known.nowPassing.join(', ')}` : ''}`);
  const failed = evaluations.flatMap(ev => ev.results.filter(r => !r.ok && !r.assertion.known).map(r => ({ id: ev.id, r })));
  for (const { id, r } of failed) console.log(`  FAIL ${id} ${r.assertion.type} ${r.assertion.table} ${r.assertion.role} ${r.assertion.name}: ${r.detail}`);
  return failed.length ? 1 : 0;
}

if (require.main === module) {
  main().then(code => process.exit(code), err => { console.error(err.message); process.exit(2); });
}

module.exports = { parseArgs, parseCases, resolveProjects };
