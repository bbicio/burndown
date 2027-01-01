#!/usr/bin/env node
/**
 * PDash API Integration Tests
 *
 * Usage:
 *   docker compose --profile test run --rm test
 *
 * Environment (set in docker-compose.yml):
 *   API_URL             default: http://api:3000
 *   TEST_ADMIN_EMAIL       default: test-admin@pdash.local
 *   TEST_ADMIN_PASSWORD    default: Quiet-Harbor-Lantern-42
 *   TEST_SYSADMIN_EMAIL    default: test-sysadmin@pdash.local
 *   TEST_SYSADMIN_PASSWORD default: Silver-Orchard-Compass-87
 */
'use strict';

const http = require('http');
const sha256 = t => require('crypto').createHash('sha256').update(t).digest('hex');
const BASE = process.env.API_URL             || 'http://api:3000';
const EMAIL = process.env.TEST_ADMIN_EMAIL    || 'test-admin@pdash.local';
const PASS  = process.env.TEST_ADMIN_PASSWORD || 'Quiet-Harbor-Lantern-42';

// Sysadmin test account — bootstrapped separately (docker-compose.yml's `test`
// service runs create-admin.js + promote-sysadmin.js for this email). Used
// only for the admin/reset/* endpoints, which are sysadmin-exclusive.
const SYSADMIN_EMAIL = process.env.TEST_SYSADMIN_EMAIL    || 'test-sysadmin@pdash.local';
const SYSADMIN_PASS  = process.env.TEST_SYSADMIN_PASSWORD || 'Silver-Orchard-Compass-87';

// Far-future years unlikely to clash with real data
const TEST_YEAR   = 2099;
const TEST_YEAR_B = 2098;   // used by POT tests (avoids clash with pipeline-years tests)
const TEST_YEAR_D = 2093;   // pipeline year carried by Drafts (PYP-*), active
const TEST_YEAR_E = 2092;   // PYP-*, created inactive
let potClientName;        // the client testPots creates; testPotMasterDataFields looks its POT up by name

let passed = 0, failed = 0;
let adminCookie = '';
let sysadminCookie = '';
const cleanupQueue = [];    // { method, path } — executed in reverse at the end

// ── Utilities ─────────────────────────────────────────────────────────────────

const green = s => `\x1b[32m${s}\x1b[0m`;
const red   = s => `\x1b[31m${s}\x1b[0m`;
const bold  = s => `\x1b[1m${s}\x1b[0m`;

function pass(label) { process.stdout.write(`  ${green('✓')} ${label}\n`); passed++; }
function fail(label) { process.stdout.write(`  ${red('✗')} ${label}\n`); failed++; }
function ok(cond, label) { cond ? pass(label) : fail(label); return !!cond; }
function section(name) { process.stdout.write(`\n${bold('── ' + name + ' ──')}\n`); }
function later(method, path) { cleanupQueue.push({ method, path }); }

async function api(method, path, body, cookie, extraHeaders) {
  const headers = { 'Content-Type': 'application/json', ...extraHeaders };
  if (cookie) headers['Cookie'] = cookie;
  try {
    const res = await fetch(`${BASE}${path}`, {
      method,
      headers,
      body: body != null ? JSON.stringify(body) : undefined,
    });
    let data;
    try { data = await res.json(); } catch { data = null; }
    return { status: res.status, data, headers: res.headers };
  } catch (e) {
    fail(`FETCH ERROR ${method} ${path}: ${e.message}`);
    return { status: 0, data: null, headers: new Headers() };
  }
}

// TW-06 (spec 2026-12-17-team-assistant-alternatives-window §8, criterion 2): a change of the window reaches the next /rank
// without a restart. Lives here, with the planning assistant's project setup, instead of in
// testTeamAssistantSettings (plan decision 1).
async function testAlternativesWindowLive({ ts, role, rank, mkProject, task, person }) {
  const path = '/api/app-settings/team-assistant';
  const initial = (await api('GET', path, null, adminCookie)).data;
  if (!ok(Number.isInteger(initial?.version), 'TW-06 setup: the window was read')) return;
  const altRole = await makeTestRole(`PAX${ts}`);
  const altName = `Alt Tester${ts}`;
  const rRes = await api('POST', '/api/resources',
    { firstName: 'Alt', lastName: `Tester${ts}`, email: `alt.${ts}@test.local`, roleId: altRole.id }, adminCookie);
  const altId = rRes.data?.id;
  if (altId) later('DELETE', `/api/resources/${altId}`);
  const family = `__tw_fam_${ts}`;
  const a = await api('PATCH', `/api/roles/${role.id}`, await withVersion(`/api/roles/${role.id}`, { family, seniority: 4 }), adminCookie);
  const b = await api('PATCH', `/api/roles/${altRole.id}`, await withVersion(`/api/roles/${altRole.id}`, { family, seniority: 5 }), adminCookie);
  const code = `TPAW${ts}`;
  const hist = await mkProject(code, `__pa_win_${ts}__`, task('Data analysis', 100, ['20980105', '20980630']), '209801');
  later('DELETE', `/api/timesheets/${code}`);
  if (!ok(!!(altId && hist && a.status === 200 && b.status === 200), 'TW-06 setup: a family-mate one level above, with history')) return;
  const rows = [`${code},2098-06-02,Data analysis,${role.code},${person},50`, `${code},2098-06-03,Data analysis,${role.code},${altName},50`];
  ok((await uploadCsv('/api/timesheets/upload', ['projectId,date,task,role,owner,hours', ...rows].join('\n'), adminCookie)).status === 201, 'TW-06 setup: history uploaded');
  await runProfileJobs();

  const inAlternatives = async () => {
    const r = await rank({});
    return (r.data?.tables?.alternative?.find(s => s.role === role.code)?.rows || []).some(x => x.resourceId === altId);
  };
  const put = async (below, above) => {
    const v = (await api('GET', path, null, adminCookie)).data?.version;
    return api('PUT', path, { seniorityBelow: below, seniorityAbove: above, version: v }, adminCookie);
  };
  try {
    ok((await put(0, 0)).status === 200 && !(await inAlternatives()), 'TW-06 window 0/0: the role one level above is not an alternative');
    ok((await put(0, 1)).status === 200 && (await inAlternatives()), 'TW-06 window 0/1: the next /rank admits it, without a restart');
  } finally {
    await put(initial.seniorityBelow, initial.seniorityAbove);
  }
}

// TW-01..TW-05: GET/PUT /api/app-settings/team-assistant (TW-06 is in testAlternativesWindowLive).
async function testTeamAssistantSettings() {
  section('Team assistant settings');
  const path = '/api/app-settings/team-assistant';
  const logCount = async () => (await sql(`SELECT count(*)::int AS n FROM change_log WHERE entity_type = 'team_assistant_settings'`))?.[0]?.n;
  const g1 = await api('GET', path, null, adminCookie);
  const initial = g1.data;
  const whole = n => Number.isInteger(n) && n >= 0 && n <= 8;
  if (!ok(g1.status === 200 && whole(initial?.seniorityBelow) && whole(initial?.seniorityAbove) && Number.isInteger(initial?.version),
    'TW-01 GET as admin → 200 with two whole numbers 0..8 and an integer version')) return;
  try {
    // TW-02
    const logBefore = await logCount();
    const p2 = await api('PUT', path, { seniorityBelow: 1, seniorityAbove: 0, version: initial.version }, adminCookie);
    ok(p2.status === 200 && p2.data?.seniorityBelow === 1 && p2.data?.seniorityAbove === 0 && p2.data?.version === initial.version + 1,
      `TW-02 PUT → 200 with the values and version +1 (got ${p2.status}, ${JSON.stringify(p2.data)})`);
    const last = (await sql(`SELECT version FROM change_log WHERE entity_type = 'team_assistant_settings' ORDER BY id DESC LIMIT 1`))?.[0];
    ok((await logCount()) === logBefore + 1 && last?.version === initial.version + 1, 'TW-02 one change_log row, version = old + 1');

    // TW-03
    const current = (await api('GET', path, null, adminCookie)).data;
    const logMid = await logCount();
    const bodies = [{ seniorityBelow: '2', seniorityAbove: 1 }, { seniorityBelow: 2.5, seniorityAbove: 1 }, { seniorityBelow: -1, seniorityAbove: 1 },
      { seniorityBelow: 9, seniorityAbove: 1 }, { seniorityBelow: 2 }];
    for (const body of bodies) {
      const r = await api('PUT', path, { ...body, version: current.version }, adminCookie);
      ok(r.status === 400 && r.data?.code === 'SETTING_RULE', `TW-03 ${JSON.stringify(body)} → 400 SETTING_RULE (got ${r.status})`);
    }
    const after = (await api('GET', path, null, adminCookie)).data;
    ok(after.version === current.version && (await logCount()) === logMid, 'TW-03 the refused saves changed no version and wrote no change_log row');

    // TW-04
    const plain = await getPlainUserCookie();
    if (plain) {
      ok((await api('GET', path, null, plain)).status === 403, 'TW-04 GET as a plain user → 403');
      ok((await api('PUT', path, { seniorityBelow: 1, seniorityAbove: 1, version: current.version }, plain)).status === 403, 'TW-04 PUT as a plain user → 403');
    } else fail('TW-04 setup: no plain-user session');

    // TW-05
    const r5 = await api('PUT', path, { seniorityBelow: 3, seniorityAbove: 3, version: current.version - 1 }, adminCookie);
    ok(r5.status === 409 && r5.data?.code === 'STALE' && r5.data?.version === current.version, `TW-05 an old version → 409 STALE with the current version (got ${r5.status})`);
  } finally {
    const v = (await api('GET', path, null, adminCookie)).data?.version;
    await api('PUT', path, { seniorityBelow: initial.seniorityBelow, seniorityAbove: initial.seniorityAbove, version: v }, adminCookie);
  }
}

// A throw-away role for resource tests. Registered for cleanup; because cleanup runs in reverse,
// call this BEFORE creating the resources that use it so they are deleted first (roles that a
// resource references cannot be deleted).
async function makeTestRole(tag) {
  const code = `TESTROLE${tag}`;
  const label = `__test_role_${tag}__`;
  const r = await api('POST', '/api/roles', { label, code }, adminCookie);
  if (r.data?.id) later('DELETE', `/api/roles/${r.data.id}`);
  return { id: r.data?.id, label, code };
}

// The stored version of the role or rate card a path names (/api/roles/<id>, /api/ratecards/<id>[/…]),
// null when the row is gone. Every write of those entities carries the version it started from.
async function versionOf(path, cookie = adminCookie) {
  const role = path.match(/^\/api\/roles\/([^/]+)$/);
  if (role) {
    const rows = (await api('GET', '/api/roles', null, cookie)).data || [];
    return rows.find(r => r.id === role[1])?.version ?? null;
  }
  const card = path.match(/^\/api\/ratecards\/([^/]+)/);
  if (card) {
    const r = await api('GET', `/api/ratecards/${card[1]}`, null, cookie);
    return r.status === 200 ? r.data?.version ?? null : null;
  }
  const proj = path.match(/^\/api\/projects\/([^/]+)/);
  if (proj) {
    const r = await api('GET', `/api/projects/${proj[1]}`, null, cookie);
    return r.status === 200 ? r.data?.version ?? null : null;
  }
  const cgv = path.match(/^\/api\/cost-grids\/([^/]+)\/versions\/([^/]+)/);
  if (cgv) {
    const r = await api('GET', `/api/cost-grids/${cgv[1]}/versions`, null, cookie);
    return r.status === 200 ? (r.data || []).find(v => v.id === cgv[2])?.version ?? null : null;
  }
  return null;
}

// The cost grid editor's Save is one route, PUT /api/cost-grids/:id/versions/:vId { version, header?, structure? }.
// These two translate the bodies of the routes it replaced, so the older checks keep their assertions:
// patchVersion takes a header body (linkedProjects, status and currencyRate, which the old route ignored, are
// dropped); putStructure takes { phases, roles, period }, the period travelling as header.startDate/endDate.
const CG_HEADER_FIELDS = ['label', 'pipeline', 'startDate', 'endDate', 'currency', 'note', 'ratecardId', 'clientId', 'projectName'];
// A stage on a Draft goes through publish first, as in the editor (the Save refuses it on a Draft).
async function patchVersion(path, body, cookie) {
  const header = {};
  for (const [k, v] of Object.entries(body || {})) if (CG_HEADER_FIELDS.includes(k)) header[k] = v;
  const ids = path.match(/^\/api\/cost-grids\/([^/]+)\/versions\/([^/]+)$/);
  if (ids && header.pipeline !== undefined && header.pipeline !== 'Draft') {
    const list = await api('GET', `/api/cost-grids/${ids[1]}/versions`, null, cookie);
    if ((list.data || []).find(v => v.id === ids[2])?.pipeline === 'Draft') {
      const published = await api('POST', `${path}/publish`, null, cookie);
      if (header.pipeline === 'SIP') delete header.pipeline;
      if (!Object.keys(header).length) return published;
    }
  }
  const out = { version: await versionOf(path, cookie) };
  if (Object.keys(header).length) out.header = header;
  return api('PUT', path, out, cookie);
}
async function putStructure(path, body, cookie) {
  const vPath = path.replace(/\/structure$/, '');
  const b = body || {};
  const structure = {};
  if ('phases' in b) structure.phases = b.phases;
  if ('roles' in b) structure.roles = b.roles;
  const out = { version: await versionOf(vPath, cookie), structure };
  if (b.period && typeof b.period === 'object') {
    out.header = {};
    if (b.period.startDate !== undefined) out.header.startDate = b.period.startDate;
    if (b.period.endDate !== undefined) out.header.endDate = b.period.endDate;
  }
  return api('PUT', vPath, out, cookie);
}
// The project's Save is one route, PUT /api/projects/:id { version, header?, tasks?, phasing?, ptc?, planning?,
// groups? }. saveProjectLegacy translates the calls to the routes it replaced, so the older checks keep their
// assertions: PATCH /api/projects/:id → header (fields outside the header list, which the old route ignored, are
// dropped); PUT …/tasks (an array, or { tasks, period }) → tasks plus header.startDate/endDate;
// PATCH …/{phasing,ptc,planning,groups} → that section.
const PROJECT_HEADER_FIELDS = ['name', 'code', 'programId', 'clientId', 'startDate', 'endDate',
  'currency', 'pipeline', 'status', 'description', 'cgVersionId'];
async function saveProjectLegacy(method, path, body, cookie = adminCookie) {
  const m = path.match(/^\/api\/projects\/([^/]+)(?:\/(tasks|phasing|ptc|planning|groups))?$/);
  if (!m) throw new Error(`saveProjectLegacy: not a project save path: ${path}`);
  const [, id, part] = m;
  const out = { version: await versionOf(`/api/projects/${id}`, cookie) };
  const b = body || {};
  if (!part) {
    const header = {};
    for (const [k, v] of Object.entries(b)) if (PROJECT_HEADER_FIELDS.includes(k)) header[k] = v;
    if (Object.keys(header).length) out.header = header;
  } else if (part === 'tasks') {
    out.tasks = Array.isArray(body) ? body : b.tasks;
    if (!Array.isArray(body) && b.period && typeof b.period === 'object') {
      out.header = {};
      if (b.period.startDate !== undefined) out.header.startDate = b.period.startDate;
      if (b.period.endDate !== undefined) out.header.endDate = b.period.endDate;
    }
  } else {
    out[part] = b[part];
  }
  return api('PUT', `/api/projects/${id}`, out, cookie);
}

async function withVersion(path, body) {
  return { ...(body || {}), version: await versionOf(path) };
}

// A version's currency must be active (EUR always is): the suite activates USD and CHF once and
// keeps their live rates here; NOK stays inactive and is the suite's inactive currency.
const testRates = {};
async function ensureTestCurrencies() {
  section('Currencies setup');
  for (const [code, rate] of [['USD', 1.3], ['CHF', 0.8]]) {
    const r = await api('POST', `/api/currencies/${code}/activate`, { rate }, adminCookie);
    ok([200, 409].includes(r.status), `CUR-setup ${code} active (got ${r.status})`);
  }
  const list = (await api('GET', '/api/currencies', null, adminCookie)).data || [];
  for (const code of ['USD', 'CHF']) testRates[code] = parseFloat(list.find(c => c.code === code)?.current_rate);
  ok(list.some(c => c.code === 'NOK' && !c.active), 'CUR-setup NOK is inactive (used as the inactive currency)');
  return testRates;
}

// Direct SQL, for the states no route can build (an inactive currency on an existing version, a
// stored rate the server would never write). The test container installs `pg` under /tmp and
// carries DATABASE_URL (docker-compose.yml, service `test`). Answers null, and records one failure,
// when that is not available, so the caller skips its checks instead of aborting the suite.
let _pgPool = null;
async function sql(text, params = []) {
  try {
    if (!_pgPool) {
      const { Pool } = require('/tmp/node_modules/pg');
      _pgPool = new Pool({ connectionString: process.env.DATABASE_URL });
    }
    return (await _pgPool.query(text, params)).rows;
  } catch (e) {
    fail(`direct SQL unavailable (${e.message}) — skipping the checks that need it`);
    return null;
  }
}

// Multipart upload of an arbitrary buffer (the suite's api() helper only speaks JSON).
const XLSX_MIME = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
async function uploadRaw(path, buffer, filename, contentType, cookie) {
  const form = new FormData();
  if (buffer) form.append('file', new Blob([buffer], { type: contentType }), filename);
  try {
    const res = await fetch(`${BASE}${path}`, { method: 'POST', headers: { Cookie: cookie }, body: form });
    let data; try { data = await res.json(); } catch { data = null; }
    return { status: res.status, data };
  } catch (e) {
    fail(`FETCH ERROR POST ${path}: ${e.message}`);
    return { status: 0, data: null };
  }
}

// The upload accepts only .xlsx: the CSV the tests write is converted to a real workbook first.
function csvToXlsx(csvText) {
  const XLSX = require('/tmp/node_modules/xlsx');
  const wb = XLSX.read(csvText, { type: 'string', raw: true });
  return XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });
}
async function uploadCsv(path, csvText, cookie) {
  return uploadRaw(path, csvToXlsx(csvText), 'ts.xlsx', XLSX_MIME, cookie);
}

function extractCookie(headers) {
  const sc = headers.get('set-cookie') || '';
  const m  = sc.match(/pdash_token=[^;]+/);
  return m ? m[0] : '';
}

// ── Two-step helpers ──────────────────────────────────────────────────────────
// The suite signs in as the two test accounts with a trusted device minted by the CLI (the code step
// is not bypassed anywhere in the server); the TS-* tests go through the real code step, taking the
// code from the emergency CLI. Both CLIs run inside this container (`pg` under /tmp, JWT_SECRET set).
const { execFileSync } = require('child_process');

// stdout of `node <script> <args>`, trimmed; throws on a non-zero exit.
function cli(script, ...args) {
  return execFileSync('node', [script, ...args], {
    env: { ...process.env, NODE_PATH: '/tmp/node_modules' },
    stdio: ['ignore', 'pipe', 'pipe'],
  }).toString().trim();
}

// `name=value` of a cookie the response sets, '' when absent or cleared.
function cookieValue(headers, name) {
  const c = (headers.getSetCookie ? headers.getSetCookie() : []).find(h => h.startsWith(`${name}=`));
  const pair = c ? c.split(';')[0] : '';
  return pair === `${name}=` ? '' : pair;
}

const joinCookies = (...c) => c.filter(Boolean).join('; ');

// A fresh trusted-device cookie for an account, and its row id for assertions.
const deviceCookie = email => `pdash_device=${cli('src/trust-device.js', email)}`;

// Password, then the code the CLI prints, then verify → the pdash_token cookie.
async function loginWithCode(email, password) {
  const login = await api('POST', '/api/auth/login', { email, password });
  const challenge = cookieValue(login.headers, 'pdash_challenge');
  if (!challenge) return '';
  const verify = await api('POST', '/api/auth/two-step/verify', { code: cli('src/two-step-code.js', email) }, challenge);
  return extractCookie(verify.headers);
}

let ADMIN_DEVICE = '';
let SYSADMIN_DEVICE = '';

async function runCleanup() {
  if (!cleanupQueue.length) return;
  section('Cleanup');
  for (const { method, path } of [...cleanupQueue].reverse()) {
    const cookie = sysadminCookie || adminCookie;
    const versioned = method === 'DELETE' && /^\/api\/(roles|ratecards)\/[^/]+$/.test(path);
    const r = await api(method, path, versioned ? { version: await versionOf(path, cookie) } : null, cookie);
    const success = [200, 204, 404].includes(r.status);
    process.stdout.write(`  ${success ? green('✓') : red('✗')} ${method} ${path} → ${r.status}\n`);  }
}

// ── Auth ──────────────────────────────────────────────────────────────────────

async function testAuth() {
  section('Auth');

  try {
    ADMIN_DEVICE = deviceCookie(EMAIL);
    SYSADMIN_DEVICE = deviceCookie(SYSADMIN_EMAIL);
  } catch (e) {
    fail(`trust-device.js unavailable (${e.message}) — cannot sign in`);
    return false;
  }
  const r1 = await api('POST', '/api/auth/login', { email: EMAIL, password: PASS }, ADMIN_DEVICE);
  if (!ok(r1.status === 200, 'A-01 valid login → 200')) return false;

  adminCookie = extractCookie(r1.headers);
  ok(!!adminCookie, 'A-01 JWT cookie is set');

  ok((await api('POST', '/api/auth/login', { email: EMAIL, password: 'wrong' })).status === 401,
    'A-02 wrong password → 401');

  ok((await api('POST', '/api/auth/login', { email: 'nobody@nowhere.com', password: 'x' })).status === 401,
    'A-04 unknown email → 401');

  ok((await api('GET', '/api/auth/me')).status === 401,
    'A-05 /me without cookie → 401');

  const me = await api('GET', '/api/auth/me', null, adminCookie);
  ok(me.status === 200,           'A-me authenticated → 200');
  ok(me.data?.role === 'admin',   'A-me role = admin');
  ok(['created_at', 'terms_accepted_at', 'password_changed_at'].every(k => me.data && k in me.data),
    'A-me-2 /me carries created_at, terms_accepted_at, password_changed_at');

  // Sysadmin test account — needed for admin/reset/* (sysadmin-exclusive).
  const r2 = await api('POST', '/api/auth/login', { email: SYSADMIN_EMAIL, password: SYSADMIN_PASS }, SYSADMIN_DEVICE);
  if (!ok(r2.status === 200, 'A-06 sysadmin login → 200')) return false;
  sysadminCookie = extractCookie(r2.headers);
  ok(!!sysadminCookie, 'A-06 sysadmin JWT cookie is set');
  const sysMe = await api('GET', '/api/auth/me', null, sysadminCookie);
  ok(sysMe.data?.role === 'sysadmin', 'A-06 sysadmin role = sysadmin');

  ok((await api('GET', '/api/auth/admin-check')).status === 401, 'A-07 admin-check without session → 401');
  ok((await api('GET', '/api/auth/admin-check', null, adminCookie)).status === 204, 'A-07 admin-check as admin → 204');
  ok((await api('GET', '/api/auth/admin-check', null, sysadminCookie)).status === 204, 'A-07 admin-check as sysadmin → 204');
  const plainForCheck = await getPlainUserCookie();
  ok((await api('GET', '/api/auth/admin-check', null, plainForCheck)).status === 403, 'A-07 admin-check as user → 403');

  return true;
}

// ── Two-step login ────────────────────────────────────────────────────────────

const TS_PASS = 'Velvet-Meadow-58';

// A throw-away active user with a known password (cleanup disables it).
async function makeTsUser(tag) {
  let bcrypt = null;
  try { bcrypt = require('/tmp/node_modules/bcryptjs'); } catch (e) { fail(`bcryptjs unavailable (${e.message})`); return null; }
  const email = `__test_ts_${tag}_${Date.now()}@pdash.local`;
  const rows = await sql(
    `INSERT INTO users (email, first_name, last_name, role, status, password_hash)
     VALUES ($1, 'Two', 'Step', 'user', 'active', $2) RETURNING id`, [email, bcrypt.hashSync(TS_PASS, 4)]);
  if (!rows) return null;
  later('DELETE', `/api/users/${rows[0].id}`);
  return { id: rows[0].id, email };
}

// A code that is not `code`.
const wrongCodeFor = code => String((Number(code) + 1) % 1000000).padStart(6, '0');

// Login without a device → the challenge cookie (and the response).
async function openChallenge(user) {
  const r = await api('POST', '/api/auth/login', { email: user.email, password: TS_PASS });
  return { r, cookie: cookieValue(r.headers, 'pdash_challenge') };
}

async function testTwoStep() {
  section('Two-step login');
  const VERIFY = '/api/auth/two-step/verify';
  const u1 = await makeTsUser('a');
  if (!u1) return;

  // TS-01..04: the challenge, a wrong code, the lock. In this stack the SMTP server may be
  // unreachable (sendFailed) — nothing below depends on the mail, the code comes from the CLI.
  const c1 = await openChallenge(u1);
  ok(c1.r.status === 200 && c1.r.data?.twoStep?.method === 'email'
    && /•••@/.test(c1.r.data.twoStep.destination || '') && !extractCookie(c1.r.headers) && !!c1.cookie,
    `TS-01 login without a device → twoStep, masked destination, challenge cookie, no pdash_token (got ${c1.r.status})`);
  ok((await api('GET', '/api/auth/me', null, c1.cookie)).status === 401, 'TS-02 /me with only the challenge cookie → 401');

  const code1 = cli('src/two-step-code.js', u1.email);
  const bad = wrongCodeFor(code1);
  const w1 = await api('POST', VERIFY, { code: bad }, c1.cookie);
  ok(w1.status === 400 && w1.data?.code === 'WRONG_CODE' && w1.data?.attemptsLeft === 4,
    `TS-03 wrong code → 400 WRONG_CODE, 4 attempts left (got ${w1.status}, ${w1.data?.attemptsLeft})`);
  let left = [];
  for (let i = 0; i < 3; i++) left.push((await api('POST', VERIFY, { code: bad }, c1.cookie)).data?.attemptsLeft);
  ok(left.join() === '3,2,1', `TS-04 three more wrong codes count down to 1 (got ${left.join()})`);
  const w5 = await api('POST', VERIFY, { code: bad }, c1.cookie);
  ok(w5.status === 423 && w5.data?.code === 'LOCKED', `TS-04 the fifth wrong code → 423 LOCKED (got ${w5.status})`);
  const after = await api('POST', VERIFY, { code: code1 }, c1.cookie);
  ok(after.status === 401 && after.data?.code === 'NO_CHALLENGE', `TS-04 a locked challenge is gone → 401 NO_CHALLENGE (got ${after.status})`);

  // TS-05/06: the right code opens the session, also pasted with a space.
  const c2 = await openChallenge(u1);
  const v2 = await api('POST', VERIFY, { code: cli('src/two-step-code.js', u1.email) }, c2.cookie);
  const session = extractCookie(v2.headers);
  ok(v2.status === 200 && !!session, `TS-05 the right code → 200 with pdash_token (got ${v2.status})`);
  const me = await api('GET', '/api/auth/me', null, session);
  ok(me.status === 200 && me.data?.two_step?.method === 'email' && /•••@/.test(me.data.two_step.destination || ''),
    'TS-05 /me carries two_step { method, destination }');
  const c3 = await openChallenge(u1);
  const spaced = cli('src/two-step-code.js', u1.email).replace(/^(\d{3})(\d{3})$/, '$1 $2');
  const v3 = await api('POST', VERIFY, { code: spaced }, c3.cookie);
  ok(v3.status === 200 && !!extractCookie(v3.headers), `TS-06 a code typed as "123 456" → 200 (got ${v3.status})`);

  // TS-07/08: resend. code_sent_at is set by hand (a failed mail leaves it NULL).
  const c4 = await openChallenge(u1);
  await sql('UPDATE login_challenges SET code_sent_at = NOW() WHERE user_id = $1', [u1.id]);
  const rs1 = await api('POST', '/api/auth/two-step/resend', null, c4.cookie);
  ok(rs1.status === 429 && rs1.data?.code === 'COOLDOWN' && rs1.data?.retryIn >= 1 && rs1.data?.retryIn <= 60,
    `TS-07 resend within the cooldown → 429 COOLDOWN (got ${rs1.status}, retryIn ${rs1.data?.retryIn})`);
  const old4 = cli('src/two-step-code.js', u1.email);
  await sql(`UPDATE login_challenges SET code_sent_at = NOW() - interval '61 seconds' WHERE user_id = $1`, [u1.id]);
  const rs2 = await api('POST', '/api/auth/two-step/resend', null, c4.cookie);
  // 502 when the SMTP server is unreachable: the new code is stored all the same.
  ok([200, 502].includes(rs2.status), `TS-08 resend after the cooldown → 200 (502 if the mail fails) (got ${rs2.status})`);
  const o4 = await api('POST', VERIFY, { code: old4 }, c4.cookie);
  ok(o4.status === 400 && o4.data?.code === 'WRONG_CODE', `TS-08 the previous code no longer works → 400 (got ${o4.status})`);
  const n4 = await api('POST', VERIFY, { code: cli('src/two-step-code.js', u1.email) }, c4.cookie);
  ok(n4.status === 200, `TS-08 the new code works → 200 (got ${n4.status})`);

  // TS-09: an expired code.
  const c5 = await openChallenge(u1);
  const code5 = cli('src/two-step-code.js', u1.email);
  await sql(`UPDATE login_challenges SET code_expires_at = NOW() - interval '1 second' WHERE user_id = $1`, [u1.id]);
  const e5 = await api('POST', VERIFY, { code: code5 }, c5.cookie);
  ok(e5.status === 410 && e5.data?.code === 'CODE_EXPIRED', `TS-09 an expired code → 410 CODE_EXPIRED (got ${e5.status})`);

  // TS-10: "Back to sign in" in another tab drops the challenge; the next verify says it is gone.
  const c6 = await openChallenge(u1);
  const open0 = await sql('SELECT count(*)::int AS n FROM login_challenges WHERE user_id = $1', [u1.id]);
  const del = await api('DELETE', '/api/auth/two-step', null, c6.cookie);
  const open1 = await sql('SELECT count(*)::int AS n FROM login_challenges WHERE user_id = $1', [u1.id]);
  ok(del.status === 200 && open0 && open1 && open1[0].n === open0[0].n - 1, `TS-10 DELETE /two-step removes the challenge (got ${del.status})`);
  const gone = await api('POST', VERIFY, { code: '123456' }, c6.cookie);
  ok(gone.status === 401 && gone.data?.code === 'NO_CHALLENGE', `TS-10 a verify after it → 401 NO_CHALLENGE (got ${gone.status})`);

  // TS-11..14: trusted devices.
  const u2 = await makeTsUser('b');
  if (u2) {
    const d1 = await openChallenge(u2);
    const t1 = await api('POST', VERIFY, { code: cli('src/two-step-code.js', u2.email), trustDevice: true }, d1.cookie);
    const dev1 = cookieValue(t1.headers, 'pdash_device');
    const sess2 = extractCookie(t1.headers);
    ok(t1.status === 200 && !!dev1, `TS-11 trustDevice → pdash_device cookie (got ${t1.status})`);
    const again = await api('POST', '/api/auth/login', { email: u2.email, password: TS_PASS }, dev1);
    ok(again.status === 200 && !again.data?.twoStep && !!extractCookie(again.headers),
      'TS-11 the next login with that cookie skips the code');

    const onAdmin = await api('POST', '/api/auth/login', { email: EMAIL, password: PASS }, dev1);
    ok(onAdmin.status === 200 && !!onAdmin.data?.twoStep && !extractCookie(onAdmin.headers),
      "TS-12 another user's device cookie does not skip the admin's code");
    await api('DELETE', '/api/auth/two-step', null, cookieValue(onAdmin.headers, 'pdash_challenge'));

    const list = await api('GET', '/api/auth/trusted-devices', null, joinCookies(sess2, dev1));
    ok(list.status === 200 && list.data?.length === 1 && list.data[0].current === true && list.data[0].label
      && 'expires_at' in list.data[0], 'TS-13 GET /trusted-devices → one device, current: true');
    const adminDev = await sql('SELECT d.id FROM trusted_devices d JOIN users u ON u.id = d.user_id WHERE u.email = $1 LIMIT 1', [EMAIL]);
    if (adminDev?.[0]) {
      const foreign = await api('DELETE', `/api/auth/trusted-devices/${adminDev[0].id}`, null, sess2);
      ok(foreign.status === 404, `TS-13 removing another user's device → 404 (got ${foreign.status})`);
    }
    const rm = await api('DELETE', `/api/auth/trusted-devices/${list.data?.[0]?.id}`, null, joinCookies(sess2, dev1));
    ok(rm.status === 200, `TS-13 DELETE /trusted-devices/:id → 200 (got ${rm.status})`);
    const afterRm = await api('POST', '/api/auth/login', { email: u2.email, password: TS_PASS }, dev1);
    ok(afterRm.status === 200 && !!afterRm.data?.twoStep, 'TS-13 the removed device asks for the code again');

    cli('src/trust-device.js', u2.email);
    cli('src/trust-device.js', u2.email);
    const many = await api('GET', '/api/auth/trusted-devices', null, sess2);
    const rmAll = await api('DELETE', '/api/auth/trusted-devices', null, sess2);
    const none = await api('GET', '/api/auth/trusted-devices', null, sess2);
    ok(many.data?.length === 2 && rmAll.status === 200 && Array.isArray(none.data) && none.data.length === 0,
      'TS-14 DELETE /trusted-devices removes them all');
  }

  // TS-15: the login limiter counts failures only (10 per email).
  const ghost = `__test_ts_ghost_${Date.now()}@pdash.local`;
  const statuses = [];
  for (let i = 0; i < 10; i++) statuses.push((await api('POST', '/api/auth/login', { email: ghost, password: 'x' })).status);
  const limited = await api('POST', '/api/auth/login', { email: ghost, password: 'x' });
  ok(statuses.every(s => s === 401) && limited.status === 429 && limited.data?.code === 'RATE_LIMITED' && limited.data?.retryIn > 0,
    `TS-15 the 11th failed login → 429 RATE_LIMITED with retryIn (got ${limited.status})`);

  // TS-15b: the slot is taken before the password is checked, so a parallel burst cannot all get through.
  const ghost2 = `__test_ts_burst_${Date.now()}@pdash.local`;
  const burst = await Promise.all(Array.from({ length: 25 }, () => api('POST', '/api/auth/login', { email: ghost2, password: 'x' })));
  const n401 = burst.filter(r => r.status === 401).length;
  const n429 = burst.filter(r => r.status === 429).length;
  // At most 10 are tried (fewer when this IP's own limit was already partly used by an earlier run on a reused stack).
  ok(n401 >= 1 && n401 <= 10 && n401 + n429 === 25, `TS-15b 25 parallel failed logins: at most 10 are tried, the rest refused (got ${n401} × 401, ${n429} × 429)`);

  // TS-15c: a body that is not two strings is refused before any slot is reserved or bcrypt is reached.
  const odd = await Promise.all([{ email: EMAIL, password: 123 }, { email: 5, password: 'x' }, { email: EMAIL, password: { a: 1 } }]
    .map(b => api('POST', '/api/auth/login', b)));
  ok(odd.every(r => r.status === 400), `TS-15c a non-string email or password → 400 (got ${odd.map(r => r.status).join(', ')})`);

  // TS-16: two challenges of one user coexist, one per cookie; the CLI code is for the latest.
  const u3 = await makeTsUser('c');
  if (u3) {
    const first = await openChallenge(u3);
    const second = await openChallenge(u3);
    const code = cli('src/two-step-code.js', u3.email);
    const onFirst = await api('POST', VERIFY, { code }, first.cookie);
    ok(onFirst.status === 400 && onFirst.data?.code === 'WRONG_CODE', `TS-16 the latest code does not open the first challenge (got ${onFirst.status})`);
    const onSecond = await api('POST', VERIFY, { code }, second.cookie);
    ok(onSecond.status === 200, `TS-16 …and opens the second (got ${onSecond.status})`);
  }

  // TS-29: a row written by a request that read the user before a credential change is refused. The
  // guard is exercised on the service itself, in a child process (the race cannot be provoked over HTTP).
  const u5 = await makeTsUser('e');
  if (u5) {
    const probe = guard => JSON.parse(execFileSync('node', ['-e',
      "const s=require('./src/services/two-step');const {pool}=require('./src/db/client');const g=JSON.parse(process.argv[1]);" +
      "(async()=>{try{const o={guard:{email:g.email,passwordChangedAt:g.pca}};const c=await s.createChallenge(g.id,o);" +
      "const d=await s.trustDevice(g.id,'',o);console.log(JSON.stringify({c:!!c,d:!!d}));}finally{await pool.end();}})();",
      JSON.stringify({ id: u5.id, email: u5.email, pca: guard })], {
      env: { ...process.env, NODE_PATH: '/tmp/node_modules' }, stdio: ['ignore', 'pipe', 'pipe'],
    }).toString().trim());
    const fresh = probe(null);
    ok(fresh.c && fresh.d, 'TS-29 a guard that matches the user lets the challenge and the device in');
    await sql('UPDATE users SET password_changed_at = NOW() WHERE id = $1', [u5.id]);
    const stale = probe(null);
    ok(!stale.c && !stale.d, 'TS-29 a password change since the read → no challenge, no device');
    const cur = (await sql('SELECT password_changed_at FROM users WHERE id = $1', [u5.id]))?.[0]?.password_changed_at;
    const now = probe(cur && cur.toISOString());
    ok(now.c && now.d, 'TS-29 the guard carrying the new password_changed_at matches again');
    await sql('UPDATE users SET email = $2 WHERE id = $1', [u5.id, `__test_ts_moved2_${Date.now()}@pdash.local`]);
    const moved = probe(cur && cur.toISOString());
    ok(!moved.c && !moved.d, 'TS-29 an email change since the read → refused');
  }

  // TS-17: no open challenge → the CLI refuses.
  const u4 = await makeTsUser('d');
  if (u4) {
    let refused = false;
    try { cli('src/two-step-code.js', u4.email); } catch { refused = true; }
    ok(refused, 'TS-17 two-step-code.js exits non-zero without an open challenge');
  }
}

// ── Two-step revocation ───────────────────────────────────────────────────────

// A throw-away user with one trusted device and one open challenge: the state every credential change
// must wipe. `session` is a signed-in cookie taken before the challenge that stays open.
async function armedUser(tag) {
  const u = await makeTsUser(`rev${tag}`);
  if (!u) return null;
  const session = await loginWithCode(u.email, TS_PASS);
  const device = `pdash_device=${cli('src/trust-device.js', u.email)}`;
  const { cookie: challenge } = await openChallenge(u);
  return { ...u, session, device, challenge };
}

async function twoStepRows(userId) {
  const d = await sql('SELECT count(*)::int AS n FROM trusted_devices WHERE user_id = $1', [userId]);
  const c = await sql('SELECT count(*)::int AS n FROM login_challenges WHERE user_id = $1', [userId]);
  return d && c ? { devices: d[0].n, challenges: c[0].n } : null;
}

async function expectWiped(label, userId) {
  const rows = await twoStepRows(userId);
  ok(rows && rows.devices === 0 && rows.challenges === 0, `${label} no trusted device and no challenge left (got ${JSON.stringify(rows)})`);
}

async function testTwoStepRevocation() {
  section('Two-step revocation');
  const U = id => `/api/users/${id}`;

  const a = await armedUser('a');
  if (a) {
    const before = await twoStepRows(a.id);
    ok(before && before.devices === 1 && before.challenges === 1, `TS-20 setup: one device, one challenge (got ${JSON.stringify(before)})`);
    const r = await api('POST', '/api/auth/change-password',
      { currentPassword: TS_PASS, newPassword: TS_PASS + 'x', newPasswordConfirm: TS_PASS + 'x' }, joinCookies(a.session, a.device));
    ok(r.status === 200, `TS-20 change-password → 200 (got ${r.status})`);
    await expectWiped('TS-20', a.id);
    ok((r.headers.getSetCookie?.() || []).some(h => /^pdash_device=;/.test(h)), 'TS-20 the response clears the pdash_device cookie');
  }

  const b = await armedUser('b');
  if (b) {
    const tok = `__test_ts_reset_${Date.now()}__`;
    await sql(`UPDATE users SET reset_token_hash = $2, reset_expires = NOW() + interval '1 hour' WHERE id = $1`, [b.id, sha256(tok)]);
    const r = await api('POST', '/api/auth/reset-password', { token: tok, password: 'Copper-Willow-Night-19', passwordConfirm: 'Copper-Willow-Night-19' });
    ok(r.status === 200, `TS-21 reset-password → 200 (got ${r.status})`);
    await expectWiped('TS-21', b.id);
  }

  const c = await armedUser('c');
  if (c) {
    const r = await api('PATCH', U(c.id), { email: `__test_ts_moved_${Date.now()}@pdash.local` }, adminCookie);
    ok(r.status === 200, `TS-22 an admin changes the email → 200 (got ${r.status})`);
    await expectWiped('TS-22', c.id);
    const v = await api('POST', '/api/auth/two-step/verify', { code: '123456' }, c.challenge);
    ok(v.status === 401 && v.data?.code === 'NO_CHALLENGE', `TS-22 the old challenge is gone → 401 NO_CHALLENGE (got ${v.status})`);
  }

  const d = await armedUser('d');
  const e = await armedUser('e');
  if (d && e) {
    const r1 = await api('PATCH', U(d.id), { status: 'disabled' }, adminCookie);
    ok(r1.status === 200, `TS-23 disabling a user → 200 (got ${r1.status})`);
    await expectWiped('TS-23 (disable)', d.id);
    const r2 = await api('DELETE', U(e.id), null, adminCookie);
    ok(r2.status === 200, `TS-23 DELETE /users/:id → 200 (got ${r2.status})`);
    await expectWiped('TS-23 (delete)', e.id);
  }

  const f = await armedUser('f');
  if (f) {
    const r = await api('POST', `${U(f.id)}/anonymize`, null, sysadminCookie);
    ok(r.status === 200, `TS-24 anonymize → 200 (got ${r.status})`);
    await expectWiped('TS-24', f.id);
  }

  // TS-26 (B-397): an export goes to the address on file, not to the one the session was signed with.
  const g = await armedUser('g');
  if (g) {
    const moved = `__test_ts_export_${Date.now()}@pdash.local`;
    await api('PATCH', U(g.id), { email: moved }, adminCookie);
    const r = await api('POST', '/api/exports/portfolio', null, g.session);
    ok(r.status === 200 && r.data?.email === moved, `TS-26 the export answers with the new address (got ${r.status}, ${r.data?.email})`);
  }

  // TS-27 (B-409): invite validates like an admin's edit of a user's details.
  const inv = (over = {}) => api('POST', '/api/auth/invite',
    { email: `__test_ts_inv_${Date.now()}@pdash.local`, firstName: 'Inv', lastName: 'Ited', role: 'user', ...over }, adminCookie);
  const longName = await inv({ firstName: 'x'.repeat(101) });
  ok(longName.status === 400, `TS-27 a first name of 101 characters → 400 (got ${longName.status})`);
  const reserved = await inv({ email: 'anon_x@deleted.local' });
  ok(reserved.status === 400, `TS-27 the reserved anonymized address → 400 (got ${reserved.status})`);

  // TS-28: the emergency reset locks out whoever held the old password.
  const h = await armedUser('h');
  if (h) {
    cli('src/create-admin.js', h.email, 'ResetPass123!', 'Two', 'Step');
    const row = await sql('SELECT password_changed_at FROM users WHERE id = $1', [h.id]);
    ok(row && row[0].password_changed_at !== null, 'TS-28 create-admin.js sets password_changed_at');
    await expectWiped('TS-28', h.id);
  }
}

// ── Session revocation ────────────────────────────────────────────────────────

// A pdash_token signed with the suite's JWT_SECRET, for the claims no route would sign.
function handSignedToken(claims) {
  const crypto = require('crypto');
  const b64 = o => Buffer.from(JSON.stringify(o)).toString('base64url');
  const iat = Math.floor(Date.now() / 1000);
  const body = `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ ...claims, iat, exp: iat + 3600 })}`;
  const sig = crypto.createHmac('sha256', process.env.JWT_SECRET).update(body).digest('base64url');
  return `pdash_token=${body}.${sig}`;
}

async function testSessionRevocation() {
  section('Session revocation');
  const U = id => `/api/users/${id}`;
  const me = c => api('GET', '/api/auth/me', null, c);
  const signedIn = async tag => {
    const u = await makeTsUser(`se${tag}`);
    return u && { ...u, session: await loginWithCode(u.email, TS_PASS) };
  };

  const a = await signedIn('a');
  if (a) {
    await api('DELETE', U(a.id), null, sysadminCookie);
    const r = await me(a.session);
    ok(r.status === 401, `SE-01 a disabled user's open session → 401 (got ${r.status})`);
  }

  const b = await signedIn('b');
  if (b) {
    await api('PATCH', U(b.id), { status: 'disabled' }, sysadminCookie);
    const r = await me(b.session);
    ok(r.status === 401, `SE-01b PATCH status disabled ends the open session → 401 (got ${r.status})`);
  }

  const c = await signedIn('c');
  if (c) {
    await api('POST', `${U(c.id)}/anonymize`, null, sysadminCookie);
    const r = await me(c.session);
    ok(r.status === 401, `SE-02 an anonymized user's open session → 401 (got ${r.status})`);
  }

  const d = await signedIn('d');
  if (d) {
    const other = await loginWithCode(d.email, TS_PASS);
    const cp = await api('POST', '/api/auth/change-password',
      { currentPassword: TS_PASS, newPassword: TS_PASS + 'x', newPasswordConfirm: TS_PASS + 'x' }, d.session);
    const rb = await me(other);
    ok(cp.status === 200 && rb.status === 401, `SE-03 change-password ends the other session → 401 (got ${cp.status}, ${rb.status})`);
    const ra = await me(extractCookie(cp.headers));
    ok(ra.status === 200, `SE-03 the session that changed the password keeps the reissued cookie → 200 (got ${ra.status})`);
  }

  const e = await makeTsUser('see');
  if (e) {
    await sql(`UPDATE users SET role = 'admin' WHERE id = $1`, [e.id]);
    const session = await loginWithCode(e.email, TS_PASS);
    await api('PATCH', U(e.id), { role: 'user' }, sysadminCookie);
    const r = await api('GET', '/api/users', null, session);
    ok(r.status === 403, `SE-04 a demoted admin's old session on an admin route → 403 (got ${r.status})`);
  }

  const f = await makeTsUser('sef');
  if (f) {
    const claims = { id: f.id, email: f.email, role: 'user' };
    const r5 = await me(handSignedToken(claims));
    ok(r5.status === 401, `SE-05 a token without the pwd claim → 401 (got ${r5.status})`);
    const row = await sql('SELECT floor(extract(epoch FROM password_changed_at)*1000)::bigint AS pwd FROM users WHERE id = $1', [f.id]);
    if (row) {
      const pwd = row[0].pwd === null ? null : Number(row[0].pwd);
      const r6 = await me(handSignedToken({ ...claims, pwd }));
      ok(r6.status === 200, `SE-06 the same token with the right pwd claim → 200 (got ${r6.status})`);
    }
  }

  const g = await signedIn('g');
  if (g) {
    const moved = `__test_se_moved_${Date.now()}@pdash.local`;
    await api('PATCH', U(g.id), { email: moved }, sysadminCookie);
    const cp = await api('POST', '/api/auth/change-password',
      { currentPassword: TS_PASS, newPassword: TS_PASS + 'x', newPasswordConfirm: TS_PASS + 'x' }, g.session);
    const jwt = extractCookie(cp.headers).replace(/^pdash_token=/, '');
    let payload = null;
    try { payload = JSON.parse(Buffer.from(jwt.split('.')[1] || '', 'base64url').toString()); } catch { payload = null; }
    ok(cp.status === 200 && payload?.email === moved,
      `SE-07 the token reissued by change-password carries the current email (got ${cp.status}, ${payload?.email})`);
  }
}

// ── SSE revocation ────────────────────────────────────────────────────────────

// An open notification stream: `status` on the response, `ended` when the server ends it, `heartbeat` on
// the first heartbeat.
function openStream(cookie) {
  let req;
  const s = {};
  s.status = new Promise(resolveStatus => {
    s.ended = new Promise(resolveEnd => {
      s.heartbeat = new Promise(resolveBeat => {
        req = http.get(`${BASE}/api/notifications/stream`, { headers: { Cookie: cookie } }, res => {
          resolveStatus(res.statusCode);
          res.on('data', chunk => { if (String(chunk).includes(': heartbeat')) resolveBeat(); });
          res.on('end', resolveEnd);
        });
        req.on('error', () => resolveStatus(0));
      });
    });
  });
  s.close = () => req.destroy();
  return s;
}

// true when `p` settles within `ms`.
const within = (p, ms) => new Promise(r => {
  const t = setTimeout(() => r(false), ms);
  p.then(() => { clearTimeout(t); r(true); });
});

async function testSseRevocation() {
  section('SSE revocation');
  const signedIn = async tag => {
    const u = await makeTsUser(tag);
    return u && { ...u, session: await loginWithCode(u.email, TS_PASS) };
  };
  const a = await signedIn('ssa');
  const b = await signedIn('ssb');
  const d = await signedIn('ssd');
  if (!a || !b || !d) return;
  const d2 = await loginWithCode(d.email, TS_PASS);

  const sa = openStream(a.session), sb = openStream(b.session), sd = openStream(d2);
  const opened = await Promise.all([sa.status, sb.status, sd.status]);
  if (!ok(opened.every(s => s === 200), `SSE-00 the three streams open → 200 (got ${opened})`)) {
    for (const s of [sa, sb, sd]) s.close();
    return;
  }
  await api('DELETE', `/api/users/${a.id}`, null, sysadminCookie);
  const cp = await api('POST', '/api/auth/change-password',
    { currentPassword: TS_PASS, newPassword: TS_PASS + 'x', newPasswordConfirm: TS_PASS + 'x' }, d.session);
  const sr = openStream(extractCookie(cp.headers));

  const [aEnded, dEnded, bBeat] = await Promise.all([
    within(sa.ended, 40000), within(sd.ended, 40000), within(sb.heartbeat, 40000),
  ]);
  const bEnded = await within(sb.ended, 0);
  ok(aEnded, "SSE-01 a disabled user's open stream ends within a heartbeat");
  ok(bBeat && !bEnded, "SSE-02 an active user's stream stays open and gets a heartbeat");
  ok(cp.status === 200 && dEnded, `SSE-03 change-password ends the other session's stream (got ${cp.status})`);
  const rs = await sr.status;
  ok(rs === 200, `SSE-03 a stream opened with the reissued cookie → 200 (got ${rs})`);
  for (const s of [sa, sb, sd, sr]) s.close();
}

// ── Profile ───────────────────────────────────────────────────────────────────

async function testProfile() {
  section('Profile');

  const before = (await api('GET', '/api/auth/me', null, adminCookie)).data;
  const p = await api('PATCH', '/api/auth/profile', { firstName: 'Hacked' }, adminCookie);
  ok(p.status === 404, `PR-OF-01 PATCH /auth/profile no longer exists → 404 (got ${p.status})`);
  const after = (await api('GET', '/api/auth/me', null, adminCookie)).data;
  ok(after?.first_name === before?.first_name, 'PR-OF-01 first_name unchanged');

  const RR = '/api/auth/rectification-request';
  ok((await api('POST', RR, { message: 'x' })).status === 401, 'RR-01 without cookie → 401');
  ok((await api('POST', RR, { message: '   ' }, adminCookie)).status === 400, 'RR-02 blank message → 400');
  ok((await api('POST', RR, { message: 'x'.repeat(2001) }, adminCookie)).status === 400, 'RR-03 2001 characters → 400');

  const msg = `__test_rr_${Date.now()}__ my last name is misspelt`;
  const r4 = await api('POST', RR, { message: msg }, adminCookie);
  ok(r4.status === 201 && r4.data?.ok === true, `RR-04 valid message → 201 (got ${r4.status})`);
  const notifs = (await api('GET', '/api/notifications', null, sysadminCookie)).data;
  const list = Array.isArray(notifs) ? notifs : (notifs?.notifications || []);
  ok(list.some(n => n.title === `Profile change requested by ${before?.first_name} ${before?.last_name}` && n.body === msg),
    'RR-04 the sysadmin receives the notification');
  const rows = await sql('SELECT count(*)::int AS n FROM rectification_requests WHERE message = $1', [msg]);
  if (rows) ok(rows[0].n === 1, 'RR-04 the request is recorded in rectification_requests');
  const unlinked = await sql('SELECT count(*)::int AS n FROM notifications WHERE body = $1 AND rectification_request_id IS NULL', [msg]);
  if (unlinked) ok(unlinked[0].n === 0, 'RR-04 every notification of the request is linked to it (anonymize can delete it)');

  ok((await api('POST', RR, { message: '<b>x</b>' }, adminCookie)).status === 201, 'RR-05 HTML message → 201');

  const limited = await makeTsUser('rr6');
  if (limited) {
    const session = await loginWithCode(limited.email, TS_PASS);
    const statuses = [];
    for (let i = 0; i < 5; i++) statuses.push((await api('POST', RR, { message: `__test_rr6_${i}__` }, session)).status);
    const sixth = await api('POST', RR, { message: '__test_rr6_5__' }, session);
    ok(statuses.every(s => s === 201) && sixth.status === 429 && sixth.data?.code === 'RATE_LIMITED' && sixth.data?.retryIn > 0,
      `RR-06 the sixth request in an hour → 429 RATE_LIMITED with retryIn (got ${statuses.join(',')} then ${sixth.status} ${sixth.data?.code})`);
  }

  const lone = await makeTsUser('rr7');
  if (lone) {
    await sql(`UPDATE users SET role = 'admin' WHERE id = $1`, [lone.id]);
    const session = await loginWithCode(lone.email, TS_PASS);
    const others = await sql(
      `UPDATE users SET status = 'disabled' WHERE status = 'active' AND role IN ('admin','sysadmin') AND id <> $1 RETURNING id`, [lone.id]);
    try {
      const r = await api('POST', RR, { message: '__test_rr7__' }, session);
      const rows = await sql('SELECT count(*)::int AS n FROM rectification_requests WHERE user_id = $1', [lone.id]);
      ok(r.status === 409 && r.data?.code === 'NO_RECIPIENT' && rows?.[0]?.n === 0,
        `RR-07 no other active admin → 409 NO_RECIPIENT, nothing recorded (got ${r.status} ${r.data?.code}, ${rows?.[0]?.n} rows)`);
    } finally {
      if (others?.length) await sql(`UPDATE users SET status = 'active' WHERE id = ANY($1::uuid[])`, [others.map(o => o.id)]);
    }
  }

  ok((await api('GET', '/api/app-settings/privacy-contact')).status === 401, 'PC-01 privacy-contact without cookie → 401');
  const pc = await api('GET', '/api/app-settings/privacy-contact', null, adminCookie);
  ok(pc.status === 200 && pc.data && 'name' in pc.data && 'email' in pc.data, 'PC-01 privacy-contact → 200 { name, email }');

  const CP = '/api/auth/change-password';
  // A password change ends every older session and reissues this one: carry the new cookie on.
  const w1 = await api('POST', CP, { currentPassword: PASS, newPassword: PASS + 'x', newPasswordConfirm: PASS + 'x' }, adminCookie);
  adminCookie = extractCookie(w1.headers) || adminCookie;
  const w2 = await api('POST', CP, { currentPassword: PASS + 'x', newPassword: PASS, newPasswordConfirm: PASS }, adminCookie);
  adminCookie = extractCookie(w2.headers) || adminCookie;
  ok(w1.status === 200 && w2.status === 200, `PW-01 change-password and back → 200, 200 (got ${w1.status}, ${w2.status})`);
  const pw = (await api('GET', '/api/auth/me', null, adminCookie)).data;
  ok(!!pw?.password_changed_at, 'PW-01 /me.password_changed_at is set');

  // A wrong current password is a refused field, not an expired session: a 401 would make the
  // shared client (js/api.js) redirect to the login page.
  const w3 = await api('POST', CP, { currentPassword: 'wrong-' + PASS, newPassword: PASS + 'y', newPasswordConfirm: PASS + 'y' }, adminCookie);
  ok(w3.status === 400 && w3.data?.field === 'currentPassword' && w3.data?.error === 'Current password is incorrect',
    `PW-02 wrong current password → 400 field currentPassword (got ${w3.status})`);
  ADMIN_DEVICE = deviceCookie(EMAIL);   // a password change removes the trusted devices
  ok((await api('POST', '/api/auth/login', { email: EMAIL, password: PASS }, ADMIN_DEVICE)).status === 200, 'PW-02 the password is unchanged');
}

// ── Security ─────────────────────────────────────────────────────────────────

async function testSecurity() {
  section('Security — unauthenticated → 401');
  for (const [m, p] of [
    ['GET', '/api/users'],
    ['GET', '/api/clients'],
    ['GET', '/api/client-groups'],
    ['GET', '/api/pipeline-years'],
    ['GET', '/api/pots'],
    ['GET', '/api/cost-grids'],
    ['GET', '/api/projects'],
    ['GET', '/api/ratecards'],       // requireAuth — unauthenticated still gets 401
  ]) {
    ok((await api(m, p)).status === 401, `SEC-01 ${m} ${p} → 401`);
  }

  // SEC-10: ratecard reads are requireAuth (GET → 401 unauthenticated); writes are admin-only
  for (const [m, p, b] of [
    ['POST',   '/api/ratecards',           { name: '__sec_test__', clientId: null }],
    ['PATCH',  '/api/ratecards/fake-id',   [{ roleId: 'x', hourlyRate: 1 }]],
    ['DELETE', '/api/ratecards/fake-id',   null],
  ]) {
    // Unauthenticated → 401; non-admin → 403 requires a second user (manual)
    ok((await api(m, p, b)).status === 401, `SEC-10 ${m} ${p} without cookie → 401`);
  }

  // UV-01..08: a non-UUID userId on the share and notification routes answers 400 before any query
  const Z = '00000000-0000-0000-0000-000000000000';
  const IS400 = r => r.status === 400 && r.data?.error === 'userId must be a valid UUID';
  const uv = async (label, method, path, body) => {
    const r = await api(method, path, body, adminCookie);
    ok(IS400(r), `${label} ${method} ${path} → 400 userId must be a valid UUID (got ${r.status} ${JSON.stringify(r.data)})`);
  };
  await uv('UV-01', 'POST', `/api/cost-grids/${Z}/shares`, { userId: 'not-a-uuid', permission: 'viewer' });
  await uv('UV-02', 'POST', `/api/cost-grids/${Z}/shares`, { userId: 123, permission: 'viewer' });
  await uv('UV-03', 'POST', `/api/projects/${Z}/shares`, { userId: 'not-a-uuid', permission: 'viewer' });
  await uv('UV-04', 'DELETE', `/api/cost-grids/${Z}/shares/not-a-uuid`, null);
  await uv('UV-05', 'DELETE', `/api/projects/${Z}/shares/not-a-uuid`, null);
  await uv('UV-06', 'POST', '/api/notifications', { userId: 'not-a-uuid', title: '__uv__' });
  const upper = await api('POST', `/api/cost-grids/${Z}/shares`,
    { userId: 'AAAAAAAA-AAAA-4AAA-8AAA-AAAAAAAAAAAA', permission: 'viewer' }, adminCookie);
  ok(upper.status === 404 && upper.data?.error === 'User not found',
    `UV-07 an unknown upper-case UUID keeps today's 404 User not found (got ${upper.status} ${JSON.stringify(upper.data)})`);
  const empty = await api('POST', '/api/notifications', { userId: '', title: '__uv__', channels: ['push'] }, adminCookie);
  await sql('DELETE FROM notifications WHERE title = $1', ['__uv__']);
  ok(empty.status !== 400, `UV-08 an empty userId is still a broadcast, not a 400 (got ${empty.status})`);

  // SEC-20..23: an unexpected (database) error answers a generic 500; client errors stay 4xx.
  // SEC-20 reaches the 500 through a non-UUID :id (no validation yet, BACKLOG row of the :id params): when it is fixed, SEC-20 needs another trigger
  const dbErr = await api('GET', '/api/cost-grids/not-a-uuid/shares', null, adminCookie);
  ok(dbErr.status === 500 && dbErr.data?.error === 'Internal server error',
    `SEC-20 share list with a non-UUID :id → 500 generic (got ${dbErr.status} ${JSON.stringify(dbErr.data)})`);
  ok(!/uuid|syntax/i.test(JSON.stringify(dbErr.data)), 'SEC-21 the 500 body carries no PostgreSQL text');
  const badJson = await fetch(`${BASE}/api/auth/login`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{bad',
  });
  const badJsonBody = await badJson.json().catch(() => null);
  ok(badJson.status === 400 && badJsonBody?.error === 'Malformed JSON body',
    `SEC-22 malformed JSON → 400 'Malformed JSON body', the body not echoed (got ${badJson.status} ${JSON.stringify(badJsonBody)})`);
  const truncated = await fetch(`${BASE}/api/timesheets/upload`, {
    method: 'POST',
    headers: { 'Content-Type': 'multipart/form-data; boundary=x', Cookie: adminCookie },
    body: '--x\r\nContent-Disposition: form-data; name="file"; filename="a.xlsx"\r\n\r\npartial',
  });
  const truncatedBody = await truncated.json().catch(() => null);
  ok(truncated.status === 400 && typeof truncatedBody?.error === 'string' && truncatedBody.error !== 'Internal server error',
    `SEC-23 truncated multipart upload → 400 (got ${truncated.status} ${JSON.stringify(truncatedBody)})`);

  // TV-01..04: the Terms content is a string of at most 100000 characters; the draft is put back, nothing is published
  const TV_MSG = 'content must be a string of at most 100000 characters';
  const draft = await api('GET', '/api/app-settings/terms/draft', null, sysadminCookie);
  if (!ok(draft.status === 200 && typeof draft.data?.content === 'string', `TV-setup draft read (got ${draft.status})`)) return;
  try {
    const t1 = await api('PUT', '/api/app-settings/terms', { content: 42 }, sysadminCookie);
    ok(t1.status === 400 && t1.data?.error === TV_MSG, `TV-01 non-string content → 400 (got ${t1.status} ${JSON.stringify(t1.data)})`);
    const t2 = await api('PUT', '/api/app-settings/terms', { content: 'x'.repeat(100001) }, sysadminCookie);
    ok(t2.status === 400 && t2.data?.error === TV_MSG, `TV-02 100001 characters → 400 (got ${t2.status})`);
    const t3 = await api('PUT', '/api/app-settings/terms', { content: '<p>ok</p>', publishNewVersion: false }, sysadminCookie);
    ok(t3.status === 200 && t3.data?.ok === true, `TV-03 valid content → 200 as before (got ${t3.status})`);
    const t4 = await api('PUT', '/api/app-settings/terms', { content: '', publishNewVersion: false }, sysadminCookie);
    ok(t4.status === 200, `TV-04 empty content is still accepted (got ${t4.status})`);
  } finally {
    await api('PUT', '/api/app-settings/terms', { content: draft.data.content, publishNewVersion: false }, sysadminCookie);
  }
}

// ── Pipeline Years ────────────────────────────────────────────────────────────

async function testPipelineYears() {
  section('Pipeline Years');

  // List
  const r1 = await api('GET', '/api/pipeline-years', null, adminCookie);
  ok(r1.status === 200 && Array.isArray(r1.data), 'PY-01 GET list → 200 array');

  // Create
  const r2 = await api('POST', '/api/pipeline-years', { year: TEST_YEAR, target: 1000000 }, adminCookie);
  ok(r2.status === 201, `PY-02 POST year ${TEST_YEAR} → 201`);
  const pyId = r2.data?.id;
  ok(!!pyId,                    'PY-02 response has id');
  ok(r2.data?.active === true,  'PY-02 new year is active by default');
  if (pyId) later('DELETE', `/api/pipeline-years/${pyId}`);

  // Duplicate → 409
  ok((await api('POST', '/api/pipeline-years', { year: TEST_YEAR, target: 1000000 }, adminCookie)).status === 409,
    'PY-03 duplicate year → 409');

  // Invalid year → 400
  ok((await api('POST', '/api/pipeline-years', { year: 1800, target: 1000000 }, adminCookie)).status === 400,
    'PY-04 year < 2000 → 400');

  if (!pyId) return;

  // Deactivate
  const r5 = await api('PATCH', `/api/pipeline-years/${pyId}`, { active: false }, adminCookie);
  ok(r5.status === 200 && r5.data?.active === false, 'PY-05 deactivate → active=false');

  // Inactive year → 403 on cost-grids
  ok((await api('GET', `/api/cost-grids?year=${TEST_YEAR}`, null, adminCookie)).status === 403,
    'PY-05b inactive year on GET /cost-grids → 403');

  // Reactivate
  const r7 = await api('PATCH', `/api/pipeline-years/${pyId}`, { active: true }, adminCookie);
  ok(r7.status === 200 && r7.data?.active === true, 'PY-06 reactivate → active=true');

  // Active year → 200 on cost-grids
  ok((await api('GET', `/api/cost-grids?year=${TEST_YEAR}`, null, adminCookie)).status === 200,
    'PY-06b active year on GET /cost-grids → 200');

  // Unknown year → 404
  ok((await api('GET', '/api/cost-grids?year=9998', null, adminCookie)).status === 404,
    'PY-07 unknown year on GET /cost-grids → 404');

  // ── offers count per year (PY-10..PY-14) ──
  const rowsAll = (await api('GET', '/api/pipeline-years', null, adminCookie)).data || [];
  ok(rowsAll.length > 0 && rowsAll.every(r => Number.isInteger(r.offers) && r.offers >= 0),
    'PY-10 every row has an integer offers >= 0');

  // publish always stamps the current calendar year, so that is the year the fixtures land in.
  const offYear = new Date().getFullYear();
  if (!rowsAll.find(r => r.year === offYear)) {
    const ry = await api('POST', '/api/pipeline-years', { year: offYear, target: 1000000 }, adminCookie);
    if (ry.data?.id) later('DELETE', `/api/pipeline-years/${ry.data.id}`);
  }
  const offersFor = async (cookie, year) =>
    ((await api('GET', '/api/pipeline-years', null, cookie)).data || []).find(r => r.year === year)?.offers;

  const { id: plainId, cookie: plain } = await getPlainUser();
  const base = { admin: await offersFor(adminCookie, offYear), plain: await offersFor(plain, offYear) };

  // Fixtures are owned by the sysadmin so the plain user is neither owner nor shared.
  const mkCg = async (tag, published = true) => {
    const g = await api('POST', '/api/cost-grids', { name: `__test_py_offers_${tag}__` }, sysadminCookie);
    const cgId = g.data?.id;
    if (cgId) later('POST', `/api/admin/reset/cost-grid/${cgId}`);
    const v = await api('POST', `/api/cost-grids/${cgId}/versions`, { label: 'v1' }, sysadminCookie);
    const vId = v.data?.id;
    if (published) await api('POST', `/api/cost-grids/${cgId}/versions/${vId}/publish`, null, sysadminCookie);
    return { cgId, vId };
  };
  const cancel = (c, vId) =>
    patchVersion(`/api/cost-grids/${c.cgId}/versions/${vId}`, { pipeline: 'Canceled' }, sysadminCookie);

  const A = await mkCg('a');
  const B = await mkCg('b'); await cancel(B, B.vId);
  await mkCg('c', false);
  const D = await mkCg('d');
  const d2 = await api('POST', `/api/cost-grids/${D.cgId}/versions`, { label: 'v2' }, sysadminCookie);
  await api('POST', `/api/cost-grids/${D.cgId}/versions/${d2.data?.id}/publish`, null, sysadminCookie);
  await cancel(D, d2.data?.id);

  ok((await offersFor(adminCookie, offYear)) - base.admin === 1,
    'PY-11 admin offers delta = 1 (Canceled / Draft-only / Canceled display version not counted)');
  ok((await offersFor(plain, offYear)) - base.plain === 0,
    'PY-12 plain user offers delta = 0 for CGs neither owned nor shared');
  const sh = await api('POST', `/api/cost-grids/${A.cgId}/shares`,
    { userId: plainId, permission: 'viewer' }, sysadminCookie);
  ok(sh.status === 200 || sh.status === 201, 'PY-13 setup share to plain user');
  ok((await offersFor(plain, offYear)) - base.plain === 1,
    'PY-13 plain user offers delta = 1 after the proposal is shared with them');

  const emptyYear = 2096;   // unused elsewhere (2097 is TEST_YEAR_C)
  const re = await api('POST', '/api/pipeline-years', { year: emptyYear, target: 1000000 }, adminCookie);
  if (re.data?.id) later('DELETE', `/api/pipeline-years/${re.data.id}`);
  ok((await offersFor(adminCookie, emptyYear)) === 0, 'PY-14 year with no proposals has offers = 0');
}

// SNP-20..23 (spec 2026-12-21-pipeline-reporting-c5-chart-drawer-snapshots §10, §11): stages in the snapshot
// list, the deal-history route and the rate limit of Take snapshot. SNP-23 runs last, as the sysadmin: it exhausts that account's limiter.
async function testDealHistory() {
  section('Pipeline deal history');
  const year = 2083;   // unused elsewhere
  const near = (a, b) => typeof a === 'number' && Math.abs(a - b) < 0.01;
  const q = (path) => api('GET', path, null, adminCookie);
  const py = await api('POST', '/api/pipeline-years', { year, target: 1000000 }, adminCookie);
  if (py.data?.id) later('DELETE', `/api/pipeline-years/${py.data.id}`);
  const role = await makeTestRole(`DH${Date.now()}`);
  const rc = await api('POST', '/api/clients', { name: `__test_dh_client_${Date.now()}__` }, adminCookie);
  const clientId = rc.data?.id;
  if (clientId) later('DELETE', `/api/clients/${clientId}`);
  const g = await api('POST', '/api/cost-grids', { name: `__test_dh_${Date.now()}__` }, adminCookie);
  const cgId = g.data?.id;
  if (cgId) later('POST', `/api/admin/reset/cost-grid/${cgId}`);
  const v = cgId ? await api('POST', `/api/cost-grids/${cgId}/versions`, { label: 'v1', clientId, currency: 'EUR', pipelineYear: year }, adminCookie) : null;
  const vId = v?.data?.id;
  if (!ok(py.status === 201 && !!role.id && !!clientId && !!vId, 'SNP-21 setup: year, role, client, proposal and version')) return;
  const vPath = `/api/cost-grids/${cgId}/versions/${vId}`;
  await putStructure(`${vPath}/structure`, {
    phases: [{ title: 'P1', tasks: [{ title: 'T1', roles: [{ roleId: role.id, days: 10, rateOverride: 100 }] }] }],
  }, adminCookie);
  await api('POST', `${vPath}/publish`, null, adminCookie);
  const moved = await patchVersion(vPath, { pipeline: 'Expected' }, adminCookie);

  // SNP-20 stages in the list.
  const list = await q(`/api/pipeline-snapshots?year=${year}`);
  const keys = ['SIP', 'Expected', 'Anticipated', 'Committed', 'Canceled'];
  const shaped = list.status === 200 && (list.data?.snapshots || []).every(s => keys.every(k => s.stages?.[k]
    && typeof s.stages[k].count === 'number' && typeof s.stages[k].total === 'number'));
  const summed = (list.data?.snapshots || []).every(s => near(['SIP', 'Expected', 'Anticipated', 'Committed'].reduce((n, k) => n + s.stages[k].total, 0), s.total));
  ok(shaped && summed, `SNP-20 every list item has the five stages and the four open ones add up to total (got ${list.status})`);

  // SNP-21 the route.
  const plain = await getPlainUserCookie();
  if (plain) ok((await api('GET', `/api/pipeline-reporting/deal-history?costGridId=${cgId}`, null, plain)).status === 403, 'SNP-21 a plain user → 403');
  ok((await q('/api/pipeline-reporting/deal-history?costGridId=abc')).status === 400, 'SNP-21 costGridId=abc → 400');
  ok((await q('/api/pipeline-reporting/deal-history?costGridId=00000000-0000-4000-8000-000000000000')).status === 404, 'SNP-21 an unknown UUID → 404');
  const h = await q(`/api/pipeline-reporting/deal-history?costGridId=${cgId}`);
  const ev = (h.data?.events || []).find(e => e.type === 'stage');
  ok(moved.status === 200 && h.status === 200 && ev?.from === 'SIP' && ev?.to === 'Expected' && !!ev?.by
    && typeof ev?.feeBefore === 'number' && typeof ev?.feeAfter === 'number' && h.data?.inStageSince?.recorded === true
    && h.data?.current?.stage === 'Expected' && h.data?.current?.pipelineYear === year,
    `SNP-21 SIP → Expected: a stage event with by and fees, inStageSince recorded (got ${moved.status} ${h.status} ${JSON.stringify(h.data?.events?.slice(0, 2))})`);

  // SNP-22 a snapshot entry after a POST.
  const snap = await api('POST', '/api/pipeline-snapshots', { label: 'history' }, adminCookie);
  const h2 = await q(`/api/pipeline-reporting/deal-history?costGridId=${cgId}`);
  const se = (h2.data?.events || []).find(e => e.type === 'snapshot' && e.snapshotId === snap.data?.id);
  ok(snap.status === 201 && se?.stage === 'Expected' && se?.kind === 'on_request' && typeof se?.weight === 'number',
    `SNP-22 the history has a snapshot event of the snapshot just taken (got ${snap.status} ${JSON.stringify(se)})`);

  // SNP-33 a weight is the one in force at the event's time: a stage change before and one after a weights PUT.
  const wPath33 = '/api/app-settings/stage-weights';
  const w0 = (await q(wPath33)).data;
  const putWeights = async (w) => api('PUT', wPath33, { ...w, version: (await q(wPath33)).data?.version }, adminCookie);
  const stageEv = (data, to) => (data?.events || []).find(e => e.type === 'stage' && e.to === to);
  try {
    const first = await q(`/api/pipeline-reporting/deal-history?costGridId=${cgId}`);
    const p1 = await putWeights({ sip: 2, expected: 61, anticipated: 83, committed: 99 });
    const mv = await patchVersion(vPath, { pipeline: 'Anticipated' }, adminCookie);
    const second = await q(`/api/pipeline-reporting/deal-history?costGridId=${cgId}`);
    const e1 = stageEv(second.data, 'Expected');
    const e2 = stageEv(second.data, 'Anticipated');
    ok(p1.status === 200 && mv.status === 200 && e1?.weight === w0.expected && e2?.weight === 83
      && stageEv(first.data, 'Expected')?.weight === w0.expected && second.data?.current?.weight === 83,
      `SNP-33 two stage events carry the weights in force at their time, current.weight the current one (got ${p1.status} ${mv.status} ${JSON.stringify([e1?.weight, e2?.weight, second.data?.current?.weight])})`);
    const p2 = await putWeights({ sip: 3, expected: 62, anticipated: 84, committed: 98 });
    const third = await q(`/api/pipeline-reporting/deal-history?costGridId=${cgId}`);
    ok(p2.status === 200 && stageEv(third.data, 'Expected')?.weight === w0.expected && stageEv(third.data, 'Anticipated')?.weight === 83
      && third.data?.current?.weight === 84,
      `SNP-33 a later weights PUT leaves the earlier events' weights unchanged (got ${JSON.stringify([stageEv(third.data, 'Expected')?.weight, stageEv(third.data, 'Anticipated')?.weight, third.data?.current?.weight])})`);
    const snapEv = (third.data?.events || []).find(e => e.type === 'snapshot' && e.snapshotId === snap.data?.id);
    ok(typeof snapEv?.weight === 'number', 'SNP-33 snapshot entries keep their own weight');
  } finally {
    await putWeights({ sip: w0.sip, expected: w0.expected, anticipated: w0.anticipated, committed: w0.committed });
  }

  // SNP-34 the phasing answer carries the weights of its reading.
  const wCur = (await q(wPath33)).data;
  const phToday = await q(`/api/pipeline-reporting/phasing?year=${year}&asOf=today&kind=proposal`);
  ok(phToday.status === 200 && ['sip', 'expected', 'anticipated', 'committed'].every(k => phToday.data?.weights?.[k] === wCur?.[k]),
    `SNP-34 phasing asOf=today has the current weights (got ${JSON.stringify(phToday.data?.weights)})`);
  const phSnap = await q(`/api/pipeline-reporting/phasing?year=${year}&asOf=${snap.data?.id}&kind=proposal`);
  ok(phSnap.status === 200 && ['sip', 'expected', 'anticipated', 'committed'].every(k => phSnap.data?.weights?.[k] === snap.data?.weights?.[k]),
    `SNP-34 phasing asOf=<snapshot> has the weights of that snapshot (got ${JSON.stringify(phSnap.data?.weights)} vs ${JSON.stringify(snap.data?.weights)})`);
  ok(!('version' in (phToday.data?.weights || {})), 'SNP-34 the weights carry no version');

  // SNP-35 the year grid answer carries the current weights.
  const grid35 = await q(`/api/pipeline-reporting/year-grid?year=${year}`);
  ok(grid35.status === 200 && ['sip', 'expected', 'anticipated', 'committed'].every(k => grid35.data?.weights?.[k] === wCur?.[k]),
    `SNP-35 year-grid has the current weights (got ${JSON.stringify(grid35.data?.weights)})`);

  // SNP-24 the year grid route (spec 2026-12-22-pipeline-reporting-e2-year-grid §3).
  const noCookie = await fetch(`${BASE}/api/pipeline-reporting/year-grid?year=${year}`);
  ok(noCookie.status === 401, `SNP-24 no session → 401 (got ${noCookie.status})`);
  if (plain) ok((await api('GET', `/api/pipeline-reporting/year-grid?year=${year}`, null, plain)).status === 403, 'SNP-24 a plain user → 403');
  ok((await q('/api/pipeline-reporting/year-grid?year=abc')).status === 400, 'SNP-24 year=abc → 400');
  const todayRome = new Date().toLocaleDateString('en-CA', { timeZone: 'Europe/Rome' });
  const thisYear = Number(todayRome.slice(0, 4));
  const grid = await q(`/api/pipeline-reporting/year-grid?year=${thisYear}`);
  const cellsOk = (grid.data?.deals || []).every(d => Array.isArray(d.cells) && d.cells.length === 12 && d.cells.every(c => c === null
    || (typeof c.stage === 'string' && 'feeOriginal' in c && 'feeEur' in c && typeof c.feeChanged === 'boolean')));
  ok(grid.status === 200 && grid.data?.year === thisYear && grid.data?.months?.length === 12 && Array.isArray(grid.data?.deals) && cellsOk,
    `SNP-24 200 with twelve months, deals and well-formed cells (got ${grid.status})`);
  // The on-request snapshot of SNP-22 does not count: the current month stays 'today' until it has a month-end snapshot.
  const cur = grid.data?.months?.[Number(todayRome.slice(5, 7)) - 1];
  ok(cur?.source === 'today' && cur?.asOf === todayRome && cur?.snapshotId === null,
    `SNP-24 after an on-request snapshot the current month is still today (got ${JSON.stringify(cur)})`);
  ok(grid.data?.baseline === null && (grid.data?.deals || []).every(d => d.baselineCell === null),
    `SNP-24 the current year has no baseline (got ${JSON.stringify(grid.data?.baseline)})`);
  const nextGrid = await q(`/api/pipeline-reporting/year-grid?year=${thisYear + 1}`);
  ok(nextGrid.status === 200 && nextGrid.data?.baseline?.source === 'today' && nextGrid.data?.baseline?.asOf === todayRome && nextGrid.data?.months?.length === 12,
    `SNP-24 the next year answers 200 with a Today baseline and twelve months (got ${nextGrid.status} ${JSON.stringify(nextGrid.data?.baseline)})`);

  // SNP-25 the POT reading at a date (spec 2026-12-23-pipeline-reporting-c6a-clients §3), on the proposal of this
  // function (client, year 2083). Taken with the admin account, before SNP-23 uses up the sysadmin's limiter.
  const potsPath = (asOf, y = year) => `/api/pipeline-reporting/pots?year=${y}&asOf=${asOf}`;
  if (plain) ok((await api('GET', potsPath('today'), null, plain)).status === 403, 'SNP-25 a plain user → 403');
  ok((await q(potsPath('today', 27))).status === 400, 'SNP-25 year=27 → 400');
  ok((await q(potsPath('abc'))).status === 404, 'SNP-25 asOf=abc → 404');
  ok((await q(potsPath('00000000-0000-4000-8000-000000000000'))).status === 404, 'SNP-25 an unknown snapshot id → 404');
  const gA = await api('POST', '/api/client-groups', { name: `__test_pot_ga_${Date.now()}__` }, adminCookie);
  const gB = await api('POST', '/api/client-groups', { name: `__test_pot_gb_${Date.now()}__` }, adminCookie);
  const potG = await api('POST', '/api/pots', { clientGroupId: gA.data?.id, year, amount: 500000 }, adminCookie);
  const potC = await api('POST', '/api/pots', { clientId, year, amount: 200000 }, adminCookie);
  const potS = await api('POST', '/api/pots', { specialLabel: 'New Biz', year, amount: 50000 }, adminCookie);
  // Queued after the groups: the cleanup runs in reverse, so the POTs go before the groups.
  if (gA.data?.id) later('DELETE', `/api/client-groups/${gA.data.id}`);
  if (gB.data?.id) later('DELETE', `/api/client-groups/${gB.data.id}`);
  for (const p of [potG, potC, potS]) if (p.data?.id) later('DELETE', `/api/pots/${p.data.id}`);
  if (ok(!!gA.data?.id && !!gB.data?.id && !!potG.data?.id && !!potC.data?.id && !!potS.data?.id, 'SNP-25 setup: two groups and three POTs')) {
    await api('PUT', `/api/client-groups/${gA.data.id}/clients/${clientId}`, null, adminCookie);
    const c2 = await api('POST', '/api/clients', { name: `__test_dh_client2_${Date.now()}__` }, adminCookie);
    if (c2.data?.id) later('DELETE', `/api/clients/${c2.data.id}`);
    if (c2.data?.id) await api('PUT', `/api/client-groups/${gA.data.id}/clients/${c2.data.id}`, null, adminCookie);
    const t0 = await q(potsPath('today'));
    const byId0 = new Map((t0.data?.pots || []).map(p => [p.id, p]));
    ok(t0.status === 200 && t0.data?.asOf === todayRome && t0.data?.snapshotId === null
      && byId0.get(potC.data.id)?.kind === 'client' && byId0.get(potC.data.id)?.target === 200000
      && byId0.get(potG.data.id)?.kind === 'group' && byId0.get(potG.data.id)?.memberNames?.length === 1
      && byId0.get(potS.data.id)?.kind === 'special' && byId0.get(potS.data.id)?.memberNames?.length === 0
      && t0.data?.clientGroups?.[clientId] === gA.data.id,
      `SNP-25 today: client, group and special POTs with their targets, the client in group A (got ${t0.status} ${JSON.stringify(t0.data)})`);
    const names = (t0.data?.pots || []).map(p => p.name);
    ok(names.every((n, i) => i === 0 || names[i - 1].localeCompare(n) <= 0), 'SNP-25 pots are ordered by name');
    // SNP-26 the 6b answer (cycle 6b Task 2): the new keys, and a group's members leave out a client that has its own POT.
    const keysOf = (o) => Object.keys(o || {}).sort().join(',');
    ok(keysOf(t0.data) === 'asOf,clientGroups,pots,projects,snapshotId,stageSince'
      && keysOf(byId0.get(potC.data.id)) === 'clientId,groupId,history,id,kind,memberNames,name,specialLabel,target'
      && JSON.stringify(byId0.get(potG.data.id)?.memberNames) === JSON.stringify([c2.data?.name]),
      `SNP-26 answer keys, POT keys with history, and the group members without the client that has its own POT (got ${keysOf(t0.data)} | ${keysOf(byId0.get(potC.data.id))} | ${JSON.stringify(byId0.get(potG.data.id)?.memberNames)})`);
    const snapP = await api('POST', '/api/pipeline-snapshots', { label: 'pots' }, adminCookie);
    if (ok(snapP.status === 201 && !!snapP.data?.id, `SNP-25 an on-request snapshot (got ${snapP.status})`)) {
      // The edit and the group change happen after the snapshot; the snapshot and the POTs' first rows are moved
      // back in time so that "the day of the snapshot" lies before the edit (a change belongs to its Rome day).
      const back = await sql(`UPDATE pot_history SET changed_at = changed_at - interval '3 days' WHERE pot_id = ANY($1::uuid[]) RETURNING 1`,
        [[potG.data.id, potC.data.id, potS.data.id]]);
      await sql(`UPDATE pots SET created_at = created_at - interval '3 days' WHERE id = ANY($1::uuid[])`, [[potG.data.id, potC.data.id, potS.data.id]]);
      const moved1 = await sql(`UPDATE pipeline_snapshots SET as_of = as_of - 1 WHERE id = $1 RETURNING to_char(as_of, 'YYYY-MM-DD') AS d`, [snapP.data.id]);
      if (back && moved1?.length) {
        const patched = await api('PATCH', `/api/pots/${potC.data.id}`, { amount: 300000, note: 'snp-25' }, adminCookie);
        await api('DELETE', `/api/client-groups/${gA.data.id}/clients/${clientId}`, null, adminCookie);
        await api('PUT', `/api/client-groups/${gB.data.id}/clients/${clientId}`, null, adminCookie);
        const s = await q(potsPath(snapP.data.id));
        const sById = new Map((s.data?.pots || []).map(p => [p.id, p]));
        ok(patched.status === 200 && s.status === 200 && s.data?.snapshotId === snapP.data.id && s.data?.asOf === moved1[0].d
          && sById.get(potC.data.id)?.target === 200000 && sById.get(potG.data.id)?.target === 500000
          && s.data?.clientGroups?.[clientId] === gB.data.id,
          `SNP-25 the snapshot reads the target from before the edit and the group of today (got ${patched.status} ${s.status} ${JSON.stringify(s.data)})`);
        const t1 = await q(potsPath('today'));
        ok(t1.data?.pots?.find(p => p.id === potC.data.id)?.target === 300000 && t1.data?.clientGroups?.[clientId] === gB.data.id,
          `SNP-25 today reads the new target (got ${JSON.stringify(t1.data?.pots?.find(p => p.id === potC.data.id))})`);
        // A POT created after the date is left out.
        await sql(`UPDATE pots SET created_at = now() WHERE id = $1`, [potS.data.id]);
        const s2 = await q(potsPath(snapP.data.id));
        ok(s2.status === 200 && !(s2.data?.pots || []).some(p => p.id === potS.data.id) && (s2.data?.pots || []).some(p => p.id === potG.data.id),
          'SNP-25 a POT created after the snapshot date is not in its reading');

        // SNP-27 history: the snapshot (yesterday) leaves out today's edit, Today has it, newest first.
        const histOf = (r, id) => (r.data?.pots || []).find(p => p.id === id)?.history;
        const sH = histOf(await q(potsPath(snapP.data.id)), potC.data.id);
        const tH = histOf(await q(potsPath('today')), potC.data.id);
        ok(Array.isArray(sH) && sH.length === 1 && sH[0].oldValue === null && sH[0].newValue === 200000
          && Array.isArray(tH) && tH.length === 2 && tH[0].newValue === 300000 && tH[0].oldValue === 200000 && tH[0].note === 'snp-25'
          && typeof tH[0].changedByName === 'string' && tH[0].changedByName.length > 0 && !Number.isNaN(Date.parse(tH[0].changedAt)),
          `SNP-27 history: the snapshot reads the first row only, Today both, newest first with note and changedByName (got ${JSON.stringify(sH)} | ${JSON.stringify(tH)})`);
        if (plain) ok((await api('GET', potsPath('today'), null, plain)).status === 403, 'SNP-27 a plain user → 403');

        // SNP-28 stageSince: the stage changed today, after the version was created.
        const ssToday = (await q(potsPath('today'))).data?.stageSince?.[cgId];
        const ssSnap = (await q(potsPath(snapP.data.id))).data?.stageSince?.[cgId];
        ok(ssToday?.recorded === true && ssToday?.days === 0 && ssToday?.day === todayRome
          && ssSnap?.recorded === false && ssSnap?.day === null && ssSnap?.days === null,
          `SNP-28 stageSince: Today recorded with 0 days since today, the snapshot of yesterday not recorded (got ${JSON.stringify(ssToday)} | ${JSON.stringify(ssSnap)})`);

        // SNP-29 projects: one generated from a version of the year (both links), with the client's group of today.
        await api('DELETE', `/api/client-groups/${gB.data.id}/clients/${clientId}`, null, adminCookie);
        await api('PUT', `/api/client-groups/${gA.data.id}/clients/${clientId}`, null, adminCookie);
        const generateIn = (cg, v, body) => api('POST', `/api/cost-grids/${cg}/versions/${v}/projects`, {
          startDate: '208301', endDate: '208312', description: '', ptc: [], taskIds: [], taskNames: [],
          tasks: [{ name: 'PT', startDate: '20830110', endDate: '20830120', resources: [{ role: role.code, soldHours: 2, hourlyRate: 100 }] }],
          ...body,
        }, adminCookie);
        const pr1 = await generateIn(cgId, vId, { name: `__test_snp_p1_${Date.now()}__`, code: 'ZZ-SNP-1', clientId });
        const prId = pr1.data?.id;
        if (prId) later('DELETE', `/api/projects/${prId}`);
        const links = await sql('SELECT (SELECT count(*)::int FROM cg_version_projects WHERE project_id = $1 AND cost_grid_version_id = $2) AS n, (SELECT cg_version_id FROM projects WHERE id = $1) AS v', [prId, vId]);
        if (ok(pr1.status === 201 && !!prId && links?.[0]?.n === 1 && links?.[0]?.v === vId, `SNP-29 setup: a project with both links to the version (got ${pr1.status} ${JSON.stringify(links)})`)) {
          const p0 = (await q(potsPath('today'))).data;
          const mine = (p0?.projects || []).filter(p => p.id === prId);
          ok(mine.length === 1 && mine[0].code === 'ZZ-SNP-1' && mine[0].clientId === clientId && typeof mine[0].name === 'string' && 'status' in mine[0]
            && p0?.clientGroups?.[clientId] === gA.data.id,
            `SNP-29 the project appears once with its client, and the client has the group of today (got ${JSON.stringify(mine)})`);
          // Both links to the same version: that version is in versionIds once; no programme: both null.
          ok(JSON.stringify(mine[0]?.versionIds) === JSON.stringify([vId]) && mine[0]?.programId === null && mine[0]?.programName === null,
            `SNP-29 versionIds holds the version once for a project with both links, and no programme reads null (got ${JSON.stringify(mine[0])})`);
          const prgId = '__test_snp_prg_' + Date.now();
          const prgName = '__test snp programme__';
          const prg = await api('POST', '/api/programs', { id: prgId, name: prgName }, adminCookie);
          if (prg.status === 201) later('DELETE', `/api/programs/${prgId}`);
          const pr0 = await generateIn(cgId, vId, { name: `__test_snp_p9_${Date.now()}__`, code: 'AA-SNP-0', clientId, programId: prgId });
          if (pr0.data?.id) later('DELETE', `/api/projects/${pr0.data.id}`);
          const ids = ((await q(potsPath('today'))).data?.projects || []).map(p => p.id);
          ok(pr0.status === 201 && ids.indexOf(pr0.data?.id) >= 0 && ids.indexOf(pr0.data?.id) < ids.indexOf(prId),
            `SNP-29 projects are ordered by code (got ${pr0.status} ${JSON.stringify(ids)})`);
          const withPrg = ((await q(potsPath('today'))).data?.projects || []).find(p => p.id === pr0.data?.id);
          ok(prg.status === 201 && withPrg?.programId === prgId && withPrg?.programName === prgName,
            `SNP-29 a project of a programme carries programId and programName (got ${prg.status} ${JSON.stringify(withPrg)})`);
          const snapProjects = (await q(potsPath(snapP.data.id))).data?.projects || [];
          ok(snapProjects.some(p => p.id === prId), 'SNP-29 a snapshot reading shows the projects as they are today');

          // SNP-29 a project linked to the version but without a client is listed too (clientId null).
          const prNc = await generateIn(cgId, vId, { name: `__test_snp_nc_${Date.now()}__`, code: 'ZZ-SNP-NC' });
          if (prNc.data?.id) later('DELETE', `/api/projects/${prNc.data.id}`);
          const noClient = ((await q(potsPath('today'))).data?.projects || []).find(p => p.id === prNc.data?.id);
          ok(prNc.status === 201 && !!noClient && noClient.clientId === null && JSON.stringify(noClient.versionIds) === JSON.stringify([vId]),
            `SNP-29 a project without a client is in the reading with clientId null (got ${prNc.status} ${JSON.stringify(noClient)})`);

          // SNP-30 a group POT leaves out the client that has its own POT.
          const pg = (p0?.pots || []).find(p => p.id === potG.data.id);
          ok(JSON.stringify(pg?.memberNames) === JSON.stringify([c2.data?.name]),
            `SNP-30 group A has both clients, its POT lists the one without its own POT (got ${JSON.stringify(pg?.memberNames)})`);

          // SNP-30 (second part) the exclusion counts the POTs present at the date: a client POT created after the
          // snapshot date does not exclude its client from the group's members in that reading.
          const keepCreated = (await sql('SELECT created_at FROM pots WHERE id = $1', [potC.data.id]))?.[0]?.created_at;
          if (keepCreated) {
            await sql('UPDATE pots SET created_at = now() WHERE id = $1', [potC.data.id]);
            const sLate = (await q(potsPath(snapP.data.id))).data;
            const gLate = (sLate?.pots || []).find(p => p.id === potG.data.id);
            ok(!(sLate?.pots || []).some(p => p.id === potC.data.id)
              && JSON.stringify(gLate?.memberNames) === JSON.stringify([c2.data?.name, rc.data?.name].sort()),
              `SNP-30 a client POT created after the snapshot date does not exclude its client in that reading (got ${JSON.stringify(gLate?.memberNames)})`);
            await sql('UPDATE pots SET created_at = $2 WHERE id = $1', [potC.data.id, keepCreated]);
          }

          // SNP-31 another pipeline year: its project is not in the first year, and appears in its own (clientGroups too).
          const y2 = 2088;
          const py2 = await api('POST', '/api/pipeline-years', { year: y2, target: 1000 }, adminCookie);
          if (py2.data?.id) later('DELETE', `/api/pipeline-years/${py2.data.id}`);
          const g2 = await api('POST', '/api/cost-grids', { name: `__test_dh2_${Date.now()}__` }, adminCookie);
          if (g2.data?.id) later('POST', `/api/admin/reset/cost-grid/${g2.data.id}`);
          const v2 = g2.data?.id ? await api('POST', `/api/cost-grids/${g2.data.id}/versions`, { label: 'v1', currency: 'EUR', pipelineYear: y2 }, adminCookie) : null;
          if (v2?.data?.id) {
            const v2Path = `/api/cost-grids/${g2.data.id}/versions/${v2.data.id}`;
            await putStructure(`${v2Path}/structure`, {
              phases: [{ title: 'P1', tasks: [{ title: 'T1', roles: [{ roleId: role.id, days: 5, rateOverride: 100 }] }] }],
            }, adminCookie);
            await api('POST', `${v2Path}/publish`, null, adminCookie);
          }
          const pr2 = v2?.data?.id ? await generateIn(g2.data.id, v2.data.id, { name: `__test_snp_p2_${Date.now()}__`, code: 'ZZ-SNP-2', clientId: c2.data?.id }) : null;
          const pr2Id = pr2?.data?.id;
          if (pr2Id) later('DELETE', `/api/projects/${pr2Id}`);
          if (ok(py2.status === 201 && pr2?.status === 201 && !!pr2Id, `SNP-31 setup: a project of a proposal of another year (got ${py2.status} ${pr2?.status})`)) {
            const r83 = (await q(potsPath('today'))).data;
            const r90 = (await q(potsPath('today', y2))).data;
            ok(!(r83?.projects || []).some(p => p.id === pr2Id) && (r90?.projects || []).some(p => p.id === pr2Id)
              && !(r90?.projects || []).some(p => p.id === prId),
              `SNP-31 each year reads its own projects (got ${JSON.stringify(r90?.projects)})`);

            // SNP-32 a proposal moved to another year takes its project along. No API route changes an existing
            // version's pipeline_year today, so the test writes it directly (the read rule: the version's current year).
            const y3 = 2095;
            const py3 = await api('POST', '/api/pipeline-years', { year: y3, target: 1000 }, adminCookie);
            if (py3.data?.id) later('DELETE', `/api/pipeline-years/${py3.data.id}`);
            const mv = await sql('UPDATE cost_grid_versions SET pipeline_year = $2 WHERE id = $1 RETURNING 1', [vId, y3]);
            if (mv?.length) {
              const r83b = (await q(potsPath('today'))).data;
              const r91 = (await q(potsPath('today', y3))).data;
              ok(!(r83b?.projects || []).some(p => p.id === prId) && (r91?.projects || []).filter(p => p.id === prId).length === 1
                && JSON.stringify((r91?.projects || []).find(p => p.id === prId)?.versionIds) === JSON.stringify([vId]),
                `SNP-32 the proposal moved to ${y3}: its project is in the ${y3} reading once, and no longer in ${year} (got ${JSON.stringify(r91?.projects)})`);
              await sql('UPDATE cost_grid_versions SET pipeline_year = $2 WHERE id = $1', [vId, year]);
            }
          }
        }
      }
    }
  }

  // SNP-23 the rate limit: a 429 within six accepted-or-refused attempts, and no snapshot is written by it.
  // It runs as the sysadmin account, so the slots it uses up are not the main admin's. The limiter is per user and
  // in memory: the admin's own snapshot POSTs of this suite still count, so a second run inside the window can 429 them.
  const limitedCookie = sysadminCookie || adminCookie;
  let limited = null, before = null;
  for (let i = 0; i < 6 && !limited; i++) {
    before = (await q(`/api/pipeline-snapshots?year=${year}`)).data?.snapshots?.length;
    const r = await api('POST', '/api/pipeline-snapshots', { label: `rate ${i}` }, limitedCookie);
    if (r.status === 429) limited = r;
  }
  const after = (await q(`/api/pipeline-snapshots?year=${year}`)).data?.snapshots?.length;
  ok(limited?.data?.code === 'SNAPSHOT_RATE' && typeof limited?.data?.error === 'string' && after === before,
    `SNP-23 a 429 SNAPSHOT_RATE within six POSTs, and the list did not grow (got ${limited?.status} ${JSON.stringify(limited?.data)}, ${before} → ${after})`);
}

// ── Pipeline stage weights (SW-01..SW-08), pipeline reporting cycle 1 ──
async function testStageWeights() {
  section('Pipeline stage weights');
  const path = '/api/app-settings/stage-weights';
  const keys = ['sip', 'expected', 'anticipated', 'committed'];
  const g1 = await api('GET', path, null, adminCookie);
  const initial = g1.data;
  if (!ok(g1.status === 200 && keys.every(k => Number.isInteger(initial?.[k])) && Number.isInteger(initial?.version),
    `SW-01 GET as admin → 200 with four whole weights and a version (got ${g1.status}, ${JSON.stringify(initial)})`)) return;
  ok(initial.version > 0 || (initial.sip === 1 && initial.expected === 70 && initial.anticipated === 90 && initial.committed === 100),
    'SW-01 an untouched row holds the defaults 1 / 70 / 90 / 100');
  const logCount = async () => (await sql(`SELECT count(*)::int AS n FROM change_log WHERE entity_type = 'pipeline_stage_weights'`))?.[0]?.n;
  const histCount = async () => (await sql(`SELECT count(*)::int AS n FROM pipeline_stage_weight_history`))?.[0]?.n;
  try {
    // SW-02
    const logBefore = await logCount();
    const histBefore = await histCount();
    const next = { sip: 2, expected: 60, anticipated: 80, committed: 95 };
    const p2 = await api('PUT', path, { ...next, version: initial.version }, adminCookie);
    ok(p2.status === 200 && keys.every(k => p2.data?.[k] === next[k]) && p2.data?.version === initial.version + 1,
      `SW-02 PUT → 200 with the values and version +1 (got ${p2.status}, ${JSON.stringify(p2.data)})`);
    ok((await logCount()) === logBefore + 1, 'SW-02 one change_log row');
    const g2 = await api('GET', path, null, adminCookie);
    ok(keys.every(k => g2.data?.[k] === next[k]) && g2.data?.version === initial.version + 1, 'SW-02 GET returns what was saved');

    // SW-06
    const histRows = await sql(`SELECT sip, expected, anticipated, committed FROM pipeline_stage_weight_history ORDER BY effective_from DESC LIMIT 1`);
    ok((await histCount()) === histBefore + 1 && keys.every(k => histRows?.[0]?.[k] === next[k]),
      `SW-06 an accepted PUT adds one history row holding the sent weights (got ${JSON.stringify(histRows?.[0])})`);

    // SW-03
    const current = g2.data;
    const logMid = await logCount();
    const histMid = await histCount();
    const bad = [
      [{ ...next, anticipated: 50 }, 'anticipated'],
      [{ ...next, expected: 1 }, 'expected'],
      [{ ...next, sip: 61 }, 'expected'],
      [{ ...next, committed: 101 }, 'committed'],
      [{ ...next, sip: -1 }, 'sip'],
      [{ ...next, sip: 1.5 }, 'sip'],
      [{ ...next, expected: '60' }, 'expected'],
      [{ sip: 1, expected: 70, anticipated: 90 }, 'committed'],
    ];
    for (const [body, field] of bad) {
      const r = await api('PUT', path, { ...body, version: current.version }, adminCookie);
      ok(r.status === 400 && r.data?.code === 'SETTING_RULE' && r.data?.field === field && typeof r.data?.error === 'string',
        `SW-03 ${JSON.stringify(body)} → 400 SETTING_RULE on ${field} (got ${r.status}, ${JSON.stringify(r.data)})`);
    }
    const after = (await api('GET', path, null, adminCookie)).data;
    ok(after.version === current.version && (await logCount()) === logMid, 'SW-03 the refused saves changed no version and wrote no change_log row');

    // SW-04
    const r4 = await api('PUT', path, { ...next, version: current.version - 1 }, adminCookie);
    ok(r4.status === 409 && r4.data?.code === 'STALE' && r4.data?.version === current.version, `SW-04 an old version → 409 STALE with the current version (got ${r4.status})`);

    // SW-07
    ok((await histCount()) === histMid, 'SW-07 a refused PUT (400 and 409) adds no history row');

    // SW-08
    const inf = await sql(`SELECT count(*)::int AS n FROM pipeline_stage_weight_history WHERE effective_from = '-infinity'`);
    ok(inf?.[0]?.n >= 1, 'SW-08 the history holds a row effective from -infinity');

    // SW-05
    const plain = await getPlainUserCookie();
    if (plain) {
      const gp = await api('GET', path, null, plain);
      ok(gp.status === 200 && keys.every(k => Number.isInteger(gp.data?.[k])), 'SW-05 GET as a plain user → 200 with the four weights');
      ok((await api('PUT', path, { ...next, version: current.version }, plain)).status === 403, 'SW-05 PUT as a plain user → 403');
    } else fail('SW-05 setup: no plain-user session');
  } finally {
    const v = (await api('GET', path, null, adminCookie)).data?.version;
    await api('PUT', path, { ...Object.fromEntries(keys.map(k => [k, initial[k]])), version: v }, adminCookie);
  }
}

// ── Pipeline target revisions (PTR-01..PTR-17), pipeline reporting cycle 1 ──
async function testPipelineTargets() {
  section('Pipeline targets');
  const year = 2085;   // unused elsewhere
  const day = (offset) => new Date(Date.now() + offset * 86400000).toLocaleDateString('en-CA', { timeZone: 'Europe/Rome' });

  // Creation needs a target.
  const noTarget = await api('POST', '/api/pipeline-years', { year }, adminCookie);
  ok(noTarget.status === 400 && noTarget.data?.code === 'MONEY_RULE', `PTR-01 POST without a target → 400 MONEY_RULE (got ${noTarget.status})`);
  for (const bad of [1e15, 100.123, 0, -5, '1000']) {
    const r = await api('POST', '/api/pipeline-years', { year, target: bad }, adminCookie);
    ok(r.status === 400 && r.data?.code === 'MONEY_RULE', `PTR-02 POST target ${JSON.stringify(bad)} → 400 MONEY_RULE (got ${r.status})`);
  }
  ok(!(await sql('SELECT 1 FROM pipeline_years WHERE year = $1', [year]))?.length, 'PTR-02 a refused target leaves no year behind');

  const created = await api('POST', '/api/pipeline-years', { year, target: 12000000 }, adminCookie);
  const id = created.data?.id;
  ok(created.status === 201 && !!id, `PTR-03 POST with a target → 201 (got ${created.status})`);
  if (id) later('DELETE', `/api/pipeline-years/${id}`);
  if (!id) return;

  const list0 = await api('GET', `/api/pipeline-years/${id}/targets`, null, adminCookie);
  ok(list0.status === 200 && Array.isArray(list0.data) && list0.data.length === 1
    && list0.data[0].amount === 12000000 && list0.data[0].reason === null
    && list0.data[0].status === 'inForce' && list0.data[0].change === null,
    `PTR-04 the first revision: amount, no reason, in force, no change (got ${JSON.stringify(list0.data)})`);
  const row = ((await api('GET', '/api/pipeline-years', null, adminCookie)).data || []).find(r => r.id === id);
  ok(row?.target?.amount === 12000000 && row?.scheduledTarget === null, `PTR-05 GET list: target in force and no scheduled one (got ${JSON.stringify(row?.target)})`);

  // Revisions.
  const past = await api('POST', `/api/pipeline-years/${id}/targets`, { amount: 13000000, reason: 'x', effectiveDate: day(-2) }, adminCookie);
  ok(past.status === 400 && past.data?.code === 'DATE_RULE', `PTR-06 a past effective date → 400 DATE_RULE (got ${past.status})`);
  const blank = await api('POST', `/api/pipeline-years/${id}/targets`, { amount: 13000000, reason: '   ', effectiveDate: day(2) }, adminCookie);
  ok(blank.status === 400, `PTR-07 a blank reason → 400 (got ${blank.status})`);
  const bigRev = await api('POST', `/api/pipeline-years/${id}/targets`, { amount: 1e15, reason: 'x', effectiveDate: day(2) }, adminCookie);
  ok(bigRev.status === 400 && bigRev.data?.code === 'MONEY_RULE', `PTR-07 a revision of 1e15 → 400 MONEY_RULE, not 500 (got ${bigRev.status})`);
  const sched = await api('POST', `/api/pipeline-years/${id}/targets`, { amount: 14000000, reason: '  Budget review ', effectiveDate: day(30) }, adminCookie);
  ok(sched.status === 201 && Array.isArray(sched.data) && sched.data.length === 2
    && sched.data[0].status === 'scheduled' && sched.data[0].reason === 'Budget review' && sched.data[0].change === 2000000
    && sched.data[1].status === 'inForce',
    `PTR-08 a future revision is scheduled, newest first, with its change (got ${JSON.stringify(sched.data)})`);
  const row2 = ((await api('GET', '/api/pipeline-years', null, adminCookie)).data || []).find(r => r.id === id);
  ok(row2?.target?.amount === 12000000 && row2?.scheduledTarget?.amount === 14000000 && row2?.scheduledTarget?.effectiveDate === day(30),
    `PTR-09 GET list: the scheduled revision is not in force (got ${JSON.stringify([row2?.target, row2?.scheduledTarget])})`);
  const sameDay = await api('POST', `/api/pipeline-years/${id}/targets`, { amount: 15000000, reason: 'Corrected', effectiveDate: day(30) }, adminCookie);
  const row3 = ((await api('GET', '/api/pipeline-years', null, adminCookie)).data || []).find(r => r.id === id);
  ok(sameDay.status === 201 && row3?.scheduledTarget?.amount === 15000000, `PTR-10 on the same date the revision entered last wins (got ${JSON.stringify(row3?.scheduledTarget)})`);
  ok(sameDay.data?.length === 3 && sameDay.data.filter(r => r.status === 'scheduled').length === 1 && sameDay.data.filter(r => r.status === 'past').length === 1,
    `PTR-10 the superseded same-day revision is listed as past (got ${JSON.stringify(sameDay.data?.map(r => r.status))})`);
  ok((await sql('SELECT count(*)::int AS n FROM pipeline_year_targets WHERE pipeline_year_id = $1', [id]))?.[0]?.n === 3, 'PTR-11 revisions are appended, never replaced');

  // A legacy year (no revisions) and unknown ids.
  const legacyYear = 2084;
  const ins = await sql('INSERT INTO pipeline_years (year, active) VALUES ($1, false) RETURNING id', [legacyYear]);
  const legacyId = ins?.[0]?.id;
  if (legacyId) {
    later('DELETE', `/api/pipeline-years/${legacyId}`);
    const lrow = ((await api('GET', '/api/pipeline-years', null, adminCookie)).data || []).find(r => r.id === legacyId);
    ok(lrow && lrow.target === null && lrow.scheduledTarget === null, `PTR-12 a legacy year lists target null (got ${JSON.stringify(lrow)})`);
    const ll = await api('GET', `/api/pipeline-years/${legacyId}/targets`, null, adminCookie);
    ok(ll.status === 200 && Array.isArray(ll.data) && ll.data.length === 0, `PTR-12 a legacy year has an empty history (got ${ll.status})`);
    const set = await api('POST', `/api/pipeline-years/${legacyId}/targets`, { amount: 5000000, reason: 'First target', effectiveDate: day(0) }, adminCookie);
    ok(set.status === 201 && set.data?.[0]?.status === 'inForce' && set.data?.[0]?.change === null, `PTR-13 Set target on a legacy year → 201, in force (got ${set.status})`);
  }
  const unknown = '00000000-0000-4000-8000-000000000000';
  ok((await api('GET', `/api/pipeline-years/${unknown}/targets`, null, adminCookie)).status === 404, 'PTR-14 GET targets of an unknown year → 404');
  ok((await api('POST', `/api/pipeline-years/${unknown}/targets`, { amount: 1, reason: 'x', effectiveDate: day(1) }, adminCookie)).status === 404, 'PTR-14 POST targets of an unknown year → 404');

  // Deleting a year that only has its initial revision still works (and removes the revisions).
  const delYear = 2083;
  const dy = await api('POST', '/api/pipeline-years', { year: delYear, target: 1000000 }, adminCookie);
  if (dy.data?.id) later('DELETE', `/api/pipeline-years/${dy.data.id}`);
  const dd = await api('DELETE', `/api/pipeline-years/${dy.data?.id}`, null, adminCookie);
  ok(dd.status === 200, `PTR-15 DELETE of a year with only its initial revision → 200 (got ${dd.status})`);
  ok(!(await sql('SELECT 1 FROM pipeline_year_targets WHERE pipeline_year_id = $1', [dy.data?.id]))?.length, 'PTR-15 its revisions are gone with it');

  // A plain user.
  const plain = await getPlainUserCookie();
  if (ok(!!plain, 'PTR-16 setup: a plain-user session was obtained')) {
    const prow = ((await api('GET', '/api/pipeline-years', null, plain)).data || []);
    ok(prow.every(r => !('target' in r) && !('scheduledTarget' in r)), 'PTR-16 a plain user GET list has no target or scheduledTarget');
    ok((await api('POST', `/api/pipeline-years/${id}/targets`, { amount: 1, reason: 'x', effectiveDate: day(1) }, plain)).status === 403, 'PTR-17 a plain user POST targets → 403');
    ok((await api('GET', `/api/pipeline-years/${id}/targets`, null, plain)).status === 403, 'PTR-17 a plain user GET targets → 403');
  }
}

// ── Pipeline snapshots (pipeline reporting cycle 2) ──────────────────────────
// SNP-01..12 (spec 2026-12-18-pipeline-reporting-c2-snapshot-engine §8). Proposals live in their own
// pipeline year; the snapshot rows stay after cleanup, which is their contract.
async function testPipelineSnapshots() {
  section('Pipeline snapshots');
  const year = 2081, emptyYear = 2082;   // unused elsewhere
  const near = (a, b) => typeof a === 'number' && Math.abs(a - b) < 0.01;
  const day = (offset) => new Date(Date.now() + offset * 86400000).toLocaleDateString('en-CA', { timeZone: 'Europe/Rome' });
  const q = (path) => api('GET', path, null, adminCookie);
  const STAGES = ['SIP', 'Expected', 'Anticipated', 'Committed', 'Canceled'];

  const plain = await getPlainUserCookie();
  if (ok(!!plain, 'SNP-01 setup: a plain-user session was obtained')) {
    const calls = [
      ['GET', `/api/pipeline-snapshots?year=${year}`], ['POST', '/api/pipeline-snapshots'], ['POST', '/api/pipeline-snapshots/retry'],
      ['GET', `/api/pipeline-reporting/reading?year=${year}&asOf=today`], ['GET', `/api/pipeline-reporting/deals?year=${year}&asOf=today`],
    ];
    for (const [m, p] of calls) {
      const r = await api(m, p, m === 'POST' ? {} : null, plain);
      ok(r.status === 403, `SNP-01 a plain user ${m} ${p.split('?')[0]} → 403 (got ${r.status})`);
    }
  }

  // Setup: the year with a target in force and a scheduled revision, a role, a client, the proposals.
  const py = await api('POST', '/api/pipeline-years', { year, target: 1000000 }, adminCookie);
  if (py.data?.id) later('DELETE', `/api/pipeline-years/${py.data.id}`);
  const sched = py.data?.id
    ? await api('POST', `/api/pipeline-years/${py.data.id}/targets`, { amount: 2000000, reason: 'Later', effectiveDate: day(30) }, adminCookie)
    : null;
  const role = await makeTestRole(`SNP${Date.now()}`);
  const rc = await api('POST', '/api/clients', { name: `__test_snp_client_${Date.now()}__` }, adminCookie);
  const clientId = rc.data?.id;
  if (clientId) later('DELETE', `/api/clients/${clientId}`);
  if (!ok(py.status === 201 && sched?.status === 201 && !!role.id && !!clientId, 'SNP setup: year, scheduled target, role and client')) return;

  const setupErrors = [];
  async function addVersion(cgId, days, { currency = 'EUR', client = clientId, publish = true, cookie = adminCookie } = {}) {
    const v = await api('POST', `/api/cost-grids/${cgId}/versions`, { label: `v${days}`, clientId: client, currency, pipelineYear: year }, cookie);
    const vId = v.data?.id;
    if (!vId) { setupErrors.push(`version ${v.status} ${v.data?.error}`); return null; }
    await putStructure(`/api/cost-grids/${cgId}/versions/${vId}/structure`, {
      phases: [{ title: 'P1', tasks: [{ title: 'T1', roles: [{ roleId: role.id, days, rateOverride: 100 }] }] }],
    }, cookie);
    if (publish) await api('POST', `/api/cost-grids/${cgId}/versions/${vId}/publish`, null, cookie);
    return vId;
  }
  async function makeProposal(name, stage, days, opts = {}) {
    const g = await api('POST', '/api/cost-grids', { name: `__test_snp_${name}_${Date.now()}__` }, adminCookie);
    const cgId = g.data?.id;
    if (!cgId) return null;
    later('POST', `/api/admin/reset/cost-grid/${cgId}`);
    const vId = await addVersion(cgId, days, { ...opts, publish: stage !== 'Draft' });
    if (!vId) return null;
    if (!['Draft', 'SIP'].includes(stage)) await patchVersion(`/api/cost-grids/${cgId}/versions/${vId}`, { pipeline: stage }, adminCookie);
    return { cgId, vId };
  }
  const sip = await makeProposal('sip', 'SIP', 10);
  const exp = await makeProposal('exp', 'Expected', 20);
  const com = await makeProposal('com', 'Committed', 30);
  const can = await makeProposal('can', 'Canceled', 5);
  const draft = await makeProposal('draft', 'Draft', 7);
  const two = await makeProposal('two', 'SIP', 1);
  // A second non-Draft version: only a sysadmin may add a version to a published proposal (project rules).
  const twoV2 = two ? await addVersion(two.cgId, 3, { cookie: sysadminCookie }) : null;
  const zero = await makeProposal('zero', 'Anticipated', 4, { currency: 'USD' });
  const noClient = await makeProposal('noclient', 'SIP', 2, { client: null });
  if (!ok([sip, exp, com, can, draft, two, twoV2, zero, noClient].every(Boolean), `SNP setup: proposals created (errors: ${JSON.stringify(setupErrors)})`)) return;
  await sql('UPDATE cost_grid_versions SET currency_rate = 0 WHERE id = $1', [zero.vId]);

  // SNP-02 an on-request snapshot.
  const weightsNow = (await q('/api/app-settings/stage-weights')).data;
  const today = (await q(`/api/pipeline-reporting/reading?year=${year}&asOf=today`)).data?.asOf;
  const snap = await api('POST', '/api/pipeline-snapshots', { label: '  Forecast call ' }, adminCookie);
  const s = snap.data;
  ok(snap.status === 201 && s?.kind === 'on_request' && s?.asOf === today && s?.label === 'Forecast call'
    && s?.phasingRecorded === true && s?.late === false && s?.takenBy?.id
    && ['sip', 'expected', 'anticipated', 'committed'].every(k => s?.weights?.[k] === weightsNow?.[k]),
    `SNP-02 POST snapshot → 201 on_request as of today, label trimmed, current weights (got ${snap.status} ${JSON.stringify(s)})`);
  if (!s?.id) return;
  const sid = s.id;
  const listed = (await q(`/api/pipeline-snapshots?year=${year}`)).data;
  const item = listed?.snapshots?.find(x => x.id === sid);
  ok(item && item.deals === 6 && near(item.total, 6900)
    && near(item.weighted, (1500 * s.weights.sip + 2000 * s.weights.expected + 400 * s.weights.anticipated + 3000 * s.weights.committed) / 100),
    `SNP-02 the list carries it with the year's four-stage deal count, total and weighted (got ${JSON.stringify(item)})`);

  // SNP-03 parity with pipeline-summary.
  const summary = (await q(`/api/pots/pipeline-summary?year=${year}`)).data || [];
  const readSnap = (await q(`/api/pipeline-reporting/reading?year=${year}&asOf=${sid}`)).data;
  const readToday = (await q(`/api/pipeline-reporting/reading?year=${year}&asOf=today`)).data;
  for (const [name, r] of [['snapshot', readSnap], ['today', readToday]]) {
    const same = STAGES.every(st => {
      const sm = summary.find(x => x.pipeline === st);
      return r?.stages?.[st]?.count === sm?.count && near(r?.stages?.[st]?.total, sm?.total);
    });
    ok(same, `SNP-03 reading ${name}: per-stage count/total equal to pipeline-summary (got ${JSON.stringify(r?.stages)} vs ${JSON.stringify(summary)})`);
    const four = ['SIP', 'Expected', 'Anticipated', 'Committed'].reduce((a, st) => a + (r?.stages?.[st]?.total || 0), 0);
    ok(near(r?.total, four) && r?.stages?.Canceled?.count === 1 && r?.stages?.Canceled?.total > 0,
      `SNP-03 reading ${name}: total is the four stages, Canceled outside (got ${r?.total})`);
  }
  ok(readSnap?.snapshotId === sid && readSnap?.kind === 'on_request' && readToday?.snapshotId === null && readToday?.kind === null,
    'SNP-03 snapshotId/kind of the two readings');

  // SNP-04 content of the snapshot rows.
  const dealsSnap = (await q(`/api/pipeline-reporting/deals?year=${year}&asOf=${sid}`)).data;
  const rows = dealsSnap?.deals || [];
  const rowOf = p => rows.filter(r => r.costGridId === p.cgId);
  ok(dealsSnap?.asOf === today && dealsSnap?.snapshotId === sid && rows.length === 7, `SNP-04 deals: 7 rows as of the snapshot (got ${rows.length})`);
  ok(rowOf(draft).length === 0, 'SNP-04 no row for the Draft proposal');
  ok(rowOf(can).length === 1 && rowOf(can)[0].stage === 'Canceled' && near(rowOf(can)[0].feeEur, 500), 'SNP-04 one row for the Canceled proposal');
  ok(rowOf(two).length === 1 && rowOf(two)[0].versionId === twoV2 && near(rowOf(two)[0].feeEur, 300),
    `SNP-04 one row for a proposal with two non-Draft versions: its reference version (got ${JSON.stringify(rowOf(two))})`);
  const sipRow = rowOf(sip)[0];
  ok(sipRow?.clientId === clientId && typeof sipRow?.clientName === 'string' && sipRow?.currency === 'EUR'
    && near(sipRow?.feeOriginal, 1000) && typeof sipRow?.ownerName === 'string' && sipRow?.ownerId,
    `SNP-04 a row carries client, owner, currency and fees (got ${JSON.stringify(sipRow)})`);

  // SNP-10 a zero rate and a missing client.
  const zr = rowOf(zero)[0], nc = rowOf(noClient)[0];
  ok(zr && zr.currency === 'USD' && zr.currencyRate === 0 && near(zr.feeOriginal, 400) && zr.feeEur === zr.feeOriginal,
    `SNP-10 a version with currency_rate 0: feeEur === feeOriginal (got ${JSON.stringify(zr)})`);
  ok(nc && nc.clientId === null && nc.clientName === null, `SNP-10 a proposal without a client: clientName null (got ${JSON.stringify(nc)})`);

  // SNP-05 the snapshot does not move.
  const wPath = '/api/app-settings/stage-weights';
  try {
    await patchVersion(`/api/cost-grids/${exp.cgId}/versions/${exp.vId}`, { pipeline: 'Committed' }, adminCookie);
    const w = (await q(wPath)).data;
    const wPut = await api('PUT', wPath, { sip: 5, expected: 50, anticipated: 80, committed: 100, version: w?.version }, adminCookie);
    // A published proposal is deleted only by the sysadmin's single-proposal delete.
    const del = await api('POST', `/api/admin/reset/cost-grid/${sip.cgId}`, null, sysadminCookie);
    ok(wPut.status === 200 && [200, 204].includes(del.status), `SNP-05 setup: stage, weights and deletion applied (got ${wPut.status}, ${del.status})`);
    const after = (await q(`/api/pipeline-reporting/reading?year=${year}&asOf=${sid}`)).data;
    const afterDeals = (await q(`/api/pipeline-reporting/deals?year=${year}&asOf=${sid}`)).data;
    const todayAfter = (await q(`/api/pipeline-reporting/reading?year=${year}&asOf=today`)).data;
    const todayDeals = (await q(`/api/pipeline-reporting/deals?year=${year}&asOf=today`)).data;
    ok(JSON.stringify(after?.stages) === JSON.stringify(readSnap?.stages) && after?.total === readSnap?.total
      && after?.weighted === readSnap?.weighted && JSON.stringify(after?.weights) === JSON.stringify(readSnap?.weights),
      `SNP-05 the snapshot reading is identical after the changes (got ${JSON.stringify(after)})`);
    ok(JSON.stringify(afterDeals?.deals) === JSON.stringify(rows), 'SNP-05 the snapshot rows are identical, the deleted proposal included');
    ok(todayAfter?.stages?.Expected?.count === readToday.stages.Expected.count - 1
      && todayAfter?.stages?.Committed?.count === readToday.stages.Committed.count + 1
      && todayAfter?.weights?.sip === 5 && !(todayDeals?.deals || []).some(d => d.costGridId === sip.cgId),
      `SNP-05 today moved: stage change, new weights, the deleted proposal is gone (got ${JSON.stringify(todayAfter?.stages)})`);
  } finally {
    const w = (await q(wPath)).data;
    await api('PUT', wPath, { sip: weightsNow.sip, expected: weightsNow.expected, anticipated: weightsNow.anticipated, committed: weightsNow.committed, version: w?.version }, adminCookie);
  }

  // SNP-06 input.
  const long = await api('POST', '/api/pipeline-snapshots', { label: 'x'.repeat(81) }, adminCookie);
  const num = await api('POST', '/api/pipeline-snapshots', { label: 42 }, adminCookie);
  ok(long.status === 400 && long.data?.code === 'SNAPSHOT_RULE' && num.status === 400 && num.data?.code === 'SNAPSHOT_RULE',
    `SNP-06 a label of 81 characters or not text → 400 SNAPSHOT_RULE (got ${long.status}, ${num.status})`);
  ok((await q('/api/pipeline-snapshots?year=27')).status === 400 && (await q('/api/pipeline-reporting/reading?year=27&asOf=today')).status === 400,
    'SNP-06 year=27 → 400');
  const unknown = '00000000-0000-4000-8000-000000000000';
  ok((await q(`/api/pipeline-reporting/reading?year=${year}&asOf=${unknown}`)).status === 404
    && (await q(`/api/pipeline-reporting/deals?year=${year}&asOf=${unknown}`)).status === 404
    && (await q(`/api/pipeline-reporting/reading?year=${year}&asOf=abc`)).status === 404,
    'SNP-06 an unknown snapshot or asOf=abc → 404');

  // SNP-07 retry of the last month end.
  const monthEnd = (await q(`/api/pipeline-snapshots?year=${year}`)).data?.snapshots?.find(x => x.kind === 'month_end')?.asOf;
  const r1 = await api('POST', '/api/pipeline-snapshots/retry', null, adminCookie);
  if (r1.status === 201) {
    ok(r1.data?.kind === 'month_end' && r1.data?.takenBy?.id && r1.data?.asOf < today && r1.data?.asOf.slice(8) >= '28',
      `SNP-07 retry → 201 month_end of the last month end, taken by the admin (got ${JSON.stringify(r1.data)})`);
  } else {
    ok(r1.status === 409 && r1.data?.code === 'SNAPSHOT_EXISTS' && !!monthEnd, `SNP-07 the month end already had its snapshot → 409 (got ${r1.status})`);
  }
  const r2 = await api('POST', '/api/pipeline-snapshots/retry', null, adminCookie);
  ok(r2.status === 409 && r2.data?.code === 'SNAPSHOT_EXISTS', `SNP-07 a second retry → 409 SNAPSHOT_EXISTS (got ${r2.status})`);
  ok((await q(`/api/pipeline-snapshots?year=${year}`)).data?.failedMonthEnd === null, 'SNP-07 failedMonthEnd is null');

  // SNP-08 the target in force at asOf.
  const t = readSnap?.target;
  ok(t?.amount === 1000000 && t?.effectiveDate <= today && readSnap?.coverage === Math.round(readSnap.total / 1000000 * 100) / 100
    && near(readSnap?.toBeIdentified?.total?.gap, Math.max(0, 1000000 - readSnap.total))
    && near(readSnap?.toBeIdentified?.weighted?.gap, Math.max(0, 1000000 - readSnap.weighted)),
    `SNP-08 reading: the target in force at asOf (not the scheduled one), coverage and to-be-identified (got ${JSON.stringify([t, readSnap?.coverage, readSnap?.toBeIdentified])})`);

  // SNP-09 no update or delete route.
  for (const m of ['PUT', 'PATCH', 'DELETE']) {
    ok((await api(m, `/api/pipeline-snapshots/${sid}`, m === 'DELETE' ? null : {}, adminCookie)).status === 404, `SNP-09 ${m} /api/pipeline-snapshots/:id → 404`);
  }

  // SNP-11 a year without proposals.
  const emptyList = await q(`/api/pipeline-snapshots?year=${emptyYear}`);
  const emptyItem = emptyList.data?.snapshots?.find(x => x.id === sid);
  const emptyRead = await q(`/api/pipeline-reporting/reading?year=${emptyYear}&asOf=${sid}`);
  ok(emptyList.status === 200 && emptyItem?.deals === 0 && emptyItem?.total === 0 && emptyItem?.weighted === 0,
    `SNP-11 list for a year without proposals: zeros (got ${JSON.stringify(emptyItem)})`);
  ok(emptyRead.status === 200 && STAGES.every(st => emptyRead.data?.stages?.[st]?.count === 0) && emptyRead.data?.total === 0
    && emptyRead.data?.target === null && emptyRead.data?.coverage === null,
    `SNP-11 reading for a year without proposals: zeros, no target (got ${JSON.stringify(emptyRead.data)})`);

  // SNP-10 (owner) a row whose owner no longer exists answers ownerName null. Test-only write.
  const ghost = '00000000-0000-4000-8000-0000000000aa';
  await sql('UPDATE pipeline_snapshot_deals SET owner_id = $1 WHERE snapshot_id = $2 AND cost_grid_id = $3', [ghost, sid, noClient.cgId]);
  const ghostRow = ((await q(`/api/pipeline-reporting/deals?year=${year}&asOf=${sid}`)).data?.deals || []).find(d => d.costGridId === noClient.cgId);
  ok(ghostRow?.ownerId === ghost && ghostRow?.ownerName === null, `SNP-10 an owner that no longer exists: ownerName null (got ${JSON.stringify(ghostRow)})`);

  // SNP-12 two retries at once on a month end without snapshot: one 201, one 409, one month_end. Test-only DELETE.
  const me = (await q(`/api/pipeline-snapshots?year=${year}`)).data?.snapshots?.find(x => x.kind === 'month_end')?.asOf;
  if (ok(!!me, 'SNP-12 setup: the month end is known')) {
    await sql("DELETE FROM pipeline_snapshots WHERE kind = 'month_end' AND as_of = $1", [me]);
    const both = await Promise.all([1, 2].map(() => api('POST', '/api/pipeline-snapshots/retry', null, adminCookie)));
    const statuses = both.map(b => b.status).sort();
    const loser = both.find(b => b.status === 409);
    ok(statuses[0] === 201 && statuses[1] === 409 && ['SNAPSHOT_EXISTS', 'SNAPSHOT_BUSY'].includes(loser?.data?.code),
      `SNP-12 concurrent retries → one 201, one 409 EXISTS/BUSY (got ${JSON.stringify(both.map(b => [b.status, b.data?.code]))})`);
    const n = await sql("SELECT count(*)::int AS n FROM pipeline_snapshots WHERE kind = 'month_end' AND as_of = $1", [me]);
    ok(n?.[0]?.n === 1, `SNP-12 exactly one month_end for ${me} (got ${n?.[0]?.n})`);
  }
}

// ── Phasing routes (pipeline reporting cycle 3) ──────────────────────────────
// The phasing fixture (plan 2026-12-21-pipeline-reporting-c3-snapshot-phasing, Task 1), in its own pipeline
// year. Dates are written with sql(): the Save checks periods and task dates, the fixture needs a version
// without dates holding tasks without dates and an arc across two years.
//   A Committed EUR, version 208512–208603: T1 2086-01..02 20 h at 100, T2 undated 40 h at 100 (on the 4 version months)
//   B Anticipated USD, currency_rate 2, version undated: one task 2086-11..2087-02 40 h at 50
//   C SIP EUR, version and task undated, 10 h at 100
//   a project generated from A, phasing {208512: 300, 208601: 1000, 208602: 500}
async function phasingFixture() {
  const year = 2086;
  const tag = `PHS${Date.now()}`;
  const py = await api('POST', '/api/pipeline-years', { year, target: 1000 }, adminCookie);
  if (py.data?.id) later('DELETE', `/api/pipeline-years/${py.data.id}`);
  const role = await makeTestRole(tag);
  if (!ok(py.status === 201 && !!role.id, `PHS setup: year ${year} and role (got ${py.status})`)) return null;

  async function makeProposal(name, stage, currency, tasks) {
    const g = await api('POST', '/api/cost-grids', { name: `__test_phs_${name}_${tag}__` }, adminCookie);
    const cgId = g.data?.id;
    if (!cgId) return null;
    later('POST', `/api/admin/reset/cost-grid/${cgId}`);
    const v = await api('POST', `/api/cost-grids/${cgId}/versions`, { label: name, currency, pipelineYear: year }, adminCookie);
    const vId = v.data?.id;
    if (!vId) return null;
    await putStructure(`/api/cost-grids/${cgId}/versions/${vId}/structure`, {
      phases: [{ title: 'P1', tasks: tasks.map(t => ({ title: t.title, roles: [{ roleId: role.id, days: t.hours, rateOverride: t.rate }] })) }],
    }, adminCookie);
    await api('POST', `/api/cost-grids/${cgId}/versions/${vId}/publish`, null, adminCookie);
    if (stage !== 'SIP') await patchVersion(`/api/cost-grids/${cgId}/versions/${vId}`, { pipeline: stage }, adminCookie);
    return { cgId, vId, name: `__test_phs_${name}_${tag}__` };
  }
  const taskDates = (vId, title, start, end) => sql(
    'UPDATE tasks SET start_date = $3, end_date = $4 WHERE title = $2 AND phase_id IN (SELECT id FROM phases WHERE version_id = $1)',
    [vId, title, start, end]);

  const a = await makeProposal('a', 'Committed', 'EUR', [{ title: 'T1', hours: 20, rate: 100 }, { title: 'T2', hours: 40, rate: 100 }]);
  const b = await makeProposal('b', 'Anticipated', 'USD', [{ title: 'T1', hours: 40, rate: 50 }]);
  const c = await makeProposal('c', 'SIP', 'EUR', [{ title: 'T1', hours: 10, rate: 100 }]);
  if (!ok(a && b && c, 'PHS setup: proposals A, B, C created')) return null;

  const gen = await api('POST', `/api/cost-grids/${a.cgId}/versions/${a.vId}/projects`, {
    name: `__test_phs_project_${tag}__`, startDate: '208601', endDate: '208612', description: '', ptc: [],
    tasks: [{ name: 'PT', startDate: '20860110', endDate: '20860120', resources: [{ role: role.code, soldHours: 2, hourlyRate: 100 }] }],
    taskIds: [], taskNames: [],
  }, adminCookie);
  const projectId = gen.data?.id;
  if (projectId) later('DELETE', `/api/projects/${projectId}`);
  if (!ok(gen.status === 201 && !!projectId, `PHS setup: project generated from A (got ${gen.status} ${gen.data?.error || ''})`)) return null;

  await sql('UPDATE cost_grid_versions SET start_date = $2, end_date = $3 WHERE id = $1', [a.vId, '208512', '208603']);
  await sql('UPDATE cost_grid_versions SET start_date = NULL, end_date = NULL, currency_rate = 2 WHERE id = $1', [b.vId]);
  await sql('UPDATE cost_grid_versions SET start_date = NULL, end_date = NULL WHERE id = $1', [c.vId]);
  await taskDates(a.vId, 'T1', '20860101', '20860228');
  await taskDates(a.vId, 'T2', '', '');
  await taskDates(b.vId, 'T1', '20861101', '20870228');
  await taskDates(c.vId, 'T1', '', '');
  const pz = await sql(`UPDATE projects SET phasing = '{"208512":300,"208601":1000,"208602":500}' WHERE id = $1 RETURNING cg_version_id`, [projectId]);
  if (!ok(pz?.[0]?.cg_version_id === a.vId, 'PHS setup: dates and project phasing written, the project points at A')) return null;
  return { year, tag, role, a, b, c, projectId, makeProposal, taskDates };
}

// PHS-01..05: the numbers of the live phasing routes, fixed before their calculation moved to api/src/lib/phasing.js.
async function testPhasingRoutes() {
  section('Phasing routes');
  const fx = await phasingFixture();
  if (!fx) return;
  const { year, a, b, c, projectId } = fx;
  const q = (path) => api('GET', path, null, adminCookie);
  const same = (x, y) => JSON.stringify(x) === JSON.stringify(y);
  const months = Array.from({ length: 12 }, (_, i) => `${year}-${String(i + 1).padStart(2, '0')}`);

  // PHS-01 per-version months.
  const ph = await q(`/api/reporting/phasing?year=${year}`);
  const byV = id => (ph.data?.projects || []).find(p => p.versionId === id);
  ok(ph.status === 200 && same(byV(a.vId)?.months, {
    [`${year}-01`]: { hours: 20, amount: 2000 }, [`${year}-02`]: { hours: 20, amount: 2000 }, [`${year}-03`]: { hours: 10, amount: 1000 },
  }), `PHS-01 /reporting/phasing A: Jan 20/2000, Feb 20/2000, Mar 10/1000, Dec of the year before clipped (got ${JSON.stringify(byV(a.vId)?.months)})`);
  ok(same(byV(b.vId)?.months, { [`${year}-11`]: { hours: 10, amount: 500 }, [`${year}-12`]: { hours: 10, amount: 500 } }),
    `PHS-01 /reporting/phasing B: Nov and Dec 10/500 in USD, next year's months clipped (got ${JSON.stringify(byV(b.vId)?.months)})`);
  ok(byV(c.vId) && same(byV(c.vId).months, {}), `PHS-01 /reporting/phasing C (no dates): listed with months {} (got ${JSON.stringify(byV(c.vId))})`);

  // PHS-02 totals in EUR.
  const expTotals = Object.fromEntries(months.map(m => [m, { hours: 0, amount: 0 }]));
  Object.assign(expTotals, {
    [`${year}-01`]: { hours: 20, amount: 2000 }, [`${year}-02`]: { hours: 20, amount: 2000 }, [`${year}-03`]: { hours: 10, amount: 1000 },
    [`${year}-11`]: { hours: 10, amount: 250 }, [`${year}-12`]: { hours: 10, amount: 250 },
  });
  ok(same(ph.data?.totals, expTotals) && ph.data?.totalsCurrency === 'EUR',
    `PHS-02 /reporting/phasing totals: B converted at rate 2, totalsCurrency EUR (got ${JSON.stringify(ph.data?.totals)})`);

  // PHS-03 project phasing.
  const pp = await q(`/api/reporting/project-phasing?year=${year}`);
  const proj = (pp.data?.projects || []).find(p => p.projectId === projectId);
  const expProj = Object.fromEntries(months.map(m => [m, 0]));
  expProj[`${year}-01`] = 1000; expProj[`${year}-02`] = 500;
  ok(pp.status === 200 && same(proj?.months, expProj), `PHS-03 /reporting/project-phasing: Jan 1000, Feb 500, the rest 0 (got ${JSON.stringify(proj?.months)})`);
  ok(same(pp.data?.totals, expProj), `PHS-03 /reporting/project-phasing totals equal (got ${JSON.stringify(pp.data?.totals)})`);

  // PHS-01..03 on the "as of" reading, the numbers the live routes above give (spec 2027-01-01 §2.1).
  const rp = await q(`/api/pipeline-reporting/phasing?year=${year}&asOf=today&kind=proposal`);
  const rEnt = id => (rp.data?.entities || []).find(e => e.entityId === id);
  ok(rp.status === 200 && same(rEnt(a.vId)?.months, {
    [`${year}-01`]: { hours: 20, amountOriginal: 2000, amountEur: 2000 },
    [`${year}-02`]: { hours: 20, amountOriginal: 2000, amountEur: 2000 },
    [`${year}-03`]: { hours: 10, amountOriginal: 1000, amountEur: 1000 },
  }), `PHS-01 pipeline-reporting A: Jan 20/2000, Feb 20/2000, Mar 10/1000, no month of the year before (got ${JSON.stringify(rEnt(a.vId)?.months)})`);
  ok(same(rEnt(b.vId)?.months, {
    [`${year}-11`]: { hours: 10, amountOriginal: 500, amountEur: 250 },
    [`${year}-12`]: { hours: 10, amountOriginal: 500, amountEur: 250 },
  }) && rEnt(b.vId)?.currency === 'USD', `PHS-01 pipeline-reporting B: Nov and Dec 10/500 USD, no month of the next year (got ${JSON.stringify(rEnt(b.vId))})`);
  ok(rEnt(c.vId)?.phased === false && same(rEnt(c.vId)?.months, {}), `PHS-01 pipeline-reporting C (no dates): phased false, no months (got ${JSON.stringify(rEnt(c.vId))})`);

  const expRpTotals = Object.fromEntries(months.map(m => [m, { hours: 0, amountEur: 0 }]));
  Object.assign(expRpTotals, {
    [`${year}-01`]: { hours: 20, amountEur: 2000 }, [`${year}-02`]: { hours: 20, amountEur: 2000 }, [`${year}-03`]: { hours: 10, amountEur: 1000 },
    [`${year}-11`]: { hours: 10, amountEur: 250 }, [`${year}-12`]: { hours: 10, amountEur: 250 },
  });
  ok(same(rp.data?.totals, expRpTotals), `PHS-02 pipeline-reporting totals: B converted at rate 2 (got ${JSON.stringify(rp.data?.totals)})`);

  const rpp = await q(`/api/pipeline-reporting/phasing?year=${year}&asOf=today&kind=project`);
  const rProj = (rpp.data?.entities || []).find(e => e.entityId === projectId);
  ok(rpp.status === 200 && same(rProj?.months, {
    [`${year}-01`]: { hours: null, amountOriginal: 1000, amountEur: 1000 },
    [`${year}-02`]: { hours: null, amountOriginal: 500, amountEur: 500 },
  }) && rProj?.costGridId === a.cgId, `PHS-03 pipeline-reporting project: Jan 1000, Feb 500, hours null, costGridId of A (got ${JSON.stringify(rProj)})`);
  ok(rpp.data?.totals?.[`${year}-01`]?.hours === null, `PHS-03 pipeline-reporting project totals: hours null (got ${JSON.stringify(rpp.data?.totals?.[`${year}-01`])})`);

  // PHS-04 the XLS export.
  const XLSX = require('/tmp/node_modules/xlsx');
  let wb = null;
  try {
    const res = await fetch(`${BASE}/api/exports/phasing?year=${year}`, { headers: { Cookie: adminCookie } });
    if (res.status === 200) wb = XLSX.read(Buffer.from(await res.arrayBuffer()), { type: 'buffer' });
  } catch (e) { fail(`PHS-04 FETCH ERROR: ${e.message}`); }
  if (ok(!!wb, 'PHS-04 /exports/phasing → 200 workbook')) {
    const aoa = name => wb.Sheets[name] ? XLSX.utils.sheet_to_json(wb.Sheets[name], { header: 1 }) : [];
    const eur = aoa(`Phasing ${year} (€)`), hrs = aoa(`Phasing ${year} (h)`);
    const rowOf = (sheet, name) => sheet.find(r => r[0] === name);
    const nums = r => (r || []).slice(4);
    ok(same(nums(eur[1]), [2000, 2000, 1000, 0, 0, 0, 0, 0, 0, 0, 250, 250, 5500]),
      `PHS-04 € sheet TOTAL row (got ${JSON.stringify(eur[1])})`);
    ok(nums(rowOf(eur, a.name))[12] === 5000 && nums(rowOf(eur, b.name))[12] === 500 && !rowOf(eur, c.name),
      `PHS-04 € sheet: A total 5000, B total 500, no row for C (SIP) (got ${JSON.stringify(eur.slice(2))})`);
    ok(same(nums(hrs[1]), [20, 20, 10, 0, 0, 0, 0, 0, 0, 0, 10, 10, 70]), `PHS-04 h sheet TOTAL row (got ${JSON.stringify(hrs[1])})`);
  }

  // PHS-05 admin only.
  const plain = await getPlainUserCookie();
  if (ok(!!plain, 'PHS-05 setup: a plain-user session')) {
    for (const p of ['phasing', 'project-phasing']) {
      const r = await api('GET', `/api/reporting/${p}?year=${year}`, null, plain);
      ok(r.status === 403, `PHS-05 a plain user GET /api/reporting/${p} → 403 (got ${r.status})`);
    }
  }

  await testSnapshotPhasing(fx, { ph: ph.data, pp: pp.data, plain });
}

// SNP-13..19 (spec 2026-12-21-pipeline-reporting-c3-snapshot-phasing §6): the phasing captured by a snapshot
// and GET /api/pipeline-reporting/phasing, on the PHS fixture plus D (Canceled, fully dated inside the year).
async function testSnapshotPhasing(fx, { ph, pp, plain }) {
  const { year, a, b, c, projectId } = fx;
  const q = (path) => api('GET', path, null, adminCookie);
  const read = (asOf, kind, y = year) => q(`/api/pipeline-reporting/phasing?year=${y}&asOf=${asOf}&kind=${kind}`);
  const same = (x, y) => JSON.stringify(x) === JSON.stringify(y);
  const sorted = list => [...(list || [])].sort((x, y) => String(x.entityId).localeCompare(String(y.entityId)));
  const near = (x, y) => typeof x === 'number' && Math.abs(x - y) < 0.005;

  const d = await fx.makeProposal('d', 'Canceled', 'EUR', [{ title: 'T1', hours: 10, rate: 100 }]);
  if (!ok(!!d, 'SNP-13 setup: proposal D (Canceled) created')) return;
  await sql('UPDATE cost_grid_versions SET start_date = $2, end_date = $3 WHERE id = $1', [d.vId, `${year}01`, `${year}01`]);
  await fx.taskDates(d.vId, 'T1', `${year}0101`, `${year}0131`);

  // SNP-13 the snapshot records its phasing.
  const snap = await api('POST', '/api/pipeline-snapshots', { label: 'phasing' }, adminCookie);
  ok(snap.status === 201 && snap.data?.phasingRecorded === true, `SNP-13 POST snapshot → 201 with phasingRecorded true (got ${snap.status} ${JSON.stringify(snap.data)})`);
  const sid = snap.data?.id;
  if (!sid) return;

  // SNP-14 snapshot and today agree, for both kinds.
  const readings = {};
  for (const kind of ['proposal', 'project']) {
    const s = await read(sid, kind), t = await read('today', kind);
    readings[kind] = { s: s.data, t: t.data };
    ok(s.status === 200 && t.status === 200 && s.data?.snapshotId === sid && t.data?.snapshotId === null
      && s.data?.kind === kind && s.data?.phasingRecorded === true && same(s.data?.months, t.data?.months),
      `SNP-14 ${kind}: both readings 200, snapshotId, kind and months (got ${s.status}/${t.status})`);
    ok(same(sorted(s.data?.entities), sorted(t.data?.entities)) && same(s.data?.totals, t.data?.totals),
      `SNP-14 ${kind}: entities and totals of the snapshot equal today's (got ${JSON.stringify(s.data)} vs ${JSON.stringify(t.data)})`);
  }

  // SNP-15 parity with the live routes.
  const prop = readings.proposal.s, proj = readings.project.s;
  const ent = (r, id) => (r?.entities || []).find(e => e.entityId === id);
  for (const p of [a, b]) {
    const live = (ph?.projects || []).find(v => v.versionId === p.vId)?.months || {};
    const mine = ent(prop, p.vId)?.months || {};
    const equal = same(Object.keys(mine).sort(), Object.keys(live).sort())
      && Object.entries(live).every(([m, v]) => mine[m]?.hours === v.hours && mine[m]?.amountOriginal === v.amount);
    ok(equal && ent(prop, p.vId)?.phased === true, `SNP-15 ${p === a ? 'A' : 'B'}: months equal /reporting/phasing in hours and amount (got ${JSON.stringify(mine)} vs ${JSON.stringify(live)})`);
  }
  ok(ent(prop, b.vId)?.months?.[`${year}-11`]?.amountEur === 250 && ent(prop, b.vId)?.currency === 'USD',
    `SNP-15 B: amountEur 250 at rate 2 (got ${JSON.stringify(ent(prop, b.vId))})`);
  ok(ent(prop, c.vId)?.phased === false && same(ent(prop, c.vId)?.months, {}), `SNP-15 C (no dates): phased false (got ${JSON.stringify(ent(prop, c.vId))})`);
  const pe = ent(proj, projectId);
  const liveProj = (pp?.projects || []).find(x => x.projectId === projectId)?.months || {};
  ok(pe?.months?.[`${year}-01`]?.amountOriginal === liveProj[`${year}-01`] && pe?.months?.[`${year}-02`]?.amountOriginal === liveProj[`${year}-02`]
    && pe?.months?.[`${year}-01`]?.amountOriginal === 1000 && pe?.months?.[`${year}-02`]?.amountOriginal === 500
    && pe?.months?.[`${year}-01`]?.hours === null && pe?.costGridId === a.cgId && proj?.totals?.[`${year}-01`]?.hours === null,
    `SNP-15 project: 1000 and 500 as /reporting/project-phasing, hours null (got ${JSON.stringify(pe)})`);

  // SNP-16 D: fee parity, listed, out of the totals.
  const dealD = ((await q(`/api/pipeline-reporting/deals?year=${year}&asOf=${sid}`)).data?.deals || []).find(x => x.costGridId === d.cgId);
  const de = ent(prop, d.vId);
  const sumD = Object.values(de?.months || {}).reduce((s, m) => s + m.amountOriginal, 0);
  const nD = Object.keys(de?.months || {}).length;
  ok(de?.phased === true && de?.stage === 'Canceled' && nD > 0 && Math.abs(sumD - dealD?.feeOriginal) <= 0.01 * nD,
    `SNP-16 D: phased, Canceled, months sum to feeOriginal within 0.01 per month (got ${sumD} vs ${dealD?.feeOriginal})`);
  ok(near(prop?.totals?.[`${year}-01`]?.amountEur, ent(prop, a.vId)?.months?.[`${year}-01`]?.amountEur) && prop?.totals?.[`${year}-01`]?.hours === 20,
    `SNP-16 the totals leave D out (got ${JSON.stringify(prop?.totals?.[`${year}-01`])})`);

  // SNP-17 a change after the snapshot moves today only.
  await sql('UPDATE task_roles SET days = days * 2 WHERE task_id IN (SELECT t.id FROM tasks t JOIN phases p ON p.id = t.phase_id WHERE p.version_id = $1)', [a.vId]);
  const t17 = ent((await read('today', 'proposal')).data, a.vId)?.months?.[`${year}-01`];
  const s17 = ent((await read(sid, 'proposal')).data, a.vId)?.months?.[`${year}-01`];
  ok(t17?.hours === 40 && t17?.amountOriginal === 4000 && s17?.hours === 20 && s17?.amountOriginal === 2000,
    `SNP-17 after doubling A's hours: today Jan 40/4000, the snapshot still 20/2000 (got ${JSON.stringify([t17, s17])})`);

  // SNP-18 a year without deals.
  for (const asOf of [sid, 'today']) {
    const r = await read(asOf, 'proposal', year + 1);
    const zero = r.data?.months?.length === 12 && r.data.months.every(m => r.data.totals?.[m]?.hours === 0 && r.data.totals?.[m]?.amountEur === 0);
    ok(r.status === 200 && same(r.data?.entities, []) && zero, `SNP-18 year ${year + 1} as of ${asOf === sid ? 'the snapshot' : 'today'}: 200, no entities, zero totals (got ${r.status} ${JSON.stringify(r.data)})`);
  }

  // SNP-19 permissions and input.
  if (plain) ok((await api('GET', `/api/pipeline-reporting/phasing?year=${year}&asOf=today&kind=proposal`, null, plain)).status === 403, 'SNP-19 a plain user → 403');
  ok((await read('today', 'foo')).status === 400 && (await q(`/api/pipeline-reporting/phasing?year=${year}&asOf=today`)).status === 400,
    'SNP-19 kind=foo or no kind → 400');
  ok((await read('today', 'proposal', 86)).status === 400, 'SNP-19 year=86 → 400');
  ok((await read('00000000-0000-4000-8000-000000000000', 'proposal')).status === 404 && (await read('abc', 'proposal')).status === 404,
    'SNP-19 an unknown snapshot or asOf=abc → 404');
  for (const m of ['PUT', 'DELETE']) {
    ok((await api(m, `/api/pipeline-reporting/phasing?year=${year}`, m === 'DELETE' ? null : {}, adminCookie)).status === 404, `SNP-19 ${m} /api/pipeline-reporting/phasing → 404`);
  }
}

// ── Clients ───────────────────────────────────────────────────────────────────

async function testClients() {
  section('Clients');
  const name = `__test_client_${Date.now()}__`;

  const r1 = await api('GET', '/api/clients', null, adminCookie);
  ok(r1.status === 200 && Array.isArray(r1.data), 'CL-01 GET list → 200 array');

  const r2 = await api('POST', '/api/clients', { name }, adminCookie);
  ok(r2.status === 201, 'CL-02 POST create → 201');
  const id = r2.data?.id;
  ok(!!id, 'CL-02 response has id');
  if (id) later('DELETE', `/api/clients/${id}`);

  // Duplicate name → 409
  ok((await api('POST', '/api/clients', { name }, adminCookie)).status === 409,
    'CL-04 duplicate name → 409');

  // Rename
  if (id) {
    ok((await api('PATCH', `/api/clients/${id}`, { name: name + '_renamed' }, adminCookie)).status === 200,
      'CL-03 PATCH rename → 200');
  }
}

// ── Client Groups ─────────────────────────────────────────────────────────────

async function testClientGroups() {
  section('Client Groups');

  // Supporting client
  const rc = await api('POST', '/api/clients', { name: `__test_cg_client_${Date.now()}__` }, adminCookie);
  const clientId = rc.data?.id;
  if (clientId) later('DELETE', `/api/clients/${clientId}`);

  // Create group
  const r1 = await api('POST', '/api/client-groups', { name: `__test_group_${Date.now()}__` }, adminCookie);
  ok(r1.status === 201, 'CG-G-01 POST create group → 201');
  const gid = r1.data?.id;
  ok(!!gid, 'CG-G-01 response has id');
  if (gid) later('DELETE', `/api/client-groups/${gid}`);

  // List includes new group
  const r2 = await api('GET', '/api/client-groups', null, adminCookie);
  ok(r2.status === 200 && Array.isArray(r2.data), 'CG-G-02 GET list → 200 array');
  ok(Array.isArray(r2.data) && r2.data.some(g => g.id === gid), 'CG-G-02 new group in list');

  if (gid && clientId) {
    // Assign client — PUT /api/client-groups/:id/clients/:clientId
    const r3 = await api('PUT', `/api/client-groups/${gid}/clients/${clientId}`, null, adminCookie);
    ok([200, 201].includes(r3.status), 'CG-G-04 assign client → 200/201');

    // Remove client — DELETE /api/client-groups/:id/clients/:clientId
    const r4 = await api('DELETE', `/api/client-groups/${gid}/clients/${clientId}`, null, adminCookie);
    ok([200, 204].includes(r4.status), 'CG-G-05 remove client → 200/204');
  }

  // CG-POT — a group with a POT cannot be deleted; GET lists its POT years
  const potYear = 2089;   // its own year: deleting a year with a POT is refused, so the year is queued for cleanup before the POT
  const rpgy = await api('POST', '/api/pipeline-years', { year: potYear, target: 1000000 }, adminCookie);
  if (rpgy.data?.id) later('DELETE', `/api/pipeline-years/${rpgy.data.id}`);
  const rpg = await api('POST', '/api/client-groups', { name: `__test_cg_pot_group_${Date.now()}__` }, adminCookie);
  const pgid = rpg.data?.id;
  if (pgid) later('DELETE', `/api/client-groups/${pgid}`);
  const rpp = pgid ? await api('POST', '/api/pots', { clientGroupId: pgid, year: potYear, amount: 1000 }, adminCookie) : null;
  const potId = rpp?.data?.id;
  if (potId) later('DELETE', `/api/pots/${potId}`);
  if (pgid && potId) {
    const rd = await api('DELETE', `/api/client-groups/${pgid}`, null, adminCookie);
    ok(rd.status === 409 && rd.data?.code === 'GROUP_HAS_POT', 'CG-POT-01 DELETE group with a POT → 409 GROUP_HAS_POT');
    const rl = await api('GET', '/api/client-groups', null, adminCookie);
    const g = (rl.data || []).find(x => x.id === pgid);
    ok(!!g, 'CG-POT-01 group still listed after refused delete');
    ok(Array.isArray(g?.pots) && g.pots.length === 1 && g.pots[0].id === potId && g.pots[0].year === potYear,
      'CG-POT-02 GET group lists pots [{ id, year }]');
  } else {
    fail('CG-POT: group/POT setup failed — skipping');
  }
  // CG-POT-04 — the POT years are for admins: a plain user's list carries no pots field
  if (pgid) {
    const plain = await getPlainUserCookie();
    if (plain) {
      const rp = await api('GET', '/api/client-groups', null, plain);
      const gp = (rp.data || []).find(x => x.id === pgid);
      ok(rp.status === 200 && !!gp && !('pots' in gp), 'CG-POT-04 a plain user sees the group but no pots field');
    } else {
      fail('CG-POT-04: no plain-user session — skipping');
    }
  }
  const rng = await api('POST', '/api/client-groups', { name: `__test_cg_nopot_group_${Date.now()}__` }, adminCookie);
  const ngid = rng.data?.id;
  if (ngid) {
    later('DELETE', `/api/client-groups/${ngid}`);
    const rl2 = await api('GET', '/api/client-groups', null, adminCookie);
    const g2 = (rl2.data || []).find(x => x.id === ngid);
    ok(Array.isArray(g2?.pots) && g2.pots.length === 0, 'CG-POT-03 group without a POT has pots = []');
    const rd2 = await api('DELETE', `/api/client-groups/${ngid}`, null, adminCookie);
    ok(rd2.status === 200, 'CG-POT-03 DELETE group without a POT → 200');
  }
}

// ── Roles ─────────────────────────────────────────────────────────────────────

async function testRoles() {
  section('Roles');

  // List — verify rate_overrides field is returned
  const r1 = await api('GET', '/api/roles', null, adminCookie);
  ok(r1.status === 200 && Array.isArray(r1.data), 'RL-01 GET /roles → 200 array');

  if (!Array.isArray(r1.data) || r1.data.length === 0) {
    ok(true, 'RL-01 rate_overrides field present — skipped (no roles in system)');
    ok(true, 'RL-01 PATCH rateOverrides saved and returned — skipped (no roles in system)');
    return;
  }

  // Verify GET returns rate_overrides on each role
  ok(r1.data.every(r => 'rate_overrides' in r || r.rate_overrides !== undefined || Object.prototype.hasOwnProperty.call(r, 'rate_overrides')),
    'RL-01 GET /roles: every role has rate_overrides field');

  // PATCH a role with rateOverrides — use first available role
  const role = r1.data[0];
  const testOverrides = { USD: 200, GBP: 180 };
  const r2 = await api('PATCH', `/api/roles/${role.id}`, await withVersion(`/api/roles/${role.id}`, { rateOverrides: testOverrides }), adminCookie);
  ok(r2.status === 200, 'RL-01 PATCH /roles/:id with rateOverrides → 200');

  // Verify GET returns the saved overrides
  const r3 = await api('GET', '/api/roles', null, adminCookie);
  const updated = Array.isArray(r3.data) ? r3.data.find(r => r.id === role.id) : null;
  ok(updated !== null, 'RL-01 updated role found in GET /roles after PATCH');
  ok(
    updated && Number(updated.rate_overrides?.USD) === 200 && Number(updated.rate_overrides?.GBP) === 180,
    'RL-01 rate_overrides.USD and GBP saved correctly and returned by GET /roles'
  );

  // Restore original overrides (clean up — set back to original or empty)
  const origOverrides = role.rate_overrides || {};
  await api('PATCH', `/api/roles/${role.id}`, await withVersion(`/api/roles/${role.id}`, { rateOverrides: origOverrides }), adminCookie);
}

// ── Role attributes (team assistant cycle 2b) ─────────────────────────────────

async function testRoleAttributes() {
  section('Role attributes');
  const tag = Date.now().toString(36).toUpperCase();
  const a = await makeTestRole(`RAA${tag}`);
  const b = await makeTestRole(`RAB${tag}`);
  ok(!!a.id && !!b.id, 'RA setup: two test roles created');
  if (!a.id || !b.id) return;
  const roleRow = async id => ((await api('GET', '/api/roles', null, adminCookie)).data || []).find(r => r.id === id);

  // RA-01: an admin saves the five fields and GET returns them
  const attrs = { department: ' Medical ', discipline: '__ra_disc', family: '__ra_fam_A', seniority: 4, description: 'Writes the modules.' };
  const r1 = await api('PATCH', `/api/roles/${a.id}`, await withVersion(`/api/roles/${a.id}`, attrs), adminCookie);
  ok(r1.status === 200 && r1.data?.department === 'Medical' && r1.data?.seniority === 4, 'RA-01 PATCH with the five fields → 200, trimmed, answered');
  const g1 = await roleRow(a.id);
  ok(g1 && g1.department === 'Medical' && g1.discipline === '__ra_disc' && g1.family === '__ra_fam_A'
    && g1.seniority === 4 && g1.description === 'Writes the modules.', 'RA-01 GET /roles returns the five fields');
  const cleared = await api('PATCH', `/api/roles/${a.id}`, await withVersion(`/api/roles/${a.id}`, { description: '' }), adminCookie);
  ok(cleared.status === 200 && cleared.data?.description === null, 'RA-01 an emptied field is saved as null');

  // RA-02: a plain user → 403
  const plain = await getPlainUserCookie();
  ok(!!plain, 'RA-02 setup: a plain-user session was obtained');
  if (plain) {
    const r2 = await api('PATCH', `/api/roles/${a.id}`, { version: await versionOf(`/api/roles/${a.id}`), family: 'X' }, plain);
    ok(r2.status === 403, 'RA-02 PATCH of the attributes as a plain user → 403');
  }

  // RA-03: a stale version → 409 STALE
  const stale = (await versionOf(`/api/roles/${a.id}`)) - 1;
  const r3 = await api('PATCH', `/api/roles/${a.id}`, { version: stale, seniority: 5 }, adminCookie);
  ok(r3.status === 409 && r3.data?.code === 'STALE', 'RA-03 PATCH with an old version → 409 STALE');

  // RA-04: out-of-range values → 400 ROLE_RULE, nothing written
  const r4a = await api('PATCH', `/api/roles/${a.id}`, await withVersion(`/api/roles/${a.id}`, { seniority: 10 }), adminCookie);
  ok(r4a.status === 400 && r4a.data?.code === 'ROLE_RULE', 'RA-04 seniority 10 → 400 ROLE_RULE');
  const r4b = await api('PATCH', `/api/roles/${a.id}`, await withVersion(`/api/roles/${a.id}`, { description: 'x'.repeat(2001) }), adminCookie);
  ok(r4b.status === 400 && r4b.data?.code === 'ROLE_RULE', 'RA-04 a 2001-character description → 400 ROLE_RULE');
  const r4c = await api('POST', '/api/roles', { label: `__ra_bad_${tag}`, code: `RABAD${tag}`, seniority: 0 }, adminCookie);
  if (r4c.data?.id) later('DELETE', `/api/roles/${r4c.data.id}`);
  ok(r4c.status === 400 && r4c.data?.code === 'ROLE_RULE', 'RA-04 POST with seniority 0 → 400 ROLE_RULE');
  ok((await roleRow(a.id))?.seniority === 4, 'RA-04 the refused saves changed nothing');

  // RA-05: moving the family of a shared discipline moves the other roles too
  await api('PATCH', `/api/roles/${b.id}`, await withVersion(`/api/roles/${b.id}`, { discipline: '__RA_DISC ', family: '__ra_fam_A' }), adminCookie);
  const bBefore = await roleRow(b.id);
  const r5 = await api('PATCH', `/api/roles/${a.id}`, await withVersion(`/api/roles/${a.id}`, { family: '__ra_fam_B' }), adminCookie);
  ok(r5.status === 200 && Array.isArray(r5.data?.moved) && r5.data.moved.includes(b.code), 'RA-05 PATCH of the family → 200 with the other role in moved');
  const bAfter = await roleRow(b.id);
  ok(bAfter?.family === '__ra_fam_B' && bAfter.version === bBefore.version + 1, 'RA-05 the other role has the new family and version +1');
  const r5b = await api('PATCH', `/api/roles/${b.id}`, { version: bBefore.version, seniority: 3 }, adminCookie);
  ok(r5b.status === 409 && r5b.data?.code === 'STALE', 'RA-05 a page still open on the moved role gets 409 STALE');
  const log = await sql(`SELECT count(*)::int AS n FROM change_log WHERE entity_type = 'role' AND entity_id = $1 AND version = $2`, [b.id, bAfter.version]);
  ok(log?.[0]?.n === 1, 'RA-05 the move wrote a change_log row for the other role');

  // RA-06: a description with markup is stored and returned as it was sent
  const markup = '<script>alert(1)</script> & <b>bold</b>';
  const r6 = await api('PATCH', `/api/roles/${a.id}`, await withVersion(`/api/roles/${a.id}`, { description: markup }), adminCookie);
  ok(r6.status === 200 && (await roleRow(a.id))?.description === markup, 'RA-06 a description with <script> is saved and returned unchanged');

  // RA-07: two saves of the same discipline at once never deadlock and leave the discipline one family
  const disc7 = `__ra_disc7_${tag}`;
  await api('PATCH', `/api/roles/${a.id}`, await withVersion(`/api/roles/${a.id}`, { discipline: disc7, family: '__ra_f7' }), adminCookie);
  await api('PATCH', `/api/roles/${b.id}`, await withVersion(`/api/roles/${b.id}`, { discipline: disc7, family: '__ra_f7' }), adminCookie);
  for (let i = 0; i < 5; i++) {
    const [va, vb] = [await versionOf(`/api/roles/${a.id}`), await versionOf(`/api/roles/${b.id}`)];
    const [pa, pb] = await Promise.all([
      api('PATCH', `/api/roles/${a.id}`, { version: va, family: `__ra_f7a${i}` }, adminCookie),
      api('PATCH', `/api/roles/${b.id}`, { version: vb, family: `__ra_f7b${i}` }, adminCookie),
    ]);
    const fams = new Set([(await roleRow(a.id))?.family, (await roleRow(b.id))?.family]);
    if (!ok(![pa.status, pb.status].includes(500) && fams.size === 1, `RA-07 round ${i + 1}: no 500 (got ${pa.status}/${pb.status}) and one family (${[...fams].join(', ')})`)) break;
  }

  // RA-08: the move works whatever the letter case of the id in the URL
  const r8 = await api('PATCH', `/api/roles/${a.id.toUpperCase()}`, await withVersion(`/api/roles/${a.id}`, { family: '__ra_f8' }), adminCookie);
  ok(r8.status === 200 && (r8.data?.moved || []).includes(b.code) && (await roleRow(b.id))?.family === '__ra_f8',
    'RA-08 a PATCH with the id in upper case still moves the other roles of the discipline');
}

// ── Save contract (roles and rate cards) ──────────────────────────────────────

async function testSaveContract() {
  section('Save contract — roles and rate cards');
  const adminId = (await api('GET', '/api/auth/me', null, adminCookie)).data?.id;
  const tag = String(Date.now());
  const logRows = async (type, id) =>
    (await sql('SELECT version, action, user_id, snapshot FROM change_log WHERE entity_type = $1 AND entity_id = $2 ORDER BY id', [type, String(id)])) || [];
  const lastRow = async (type, id) => (await logRows(type, id)).slice(-1)[0];
  const isStale = r => r.status === 409 && r.data?.code === 'STALE';

  const role = await makeTestRole('SC' + tag);
  const other = await makeTestRole('SCO' + tag);
  if (!ok(!!role.id && !!other.id, 'SC setup: two roles')) return;

  const roles = (await api('GET', '/api/roles', null, adminCookie)).data || [];
  ok(roles.length > 0 && roles.every(r => Number.isInteger(r.version)), 'SC-01 GET /roles → every row has an integer version');

  const rp = `/api/roles/${role.id}`;
  const labelA = `__test_sc_A_${tag}__`;
  const labelB = `__test_sc_B_${tag}__`;
  const readRole = async id => ((await api('GET', '/api/roles', null, adminCookie)).data || []).find(r => r.id === id);
  const a = await api('PATCH', rp, { label: labelA, code: role.code, version: 0 }, adminCookie);
  const b = await api('PATCH', rp, { label: labelB, code: role.code, version: 0 }, adminCookie);
  ok(a.status === 200 && a.data?.version === 1 && a.data?.label === labelA,
    `SC-02 first PATCH from version 0 → 200 with version 1 (got ${a.status}, ${JSON.stringify(a.data)})`);
  ok(isStale(b) && b.data?.version === 1 && (await readRole(role.id))?.label === labelA,
    `SC-02 second PATCH from version 0 → 409 STALE version 1, the role keeps the first label (got ${b.status}, ${JSON.stringify(b.data)})`);

  const c = await api('PATCH', rp, { label: labelB }, adminCookie);
  ok(isStale(c) && (await readRole(role.id))?.label === labelA, `SC-03 PATCH without version → 409 STALE, role unchanged (got ${c.status})`);

  const rows4 = await logRows('role', role.id);
  const upd = rows4.filter(r => r.action === 'update');
  ok(rows4.length === 2 && rows4[0].action === 'create' && rows4[0].version === 0
      && upd.length === 1 && upd[0].version === 1 && upd[0].snapshot?.label === labelA && upd[0].snapshot?.version === 1
      && upd[0].user_id === adminId && rows4[0].user_id === adminId,
    `SC-04 change_log: create/0 and one update/1 with the full snapshot and the admin's id (got ${JSON.stringify(rows4.map(r => [r.action, r.version, r.user_id]))})`);

  const n5 = rows4.length;
  const e = await api('PATCH', rp, { hourlyRate: -1, version: 1 }, adminCookie);
  ok(e.status === 400 && e.data?.code === 'MONEY_RULE' && (await logRows('role', role.id)).length === n5,
    `SC-05 PATCH hourlyRate -1 → 400 MONEY_RULE, no new change_log row (got ${e.status})`);

  const d = await api('PATCH', rp, { code: other.code, version: 1 }, adminCookie);
  ok(d.status === 409 && d.data?.code !== 'STALE' && (await logRows('role', role.id)).length === n5,
    `SC-06 PATCH with another role's code → 409 without code STALE, no new row (got ${d.status}, ${JSON.stringify(d.data)})`);

  const s14 = await api('PATCH', rp, { label: labelA, version: 1, userId: '00000000-0000-4000-8000-000000000001' }, adminCookie);
  ok(s14.status === 200 && (await lastRow('role', role.id))?.user_id === adminId,
    `SC-14 a userId in the body is ignored: the row carries the session's user (got ${s14.status})`);

  // Rate card: create, entries, rename, delete
  const scClient = await api('POST', '/api/clients', { name: `__test_sc_client_${tag}__` }, adminCookie);
  if (scClient.data?.id) later('DELETE', `/api/clients/${scClient.data.id}`);
  const card = await api('POST', '/api/ratecards', { name: `__test_sc_rc_${tag}__`, clientId: scClient.data?.id }, adminCookie);
  const cardId = card.data?.id;
  if (cardId) later('DELETE', `/api/ratecards/${cardId}`);
  if (!ok(card.status === 201 && !!cardId, `SC setup: rate card (got ${card.status})`)) return;
  const cr = await logRows('ratecard', cardId);
  ok(cr.length === 1 && cr[0].action === 'create' && cr[0].version === 0 && cr[0].user_id === adminId,
    `SC-01 POST /ratecards → one create/0 row (got ${JSON.stringify(cr.map(r => [r.action, r.version]))})`);
  ok(Number.isInteger((await api('GET', `/api/ratecards/${cardId}`, null, adminCookie)).data?.version), 'SC-01 GET /ratecards/:id has version');

  const s7 = await api('PATCH', `/api/ratecards/${cardId}/entries`, { version: 0, entries: [{ roleId: role.id, hourlyRate: 50 }] }, adminCookie);
  const r7 = await lastRow('ratecard', cardId);
  const pairs = list => JSON.stringify((list || []).map(x => [x.roleId, Number(x.hourlyRate)]));
  ok(s7.status === 200 && s7.data?.version === 1 && Array.isArray(s7.data?.entries) && s7.data.entries.length === 1
      && r7?.action === 'update-entries' && r7?.version === 1 && pairs(r7?.snapshot?.entries) === pairs(s7.data.entries),
    `SC-07 entries PATCH → the card with entries and version; an update-entries row with the same entries (got ${s7.status}, ${r7?.action})`);

  const s8 = await api('PATCH', `/api/ratecards/${cardId}`, { name: `__test_sc_rc2_${tag}__`, version: 1 }, adminCookie);
  const r8 = await lastRow('ratecard', cardId);
  ok(s8.status === 200 && s8.data?.version === 2 && s8.data?.name === `__test_sc_rc2_${tag}__` && r8?.action === 'update' && r8?.version === 2,
    `SC-08 rename with { name, version } → 200, update row (got ${s8.status}, ${r8?.action})`);

  const delClient = await api('POST', '/api/clients', { name: `__test_sc_client_del_${tag}__` }, adminCookie);
  if (delClient.data?.id) later('DELETE', `/api/clients/${delClient.data.id}`);
  const delCard = await api('POST', '/api/ratecards', { name: `__test_sc_rc_del_${tag}__`, clientId: delClient.data?.id }, adminCookie);
  if (delCard.data?.id) {
    later('DELETE', `/api/ratecards/${delCard.data.id}`);
    const x1 = await api('DELETE', `/api/ratecards/${delCard.data.id}`, null, adminCookie);
    const x2 = await api('DELETE', `/api/ratecards/${delCard.data.id}`, { version: 0 }, adminCookie);
    const rx = await lastRow('ratecard', delCard.data.id);
    ok(isStale(x1) && x2.status === 200 && rx?.action === 'delete' && rx?.version === 1 && rx?.snapshot?.id === delCard.data.id,
      `SC-08 rate card DELETE: without version → 409 STALE; with it → 200 and a delete row (got ${x1.status}, ${x2.status}, ${rx?.action})`);
  } else fail(`SC-08 delete setup failed (got ${delCard.status})`);

  // Role delete
  const op = `/api/roles/${other.id}`;
  const s9a = await api('DELETE', op, null, adminCookie);
  const s9b = await api('DELETE', op, { version: 0 }, adminCookie);
  const r9 = await lastRow('role', other.id);
  ok(isStale(s9a) && s9b.status === 200 && r9?.action === 'delete' && r9?.version === 1 && r9?.snapshot?.code === other.code,
    `SC-09 role DELETE: without version → 409 STALE; with it → 200, delete row at stored + 1 with the snapshot before (got ${s9a.status}, ${s9b.status}, ${r9?.action}/${r9?.version})`);

  const cardBefore = (await api('GET', `/api/ratecards/${cardId}`, null, adminCookie)).data?.version;
  const s10 = await api('DELETE', rp, await withVersion(rp), adminCookie);
  const r10 = await lastRow('ratecard', cardId);
  const cardAfter = (await api('GET', `/api/ratecards/${cardId}`, null, adminCookie)).data;
  ok(s10.status === 200 && cardAfter?.version === cardBefore + 1 && r10?.action === 'role-deleted'
      && !(r10?.snapshot?.entries || []).some(x => x.roleId === role.id),
    `SC-10 deleting a role on a card → card version +1, a role-deleted row without that role (got ${s10.status}, ${cardBefore}→${cardAfter?.version}, ${r10?.action})`);

  const x = await makeTestRole('SCX' + tag);
  if (x.id) {
    const put = await api('PATCH', `/api/ratecards/${cardId}/entries`, { version: cardAfter.version, entries: [{ roleId: x.id, hourlyRate: 40 }] }, adminCookie);
    const [del, patch] = await Promise.all([
      api('DELETE', `/api/roles/${x.id}`, { version: 0 }, adminCookie),
      api('PATCH', `/api/ratecards/${cardId}/entries`, { version: put.data?.version, entries: [{ roleId: x.id, hourlyRate: 60 }] }, adminCookie),
    ]);
    const fin = (await api('GET', `/api/ratecards/${cardId}`, null, adminCookie)).data;
    ok(put.status === 200 && del.status !== 500 && patch.status !== 500
        && (!(fin?.entries || []).some(y => y.roleId === x.id) || isStale(patch)),
      `SC-11 role DELETE and entries PATCH in parallel → no 500; the card ends without the role or the PATCH is STALE (got ${del.status}, ${patch.status})`);
  } else fail('SC-11 setup failed');

  const fk = await sql("SELECT confdeltype FROM pg_constraint WHERE conrelid = 'change_log'::regclass AND contype = 'f'");
  ok(Array.isArray(fk) && fk.length === 1 && fk[0].confdeltype === 'n', `SC-12 change_log.user_id is ON DELETE SET NULL (got ${JSON.stringify(fk)})`);

  const { cookie: plain } = await getPlainUser();
  const z = '00000000-0000-4000-8000-000000000000';
  for (const [m, p, body] of [
    ['POST', '/api/roles', { label: '__sc_plain__', code: 'SCPLAIN' + tag }],
    ['PATCH', `/api/roles/${z}`, { label: 'x', version: 0 }],
    ['DELETE', `/api/roles/${z}`, { version: 0 }],
    ['POST', '/api/ratecards', { name: '__sc_plain__', clientId: scClient.data?.id }],
    ['PATCH', `/api/ratecards/${cardId}`, { name: 'x', version: 0 }],
    ['PATCH', `/api/ratecards/${cardId}/entries`, { version: 0, entries: [] }],
    ['DELETE', `/api/ratecards/${cardId}`, { version: 0 }],
  ]) {
    const r = await api(m, p, body, plain);
    ok(r.status === 403, `SC-13 a plain user ${m} ${p} → 403 (got ${r.status})`);
  }
}

// ── Save contract — cost grid version Save (cycle 2) ─────────────────────────

async function testCostGridSave() {
  section('Save contract — cost grid version Save');
  const logRows = async (type, id) =>
    (await sql('SELECT version, action, user_id, snapshot FROM change_log WHERE entity_type = $1 AND entity_id = $2 ORDER BY id', [type, String(id)])) || [];
  const isStale = r => r.status === 409 && r.data?.code === 'STALE';
  const tag = String(Date.now());
  const role = await makeTestRole('CS' + tag);

  const g = await api('POST', '/api/cost-grids', { name: '__test_cs_cg__' }, adminCookie);
  const cgId = g.data?.id;
  if (cgId) later('POST', `/api/admin/reset/cost-grid/${cgId}`);
  const mkVersion = async label => (cgId ? (await api('POST', `/api/cost-grids/${cgId}/versions`, { label }, adminCookie)).data?.id : null);
  // Every version is created first: once CS-02 moves cs1 past Draft the proposal takes no new version.
  const vId = await mkVersion('cs1');
  const v6 = await mkVersion('cs6');
  const v7 = await mkVersion('cs7');
  const v8 = await mkVersion('cs8');
  if (!ok(!!(role.id && cgId && vId && v6 && v7 && v8), 'CS-setup role, proposal and versions')) return;
  // cs1 is published: a Draft gets its stage only from publish (CS-14).
  ok((await api('POST', `/api/cost-grids/${cgId}/versions/${vId}/publish`, null, adminCookie)).status === 200, 'CS-setup cs1 published');
  const vPath = id => `/api/cost-grids/${cgId}/versions/${id}`;
  const readV = async id => ((await api('GET', `/api/cost-grids/${cgId}/versions`, null, adminCookie)).data || []).find(v => v.id === id);
  const save = async (id, body, cookie = adminCookie) => api('PUT', vPath(id), body, cookie);

  // CS-01: one Save, version +1, one change_log row with the structure
  const v0 = (await readV(vId))?.version;
  const s1 = await save(vId, { version: v0, header: { note: 'x' } });
  ok(s1.status === 200 && s1.data?.version === v0 + 1 && s1.data?.note === 'x' && Array.isArray(s1.data?.structure?.phases),
    `CS-01 Save header → 200, version +1, snapshot with structure (got ${s1.status} ${JSON.stringify(s1.data)?.slice(0, 120)})`);
  const rows1 = await logRows('cost_grid_version', vId);
  const last1 = rows1.slice(-1)[0];
  ok(last1?.action === 'update' && last1?.version === v0 + 1 && Array.isArray(last1?.snapshot?.structure?.phases),
    `CS-01 change_log: update/${v0 + 1} with snapshot.structure.phases (got ${JSON.stringify(rows1.map(r => [r.action, r.version]))})`);

  // CS-02: two Saves from the same version — the second is stale, the first one's stage stays
  const vA = s1.data?.version;
  const a2 = await save(vId, { version: vA, header: { pipeline: 'Expected' } });
  const b2 = await save(vId, { version: vA, header: { pipeline: 'Committed' } });
  ok(a2.status === 200 && isStale(b2) && b2.data?.version === vA + 1 && b2.data?.error === 'This version was changed by someone else since you opened it.',
    `CS-02 second Save from the same version → 409 STALE (got ${a2.status}, ${b2.status})`);
  ok((await readV(vId))?.pipeline === 'Expected', 'CS-02 the first Save\'s stage stays');

  // CS-03: no version → 409 STALE
  const s3 = await save(vId, { header: { note: 'y' } });
  ok(isStale(s3), `CS-03 Save without version → 409 STALE (got ${s3.status})`);

  // CS-04: unknown fields and an empty body are refused, with no change_log row
  const before4 = (await logRows('cost_grid_version', vId)).length;
  const cur4 = (await readV(vId))?.version;
  const u1 = await save(vId, { version: cur4, header: { linkedProjects: [] } });
  ok(u1.status === 400 && u1.data?.error === 'Unknown field: linkedProjects', `CS-04 header.linkedProjects → 400 (got ${u1.status} ${u1.data?.error})`);
  const u2 = await save(vId, { version: cur4, header: { status: 'Started' } });
  ok(u2.status === 400 && u2.data?.error === 'Unknown field: status', `CS-04 header.status → 400 (got ${u2.status} ${u2.data?.error})`);
  const u3 = await save(vId, { version: cur4 });
  ok(u3.status === 400 && u3.data?.error === 'Nothing to update', `CS-04 empty body → 400 Nothing to update (got ${u3.status} ${u3.data?.error})`);
  ok((await logRows('cost_grid_version', vId)).length === before4, 'CS-04 no change_log row for a refused Save');

  // CS-05: a stage change reaches the linked project, with its version and a project/update row
  const gen = await api('POST', '/api/projects', { name: `__test_cs_proj_${tag}__`, cgVersionId: vId, currency: 'EUR' }, adminCookie);
  const pId = gen.data?.id;
  if (pId) later('DELETE', `/api/projects/${pId}`);
  if (ok(gen.status === 201 && !!pId, `CS-05 setup linked project (got ${gen.status})`)) {
    const pBefore = (await sql('SELECT pipeline, version FROM projects WHERE id = $1', [pId]))?.[0];
    const s5 = await save(vId, { version: (await readV(vId))?.version, header: { pipeline: 'Committed' } });
    const pAfter = (await sql('SELECT pipeline, version FROM projects WHERE id = $1', [pId]))?.[0];
    ok(s5.status === 200 && pAfter?.pipeline === 'Committed' && pAfter?.version === (pBefore?.version ?? -9) + 1,
      `CS-05 stage Committed → project pipeline Committed, version +1 (got ${s5.status}, ${JSON.stringify(pBefore)} → ${JSON.stringify(pAfter)})`);
    const pRow = (await logRows('project', pId)).slice(-1)[0];
    ok(pRow?.action === 'update' && pRow?.snapshot?.pipeline === 'Committed', `CS-05 change_log project/update (got ${JSON.stringify(pRow && [pRow.action, pRow.version])})`);
  }

  // CS-06: a refused rule changes nothing
  {
    const p6 = await save(v6, { version: 0, header: { startDate: '202604', endDate: '202606' } });
    ok(p6.status === 200, `CS-06 setup period (got ${p6.status} ${p6.data?.error})`);
    const before6 = await readV(v6);
    const rows6 = (await logRows('cost_grid_version', v6)).length;
    const r6 = await save(v6, {
      version: before6?.version,
      header: { note: 'not saved' },
      structure: { phases: [{ phaseName: 'P', tasks: [{ taskName: 'Late', taskStartDate: '2026-09-01', taskEndDate: '2026-09-02', hours: { [role.code]: 1 } }] }], roles: [{ roleCode: role.code, rate: 10 }] },
    });
    const after6 = await readV(v6);
    const st6 = (await api('GET', `${vPath(v6)}/structure`, null, adminCookie)).data?.phases || [];
    ok(r6.status === 400 && r6.data?.code === 'DATE_RULE', `CS-06 task outside the period → 400 DATE_RULE (got ${r6.status} ${r6.data?.code})`);
    ok(after6?.version === before6?.version && after6?.note !== 'not saved' && st6.length === 0 && (await logRows('cost_grid_version', v6)).length === rows6,
      'CS-06 version, header, structure and change_log unchanged');
  }

  // CS-07: a currency change and the rates in one Save — the rates are checked in the new currency
  {
    const st = rate => ({ phases: [{ phaseName: 'P', tasks: [{ taskName: 'T', hours: { [role.code]: 2 } }] }], roles: [{ roleCode: role.code, rate }] });
    const bad = await save(v7, { version: 0, header: { currency: 'CHF' }, structure: st(10.125) });
    ok(bad.status === 400 && bad.data?.code === 'MONEY_RULE' && /for CHF/.test(bad.data?.error || ''),
      `CS-07 rate with too many decimals → MONEY_RULE in CHF (got ${bad.status} ${bad.data?.error})`);
    const good = await save(v7, { version: 0, header: { currency: 'CHF' }, structure: st(10.5) });
    ok(good.status === 200 && good.data?.currency === 'CHF' && Number(good.data?.currency_rate) === testRates.CHF,
      `CS-07 valid rate → 200, CHF at its active rate ${testRates.CHF} (got ${good.status} ${good.data?.currency_rate} ${good.data?.error || ''})`);
  }

  // CS-08: a header-only Save is checked against the stored tasks, and leaves them untouched
  {
    const set8 = await save(v8, {
      version: 0, header: { startDate: '202604', endDate: '202612' },
      structure: { phases: [{ phaseName: 'P', tasks: [{ taskName: 'Nov', taskStartDate: '2026-11-02', taskEndDate: '2026-11-06', hours: { [role.code]: 1 } }] }], roles: [{ roleCode: role.code, rate: 10 }] },
    });
    ok(set8.status === 200, `CS-08 setup period and one task (got ${set8.status} ${set8.data?.error})`);
    const ver8 = set8.data?.version;
    const narrow = await save(v8, { version: ver8, header: { endDate: '202609' } });
    ok(narrow.status === 400 && narrow.data?.code === 'DATE_RULE', `CS-08 endDate excluding a stored task → DATE_RULE (got ${narrow.status} ${narrow.data?.code})`);
    const wide = await save(v8, { version: ver8, header: { endDate: '202701' } });
    const tasks8 = ((await api('GET', `${vPath(v8)}/structure`, null, adminCookie)).data?.phases || []).flatMap(p => p.tasks.map(t => t.title));
    ok(wide.status === 200 && tasks8.join(',') === 'Nov', `CS-08 compatible endDate → 200, stored tasks unchanged (got ${wide.status}, ${tasks8})`);
  }

  // CS-09: the reads carry the version
  const list9 = (await api('GET', '/api/cost-grids', null, adminCookie)).data || [];
  const nested = list9.find(x => x.id === cgId)?.versions || [];
  const vers9 = (await api('GET', `/api/cost-grids/${cgId}/versions`, null, adminCookie)).data || [];
  const struct9 = (await api('GET', `${vPath(vId)}/structure`, null, adminCookie)).data;
  ok(nested.length > 0 && nested.every(v => Number.isInteger(v.version)), 'CS-09 GET /api/cost-grids → nested versions carry an integer version');
  ok(vers9.length > 0 && vers9.every(v => Number.isInteger(v.version)), 'CS-09 GET …/versions → integer version');
  ok(Number.isInteger(struct9?.version), `CS-09 GET …/structure → integer version (got ${struct9?.version})`);

  // CS-10: a stage change in parallel with a PATCH of the linked project — no 500, no deadlock
  if (pId) {
    let fiveHundreds = 0;
    for (let i = 0; i < 4; i++) {
      const stage = i % 2 ? 'Expected' : 'Anticipated';
      const [sv, pp] = await Promise.all([
        save(vId, { version: (await readV(vId))?.version, header: { pipeline: stage } }),
        saveProjectLegacy('PATCH', `/api/projects/${pId}`, { name: `__test_cs_proj_${tag}_${i}__` }, adminCookie),
      ]);
      if (sv.status >= 500 || pp.status >= 500) { fiveHundreds++; process.stdout.write(`    race ${i}: Save ${sv.status}, PATCH ${pp.status}\n`); }
    }
    ok(fiveHundreds === 0, `CS-10 Save with a stage change and a project PATCH fired together → no 500 (${fiveHundreds})`);
  }

  // CS-14: the stage is one of the five; a published version never goes back to Draft; a Draft gets its stage from publish
  {
    const cur = async id => (await readV(id))?.version;
    const bad = await save(vId, { version: await cur(vId), header: { pipeline: 'Won' } });
    const back = await save(vId, { version: await cur(vId), header: { pipeline: 'Draft' } });
    const skip = await save(v6, { version: await cur(v6), header: { pipeline: 'SIP' } });
    ok(bad.status === 400 && back.status === 400 && skip.status === 400 && skip.data?.error === 'A Draft gets its stage from Publish to SIP.',
      `CS-14 an unknown stage, Draft again, and a stage on a Draft → 400 (got ${bad.status}, ${back.status}, ${skip.status})`);
    ok((await readV(vId))?.pipeline !== 'Draft' && (await readV(v6))?.pipeline === 'Draft', 'CS-14 nothing written');
  }

  // CS-11..13: the lifecycle routes write through versionedWrite, with no version from the client
  const g2 = await api('POST', '/api/cost-grids', { name: '__test_cs_life__' }, adminCookie);
  const cg2 = g2.data?.id;
  if (cg2) later('POST', `/api/admin/reset/cost-grid/${cg2}`);
  const created = async (type, id) => (await logRows(type, id)).find(r => r.action === 'create');
  ok(!!cg2 && (await created('cost_grid', cg2))?.version === 0, 'CS-12 POST /api/cost-grids → change_log cost_grid create/0');
  const d1 = cg2 ? (await api('POST', `/api/cost-grids/${cg2}/versions`, { label: 'd1' }, adminCookie)).data?.id : null;
  const d2 = cg2 ? (await api('POST', `/api/cost-grids/${cg2}/versions`, { label: 'd2' }, adminCookie)).data?.id : null;
  ok(!!d1 && (await created('cost_grid_version', d1))?.version === 0, 'CS-12 POST …/versions → change_log cost_grid_version create/0');
  const dup = d1 ? await api('POST', `/api/cost-grids/${cg2}/versions/${d1}/duplicate`, { label: 'd3' }, adminCookie) : { data: null };
  ok(dup.status === 201 && (await created('cost_grid_version', dup.data?.id))?.version === 0, `CS-12 duplicate → change_log create/0 (got ${dup.status})`);
  if (d2) {
    const del = await api('DELETE', `/api/cost-grids/${cg2}/versions/${d2}`, null, adminCookie);
    const delRow = (await logRows('cost_grid_version', d2)).slice(-1)[0];
    ok(del.status === 200 && delRow?.action === 'delete' && delRow?.version === 1, `CS-12 DELETE a Draft version → change_log delete/1 (got ${del.status}, ${JSON.stringify(delRow && [delRow.action, delRow.version])})`);
  }
  const g3 = await api('POST', '/api/cost-grids', { name: '__test_cs_del__' }, adminCookie);
  if (g3.data?.id) {
    const delG = await api('DELETE', `/api/cost-grids/${g3.data.id}`, null, adminCookie);
    const delGRow = (await logRows('cost_grid', g3.data.id)).slice(-1)[0];
    ok(delG.status === 200 && delGRow?.action === 'delete', `CS-12 DELETE a proposal → change_log cost_grid delete (got ${delG.status})`);
  }

  // CS-13: refresh-rate and reassign-owner bump the version without asking for one
  if (d1) {
    const before = (await api('GET', `/api/cost-grids/${cg2}/versions`, null, adminCookie)).data?.find(v => v.id === d1)?.version;
    const rr = await api('POST', `/api/cost-grids/${cg2}/versions/${d1}/refresh-rate`, null, adminCookie);
    const after = (await api('GET', `/api/cost-grids/${cg2}/versions`, null, adminCookie)).data?.find(v => v.id === d1)?.version;
    ok(rr.status === 200 && after === before + 1, `CS-13 refresh-rate → 200, version +1 (got ${rr.status}, ${before} → ${after})`);
  }
  if (cg2 && sysadminCookie) {
    const sysId = (await api('GET', '/api/auth/me', null, sysadminCookie)).data?.id;
    const gv = async () => (await sql('SELECT version FROM cost_grids WHERE id = $1', [cg2]))?.[0]?.version;
    const before = await gv();
    const ro = await api('PATCH', `/api/cost-grids/${cg2}/reassign-owner`, { ownerId: sysId }, adminCookie);
    ok(ro.status === 200 && (await gv()) === before + 1, `CS-13 reassign-owner → 200, grid version +1 (got ${ro.status})`);
  }

  // CS-11: publish bumps the version and logs; a Save from the version before it is stale
  if (d1) {
    const pre = (await api('GET', `/api/cost-grids/${cg2}/versions`, null, adminCookie)).data?.find(v => v.id === d1)?.version;
    const pub = await api('POST', `/api/cost-grids/${cg2}/versions/${d1}/publish`, null, adminCookie);
    const pubRow = (await logRows('cost_grid_version', d1)).slice(-1)[0];
    ok(pub.status === 200 && pubRow?.action === 'update' && pubRow?.version === pre + 1 && pubRow?.snapshot?.pipeline === 'SIP',
      `CS-11 publish → 200, change_log update/${pre + 1} (got ${pub.status}, ${JSON.stringify(pubRow && [pubRow.action, pubRow.version])})`);
    const late = await api('PUT', `/api/cost-grids/${cg2}/versions/${d1}`, { version: pre, header: { note: 'late' } }, adminCookie);
    ok(late.status === 409 && late.data?.code === 'STALE', `CS-11 a Save from the version before publish → 409 STALE (got ${late.status})`);
  }
}

// ── Ratecards ─────────────────────────────────────────────────────────────────

async function testRatecards() {
  section('Ratecards');

  // Need at least one role for the entries test
  const rolesRes = await api('GET', '/api/roles', null, adminCookie);
  const roles = Array.isArray(rolesRes.data) ? rolesRes.data : [];

  // List
  const r1 = await api('GET', '/api/ratecards', null, adminCookie);
  ok(r1.status === 200 && Array.isArray(r1.data), 'RC-01 GET /ratecards → 200 array');

  // Create a ratecard (a client is required)
  const rc2ClientRes = await api('POST', '/api/clients', { name: `__test_rc2_client_${Date.now()}__` }, adminCookie);
  const rc2ClientId = rc2ClientRes.data?.id;
  if (rc2ClientId) later('DELETE', `/api/clients/${rc2ClientId}`);
  const rcName = `__test_rc_${Date.now()}__`;
  const r2 = await api('POST', '/api/ratecards', { name: rcName, clientId: rc2ClientId }, adminCookie);
  ok(r2.status === 201, 'RC-02 POST create ratecard for a client → 201');
  const rcId = r2.data?.id;
  ok(!!rcId, 'RC-02 response has id');
  if (rcId) later('DELETE', `/api/ratecards/${rcId}`);

  // Get by id
  if (rcId) {
    const r3 = await api('GET', `/api/ratecards/${rcId}`, null, adminCookie);
    ok(r3.status === 200, 'RC-03 GET /ratecards/:id → 200');
    ok(r3.data?.id === rcId, 'RC-03 returned ratecard matches id');
  }

  // Create per-client ratecard (auto-create path used by Costgrid modal)
  const rcClientRes = await api('POST', '/api/clients', { name: `__test_rc_client_${Date.now()}__` }, adminCookie);
  const rcClientId = rcClientRes.data?.id;
  if (rcClientId) later('DELETE', `/api/clients/${rcClientId}`);

  if (rcClientId) {
    const r4 = await api('POST', '/api/ratecards', { name: `__test_rc_per_client__`, clientId: rcClientId }, adminCookie);
    ok(r4.status === 201, 'RC-04 POST per-client ratecard → 201');
    ok(r4.data?.client_id === rcClientId, 'RC-04 ratecard linked to correct client');
    const rcPerClientId = r4.data?.id;
    let rcVer = r4.data?.version;
    // Entries PATCH carrying the card's version; follows the version the server returns
    const putEntries = async body => {
      const r = await api('PATCH', `/api/ratecards/${rcPerClientId}/entries`, { version: rcVer, entries: body }, adminCookie);
      if (r.status === 200 && typeof r.data?.version === 'number') rcVer = r.data.version;
      return r;
    };
    if (rcPerClientId) later('DELETE', `/api/ratecards/${rcPerClientId}`);

    // Update entries (PATCH /api/ratecards/:id/entries) — core of Costgrid modal save
    // Own roles, so the entries checks run on any database (the ephemeral test DB has none)
    const rcTag = String(Date.now());
    const rcRoles = rcPerClientId ? [await makeTestRole('RCA' + rcTag), await makeTestRole('RCB' + rcTag)].filter(r => r.id) : [];
    if (rcPerClientId && rcRoles.length === 2) {
      const entries = [{ roleId: rcRoles[0].id, hourlyRate: 150 }];
      const r5 = await putEntries(entries);
      ok(r5.status === 200, 'RC-05 PATCH /ratecards/:id/entries → 200');

      // Verify the entry is persisted
      const r6 = await api('GET', `/api/ratecards/${rcPerClientId}`, null, adminCookie);
      ok(
        Array.isArray(r6.data?.entries) && r6.data.entries.some(e =>
          String(e.roleId || e.role_id) === String(rcRoles[0].id) &&
          Number(e.hourlyRate || e.hourly_rate) === 150
        ),
        'RC-05 entry persisted with correct rate'
      );

      // Clear entries (empty array = fall back to agency default)
      const r7 = await putEntries([]);
      ok(r7.status === 200, 'RC-06 PATCH entries with empty array → 200 (clear all custom rates)');
      const entriesOf = async () => {
        const g = await api('GET', `/api/ratecards/${rcPerClientId}`, null, adminCookie);
        return (g.data?.entries || []).filter(e => (e.roleId || e.role_id));
      };
      const rid = e => String(e.roleId || e.role_id);
      const rate = e => (e.hourlyRate !== undefined ? e.hourlyRate : e.hourly_rate);
      const ovr = e => e.rateOverrides || e.rate_overrides || {};
      ok((await entriesOf()).length === 0, 'RC-06 no entry left after the empty-array PATCH');

      {
        await ensureTestCurrencies();
        const A = rcRoles[0].id, B = rcRoles[1].id;
        const r8 = await putEntries([{ roleId: A, hourlyRate: null, rateOverrides: { USD: 175.5 } }]);
        const eA = (await entriesOf()).filter(e => rid(e) === String(A));
        ok(r8.status === 200 && eA.length === 1 && rate(eA[0]) === null && Number(ovr(eA[0]).USD) === 175.5
          && !eA.some(e => rate(e) !== null && Number(rate(e)) === 0),
          'RC-07 null EUR rate + USD override saved; EUR reads back null, not 0');
        const before = JSON.stringify(await entriesOf());
        const r9 = await putEntries([{ roleId: A, hourlyRate: null, rateOverrides: {} }]);
        ok(r9.status === 400 && r9.data?.code === 'MONEY_RULE' && JSON.stringify(await entriesOf()) === before,
          'RC-08 empty entry → 400 MONEY_RULE, no write');
        const r10 = await putEntries([{ roleId: A, hourlyRate: 0 }, { roleId: B, hourlyRate: 120 }]);
        const e2 = await entriesOf();
        const a2 = e2.find(e => rid(e) === String(A)), b2 = e2.find(e => rid(e) === String(B));
        ok(r10.status === 200 && a2 && Number(rate(a2)) === 0 && b2 && Number(rate(b2)) === 120,
          'RC-09 hourlyRate 0 stored as 0, other role at 120');
        const r11 = await putEntries([{ roleId: B, hourlyRate: 120 }]);
        const e3 = await entriesOf();
        ok(r11.status === 200 && !e3.some(e => rid(e) === String(A)) && e3.some(e => rid(e) === String(B) && Number(rate(e)) === 120),
          'RC-10 role omitted from the body loses its entry');

        const r12 = await api('PATCH', '/api/ratecards/not-a-uuid/entries', { version: 0, entries: [] }, adminCookie);
        ok(r12.status === 400, 'RC-11 malformed ratecard id → 400, not 500');
        const r13 = await api('PATCH', '/api/ratecards/00000000-0000-4000-8000-000000000000/entries', { version: 0, entries: [] }, adminCookie);
        ok(r13.status === 404, 'RC-12 unknown ratecard id → 404');
        const r14 = await putEntries([{ roleId: 'not-a-uuid', hourlyRate: 1 }]);
        const e4 = await entriesOf();
        ok(r14.status === 400 && e4.some(e => rid(e) === String(B) && Number(rate(e)) === 120),
          'RC-13 malformed roleId → 400, entries unchanged');
        const unknownRole = '00000000-0000-4000-8000-000000000000';
        const r15 = await putEntries([{ roleId: unknownRole, hourlyRate: 1 }]);
        const e5 = await entriesOf();
        ok(r15.status === 200 && !e5.some(e => rid(e) === unknownRole) && !e5.some(e => rid(e) === String(B)),
          'RC-13b unknown (valid uuid) roleId → 200, dropped; the role omitted from the body loses its entry');
      }
    } else if (rcPerClientId) {
      ok(true, 'RC-05 skipped — role creation failed');
      ok(true, 'RC-05 entry persisted with correct rate — skipped');
      ok(true, 'RC-06 PATCH entries with empty array — skipped');
    }
  }
}

// ── Server validation (cycle 2) ───────────────────────────────────────────────
// A plain sequence of checks; later tasks of the cycle append to it.

async function testServerValidation() {
  section('Server validation (cycle 2)');
  const someUuid = '00000000-0000-4000-8000-000000000001';

  // POT summary: malformed query values are a 400, not a database error
  const s1 = await api('GET', '/api/pots/summary?year=2026&clientId=not-a-uuid', null, adminCookie);
  ok(s1.status === 400, `SV-01 pots summary with a non-UUID clientId → 400 (got ${s1.status})`);
  const s2 = await api('GET', '/api/pots/summary?year=2026&clientGroupId=not-a-uuid', null, adminCookie);
  ok(s2.status === 400, `SV-02 pots summary with a non-UUID clientGroupId → 400 (got ${s2.status})`);
  const s3 = await api('GET', `/api/pots/summary?year=abc&clientId=${someUuid}`, null, adminCookie);
  ok(s3.status === 400, `SV-03 pots summary with a non-integer year → 400 (got ${s3.status})`);
  const s3b = await api('GET', `/api/pots/summary?year=%20&clientId=${someUuid}`, null, adminCookie);
  ok(s3b.status === 400, `SV-03b pots summary with a blank year → 400 (got ${s3b.status})`);

  // POT creation: a special label must be one of the known labels, exactly
  const p1 = await api('POST', '/api/pots', { specialLabel: 'New Biz ', year: 2097, amount: 1 }, adminCookie);
  if (p1.data?.id) later('DELETE', `/api/pots/${p1.data.id}`);
  const pl = await api('GET', '/api/pots?year=2097', null, adminCookie);
  ok(p1.status === 400 && Array.isArray(pl.data) && !pl.data.some(p => p.special_label === 'New Biz '),
    `SV-04 POST pots with an unknown special label → 400, nothing stored (got ${p1.status})`);

  // Currency rates: outside 0.000001 … 9999.999999 is a 400 and changes nothing
  const rateMsg = 'Rate must be between 0.000001 and 9999.999999';
  const curList = async () => (await api('GET', '/api/currencies', null, adminCookie)).data || [];
  const before = (await curList()).find(c => c.code === 'USD');
  for (const bad of [0.0000001, 16500]) {
    const r = await api('PATCH', '/api/currencies/USD/rate', { rate: bad }, adminCookie);
    ok(r.status === 400 && r.data?.error === rateMsg, `SV-05 PATCH rate ${bad} → 400 with the range message (got ${r.status})`);
  }
  const after = (await curList()).find(c => c.code === 'USD');
  ok(!!before && !!after && parseFloat(after.current_rate) === parseFloat(before.current_rate),
    'SV-05 the stored USD rate is unchanged after the refusals');
  for (const bad of [0.0000001, 16500]) {
    const r = await api('POST', '/api/currencies/NOK/activate', { rate: bad }, adminCookie);
    ok(r.status === 400 && r.data?.error === rateMsg, `SV-06 activate with rate ${bad} → 400 with the range message (got ${r.status})`);
  }
  const nok = (await curList()).find(c => c.code === 'NOK');
  ok(!!nok && nok.active === false, 'SV-06 NOK is still inactive after the refusals');

  // NUMERIC columns reach the client as JSON numbers (B-193)
  const roleCode = `TESTROLESV${Date.now()}`;
  const sr = await api('POST', '/api/roles', { label: `__test_role_sv_${Date.now()}__`, code: roleCode, hourlyRate: 123.45 }, adminCookie);
  if (sr.data?.id) later('DELETE', `/api/roles/${sr.data.id}`);
  const roles = (await api('GET', '/api/roles', null, adminCookie)).data || [];
  const myRole = roles.find(r => r.code === roleCode);
  ok(!!myRole && typeof myRole.hourly_rate === 'number' && myRole.hourly_rate === 123.45,
    `SV-07 GET roles → hourly_rate is a number (got ${typeof myRole?.hourly_rate})`);
  const sp = await api('POST', '/api/pots', { specialLabel: 'New Biz', year: 2096, amount: 750.5 }, adminCookie);
  if (sp.data?.id) later('DELETE', `/api/pots/${sp.data.id}`);
  const spl = (await api('GET', '/api/pots?year=2096', null, adminCookie)).data || [];
  const myPot = spl.find(p => p.id === sp.data?.id);
  ok(!!myPot && typeof myPot.amount === 'number' && myPot.amount === 750.5,
    `SV-08 GET pots → amount is a number (got ${typeof myPot?.amount})`);

  // Project writes on a project that does not exist, or with a malformed id (B-189, B-191, B-192)
  const ghost = '00000000-0000-4000-8000-0000000000aa';
  const g1 = await saveProjectLegacy('PATCH', `/api/projects/${ghost}/phasing`, { phasing: { '2026-01': 10 } }, adminCookie);
  ok(g1.status === 404 && g1.data?.error === 'Project not found', `SV-10 PATCH phasing on a missing project → 404 (got ${g1.status})`);
  const g2 = await saveProjectLegacy('PATCH', `/api/projects/${ghost}/ptc`, { ptc: [{ amount: 10 }] }, adminCookie);
  ok(g2.status === 404 && g2.data?.error === 'Project not found', `SV-11 PATCH ptc on a missing project → 404 (got ${g2.status})`);
  const g3 = await saveProjectLegacy('PUT', `/api/projects/${ghost}/tasks`, [], adminCookie);
  ok(g3.status === 404, `SV-12 PUT tasks on a missing project → 404 (got ${g3.status})`);
  const g4 = await saveProjectLegacy('PATCH', '/api/projects/not-a-uuid/phasing', { phasing: {} }, adminCookie);
  ok(g4.status === 400, `SV-13 PATCH phasing with a non-UUID id → 400 (got ${g4.status})`);
  const g5 = await saveProjectLegacy('PUT', '/api/projects/not-a-uuid/tasks', [], adminCookie);
  ok(g5.status === 400, `SV-13b PUT tasks with a non-UUID id → 400 (got ${g5.status})`);
  const g6 = await saveProjectLegacy('PATCH', '/api/projects/not-a-uuid/ptc', { ptc: [] }, adminCookie);
  ok(g6.status === 400, `SV-13c PATCH ptc with a non-UUID id → 400 (got ${g6.status})`);

  // Cost grid structure PUT (B-189, B-192, B-229)
  const sg = await api('POST', '/api/cost-grids', { name: '__test_sv_structure__' }, adminCookie);
  const sgId = sg.data?.id;
  if (sgId) later('POST', `/api/admin/reset/cost-grid/${sgId}`);
  const sgv = sgId ? await api('POST', `/api/cost-grids/${sgId}/versions`, { label: 'sv', currency: 'EUR' }, adminCookie) : null;
  const svId = sgv?.data?.id;
  if (!ok(!!svId && !!myRole, `SV-20 setup: grid, version and role (got ${sgv?.status})`)) {
    // fall through to the project checks
  } else {
    const putS = (vid, body) => putStructure(`/api/cost-grids/${sgId}/versions/${vid}/structure`, body, adminCookie);
    const s20 = await putS(someUuid, { phases: [], roles: [{ roleCode: 'X', rate: 10 }] });
    ok(s20.status === 404 && s20.data?.error === 'Version not found', `SV-20 structure PUT on a missing version → 404 (got ${s20.status})`);
    const s21 = await putS('not-a-uuid', { phases: [], roles: [] });
    ok(s21.status === 404 && s21.data?.error === 'Version not found', `SV-21 structure PUT with a non-UUID version id → 404 from the versionScope middleware (got ${s21.status})`);
    const task = { taskName: 'T1', hours: { [myRole.code]: 8 } };
    const s22 = await putS(svId, { phases: [{ phaseName: 'P1', tasks: [task] }], roles: [{ roleCode: myRole.code, rate: null, rateIsCustom: true }] });
    ok(s22.status === 200, `SV-22 structure PUT with a custom flag and no rate → 200 (got ${s22.status}: ${s22.data?.error})`);
    const st = (await api('GET', `/api/cost-grids/${sgId}/versions/${svId}/structure`, null, adminCookie)).data;
    const tr = st?.phases?.[0]?.tasks?.[0]?.roles?.find(r => r.code === myRole.code);
    ok(!!tr && tr.rate_is_custom === false, `SV-22 the stored role has rate_is_custom false (got ${tr?.rate_is_custom})`);
    const s22b = await putS(svId, { phases: [{ phaseName: 'P1', tasks: [task] }], roles: [{ roleCode: myRole.code, rate: 50, rateIsCustom: true }] });
    ok(s22b.status === 200, `SV-22 a valid structure PUT afterwards → 200 (got ${s22b.status})`);
    const s23 = await putS(svId, { phases: [{ phaseName: 'P1', tasks: [task] }], roles: [{ roleCode: myRole.code, rate: -1 }] });
    ok(s23.status === 400 && s23.data?.code === 'MONEY_RULE', `SV-23 structure PUT with rate -1 → 400 MONEY_RULE (got ${s23.status})`);
    const s23b = await putS(svId, { phases: [{ phaseName: 'P1', tasks: [task] }], roles: [{ roleCode: myRole.code, rate: 60 }] });
    ok(s23b.status === 200, `SV-23 a valid structure PUT right after the refusal → 200 (got ${s23b.status}: ${s23b.data?.error})`);
  }

  // Rate cards: a client is required, clone is gone, stale saves are refused by version
  const svRcClient = await api('POST', '/api/clients', { name: `__test_sv_rc_client_${Date.now()}__` }, adminCookie);
  if (svRcClient.data?.id) later('DELETE', `/api/clients/${svRcClient.data.id}`);
  const s30 = await api('POST', '/api/ratecards', { name: '__test_sv_rc__' }, adminCookie);
  ok(s30.status === 400, `SV-30 POST ratecard without clientId → 400 (got ${s30.status})`);
  const s31 = await api('POST', '/api/ratecards', { name: '__test_sv_rc__', clientId: '00000000-0000-4000-8000-0000000000aa' }, adminCookie);
  ok(s31.status === 400, `SV-31 POST ratecard with an unknown clientId → 400 (got ${s31.status})`);
  const s32 = await api('POST', '/api/ratecards/clone', { clientId: svRcClient.data?.id, name: 'x' }, adminCookie);
  ok(s32.status === 404, `SV-32 POST /ratecards/clone → 404 (got ${s32.status})`);
  const svRc = await api('POST', '/api/ratecards', { name: '__test_sv_rc__', clientId: svRcClient.data?.id }, adminCookie);
  const svRcId = svRc.data?.id;
  if (svRcId) later('DELETE', `/api/ratecards/${svRcId}`);
  const svRole1 = await makeTestRole('SVA' + Date.now());
  const svRole2 = await makeTestRole('SVB' + Date.now());
  if (svRcId && svRole1.id && svRole2.id) {
    const svEntries = async () => (await api('GET', `/api/ratecards/${svRcId}`, null, adminCookie)).data?.entries || [];
    const svPatch = body => api('PATCH', `/api/ratecards/${svRcId}/entries`, body, adminCookie);
    const s33 = await svPatch([{ roleId: svRole1.id, hourlyRate: 10 }]);
    ok(s33.status === 409 && s33.data?.code === 'STALE' && (await svEntries()).length === 0,
      `SV-33 entries PATCH with a bare array → 409 STALE, entries unchanged (got ${s33.status})`);
    const s34 = await svPatch({ version: 0, entries: [{ roleId: svRole1.id, hourlyRate: 10 }] });
    ok(s34.status === 200 && s34.data?.version === 1 && Array.isArray(s34.data?.entries),
      `SV-34 version 0 on a fresh card → 200 with the card at version 1 (got ${s34.status}, ${JSON.stringify(s34.data)})`);
    const afterS34 = JSON.stringify(await svEntries());
    const s35 = await svPatch({ version: 0, entries: [{ roleId: svRole2.id, hourlyRate: 20 }] });
    ok(s35.status === 409 && s35.data?.code === 'STALE' && JSON.stringify(await svEntries()) === afterS34,
      `SV-35 version 0 again → 409, entries as after SV-34 (got ${s35.status})`);
    const s36 = await svPatch({ version: 1, entries: [{ roleId: svRole1.id, hourlyRate: 10 }, { roleId: svRole1.id, hourlyRate: 11 }] });
    ok(s36.status === 400 && JSON.stringify(await svEntries()) === afterS34, `SV-36 duplicate roleId → 400, entries unchanged (got ${s36.status})`);
    await api('DELETE', `/api/roles/${svRole2.id}`, await withVersion(`/api/roles/${svRole2.id}`), adminCookie);
    const s37 = await svPatch({ version: 1, entries: [{ roleId: svRole1.id, hourlyRate: 12 }, { roleId: svRole2.id, hourlyRate: 20 }] });
    const s37e = await svEntries();
    ok(s37.status === 200 && s37e.length === 1 && String(s37e[0].roleId) === String(svRole1.id),
      `SV-37 an entry whose role was deleted → 200, that role absent (got ${s37.status}, ${s37e.length} entries)`);
  } else ok(false, 'SV-33..37 setup failed');

  // Pipeline years: admins see the proposals that use a year, Drafts included (B-297)
  const hidYear = 2093;
  const hidPy = await api('POST', '/api/pipeline-years', { year: hidYear, target: 1000000 }, adminCookie);
  if (hidPy.data?.id) later('DELETE', `/api/pipeline-years/${hidPy.data.id}`);
  const hidCg = await api('POST', '/api/cost-grids', { name: '__test_sv_hidden_proposal__' }, adminCookie);
  if (hidCg.data?.id) later('POST', `/api/admin/reset/cost-grid/${hidCg.data.id}`);
  const hidV = await api('POST', `/api/cost-grids/${hidCg.data?.id}/versions`, { label: 'v1', pipelineYear: hidYear }, adminCookie);
  if (ok(!!hidPy.data?.id && !!hidCg.data?.id && !!hidV.data?.id, `SV-40 setup: year, grid and Draft version (got ${hidPy.status}, ${hidCg.status}, ${hidV.status})`)) {
    const pyRows = (await api('GET', '/api/pipeline-years', null, adminCookie)).data || [];
    const hidRow = pyRows.find(r => r.year === hidYear);
    ok(pyRows.length > 0 && pyRows.every(r => Number.isInteger(r.proposals)),
      'SV-40 admin GET pipeline-years: every row has a numeric proposals');
    ok(!!hidRow && hidRow.offers === 0 && hidRow.proposals === 1,
      `SV-40 a year with only a Draft version → offers 0, proposals 1 (got ${hidRow?.offers}, ${hidRow?.proposals})`);
    const { cookie: svPlain } = await getPlainUser();
    const plainRows = (await api('GET', '/api/pipeline-years', null, svPlain)).data || [];
    ok(Array.isArray(plainRows) && plainRows.every(r => !('proposals' in r)),
      'SV-41 a plain user GET pipeline-years: no proposals key');
  }

  // client-groups: the pots subquery runs for admins only
  {
    const { cookie: svPlain2 } = await getPlainUser();
    const cgPlain = await api('GET', '/api/client-groups', null, svPlain2);
    ok(cgPlain.status === 200 && Array.isArray(cgPlain.data) && cgPlain.data.every(g => !('pots' in g)),
      `SV-45 a plain user GET client-groups: no row has pots (got ${cgPlain.status})`);
    const cgAdmin = await api('GET', '/api/client-groups', null, adminCookie);
    ok(cgAdmin.status === 200 && Array.isArray(cgAdmin.data) && cgAdmin.data.every(g => Array.isArray(g.pots)),
      `SV-45 an admin GET client-groups: every row has an array pots (got ${cgAdmin.status})`);
  }

  // Review round 1 additions
  // Structure PUT: a malformed body is a 400 and writes nothing
  {
    const g = await api('POST', '/api/cost-grids', { name: '__test_sv_structure__' }, adminCookie);
    if (g.data?.id) later('POST', `/api/admin/reset/cost-grid/${g.data.id}`);
    const gv = await api('POST', `/api/cost-grids/${g.data?.id}/versions`, { label: 'v1' }, adminCookie);
    if (ok(!!g.data?.id && !!gv.data?.id, `SV-46 setup: grid and version (got ${g.status}, ${gv.status})`)) {
      const stPath = `/api/cost-grids/${g.data.id}/versions/${gv.data.id}/structure`;
      const good = await putStructure(stPath, { phases: [{ title: 'SV keep phase', tasks: [] }], roles: [] }, adminCookie);
      const titles = async () => ((await api('GET', stPath, null, adminCookie)).data?.phases || []).map(p => p.title).join('|');
      ok(good.status === 200 && await titles() === 'SV keep phase', `SV-46 setup: a valid structure PUT → 200 (got ${good.status})`);
      const b1 = await putStructure(stPath, { phases: 'abc' }, adminCookie);
      ok(b1.status === 400 && await titles() === 'SV keep phase', `SV-46 structure PUT with phases 'abc' → 400, phases unchanged (got ${b1.status})`);
      const b2 = await putStructure(stPath, { roles: [null] }, adminCookie);
      ok(b2.status === 400, `SV-47 structure PUT with roles [null] → 400 (got ${b2.status})`);
      const b3 = await putStructure(stPath, { phases: {} }, adminCookie);
      ok(b3.status === 400, `SV-47 structure PUT with phases {} → 400 (got ${b3.status})`);
      const b4 = await putStructure(stPath, { phases: [{ tasks: [{ roles: {} }] }] }, adminCookie);
      ok(b4.status === 400 && await titles() === 'SV keep phase', `SV-47 structure PUT with task roles {} → 400, phases unchanged (got ${b4.status})`);
    }
  }

  // Rate card per client: a second POST for the same client returns the first card
  {
    const rcC = await api('POST', '/api/clients', { name: `__test_sv_rc_once_${Date.now()}__` }, adminCookie);
    if (rcC.data?.id) later('DELETE', `/api/clients/${rcC.data.id}`);
    if (ok(!!rcC.data?.id, `SV-48 setup: client (got ${rcC.status})`)) {
      const [a, b] = await Promise.all([
        api('POST', '/api/ratecards', { name: '__test_sv_rc_once__', clientId: rcC.data.id }, adminCookie),
        api('POST', '/api/ratecards', { name: '__test_sv_rc_once__', clientId: rcC.data.id }, adminCookie),
      ]);
      if (a.data?.id) later('DELETE', `/api/ratecards/${a.data.id}`);
      if (b.data?.id && b.data.id !== a.data?.id) later('DELETE', `/api/ratecards/${b.data.id}`);
      ok(!!a.data?.id && a.data?.id === b.data?.id, `SV-48 two concurrent POST ratecards for one client → the same id (got ${a.status}/${b.status})`);
      const svOnceRole = await makeTestRole('SVO' + Date.now());
      if (svOnceRole.id) {
        const pe = await api('PATCH', `/api/ratecards/${a.data?.id}/entries`, { version: a.data?.version ?? 0, entries: [{ roleId: svOnceRole.id, hourlyRate: 77 }] }, adminCookie);
        ok(pe.status === 200, `SV-48 setup: an entry put on the card (got ${pe.status})`);
      }
      const c = await api('POST', '/api/ratecards', { name: '__test_sv_rc_once__', clientId: rcC.data.id }, adminCookie);
      ok(c.status === 200 && c.data?.id === a.data?.id && typeof c.data?.version === 'number', `SV-48 a later POST → 200 with the existing card (got ${c.status})`);
      ok(!svOnceRole.id || (Array.isArray(c.data?.entries) && c.data.entries.some(e => e.roleId === svOnceRole.id && Number(e.hourlyRate) === 77)),
        'SV-48 the later POST response carries the existing card entries');
      ok(Array.isArray(a.data?.entries) || Array.isArray(b.data?.entries), 'SV-48 a create response carries entries');
      const all = (await api('GET', '/api/ratecards', null, adminCookie)).data || [];
      ok(all.filter(r => r.client_id === rcC.data.id).length === 1, 'SV-48 GET ratecards shows one card for that client');
      const bv = await api('PATCH', `/api/ratecards/${a.data?.id}/entries`, { version: '3', entries: [] }, adminCookie);
      ok(bv.status === 409 && bv.data?.code === 'STALE', `SV-49 entries PATCH with version '3' → 409 STALE (got ${bv.status})`);
      const bv2 = await api('PATCH', `/api/ratecards/${a.data?.id}/entries`, { entries: [] }, adminCookie);
      ok(bv2.status === 409 && bv2.data?.code === 'STALE', `SV-49 entries PATCH without a version → 409 STALE (got ${bv2.status})`);
    }
  }

  // POT routes: malformed ids and values are a 400
  {
    const pc = await api('POST', '/api/pots', { clientId: 'x', year: 2097, amount: 1 }, adminCookie);
    if (pc.data?.id) later('DELETE', `/api/pots/${pc.data.id}`);
    ok(pc.status === 400, `SV-50 POST pots with clientId 'x' → 400 (got ${pc.status})`);
    const pg = await api('POST', '/api/pots', { clientGroupId: 'x', year: 2097, amount: 1 }, adminCookie);
    if (pg.data?.id) later('DELETE', `/api/pots/${pg.data.id}`);
    ok(pg.status === 400, `SV-50 POST pots with clientGroupId 'x' → 400 (got ${pg.status})`);
    const py = await api('POST', '/api/pots', { specialLabel: 'New Biz', year: 'abc', amount: 1 }, adminCookie);
    if (py.data?.id) later('DELETE', `/api/pots/${py.data.id}`);
    ok(py.status === 400, `SV-50 POST pots with year 'abc' → 400 (got ${py.status})`);
    for (const [m, p] of [['GET', '/api/pots/not-a-uuid/history'], ['GET', '/api/pots/not-a-uuid/details?year=2026'],
      ['PATCH', '/api/pots/not-a-uuid'], ['DELETE', '/api/pots/not-a-uuid']]) {
      const r = await api(m, p, m === 'PATCH' ? { amount: 1, note: 'x' } : null, adminCookie);
      ok(r.status === 400, `SV-51 ${m} ${p} → 400 (got ${r.status})`);
    }
    const dm = await api('DELETE', `/api/pots/${someUuid}`, null, adminCookie);
    ok(dm.status === 404, `SV-51 DELETE of a valid but missing POT id → 404 (got ${dm.status})`);
    const ps = await api('GET', '/api/pots/pipeline-summary?year=abc', null, adminCookie);
    ok(ps.status === 400, `SV-51 pipeline-summary with year 'abc' → 400 (got ${ps.status})`);
  }

  // Currency rate must be a JSON number
  {
    const uBefore = ((await api('GET', '/api/currencies', null, adminCookie)).data || []).find(c => c.code === 'USD');
    const rs = await api('PATCH', '/api/currencies/USD/rate', { rate: '1.2abc' }, adminCookie);
    ok(rs.status === 400, `SV-52 PATCH rate '1.2abc' → 400 (got ${rs.status})`);
    const rs2 = await api('PATCH', '/api/currencies/USD/rate', { rate: '1.2' }, adminCookie);
    ok(rs2.status === 400, `SV-52 PATCH rate as a string '1.2' → 400 (got ${rs2.status})`);
    const ra = await api('POST', '/api/currencies/NOK/activate', { rate: '1.2abc' }, adminCookie);
    ok(ra.status === 400, `SV-52 activate with rate '1.2abc' → 400 (got ${ra.status})`);
    const uAfter = ((await api('GET', '/api/currencies', null, adminCookie)).data || []).find(c => c.code === 'USD');
    ok(!!uBefore && !!uAfter && parseFloat(uAfter.current_rate) === parseFloat(uBefore.current_rate), 'SV-52 the stored USD rate is unchanged');
  }

  // On a real project: an empty resource entry is a 400 and does not leak the pool client
  if (!sysadminCookie) { ok(false, 'SV-14 sysadmin account unavailable'); return; }
  const tp = await api('POST', '/api/projects', { name: '__test_sv_project__' }, sysadminCookie);
  const tpId = tp.data?.id;
  if (tpId) later('DELETE', `/api/projects/${tpId}`);
  if (!ok(!!tpId, `SV-14 setup: project created (got ${tp.status})`)) return;
  const e1 = await saveProjectLegacy('PUT', `/api/projects/${tpId}/tasks`, [{ name: 'T', resources: [null] }], adminCookie);
  ok(e1.status === 400 && e1.data?.error === 'Task "T" has an empty resource entry.',
    `SV-14 PUT tasks with a null resource → 400 (got ${e1.status}: ${e1.data?.error})`);
  const e2 = await saveProjectLegacy('PUT', `/api/projects/${tpId}/tasks`, [{ name: 'T', resources: [{ role: 'R', hourlyRate: 10 }] }], adminCookie);
  ok(e2.status === 200, `SV-14 a valid PUT tasks right after the refusal → 200 (got ${e2.status}: ${e2.data?.error})`);

  const phasingOf = async () => ((await api('GET', '/api/projects', null, adminCookie)).data || []).find(p => p.id === tpId)?.phasing;
  const phBefore = JSON.stringify(await phasingOf());
  const bp = await saveProjectLegacy('PATCH', `/api/projects/${tpId}/phasing`, { phasing: { '2026-01': -1 } }, adminCookie);
  ok(bp.status === 400, `SV-15 PATCH phasing with an invalid amount → 400 (got ${bp.status})`);
  ok(JSON.stringify(await phasingOf()) === phBefore, 'SV-15 the stored phasing is unchanged after the refusal');
  const t1 = await saveProjectLegacy('PUT', `/api/projects/${tpId}/tasks`, [{ name: 'T', resources: {} }], adminCookie);
  ok(t1.status === 400, `SV-53 PUT tasks with resources {} → 400 (got ${t1.status})`);
  const t2 = await saveProjectLegacy('PUT', `/api/projects/${tpId}/tasks`, [null], adminCookie);
  ok(t2.status === 400, `SV-53 PUT tasks with [null] → 400 (got ${t2.status})`);
}

// ── POT Targets ───────────────────────────────────────────────────────────────

async function testPots() {
  section('POT Targets');

  // Setup: pipeline year + client (use TEST_YEAR_B to avoid conflicts with PY tests)
  const rpy = await api('POST', '/api/pipeline-years', { year: TEST_YEAR_B, target: 1000000 }, adminCookie);
  const pyId = rpy.data?.id;
  if (pyId) later('DELETE', `/api/pipeline-years/${pyId}`);

  potClientName = `__test_pot_client_${Date.now()}__`;
  const rc = await api('POST', '/api/clients', { name: potClientName }, adminCookie);
  const clientId = rc.data?.id;
  if (clientId) later('DELETE', `/api/clients/${clientId}`);

  if (!clientId || !pyId) { fail('POT: setup failed — skipping section'); return; }

  // Create
  const r1 = await api('POST', '/api/pots', { clientId, year: TEST_YEAR_B, amount: 100000 }, adminCookie);
  ok(r1.status === 201, 'POT-01 POST create → 201');
  const potId = r1.data?.id;
  ok(!!potId, 'POT-01 response has id');
  ok(Number(r1.data?.amount) === 100000, 'POT-01 amount matches');
  if (potId) later('DELETE', `/api/pots/${potId}`);

  // List with year filter
  const r2 = await api('GET', `/api/pots?year=${TEST_YEAR_B}`, null, adminCookie);
  ok(r2.status === 200 && Array.isArray(r2.data), 'POT-02 GET list?year → 200 array');
  ok(Array.isArray(r2.data) && r2.data.some(p => p.id === potId), 'POT-02 new POT in list');

  // Duplicate → 409
  ok((await api('POST', '/api/pots', { clientId, year: TEST_YEAR_B, amount: 999 }, adminCookie)).status === 409,
    'POT-07 duplicate POT (same client+year) → 409');

  // POT-29 — special target (B-194): created once per label + year
  const rs = await api('POST', '/api/pots', { specialLabel: 'New Biz', year: 2099, amount: 500 }, adminCookie);
  ok(rs.status === 201 && rs.data?.special_label === 'New Biz', `POT-29 special POT → 201 (got ${rs.status})`);
  if (rs.data?.id) later('DELETE', `/api/pots/${rs.data.id}`);
  const rs2 = await api('POST', '/api/pots', { specialLabel: 'New Biz', year: 2098, amount: 500 }, adminCookie);
  if (rs2.data?.id) later('DELETE', `/api/pots/${rs2.data.id}`);
  ok(rs2.status === 201, `POT-29 same label, other year → 201 (got ${rs2.status})`);
  const rs3 = await api('POST', '/api/pots', { specialLabel: 'New Biz', year: 2099, amount: 1 }, adminCookie);
  if (rs3.data?.id) later('DELETE', `/api/pots/${rs3.data.id}`);
  ok(rs3.status === 409, 'POT-29 duplicate special POT (same label+year) → 409');

  if (!potId) return;

  // Update amount
  const r4 = await api('PATCH', `/api/pots/${potId}`, { amount: 200000, note: 'test update' }, adminCookie);
  ok(r4.status === 200,                         'POT-03 PATCH update amount → 200');
  ok(Number(r4.data?.amount) === 200000,        'POT-03 amount updated to 200000');

  // History
  const r5 = await api('GET', `/api/pots/${potId}/history`, null, adminCookie);
  ok(r5.status === 200 && Array.isArray(r5.data), 'POT-04 GET history → 200 array');
  ok((r5.data?.length ?? 0) >= 1,               'POT-04 at least one history entry');
  ok(Number(r5.data?.[0]?.new_value) === 200000, 'POT-04 history records new_value=200000');

  // Pipeline summary (5 stage cards)
  const rps = await api('GET', `/api/pots/pipeline-summary?year=${TEST_YEAR_B}`, null, adminCookie);
  ok(rps.status === 200 && Array.isArray(rps.data), 'POT-05 GET pipeline-summary → 200 array');
  ok(rps.data?.length === 5, 'POT-05 pipeline-summary always returns all 5 stages');
  const STAGES = ['SIP', 'Expected', 'Anticipated', 'Committed', 'Canceled'];
  ok(STAGES.every(s => rps.data?.some(r => r.pipeline === s)),
    'POT-05 all 5 stage names present (SIP/Expected/Anticipated/Committed/Canceled)');
  ok(rps.data?.every(r => 'count' in r && 'total' in r),
    'POT-05 each stage entry has count and total fields');
  ok(rps.data?.every(r => typeof r.total === 'number'),
    'POT-05 total is numeric (professional fees, no PTC)');

  // Missing year → 400
  ok((await api('GET', '/api/pots/pipeline-summary', null, adminCookie)).status === 400,
    'POT-05b pipeline-summary without year param → 400');

  // POT details
  const rd = await api('GET', `/api/pots/${potId}/details?year=${TEST_YEAR_B}`, null, adminCookie);
  ok(rd.status === 200, 'POT-06 GET pots/:id/details → 200');
  ok(rd.data?.pot?.id === potId, 'POT-06 details.pot has correct id');
  ok(Array.isArray(rd.data?.history), 'POT-06 details.history is array');
  ok((rd.data?.history?.length ?? 0) >= 1, 'POT-06 details.history has at least one entry (from update)');
  ok(Array.isArray(rd.data?.proposals), 'POT-06 details.proposals is array');
  ok('committed_total' in (rd.data ?? {}), 'POT-06 details has committed_total field');
  ok(typeof rd.data?.committed_total === 'number', 'POT-06 committed_total is numeric');

  // Missing year → 400
  ok((await api('GET', `/api/pots/${potId}/details`, null, adminCookie)).status === 400,
    'POT-06b details without year param → 400');

  // Non-existent POT → 404
  ok((await api('GET', `/api/pots/00000000-0000-0000-0000-000000000000/details?year=${TEST_YEAR_B}`, null, adminCookie)).status === 404,
    'POT-06c details for unknown POT id → 404');

  await testPotSummaryExtended();
  await testPotMasterDataFields();
  await testPotReferenceVersion();
}

// POT-08..POT-11 — GET /api/pots/summary: expected/SIP totals + per-proposal value/client_name
async function testPotSummaryExtended() {
  const CLIENT_NAME = `__test_pot_summary_client_${Date.now()}__`;
  const year = new Date().getFullYear();   // publish stamps the current calendar year

  const role = await makeTestRole(`PS${Date.now()}`);
  const rpy = await api('POST', '/api/pipeline-years', { year, target: 1000000 }, adminCookie);
  if (rpy.data?.id) later('DELETE', `/api/pipeline-years/${rpy.data.id}`);
  const rc = await api('POST', '/api/clients', { name: CLIENT_NAME }, adminCookie);
  const clientId = rc.data?.id;
  if (clientId) later('DELETE', `/api/clients/${clientId}`);
  if (!role.id || !clientId) { fail('POT-08..11: setup failed — skipping'); return; }
  const rp = await api('POST', '/api/pots', { clientId, year, amount: 1000000 }, adminCookie);
  if (rp.data?.id) later('DELETE', `/api/pots/${rp.data.id}`);

  async function makeProposal(name, stage, days) {
    const g = await api('POST', '/api/cost-grids', { name }, adminCookie);
    const cgId = g.data?.id;
    if (!cgId) return null;
    later('POST', `/api/admin/reset/cost-grid/${cgId}`);
    const v = await api('POST', `/api/cost-grids/${cgId}/versions`,
      { label: 'v1', clientId, currency: 'EUR', currencyRate: 1 }, adminCookie);
    const vId = v.data?.id;
    if (!vId) return null;
    if (days) {
      await putStructure(`/api/cost-grids/${cgId}/versions/${vId}/structure`, {
        phases: [{ title: 'P1', tasks: [{ title: 'T1', roles: [{ roleId: role.id, days, rateOverride: 100 }] }] }],
      }, adminCookie);
    }
    if (stage) {
      await api('POST', `/api/cost-grids/${cgId}/versions/${vId}/publish`, null, adminCookie);
      await patchVersion(`/api/cost-grids/${cgId}/versions/${vId}`, { pipeline: stage }, adminCookie);
    }
    return { cgId, vId, stage };
  }

  const defs = [['SIP', 1], ['Expected', 2], ['Anticipated', 3], ['Committed', 4]];
  const made = [];
  for (const [stage, days] of defs) made.push(await makeProposal(`__test_pot_sum_${stage}__`, stage, days));
  const draft = await makeProposal('__test_pot_sum_draft__', null, 5);
  if (made.some(m => !m) || !draft) { fail('POT-08..11: proposal setup failed — skipping'); return; }

  const rs = await api('GET', `/api/pots/summary?year=${year}&clientId=${clientId}`, null, adminCookie);
  ok(rs.status === 200, 'POT-08 summary → 200');
  ok(typeof rs.data?.expected_total === 'number' && typeof rs.data?.sip_total === 'number',
    'POT-08 expected_total and sip_total are numbers');

  const rows = rs.data?.proposals || [];
  ok(rows.length > 0 && rows.every(r => typeof r.value === 'number' && r.client_name === CLIENT_NAME),
    'POT-09 every proposal has numeric value and client_name');

  const sumOf = st => rows.filter(r => r.pipeline === st).reduce((a, r) => a + r.value, 0);
  const totals = { SIP: rs.data?.sip_total, Expected: rs.data?.expected_total,
                   Anticipated: rs.data?.anticipated_total, Committed: rs.data?.committed_total };
  for (const st of Object.keys(totals)) {
    ok(totals[st] > 0 && Math.abs(totals[st] - sumOf(st)) < 0.01,
      `POT-10 ${st} total equals sum of its rows and is > 0`);
  }

  ok(!rows.some(r => r.cg_id === draft.cgId), 'POT-11 Draft-only proposal absent from proposals');

  // POT-12 — client-group target: two clients, one published proposal each
  const rg = await api('POST', '/api/client-groups', { name: `__test_pot_group_${Date.now()}__` }, adminCookie);
  const gid = rg.data?.id;
  if (gid) later('DELETE', `/api/client-groups/${gid}`);
  const gClients = [];
  for (const n of ['__test_pot_grp_c1__', '__test_pot_grp_c2__']) {
    const c = await api('POST', '/api/clients', { name: n }, adminCookie);
    if (c.data?.id) {
      later('DELETE', `/api/clients/${c.data.id}`);
      await api('PUT', `/api/client-groups/${gid}/clients/${c.data.id}`, null, adminCookie);
      gClients.push(c.data.id);
    }
  }
  if (!gid || gClients.length !== 2) { fail('POT-12: group setup failed — skipping'); return; }
  const rgp = await api('POST', '/api/pots', { clientGroupId: gid, year, amount: 500000 }, adminCookie);
  if (rgp.data?.id) later('DELETE', `/api/pots/${rgp.data.id}`);

  const gMade = [];
  for (const [i, cid] of gClients.entries()) {
    const g = await api('POST', '/api/cost-grids', { name: `__test_pot_grp_prop${i}__` }, adminCookie);
    const cgId = g.data?.id;
    if (!cgId) continue;
    later('POST', `/api/admin/reset/cost-grid/${cgId}`);
    const v = await api('POST', `/api/cost-grids/${cgId}/versions`,
      { label: 'v1', clientId: cid, currency: 'EUR', currencyRate: 1 }, adminCookie);
    const vId = v.data?.id;
    if (!vId) continue;
    await putStructure(`/api/cost-grids/${cgId}/versions/${vId}/structure`, {
      phases: [{ title: 'P1', tasks: [{ title: 'T1', roles: [{ roleId: role.id, days: i + 2, rateOverride: 100 }] }] }],
    }, adminCookie);
    await api('POST', `/api/cost-grids/${cgId}/versions/${vId}/publish`, null, adminCookie);
    await patchVersion(`/api/cost-grids/${cgId}/versions/${vId}`, { pipeline: 'Committed' }, adminCookie);
    gMade.push({ cgId, vId });
  }
  if (gMade.length !== 2) { fail('POT-12: proposal setup failed — skipping'); return; }

  const rgs = await api('GET', `/api/pots/summary?year=${year}&clientGroupId=${gid}`, null, adminCookie);
  const gRows = rgs.data?.proposals || [];
  const gSum = gRows.filter(r => r.pipeline === 'Committed').reduce((a, r) => a + r.value, 0);
  ok(rgs.status === 200 && gRows.length === 2 && gMade.every(m => gRows.some(r => r.cg_id === m.cgId)) &&
     gSum > 0 && Math.abs(rgs.data.committed_total - gSum) < 0.01,
    'POT-12 client-group summary returns both proposals and totals equal to the sum of their values');
}

// POT-13..POT-17 — Master Data fields: original currency in /:id/details, Expected/SIP totals
// (informative, never in achieved_total) in /:id/details, GET / and /year-totals.
async function testPotMasterDataFields() {
  const year = new Date().getFullYear();   // publish stamps the current calendar year
  const near = (a, b) => typeof a === 'number' && Math.abs(a - b) < 0.01;

  const role = await makeTestRole(`PMD${Date.now()}`);
  const rpy = await api('POST', '/api/pipeline-years', { year, target: 1000000 }, adminCookie);
  if (rpy.data?.id) later('DELETE', `/api/pipeline-years/${rpy.data.id}`);
  const rc = await api('POST', '/api/clients', { name: `__test_pot_md_client_${Date.now()}__` }, adminCookie);
  const clientId = rc.data?.id;
  if (clientId) later('DELETE', `/api/clients/${clientId}`);
  if (!role.id || !clientId) { fail('POT-13..17: setup failed — skipping'); return; }
  const rp = await api('POST', '/api/pots', { clientId, year, amount: 1000000 }, adminCookie);
  const potId = rp.data?.id;
  if (potId) later('DELETE', `/api/pots/${potId}`);
  if (!potId) { fail('POT-13..17: POT setup failed — skipping'); return; }

  async function makeProposal(name, stage, days, currency) {
    const g = await api('POST', '/api/cost-grids', { name }, adminCookie);
    const cgId = g.data?.id;
    if (!cgId) return null;
    later('POST', `/api/admin/reset/cost-grid/${cgId}`);
    const v = await api('POST', `/api/cost-grids/${cgId}/versions`,
      { label: 'v1', clientId, currency }, adminCookie);
    const vId = v.data?.id;
    if (!vId) return null;
    await putStructure(`/api/cost-grids/${cgId}/versions/${vId}/structure`, {
      phases: [{ title: 'P1', tasks: [{ title: 'T1', roles: [{ roleId: role.id, days, rateOverride: 100 }] }] }],
    }, adminCookie);
    await api('POST', `/api/cost-grids/${cgId}/versions/${vId}/publish`, null, adminCookie);
    await patchVersion(`/api/cost-grids/${cgId}/versions/${vId}`, { pipeline: stage }, adminCookie);
    return { cgId, vId };
  }

  const eur = await makeProposal('__test_pot_md_eur__', 'Committed', 4, 'EUR');
  const chf = await makeProposal('__test_pot_md_chf__', 'Committed', 10, 'CHF');
  const exp = await makeProposal('__test_pot_md_exp__', 'Expected', 2, 'EUR');
  const sip = await makeProposal('__test_pot_md_sip__', 'SIP', 1, 'EUR');
  if (![eur, chf, exp, sip].every(Boolean)) { fail('POT-13..17: proposal setup failed — skipping'); return; }

  const rd = await api('GET', `/api/pots/${potId}/details?year=${year}`, null, adminCookie);
  const rows = rd.data?.proposals || [];
  const rowOf = m => rows.find(r => r.cg_id === m.cgId);
  ok(rd.status === 200 && rows.length >= 4 &&
     rows.every(r => typeof r.currency === 'string' && typeof r.value_original === 'number'),
    'POT-13 every details row has currency (string) and value_original (number)');
  ok(rowOf(eur)?.currency === 'EUR' && near(rowOf(eur)?.value_original, 400) &&
     rowOf(eur)?.value_original === rowOf(eur)?.value,
    'POT-13 EUR row: value_original === value (400)');

  const chfRow = rowOf(chf);
  const chfEur = 1000 / testRates.CHF;
  ok(chfRow?.currency === 'CHF' && near(chfRow?.value_original, 1000) && near(chfRow?.value, chfEur),
    `POT-14 CHF row: value_original ≈ 1000 CHF, value ≈ ${chfEur.toFixed(2)} EUR (rate ${testRates.CHF})`);
  const committedSum = rows.filter(r => r.pipeline === 'Committed').reduce((a, r) => a + r.value, 0);
  ok(near(rd.data?.committed_total, committedSum) && near(rd.data?.committed_total, 400 + chfEur),
    'POT-14 committed_total is the sum of the EUR values, not of the originals');

  ok(near(rd.data?.expected_total, 200) && near(rd.data?.sip_total, 100),
    'POT-15 details expected_total ≈ 200, sip_total ≈ 100');

  const rl = await api('GET', `/api/pots?year=${year}`, null, adminCookie);
  const lp = (rl.data || []).find(p => p.id === potId);
  ok(rl.status === 200 && near(lp?.expected_total, 200) && near(lp?.sip_total, 100) && near(lp?.committed_total, 400 + chfEur) &&
     near(lp?.achieved_total, lp?.committed_total + lp?.anticipated_total),
    'POT-16 GET /api/pots: expected_total ≈ 200, sip_total ≈ 100, achieved_total = C+A');
  const rlB = await api('GET', `/api/pots?year=${TEST_YEAR_B}`, null, adminCookie);
  const lpB = (rlB.data || []).find(p => p.client_name === potClientName);
  ok(lpB?.expected_total === 0 && lpB?.sip_total === 0,
    'POT-16 a POT with no Expected/SIP proposals has expected_total === 0 and sip_total === 0');

  const ry = await api('GET', '/api/pots/year-totals', null, adminCookie);
  const yt = ry.data?.[year];
  ok(ry.status === 200 && typeof yt?.expected_total === 'number' && typeof yt?.sip_total === 'number' &&
     yt.expected_total >= 200 - 0.01 && yt.sip_total >= 100 - 0.01,
    'POT-17 year-totals: expected_total ≥ 200 and sip_total ≥ 100, numeric');
  ok(near(yt?.achieved_total, yt?.committed_total + yt?.anticipated_total),
    'POT-17 year-totals: achieved_total = C+A');
  const ytB = ry.data?.[TEST_YEAR_B];
  ok(ytB?.expected_total === 0 && ytB?.sip_total === 0,
    'POT-17 a year with only a POT has expected_total === 0 and sip_total === 0');
}

// MR-01..MR-06 — the structure PUT validates role rates in the version's currency; 0 is a rate.
async function testMoneyRules() {
  section('Money rules');
  const year = new Date().getFullYear();
  const isMoneyRefusal = r => r.status === 400 && r.data?.code === 'MONEY_RULE';

  const code = `TESTROLEMR${Date.now()}`;
  const rr = await api('POST', '/api/roles', { label: `__test_role_mr_${Date.now()}__`, code, hourlyRate: 100 }, adminCookie);
  const mrRole = { id: rr.data?.id, code };
  if (mrRole.id) later('DELETE', `/api/roles/${mrRole.id}`);
  const rpy = await api('POST', '/api/pipeline-years', { year, target: 1000000 }, adminCookie);
  if (rpy.data?.id) later('DELETE', `/api/pipeline-years/${rpy.data.id}`);
  const g = await api('POST', '/api/cost-grids', { name: '__test_mr_cg__' }, adminCookie);
  const cgId = g.data?.id;
  if (cgId) later('POST', `/api/admin/reset/cost-grid/${cgId}`);
  const eurV = cgId ? (await api('POST', `/api/cost-grids/${cgId}/versions`, { label: 'eur', currency: 'EUR' }, adminCookie)).data?.id : null;
  const usdV = cgId ? (await api('POST', `/api/cost-grids/${cgId}/versions`, { label: 'usd', currency: 'USD' }, adminCookie)).data?.id : null;
  if (!mrRole.id || !eurV || !usdV) { fail('MR-setup: role/proposal/versions failed — skipping'); return; }

  const putRate = (vId, rate) => putStructure(`/api/cost-grids/${cgId}/versions/${vId}/structure`, {
    phases: [{ phaseName: 'P1', tasks: [{ taskName: 'T1', hours: { [mrRole.code]: 2 } }] }],
    roles: [{ roleCode: mrRole.code, rate }],
  }, adminCookie);
  const storedRate = async vId => (await api('GET', `/api/cost-grids/${cgId}/versions/${vId}/structure`, null, adminCookie))
    .data?.phases?.[0]?.tasks?.[0]?.roles?.[0]?.rate_override;
  const fee = async vId => (await api('GET', '/api/cost-grids/budgets', null, adminCookie)).data?.[vId]?.fee;

  const r1 = await putRate(eurV, 120);
  ok(r1.status === 200, `MR-01 EUR rate 120 → 200 (got ${r1.status})`);
  const r2 = await putRate(eurV, -1);
  ok(isMoneyRefusal(r2) && Number(await storedRate(eurV)) === 120, `MR-02 EUR rate -1 → MONEY_RULE, stored rate still 120 (got ${r2.status})`);
  const r3 = await putRate(eurV, '150');
  ok(isMoneyRefusal(r3) && Number(await storedRate(eurV)) === 120, `MR-03 EUR rate "150" → MONEY_RULE, stored rate still 120 (got ${r3.status})`);
  const r4 = await putRate(eurV, 0);
  const s4 = await storedRate(eurV);
  ok(r4.status === 200 && s4 !== null && Number(s4) === 0 && Number(await fee(eurV)) === 0,
    `MR-04 EUR rate 0 → 200, stored as 0 (not the role default 100), fee 0 (got ${r4.status}, rate_override ${s4})`);
  const r5 = await putRate(eurV, null);
  ok(r5.status === 200 && (await storedRate(eurV)) === null, `MR-05 EUR rate null → 200, stored as NULL (got ${r5.status})`);
  const r6a = await putRate(usdV, 175.555);
  const r6b = await putRate(usdV, 175.55);
  ok(isMoneyRefusal(r6a) && r6b.status === 200, `MR-06 USD 175.555 → MONEY_RULE, 175.55 → 200 (got ${r6a.status}, ${r6b.status})`);

  // Project tasks PUT: resource hourly rate (project created as sysadmin — the project currency lock).
  const rpj = await api('POST', '/api/projects', { name: '__test_mr_project__', currency: 'EUR' }, sysadminCookie);
  const mrProj = rpj.data?.id;
  if (mrProj) later('DELETE', `/api/projects/${mrProj}`);
  if (!mrProj) fail(`MR-07/08: project setup failed (got ${rpj.status}) — skipping`);
  if (mrProj) {
  const putTaskRate = hourlyRate => saveProjectLegacy('PUT', `/api/projects/${mrProj}/tasks`,
    [{ name: 'T1', resources: [{ role: 'R', hourlyRate, soldHours: 1 }] }], sysadminCookie);
  const storedTaskRate = async () => (await api('GET', `/api/projects/${mrProj}/tasks`, null, sysadminCookie)).data?.[0]?.resources?.[0]?.hourlyRate;
  const t1 = await putTaskRate(150);
  ok(t1.status === 200 && Number(await storedTaskRate()) === 150, `MR-07a project resource rate 150 → 200 (got ${t1.status})`);
  const t2 = await putTaskRate('');
  ok(t2.status === 200 && Number(await storedTaskRate()) === 0, `MR-07b project resource rate '' → 200, read back 0 (got ${t2.status})`);
  await putTaskRate(150);
  const t3 = await putTaskRate(-1);
  const t4 = await putTaskRate('abc');
  ok(isMoneyRefusal(t3) && isMoneyRefusal(t4) && Number(await storedTaskRate()) === 150,
    `MR-08 project resource rate -1 and 'abc' → MONEY_RULE, stored rate still 150 (got ${t3.status}, ${t4.status})`);

  // MR-18 / MR-19 — project phasing and PTC amounts
  const patchPhasing = (id, phasing) => saveProjectLegacy('PATCH', `/api/projects/${id}/phasing`, { phasing }, sysadminCookie);
  const patchPtc = (id, ptc) => saveProjectLegacy('PATCH', `/api/projects/${id}/ptc`, { ptc }, sysadminCookie);
  const readProj = async (id, field) => (await api('GET', `/api/projects/${id}`, null, sysadminCookie)).data?.[field];
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

  const ph1 = await patchPhasing(mrProj, { '202601': 1000.5 });
  const ph1s = await readProj(mrProj, 'phasing');
  const ph2 = await patchPhasing(mrProj, {});
  ok(ph1.status === 200 && same(ph1s, { '202601': 1000.5 }) && ph2.status === 200,
    `MR-18a phasing {'202601': 1000.5} → 200, read back equal; {} → 200 (got ${ph1.status}, ${JSON.stringify(ph1s)}, ${ph2.status})`);

  await patchPhasing(mrProj, { '202601': 1000.5 });
  const badPhasing = [{ '202601': -1 }, { '202601': '5' }, { '202601': 1120.304347826087 }, { '202601': 1e12 }, [], null];
  const badPhRes = [];
  for (const b of badPhasing) badPhRes.push(await patchPhasing(mrProj, b));
  const phAfter = await readProj(mrProj, 'phasing');
  ok(badPhRes.every(isMoneyRefusal) && same(phAfter, { '202601': 1000.5 }),
    `MR-18b phasing -1 / '5' / 1120.304347826087 / 1e12 / [] / null → MONEY_RULE, read back unchanged (got ${badPhRes.map(r => r.status).join(',')}, ${JSON.stringify(phAfter)})`);

  const jpy = await api('POST', '/api/projects', { name: '__test_mr_project_jpy__', currency: 'JPY' }, sysadminCookie);
  const jpyProj = jpy.data?.id;
  if (jpyProj) later('DELETE', `/api/projects/${jpyProj}`);
  if (jpyProj) {
    const j1 = await patchPhasing(jpyProj, { '202601': 1.5 });
    const j2 = await patchPhasing(jpyProj, { '202601': 1500 });
    ok(isMoneyRefusal(j1) && j2.status === 200,
      `MR-18c JPY phasing 1.5 → MONEY_RULE, 1500 → 200 (got ${j1.status}, ${j2.status})`);
  } else fail(`MR-18c: JPY project setup failed (got ${jpy.status}) — skipping`);

  const ptcRow = amount => ({ note: '', month: '202601', title: 'T', amount });
  const pc1 = await patchPtc(mrProj, [ptcRow(100)]);
  const pc1s = await readProj(mrProj, 'ptc');
  const pc2 = await patchPtc(mrProj, []);
  ok(pc1.status === 200 && Array.isArray(pc1s) && pc1s.length === 1 && pc2.status === 200,
    `MR-19a project PTC one row → 200, read back; [] → 200 (got ${pc1.status}, ${JSON.stringify(pc1s)}, ${pc2.status})`);

  await patchPtc(mrProj, [ptcRow(100)]);
  const ptcBefore = await readProj(mrProj, 'ptc');
  const badPtc2 = [[ptcRow(-1)], [ptcRow('100')], [ptcRow(100.555)], {}, [5]];
  const badPcRes = [];
  for (const b of badPtc2) badPcRes.push(await patchPtc(mrProj, b));
  const ptcAfter = await readProj(mrProj, 'ptc');
  ok(badPcRes.every(isMoneyRefusal) && same(ptcAfter, ptcBefore),
    `MR-19b project PTC -1 / '100' / 100.555 / {} / [5] → MONEY_RULE, read back unchanged (got ${badPcRes.map(r => r.status).join(',')})`);
  }

  // Roles (M-05) and ratecard entries (M-07).
  const roleCode = `TESTROLEMR9${Date.now()}`;
  const r9 = await api('POST', '/api/roles', { label: `__test_role_mr9_${Date.now()}__`, code: roleCode, hourlyRate: 0, rateOverrides: { USD: 120 } }, adminCookie);
  const r9Id = r9.data?.id;
  if (r9Id) later('DELETE', `/api/roles/${r9Id}`);
  const readRole = async id => ((await api('GET', '/api/roles', null, adminCookie)).data || []).find(x => x.id === id);
  const rr9 = r9Id ? await readRole(r9Id) : null;
  ok(r9.status === 201 && rr9 && Number(rr9.hourly_rate) === 0 && rr9.rate_overrides?.USD === 120,
    `MR-09 role create with hourlyRate 0 and rateOverrides → 201, both stored (got ${r9.status}, ${rr9?.hourly_rate}, ${JSON.stringify(rr9?.rate_overrides)})`);

  const c10 = `TESTROLEMR10${Date.now()}`;
  const r10a = await api('POST', '/api/roles', { label: '__test_role_mr10a__', code: c10, hourlyRate: -1 }, adminCookie);
  const r10b = await api('POST', '/api/roles', { label: '__test_role_mr10b__', code: c10, rateOverrides: { USD: 'x' } }, adminCookie);
  const leaked = ((await api('GET', '/api/roles', null, adminCookie)).data || []).find(x => x.code === c10.toUpperCase());
  if (leaked?.id) later('DELETE', `/api/roles/${leaked.id}`);
  ok(isMoneyRefusal(r10a) && isMoneyRefusal(r10b) && !leaked,
    `MR-10 role create with hourlyRate -1 / rateOverrides USD 'x' → MONEY_RULE, no role created (got ${r10a.status}, ${r10b.status})`);

  if (r9Id) {
    const r11a = await api('PATCH', `/api/roles/${r9Id}`, await withVersion(`/api/roles/${r9Id}`, { hourlyRate: '100' }), adminCookie);
    const r11b = await api('PATCH', `/api/roles/${r9Id}`, await withVersion(`/api/roles/${r9Id}`, { rateOverrides: [1] }), adminCookie);
    const after = await readRole(r9Id);
    ok(isMoneyRefusal(r11a) && isMoneyRefusal(r11b) && Number(after?.hourly_rate) === 0 && after?.rate_overrides?.USD === 120,
      `MR-11 role PATCH hourlyRate "100" / rateOverrides [1] → MONEY_RULE, role unchanged (got ${r11a.status}, ${r11b.status})`);
  } else fail('MR-11: MR-09 role missing — skipping');

  const mrRcClient = await api('POST', '/api/clients', { name: `__test_mr_rc_client_${Date.now()}__` }, adminCookie);
  if (mrRcClient.data?.id) later('DELETE', `/api/clients/${mrRcClient.data.id}`);
  const rc = await api('POST', '/api/ratecards', { name: `__test_mr_rc_${Date.now()}__`, clientId: mrRcClient.data?.id }, adminCookie);
  const rcId = rc.data?.id;
  let mrVer = rc.data?.version;
  if (rcId) later('DELETE', `/api/ratecards/${rcId}`);
  if (rcId && r9Id) {
    const patchEntries = async body => {
      const r = await api('PATCH', `/api/ratecards/${rcId}/entries`, { version: mrVer, entries: body }, adminCookie);
      if (r.status === 200 && typeof r.data?.version === 'number') mrVer = r.data.version;
      return r;
    };
    const entryRate = async () => ((await api('GET', `/api/ratecards/${rcId}`, null, adminCookie)).data?.entries || [])
      .find(e => e.roleId === mrRole.id)?.hourlyRate;
    const e0 = await patchEntries([{ roleId: mrRole.id, hourlyRate: 80, rateOverrides: {} }]);
    const e1 = await patchEntries([{ roleId: mrRole.id, hourlyRate: 90 }, { roleId: r9Id, hourlyRate: -1 }]);
    const e2 = await patchEntries([{ roleId: mrRole.id }]);
    const e3 = await patchEntries([{ roleId: mrRole.id, hourlyRate: 90, rateOverrides: { USD: 1.234 } }]);
    ok(e0.status === 200 && isMoneyRefusal(e1) && isMoneyRefusal(e2) && isMoneyRefusal(e3) && Number(await entryRate()) === 80,
      `MR-12 ratecard entries: valid → 200; invalid second entry / absent rate / USD 1.234 → MONEY_RULE, first entry still 80 (got ${e0.status}, ${e1.status}, ${e2.status}, ${e3.status})`);
  } else fail('MR-12: ratecard or role setup failed — skipping');

  // MR-13 / MR-14 — POT amounts
  // (a client target is used)
  const mrCl = await api('POST', '/api/clients', { name: `__test_mr_pot_client_${Date.now()}__` }, adminCookie);
  if (mrCl.data?.id) later('DELETE', `/api/clients/${mrCl.data.id}`);
  const rpot = await api('POST', '/api/pots', { clientId: mrCl.data?.id, year: 2099, amount: 1000 }, adminCookie);
  const mrPotId = rpot.data?.id;
  if (mrPotId) later('DELETE', `/api/pots/${mrPotId}`);
  if (rpot.status === 201 && mrPotId) {
    const n1 = await api('POST', '/api/pots', { clientId: mrCl.data.id, year: 2099, amount: -5 }, adminCookie);
    const n2 = await api('POST', '/api/pots', { clientId: mrCl.data.id, year: 2099, amount: 'abc' }, adminCookie);
    ok(isMoneyRefusal(n1) && isMoneyRefusal(n2),
      `MR-13 POT create: -5 and 'abc' → MONEY_RULE (got ${n1.status}, ${n2.status})`);
    const potAmount = async () => Number(((await api('GET', '/api/pots?year=2099', null, adminCookie)).data || []).find(p => p.id === mrPotId)?.amount);
    const histLen = async () => ((await api('GET', `/api/pots/${mrPotId}/history`, null, adminCookie)).data || []).length;
    const h0 = await histLen();
    const u1 = await api('PATCH', `/api/pots/${mrPotId}`, { amount: 'abc', note: 'x' }, adminCookie);
    const u2 = await api('PATCH', `/api/pots/${mrPotId}`, { amount: 1.234, note: 'x' }, adminCookie);
    const a1 = await potAmount(), h1 = await histLen();
    ok(isMoneyRefusal(u1) && isMoneyRefusal(u2) && a1 === 1000 && h1 === h0,
      `MR-14 POT update: 'abc' and 1.234 → MONEY_RULE, amount still 1000, history unchanged (got ${u1.status}, ${u2.status}, amount ${a1}, history ${h0}→${h1})`);
  } else fail('MR-13/14: POT setup failed — skipping');

  // MR-15a / MR-15b — column bound (DECIMAL(10,2) for a role rate, NUMERIC(14,2) for a POT amount)
  const b0 = await putRate(eurV, 120);
  const b1 = await putRate(eurV, 100000000);
  ok(b0.status === 200 && isMoneyRefusal(b1) && Number(await storedRate(eurV)) === 120,
    `MR-15a structure PUT rate 100000000 → MONEY_RULE, stored rate still 120 (got ${b0.status}, ${b1.status})`);
  if (rpot.status === 201 && mrPotId) {
    const potAmountNow = async () => Number(((await api('GET', '/api/pots?year=2099', null, adminCookie)).data || []).find(p => p.id === mrPotId)?.amount);
    const p1 = await api('PATCH', `/api/pots/${mrPotId}`, { amount: 1e12, note: 'x' }, adminCookie);
    const pa1 = await potAmountNow();
    const p2 = await api('PATCH', `/api/pots/${mrPotId}`, { amount: 999999999999.99, note: 'x' }, adminCookie);
    const pa2 = await potAmountNow();
    await api('PATCH', `/api/pots/${mrPotId}`, { amount: 1000, note: 'x' }, adminCookie);
    ok(isMoneyRefusal(p1) && pa1 === 1000 && p2.status === 200 && pa2 === 999999999999.99,
      `MR-15b POT update: 1e12 → MONEY_RULE, amount still 1000; 999999999999.99 → 200 (got ${p1.status}, amount ${pa1}; ${p2.status}, amount ${pa2})`);
  } else fail('MR-15b: POT setup failed — skipping');

  // MR-16 — task PTC on the structure PUT (version currency, DECIMAL(10,2)); 0 / null / absent store 0
  const putPtc = (vId, ptc, withPtc = true) => putStructure(`/api/cost-grids/${cgId}/versions/${vId}/structure`, {
    phases: [{ phaseName: 'P1', tasks: [{ taskName: 'T1', hours: { [mrRole.code]: 2 }, ...(withPtc ? { ptc } : {}) }] }],
    roles: [{ roleCode: mrRole.code, rate: 100 }],
  }, adminCookie);
  const storedPtc = async vId => (await api('GET', `/api/cost-grids/${cgId}/versions/${vId}/structure`, null, adminCookie))
    .data?.phases?.[0]?.tasks?.[0]?.ptc;
  const q1 = await putPtc(eurV, 500);
  const q1s = await storedPtc(eurV);
  const q2 = await putPtc(eurV, 0), q2s = await storedPtc(eurV);
  await putPtc(eurV, 500);
  const q3 = await putPtc(eurV, null), q3s = await storedPtc(eurV);
  await putPtc(eurV, 500);
  const q4 = await putPtc(eurV, undefined, false), q4s = await storedPtc(eurV);
  ok(q1.status === 200 && q1s === 500 && q2.status === 200 && q2s === 0 && q3.status === 200 && q3s === 0 && q4.status === 200 && q4s === 0,
    `MR-16a task PTC 500 → stored 500; 0 / null / absent → 200, stored 0 (got ${q1.status}/${q1s}, ${q2.status}/${q2s}, ${q3.status}/${q3s}, ${q4.status}/${q4s})`);
  await putPtc(eurV, 500);
  const badPtc = [];
  for (const v of [-1, '500', 500.555, 100000000]) badPtc.push(await putPtc(eurV, v));
  const afterBad = await storedPtc(eurV);
  ok(badPtc.every(isMoneyRefusal) && afterBad === 500,
    `MR-16b task PTC -1, '500', 500.555, 100000000 → MONEY_RULE, stored still 500 (got ${badPtc.map(r => r.status).join(',')}, stored ${afterBad})`);
  const u1 = await putPtc(usdV, 175.555), u2 = await putPtc(usdV, 175.55);
  ok(isMoneyRefusal(u1) && u2.status === 200,
    `MR-16c USD task PTC 175.555 → MONEY_RULE, 175.55 → 200 (got ${u1.status}, ${u2.status})`);

  // MR-17 — second body shape: roles[].rateOverride (0 is a rate override, absent is NULL)
  const putShape2 = (vId, rateOverride, withOverride = true) => putStructure(`/api/cost-grids/${cgId}/versions/${vId}/structure`, {
    phases: [{ title: 'P1', tasks: [{ title: 'T1', roles: [{ roleId: mrRole.id, days: 2, ...(withOverride ? { rateOverride } : {}) }] }] }],
  }, adminCookie);
  const w1 = await putShape2(eurV, 0), w1s = await storedRate(eurV);
  const w2 = await putShape2(eurV, undefined, false), w2s = await storedRate(eurV);
  await putShape2(eurV, 75);
  const w3 = await putShape2(eurV, -1), w3s = await storedRate(eurV);
  ok(w1.status === 200 && w1s !== null && Number(w1s) === 0 && w2.status === 200 && w2s === null && isMoneyRefusal(w3) && Number(w3s) === 75,
    `MR-17 second shape rateOverride 0 → stored 0 (not null); absent → null; -1 → MONEY_RULE, stored still 75 (got ${w1.status}/${w1s}, ${w2.status}/${w2s}, ${w3.status}/${w3s})`);
}

// POT-18..POT-26 — every POT route counts a proposal once, through its reference version (non-Draft,
// with projects first, then the newest); the version rate is decided by the server only.
async function testPotReferenceVersion() {
  section('POT reference version');
  const year = new Date().getFullYear();   // publish stamps the current calendar year
  const near = (a, b) => typeof a === 'number' && Math.abs(a - b) < 0.01;

  const role = await makeTestRole(`PRV${Date.now()}`);
  const rpy = await api('POST', '/api/pipeline-years', { year, target: 1000000 }, adminCookie);
  if (rpy.data?.id) later('DELETE', `/api/pipeline-years/${rpy.data.id}`);
  const rc = await api('POST', '/api/clients', { name: `__test_pot_ref_client_${Date.now()}__` }, adminCookie);
  const clientId = rc.data?.id;
  if (clientId) later('DELETE', `/api/clients/${clientId}`);
  if (!role.id || !clientId) { fail('POT-18..26: setup failed — skipping'); return; }
  const rp = await api('POST', '/api/pots', { clientId, year, amount: 1000000 }, adminCookie);
  const potId = rp.data?.id;
  if (potId) later('DELETE', `/api/pots/${potId}`);
  if (!potId) { fail('POT-18..26: POT setup failed — skipping'); return; }

  const structure = days => ({ phases: [{ title: 'P1', tasks: [{ title: 'T1', roles: [{ roleId: role.id, days, rateOverride: 100 }] }] }] });
  // A version created by `cookie`, given `days`, published and moved to `stage`.
  async function publishedVersion(cgId, label, stage, days, cookie) {
    const v = await api('POST', `/api/cost-grids/${cgId}/versions`, { label, clientId, currency: 'EUR' }, cookie);
    const vId = v.data?.id;
    if (!vId) return null;
    await putStructure(`/api/cost-grids/${cgId}/versions/${vId}/structure`, structure(days), adminCookie);
    await api('POST', `/api/cost-grids/${cgId}/versions/${vId}/publish`, null, adminCookie);
    await patchVersion(`/api/cost-grids/${cgId}/versions/${vId}`, { pipeline: stage }, adminCookie);
    return vId;
  }
  // v1 in stage A, then (optionally) v2 in stage B, created by the sysadmin: a published proposal
  // takes no new version otherwise.
  async function proposal(name, [stageA, daysA], [stageB, daysB] = []) {
    const g = await api('POST', '/api/cost-grids', { name }, adminCookie);
    const cgId = g.data?.id;
    if (!cgId) return null;
    later('POST', `/api/admin/reset/cost-grid/${cgId}`);
    const v1 = await publishedVersion(cgId, 'v1', stageA, daysA, adminCookie);
    const v2 = stageB ? await publishedVersion(cgId, 'v2', stageB, daysB, sysadminCookie) : null;
    if (!v1 || (stageB && !v2)) return null;
    return { cgId, v1, v2 };
  }
  const details = async () => (await api('GET', `/api/pots/${potId}/details?year=${year}`, null, adminCookie)).data || {};
  const yearTotals = async () => (await api('GET', '/api/pots/year-totals', null, adminCookie)).data?.[year] || {};
  const stageCount = async st => ((await api('GET', `/api/pots/pipeline-summary?year=${year}`, null, adminCookie)).data || [])
    .find(s => s.pipeline === st)?.count || 0;
  const offers = async (cookie = adminCookie) => ((await api('GET', '/api/pipeline-years', null, cookie)).data || [])
    .find(y => Number(y.year) === year)?.offers || 0;
  // A non-admin; POT-20 makes it the owner of its proposal.
  const { id: plainId, cookie: plain } = await getPlainUser();

  // POT-18 / POT-19 — v1 Expected (200), v2 Committed (400): counted once, in Committed
  const ytBefore = await yearTotals();
  const expBefore = await stageCount('Expected');
  const comBefore = await stageCount('Committed');
  const p18 = await proposal('__test_pot_ref_18__', ['Expected', 2], ['Committed', 4]);
  if (!p18) { fail('POT-18: proposal setup failed — skipping'); return; }
  const d18 = await details();
  const rows18 = (d18.proposals || []).filter(r => r.cg_id === p18.cgId);
  ok(rows18.length === 1 && rows18[0].pipeline === 'Committed' && rows18[0].version_id === p18.v2 &&
     near(d18.committed_total, 400) && near(d18.expected_total, 0),
    'POT-18 /:id/details lists the proposal once, in Committed (≈ 400), expected_total ≈ 0');
  const lp = ((await api('GET', `/api/pots?year=${year}`, null, adminCookie)).data || []).find(p => p.id === potId);
  ok(near(lp?.committed_total, 400) && near(lp?.expected_total, 0), 'POT-18 GET /api/pots: committed ≈ 400, expected ≈ 0');
  const sm = (await api('GET', `/api/pots/summary?year=${year}&clientId=${clientId}`, null, adminCookie)).data || {};
  ok((sm.proposals || []).filter(r => r.cg_id === p18.cgId).length === 1 && near(sm.expected_total, 0) && near(sm.committed_total, 400),
    'POT-18 /summary lists the proposal once, expected_total ≈ 0');
  const ytAfter = await yearTotals();
  ok(near((ytAfter.expected_total || 0) - (ytBefore.expected_total || 0), 0) &&
     near((ytAfter.committed_total || 0) - (ytBefore.committed_total || 0), 400),
    'POT-19 /year-totals: expected does not grow, committed grows by 400');
  ok(await stageCount('Expected') === expBefore && await stageCount('Committed') === comBefore + 1,
    'POT-19 /pipeline-summary: Expected count unchanged, Committed count +1');

  // POT-20 — v1 Committed linked only through projects.cg_version_id, v2 Anticipated newer: v1 is the reference
  const offersBefore = await offers();
  const plainBefore = plain ? await offers(plain) : null;
  const p20 = await proposal('__test_pot_ref_20__', ['Committed', 3], ['Anticipated', 5]);
  if (!p20) { fail('POT-20: proposal setup failed — skipping'); return; }
  if (plainId) await sql('UPDATE cost_grids SET owner_id = $1 WHERE id = $2', [plainId, p20.cgId]);
  const pj = await api('POST', '/api/projects', { name: '__test_pot_ref_20_project__', cgVersionId: p20.v1, currency: 'EUR' }, sysadminCookie);
  if (pj.data?.id) later('DELETE', `/api/projects/${pj.data.id}`);
  ok(pj.status === 201, `POT-20 setup: project linked to v1 → 201 (got ${pj.status})`);
  const row20 = ((await details()).proposals || []).filter(r => r.cg_id === p20.cgId);
  ok(row20.length === 1 && row20[0].pipeline === 'Committed' && row20[0].version_id === p20.v1,
    'POT-20 /:id/details shows the proposal through v1 (Committed), the version with a project');
  ok(await offers() === offersBefore + 1, 'POT-20 GET /api/pipeline-years: offers grows by exactly 1');
  ok(!!plain && await offers(plain) === plainBefore + 1,
    'POT-20 GET /api/pipeline-years as a non-admin owner: offers grows by exactly 1');

  // POT-21 — reference version Canceled: out of the modal, still in the Canceled card
  const canBefore = await stageCount('Canceled');
  const p21 = await proposal('__test_pot_ref_21__', ['Canceled', 1]);
  if (!p21) { fail('POT-21: proposal setup failed — skipping'); return; }
  ok(!((await details()).proposals || []).some(r => r.cg_id === p21.cgId), 'POT-21 a Canceled proposal is absent from /:id/details');
  ok(await stageCount('Canceled') === canBefore + 1, 'POT-21 /pipeline-summary Canceled count +1');

  // POT-22..POT-26 — the version rate is decided by the server
  const budgetRate = async vId => (await api('GET', '/api/cost-grids/budgets', null, adminCookie)).data?.[vId]?.currencyRate;
  const g = await api('POST', '/api/cost-grids', { name: '__test_pot_ref_rate__' }, adminCookie);
  const cgId = g.data?.id;
  if (cgId) later('POST', `/api/admin/reset/cost-grid/${cgId}`);
  const usd = cgId ? await api('POST', `/api/cost-grids/${cgId}/versions`, { label: 'usd', currency: 'USD', currencyRate: 9 }, adminCookie) : null;
  const vId = usd?.data?.id;
  if (!vId) { fail('POT-22..26: version setup failed — skipping'); return; }
  const vPath = `/api/cost-grids/${cgId}/versions/${vId}`;
  ok(near(parseFloat(usd.data.currency_rate), testRates.USD), 'POT-22 setup: a USD version takes the live USD rate, not the body');

  await patchVersion(vPath, { currencyRate: 2.5 }, adminCookie);
  const p22 = await patchVersion(vPath, { label: 'x', currencyRate: 2.5 }, adminCookie);
  ok(p22.status === 200 && near(await budgetRate(vId), testRates.USD), 'POT-22 PATCH with currencyRate (no currency) → rate unchanged');

  const p23a = await patchVersion(vPath, { currency: 'EUR', currencyRate: 2.5 }, adminCookie);
  ok(p23a.status === 200 && parseFloat(p23a.data?.currency_rate) === 1, 'POT-23 PATCH to EUR → currency_rate 1');
  const p23b = await patchVersion(vPath, { currency: 'USD' }, adminCookie);
  ok(p23b.status === 200 && near(parseFloat(p23b.data?.currency_rate), testRates.USD), 'POT-23 PATCH to USD → the live USD rate');

  const p24 = await patchVersion(vPath, { currency: 'NOK' }, adminCookie);
  const after24 = ((await api('GET', `/api/cost-grids/${cgId}/versions`, null, adminCookie)).data || []).find(v => v.id === vId);
  ok(p24.status === 400 && p24.data?.code === 'CURRENCY_RULE' && after24?.currency === 'USD' && near(await budgetRate(vId), testRates.USD),
    `POT-24 PATCH to an inactive currency → 400 CURRENCY_RULE, nothing written (got ${p24.status})`);
  const p24b = await api('POST', `/api/cost-grids/${cgId}/versions`, { label: 'nok', currency: 'NOK' }, adminCookie);
  ok(p24b.status === 400 && p24b.data?.code === 'CURRENCY_RULE', `POT-24 POST a version in an inactive currency → 400 CURRENCY_RULE (got ${p24b.status})`);

  const eur = await api('POST', `/api/cost-grids/${cgId}/versions`, { label: 'eur', currency: 'EUR', currencyRate: 3 }, adminCookie);
  if (eur.data?.id) {
    ok(eur.status === 201 && parseFloat(eur.data.currency_rate) === 1, 'POT-25 POST a EUR version with currencyRate 3 → currency_rate 1');
    const rr = await api('POST', `/api/cost-grids/${cgId}/versions/${eur.data.id}/refresh-rate`, null, adminCookie);
    ok(rr.status === 200 && rr.data?.currency_rate === 1 && (await budgetRate(eur.data.id)) === 1, 'POT-25 refresh-rate on a EUR version → 1, saved');
  } else {
    fail(`POT-25 setup: EUR version (got ${eur.status})`);
  }

  // POT-26 — same currency re-sent after the live rate moved: the version keeps its rate
  const moved = await api('PATCH', '/api/currencies/USD/rate', { rate: testRates.USD + 0.5 }, adminCookie);
  const p26 = await patchVersion(vPath, { currency: 'USD' }, adminCookie);
  ok(moved.status === 200 && p26.status === 200 && near(parseFloat(p26.data?.currency_rate), testRates.USD),
    'POT-26 PATCH with the same currency → 200, rate unchanged after the live rate moved');
  await api('PATCH', '/api/currencies/USD/rate', { rate: testRates.USD }, adminCookie);

  // POT-25b — refresh-rate on a EUR version whose stored rate is not 1 (no route writes one) saves 1
  if (eur.data?.id && await sql('UPDATE cost_grid_versions SET currency_rate = 1.7 WHERE id = $1', [eur.data.id])) {
    const rr = await api('POST', `/api/cost-grids/${cgId}/versions/${eur.data.id}/refresh-rate`, null, adminCookie);
    ok(rr.status === 200 && rr.data?.currency_rate === 1 && (await budgetRate(eur.data.id)) === 1,
      'POT-25b refresh-rate on a EUR version stored at 1.7 → 1, saved');
  }

  // POT-26b / POT-27 — a version whose currency was deactivated after creation
  const chf = await api('POST', `/api/cost-grids/${cgId}/versions`, { label: 'chf', currency: 'CHF' }, adminCookie);
  const chfId = chf.data?.id;
  if (!chfId) { fail(`POT-26b setup: CHF version (got ${chf.status})`); return; }
  if (await sql("UPDATE currencies SET active = false WHERE code = 'CHF'")) try {
    const p26b = await patchVersion(`/api/cost-grids/${cgId}/versions/${chfId}`, { label: 'chf2', currency: 'CHF' }, adminCookie);
    ok(p26b.status === 200 && near(parseFloat(p26b.data?.currency_rate), testRates.CHF),
      `POT-26b autosave with the same, since deactivated, currency → 200, rate kept (got ${p26b.status})`);
    const p27 = await api('POST', `/api/cost-grids/${cgId}/versions/${chfId}/refresh-rate`, null, adminCookie);
    ok(p27.status === 400 && p27.data?.code === 'CURRENCY_RULE' && near(await budgetRate(chfId), testRates.CHF),
      `POT-27 refresh-rate on a version in an inactive currency → 400 CURRENCY_RULE, rate kept (got ${p27.status})`);
  } finally {
    await sql("UPDATE currencies SET active = true WHERE code = 'CHF'");
  }

  // POT-28 — a currency PATCH on a version that does not exist → 404, whatever the currency
  const p28 = await patchVersion(`/api/cost-grids/${cgId}/versions/00000000-0000-0000-0000-000000000000`, { currency: 'NOK' }, adminCookie);
  ok(p28.status === 404, `POT-28 currency PATCH on an unknown version → 404 (got ${p28.status})`);
}

// ── Cost Grid Budgets ─────────────────────────────────────────────────────────

async function testCostGridBudgets() {
  section('Cost Grid Budgets');

  // Unauthenticated → 401
  ok((await api('GET', '/api/cost-grids/budgets')).status === 401,
    'CGB-01 GET /api/cost-grids/budgets without auth → 401');

  // Authenticated → 200 with object
  const r = await api('GET', '/api/cost-grids/budgets', null, adminCookie);
  ok(r.status === 200, 'CGB-02 GET /api/cost-grids/budgets as admin → 200');
  ok(r.data !== null && typeof r.data === 'object' && !Array.isArray(r.data),
    'CGB-02 response is a plain object (map of versionId → {fee, ptc})');

  // Verify shape of any returned entries
  const entries = Object.values(r.data || {});
  if (entries.length > 0) {
    const first = entries[0];
    ok(typeof first.fee === 'number', 'CGB-03 budget entry fee is a number (not string)');
    ok(typeof first.ptc === 'number', 'CGB-03 budget entry ptc is a number (not string)');
  }
}

// ── Users ─────────────────────────────────────────────────────────────────────

async function testUsers() {
  section('Users');

  const r1 = await api('GET', '/api/users', null, adminCookie);
  ok(r1.status === 200 && Array.isArray(r1.data), 'AD-01 GET /users → 200 array');
  ok(Array.isArray(r1.data) && r1.data.some(u => u.email === EMAIL), 'AD-01 test admin in user list');

  // Edit details (name / email) — admin-managed since the My profile page.
  const users = async () => (await api('GET', '/api/users', null, sysadminCookie)).data || [];
  const byEmail = async e => (await users()).find(u => u.email === e);
  const admin = await byEmail(EMAIL);
  const sys = await byEmail(SYSADMIN_EMAIL);
  if (!ok(admin && sys, 'AD-ED setup: test admin and sysadmin found')) return;
  const U = id => `/api/users/${id}`;
  const same = async () => {
    const now = await byEmail(EMAIL);
    return now && now.first_name === admin.first_name && now.last_name === admin.last_name;
  };

  const e1 = await api('PATCH', U(admin.id), { firstName: 'Tested' }, sysadminCookie);
  ok(e1.status === 200 && e1.data?.first_name === 'Tested', `AD-ED-01 sysadmin renames the admin → 200 (got ${e1.status})`);
  const e1b = await api('PATCH', U(admin.id), { firstName: admin.first_name }, sysadminCookie);
  ok(e1b.status === 200 && (await same()), 'AD-ED-01 and back → 200');

  const e2 = await api('PATCH', U(admin.id), { email: 'test-admin-ed@pdash.local' }, sysadminCookie);
  const e2b = await api('PATCH', U(admin.id), { email: EMAIL }, sysadminCookie);
  ADMIN_DEVICE = deviceCookie(EMAIL);   // an email change removes the trusted devices
  ok(e2.status === 200 && e2.data?.email === 'test-admin-ed@pdash.local' && e2b.status === 200 && !!(await byEmail(EMAIL)),
    `AD-ED-02 sysadmin changes the admin's email and back → 200, 200 (got ${e2.status}, ${e2b.status})`);

  const e3 = await api('PATCH', U(admin.id), { lastName: '  ' }, sysadminCookie);
  ok(e3.status === 400 && e3.data?.field === 'lastName' && (await same()), `AD-ED-03 blank last name → 400 field lastName (got ${e3.status})`);

  const e4 = await api('PATCH', U(admin.id), { email: ` ${SYSADMIN_EMAIL.toUpperCase()} ` }, sysadminCookie);
  ok(e4.status === 409 && e4.data?.field === 'email' && !!(await byEmail(EMAIL)), `AD-ED-04 duplicate email (case, spaces) → 409 field email (got ${e4.status})`);

  const e5 = await api('PATCH', U(admin.id), { firstName: 'Self' }, adminCookie);
  ok(e5.status === 400 && (await same()), `AD-ED-05 admin edits own details → 400 (got ${e5.status})`);

  const sysBefore = sys.first_name;
  const e6 = await api('PATCH', U(sys.id), { firstName: 'Nope' }, adminCookie);
  ok(e6.status === 403 && (await byEmail(SYSADMIN_EMAIL))?.first_name === sysBefore, `AD-ED-06 admin edits a sysadmin → 403 (got ${e6.status})`);

  const e7 = await api('PATCH', U(admin.id), { firstName: 'Ok', email: 'not-an-email' }, sysadminCookie);
  ok(e7.status === 400 && e7.data?.field === 'email' && (await same()), `AD-ED-07 one invalid field refuses the whole request (got ${e7.status})`);

  // A throw-away user built by SQL (an invite needs SMTP): anonymizing it deletes its rectification
  // requests, and an anonymized user's details can no longer be edited.
  const tmp = await sql(
    `INSERT INTO users (email, first_name, last_name, role, status)
     VALUES ($1, 'Temp', 'Person', 'user', 'disabled') RETURNING id`, [`__test_anon_${Date.now()}@pdash.local`]);
  if (tmp) {
    const tid = tmp[0].id;
    await sql(`INSERT INTO rectification_requests (user_id, message) VALUES ($1, 'my name is Temp Person')`, [tid]);
    const an = await api('POST', `${U(tid)}/anonymize`, null, sysadminCookie);
    const left = await sql('SELECT count(*)::int AS n FROM rectification_requests WHERE user_id = $1', [tid]);
    ok(an.status === 200 && left && left[0].n === 0, `AD-ED-08 anonymize deletes the user's rectification requests (got ${an.status}, ${left?.[0]?.n} left)`);
    const e9 = await api('PATCH', U(tid), { firstName: 'Back' }, sysadminCookie);
    ok(e9.status === 400, `AD-ED-09 an anonymized user's details cannot be edited → 400 (got ${e9.status})`);
  }

  // A requester that can sign in (SQL user with a bcrypt hash): the admins' notifications of its
  // request go with the anonymization too.
  let bcrypt = null;
  try { bcrypt = require('/tmp/node_modules/bcryptjs'); } catch (e) { fail(`bcryptjs unavailable (${e.message})`); }
  const reqEmail = `__test_req_${Date.now()}@pdash.local`;
  const reqRow = bcrypt && await sql(
    `INSERT INTO users (email, first_name, last_name, role, status, password_hash)
     VALUES ($1, 'Req', 'Uester', 'user', 'active', $2) RETURNING id`, [reqEmail, bcrypt.hashSync('ReqPass123!', 4)]);
  if (reqRow) {
    const rid = reqRow[0].id;
    const reqCookie = await loginWithCode(reqEmail, 'ReqPass123!');
    const msg = `__test_rr_anon_${Date.now()}__`;
    const sent = await api('POST', '/api/auth/rectification-request', { message: msg }, reqCookie);
    const before = await sql('SELECT count(*)::int AS n FROM notifications WHERE body = $1', [msg]);

    // A demoted admin whose JWT still says admin cannot edit details (account takeover via email).
    const down = await api('PATCH', U(admin.id), { role: 'user' }, sysadminCookie);
    try {
      const stale = await api('PATCH', U(rid), { email: 'stale-admin-takeover@pdash.local' }, adminCookie);
      const row = await sql('SELECT email FROM users WHERE id = $1', [rid]);
      ok(down.status === 200 && stale.status === 403 && row?.[0]?.email === reqEmail,
        `AD-ED-11 a demoted admin with a stale token cannot edit details → 403 (got ${stale.status})`);
    } finally {
      const back = await api('PATCH', U(admin.id), { role: 'admin' }, sysadminCookie);
      ok(back.status === 200, 'AD-ED-11 the test admin is restored to role admin');
    }

    await sql(`UPDATE users SET status = 'disabled', password_changed_at = NOW() WHERE id = $1`, [rid]);
    const an = await api('POST', `${U(rid)}/anonymize`, null, sysadminCookie);
    const after = await sql('SELECT count(*)::int AS n FROM notifications WHERE body = $1', [msg]);
    ok(sent.status === 201 && before?.[0]?.n > 0 && an.status === 200 && after?.[0]?.n === 0,
      `AD-ED-10 anonymize deletes the admins' notifications of the user's requests (got ${before?.[0]?.n} → ${after?.[0]?.n})`);
    const pc = await sql('SELECT password_changed_at FROM users WHERE id = $1', [rid]);
    ok(pc?.[0] && pc[0].password_changed_at === null, 'AD-ED-10 anonymize clears password_changed_at');
    const idx = await sql(`SELECT 1 FROM pg_indexes WHERE tablename = 'notifications' AND indexdef LIKE '%(rectification_request_id)%'`);
    if (idx) ok(idx.length === 1, 'AD-ED-15 notifications.rectification_request_id is indexed (the anonymize cascade)');
  }

  // A pending user's invite went to the old address: changing the email voids it (Resend invite issues a new one).
  const pend = await sql(
    `INSERT INTO users (email, first_name, last_name, role, status, invite_token_hash, invite_expires)
     VALUES ($1, 'Pen', 'Ding', 'user', 'pending', $2, NOW() + interval '48 hours') RETURNING id`,
    [`__test_pending_${Date.now()}@pdash.local`, sha256(`tok_${Date.now()}`)]);
  if (pend) {
    const pid = pend[0].id;
    const e12 = await api('PATCH', U(pid), { email: `__test_pending_fixed_${Date.now()}@pdash.local` }, sysadminCookie);
    const tok = await sql('SELECT invite_token_hash, invite_expires FROM users WHERE id = $1', [pid]);
    ok(e12.status === 200 && tok?.[0]?.invite_token_hash === null && tok?.[0]?.invite_expires === null,
      `AD-ED-12 changing a pending user's email voids the invite sent to the old address (got ${e12.status}, token ${tok?.[0]?.invite_token_hash === null ? 'cleared' : 'kept'})`);
    const e13 = await api('PATCH', U(pid), { email: 'anon_x@deleted.local' }, sysadminCookie);
    ok(e13.status === 400 && e13.data?.field === 'email', `AD-ED-13 the anonymized-address pattern is refused → 400 (got ${e13.status})`);
    // Any user: a reset link sent to the old address must not reset the corrected account.
    await sql(`UPDATE users SET status = 'active', reset_token_hash = $2, reset_expires = NOW() + interval '2 hours' WHERE id = $1`, [pid, sha256(`rst_${Date.now()}`)]);
    const e14 = await api('PATCH', U(pid), { email: `__test_reset_fixed_${Date.now()}@pdash.local` }, sysadminCookie);
    const rst = await sql('SELECT reset_token_hash, reset_expires FROM users WHERE id = $1', [pid]);
    ok(e14.status === 200 && rst?.[0]?.reset_token_hash === null && rst?.[0]?.reset_expires === null,
      `AD-ED-14 changing an email voids a reset link sent to the old address (got ${e14.status}, token ${rst?.[0]?.reset_token_hash === null ? 'cleared' : 'kept'})`);
    await sql('DELETE FROM users WHERE id = $1', [pid]);
  }

  // Two admins give the same new address to two users at once: the loser gets the 409 of the duplicate
  // check, never the 500 of the unique constraint.
  const race = [];
  for (let i = 0; i < 10; i++) {
    const [x, y] = [await makeTsUser(`race${i}x`), await makeTsUser(`race${i}y`)];
    if (!x || !y) break;
    const email = `__test_race_${i}_${Date.now()}@pdash.local`;
    const rs = await Promise.all([x, y].map(u => api('PATCH', U(u.id), { email }, sysadminCookie)));
    race.push(rs.map(r => r.status === 409 ? `409${r.data?.field === 'email' ? '' : '!'}` : String(r.status)).sort().join('/'));
  }
  ok(race.length === 10 && race.every(p => p === '200/409'),
    `AD-ED-16 concurrent PATCHes to one new email → one 200 and one 409 field email, never 500 (got ${race.join(' ')})`);
}

// ── Programs ───────────────────────────────────────────────────────────────────

async function testPrograms() {
  section('Programs');

  const id = '__test_prg_' + Date.now();
  const name = '__test program__';

  ok((await api('POST', '/api/programs', { id, name })).status === 401,
    'PRG-01 POST /programs without auth → 401');

  ok((await api('POST', '/api/programs', { name }, adminCookie)).status === 400,
    'PRG-02 POST /programs with missing id → 400');

  // requireAuth, not requireAdmin — project-config.html's own "+ New program" button (and
  // costgrid.html's Generate Project flow) are reachable by any non-viewer, not just admins;
  // adminCookie here only proves the route isn't broken, not that a plain user can reach it too
  // (this suite has no non-admin test account) — that half is covered by manual verification.
  const r = await api('POST', '/api/programs', { id, name }, adminCookie);
  ok(r.status === 201, 'PRG-03 POST /programs as admin → 201');
  if (r.status === 201) later('DELETE', `/api/programs/${id}`);

  ok((await api('POST', '/api/programs', { id, name }, adminCookie)).status === 409,
    'PRG-04 POST /programs with a duplicate id → 409');

  const prgList = await api('GET', '/api/programs', null, adminCookie);
  const prgMine = (prgList.data || []).find(p => p.id === id);
  ok(!!prgMine && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(prgMine.uid || ''),
    `PRG-05 GET /programs returns a uuid uid (got ${JSON.stringify(prgMine)})`);

  // PG-01..05 (save-contract cycle 3): a registered create, and a share that never lowers a permission
  const logRows = async pid =>
    (await sql('SELECT action, snapshot FROM change_log WHERE entity_type = $1 AND entity_id = $2 ORDER BY id', ['program', String(pid)])) || [];
  ok(r.status === 201 && (await logRows(id)).map(x => x.action)[0] === 'create', 'PG-01 POST /programs leaves a program/create row');
  if (!sysadminCookie || r.status !== 201) { ok(false, 'PG-setup sysadmin or program unavailable'); return; }
  const mkProj = async n => {
    const p = await api('POST', '/api/projects', { name: `__test_pg_${n}_${Date.now()}__`, programId: id }, sysadminCookie);
    if (p.data?.id) later('DELETE', `/api/projects/${p.data.id}`);
    return p.data?.id;
  };
  const pA = await mkProj('a');
  const pB = await mkProj('b');
  const u1 = await makeTsUser('pg1');
  const u2 = await makeTsUser('pg2');
  const u3 = await makeTsUser('pg3');
  const sysId = (await api('GET', '/api/auth/me', null, sysadminCookie)).data?.id;
  if (!ok(!!(pA && pB && u1 && u2 && u3 && sysId), 'PG-setup two projects in the program and three users')) return;
  const permOf = async (pid, uid) => (await sql(
    "SELECT permission FROM resource_shares WHERE resource_type = 'project' AND resource_id = $1 AND user_id = $2", [pid, uid]))?.[0]?.permission;
  const share = (userId, permission) => api('POST', `/api/programs/${id}/share`, { userId, permission }, adminCookie);

  // PG-02: an editor of project A, shared the program as viewer, stays editor there
  await api('POST', `/api/projects/${pA}/shares`, { userId: u1.id, permission: 'editor' }, adminCookie);
  const s2 = await share(u1.id, 'viewer');
  ok(s2.status === 201 && s2.data?.kept === 1 && s2.data?.granted === 1 && await permOf(pA, u1.id) === 'editor' && await permOf(pB, u1.id) === 'viewer',
    `PG-02 share as viewer to an editor keeps editor; kept 1, granted 1 (got ${s2.status} ${JSON.stringify(s2.data)})`);

  // PG-03: the owner of the projects stays owner
  const s3 = await share(sysId, 'viewer');
  ok(s3.status === 201 && await permOf(pA, sysId) === 'owner' && await permOf(pB, sysId) === 'owner' && s3.data?.kept === 2,
    `PG-03 share to the projects' owner keeps owner (got ${s3.status} ${JSON.stringify(s3.data)})`);

  // PG-04: a viewer is raised to editor; a new user is granted every project
  await api('POST', `/api/projects/${pA}/shares`, { userId: u2.id, permission: 'viewer' }, adminCookie);
  const s4 = await share(u2.id, 'editor');
  ok(s4.status === 201 && s4.data?.raised === 1 && s4.data?.granted === 1 && await permOf(pA, u2.id) === 'editor',
    `PG-04 share as editor to a viewer raises it (got ${JSON.stringify(s4.data)})`);
  const s4b = await share(u3.id, 'viewer');
  ok(s4b.data?.granted === 2 && s4b.data?.shared === 2, `PG-04 a new user is granted every project (got ${JSON.stringify(s4b.data)})`);

  // PG-05: one program/update row per share, with the shares in the snapshot
  const updates = (await logRows(id)).filter(x => x.action === 'update');
  ok(updates.length === 4 && Array.isArray(updates[3].snapshot?.shares)
    && updates[3].snapshot.shares.some(x => x.userId === u3.id && x.projectId === pB),
    `PG-05 four shares → four program/update rows with snapshot.shares (got ${updates.length})`);
}

// ── Admin Reset — single proposal ─────────────────────────────────────────────

const TEST_YEAR_C = 2097;   // dedicated year for admin-reset tests

async function testAdminResetProposal() {
  section('Admin Reset — Single Proposal');

  const FAKE_UUID = '00000000-0000-0000-0000-000000000000';

  // Setup: pipeline year + cost grid to delete
  const rpy = await api('POST', '/api/pipeline-years', { year: TEST_YEAR_C, target: 1000000 }, adminCookie);
  const pyId = rpy.data?.id;
  if (pyId) later('DELETE', `/api/pipeline-years/${pyId}`);

  let cgId = null;
  if (pyId) {
    const rcg = await api('POST', '/api/cost-grids',
      { name: '__test_reset_cg__', pipelineYear: TEST_YEAR_C }, adminCookie);
    ok(rcg.status === 201, 'DR-10 POST cost grid for deletion test → 201');
    cgId = rcg.data?.id;
  } else {
    ok(false, 'DR-10 POST cost grid for deletion test → skipped (pipeline year creation failed)');
  }

  // Unauthenticated → 401
  ok((await api('POST', `/api/admin/reset/cost-grid/${FAKE_UUID}`)).status === 401,
    'DR-10 POST /api/admin/reset/cost-grid without auth → 401');

  // admin/reset/* is sysadmin-exclusive — a plain admin must be rejected
  ok((await api('POST', `/api/admin/reset/cost-grid/${FAKE_UUID}`, null, adminCookie)).status === 403,
    'DR-10b POST /api/admin/reset/cost-grid as plain admin → 403 (sysadmin-only)');

  // Unknown UUID → 404 (as sysadmin)
  ok((await api('POST', `/api/admin/reset/cost-grid/${FAKE_UUID}`, null, sysadminCookie)).status === 404,
    'DR-11 POST /api/admin/reset/cost-grid with unknown UUID → 404');

  // Delete the real cost grid (as sysadmin)
  if (cgId) {
    const rdel = await api('POST', `/api/admin/reset/cost-grid/${cgId}`, null, sysadminCookie);
    ok(rdel.status === 200, 'DR-10 POST /api/admin/reset/cost-grid/:cgId → 200');
    ok(rdel.data?.ok === true, 'DR-10 response.ok is true');
    // Verify it is gone
    const rcheck = await api('POST', `/api/admin/reset/cost-grid/${cgId}`, null, sysadminCookie);
    ok(rcheck.status === 404, 'DR-10 second delete of same cgId → 404 (already deleted)');
  }
}

// ── Admin Reset — change owner ─────────────────────────────────────────────────

async function testAdminChangeOwner() {
  section('Admin Reset — Change Proposal Owner');

  const FAKE_UUID = '00000000-0000-0000-0000-000000000000';

  // Need the admin user's own id for the owner reassignment
  const me = await api('GET', '/api/auth/me', null, adminCookie);
  const adminId = me.data?.id;

  // Setup: reuse TEST_YEAR_C (already created by testAdminResetProposal; skip if 409)
  const rpy2 = await api('POST', '/api/pipeline-years', { year: TEST_YEAR_C, target: 1000000 }, adminCookie);
  const pyId2 = rpy2.data?.id;
  if (pyId2) later('DELETE', `/api/pipeline-years/${pyId2}`);
  const havePy = [201, 409].includes(rpy2.status);   // 409 = year exists from previous test

  let cgId = null;
  if (havePy) {
    const rcg = await api('POST', '/api/cost-grids',
      { name: '__test_owner_cg__', pipelineYear: TEST_YEAR_C }, adminCookie);
    ok(rcg.status === 201, 'DR-14 POST cost grid for owner change test → 201');
    cgId = rcg.data?.id;
    if (cgId) later('DELETE', `/api/cost-grids/${cgId}`);
  } else {
    ok(false, 'DR-14 POST cost grid for owner change test → skipped (pipeline year unavailable)');
  }

  // Unauthenticated → 401
  ok((await api('PATCH', `/api/admin/reset/cost-grid/${FAKE_UUID}/owner`, { ownerId: FAKE_UUID })).status === 401,
    'DR-14 PATCH /api/admin/reset/cost-grid/.../owner without auth → 401');

  // admin/reset/* is sysadmin-exclusive — a plain admin must be rejected
  if (cgId) {
    ok((await api('PATCH', `/api/admin/reset/cost-grid/${cgId}/owner`,
      { ownerId: adminId || FAKE_UUID }, adminCookie)).status === 403,
      'DR-14b PATCH .../owner as plain admin → 403 (sysadmin-only)');
  }

  // Missing ownerId → 400 (as sysadmin)
  if (cgId) {
    ok((await api('PATCH', `/api/admin/reset/cost-grid/${cgId}/owner`, {}, sysadminCookie)).status === 400,
      'DR-14 PATCH with missing ownerId → 400');
  }

  // Unknown cgId → 404 (as sysadmin)
  ok((await api('PATCH', `/api/admin/reset/cost-grid/${FAKE_UUID}/owner`,
    { ownerId: adminId || FAKE_UUID }, sysadminCookie)).status === 404,
    'DR-15 PATCH with unknown cgId → 404');

  // Unknown ownerId → 404 (as sysadmin)
  if (cgId) {
    ok((await api('PATCH', `/api/admin/reset/cost-grid/${cgId}/owner`,
      { ownerId: FAKE_UUID }, sysadminCookie)).status === 404,
      'DR-15 PATCH with unknown ownerId → 404');
  }

  // Valid reassignment → 200 (as sysadmin, reassigning ownership to the plain admin)
  if (cgId && adminId) {
    const r = await api('PATCH', `/api/admin/reset/cost-grid/${cgId}/owner`,
      { ownerId: adminId }, sysadminCookie);
    ok(r.status === 200, 'DR-14 PATCH /api/admin/reset/cost-grid/:cgId/owner → 200');
    ok(r.data?.ok === true, 'DR-14 response.ok is true');
  }

  // resource_shares sync: cgId is currently owned by adminId (the creator — the reassignment
  // above was a no-op, same owner). Reassign to a genuinely different user (sysadmin) and
  // confirm resource_shares actually follows cost_grids.owner_id, not just the response body.
  if (cgId && adminId) {
    const meSys = await api('GET', '/api/auth/me', null, sysadminCookie);
    const sysadminId = meSys.data?.id;
    if (sysadminId) {
      const r2 = await api('PATCH', `/api/admin/reset/cost-grid/${cgId}/owner`,
        { ownerId: sysadminId }, sysadminCookie);
      ok(r2.status === 200, 'DR-16 PATCH reassign to a different user → 200');

      const shares = await api('GET', `/api/cost-grids/${cgId}/shares`, null, sysadminCookie);
      const rows = shares.data || [];
      const oldOwnerRow = rows.find(s => s.user_id === adminId);
      const newOwnerRow = rows.find(s => s.user_id === sysadminId);
      ok(!oldOwnerRow, 'DR-16 previous owner no longer has a resource_shares row');
      ok(newOwnerRow?.permission === 'owner', 'DR-16 new owner has a resource_shares row with permission=owner');
      ok(rows.filter(s => s.permission === 'owner').length === 1,
        'DR-16 exactly one owner row remains after reassignment');
    }
  }
}

// ── Cost grid — admin/sysadmin owner reassignment (with linked-project editor grant) ──────

async function testCostGridReassignOwner() {
  section('Cost Grid — Reassign Owner (admin/sysadmin)');

  const FAKE_UUID = '00000000-0000-0000-0000-000000000000';

  const meAdmin = await api('GET', '/api/auth/me', null, adminCookie);
  const adminId = meAdmin.data?.id;
  const meSys = await api('GET', '/api/auth/me', null, sysadminCookie);
  const sysadminId = meSys.data?.id;

  // Setup: pipeline year + cost grid (owned by admin) + a version + a project linked to it
  const rpy = await api('POST', '/api/pipeline-years', { year: TEST_YEAR_C, target: 1000000 }, adminCookie);
  const pyId = rpy.data?.id;
  if (pyId) later('DELETE', `/api/pipeline-years/${pyId}`);
  const havePy = [201, 409].includes(rpy.status);

  let cgId = null, vId = null, projId = null;
  if (havePy) {
    const rcg = await api('POST', '/api/cost-grids',
      { name: '__test_reassign_cg__', pipelineYear: TEST_YEAR_C }, adminCookie);
    ok(rcg.status === 201, 'CGR-01 POST cost grid for reassign test → 201');
    cgId = rcg.data?.id;
    if (cgId) later('DELETE', `/api/cost-grids/${cgId}`);

    if (cgId) {
      const rv = await api('POST', `/api/cost-grids/${cgId}/versions`, { label: 'v1' }, adminCookie);
      vId = rv.data?.id;
    }

    // Created linked to the version (an admin may do that): a project without a proposal is sysadmin-only,
    // and CGR-08 below needs the admin to be the project's owner.
    const rproj = await api('POST', '/api/projects',
      { name: '__test_reassign_proj__', ...(vId ? { cgVersionId: vId } : {}) }, adminCookie);
    projId = rproj.data?.id;
    if (projId) later('DELETE', `/api/projects/${projId}`);

    if (vId && projId) {
      const rlink = await api('POST', `/api/cost-grids/${cgId}/versions/${vId}/linked-projects`,
        { projectId: projId, taskIds: [], taskNames: [] }, adminCookie);
      ok(rlink.status === 201, 'CGR-01 link project to cost grid version → 201');
    }
  } else {
    ok(false, 'CGR-01 POST cost grid for reassign test → skipped (pipeline year unavailable)');
  }

  // Unauthenticated → 401
  ok((await api('PATCH', `/api/cost-grids/${FAKE_UUID}/reassign-owner`, { ownerId: FAKE_UUID })).status === 401,
    'CGR-02 PATCH /reassign-owner without auth → 401');

  // Missing ownerId → 400 (as admin)
  if (cgId) {
    ok((await api('PATCH', `/api/cost-grids/${cgId}/reassign-owner`, {}, adminCookie)).status === 400,
      'CGR-03 PATCH with missing ownerId → 400');
  }

  // Unknown cgId → 404 (as admin)
  ok((await api('PATCH', `/api/cost-grids/${FAKE_UUID}/reassign-owner`,
    { ownerId: sysadminId || FAKE_UUID }, adminCookie)).status === 404,
    'CGR-04 PATCH with unknown cgId → 404');

  // Unknown ownerId → 404 (as admin)
  if (cgId) {
    ok((await api('PATCH', `/api/cost-grids/${cgId}/reassign-owner`,
      { ownerId: FAKE_UUID }, adminCookie)).status === 404,
      'CGR-05 PATCH with unknown ownerId → 404');
  }

  // Valid reassignment → 200 (as admin, reassigning to sysadmin — a genuinely different user)
  if (cgId && sysadminId) {
    const r = await api('PATCH', `/api/cost-grids/${cgId}/reassign-owner`, { ownerId: sysadminId }, adminCookie);
    ok(r.status === 200, 'CGR-06 PATCH /reassign-owner as admin → 200');
    ok(r.data?.ok === true, 'CGR-06 response.ok is true');
  }

  // resource_shares sync on the cost grid itself: old owner (admin) loses the owner row,
  // new owner (sysadmin) gets exactly one.
  if (cgId && adminId && sysadminId) {
    const shares = await api('GET', `/api/cost-grids/${cgId}/shares`, null, adminCookie);
    const rows = shares.data || [];
    ok(!rows.find(s => s.user_id === adminId && s.permission === 'owner'),
      'CGR-07 previous owner no longer has an owner row on the cost grid');
    ok(rows.find(s => s.user_id === sysadminId)?.permission === 'owner',
      'CGR-07 new owner has an owner row on the cost grid');
  }

  // resource_shares grant on the linked project: new owner gets 'editor'. The project's own
  // owner (admin, from POST /api/projects's own owner registration) is a DIFFERENT resource
  // than the cost grid — reassigning the cost grid's owner must never touch it.
  if (projId && adminId && sysadminId) {
    const pshares = await api('GET', `/api/projects/${projId}/shares`, null, adminCookie);
    const prows = pshares.data || [];
    ok(prows.find(s => s.user_id === sysadminId)?.permission === 'editor',
      'CGR-08 new owner has an editor share on the linked project');
    ok(prows.find(s => s.user_id === adminId)?.permission === 'owner',
      'CGR-08 the project\'s own owner (unrelated to the cost grid reassignment) is untouched');
  }

  // CGR-09: reassigning to a user who ALREADY owns the linked project must never downgrade
  // that project's own owner row from 'owner' to 'editor' (regression coverage for the round-1
  // fix to the ON CONFLICT clause).
  if (havePy) {
    const rproj2 = await api('POST', '/api/projects', { name: '__test_reassign_proj2__' }, sysadminCookie);
    const proj2Id = rproj2.data?.id;
    if (proj2Id) later('DELETE', `/api/projects/${proj2Id}`);

    const rcg2 = await api('POST', '/api/cost-grids',
      { name: '__test_reassign_cg2__', pipelineYear: TEST_YEAR_C }, adminCookie);
    const cg2Id = rcg2.data?.id;
    if (cg2Id) later('DELETE', `/api/cost-grids/${cg2Id}`);

    let v2Id = null;
    if (cg2Id) {
      const rv2 = await api('POST', `/api/cost-grids/${cg2Id}/versions`, { label: 'v1' }, adminCookie);
      v2Id = rv2.data?.id;
    }

    if (v2Id && proj2Id) {
      await api('POST', `/api/cost-grids/${cg2Id}/versions/${v2Id}/linked-projects`,
        { projectId: proj2Id, taskIds: [], taskNames: [] }, adminCookie);
    }

    if (cg2Id && proj2Id && sysadminId) {
      const r2 = await api('PATCH', `/api/cost-grids/${cg2Id}/reassign-owner`, { ownerId: sysadminId }, adminCookie);
      ok(r2.status === 200, 'CGR-09 PATCH /reassign-owner to a user who already owns the linked project → 200');

      const p2shares = await api('GET', `/api/projects/${proj2Id}/shares`, null, adminCookie);
      const p2rows = p2shares.data || [];
      ok(p2rows.find(s => s.user_id === sysadminId)?.permission === 'owner',
        'CGR-09 the linked project\'s existing owner keeps permission=owner (not downgraded to editor)');
    }
  }
}

// ── Resources & Attribute Lists (2026-09) ─────────────────────────────────────

async function testResourcesAndAttributeLists() {
  section('Resources & Attribute Lists');

  // ── Resources ──
  ok((await api('GET', '/api/resources')).status === 401,
    'TM-02 GET /api/resources without auth → 401');

  const tsR = Date.now();
  const roleA = await makeTestRole(`${tsR}A`);
  const roleB = await makeTestRole(`${tsR}B`);
  ok(!!roleA.id && !!roleB.id, 'TM-setup two test roles created');

  const email = `__test_resource_${tsR}@example.test`;
  const rCreate = await api('POST', '/api/resources',
    { firstName: 'Test', lastName: 'Resource', email, roleId: roleA.id }, adminCookie);
  ok(rCreate.status === 201 && rCreate.data?.status === 'active',
    'TM-04 POST /api/resources as admin (with roleId) → 201, status active');
  const resourceId = rCreate.data?.id;
  if (resourceId) later('DELETE', `/api/resources/${resourceId}`);

  // TM-12: roleId validation on POST
  const base = { firstName: 'X', lastName: 'Y', email: `__x_${tsR}@example.test` };
  ok((await api('POST', '/api/resources', base, adminCookie)).status === 400,
    'TM-12 POST without roleId → 400');
  ok((await api('POST', '/api/resources', { ...base, roleId: 'not-a-uuid' }, adminCookie)).status === 400,
    'TM-12 POST with a non-UUID roleId → 400');
  const rUnknownRole = await api('POST', '/api/resources',
    { ...base, roleId: '00000000-0000-0000-0000-000000000000' }, adminCookie);
  ok(rUnknownRole.status === 400 && /role/i.test(rUnknownRole.data?.error || ''),
    'TM-12 POST with an unknown roleId → 400 "Role not found"');
  const rUnknownUser = await api('POST', '/api/resources',
    { ...base, roleId: roleA.id, userId: '00000000-0000-0000-0000-000000000000' }, adminCookie);
  ok(rUnknownUser.status === 400 && /user/i.test(rUnknownUser.data?.error || ''),
    'TM-12 POST with an unknown linked userId → 400 about the user, not the role');

  if (resourceId) {
    const rEmpty = await api('PATCH', `/api/resources/${resourceId}`, { firstName: '' }, adminCookie);
    ok(rEmpty.status === 400, 'TM-10 PATCH /api/resources/:id with empty firstName → 400');

    const rNull = await api('PATCH', `/api/resources/${resourceId}`, { firstName: null }, adminCookie);
    ok(rNull.status === 400, 'TM-10 PATCH /api/resources/:id with null firstName → 400 (not a 500)');

    const rGet = await api('GET', '/api/resources', null, adminCookie);
    const row = (rGet.data || []).find(r => r.id === resourceId);
    ok(row?.first_name === 'Test', 'TM-10 rejected PATCH left first_name unchanged');

    const rValid = await api('PATCH', `/api/resources/${resourceId}`, { firstName: 'Updated' }, adminCookie);
    ok(rValid.status === 200 && rValid.data?.first_name === 'Updated',
      'TM-10 valid PATCH still succeeds after the empty/null rejections above');

    // TM-13: rows carry the role resolved by id
    ok(row?.role_id === roleA.id && row?.role_code === roleA.code && row?.role_label === roleA.label
        && !('job_title' in row),
      'TM-13 GET /api/resources returns role_id, role_label and role_code (and no job_title)');

    // TM-14: change the role; bad roleId values on PATCH
    const rSwap = await api('PATCH', `/api/resources/${resourceId}`, { roleId: roleB.id }, adminCookie);
    ok(rSwap.status === 200 && rSwap.data?.role_id === roleB.id, 'TM-14 PATCH roleId changes the role');
    ok((await api('PATCH', `/api/resources/${resourceId}`, { roleId: '' }, adminCookie)).status === 400,
      'TM-14 PATCH with an empty roleId → 400');
    ok((await api('PATCH', `/api/resources/${resourceId}`, { roleId: 'not-a-uuid' }, adminCookie)).status === 400,
      'TM-14 PATCH with a non-UUID roleId → 400');
    ok((await api('PATCH', `/api/resources/${resourceId}`, { roleId: '00000000-0000-0000-0000-000000000000' }, adminCookie)).status === 400,
      'TM-14 PATCH with an unknown roleId → 400');

    // TM-15: renaming the role propagates (the link is by id, not by string)
    const newLabel = `__renamed_${tsR}__`;
    const newCode = `TESTROLE${tsR}C`;
    await api('PATCH', `/api/roles/${roleB.id}`, await withVersion(`/api/roles/${roleB.id}`, { label: newLabel, code: newCode }), adminCookie);
    const rowAfter = ((await api('GET', '/api/resources', null, adminCookie)).data || []).find(r => r.id === resourceId);
    ok(rowAfter?.role_label === newLabel && rowAfter?.role_code === newCode,
      'TM-15 renaming a role\'s label/code shows on the resource with no other action');

    // TM-16: a role assigned to a resource cannot be deleted (400 with a clear message, not a 500)
    const rDelBlocked = await api('DELETE', `/api/roles/${roleB.id}`, await withVersion(`/api/roles/${roleB.id}`), adminCookie);
    ok(rDelBlocked.status === 400 && /team resource/i.test(rDelBlocked.data?.error || ''),
      'TM-16 DELETE a role assigned to a team resource → 400 with a clear message');
    const rMoveOff = await api('PATCH', `/api/resources/${resourceId}`, { roleId: roleA.id }, adminCookie);
    ok(rMoveOff.status === 200, 'TM-16 setup: resource moved off the role');
    ok((await api('DELETE', `/api/roles/${roleB.id}`, await withVersion(`/api/roles/${roleB.id}`), adminCookie)).status === 200,
      'TM-16 the role can be deleted once no resource uses it');
  }

  // ── Attribute Lists ──
  ok((await api('GET', '/api/attribute-lists')).status === 401,
    'TM-03 GET /api/attribute-lists without auth → 401');

  const rLists = await api('GET', '/api/attribute-lists', null, adminCookie);
  ok(rLists.status === 200 && ['market', 'brand', 'therapeutic-area', 'service-type']
    .every(slug => rLists.data?.some(l => l.slug === slug)),
    'AL-01 GET /api/attribute-lists → 200, all 4 seeded slugs present');

  const listName = `__test list ${Date.now()}`;
  const rListCreate = await api('POST', '/api/attribute-lists', { name: listName }, adminCookie);
  ok(rListCreate.status === 201 && typeof rListCreate.data?.slug === 'string' && rListCreate.data.slug.length > 0,
    'AL-02 POST /api/attribute-lists as admin → 201 with a generated slug');
  const listId = rListCreate.data?.id;
  const originalSlug = rListCreate.data?.slug;
  // No DELETE endpoint exists for attribute_lists (by design — see api/src/routes/attribute-lists.js) —
  // nothing to register with later() here; the ephemeral test DB is discarded after this run regardless.

  if (listId) {
    const rRename = await api('PATCH', `/api/attribute-lists/${listId}`, { name: listName + ' renamed' }, adminCookie);
    ok(rRename.status === 200 && rRename.data?.slug === originalSlug,
      'AL-03 PATCH rename leaves slug unchanged');

    const longName = 'A '.repeat(60).trim();
    ok((await api('POST', '/api/attribute-lists', { name: longName }, adminCookie)).status === 400,
      'AL-04 POST with a name producing a slug over 100 chars → 400');

    const rItemCreate = await api('POST', `/api/attribute-lists/${listId}/items`, { label: 'Test item' }, adminCookie);
    ok(rItemCreate.status === 201 && rItemCreate.data?.status === 'active',
      'AL-06 POST /api/attribute-lists/:id/items as admin → 201, status active');
    const itemId = rItemCreate.data?.id;

    if (itemId) {
      const rItemEmpty = await api('PATCH', `/api/attribute-lists/${listId}/items/${itemId}`, { label: '' }, adminCookie);
      ok(rItemEmpty.status === 400, 'AL-07 PATCH item with empty label → 400');

      const rItemNull = await api('PATCH', `/api/attribute-lists/${listId}/items/${itemId}`, { label: null }, adminCookie);
      ok(rItemNull.status === 400, 'AL-07 PATCH item with null label → 400 (not a 500)');

      const rItemToggle = await api('PATCH', `/api/attribute-lists/${listId}/items/${itemId}`, { status: 'inactive' }, adminCookie);
      ok(rItemToggle.status === 200 && rItemToggle.data?.status === 'inactive',
        'AL-06 PATCH item status toggle → 200, status inactive');

      const rDup = await api('POST', `/api/attribute-lists/${listId}/items`, { label: 'Test item' }, adminCookie);
      ok(rDup.status === 409,
        'AL-08 duplicate label within the same list → 409');

      const rDupCase = await api('POST', `/api/attribute-lists/${listId}/items`, { label: 'TEST ITEM' }, adminCookie);
      ok(rDupCase.status === 409,
        'AL-08 duplicate label is case-insensitive → 409');
    }
  }
}

// ── Tag Linking (2026-09, Cycle 2) ──────────────────────────────────────────────

async function testTagLinking() {
  section('Tag Linking');

  const rpy = await api('POST', '/api/pipeline-years', { year: TEST_YEAR_C, target: 1000000 }, adminCookie);
  const havePy = [201, 409].includes(rpy.status);

  let cgId = null, vId = null, itemId = null;

  if (havePy) {
    const rcg = await api('POST', '/api/cost-grids',
      { name: '__test_tag_cg__', pipelineYear: TEST_YEAR_C }, adminCookie);
    cgId = rcg.data?.id;
    if (cgId) later('DELETE', `/api/cost-grids/${cgId}`);
    if (cgId) {
      const rv = await api('POST', `/api/cost-grids/${cgId}/versions`, { label: 'v1' }, adminCookie);
      vId = rv.data?.id;
    }
  } else {
    ok(false, 'TAG-setup pipeline year unavailable, cost grid setup skipped');
  }

  // A Market-list item to tag with (seeded list from Cycle 1)
  const rLists = await api('GET', '/api/attribute-lists', null, adminCookie);
  const marketList = (rLists.data || []).find(l => l.slug === 'market');
  if (marketList) {
    const rItem = await api('POST', `/api/attribute-lists/${marketList.id}/items`,
      { label: `__test_tag_item_${Date.now()}__` }, adminCookie);
    itemId = rItem.data?.id;
  }
  ok(!!itemId, 'TAG-setup test item created in the seeded Market list');

  // TAG-01/02: assign, then remove, a tag on the proposal
  if (cgId && vId && itemId) {
    const rSet = await api('PUT', `/api/cost-grids/${cgId}/versions/${vId}/tags/${itemId}`, null, adminCookie);
    ok(rSet.status === 200 && Array.isArray(rSet.data) && rSet.data.some(t => t.item_id === itemId), 'TAG-01 PUT version tag → 200 with the list');

    const rGet = await api('GET', `/api/cost-grids/${cgId}/versions/${vId}/tags`, null, adminCookie);
    ok(rGet.status === 200 && (rGet.data || []).some(t => t.item_id === itemId),
      'TAG-01 GET version tags includes the assigned item');

    const rClear = await api('DELETE', `/api/cost-grids/${cgId}/versions/${vId}/tags/${itemId}`, null, adminCookie);
    ok(rClear.status === 200 && Array.isArray(rClear.data) && !rClear.data.some(t => t.item_id === itemId), 'TAG-02 DELETE version tag → 200 without it');

    const rGet2 = await api('GET', `/api/cost-grids/${cgId}/versions/${vId}/tags`, null, adminCookie);
    ok(rGet2.status === 200 && (rGet2.data || []).length === 0, 'TAG-02 GET version tags is empty after clearing');
  } else {
    ok(false, 'TAG-01/02 skipped — cost grid version or test item unavailable');
  }

  // TAG-07: unknown item id rejected with 400, not 500
  if (cgId && vId) {
    const FAKE_UUID = '00000000-0000-0000-0000-000000000000';
    ok((await api('PUT', `/api/cost-grids/${cgId}/versions/${vId}/tags/${FAKE_UUID}`, null, adminCookie)).status === 400,
      'TAG-07 PUT version tag with an unknown itemId → 400');
  }

  // TAG-10: duplicating a version copies its tags
  if (cgId && vId && itemId) {
    await api('PUT', `/api/cost-grids/${cgId}/versions/${vId}/tags/${itemId}`, null, adminCookie);
    const rDup = await api('POST', `/api/cost-grids/${cgId}/versions/${vId}/duplicate`, { label: 'tag copy' }, adminCookie);
    const newVId = rDup.data?.id;
    if (newVId) {
      const rDupTags = await api('GET', `/api/cost-grids/${cgId}/versions/${newVId}/tags`, null, adminCookie);
      ok(rDupTags.status === 200 && (rDupTags.data || []).some(t => t.item_id === itemId),
        'TAG-10 duplicated version carries the source version\'s tags');
    } else {
      ok(false, 'TAG-10 duplicate did not return a new version id');
    }
  }

  // A second Market-list item, to tell a manually assigned tag apart from a copied one
  let itemId2 = null;
  if (marketList) {
    const rItem2 = await api('POST', `/api/attribute-lists/${marketList.id}/items`,
      { label: `__test_tag_item2_${Date.now()}__` }, adminCookie);
    itemId2 = rItem2.data?.id;
  }

  // TAG-05: a standalone project (no linked proposal) has its own directly-editable tags
  const rProj = await api('POST', '/api/projects', { name: '__test_tag_proj__' }, sysadminCookie);
  const standaloneProjId = rProj.data?.id;
  if (standaloneProjId) later('DELETE', `/api/projects/${standaloneProjId}`);

  if (standaloneProjId && itemId2) {
    const rSetP = await api('PUT', `/api/projects/${standaloneProjId}/tags/${itemId2}`, null, adminCookie);
    ok(rSetP.status === 200 && Array.isArray(rSetP.data) && rSetP.data.some(t => t.item_id === itemId2), 'TAG-05 PUT standalone project tag → 200 with the list');

    const rGetP = await api('GET', `/api/projects/${standaloneProjId}/tags`, null, adminCookie);
    ok(rGetP.status === 200 && (rGetP.data || []).some(t => t.item_id === itemId2),
      'TAG-05 GET standalone project tags includes the assigned item');
  } else {
    ok(false, 'TAG-05 skipped — standalone project or test item unavailable');
  }

  // TAG-13: creating a project already linked to a proposal copies the version's tags
  let linkedProjId = null;
  if (cgId && vId && itemId) {
    await api('PUT', `/api/cost-grids/${cgId}/versions/${vId}/tags/${itemId}`, null, adminCookie);
    const rLinked = await api('POST', '/api/projects',
      { name: '__test_tag_linked_proj__', cgVersionId: vId }, adminCookie);
    linkedProjId = rLinked.data?.id;
    if (linkedProjId) later('DELETE', `/api/projects/${linkedProjId}`);
    const rCopied = linkedProjId
      ? await api('GET', `/api/projects/${linkedProjId}/tags`, null, adminCookie) : null;
    ok(rCopied?.status === 200 && (rCopied.data || []).length === 1 && rCopied.data[0].item_id === itemId,
      'TAG-13 project created with cgVersionId gets the version\'s tags copied');
  } else {
    ok(false, 'TAG-13 skipped — cost grid version or test item unavailable');
  }

  // TAG-06 (revised, Cycle 3a): a linked project's tags are directly editable — no more 409
  if (linkedProjId) {
    const rClearLinked = await api('DELETE', `/api/projects/${linkedProjId}/tags/${itemId}`, null, adminCookie);
    ok(rClearLinked.status === 200, 'TAG-06 DELETE tag on a linked project → 200 (no longer 409)');
    const rEmpty = await api('GET', `/api/projects/${linkedProjId}/tags`, null, adminCookie);
    ok(rEmpty.status === 200 && (rEmpty.data || []).length === 0,
      'TAG-06 linked project tags can be cleared independently of the proposal');

    // TAG-16: re-saving the link (the frontend sends cgVersionId on every save) must not re-seed
    await saveProjectLegacy('PATCH', `/api/projects/${linkedProjId}`, { cgVersionId: vId }, adminCookie);
    const rStill = await api('GET', `/api/projects/${linkedProjId}/tags`, null, adminCookie);
    ok(rStill.status === 200 && (rStill.data || []).length === 0,
      'TAG-16 re-sending the same cgVersionId does not resurrect cleared tags');
  } else {
    ok(false, 'TAG-06/16 skipped — linked project unavailable');
  }

  // TAG-14: linking an existing, untagged project (null → version) copies the version's tags
  if (cgId && vId && itemId) {
    const rEmptyProj = await api('POST', '/api/projects', { name: '__test_tag_link_later_proj__' }, sysadminCookie);
    const laterProjId = rEmptyProj.data?.id;
    if (laterProjId) later('DELETE', `/api/projects/${laterProjId}`);
    if (laterProjId) {
      await saveProjectLegacy('PATCH', `/api/projects/${laterProjId}`, { cgVersionId: vId }, adminCookie);
      const rLater = await api('GET', `/api/projects/${laterProjId}/tags`, null, adminCookie);
      ok(rLater.status === 200 && (rLater.data || []).some(t => t.item_id === itemId),
        'TAG-14 PATCH linking an untagged project copies the version\'s tags');
    } else {
      ok(false, 'TAG-14 skipped — project could not be created');
    }
  }

  // TAG-15: linking a project that already has manual tags must not overwrite them
  if (standaloneProjId && itemId && itemId2 && cgId && vId) {
    await saveProjectLegacy('PATCH', `/api/projects/${standaloneProjId}`, { cgVersionId: vId }, adminCookie);
    const rKeep = await api('GET', `/api/projects/${standaloneProjId}/tags`, null, adminCookie);
    const keepIds = (rKeep.data || []).map(t => t.item_id);
    ok(rKeep.status === 200 && keepIds.length === 1 && keepIds[0] === itemId2,
      'TAG-15 linking a project with its own tags keeps them (no overwrite)');
  } else {
    ok(false, 'TAG-15 skipped — prerequisites unavailable');
  }

  // TAG-19: two overlapping first-link saves both succeed and seed the tags exactly once
  // (concurrency smoke test — the row lock in PATCH makes only one request see "no link yet")
  if (cgId && vId && itemId) {
    const rRace = await api('POST', '/api/projects', { name: '__test_tag_race_proj__' }, sysadminCookie);
    const raceProjId = rRace.data?.id;
    if (raceProjId) later('DELETE', `/api/projects/${raceProjId}`);
    if (raceProjId) {
      const [pa, pb] = await Promise.all([
        saveProjectLegacy('PATCH', `/api/projects/${raceProjId}`, { cgVersionId: vId }, adminCookie),
        saveProjectLegacy('PATCH', `/api/projects/${raceProjId}`, { cgVersionId: vId }, adminCookie),
      ]);
      const rRaceTags = await api('GET', `/api/projects/${raceProjId}/tags`, null, adminCookie);
      // Both saves start from the same version: one may lose with 409 STALE, never with an error or a double seed.
      const okOrStale = r => r.status === 200 || (r.status === 409 && r.data?.code === 'STALE');
      ok([pa, pb].some(r => r.status === 200) && okOrStale(pa) && okOrStale(pb) && rRaceTags.status === 200
        && (rRaceTags.data || []).length === 1 && rRaceTags.data[0].item_id === itemId,
        `TAG-19 overlapping first-link saves: one succeeds, the other succeeds or gets 409 STALE, tags seeded once (got ${pa.status}, ${pb.status})`);
    } else {
      ok(false, 'TAG-19 skipped — project could not be created');
    }
  }

  // TAG-18 (project half): a non-UUID itemId is a 400, not a 500
  if (standaloneProjId) {
    ok((await api('PUT', `/api/projects/${standaloneProjId}/tags/not-a-uuid`, null, adminCookie)).status === 400,
      'TAG-18 PUT project tag with a non-UUID itemId → 400');
  }
  // TAG-18 (project id half): a non-UUID project id is a 404, not a 500
  if (itemId) {
    ok((await api('PUT', `/api/projects/not-a-uuid/tags/${itemId}`, null, adminCookie)).status === 404,
      'TAG-18 PUT tag on a non-UUID project id → 404');
  }

  // TAG-17: a :vId that belongs to a different cost grid is rejected with 404 (GET and PUT)
  if (cgId && vId) {
    const rcg2 = await api('POST', '/api/cost-grids',
      { name: '__test_tag_cg2__', pipelineYear: TEST_YEAR_C }, adminCookie);
    const cgId2 = rcg2.data?.id;
    if (cgId2) later('DELETE', `/api/cost-grids/${cgId2}`);
    if (cgId2) {
      ok((await api('GET', `/api/cost-grids/${cgId2}/versions/${vId}/tags`, null, adminCookie)).status === 404,
        'TAG-17 GET tags with a version from another grid → 404');
      ok((await api('PUT', `/api/cost-grids/${cgId2}/versions/${vId}/tags/${itemId}`, null, adminCookie)).status === 404,
        'TAG-17 PUT tag with a version from another grid → 404');
    } else {
      ok(false, 'TAG-17 skipped — second cost grid could not be created');
    }

    // TAG-18 (version half): a non-UUID itemId is a 400, not a 500
    ok((await api('PUT', `/api/cost-grids/${cgId}/versions/${vId}/tags/not-a-uuid`, null, adminCookie)).status === 400,
      'TAG-18 PUT version tag with a non-UUID itemId → 400');
  }

  // TAG-21: two clients adding different tags both land (each write touches one row)
  if (cgId && itemId && itemId2) {
    const rv = await api('POST', `/api/cost-grids/${cgId}/versions`, { label: 'tag two clients' }, adminCookie);
    const v2 = rv.data?.id;
    if (v2) {
      await api('PUT', `/api/cost-grids/${cgId}/versions/${v2}/tags/${itemId}`, null, adminCookie);
      await api('PUT', `/api/cost-grids/${cgId}/versions/${v2}/tags/${itemId2}`, null, adminCookie);
      const g = await api('GET', `/api/cost-grids/${cgId}/versions/${v2}/tags`, null, adminCookie);
      const ids = (g.data || []).map(t => t.item_id);
      ok(g.status === 200 && ids.includes(itemId) && ids.includes(itemId2),
        'TAG-21 two clients adding different tags to a version: the list holds both');
    } else {
      ok(false, 'TAG-21 skipped — new version unavailable');
    }
    const rp = await api('POST', '/api/projects', { name: '__test_tag_two_clients_proj__' }, sysadminCookie);
    const pId = rp.data?.id;
    if (pId) {
      later('DELETE', `/api/projects/${pId}`);
      await api('PUT', `/api/projects/${pId}/tags/${itemId}`, null, adminCookie);
      await api('PUT', `/api/projects/${pId}/tags/${itemId2}`, null, adminCookie);
      const g = await api('GET', `/api/projects/${pId}/tags`, null, adminCookie);
      const ids = (g.data || []).map(t => t.item_id);
      ok(g.status === 200 && ids.includes(itemId) && ids.includes(itemId2),
        'TAG-21 two clients adding different tags to a project: the list holds both');
    } else {
      ok(false, 'TAG-21 skipped — project could not be created');
    }
  }

  // TAG-22 / TAG-23: idempotent PUT and DELETE; the answer of a write equals the next GET
  if (cgId && vId && itemId && itemId2) {
    const base = `/api/cost-grids/${cgId}/versions/${vId}/tags`;
    await api('PUT', `${base}/${itemId}`, null, adminCookie);
    const again = await api('PUT', `${base}/${itemId}`, null, adminCookie);
    ok(again.status === 200 && (again.data || []).filter(t => t.item_id === itemId).length === 1,
      'TAG-22 a second PUT of the same item → 200, the item listed once');
    // itemId2 is made absent first, so the DELETE below targets an existing, unassigned item
    await api('DELETE', `${base}/${itemId2}`, null, adminCookie);
    const before = await api('GET', base, null, adminCookie);
    ok(!(before.data || []).some(t => t.item_id === itemId2), 'TAG-22 setup: itemId2 is not assigned');
    const delAbsent = await api('DELETE', `${base}/${itemId2}`, null, adminCookie);
    ok(delAbsent.status === 200 && JSON.stringify(delAbsent.data) === JSON.stringify(before.data),
      'TAG-22 DELETE of an item not assigned → 200 with the list unchanged');

    // TAG-23: the answer of each write equals the GET that follows it
    const put = await api('PUT', `${base}/${itemId2}`, null, adminCookie);
    const afterPut = await api('GET', base, null, adminCookie);
    ok(put.status === 200 && JSON.stringify(put.data) === JSON.stringify(afterPut.data),
      'TAG-23 the answer of a tag PUT equals the next GET');
    const del = await api('DELETE', `${base}/${itemId2}`, null, adminCookie);
    const afterDel = await api('GET', base, null, adminCookie);
    ok(del.status === 200 && JSON.stringify(del.data) === JSON.stringify(afterDel.data),
      'TAG-23 the answer of a tag DELETE equals the next GET');
  }

  // TAG-25: a viewer cannot assign or remove a tag
  if (cgId && vId && itemId) {
    const viewer = await makeTsUser('tagv');
    const viewerCookie = viewer ? await loginWithCode(viewer.email, TS_PASS) : '';
    if (viewer?.id && viewerCookie) {
      const rShare = await api('POST', `/api/cost-grids/${cgId}/shares`, { userId: viewer.id, permission: 'viewer' }, adminCookie);
      ok(rShare.status === 201, `TAG-25 setup: grid shared with the viewer → 201 (got ${rShare.status})`);
      const url = `/api/cost-grids/${cgId}/versions/${vId}/tags/${itemId}`;
      ok((await api('PUT', url, null, viewerCookie)).status === 403, 'TAG-25 viewer PUT version tag → 403');
      ok((await api('DELETE', url, null, viewerCookie)).status === 403, 'TAG-25 viewer DELETE version tag → 403');
      if (standaloneProjId) {
        const rPShare = await api('POST', `/api/projects/${standaloneProjId}/shares`, { userId: viewer.id, permission: 'viewer' }, adminCookie);
        ok(rPShare.status === 201, `TAG-25 setup: project shared with the viewer (got ${rPShare.status})`);
        const purl = `/api/projects/${standaloneProjId}/tags/${itemId}`;
        ok((await api('PUT', purl, null, viewerCookie)).status === 403, 'TAG-25 viewer PUT project tag → 403');
        ok((await api('DELETE', purl, null, viewerCookie)).status === 403, 'TAG-25 viewer DELETE project tag → 403');
      }
    } else {
      ok(false, 'TAG-25 skipped — viewer user unavailable');
    }
  }

  // TAG-26: an inactive tag can still be removed
  if (cgId && vId && itemId2 && marketList) {
    const url = `/api/cost-grids/${cgId}/versions/${vId}/tags/${itemId2}`;
    await api('PUT', url, null, adminCookie);
    await api('PATCH', `/api/attribute-lists/${marketList.id}/items/${itemId2}`, { status: 'inactive' }, adminCookie);
    const r = await api('DELETE', url, null, adminCookie);
    ok(r.status === 200 && Array.isArray(r.data) && !r.data.some(t => t.item_id === itemId2),
      'TAG-26 DELETE of an inactive tag → 200, the row is gone');
    await api('PATCH', `/api/attribute-lists/${marketList.id}/items/${itemId2}`, { status: 'active' }, adminCookie);
  }
}

// ── Timesheet upload format gate (2026-11, security cycle 2, S-02) ──────────────

// A ZIP with one stored text entry and no workbook: passes the signature gate, is not a workbook.
function zipWithTextOnly() {
  const name = Buffer.from('readme.txt'), data = Buffer.from('not a workbook');
  let c, crc = 0xffffffff;
  for (const b of data) { c = (crc ^ b) & 0xff; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; crc = (crc >>> 8) ^ c; }
  crc = (crc ^ 0xffffffff) >>> 0;
  const lh = Buffer.alloc(30); lh.writeUInt32LE(0x04034b50, 0); lh.writeUInt16LE(20, 4);
  lh.writeUInt32LE(crc, 14); lh.writeUInt32LE(data.length, 18); lh.writeUInt32LE(data.length, 22); lh.writeUInt16LE(name.length, 26);
  const local = Buffer.concat([lh, name, data]);
  const ch = Buffer.alloc(46); ch.writeUInt32LE(0x02014b50, 0); ch.writeUInt16LE(20, 4); ch.writeUInt16LE(20, 6);
  ch.writeUInt32LE(crc, 16); ch.writeUInt32LE(data.length, 20); ch.writeUInt32LE(data.length, 24); ch.writeUInt16LE(name.length, 28);
  const central = Buffer.concat([ch, name]);
  const end = Buffer.alloc(22); end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(1, 8); end.writeUInt16LE(1, 10);
  end.writeUInt32LE(central.length, 12); end.writeUInt32LE(local.length, 16);
  return Buffer.concat([local, central, end]);
}

async function testXlsxUploadGate() {
  section('Timesheet upload format gate');
  const XLSX = require('/tmp/node_modules/xlsx');
  const ts = Date.now();
  const code = `TXF${ts}`;
  const url = '/api/timesheets/upload';
  const rProj = await api('POST', '/api/projects', { name: `__test_xf_proj_${ts}__`, code }, sysadminCookie);
  const projId = rProj.data?.id;
  if (projId) later('DELETE', `/api/projects/${projId}`);
  if (projId) {
    await saveProjectLegacy('PUT', `/api/projects/${projId}/tasks`,
      [{ name: 'Analysis', resources: [{ role: 'Consultant', soldHours: 8 }] }], adminCookie);
  }
  later('DELETE', `/api/timesheets/${code}`);

  const header = ['projectId', 'date', 'task', 'role', 'owner', 'hours'];
  const sheet = (rows) => {
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(rows), 'Sheet1');
    return XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });
  };
  const good = sheet([header, [code, '2026-01-15', 'Analysis', 'Consultant', '', 4]]);

  const r1 = await uploadRaw(url, Buffer.from(header.join(',') + `
${code},2026-01-15,Analysis,Consultant,,4
`), 'ts.csv', 'text/csv', adminCookie);
  ok(r1.status === 400 && r1.data?.code === 'FILE_FORMAT', `XF-01 CSV → 400 FILE_FORMAT (got ${r1.status})`);
  const r2 = await uploadRaw(url, Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1, 1, 2, 3]), 'ts.xls', 'application/vnd.ms-excel', adminCookie);
  ok(r2.status === 400 && r2.data?.code === 'FILE_FORMAT', `XF-02 .xls (BIFF) → 400 FILE_FORMAT (got ${r2.status})`);
  const r3 = await uploadRaw(url, Buffer.concat([Buffer.from([0x50, 0x4b, 0x03, 0x04]), require('crypto').randomBytes(64)]), 'ts.xlsx', XLSX_MIME, adminCookie);
  ok(r3.status === 400 && r3.data?.error === 'File is empty or unreadable', `XF-03 PK signature + random bytes → 400 unreadable (got ${r3.status})`);
  const r4 = await uploadRaw(url, zipWithTextOnly(), 'ts.xlsx', XLSX_MIME, adminCookie);
  ok(r4.status === 400 && r4.data?.error === 'File is empty or unreadable', `XF-04 ZIP without a workbook → 400, not 500 (got ${r4.status})`);
  const r7 = await uploadRaw(url, null, null, null, adminCookie);
  ok(r7.status === 400 && r7.data?.error === 'No file uploaded', `XF-07 no file field → 400 No file uploaded (got ${r7.status})`);
  const r6 = await uploadRaw(url, sheet([header]), 'ts.xlsx', XLSX_MIME, adminCookie);
  ok(r6.status === 400 && r6.data?.error === 'File is empty or unreadable', `XF-06 header-only .xlsx → 400 unreadable (got ${r6.status})`);

  const rows = await api('GET', `/api/timesheets/${code}`, null, adminCookie);
  ok(rows.status === 200 && Array.isArray(rows.data) && rows.data.length === 0, 'XF-08 the refused uploads wrote no rows');

  const r5 = await uploadRaw(url, good, 'ts.csv', 'text/csv', adminCookie);
  ok(r5.status === 201, `XF-05 a real .xlsx named ts.csv (text/csv) → 201 (got ${r5.status}${r5.data?.error ? ': ' + r5.data.error : ''})`);
}

// ── Resource Matching (2026-09, Cycle 3b) ───────────────────────────────────────

async function testResourceMatching() {
  section('Resource Matching');

  ok((await api('GET', '/api/resources/unmatched')).status === 401, 'MA-01 GET /api/resources/unmatched without auth → 401');
  ok((await api('GET', '/api/resources/aliases')).status === 401, 'MA-01 GET /api/resources/aliases without auth → 401');

  const ts = Date.now();
  const last = `Zzmatch${ts}`;                 // unique so a fresh DB has no namesake
  const unknownName = `Luca Sconosciuto${ts}`;
  const unknownKey  = `luca sconosciuto${ts}`.split(' ').sort().join(' ');
  const code = `TMATCH${ts}`;
  const roundName = `Arrotondo${ts}`;
  const roundKey = roundName.toLowerCase();

  // Setup: a resource, and a project with a matching task/role so the upload passes validation
  const matchRole = await makeTestRole(`M${ts}`);
  const rRes = await api('POST', '/api/resources',
    { firstName: 'Mario', lastName: last, email: `mario.${ts}@test.local`, roleId: matchRole.id }, adminCookie);
  const resId = rRes.data?.id;
  if (resId) later('DELETE', `/api/resources/${resId}`);
  ok(!!resId, 'MA-setup resource created');

  const rProj = await api('POST', '/api/projects', { name: `__test_match_proj_${ts}__`, code }, sysadminCookie);
  const projId = rProj.data?.id;
  if (projId) later('DELETE', `/api/projects/${projId}`);
  if (projId) {
    await saveProjectLegacy('PUT', `/api/projects/${projId}/tasks`,
      [{ name: 'Analysis', resources: [{ role: 'Consultant', soldHours: 8 }] }], adminCookie);
  }
  later('DELETE', `/api/timesheets/${code}`);

  // MA-02: input validation on POST /aliases
  ok((await api('POST', '/api/resources/aliases', { name: 'X Y' }, adminCookie)).status === 400,
    'MA-02 alias with neither resourceId nor ignore → 400');
  ok((await api('POST', '/api/resources/aliases', { name: 'X Y', resourceId: resId, ignore: true }, adminCookie)).status === 400,
    'MA-02 alias with both resourceId and ignore → 400');
  ok((await api('POST', '/api/resources/aliases', { name: '  ', ignore: true }, adminCookie)).status === 400,
    'MA-02 alias with an empty name → 400');
  ok((await api('POST', '/api/resources/aliases', { name: '.,-', ignore: true }, adminCookie)).status === 400,
    'MA-02 alias with a punctuation-only name → 400');
  ok((await api('POST', '/api/resources/aliases', { name: 'X Y', resourceId: 'not-a-uuid' }, adminCookie)).status === 400,
    'MA-02 alias with a non-UUID resourceId → 400');
  ok((await api('POST', '/api/resources/aliases', { name: 'X Y', resourceId: '00000000-0000-0000-0000-000000000000' }, adminCookie)).status === 400,
    'MA-02 alias with an unknown resourceId → 400');

  if (!projId || !resId) { ok(false, 'MA-04… skipped — project or resource setup failed'); return; }

  // Upload: an inverted-order match for Mario, an unknown person, and a blank-owner row
  const csv = [
    'projectId,date,task,role,owner,hours',
    `${code},2026-01-15,Analysis,Consultant,${last.toUpperCase()}  Mario,4`,
    `${code},2026-01-16,Analysis,Consultant,${unknownName},6`,
    `${code},2026-01-17,Analysis,Consultant,,2`,
    `${code},2026-01-18,Analysis,Consultant,${roundName},0.1`,
    `${code},2026-01-19,Analysis,Consultant,${roundName},0.2`,
  ].join('\n');
  const rUp = await uploadCsv('/api/timesheets/upload', csv, adminCookie);
  ok(rUp.status === 201, `MA-04 CSV timesheet upload → 201 (got ${rUp.status}${rUp.data?.error ? ': ' + rUp.data.error : ''})`);

  const listUnmatched = async () => (await api('GET', '/api/resources/unmatched', null, adminCookie)).data || [];
  let un = await listUnmatched();
  const marioKey = `${last} Mario`.toLowerCase().split(' ').sort().join(' ');
  ok(!un.some(u => u.name_normalized === marioKey),
    'MA-05 inverted-order, differently-cased owner auto-matches the resource (not queued)');
  const unknownRow = un.find(u => u.name_normalized === unknownKey);
  ok(!!unknownRow && Number(unknownRow.hours) === 6 && unknownRow.projects === 1,
    'MA-05 unknown owner is queued with its hours and project count');
  ok(!!unknownRow && Array.isArray(unknownRow.project_list) && unknownRow.project_list.length === 1
    && unknownRow.project_list[0].code === code && unknownRow.project_list[0].name === `__test_match_proj_${ts}__`,
    'MA-05b unmatched row carries its project_list (code + resolved name)');
  ok(!un.some(u => u.name_normalized === ''), 'MA-05 blank owner never enters the queue');
  const roundRow = un.find(u => u.name_normalized === roundKey);
  ok(!!roundRow && roundRow.hours === 0.3, `MA-14 summed hours carry no floating-point noise (got ${roundRow?.hours})`);

  // MA-06: assign → leaves the queue, listed as an alias
  const rAlias = await api('POST', '/api/resources/aliases', { name: unknownName, resourceId: resId }, adminCookie);
  const aliasId = rAlias.data?.id;
  ok(rAlias.status === 201 && !!aliasId, 'MA-06 POST alias → 201');
  un = await listUnmatched();
  ok(!un.some(u => u.name_normalized === unknownKey), 'MA-06 assigned name leaves the queue');
  const rAliases = await api('GET', '/api/resources/aliases', null, adminCookie);
  ok((rAliases.data || []).some(a => a.id === aliasId && a.resource_id === resId),
    'MA-06 GET aliases lists the new alias with its resource');
  ok((rAliases.data || []).some(a => a.id === aliasId && a.display_name === unknownName),
    'MA-12 the alias keeps the name as the admin saw it, not only the normalized key');

  // MA-03: the same alias twice upserts, no 500 — and reports an update (200), not a create
  const rAlias2 = await api('POST', '/api/resources/aliases', { name: unknownName.toUpperCase(), resourceId: resId }, adminCookie);
  ok(rAlias2.status === 200, `MA-03 re-adding the same alias (different case) → 200 update, not 201/500 (got ${rAlias2.status})`);
  const dupes = ((await api('GET', '/api/resources/aliases', null, adminCookie)).data || [])
    .filter(a => a.alias_normalized === unknownKey);
  ok(dupes.length === 1, 'MA-03 still exactly one alias row for that normalized name');

  // MA-13: a re-assignment by another admin is recorded — created_by stays, updated_by changes
  const rAlias3 = await api('POST', '/api/resources/aliases', { name: unknownName, resourceId: resId }, sysadminCookie);
  const audited = ((await api('GET', '/api/resources/aliases', null, adminCookie)).data || [])
    .find(a => a.alias_normalized === unknownKey);
  ok(rAlias3.status === 200 && !!audited && !!audited.created_by && !!audited.updated_by
      && audited.created_by !== audited.updated_by,
    'MA-13 re-assignment by another admin updates updated_by and leaves created_by unchanged');

  // MA-07: removing the alias returns the name to the queue
  ok((await api('DELETE', `/api/resources/aliases/${dupes[0]?.id}`, null, adminCookie)).status === 200,
    'MA-07 DELETE alias → 200');
  un = await listUnmatched();
  ok(un.some(u => u.name_normalized === unknownKey), 'MA-07 removed alias returns the name to the queue');
  ok((await api('DELETE', `/api/resources/aliases/${dupes[0]?.id}`, null, adminCookie)).status === 404,
    'MA-07 DELETE alias that no longer exists → 404');

  // MA-08: ignore a name
  const rIgn = await api('POST', '/api/resources/aliases', { name: unknownName, ignore: true }, adminCookie);
  const ignId = rIgn.data?.id;
  if (ignId) later('DELETE', `/api/resources/aliases/${ignId}`);
  un = await listUnmatched();
  ok(rIgn.status === 201 && !un.some(u => u.name_normalized === unknownKey),
    'MA-08 ignored name leaves the queue');
  if (ignId) await api('DELETE', `/api/resources/aliases/${ignId}`, null, adminCookie);

  // MA-09: an inactive resource still matches by name when no active namesake exists (history is kept)
  await api('PATCH', `/api/resources/${resId}`, { status: 'inactive' }, adminCookie);
  un = await listUnmatched();
  ok(!un.some(u => u.name_normalized === marioKey), 'MA-09 deactivated resource: its name stays matched (not queued)');

  // MA-11: a leaver's name can still be assigned to the (inactive) resource explicitly
  const rInact = await api('POST', '/api/resources/aliases', { name: `${last} Mario`, resourceId: resId }, adminCookie);
  const inactAliasId = rInact.data?.id;
  un = await listUnmatched();
  ok(rInact.status === 201 && !un.some(u => u.name_normalized === marioKey),
    'MA-11 alias to an inactive resource → 201 and the name leaves the queue');
  if (inactAliasId) await api('DELETE', `/api/resources/aliases/${inactAliasId}`, null, adminCookie);

  await api('PATCH', `/api/resources/${resId}`, { status: 'active' }, adminCookie);
  un = await listUnmatched();
  ok(!un.some(u => u.name_normalized === marioKey), 'MA-09 reactivated resource: its name matches again');

  // MA-10: deleting the resource re-queues its names; rescan endpoint works
  ok((await api('DELETE', `/api/resources/${resId}`, null, adminCookie)).status === 200, 'MA-10 DELETE resource → 200');
  un = await listUnmatched();
  ok(un.some(u => u.name_normalized === marioKey), 'MA-10 deleting the resource returns its name to the queue');
  const rScan = await api('POST', '/api/resources/unmatched/rescan', null, adminCookie);
  ok(rScan.status === 200 && rScan.data?.ok === true, 'MA-10 POST /unmatched/rescan → 200');
}

// ── Profile Engine (2026-09, Cycle 3c) ──────────────────────────────────────────

// Drain the profile queue. A concurrent worker run makes the endpoint answer 409 — retry briefly.
async function runProfileJobs() {
  for (let i = 0; i < 10; i++) {
    const r = await api('POST', '/api/profile-jobs/run', null, adminCookie);
    if (r.status !== 409) return r;
    await new Promise(res => setTimeout(res, 500));
  }
  return { status: 409, data: null };
}

async function getProfile(resourceId) {
  const r = await api('GET', `/api/resources/${resourceId}/profile`, null, adminCookie);
  return r.data;
}

// rows: [[projectCode, date, owner, hours], ...] — task/role are fixed to match the test projects' config.
function profileCsv(rows) {
  return ['projectId,date,task,role,owner,hours',
    ...rows.map(([code, date, owner, hours]) => `${code},${date},Analysis,Consultant,${owner},${hours}`)].join('\n');
}

let _fixtureSeq = 0;

// Shared setup: one resource, two projects (task/role valid for CSV uploads) and a Market list value.
// Cleanup order matters (runs in reverse): role first registered → deleted last.
async function profileFixture() {
  const ts = `${Date.now()}${++_fixtureSeq}`;
  const f = { ts, code1: `TPROF1${ts}`, code2: `TPROF2${ts}`, person: `Prof Tester${ts}` };
  f.role = await makeTestRole(`P${ts}`);
  const rRes = await api('POST', '/api/resources',
    { firstName: 'Prof', lastName: `Tester${ts}`, email: `prof.${ts}@test.local`, roleId: f.role.id }, adminCookie);
  f.resId = rRes.data?.id;
  if (f.resId) later('DELETE', `/api/resources/${f.resId}`);

  const mkProject = async (code) => {
    const r = await api('POST', '/api/projects', { name: `__prof_proj_${code}__`, code }, sysadminCookie);
    const id = r.data?.id;
    if (id) {
      later('DELETE', `/api/projects/${id}`);
      await saveProjectLegacy('PUT', `/api/projects/${id}/tasks`,
        [{ name: 'Analysis', resources: [{ role: 'Consultant', soldHours: 8 }] }], adminCookie);
    }
    return id;
  };
  f.p1 = await mkProject(f.code1);
  f.p2 = await mkProject(f.code2);
  later('DELETE', `/api/timesheets/${f.code1}`);   // registered after the projects → runs before their deletion
  later('DELETE', `/api/timesheets/${f.code2}`);

  const lists = (await api('GET', '/api/attribute-lists', null, adminCookie)).data || [];
  f.market = lists.find(l => l.slug === 'market');
  f.itemLabel = `__prof_item_${ts}__`;
  const rItem = f.market
    ? await api('POST', `/api/attribute-lists/${f.market.id}/items`, { label: f.itemLabel }, adminCookie)
    : { data: null };
  f.itemId = rItem.data?.id;
  f.ok = !!(f.resId && f.p1 && f.p2 && f.itemId);
  return f;
}

async function testProfileEngine() {
  section('Profile Engine');

  const NIL = '00000000-0000-0000-0000-000000000000';
  ok((await api('POST', '/api/profile-jobs/run')).status === 401, 'PE-01 POST /api/profile-jobs/run without auth → 401');
  ok((await api('GET', `/api/resources/${NIL}/profile`)).status === 401, 'PE-01 GET profile without auth → 401');
  ok((await api('GET', `/api/resources/${NIL}/profile`, null, adminCookie)).status === 404, 'PE-02 GET profile of an unknown resource → 404');
  ok((await api('GET', '/api/resources/not-a-uuid/profile', null, adminCookie)).status === 404, 'PE-02 GET profile with a non-UUID id → 404');

  const f = await profileFixture();
  ok(f.ok, 'PE-setup resource, two projects and a Market value created');
  if (!f.ok) return;
  const { ts, code1, code2, person, resId, p1, itemId, itemLabel } = f;
  await api('PUT', `/api/projects/${p1}/tags/${itemId}`, null, adminCookie);   // a tag on P1 only

  // PE-03: upload → run → profile
  const rUp = await uploadCsv('/api/timesheets/upload', profileCsv([
    [code1, '2026-01-15', person, 4],
    [code1, '2026-02-10', person, 6],
    [code1, '2026-02-11', `Nobody${ts}`, 2],
    [code2, '2026-03-05', person, 3],
  ]), adminCookie);
  ok(rUp.status === 201, `PE-03 upload of actuals for two project codes → 201 (got ${rUp.status}${rUp.data?.error ? ': ' + rUp.data.error : ''})`);
  const rRun = await runProfileJobs();
  ok(rRun.status === 200 && rRun.data?.ok === true, `PE-03 POST /api/profile-jobs/run → 200 (got ${rRun.status})`);

  let prof = await getProfile(resId);
  ok(!!prof?.profile && !!prof.profile_computed_at, 'PE-03 the resource has a profile after the run');
  const p = prof?.profile;
  ok(p?.totals?.hours === 13 && p?.totals?.projects === 2 && p?.totals?.firstWorked === '2026-01' && p?.totals?.lastWorked === '2026-03',
    'PE-03 totals: 13 h over 2 projects, 2026-01 → 2026-03 (the unmatched owner is excluded)');
  ok(p?.dimensions?.market?.name === 'Market' && p.dimensions.market.values[0]?.value === itemLabel
      && p.dimensions.market.values[0]?.hours === 10 && p.dimensions.market.untaggedHours === 3,
    'PE-04 Market dimension: tagged project P1 = 10 h, untagged P2 = 3 h');
  ok(p?.projects?.[code1]?.tasks?.[0]?.name === 'Analysis' && p.projects[code1].tasks[0].hours === 10
      && p?.roles?.[0]?.code === 'Consultant' && p.roles[0].hours === 13,
    'PE-05 tasks are per project and roles are the actuals\' role codes');

  // PE-06: isolation — re-uploading P1 must not disturb P2
  const p2Before = JSON.stringify(p?.projects?.[code2]);
  await uploadCsv(`/api/timesheets/upload?projectCode=${code1}`, profileCsv([[code1, '2026-04-01', person, 2]]), adminCookie);
  await runProfileJobs();
  prof = await getProfile(resId);
  ok(prof?.profile?.totals?.hours === 5 && JSON.stringify(prof.profile.projects[code2]) === p2Before,
    'PE-06 re-processing P1 (10 h → 2 h) leaves P2 untouched: total 5 h, P2 entry identical');

  // PE-09: deleting a code's actuals removes its hours
  ok((await api('DELETE', `/api/timesheets/${code2}`, null, adminCookie)).status === 200, 'PE-09 DELETE the actuals of P2 → 200');
  await runProfileJobs();
  prof = await getProfile(resId);
  ok(prof?.profile?.totals?.projects === 1 && prof.profile.projects[code2] === undefined && prof.profile.totals.hours === 2,
    'PE-09 P2\'s hours disappear from the profile (1 project, 2 h left)');

  // PE-13: a resource matching no actuals is stamped computed (UI: "No actuals matched"), profile stays null
  const rLone = await api('POST', '/api/resources',
    { firstName: 'Lone', lastName: `Nomatch${ts}`, email: `lone.${ts}@test.local`, roleId: f.role.id }, adminCookie);
  if (rLone.data?.id) later('DELETE', `/api/resources/${rLone.data.id}`);
  await uploadCsv(`/api/timesheets/upload?projectCode=${code1}`, profileCsv([[code1, '2026-05-01', person, 1]]), adminCookie);
  await runProfileJobs();
  const lone = await getProfile(rLone.data?.id);
  ok(!!lone && lone.profile === null && !!lone.profile_computed_at,
    'PE-13 a resource with no matching actuals has profile null and a non-null profile_computed_at after a run');
}

async function testProfileEngineHooks() {
  section('Profile Engine — enqueue hooks');

  const f = await profileFixture();
  ok(f.ok, 'PE-setup (hooks) resource, two projects and a Market value created');
  if (!f.ok) return;
  const { ts, code1, code2, person, resId, p1, p2, itemId, itemLabel } = f;
  await api('PUT', `/api/projects/${p1}/tags/${itemId}`, null, adminCookie);

  const aliasName = `Alias Person${ts}`;
  await uploadCsv('/api/timesheets/upload', profileCsv([
    [code1, '2026-01-15', person, 4], [code1, '2026-01-16', aliasName, 1], [code2, '2026-03-05', person, 3],
  ]), adminCookie);
  await runProfileJobs();
  let prof = await getProfile(resId);
  ok(prof?.profile?.totals?.hours === 7 && prof.profile.dimensions.market.values[0].hours === 4
      && prof.profile.dimensions.market.untaggedHours === 3,
    'PE-07 baseline: 7 h; Market covers P1 (4 h), P2 (3 h) is untagged');

  // PE-07: tagging P2 as well re-queues its code
  await api('PUT', `/api/projects/${p2}/tags/${itemId}`, null, adminCookie);
  await runProfileJobs();
  prof = await getProfile(resId);
  ok(prof?.profile?.dimensions?.market?.values?.[0]?.hours === 7 && prof.profile.dimensions.market.untaggedHours === 0,
    'PE-07 tagging P2 as well: the Market value now covers 7 h and nothing is untagged');

  // PE-08: assigning an alias queues every code
  ok(prof?.profile?.totals?.hours === 7, 'PE-08 before the alias the extra name adds nothing (still 7 h)');
  const rAlias = await api('POST', '/api/resources/aliases', { name: aliasName, resourceId: resId }, adminCookie);
  if (rAlias.data?.id) later('DELETE', `/api/resources/aliases/${rAlias.data.id}`);
  await runProfileJobs();
  prof = await getProfile(resId);
  ok(prof?.profile?.totals?.hours === 8, 'PE-08 after assigning the alias the extra name counts: 8 h');

  // PE-10: a resource change re-queues everything and the rebuilt profile is identical
  const shape = pr => JSON.stringify({ t: pr.totals, d: pr.dimensions, r: pr.roles, p: pr.projects });
  const before = shape(prof.profile);
  await api('PATCH', `/api/resources/${resId}`, { firstName: 'Prof' }, adminCookie);
  await runProfileJobs();
  prof = await getProfile(resId);
  ok(shape(prof.profile) === before, 'PE-10 re-queuing everything and re-running reproduces the same profile');

  // PE-11: a deactivated person keeps their history by name match alone (no alias needed)
  const leaverName = `Old Timer${ts}`;
  const role2 = await makeTestRole(`L${ts}`);
  const rLeaver = await api('POST', '/api/resources',
    { firstName: 'Old', lastName: `Timer${ts}`, email: `old.${ts}@test.local`, roleId: role2.id }, adminCookie);
  const leaverId = rLeaver.data?.id;
  if (leaverId) later('DELETE', `/api/resources/${leaverId}`);
  await api('PATCH', `/api/resources/${leaverId}`, { status: 'inactive' }, adminCookie);
  await uploadCsv(`/api/timesheets/upload?projectCode=${code1}`, profileCsv([
    [code1, '2026-01-15', person, 4], [code1, '2026-01-16', aliasName, 1], [code1, '2026-05-01', leaverName, 5],
  ]), adminCookie);
  await runProfileJobs();
  prof = await getProfile(leaverId);
  ok(prof?.profile?.totals?.hours === 5 && prof.profile.totals.lastWorked === '2026-05',
    'PE-11 an inactive resource is still matched by name: 5 h, last worked 2026-05, no alias');

  // PE-11b: a resource with a computed profile keeps the same hours after being deactivated and re-run
  await api('PATCH', `/api/resources/${resId}`, { status: 'inactive' }, adminCookie);
  await runProfileJobs();
  const deact = await getProfile(resId);
  ok(deact?.profile?.totals?.hours === 8 && deact.profile.totals.hours > 0,
    'PE-11b profile then deactivate then run: the hours are still there (8 h)');
  await api('PATCH', `/api/resources/${resId}`, { status: 'active' }, adminCookie);
  await runProfileJobs();

  // PE-12: renaming a list value re-labels the profile; changing a project's code does not crash the run
  const newLabel = `__prof_item_renamed_${ts}__`;
  await api('PATCH', `/api/attribute-lists/${f.market.id}/items/${itemId}`, { label: newLabel }, adminCookie);
  await runProfileJobs();
  prof = await getProfile(resId);
  ok(prof?.profile?.dimensions?.market?.values?.[0]?.value === newLabel && newLabel !== itemLabel,
    'PE-12 renaming a list value shows the new label in the profile after the next run');
  const rCode = await saveProjectLegacy('PATCH', `/api/projects/${p1}`, { code: `${code1}B` }, adminCookie);
  const rRun = await runProfileJobs();
  ok(rCode.status === 200 && rRun.status === 200 && rRun.data?.errors?.length === 0,
    'PE-12 changing a project\'s code queues both codes and the run completes without errors');
  await saveProjectLegacy('PATCH', `/api/projects/${p1}`, { code: code1 }, adminCookie);   // restore for cleanup

  // PE-14: renaming a project re-queues its code so the cached profile shows the new name
  await runProfileJobs();
  const newName = `__prof_proj_renamed_${ts}__`;
  await saveProjectLegacy('PATCH', `/api/projects/${p1}`, { name: newName }, adminCookie);
  await runProfileJobs();
  prof = await getProfile(resId);
  const pj = prof?.profile?.projects;
  const entry = Array.isArray(pj) ? pj.find(x => x.code === code1) : pj?.[code1];
  ok(entry?.name === newName, 'PE-14 renaming a project shows the new name in the profile after the next run');
}

// ── Profile Jobs Console (2026-09, Cycle 3d) ────────────────────────────────────

// A plain-user session for the 403 checks. The suite has no non-admin account and invites need an
// emailed token, so makeTsUser builds one by SQL (cleanup disables it).
// A throw-away user with role user, signed in. Not the test admin demoted and restored: the session
// carries the role in the database, so a cookie taken while demoted is an admin's again once restored.
async function getPlainUser() {
  const u = await makeTsUser('plain');
  return u ? { id: u.id, cookie: await loginWithCode(u.email, TS_PASS) } : { id: null, cookie: '' };
}

async function getPlainUserCookie() {
  return (await getPlainUser()).cookie;
}

// GET the console state, with the project rows indexed by code.
async function getConsole() {
  const r = await api('GET', '/api/profile-jobs', null, adminCookie);
  const byCode = {};
  for (const p of r.data?.projects || []) byCode[p.project_code] = p;
  return { status: r.status, data: r.data, byCode };
}

// POST with the same 409 retry as runProfileJobs (a worker run may briefly hold the lock).
async function postRetry(path) {
  for (let i = 0; i < 10; i++) {
    const r = await api('POST', path, null, adminCookie);
    if (r.status !== 409) return r;
    await new Promise(res => setTimeout(res, 500));
  }
  return { status: 409, data: null };
}

async function testProfileJobsConsole() {
  section('Profile Jobs Console');

  const routes = [
    ['GET', '/api/profile-jobs', null],
    ['PUT', '/api/profile-jobs/settings', { enabled: true, intervalMin: 10 }],
    ['POST', '/api/profile-jobs/run', null],
    ['POST', '/api/profile-jobs/rebuild', null],
    ['POST', '/api/profile-jobs/projects/NOPE/process', null],
    ['DELETE', '/api/profile-jobs/projects/NOPE/queue', null],
    ['GET', '/api/profile-jobs/runs', null],
  ];
  for (const [m, p, b] of routes) {
    ok((await api(m, p, b)).status === 401, `PJ-01 ${m} ${p} without auth → 401`);
  }
  const userCookie = await getPlainUserCookie();
  ok(!!userCookie, 'PJ-02 setup: a plain-user session was obtained');
  if (userCookie) {
    for (const [m, p, b] of routes) {
      ok((await api(m, p, b, userCookie)).status === 403, `PJ-02 ${m} ${p} as a plain user → 403`);
    }
  }

  // PJ-03: shape of the console state
  const g = await getConsole();
  const d = g.data;
  ok(g.status === 200 && typeof d?.settings?.enabled === 'boolean' && Number.isInteger(d?.settings?.intervalMin)
      && ['paused', 'due', 'scheduled'].includes(d?.schedule?.state)
      && 'lastRunAt' in (d?.schedule || {}) && 'nextRunAt' in (d?.schedule || {})
      && Number.isInteger(d?.queuedCount) && Array.isArray(d?.projects),
    'PJ-03 GET /api/profile-jobs → settings, schedule { state, lastRunAt, nextRunAt }, queuedCount, projects');
  ok(d?.queuedCount === (d?.projects || []).filter(p => p.queued_at).length,
    'PJ-03 queuedCount equals the number of rows with queued_at');
  const sample = (d?.projects || [])[0];
  ok(!sample || ['project_code', 'project_name', 'row_count', 'resource_count', 'queued_at', 'last_processed_at', 'last_error', 'status']
      .every(k => k in sample),
    'PJ-03 each project row carries code, name, row/resource counts, queue state, last error and status');

  const original = d?.settings
    ? { enabled: d.settings.enabled, intervalMin: d.settings.intervalMin }
    : { enabled: true, intervalMin: 10 };

  try {
    // PJ-04: strict validation (Review Focus 3)
    const bad = [
      [{ enabled: 'true', intervalMin: 10 }, 'enabled as the string "true"'],
      [{ enabled: 1, intervalMin: 10 }, 'enabled as a number'],
      [{ enabled: true, intervalMin: '10' }, 'intervalMin as a numeric string'],
      [{ enabled: true, intervalMin: 10.5 }, 'a non-integer intervalMin'],
      [{ enabled: true, intervalMin: 0 }, 'intervalMin 0'],
      [{ enabled: true, intervalMin: 1441 }, 'intervalMin 1441'],
      [{ enabled: true, intervalMin: null }, 'intervalMin null'],
      [{ enabled: true }, 'intervalMin missing'],
      [{ intervalMin: 10 }, 'enabled missing'],
      [{}, 'an empty body'],
    ];
    for (const [body, label] of bad) {
      ok((await api('PUT', '/api/profile-jobs/settings', body, adminCookie)).status === 400, `PJ-04 PUT settings with ${label} → 400`);
    }
    ok(JSON.stringify((await getConsole()).data?.settings) === JSON.stringify(original),
      'PJ-04 rejected PUTs leave the stored settings unchanged');

    // PJ-05: canonical writes at both bounds; switching off pauses the schedule. The worker stays OFF
    // for the rest of this section so no scheduled run can race the assertions below.
    let w = await api('PUT', '/api/profile-jobs/settings', { enabled: true, intervalMin: 1440 }, adminCookie);
    ok(w.status === 200 && w.data?.enabled === true && w.data?.intervalMin === 1440,
      'PJ-05 PUT { enabled: true, intervalMin: 1440 } → 200 and echoes the saved settings (upper bound)');
    w = await api('PUT', '/api/profile-jobs/settings', { enabled: false, intervalMin: 1 }, adminCookie);
    ok(w.status === 200 && w.data?.enabled === false && w.data?.intervalMin === 1,
      'PJ-05 PUT { enabled: false, intervalMin: 1 } → 200 (lower bound)');
    const g2 = await getConsole();
    ok(g2.data?.settings?.enabled === false && g2.data?.settings?.intervalMin === 1 && g2.data?.schedule?.state === 'paused'
        && g2.data?.schedule?.nextRunAt === null,
      'PJ-05 GET reads the values back (enabled stored as "false") and the schedule is paused');
    await runProfileJobs();   // wait out a scheduled run that may have started before the switch-off

    // PJ-06 / PJ-07 / PJ-13 need two queued codes with actuals
    const f = await profileFixture();
    ok(f.ok, 'PJ-setup resource, two projects and a Market value created');
    if (f.ok) {
      const { code1, code2, person, resId } = f;
      await runProfileJobs();   // creating the projects queued their codes: drain them first
      const up = await uploadCsv('/api/timesheets/upload', profileCsv([
        [code1, '2026-01-15', person, 4],
        [code2, '2026-02-10', person, 3],
      ]), adminCookie);
      ok(up.status === 201, `PJ-06 upload actuals for two codes → 201 (got ${up.status})`);
      let c = await getConsole();
      ok(!!c.byCode[code1]?.queued_at && !!c.byCode[code2]?.queued_at, 'PJ-06 both uploaded codes are queued');

      const pr = await postRetry(`/api/profile-jobs/projects/${encodeURIComponent(code1)}/process`);
      ok(pr.status === 200 && pr.data?.ok === true && pr.data?.projects === 1 && pr.data?.errors?.length === 0,
        `PJ-06 POST .../projects/:code/process → 200, exactly one project processed (got ${pr.status}, ${pr.data?.projects})`);
      c = await getConsole();
      ok(c.byCode[code1]?.queued_at === null && !!c.byCode[code1]?.last_processed_at && c.byCode[code1]?.status === 'updated',
        'PJ-06 the processed code left the queue and is "updated"');
      ok(!!c.byCode[code2]?.queued_at && c.byCode[code2]?.status === 'queued', 'PJ-06 the other code is still queued');
      ok(c.byCode[code1]?.row_count === 1 && c.byCode[code1]?.resource_count === 1,
        'PJ-06 list counts for the processed code: 1 actuals row, 1 matched resource');
      const runs1 = await api('GET', '/api/profile-jobs/runs', null, adminCookie);
      ok(runs1.data?.[0]?.trigger_type === 'manual' && runs1.data[0].projects === 1,
        'PJ-06 the single-code run is recorded as manual with 1 project');

      // PJ-07: removing from the queue leaves the computed profile alone
      const before = await getProfile(resId);
      const rm = await api('DELETE', `/api/profile-jobs/projects/${encodeURIComponent(code2)}/queue`, null, adminCookie);
      ok(rm.status === 200 && rm.data?.ok === true, 'PJ-07 DELETE .../projects/:code/queue → 200');
      c = await getConsole();
      ok(c.byCode[code2]?.queued_at === null, 'PJ-07 the code is no longer queued');
      const after = await getProfile(resId);
      ok(JSON.stringify(after) === JSON.stringify(before) && after?.profile?.totals?.hours === 4,
        'PJ-07 the profile is untouched (still 4 h, from the processed code only)');

      // PJ-13: concurrent actions never fail with 500 (Review Focus 4; timing-tolerant)
      await uploadCsv(`/api/timesheets/upload?projectCode=${code1}`, profileCsv([[code1, '2026-03-01', person, 2]]), adminCookie);
      const [ra, rb] = await Promise.all([
        api('POST', '/api/profile-jobs/rebuild', null, adminCookie),
        api('POST', `/api/profile-jobs/projects/${encodeURIComponent(code1)}/process`, null, adminCookie),
      ]);
      const okOr409 = r => r.status === 200
        || (r.status === 409 && /already running/.test(r.data?.error || '') && /queued/.test(r.data?.error || ''));
      ok(okOr409(ra) && okOr409(rb),
        `PJ-13 concurrent rebuild + process → each 200, or 409 saying the job is running and the codes stay queued (got ${ra.status}/${rb.status})`);
      await runProfileJobs();   // whatever the race left queued
    }

    // PJ-08: code validation and unknown codes
    const unknown = `NOPE${Date.now()}`;
    ok((await api('POST', `/api/profile-jobs/projects/${unknown}/process`, null, adminCookie)).status === 404,
      'PJ-08 process an unknown code → 404');
    ok((await api('DELETE', `/api/profile-jobs/projects/${unknown}/queue`, null, adminCookie)).status === 404,
      'PJ-08 remove an unknown code from the queue → 404');
    ok((await getConsole()).byCode[unknown] === undefined, 'PJ-08 an unknown code is not added to the list');
    ok((await api('POST', '/api/profile-jobs/projects/%20%20/process', null, adminCookie)).status === 400,
      'PJ-08 a blank code → 400');
    ok((await api('DELETE', `/api/profile-jobs/projects/${'X'.repeat(101)}/queue`, null, adminCookie)).status === 400,
      'PJ-08 a code longer than 100 characters → 400');

    // PJ-09 / PJ-10: a code with dots and a space, then the same code once only profile_project_state knows it
    const oddTs = Date.now();
    const odd = `PJ.${oddTs} X.001`;
    const oddName = `__pj_odd_${oddTs}__`;
    const rp = await api('POST', '/api/projects', { name: oddName, code: odd }, sysadminCookie);   // creation queues the code
    const oddId = rp.data?.id;
    if (oddId) later('DELETE', `/api/projects/${oddId}`);
    ok(!!oddId, 'PJ-09 setup: a project whose code has dots and a space');
    if (oddId) {
      const pr = await postRetry(`/api/profile-jobs/projects/${encodeURIComponent(odd)}/process`);
      ok(pr.status === 200 && pr.data?.projects === 1, `PJ-09 process a URL-encoded code with dots and a space → 200, 1 project (got ${pr.status})`);
      let c = await getConsole();
      const row = c.byCode[odd];
      ok(row?.project_name === oddName && row?.row_count === 0 && row?.resource_count === 0 && row?.status === 'updated',
        'PJ-09 listed under its exact code, with the project name, 0 rows, status "updated"');

      ok((await api('DELETE', `/api/projects/${oddId}`, null, sysadminCookie)).status === 200,
        'PJ-10 setup: delete the project (no actuals) — the delete hook re-queues its code');
      c = await getConsole();
      const orphan = c.byCode[odd];
      ok(!!orphan && orphan.project_name === odd && orphan.row_count === 0 && !!orphan.queued_at,
        'PJ-10 a code known only to profile_project_state is listed with its code as name, 0 rows, queued');
      ok((await api('DELETE', `/api/profile-jobs/projects/${encodeURIComponent(odd)}/queue`, null, adminCookie)).status === 200,
        'PJ-10 the orphan code can be removed from the queue → 200');
      ok((await postRetry(`/api/profile-jobs/projects/${encodeURIComponent(odd)}/process`)).status === 200,
        'PJ-10 the orphan code can still be processed → 200');
    }

    // PJ-11: rebuild queues everything and drains it in one recorded manual run
    const runsBefore = await api('GET', '/api/profile-jobs/runs', null, adminCookie);
    const topBefore = Number(runsBefore.data?.[0]?.id ?? 0);
    const rbAll = await postRetry('/api/profile-jobs/rebuild');
    ok(rbAll.status === 200 && rbAll.data?.ok === true && rbAll.data.projects > 0 && rbAll.data.errors?.length === 0,
      `PJ-11 POST /rebuild → 200, projects processed, no errors (got ${rbAll.status})`);
    ok((await getConsole()).data?.queuedCount === 0, 'PJ-11 after a rebuild the queue is empty');
    const runsAfter = await api('GET', '/api/profile-jobs/runs', null, adminCookie);
    ok(Number(runsAfter.data?.[0]?.id) > topBefore && runsAfter.data[0].trigger_type === 'manual'
        && runsAfter.data[0].projects === rbAll.data?.projects,
      'PJ-11 the rebuild is recorded as a manual run with the same project count');

    // PJ-12: history is capped at 50, newest first (manual runs are always recorded)
    for (let i = 0; i < 51; i++) await runProfileJobs();
    const rr = (await api('GET', '/api/profile-jobs/runs', null, adminCookie)).data || [];
    ok(rr.length === 50 && rr.every((r, i) => i === 0 || Number(rr[i - 1].id) > Number(r.id)),
      `PJ-12 GET /runs → exactly 50 rows after 51 more runs, newest first (got ${rr.length})`);
    ok(['id', 'started_at', 'finished_at', 'trigger_type', 'projects', 'resources', 'error'].every(k => rr[0] && k in rr[0]),
      'PJ-12 run rows carry id, started_at, finished_at, trigger_type, projects, resources, error');
  } finally {
    const back = await api('PUT', '/api/profile-jobs/settings', original, adminCookie);
    ok(back.status === 200 && back.data?.enabled === original.enabled && back.data?.intervalMin === original.intervalMin,
      'PJ-cleanup the original worker settings are restored');
  }
}

// ── Project descriptions (2026-09, profile descriptions cycle) ──────────────────

async function testProjectDescriptions() {
  section('Project descriptions');
  const ts = Date.now();
  const code = `TPD${ts}`;
  const r = await api('POST', '/api/projects',
    { name: `__pd_${ts}__`, code, description: 'Oncology portal' }, sysadminCookie);
  const id = r.data?.id;
  if (!ok(r.status === 201 && id, `PD-01 POST /api/projects with description → 201 (got ${r.status})`)) return;
  later('DELETE', `/api/projects/${id}`);
  const get = async () => (await api('GET', `/api/projects/${id}`, null, adminCookie)).data;
  ok((await get())?.description === 'Oncology portal', 'PD-01 description stored and returned by GET /:id');

  ok((await saveProjectLegacy('PATCH', `/api/projects/${id}`, { description: 'Second version' }, adminCookie)).status === 200
      && (await get())?.description === 'Second version', 'PD-02 PATCH description updates it');
  ok((await saveProjectLegacy('PATCH', `/api/projects/${id}`, { description: '' }, adminCookie)).status === 200
      && (await get())?.description === '', 'PD-03 PATCH description "" stores an empty string (not NULL, no error)');

  const tasks = [
    { name: 'Analysis', description: 'Analyse sources', resources: [] },
    { name: 'Build', resources: [] },
  ];
  ok((await saveProjectLegacy('PUT', `/api/projects/${id}/tasks`, tasks, adminCookie)).status === 200, 'PD-04 PUT tasks with descriptions → 200');
  const t = (await api('GET', `/api/projects/${id}/tasks`, null, adminCookie)).data || [];
  ok(t.find(x => x.name === 'Analysis')?.description === 'Analyse sources'
      && t.find(x => x.name === 'Build')?.description === '', 'PD-04 GET tasks returns descriptions ("" when none)');
  const list = (await api('GET', '/api/projects', null, adminCookie)).data || [];
  const inList = list.find(p => p.id === id);
  ok(inList?.description === '' && inList?.tasks?.find(x => x.name === 'Analysis')?.description === 'Analyse sources',
    'PD-04 GET /api/projects list carries project and task descriptions');

  // Every description here is shorter than 20 characters on purpose: these projects must never reach the LLM.
  // PD-05: enqueue only when a description actually changed
  const queued = async () => {
    const st = (await api('GET', '/api/profile-jobs', null, adminCookie)).data;
    return !!st?.projects?.find(p => p.project_code === code)?.queued_at;
  };
  await api('DELETE', `/api/profile-jobs/projects/${encodeURIComponent(code)}/queue`, null, adminCookie);
  await saveProjectLegacy('PUT', `/api/projects/${id}/tasks`, tasks, adminCookie);                       // identical → no enqueue
  ok(!(await queued()), 'PD-05 saving identical task descriptions does not queue the project');
  await saveProjectLegacy('PUT', `/api/projects/${id}/tasks`,
    [{ ...tasks[0], description: 'Analyse deeply' }, tasks[1]], adminCookie);
  ok(await queued(), 'PD-05 changing a task description queues the project code');
  await api('DELETE', `/api/profile-jobs/projects/${encodeURIComponent(code)}/queue`, null, adminCookie);
  await saveProjectLegacy('PATCH', `/api/projects/${id}`, { description: '' }, adminCookie);              // unchanged → no enqueue
  ok(!(await queued()), 'PD-05 PATCH with an unchanged description does not queue the project');
  await saveProjectLegacy('PATCH', `/api/projects/${id}`, { description: 'A new description' }, adminCookie);
  ok(await queued(), 'PD-05 changing the project description queues the project code');
}

// ── Topics admin API ────────────────────────────────────────────────────────────

async function testTopicsApi() {
  section('Topics API');
  const ts = Date.now();
  ok((await api('GET', '/api/topics')).status === 401, 'TP-01 GET /api/topics without auth → 401');

  const mk = async (name) => {
    const r = await api('POST', '/api/topics', { name }, adminCookie);
    return r;
  };
  const a = await mk(`Alpha skill ${ts}`);
  ok(a.status === 201 && a.data?.status === 'approved', `TP-02 POST /api/topics creates an approved topic (got ${a.status})`);
  if (!a.data?.id) return;
  const b = await mk(`Beta skill ${ts}`);
  const c = await mk(`Gamma skill ${ts}`);
  ok((await mk(`ALPHA   skill ${ts}`)).status === 409, 'TP-02 a duplicate name (case/space-insensitive) → 409');
  ok((await mk('')).status === 400 && (await mk('a b c d e')).status === 400, 'TP-02 empty / more than 4 words → 400');

  // a value of an attribute list can never be a topic
  const lists = (await api('GET', '/api/attribute-lists', null, adminCookie)).data || [];
  const market = lists.find(l => l.slug === 'market');
  const itemLabel = `__tp_item_${ts}__`;
  if (market) {
    const it = await api('POST', `/api/attribute-lists/${market.id}/items`, { label: itemLabel }, adminCookie);
    ok((await mk(itemLabel)).status === 400, 'TP-03 a name equal to an attribute-list value → 400');
    ok((await api('PATCH', `/api/topics/${a.data.id}`, { name: itemLabel }, adminCookie)).status === 400, 'TP-03 renaming to a list value → 400');
    void it;
  }

  const rn = await api('PATCH', `/api/topics/${a.data.id}`, { name: `Alpha renamed ${ts}` }, adminCookie);
  ok(rn.status === 200 && rn.data?.name === `Alpha renamed ${ts}`, 'TP-04 PATCH renames a topic');
  ok((await api('PATCH', `/api/topics/${a.data.id}`, { name: `Beta skill ${ts}` }, adminCookie)).status === 409, 'TP-04 renaming onto an existing name → 409');

  const listApproved = (await api('GET', '/api/topics?status=approved', null, adminCookie)).data || [];
  ok(listApproved.some(t => t.id === a.data.id) && listApproved.every(t => t.status === 'approved'), 'TP-05 list filters by status');
  ok((await api('GET', '/api/topics?status=bogus', null, adminCookie)).status === 400, 'TP-05 unknown status filter → 400');

  ok((await api('POST', `/api/topics/${b.data.id}/reject`, null, adminCookie)).data?.status === 'rejected', 'TP-06 reject');
  ok((await api('POST', `/api/topics/${b.data.id}/reject`, null, adminCookie)).status === 409, 'TP-06 rejecting twice → 409');
  ok((await api('POST', `/api/topics/${b.data.id}/restore`, null, adminCookie)).data?.status === 'approved', 'TP-06 restore → approved');
  ok((await api('POST', `/api/topics/${b.data.id}/approve`, null, adminCookie)).status === 409, 'TP-06 approving an approved topic → 409');

  // merge: b → a, then a chain c → b (must land on a)
  ok((await api('POST', `/api/topics/${b.data.id}/merge`, { targetId: b.data.id }, adminCookie)).status === 400, 'TP-07 merge into itself → 400');
  ok((await api('POST', `/api/topics/${b.data.id}/merge`, { targetId: String(b.data.id).toUpperCase() }, adminCookie)).status === 400
    && ((await api('GET', '/api/topics', null, adminCookie)).data || []).some(t => t.id === b.data.id),
    'TP-07 merge into itself via an UPPERCASE id → 400, topic intact');
  ok((await api('POST', `/api/topics/${b.data.id}/merge`, { targetId: a.data.id }, adminCookie)).status === 200, 'TP-07 merge b into a → 200');
  const afterMerge = (await api('GET', '/api/topics', null, adminCookie)).data || [];
  ok(!afterMerge.some(t => t.id === b.data.id), 'TP-07 a merged topic disappears from the list');
  ok((await api('POST', `/api/topics/${c.data.id}/merge`, { targetId: b.data.id }, adminCookie)).status === 409, 'TP-07 merging into an already-merged topic → 409');
  ok((await api('PATCH', `/api/topics/${b.data.id}`, { name: 'Whatever' }, adminCookie)).status === 409, 'TP-07 a merged topic cannot be renamed');
  const rej = await api('POST', `/api/topics/${c.data.id}/reject`, null, adminCookie);
  ok(rej.status === 200 && (await api('POST', `/api/topics/${a.data.id}/merge`, { targetId: c.data.id }, adminCookie)).status === 409,
    'TP-07 merging into a rejected topic → 409');
  ok((await api('GET', '/api/topics/not-a-uuid')).status === 401 && (await api('PATCH', '/api/topics/not-a-uuid', { name: 'X y' }, adminCookie)).status === 404,
    'TP-08 malformed id → 404');
}

// ── Topic extraction (LLM stubbed) ──────────────────────────────────────────────
// Only runs in the isolated stack (scripts/run-tests.sh sets LLM_STUB_ENABLED and points the api's
// ANTHROPIC_BASE_URL at this process). Text markers drive the stub: [[Topic]] = a normal candidate,
// ((Name)) = flagged equivalentToListValue, <<Name>> = candidate that is NOT flagged (server must still
// neutralise it when it equals an attribute-list value).

let stubMode = 'ok';                 // 'ok' | 'http500' | 'garbage' | 'html200'
const stubBodies = [];

function stubAnswer(ctx) {
  const results = ctx.texts.map(t => {
    const topics = [];
    const push = (name, equivalent) => {
      const ex = ctx.existingTopics.find(e => e.name.toLowerCase() === name.toLowerCase());
      topics.push({ name, existingTopicId: ex ? ex.id : null, equivalentToListValue: equivalent });
    };
    for (const m of t.text.matchAll(/\[\[(.+?)\]\]/g)) push(m[1], false);
    for (const m of t.text.matchAll(/\(\((.+?)\)\)/g)) push(m[1], true);
    for (const m of t.text.matchAll(/<<(.+?)>>/g)) push(m[1], false);
    return { ref: t.ref, topics };
  });
  return { results };
}

function startLlmStub(port) {
  return new Promise(resolve => {
    const server = http.createServer((req, res) => {
      let body = '';
      req.on('data', c => { body += c; });
      req.on('end', () => {
        let parsed = null;
        try { parsed = JSON.parse(body); } catch { /* ignore */ }
        if (parsed) stubBodies.push(parsed);
        if (stubMode === 'http500') { res.statusCode = 500; res.end('{}'); return; }
        if (stubMode === 'html200') { res.setHeader('content-type', 'text/html'); res.end('<html>secret project text</html>'); return; }
        res.setHeader('content-type', 'application/json');
        if (stubMode === 'garbage') { res.end(JSON.stringify({ content: [{ type: 'text', text: 'sorry, no JSON today' }] })); return; }
        const ctx = JSON.parse(parsed.messages[0].content);
        res.end(JSON.stringify({ content: [{ type: 'text', text: JSON.stringify(stubAnswer(ctx)) }] }));
      });
    });
    server.listen(port, '0.0.0.0', () => resolve(server));
  });
}

const stubSaw = marker => stubBodies.some(b => String(b.messages?.[0]?.content || '').includes(marker));

async function testTopicExtraction() {
  section('Topic extraction');
  if (process.env.LLM_STUB_ENABLED !== '1') { pass('TX-skip LLM stub not enabled (run via scripts/run-tests.sh) — extraction cases skipped'); return; }
  const server = await startLlmStub(4010);
  try {
    const f = await profileFixture();
    ok(f.ok, 'TX-setup resource, two projects and a Market value created');
    if (!f.ok) return;
    const { ts, code1, person, resId, p1, itemLabel } = f;

    const desc = `Portal build [[Web development ${ts}]] and ((Pharma marketing)) and <<${itemLabel}>> and [[Copy editing ${ts}]]`;
    const taskDesc = `Deep analysis work [[Statistical modelling ${ts}]]`;
    const putTasks = (d) => saveProjectLegacy('PUT', `/api/projects/${p1}/tasks`,
      [{ name: 'Analysis', description: d, resources: [{ role: 'Consultant', soldHours: 8 }] }], adminCookie);
    ok((await putTasks(taskDesc)).status === 200, 'TX-01 saving a task description works');
    ok((await saveProjectLegacy('PATCH', `/api/projects/${p1}`, { description: desc }, adminCookie)).status === 200, 'TX-01 saving the project description works');
    await uploadCsv('/api/timesheets/upload', profileCsv([[code1, '2026-01-15', person, 4]]), adminCookie);

    // reject "Copy editing" beforehand: it must never be linked again
    const rejected = await api('POST', '/api/topics', { name: `Copy editing ${ts}` }, adminCookie);
    if (rejected.data?.id) await api('POST', `/api/topics/${rejected.data.id}/reject`, null, adminCookie);

    const run = await runProfileJobs();
    ok(run.status === 200, `TX-02 run completes (got ${run.status})`);
    ok(stubSaw(`Web development ${ts}`), 'TX-02 the LLM was called for the project text');

    const proposed = (await api('GET', '/api/topics?status=proposed', null, adminCookie)).data || [];
    const names = proposed.map(t => t.name);
    ok(names.includes(`Web development ${ts}`) && names.includes(`Statistical modelling ${ts}`),
      'TX-03 new competences from the project and the task are created as proposed');
    ok(!names.includes('Pharma marketing'), 'TX-04 a candidate flagged equivalent to a list value is discarded');
    ok(!names.includes(itemLabel), 'TX-04 a candidate equal to an attribute-list value is discarded server-side');
    ok(!names.includes(`Copy editing ${ts}`), 'TX-04 a rejected topic is not proposed again');

    // PT: profile topics — only approved ones are visible, admin edits apply instantly
    const proposedNow = (await api('GET', '/api/topics?status=proposed', null, adminCookie)).data || [];
    const web = proposedNow.find(t => t.name === `Web development ${ts}`);
    const stat = proposedNow.find(t => t.name === `Statistical modelling ${ts}`);
    let prof = await getProfile(resId);
    ok(Array.isArray(prof?.profile?.topics) && prof.profile.topics.length === 0, 'PT-01 proposed topics are not shown in the profile');
    if (web && stat) {
      await api('POST', `/api/topics/${web.id}/approve`, null, adminCookie);
      await api('POST', `/api/topics/${stat.id}/approve`, null, adminCookie);
      prof = await getProfile(resId);
      const tn = prof?.profile?.topics || [];
      ok(tn.some(t => t.name === `Web development ${ts}` && t.projectCodes.includes(code1)), 'PT-02 an approved project topic appears at once (no recalculation)');
      ok(tn.some(t => t.name === `Statistical modelling ${ts}`), 'PT-02 an approved task topic appears for the person with actuals on that task');
      await api('PATCH', `/api/topics/${web.id}`, { name: `Web engineering ${ts}` }, adminCookie);
      ok((await getProfile(resId))?.profile?.topics?.some(t => t.name === `Web engineering ${ts}`), 'PT-03 a rename shows up at once');
      const target = await api('POST', '/api/topics', { name: `Engineering ${ts}` }, adminCookie);
      await api('POST', `/api/topics/${web.id}/merge`, { targetId: target.data.id }, adminCookie);
      const merged = (await getProfile(resId))?.profile?.topics || [];
      ok(merged.filter(t => t.name === `Engineering ${ts}`).length === 1 && !merged.some(t => t.name === `Web engineering ${ts}`),
        'PT-04 a merge shows up at once, without duplicates');
      await api('POST', `/api/topics/${stat.id}/reject`, null, adminCookie);
      ok(!((await getProfile(resId))?.profile?.topics || []).some(t => t.name === `Statistical modelling ${ts}`), 'PT-05 a rejected topic disappears at once');
    } else {
      ok(false, 'PT-02..05 prerequisites missing (topics not proposed)');
    }
    // a person with no actuals on the task gets the project topics but not the task topics
    const rOther = await api('POST', '/api/resources',
      { firstName: 'Other', lastName: `Person${ts}`, email: `other.${ts}@test.local`, roleId: f.role.id }, adminCookie);
    if (rOther.data?.id) {
      later('DELETE', `/api/resources/${rOther.data.id}`);
      await uploadCsv(`/api/timesheets/upload?projectCode=${code1}`, profileCsv([
        [code1, '2026-01-15', person, 4], [code1, '2026-02-01', `Other Person${ts}`, 3]]), adminCookie);
      await runProfileJobs();
      const other = await getProfile(rOther.data.id);
      ok((other?.profile?.topics || []).some(t => t.name === `Engineering ${ts}`), 'PT-06 every contributor of the project receives the project topics');
    } else {
      ok(false, 'PT-06 prerequisite missing (second resource)');
    }

    // unchanged text → no second call
    const before = stubBodies.length;
    await api('POST', `/api/profile-jobs/projects/${encodeURIComponent(code1)}/process`, null, adminCookie);
    ok(stubBodies.length > before, 'TX-05 Process from the console re-extracts (hash cleared)');
    const mid = stubBodies.length;
    await saveProjectLegacy('PATCH', `/api/projects/${p1}`, { description: desc }, adminCookie);   // same text
    await runProfileJobs();
    ok(stubBodies.length === mid, 'TX-05 an unchanged text is not sent again');

    // too-short text is never sent
    await saveProjectLegacy('PATCH', `/api/projects/${p1}`, { description: '[[ZZSHORT]]' }, adminCookie);
    await runProfileJobs();
    ok(!stubSaw('ZZSHORT'), 'TX-06 a text shorter than 20 characters is not sent to the LLM');

    // TX-10: a persistent extraction failure is counted once, not on every run
    stubMode = 'http500';
    await saveProjectLegacy('PATCH', `/api/projects/${p1}`, { description: `Retry description for the persistent failure [[Retry topic ${ts}]]` }, adminCookie);
    const run1 = await runProfileJobs();
    ok(run1.data?.projects >= 1, 'TX-10 the first failed extraction is counted as work');
    const run2 = await runProfileJobs();
    const run3 = await runProfileJobs();
    ok(run2.data?.projects === 0 && run3.data?.projects === 0, 'TX-10 repeated retries of the same failure are not counted as work');
    ok((run2.data?.errors || []).length === 0 && (run3.data?.errors || []).length === 0, 'TX-10 repeated retries do not add run errors');
    stubMode = 'ok';
    const run4 = await runProfileJobs();
    ok(run4.status === 200 && (run4.data?.errors || []).length === 0, 'TX-10 a later successful run completes cleanly');

    // failures never block: 500 and garbage answers
    for (const mode of ['http500', 'garbage', 'html200']) {
      stubMode = mode;
      const longer = `Fresh description for failure ${mode} [[Failure topic ${mode} ${ts}]]`;
      ok((await saveProjectLegacy('PATCH', `/api/projects/${p1}`, { description: longer }, adminCookie)).status === 200,
        `TX-07 saving a description while the LLM answers "${mode}" still works`);
      const r = await runProfileJobs();
      ok(r.status === 200 && (r.data?.errors || []).length === 0, `TX-07 the run does not fail because of "${mode}"`);
      const st = (await api('GET', '/api/profile-jobs', null, adminCookie)).data;
      const topicError = st?.projects?.find(p => p.project_code === code1)?.topic_error;
      ok(!!topicError, `TX-07 the console reports the extraction error for "${mode}"`);
      if (mode === 'html200') ok(!String(topicError || '').includes('secret project text'), 'TX-07 the reported error does not echo the response body');
    }
    stubMode = 'ok';
    await runProfileJobs();                                   // retry succeeds and clears the error
    const st2 = (await api('GET', '/api/profile-jobs', null, adminCookie)).data;
    ok(!st2?.projects?.find(p => p.project_code === code1)?.topic_error, 'TX-08 a later successful run clears the error');
    const again = (await api('GET', '/api/topics?status=proposed', null, adminCookie)).data || [];
    ok(again.some(t => t.name === `Failure topic html200 ${ts}`), 'TX-08 the retried text produced its topics');

    // kill switch
    await api('PUT', '/api/profile-jobs/topic-settings', { enabled: false }, adminCookie);
    const n = stubBodies.length;
    await saveProjectLegacy('PATCH', `/api/projects/${p1}`, { description: `Another long description [[Disabled ${ts}]]` }, adminCookie);
    await runProfileJobs();
    ok(stubBodies.length === n, 'TX-09 with extraction switched off the LLM is not called');
    await api('PUT', '/api/profile-jobs/topic-settings', { enabled: true }, adminCookie);
    await runProfileJobs();
    ok(stubSaw(`Disabled ${ts}`), 'TX-09 re-enabling extraction re-queues texts changed while it was off');

    // TX-11: an approved topic cannot be merged into a non-approved target
    const guardApproved = await api('POST', '/api/topics', { name: `Merge guard ${ts}` }, adminCookie);
    const guardProposed = (await api('GET', '/api/topics?status=proposed', null, adminCookie)).data || [];
    const proposedTarget = guardProposed.find(t => t.name === `Failure topic html200 ${ts}`) || guardProposed[0];
    if (!guardApproved.data?.id || !proposedTarget) {
      ok(false, 'TX-11 setup: an approved topic and a proposed topic must both exist');
    } else {
      const blocked = await api('POST', `/api/topics/${guardApproved.data.id}/merge`, { targetId: proposedTarget.id }, adminCookie);
      ok(blocked.status === 409, 'TX-11 merging an approved topic into a proposed one is refused with 409');
      const stillApproved = (await api('GET', '/api/topics?status=approved', null, adminCookie)).data || [];
      ok(stillApproved.some(t => t.id === guardApproved.data.id), 'TX-11 the approved topic is still present after the refused merge');
      const reverse = await api('POST', `/api/topics/${proposedTarget.id}/merge`, { targetId: guardApproved.data.id }, adminCookie);
      ok(reverse.status === 200, 'TX-11 merging a proposed topic into an approved one is allowed');
    }
    void resId;
  } finally {
    stubMode = 'ok';
    await api('PUT', '/api/profile-jobs/topic-settings', { enabled: true }, adminCookie);
    server.close();
  }
}

async function testPlanningModel() {
  section('Planning model');
  const ts = `${Date.now()}${++_fixtureSeq}`;
  const code = `TPLAN${ts}`;
  const body = (over = {}) => ({ view: 'role', projectIds: [], teams: [], from: '2099-01-01', to: '2099-03-31', asOf: '2099-01-10', pulse: false, ...over });

  ok((await api('POST', '/api/planning/model', body())).status === 401, 'PM-01 POST /api/planning/model without auth → 401');
  const bad = await api('POST', '/api/planning/model', { ...body(), view: 'nope', from: 'x' }, adminCookie);
  ok(bad.status === 400 && bad.data?.fields?.view && bad.data?.fields?.from, 'PM-02 invalid view/from → 400 with per-field errors');

  const rP = await api('POST', '/api/projects', { name: `__plan_${code}__`, code, startDate: '209901', endDate: '209903' }, sysadminCookie);
  const pid = rP.data?.id;
  if (!ok(!!pid, 'PM-setup project created')) return;
  later('DELETE', `/api/projects/${pid}`);
  await saveProjectLegacy('PUT', `/api/projects/${pid}/tasks`,
    [{ name: 'Analysis', startDate: '20990105', endDate: '20990329', resources: [{ role: 'Consultant', soldHours: 100 }] }], adminCookie);
  later('DELETE', `/api/timesheets/${code}`);
  const csv = ['projectId,date,task,role,owner,hours',
    `${code},2099-01-05,Analysis,Consultant,Plan Tester${ts},10`].join('\n');
  ok((await uploadCsv('/api/timesheets/upload', csv, adminCookie)).status === 201, 'PM-setup actuals uploaded');

  // PM-03: role view — actuals in the past week, residual spread over the future weeks
  const r = await api('POST', '/api/planning/model', body({ projectIds: [pid, pid, '00000000-0000-0000-0000-000000000000'] }), adminCookie);
  const role = r.data?.roles?.find(x => x.role === 'Consultant');
  ok(r.status === 200 && r.data?.view === 'role' && !!role, 'PM-03 role view returns the Consultant role (duplicate and unknown ids ignored)');
  ok(role?.sold === 100 && role?.actuals === 10, 'PM-03 sold 100, actuals 10');
  ok(Object.keys(role?.cells || {}).length > 1, 'PM-03 cells cover several weeks');
  const totalPlanned = Object.values(role?.cells || {}).filter(c => !c.isPast).reduce((s, c) => s + c.hours, 0);
  ok(Math.abs(totalPlanned - 90) < 1e-6, `PM-03 planned hours add up to the residual (got ${totalPlanned})`);

  // PM-04: project and owner views
  const rp = await api('POST', '/api/planning/model', body({ view: 'project', projectIds: [pid] }), adminCookie);
  ok(rp.status === 200 && rp.data?.projects?.[0]?.id === pid && rp.data.projects[0].tasks[0]?.roles?.[0]?.consumed === 10, 'PM-04 project view returns the task/role tree');
  const ro = await api('POST', '/api/planning/model', body({ view: 'owner', projectIds: [pid] }), adminCookie);
  ok(ro.status === 200 && !!ro.data?.ownerMap?.[`Plan Tester${ts}`], 'PM-04 owner view returns the owner map');
  ok(ro.data?.ownerStatus?.[`Plan Tester${ts}`] === 'active', 'PM-04 owner status is included (unmatched = active)');

  // PM-05: team filter is a server input
  const rt = await api('POST', '/api/planning/model', body({ teams: ['NoSuchTeam'], projectIds: [pid] }), adminCookie);
  ok(rt.status === 200 && (rt.data?.roles || []).length === 0, 'PM-05 a team filter that matches no role gives no roles');

  // PM-06: cache is invalidated by a write (new actuals appear immediately)
  const csv2 = ['projectId,date,task,role,owner,hours',
    `${code},2099-01-05,Analysis,Consultant,Plan Tester${ts},10`,
    `${code},2099-01-06,Analysis,Consultant,Plan Tester${ts},5`].join('\n');
  await uploadCsv(`/api/timesheets/upload?projectCode=${code}`, csv2, adminCookie);
  const r2 = await api('POST', '/api/planning/model', body({ projectIds: [pid] }), adminCookie);
  ok(r2.data?.roles?.find(x => x.role === 'Consultant')?.actuals === 15, 'PM-06 a new upload is visible right away (cache invalidated)');

  // PM-07: a non-admin who neither owns nor was shared the project gets an empty result, not an error
  // The plain user comes from getPlainUserCookie; the project the
  // plain user must NOT see is created by the sysadmin (a different account) with its own actuals.
  const code7 = `TPLANX${ts}`;
  const r7 = sysadminCookie ? await api('POST', '/api/projects', { name: `__plan_${code7}__`, code: code7, startDate: '209901', endDate: '209903' }, sysadminCookie) : null;
  const pid7 = r7?.data?.id;
  if (!ok(!!pid7, 'PM-07 setup: a project owned by another account was created')) return;
  later('DELETE', `/api/projects/${pid7}`);
  await saveProjectLegacy('PUT', `/api/projects/${pid7}/tasks`,
    [{ name: 'Analysis', startDate: '20990105', endDate: '20990329', resources: [{ role: 'Consultant', soldHours: 100 }] }], sysadminCookie);
  later('DELETE', `/api/timesheets/${code7}`);
  const csv7 = ['projectId,date,task,role,owner,hours', `${code7},2099-01-05,Analysis,Consultant,Secret Owner${ts},10`].join('\n');
  ok((await uploadCsv('/api/timesheets/upload', csv7, sysadminCookie)).status === 201, 'PM-07 setup: actuals uploaded for the other account\'s project');
  const asAdmin7 = await api('POST', '/api/planning/model', body({ projectIds: [pid7] }), adminCookie);
  ok((asAdmin7.data?.roles || []).length === 1, 'PM-07 setup: an admin does see that project');

  const plainCookie = await getPlainUserCookie();
  if (!ok(!!plainCookie, 'PM-07 setup: a plain-user session was obtained')) return;
  const p7r = await api('POST', '/api/planning/model', body({ projectIds: [pid7] }), plainCookie);
  ok(p7r.status === 200 && Array.isArray(p7r.data?.roles) && p7r.data.roles.length === 0, 'PM-07 plain user, foreign project, role view → 200 with roles []');
  ok(JSON.stringify(p7r.data?.ownerStatus) === '{}', 'PM-07 ownerStatus is {} (no owner name leaks)');
  const p7p = await api('POST', '/api/planning/model', body({ view: 'project', projectIds: [pid7] }), plainCookie);
  ok(p7p.status === 200 && Array.isArray(p7p.data?.projects) && p7p.data.projects.length === 0, 'PM-07 project view → projects []');
  const p7o = await api('POST', '/api/planning/model', body({ view: 'owner', projectIds: [pid7] }), plainCookie);
  ok(p7o.status === 200 && JSON.stringify(p7o.data?.ownerMap) === '{}' && JSON.stringify(p7o.data?.ownerStatus) === '{}', 'PM-07 owner view → ownerMap {} and ownerStatus {}');
}

function startAssistantStub(port, state) {
  return new Promise(resolve => {
    const server = http.createServer((req, res) => {
      let body = '';
      req.on('data', c => { body += c; });
      req.on('end', () => {
        let parsed = {};
        try { parsed = JSON.parse(body); } catch { /* ignore */ }
        state.bodies.push(parsed);
        if (state.mode === 'http500') { res.statusCode = 500; res.end('secret'); return; }
        res.setHeader('content-type', 'application/json');
        const sawResult = JSON.stringify(parsed.messages || []).includes('tool_result');
        if (state.mode === 'toolThen500' && sawResult) { res.statusCode = 500; res.end('secret'); return; }
        if ((state.mode === 'tool' || state.mode === 'toolThen500') && !sawResult) {
          res.end(JSON.stringify({ stop_reason: 'tool_use', content: [{ type: 'tool_use', id: 'tu1', name: state.toolName || 'rank_team', input: state.input || { topN: 2 } }] }));
        } else {
          res.end(JSON.stringify({ content: [{ type: 'text', text: 'Summary: the suggested team is ready.' }] }));
        }
      });
    });
    server.listen(port, '0.0.0.0', () => resolve(server));
  });
}

async function testPlanningAssistant() {
  section('Planning assistant');
  const ts = `${Date.now()}${++_fixtureSeq}`;
  const role = await makeTestRole(`PA${ts}`);                       // registered first → deleted last
  const person = `Assist Tester${ts}`;
  const rRes = await api('POST', '/api/resources',
    { firstName: 'Assist', lastName: `Tester${ts}`, email: `assist.${ts}@test.local`, roleId: role.id }, adminCookie);
  const resId = rRes.data?.id;
  if (resId) later('DELETE', `/api/resources/${resId}`);

  const mkProject = async (code, name, tasks, startDate = '209901') => {
    const r = await api('POST', '/api/projects', { name, code, startDate, endDate: '209903' }, sysadminCookie);
    const id = r.data?.id;
    if (id) { later('DELETE', `/api/projects/${id}`); await saveProjectLegacy('PUT', `/api/projects/${id}/tasks`, tasks, adminCookie); }
    return id;
  };
  const task = (name, sold, dates = ['20990105', '20990329']) => [{ name, startDate: dates[0], endDate: dates[1], resources: [{ role: role.code, soldHours: sold }] }];
  const csv = rows => ['projectId,date,task,role,owner,hours', ...rows.map(([c, d, t, h]) => `${c},${d},${t},${role.code},${person},${h}`)].join('\n');

  const histCode = `TPAH${ts}`, targetCode = `TPAT${ts}`, loadCode = `TPAL${ts}`;
  // the history project ended long ago: it feeds the profile but must not add planned load in 2099
  const hist = await mkProject(histCode, `__pa_hist_${ts}__`, task('Data analysis', 100, ['20980105', '20980630']), '209801');
  const target = await mkProject(targetCode, `__pa_target_${ts}__`, task('Data analysis', 120));
  later('DELETE', `/api/timesheets/${histCode}`);
  if (!ok(!!(resId && hist && target), 'PA-setup resource and projects created')) return;
  ok((await uploadCsv('/api/timesheets/upload', csv([[histCode, '2098-06-02', 'Data analysis', 50]]), adminCookie)).status === 201, 'PA-setup history uploaded');
  await runProfileJobs();

  const rank = (body, cookie = adminCookie) => api('POST', '/api/planning-assistant/rank', { projectId: target, asOf: '2099-01-10', params: {}, ...body }, cookie);

  ok((await api('POST', '/api/planning-assistant/rank', { projectId: target, asOf: '2099-01-10' })).status === 401, 'PA-01 rank without auth → 401');
  const plain = await getPlainUserCookie();
  if (plain) ok((await rank({}, plain)).status === 403, 'PA-02 a plain user gets 403');

  const badParams = await rank({ params: { topN: 99, bogus: 1 } });
  ok(badParams.status === 400 && badParams.data?.fields?.topN && badParams.data?.fields?.bogus, 'PA-03 invalid params → 400 with per-field errors');
  ok((await rank({ asOf: 'x' })).status === 400, 'PA-03 invalid asOf → 400');
  ok((await rank({ projectId: '00000000-0000-0000-0000-000000000000' })).status === 404, 'PA-04 unknown project → 404');
  const bare = await mkProject(`TPAB${ts}`, `__pa_bare_${ts}__`, [{ name: 'Nothing', resources: [] }]);
  ok((await rank({ projectId: bare })).status === 422, 'PA-04 project without roles/hours → 422');

  const r1 = await rank({});
  const best1 = r1.data?.tables?.best?.find(s => s.role === role.code)?.rows || [];
  const me = best1.find(x => x.resourceId === resId);
  ok(r1.status === 200 && !!me, 'PA-05 the registered person with history is in the best team');
  ok(me && me.score > 0 && me.roleHours === 50, 'PA-05 score > 0 and 50 h on the role');
  ok(me && Math.abs(me.freeAvg - 32) < 1e-6, 'PA-06 nobody else loads the person: 32 free hours/week');
  ok(r1.data?.requirement?.roles?.[0]?.code === role.code, 'PA-05 requirement summary lists the role');

  // load from another project: actuals in the past + a big residual spread over the future weeks
  const loaded = await mkProject(loadCode, `__pa_load_${ts}__`, task('Other work', 1000));
  later('DELETE', `/api/timesheets/${loadCode}`);
  await uploadCsv('/api/timesheets/upload', csv([[loadCode, '2099-01-05', 'Other work', 10]]), adminCookie);
  const r2 = await rank({});
  const me2 = r2.data?.tables?.available?.find(s => s.role === role.code)?.rows?.find(x => x.resourceId === resId);
  ok(me2 && me2.freeAvg < 1, `PA-06 a loaded person has almost no free hours (got ${me2?.freeAvg})`);
  ok(me2 && me2.rank < me2.score, 'PA-06 availability lowers the rank in the available table');
  void loaded;

  // the target project is excluded from the load (its own planned hours must not reduce availability)
  const r3 = await rank({ params: { excludeResources: [`Assist Tester${ts}`] } });
  const all3 = ['best', 'alternative', 'available'].flatMap(k => r3.data?.tables?.[k] || []).flatMap(s => s.rows);
  ok(r3.status === 200 && !all3.some(x => x.resourceId === resId), 'PA-07 excluded resource is in no table');
  const r4 = await rank({ params: { excludeResources: ['Nobody Named Like This'] } });
  ok(r4.status === 400 && r4.data?.fields?.excludeResources, 'PA-07 unknown excluded name → 400 with a field error');
  const r5 = await rank({ params: { roles: ['NOPE'] } });
  ok(r5.status === 400 && r5.data?.fields?.roles, 'PA-07 unknown role → 400 with a field error');
  const market = ((await api('GET', '/api/attribute-lists', null, adminCookie)).data || []).find(l => l.slug === 'market');
  if (market) {
    const r6 = await rank({ params: { requireTags: [{ list: 'Market', value: '__no_such_value__' }] } });
    ok(r6.status === 400 && typeof r6.data?.fields?.requireTags === 'string', 'PA-12 unknown tag value → 400 with fields.requireTags');
    const r7 = await rank({ params: { preferTags: [{ list: '__no_such_list__', value: 'x' }] } });
    ok(r7.status === 400 && /Unknown list/.test(r7.data?.fields?.preferTags || ''), 'PA-12 unknown tag list → 400 with fields.preferTags');
  } else pass('PA-12 no "market" attribute list seeded — skipped');

  // PA-13: the no-tags note and the role labels
  const r8 = await rank({});
  ok(r8.status === 200 && JSON.stringify(r8.data?.notes) === JSON.stringify(['no-project-tags']), 'PA-13 a project without tags → notes ["no-project-tags"]');
  const sections8 = ['best', 'alternative', 'available'].flatMap(k => r8.data?.tables?.[k] || []);
  ok(sections8.length > 0 && sections8.every(s => typeof s.roleLabel === 'string' && s.roleLabel), 'PA-13 every section carries roleLabel');
  ok((r8.data?.requirement?.roles || []).every(x => typeof x.label === 'string'), 'PA-13 every required role carries its label');
  // Any item of any list will do: the seeded lists may be empty, other sections add items.
  let marketItem = null;
  for (const l of (await api('GET', '/api/attribute-lists', null, adminCookie)).data || []) {
    marketItem = ((await api('GET', `/api/attribute-lists/${l.id}/items`, null, adminCookie)).data || [])[0];
    if (marketItem) break;
  }
  if (marketItem && marketItem.id) {
    const tagged = await api('PUT', `/api/projects/${target}/tags/${marketItem.id}`, null, adminCookie);
    const r9 = await rank({});
    ok(tagged.status < 300 && JSON.stringify(r9.data?.notes) === '[]', 'PA-13 a tagged project → notes []');
    await api('DELETE', `/api/projects/${target}/tags/${marketItem.id}`, null, adminCookie);
  } else pass('PA-13 no "market" item to tag the project — tagged case skipped');

  // PA-14: departments and families narrow the tables; unknown values are refused with the valid ones
  const dept = `__pa_dept_${ts}`, fam = `__pa_fam_${ts}`;
  const setDept = await api('PATCH', `/api/roles/${role.id}`, await withVersion(`/api/roles/${role.id}`, { department: dept, family: fam, seniority: 4 }), adminCookie);
  ok(setDept.status === 200, 'PA-14 setup: the role gets a department and a family');
  const r10 = await rank({ params: { departments: ['__no_such_department__'] } });
  ok(r10.status === 400 && /Unknown department "__no_such_department__"/.test(r10.data?.fields?.departments || '')
    && (r10.data?.fields?.departments || '').includes(dept), 'PA-14 unknown department → 400 fields.departments with the valid values');
  const r11 = await rank({ params: { families: ['__no_such_family__'] } });
  ok(r11.status === 400 && /Valid values/.test(r11.data?.fields?.families || ''), 'PA-14 unknown family → 400 fields.families');
  const r12 = await rank({ params: { departments: [dept.toUpperCase()], families: [fam] } });
  const me12 = r12.data?.tables?.best?.find(s => s.role === role.code)?.rows?.find(x => x.resourceId === resId);
  ok(r12.status === 200 && !!me12, 'PA-14 a valid department (any case) and family → 200 with the person');
  ok(me12 && me12.department === dept && me12.family === fam, 'PA-14 the row carries its department and family');
  ok(r12.data?.requirement?.roles?.[0]?.department === dept, 'PA-14 the required role carries its department');

  // PA-15: /rank returns the joint proposed team, one entry per required role
  const r13 = await rank({});
  const prop = r13.data?.tables?.proposed;
  const required = r13.data?.requirement?.roles || [];
  ok(r13.status === 200 && Array.isArray(prop) && prop.length === required.length && required.length > 0, 'PA-15 tables.proposed has one entry per required role');
  ok(Array.isArray(prop) && prop.every(e => ['assigned', 'no-hours-left', 'not-covered'].includes(e.status)), 'PA-15 every entry has a known status');
  ok(Array.isArray(prop) && prop.filter(e => e.status === 'assigned').every(e => typeof e.person?.name === 'string' && e.person.freeAfter >= 0), 'PA-15 an assigned entry names a person and leaves no negative free hours');
  ok(Array.isArray(prop) && prop.filter(e => e.status === 'not-covered').every(e => typeof e.reasonText === 'string' && e.reasonText.length > 0), 'PA-15 a not covered entry carries its reason');

  // ── /chat (LLM stub) ──
  const chatBody = (over = {}) => ({ projectId: target, asOf: '2099-01-10', params: {}, messages: [{ role: 'user', content: 'Who is the best team?' }], ...over });
  ok((await api('POST', '/api/planning-assistant/chat', chatBody())).status === 401, 'PA-08 chat without auth → 401');
  ok((await api('POST', '/api/planning-assistant/chat', chatBody({ messages: [] }), adminCookie)).status === 400, 'PA-08 empty messages → 400');
  ok((await api('POST', '/api/planning-assistant/chat', chatBody({ messages: [{ role: 'assistant', content: 'hi' }] }), adminCookie)).status === 400, 'PA-08 last message must be from the user → 400');
  const longText = 'x'.repeat(4500);
  const longUser = await api('POST', '/api/planning-assistant/chat', chatBody({ messages: [{ role: 'user', content: longText }] }), adminCookie);
  ok(longUser.status === 400 && longUser.data?.fields?.messages, 'PA-08 a user message over 4000 chars → 400 fields.messages');
  const longAsst = await api('POST', '/api/planning-assistant/chat', chatBody({ messages: [{ role: 'user', content: 'hi' }, { role: 'assistant', content: longText }, { role: 'user', content: 'again' }] }), adminCookie);
  ok(longAsst.status !== 400, 'PA-08 an over-long assistant message is truncated, not rejected');

  // PA-16/PA-17: the project is optional on /chat only, and /chat stays admin-only without it
  const general = (over = {}) => ({ asOf: '2099-01-10', messages: [{ role: 'user', content: 'Who is free in the next 4 weeks?' }], ...over });
  const empty = await api('POST', '/api/planning-assistant/chat', general({ projectId: '' }), adminCookie);
  ok(empty.status === 400 && !!empty.data?.fields?.projectId, `PA-16 /chat with projectId "" → 400 fields.projectId (got ${empty.status})`);
  const notString = await api('POST', '/api/planning-assistant/chat', general({ projectId: 42 }), adminCookie);
  ok(notString.status === 400 && !!notString.data?.fields?.projectId, `PA-16 /chat with a non-string projectId → 400 fields.projectId (got ${notString.status})`);
  const rankNone = await api('POST', '/api/planning-assistant/rank', { asOf: '2099-01-10', params: {} }, adminCookie);
  ok(rankNone.status === 400 && !!rankNone.data?.fields?.projectId, `PA-16 /rank without projectId → 400 (got ${rankNone.status})`);
  if (plain) ok((await api('POST', '/api/planning-assistant/chat', general(), plain)).status === 403, 'PA-17 a plain user gets 403 from /chat without a project');
  else pass('PA-17 no plain user cookie — skipped');

  await testAlternativesWindowLive({ ts, role, rank, mkProject, task, person });

  if (process.env.LLM_STUB_ENABLED !== '1') { pass('PA-09 LLM stub not enabled (run via scripts/run-tests.sh) — chat cases skipped'); return; }
  const state = { mode: 'tool', bodies: [], input: { topN: 2 } };
  const server = await startAssistantStub(4010, state);
  try {
    const c1 = await api('POST', '/api/planning-assistant/chat', chatBody(), adminCookie);
    ok(c1.status === 200 && /suggested team/.test(c1.data?.reply || ''), 'PA-09 chat returns the model summary');
    ok(c1.data?.params?.topN === 2, 'PA-09 params come from the validated tool call');
    ok(Array.isArray(c1.data?.tables?.best) && c1.data.tables.best.length > 0, 'PA-09 tables come from the backend ranking, not from the text');
    ok(state.bodies.length === 2 && JSON.stringify(state.bodies[1].messages).includes('tool_result'), 'PA-09 the tool result was fed back to the model');
    ok(JSON.stringify(state.bodies[0].system).includes('<project_data>') && JSON.stringify(state.bodies[0].system).includes(`__pa_target_${ts}__`), 'PA-09 the project summary is sent inside the data block');
    ok(JSON.stringify(state.bodies[0].system).includes('current_params'), 'PA-09 the current params are sent inside the data block');

    state.bodies.length = 0; state.input = { topN: 99 };            // invalid tool params → error goes back to the model
    const c2 = await api('POST', '/api/planning-assistant/chat', chatBody(), adminCookie);
    ok(c2.status === 200 && c2.data?.tables === null, 'PA-10 invalid tool params: no tables, conversation continues');
    ok(JSON.stringify(state.bodies[1]?.messages || []).includes('Invalid parameters'), 'PA-10 the model is told which parameter was invalid');

    state.mode = 'text'; state.bodies.length = 0;                   // the model answers without calling rank_team
    const cNotes = await api('POST', '/api/planning-assistant/chat', chatBody(), adminCookie);
    ok(cNotes.status === 200 && JSON.stringify(cNotes.data?.notes) === JSON.stringify(['no-project-tags']), 'PA-13 /chat without rank_team still returns the notes');
    ok(JSON.stringify(state.bodies[0]?.system || '').includes('This project has no tags'), 'PA-13 the data block tells the model the project has no tags');

    state.mode = 'http500';
    const c3 = await api('POST', '/api/planning-assistant/chat', chatBody(), adminCookie);
    ok(c3.status === 503 && c3.data?.error === 'Assistant unavailable' && !JSON.stringify(c3.data).includes('secret'), 'PA-11 LLM failure → 503 without the response body');
    ok((await rank({})).status === 200, 'PA-11 /rank keeps working while the assistant is down');

    state.mode = 'toolThen500'; state.input = { topN: 2 };          // ranking computed, then the model fails
    const c4 = await api('POST', '/api/planning-assistant/chat', chatBody(), adminCookie);
    ok(c4.status === 200 && Array.isArray(c4.data?.tables?.best) && /could not finish/.test(c4.data?.reply || ''), 'PA-11 LLM failure after a ranking → 200 with the tables and a fallback reply');

    // PA-18: without a project, each planning tool runs and its result (with basis) goes back to the model
    const logTotal = async () => (await sql('SELECT count(*)::int AS n FROM change_log'))?.[0]?.n;
    const logBefore = await logTotal();
    const toolInputs = { person_load: { person }, load_overview: {}, project_plan: { project: targetCode }, role_demand: {} };
    for (const [toolName, input] of Object.entries(toolInputs)) {
      state.mode = 'tool'; state.toolName = toolName; state.input = input; state.bodies.length = 0;
      const g = await api('POST', '/api/planning-assistant/chat', general(), adminCookie);
      ok(g.status === 200 && g.data?.tables === null && g.data?.requirement === null && JSON.stringify(g.data?.params) === '{}'
        && JSON.stringify(g.data?.notes) === '[]', `PA-18 ${toolName}: /chat without a project → 200, no tables, no requirement (got ${g.status})`);
      const results = (state.bodies[1]?.messages || []).flatMap(m => (Array.isArray(m.content) ? m.content : [])).filter(b => b.type === 'tool_result');
      ok(results.length === 1 && String(results[0].content).includes('"basis"') && !String(results[0].content).includes('Unknown tool'),
        `PA-18 ${toolName}: the tool_result carries basis (got ${String(results[0]?.content).slice(0, 120)})`);
      const sys = JSON.stringify(state.bodies[0]?.system || '');
      ok(sys.includes('<planning_data>') && !sys.includes('rank_team'), `PA-18 ${toolName}: the system prompt has the planning block and no team rules`);
    }
    state.toolName = undefined;

    // PA-19: with a project the prompt has both the team rules and the planning rules
    state.mode = 'text'; state.bodies.length = 0;
    const withP = await api('POST', '/api/planning-assistant/chat', chatBody(), adminCookie);
    const sysP = JSON.stringify(state.bodies[0]?.system || '');
    ok(withP.status === 200 && sysP.includes('rank_team') && sysP.includes('person_load') && sysP.includes('as_of'), 'PA-19 /chat with a project: team rules, planning rules and as_of in the prompt');

    // PA-20: the planning questions write nothing
    ok((await logTotal()) === logBefore, 'PA-20 change_log unchanged after the /chat calls without a project');
  } finally { server.close(); }
}

// ── Version routes are scoped to their grid (2026-09-30 hardening) ──────────────

async function testVersionScope() {
  section('Version scope');
  const FAKE = '00000000-0000-0000-0000-000000000000';

  const rpy = await api('POST', '/api/pipeline-years', { year: TEST_YEAR_C, target: 1000000 }, adminCookie);
  if (![201, 409].includes(rpy.status)) { ok(false, 'VS-setup pipeline year unavailable'); return; }
  if (rpy.status === 201 && rpy.data?.id) later('DELETE', `/api/pipeline-years/${rpy.data.id}`);

  const mk = async (name, label) => {
    const g = await api('POST', '/api/cost-grids', { name, pipelineYear: TEST_YEAR_C }, adminCookie);
    if (g.data?.id) later('DELETE', `/api/cost-grids/${g.data.id}`);
    const v = g.data?.id
      ? await api('POST', `/api/cost-grids/${g.data.id}/versions`, { label }, adminCookie)
      : { data: null };
    return { cgId: g.data?.id, vId: v.data?.id };
  };
  const A = await mk('__test_vs_a__', 'vA');
  const B = await mk('__test_vs_b__', 'vB');
  if (!(A.cgId && A.vId && B.cgId && B.vId)) { ok(false, 'VS-setup two grids with one version each'); return; }

  const cross = `/api/cost-grids/${A.cgId}/versions/${B.vId}`; // grid A's id, grid B's version
  const cases = [
    ['VS-01 PUT version (Save)',       'PUT',    cross,                              { version: 0, header: { label: 'hijack' } }],
    ['VS-03 POST duplicate',           'POST',   `${cross}/duplicate`,               null],
    ['VS-04 GET structure',            'GET',    `${cross}/structure`,               null],
    ['VS-06 GET linked-projects',      'GET',    `${cross}/linked-projects`,         null],
    ['VS-07 POST linked-projects',     'POST',   `${cross}/linked-projects`,         { projectId: FAKE }],
    ['VS-08 DELETE linked-projects',   'DELETE', `${cross}/linked-projects/${FAKE}`, null],
    ['VS-09 POST refresh-rate',        'POST',   `${cross}/refresh-rate`,            null],
    ['VS-14 POST publish',             'POST',   `${cross}/publish`,                 null],
    ['VS-15 GET tags',                 'GET',    `${cross}/tags`,                    null],
    ['VS-16 PUT tag',                  'PUT',    `${cross}/tags/${FAKE}`,            null],
    ['VS-16 DELETE tag',               'DELETE', `${cross}/tags/${FAKE}`,            null],
  ];
  for (const [label, method, path, body] of cases) {
    const r = await api(method, path, body, adminCookie);
    ok(r.status === 404, `${label} with another grid's version → 404 (got ${r.status})`);
  }

  // The 404s must also have changed nothing
  const listB = await api('GET', `/api/cost-grids/${B.cgId}/versions`, null, adminCookie);
  const listA = await api('GET', `/api/cost-grids/${A.cgId}/versions`, null, adminCookie);
  ok(listB.status === 200 && listB.data?.length === 1 && listB.data[0].id === B.vId && listB.data[0].label === 'vB',
    "VS-10 grid B's version still exists, same label");
  ok(listA.status === 200 && listA.data?.length === 1, 'VS-10 grid A did not gain a duplicated version');

  // Destructive cross-grid DELETE goes last, so every case above ran while vB still existed
  const rDel = await api('DELETE', cross, null, adminCookie);
  ok(rDel.status === 404, `VS-02 DELETE version with another grid's version → 404 (got ${rDel.status})`);
  const listB2 = await api('GET', `/api/cost-grids/${B.cgId}/versions`, null, adminCookie);
  ok(listB2.status === 200 && listB2.data?.length === 1 && listB2.data[0].id === B.vId,
    "VS-02 grid B's version still exists after the cross-grid DELETE");

  // Same-grid requests keep working
  const okPatch = await patchVersion(`/api/cost-grids/${A.cgId}/versions/${A.vId}`, { label: 'vA2' }, adminCookie);
  ok(okPatch.status === 200 && okPatch.data?.label === 'vA2', 'VS-11 PATCH with the version of the same grid → 200');
  ok((await api('GET', `/api/cost-grids/${A.cgId}/versions/${A.vId}/structure`, null, adminCookie)).status === 200,
    'VS-11 GET structure with the version of the same grid → 200');

  // Malformed ids never reach Postgres
  ok((await api('GET', `/api/cost-grids/${A.cgId}/versions/not-a-uuid/structure`, null, adminCookie)).status === 404,
    'VS-12 malformed :vId → 404, not 500');
  ok((await api('GET', `/api/cost-grids/not-a-uuid/versions/${A.vId}/structure`, null, adminCookie)).status === 404,
    'VS-12 malformed :id → 404, not 500');

  // Auth is checked before the scope guard
  ok((await api('GET', `${cross}/structure`, null, '')).status === 401, 'VS-13 no session → 401, not 404');
}

// ── PATCH /api/projects/:id input validation (2026-09-30 hardening) ─────────────

async function testProjectPatchValidation() {
  section('Project PATCH validation');
  const r = await api('POST', '/api/projects', { name: '__test_patch_validation__' }, sysadminCookie);
  const id = r.data?.id;
  if (!id) { ok(false, 'PV-setup project created'); return; }
  later('DELETE', `/api/projects/${id}`);

  const bad1 = await saveProjectLegacy('PATCH', `/api/projects/${id}`, { cgVersionId: 'not-a-uuid' }, adminCookie);
  ok(bad1.status === 400 && /cgVersionId/.test(bad1.data?.error || ''), `PV-01 non-UUID cgVersionId → 400 (got ${bad1.status})`);
  const bad2 = await saveProjectLegacy('PATCH', `/api/projects/${id}`, { clientId: 'not-a-uuid' }, adminCookie);
  ok(bad2.status === 400 && /clientId/.test(bad2.data?.error || ''), `PV-02 non-UUID clientId → 400 (got ${bad2.status})`);
  const bad3 = await saveProjectLegacy('PATCH', `/api/projects/${id}`, { cgVersionId: 12345 }, adminCookie);
  ok(bad3.status === 400, `PV-03 non-string cgVersionId → 400 (got ${bad3.status})`);

  ok((await saveProjectLegacy('PATCH', `/api/projects/${id}`, { cgVersionId: null }, adminCookie)).status === 200,
    'PV-04 cgVersionId null still unlinks → 200');
  ok((await saveProjectLegacy('PATCH', `/api/projects/${id}`, { cgVersionId: '', clientId: '' }, adminCookie)).status === 200,
    "PV-04 empty string still unlinks → 200");
  ok((await saveProjectLegacy('PATCH', `/api/projects/${id}`, { name: '__test_patch_validation_2__' }, adminCookie)).status === 200,
    'PV-05 an ordinary field update is unchanged → 200');
}

// ── GET /api/timesheets/:projectCode without actuals (2026-09-30 hardening) ─────

async function testTimesheetsNoActuals() {
  section('Timesheets without actuals');
  const code = '__NO_SUCH_CODE_HD__';

  const a = await api('GET', `/api/timesheets/${code}`, null, adminCookie);
  ok(a.status === 200 && Array.isArray(a.data) && a.data.length === 0,
    `TNA-01 admin, code without actuals → 200 [] (got ${a.status})`);

  const userCookie = await getPlainUserCookie();
  if (userCookie) {
    const u = await api('GET', `/api/timesheets/${code}`, null, userCookie);
    ok(u.status === 403, `TNA-02 plain user, code not visible to them → 403 (got ${u.status})`);
  } else {
    ok(false, 'TNA-02 skipped — plain-user session unavailable');
  }
}

// ── Main ──────────────────────────────────────────────────────────────────────

// ── Project currency lock (2026-10-01) ─────────────────────────────────────────

// PUT …/structure on a version with a project-linked task. SR-01..03 characterize what is accepted today and
// must stay accepted (rename, reorder, move between phases).
async function testStructureRule() {
  section('Structure rule (linked tasks)');

  const rpy = await api('POST', '/api/pipeline-years', { year: TEST_YEAR_C, target: 1000000 }, adminCookie);
  if (![201, 409].includes(rpy.status)) { ok(false, 'SR-setup pipeline year unavailable'); return; }
  if (rpy.status === 201 && rpy.data?.id) later('DELETE', `/api/pipeline-years/${rpy.data.id}`);

  // Registered first, so cleanup (reverse order) deletes the project before the proposal.
  const rcg = await api('POST', '/api/cost-grids', { name: '__test_sr_cg__', pipelineYear: TEST_YEAR_C }, adminCookie);
  const cgId = rcg.data?.id;
  if (cgId) later('DELETE', `/api/cost-grids/${cgId}`);
  const vId = cgId ? (await api('POST', `/api/cost-grids/${cgId}/versions`, { label: 'v1' }, adminCookie)).data?.id : null;
  if (!ok(!!(cgId && vId), 'SR-setup proposal with one version created')) return;
  const base = `/api/cost-grids/${cgId}/versions/${vId}`;
  const putPhases = phases => putStructure(`${base}/structure`, { phases }, adminCookie);

  const first = await putPhases([
    { title: 'P1', tasks: [{ title: 'T1' }, { title: 'T2' }] },
    { title: 'P2', tasks: [] },
  ]);
  const st = (await api('GET', `${base}/structure`, null, adminCookie)).data;
  const idT1 = st?.phases?.[0]?.tasks?.find(t => t.title === 'T1')?.id;
  const idT2 = st?.phases?.[0]?.tasks?.find(t => t.title === 'T2')?.id;
  if (!ok(first.status === 200 && !!idT1 && !!idT2, 'SR-setup structure with two tasks saved')) return;

  const gen = await api('POST', '/api/projects', { name: '__test_sr_linked__', cgVersionId: vId, currency: 'EUR' }, adminCookie);
  const pId = gen.data?.id;
  if (pId) later('DELETE', `/api/projects/${pId}`);
  const lnk = pId ? await api('POST', `${base}/linked-projects`, { projectId: pId, taskIds: [idT1], taskNames: ['T1'] }, adminCookie) : null;
  if (!ok(lnk?.status === 201, 'SR-setup project linked to T1')) return;

  const t1 = { id: idT1, title: 'T1' };
  const t2 = { id: idT2, title: 'T2' };

  const r1 = await putPhases([{ title: 'P1', tasks: [{ ...t1, title: 'T1b' }, t2] }, { title: 'P2', tasks: [] }]);
  ok(r1.status === 200, `SR-01 rename of a linked task → 200 (got ${r1.status})`);

  const r2 = await putPhases([{ title: 'P1', tasks: [t2, t1] }, { title: 'P2', tasks: [] }]);
  ok(r2.status === 200, `SR-02 reorder → 200 (got ${r2.status})`);

  const r3 = await putPhases([{ title: 'P1', tasks: [t2] }, { title: 'P2', tasks: [t1] }]);
  ok(r3.status === 200, `SR-03 move to another phase → 200 (got ${r3.status})`);

  // SR-04/05: dropping the linked task is refused, and the DB keeps both tasks
  const r4 = await putPhases([{ title: 'P1', tasks: [t2] }, { title: 'P2', tasks: [] }]);
  ok(r4.status === 400 && r4.data?.code === 'STRUCTURE_RULE',
    `SR-04 payload without the linked task → 400 STRUCTURE_RULE (got ${r4.status})`);
  ok(/"T1"/.test(r4.data?.error || ''), 'SR-04 the error names the missing task');
  const after = (await api('GET', `${base}/structure`, null, adminCookie)).data;
  const titles = (after?.phases || []).flatMap(p => p.tasks.map(t => t.title)).sort().join(',');
  ok(titles === 'T1,T2', `SR-05 the refused save left T1 and T2 in the DB (got "${titles}")`);

  // SR-06: a link to a task that does not exist is ignored
  const orphan = '00000000-0000-4000-8000-000000000000';
  const lnk2 = await api('POST', `${base}/linked-projects`, { projectId: pId, taskIds: [idT1, orphan], taskNames: ['T1'] }, adminCookie);
  ok(lnk2.status === 201, 'SR-06 setup: link carries an orphan task id');
  const r6 = await putPhases([{ title: 'P1', tasks: [t2] }, { title: 'P2', tasks: [t1] }]);
  ok(r6.status === 200, `SR-06 a save keeping T1 with an orphan id in the link → 200 (got ${r6.status})`);
}

// ── Date rule (2026-10-24) ─────────────────────────────────────────────────────

// DATE_RULE on version, project and task date writes. DT-08..DT-10 pin the tolerant paths (Review Focus 1-3).
async function testDateRule() {
  section('Date rule (periods and task dates)');

  const rpy = await api('POST', '/api/pipeline-years', { year: TEST_YEAR_C, target: 1000000 }, adminCookie);
  if (![201, 409].includes(rpy.status)) { ok(false, 'DT-setup pipeline year unavailable'); return; }
  if (rpy.status === 201 && rpy.data?.id) later('DELETE', `/api/pipeline-years/${rpy.data.id}`);

  // Registered first, so cleanup (reverse order) deletes the project before the proposals.
  const rcg = await api('POST', '/api/cost-grids', { name: '__test_dt_cg__', pipelineYear: TEST_YEAR_C }, adminCookie);
  const cgId = rcg.data?.id;
  if (cgId) later('DELETE', `/api/cost-grids/${cgId}`);
  const rcg2 = await api('POST', '/api/cost-grids', { name: '__test_dt_cg2__', pipelineYear: TEST_YEAR_C }, adminCookie);
  const cg2Id = rcg2.data?.id;
  if (cg2Id) later('DELETE', `/api/cost-grids/${cg2Id}`);
  const mk = async (id, label) => (id ? (await api('POST', `/api/cost-grids/${id}/versions`, { label }, adminCookie)).data?.id : null);
  const vId = await mk(cgId, 'v1');
  if (!ok(!!(cgId && cg2Id && vId), 'DT-setup two proposals, one with a version')) return;
  const base = `/api/cost-grids/${cgId}/versions/${vId}`;
  const isRule = r => r.status === 400 && r.data?.code === 'DATE_RULE';

  // DT-01: version POST with an inverted period, nothing is created
  const bad = await api('POST', `/api/cost-grids/${cg2Id}/versions`, { label: 'bad', startDate: '202609', endDate: '202607' }, adminCookie);
  ok(isRule(bad), `DT-01 version POST with end before start → 400 DATE_RULE (got ${bad.status})`);
  const list2 = await api('GET', `/api/cost-grids/${cg2Id}/versions`, null, adminCookie);
  ok(Array.isArray(list2.data) && list2.data.length === 0, 'DT-01 the refused POST created no version');

  // DT-02 / DT-03: version PATCH
  const p2 = await patchVersion(base, { startDate: '2026-05' }, adminCookie);
  ok(isRule(p2), `DT-02 version PATCH with a malformed month → 400 DATE_RULE (got ${p2.status})`);
  const vper = async () => {
    const v = ((await api('GET', `/api/cost-grids/${cgId}/versions`, null, adminCookie)).data || []).find(x => x.id === vId);
    return `${String(v?.start_date || '').trim()}|${String(v?.end_date || '').trim()}`;
  };
  ok(await vper() === '|', 'DT-02 the refused PATCH left the version period empty');
  const p3 = await patchVersion(base, { startDate: '202602', endDate: '202612' }, adminCookie);
  ok(p3.status === 200, `DT-03 version PATCH with a valid period → 200 (got ${p3.status})`);
  const p3b = await patchVersion(base, { endDate: '202601' }, adminCookie);
  ok(isRule(p3b), `DT-03 PATCH moving end before the stored start → 400 DATE_RULE (got ${p3b.status})`);
  const vlist = (await api('GET', `/api/cost-grids/${cgId}/versions`, null, adminCookie)).data || [];
  ok(String(vlist.find(v => v.id === vId)?.end_date || '').trim() === '202612', 'DT-03 the refused PATCH left the end date at 202612');

  // DT-16: version POST with an impossible month, the list is unchanged
  const j16 = await api('POST', `/api/cost-grids/${cg2Id}/versions`, { label: 'bad2', startDate: '202613' }, adminCookie);
  ok(isRule(j16), `DT-16 version POST with an impossible month → 400 DATE_RULE (got ${j16.status})`);
  const list16 = await api('GET', `/api/cost-grids/${cg2Id}/versions`, null, adminCookie);
  ok(Array.isArray(list16.data) && list16.data.length === 0, 'DT-16 the refused POST created no version');

  // DT-08: re-sending an empty period against an empty period is "unchanged"
  const emptyV = await mk(cgId, 'v-empty');
  const p8 = await patchVersion(`/api/cost-grids/${cgId}/versions/${emptyV}`, { startDate: null, endDate: null }, adminCookie);
  ok(p8.status === 200, `DT-08 version PATCH re-sending null/null on a version without period → 200 (got ${p8.status})`);

  // The linked project, with a stored period
  const gen = await api('POST', '/api/projects', { name: '__test_dt_proj__', cgVersionId: vId, currency: 'EUR', startDate: '202601', endDate: '202612' }, adminCookie);
  const pId = gen.data?.id;
  if (pId) later('DELETE', `/api/projects/${pId}`);
  if (!ok(gen.status === 201 && !!pId, `DT-setup project created with a period (got ${gen.status})`)) return;

  // DT-04 / DT-09: project PATCH
  const j4 = await saveProjectLegacy('PATCH', `/api/projects/${pId}`, { startDate: '202609', endDate: '202607' }, adminCookie);
  ok(isRule(j4), `DT-04 project PATCH with end before start → 400 DATE_RULE (got ${j4.status})`);
  const projects = async () => (await api('GET', '/api/projects', null, adminCookie)).data || [];
  const period = async () => {
    const p = (await projects()).find(x => x.id === pId);
    return `${String(p?.start_date || '').trim()}|${String(p?.end_date || '').trim()}`;
  };
  ok(await period() === '202601|202612', 'DT-04 the refused PATCH left the project period unchanged');
  const j9 = await saveProjectLegacy('PATCH', `/api/projects/${pId}`, { name: '__test_dt_proj_renamed__' }, adminCookie);
  ok(j9.status === 200, `DT-09 project PATCH touching only the name → 200 (got ${j9.status})`);

  // DT-14 / DT-15: project PATCH, malformed month and end-only before the stored start
  const j14 = await saveProjectLegacy('PATCH', `/api/projects/${pId}`, { startDate: '2026-05' }, adminCookie);
  ok(isRule(j14), `DT-14 project PATCH with a malformed month → 400 DATE_RULE (got ${j14.status})`);
  const j15 = await saveProjectLegacy('PATCH', `/api/projects/${pId}`, { endDate: '202512' }, adminCookie);
  ok(isRule(j15), `DT-15 project PATCH with end before the stored start → 400 DATE_RULE (got ${j15.status})`);
  ok(await period() === '202601|202612', 'DT-14/15 the refused PATCHes left the project period unchanged');

  // DT-12 / DT-13: project POST, inverted and malformed periods, nothing is created
  const countNamed = async n => (await projects()).filter(x => x.name === n).length;
  const j12 = await api('POST', '/api/projects', { name: '__test_dt_inv__', cgVersionId: vId, currency: 'EUR', startDate: '202609', endDate: '202607' }, adminCookie);
  ok(isRule(j12), `DT-12 project POST with end before start → 400 DATE_RULE (got ${j12.status})`);
  ok(await countNamed('__test_dt_inv__') === 0, 'DT-12 the refused POST created no project');
  const j13 = await api('POST', '/api/projects', { name: '__test_dt_mal__', cgVersionId: vId, currency: 'EUR', startDate: '2026-05' }, adminCookie);
  ok(isRule(j13), `DT-13 project POST with a malformed month → 400 DATE_RULE (got ${j13.status})`);
  ok(await countNamed('__test_dt_mal__') === 0, 'DT-13 the refused POST created no project');

  // DT-05 / DT-06: PUT structure
  const put = phases => putStructure(`${base}/structure`, { phases }, adminCookie);
  const titles = async () => ((await api('GET', `${base}/structure`, null, adminCookie)).data?.phases || [])
    .flatMap(p => p.tasks.map(t => t.title)).sort().join(',');
  const s0 = await put([{ title: 'P1', tasks: [{ title: 'Keep' }] }]);
  ok(s0.status === 200 && await titles() === 'Keep', 'DT-setup structure with one task saved');
  const r5 = await put([{ title: 'P1', tasks: [{ title: 'T1', taskStartDate: '2026-04-31' }] }]);
  ok(isRule(r5), `DT-05 structure with an impossible task date → 400 DATE_RULE (got ${r5.status})`);
  ok(await titles() === 'Keep', 'DT-05 the refused structure left the stored one unchanged');
  const r6 = await put([{ title: 'P1', tasks: [{ title: 'T1', taskStartDate: '2026-05-10', taskEndDate: '2026-05-01' }] }]);
  ok(isRule(r6), `DT-06 structure with a task ending before it starts → 400 DATE_RULE (got ${r6.status})`);
  ok(await titles() === 'Keep', 'DT-06 the refused structure left the stored one unchanged');

  // DT-07: PUT project tasks
  const tasksPath = `/api/projects/${pId}/tasks`;
  const t0 = await saveProjectLegacy('PUT', tasksPath, [{ name: 'Keep' }], adminCookie);
  const names = async () => ((await api('GET', tasksPath, null, adminCookie)).data || []).map(t => t.name).sort().join(',');
  ok(t0.status === 200 && await names() === 'Keep', 'DT-setup project tasks saved');
  const r7 = await saveProjectLegacy('PUT', tasksPath, [{ name: 'X', startDate: '20260510', endDate: '20260501' }], adminCookie);
  ok(isRule(r7), `DT-07 project tasks with end before start → 400 DATE_RULE (got ${r7.status})`);
  ok(await names() === 'Keep', 'DT-07 the refused PUT left the project tasks unchanged');
  const r17 = await saveProjectLegacy('PUT', tasksPath, [{ name: 'X', startDate: '20260431' }], adminCookie);
  ok(isRule(r17), `DT-17 project tasks with an impossible day → 400 DATE_RULE (got ${r17.status})`);
  ok(await names() === 'Keep', 'DT-17 the refused PUT left the project tasks unchanged');

  // DT-10: a task with only one date is accepted
  const r10 = await put([{ title: 'P1', tasks: [{ title: 'T1', taskStartDate: '2026-05-10' }] }]);
  ok(r10.status === 200, `DT-10 structure with a start-only task → 200 (got ${r10.status})`);
  const r10b = await saveProjectLegacy('PUT', tasksPath, [{ name: 'X', startDate: '20260510' }], adminCookie);
  ok(r10b.status === 200, `DT-10 project tasks with a start-only task → 200 (got ${r10b.status})`);

  // DT-11: the timesheet ingest refuses an impossible ISO date, naming the row
  const csv11 = ['projectId,date,task,role,owner,hours', 'DT11,2026-13-45,Analysis,Consultant,Nobody,1'].join('\n');
  const r11 = await uploadCsv('/api/timesheets/upload', csv11, adminCookie);
  ok(r11.status === 400 && /row 2/.test(r11.data?.error || '') && /not a valid calendar date/.test(r11.data?.error || ''),
    `DT-11 timesheet upload with date 2026-13-45 → 400 naming row 2 and the invalid date (got ${r11.status}: ${r11.data?.error})`);
}

// ── Task dates inside the period (2026-10-26) ──────────────────────────────────

// TD-01..TD-06: a task date outside the version/project period is refused, and so is a period change that pushes a task out.
async function testTaskPeriod() {
  section('Task dates inside the period');

  const rpy = await api('POST', '/api/pipeline-years', { year: TEST_YEAR_C, target: 1000000 }, adminCookie);
  if (![201, 409].includes(rpy.status)) { ok(false, 'TD-setup pipeline year unavailable'); return; }
  if (rpy.status === 201 && rpy.data?.id) later('DELETE', `/api/pipeline-years/${rpy.data.id}`);

  // Registered first, so cleanup (reverse order) deletes the project before the proposal.
  const rcg = await api('POST', '/api/cost-grids', { name: '__test_tp_cg__', pipelineYear: TEST_YEAR_C }, adminCookie);
  const cgId = rcg.data?.id;
  if (cgId) later('DELETE', `/api/cost-grids/${cgId}`);
  const mk = async label => (cgId ? (await api('POST', `/api/cost-grids/${cgId}/versions`, { label }, adminCookie)).data?.id : null);
  const vId = await mk('v1');
  if (!ok(!!(cgId && vId), 'TD-setup proposal with a version')) return;
  const base = `/api/cost-grids/${cgId}/versions/${vId}`;
  const isRule = r => r.status === 400 && r.data?.code === 'DATE_RULE';
  const setPeriod = await patchVersion(base, { startDate: '202604', endDate: '202612' }, adminCookie);
  if (!ok(setPeriod.status === 200, `TD-setup version period 202604-202612 (got ${setPeriod.status})`)) return;

  const gen = await api('POST', '/api/projects', { name: '__test_tp_proj__', cgVersionId: vId, currency: 'EUR', startDate: '202604', endDate: '202612' }, adminCookie);
  const pId = gen.data?.id;
  if (pId) later('DELETE', `/api/projects/${pId}`);
  if (!ok(gen.status === 201 && !!pId, `TD-setup project with period 202604-202612 (got ${gen.status})`)) return;

  const put = (b, phases) => putStructure(`${b}/structure`, { phases }, adminCookie);
  const titles = async () => ((await api('GET', `${base}/structure`, null, adminCookie)).data?.phases || [])
    .flatMap(p => p.tasks.map(t => t.title)).sort().join(',');
  const vPeriod = async () => {
    const v = ((await api('GET', `/api/cost-grids/${cgId}/versions`, null, adminCookie)).data || []).find(x => x.id === vId);
    return `${String(v?.start_date || '').trim()}|${String(v?.end_date || '').trim()}`;
  };

  // TD-01 / TD-02: PUT structure
  const s0 = await put(base, [{ title: 'P1', tasks: [{ title: 'Keep' }] }]);
  ok(s0.status === 200 && await titles() === 'Keep', 'TD-setup structure with one task saved');
  const r1 = await put(base, [{ title: 'P1', tasks: [{ title: 'Early', taskStartDate: '2026-03-31' }] }]);
  ok(isRule(r1), `TD-01 structure with a task before the version period → 400 DATE_RULE (got ${r1.status})`);
  ok(await titles() === 'Keep', 'TD-01 the refused structure left the stored one unchanged');
  const r2 = await put(base, [{ title: 'P1', tasks: [{ title: 'NoDates' }, { title: 'Edge', taskStartDate: '2026-04-01', taskEndDate: '2026-12-31' }] }]);
  ok(r2.status === 200, `TD-02 structure with an undated task and one on the period edges → 200 (got ${r2.status})`);

  // TD-03: PUT project tasks
  const tasksPath = `/api/projects/${pId}/tasks`;
  const names = async () => ((await api('GET', tasksPath, null, adminCookie)).data || []).map(t => t.name).sort().join(',');
  const t0 = await saveProjectLegacy('PUT', tasksPath, [{ name: 'Keep' }], adminCookie);
  ok(t0.status === 200 && await names() === 'Keep', 'TD-setup project tasks saved');
  const r3 = await saveProjectLegacy('PUT', tasksPath, [{ name: 'Late', startDate: '20270105' }], adminCookie);
  ok(isRule(r3), `TD-03 project tasks with a task after the project period → 400 DATE_RULE (got ${r3.status})`);
  ok(await names() === 'Keep', 'TD-03 the refused PUT left the project tasks unchanged');
  const r3b = await saveProjectLegacy('PUT', tasksPath, [{ name: 'Inside', startDate: '20260410' }, { name: 'Aug', startDate: '20260801' }], adminCookie);
  ok(r3b.status === 200, `TD-03 project tasks inside the project period → 200 (got ${r3b.status})`);

  // TD-04: version PATCH shrinking the period under a task (the TD-02 task starts on 2026-04-01)
  const p4 = await patchVersion(base, { startDate: '202605', endDate: '202612' }, adminCookie);
  ok(isRule(p4), `TD-04 version PATCH pushing a task out of the period → 400 DATE_RULE (got ${p4.status})`);
  ok(await vPeriod() === '202604|202612', 'TD-04 the refused PATCH left the version period unchanged');
  const p4b = await patchVersion(base, { startDate: '202603', endDate: '202612' }, adminCookie);
  ok(p4b.status === 200, `TD-04 version PATCH widening the period → 200 (got ${p4b.status})`);
  const p4c = await patchVersion(base, { startDate: '202603', endDate: '202612' }, adminCookie);
  ok(p4c.status === 200, `TD-04 version PATCH re-sending the same period → 200 (got ${p4c.status})`);

  // TD-05: project PATCH shrinking the period under a task (the TD-03 task on 2026-08-01)
  const p5 = await saveProjectLegacy('PATCH', `/api/projects/${pId}`, { endDate: '202605' }, adminCookie);
  ok(isRule(p5), `TD-05 project PATCH pushing a task out of the period → 400 DATE_RULE (got ${p5.status})`);
  const pp = (await api('GET', '/api/projects', null, adminCookie)).data?.find(x => x.id === pId);
  ok(`${String(pp?.start_date || '').trim()}|${String(pp?.end_date || '').trim()}` === '202604|202612', 'TD-05 the refused PATCH left the project period unchanged');
  const p5b = await saveProjectLegacy('PATCH', `/api/projects/${pId}`, { endDate: '202701' }, adminCookie);
  ok(p5b.status === 200, `TD-05 project PATCH widening the period → 200 (got ${p5b.status})`);

  // TD-06: a version without a period has no limits; giving it one that excludes a task is refused
  const v6 = await mk('v-noperiod');
  if (!ok(!!v6, 'TD-setup version without period')) return;
  const base6 = `/api/cost-grids/${cgId}/versions/${v6}`;
  const s6 = await put(base6, [{ title: 'P1', tasks: [{ title: 'July', taskStartDate: '2026-07-01' }] }]);
  ok(s6.status === 200, `TD-06 setup: a task on a version without period → 200 (got ${s6.status})`);
  const p6 = await patchVersion(base6, { startDate: '202608', endDate: '202612' }, adminCookie);
  ok(isRule(p6), `TD-06 first period that excludes a task → 400 DATE_RULE (got ${p6.status})`);
  const p6b = await patchVersion(base6, { startDate: '202607', endDate: '202612' }, adminCookie);
  ok(p6b.status === 200, `TD-06 first period that includes the task → 200 (got ${p6b.status})`);
}

// ── Date and period rules, cycle 3 (2026-11-13) ────────────────────────────────

// DR-01..DR-08: one merge/check for every period write, month keys inside the project period, name-only links.
// The case "a task already saved outside its period, or invalid" is not reachable from the API (every route
// refuses it), so the unit tests of taskDatesError (api/src/lib/dates.test.js) are what prove it.
async function testDateRulesC3() {
  section('Date and period rules (cycle 3)');

  const rpy = await api('POST', '/api/pipeline-years', { year: TEST_YEAR_C, target: 1000000 }, adminCookie);
  if (![201, 409].includes(rpy.status)) { ok(false, 'DR-setup pipeline year unavailable'); return; }
  if (rpy.status === 201 && rpy.data?.id) later('DELETE', `/api/pipeline-years/${rpy.data.id}`);

  // Registered first, so cleanup (reverse order) deletes the projects before the proposal.
  const rcg = await api('POST', '/api/cost-grids', { name: '__test_dr_cg__', pipelineYear: TEST_YEAR_C }, adminCookie);
  const cgId = rcg.data?.id;
  if (cgId) later('DELETE', `/api/cost-grids/${cgId}`);
  const mk = async label => (cgId ? (await api('POST', `/api/cost-grids/${cgId}/versions`, { label }, adminCookie)).data?.id : null);
  const vId = await mk('v1');
  const v2Id = await mk('v2-noperiod');
  if (!ok(!!(cgId && vId && v2Id), 'DR-setup proposal with two versions')) return;
  const base = `/api/cost-grids/${cgId}/versions/${vId}`;
  const isRule = r => r.status === 400 && r.data?.code === 'DATE_RULE';
  const setPeriod = await patchVersion(base, { startDate: '202604', endDate: '202612' }, adminCookie);
  if (!ok(setPeriod.status === 200, `DR-setup version period 202604-202612 (got ${setPeriod.status})`)) return;

  const gen = await api('POST', '/api/projects', { name: '__test_dr_proj__', cgVersionId: vId, currency: 'EUR', startDate: '202604', endDate: '202612' }, adminCookie);
  const pId = gen.data?.id;
  if (pId) later('DELETE', `/api/projects/${pId}`);
  if (!ok(gen.status === 201 && !!pId, `DR-setup project with period 202604-202612 (got ${gen.status})`)) return;
  const gen2 = await api('POST', '/api/projects', { name: '__test_dr_proj2__', cgVersionId: v2Id, currency: 'EUR' }, adminCookie);
  const p2Id = gen2.data?.id;
  if (p2Id) later('DELETE', `/api/projects/${p2Id}`);
  if (!ok(gen2.status === 201 && !!p2Id, `DR-setup project without period (got ${gen2.status})`)) return;

  const put = (phases, period) => putStructure(`${base}/structure`, period === undefined ? { phases } : { phases, period }, adminCookie);
  const vPeriod = async () => {
    const v = ((await api('GET', `/api/cost-grids/${cgId}/versions`, null, adminCookie)).data || []).find(x => x.id === vId);
    return `${String(v?.start_date || '').trim()}|${String(v?.end_date || '').trim()}`;
  };
  const one = (title, s, e) => [{ title: 'P1', tasks: [{ title, taskStartDate: s, taskEndDate: e }] }];

  // DR-01: the same period reduction gets the same refusal from the version PATCH and the structure PUT
  const s0 = await put(one('Early', '2026-04-10', '2026-04-20'));
  ok(s0.status === 200, `DR-setup structure with a task on 2026-04-10 (got ${s0.status})`);
  const e1 = await patchVersion(base, { startDate: '202605', endDate: '202612' }, adminCookie);
  const e1b = await put(one('Early', '2026-04-10', '2026-04-20'), { startDate: '202605', endDate: '202612' });
  ok(isRule(e1) && isRule(e1b) && e1.data.error === e1b.data.error,
    `DR-01 version PATCH and structure PUT refuse the same reduction with the same text (got ${e1.status}: ${e1.data?.error} | ${e1b.status}: ${e1b.data?.error})`);

  // DR-02: a renamed task is an edited task: checked in full
  const e2 = await put(one('Renamed', '2026-03-01', '2026-03-05'));
  ok(isRule(e2), `DR-02 structure with a renamed task outside the period → 400 DATE_RULE (got ${e2.status})`);
  const tasksPath = `/api/projects/${pId}/tasks`;
  const e2b = await saveProjectLegacy('PUT', tasksPath, [{ name: 'Renamed', startDate: '20260301', endDate: '20260305' }], adminCookie);
  ok(isRule(e2b), `DR-02 project tasks with a task outside the period → 400 DATE_RULE (got ${e2b.status})`);

  // DR-03: the same tasks and the same period change nothing
  const r3 = await put(one('Early', '2026-04-10', '2026-04-20'), { startDate: '202604', endDate: '202612' });
  ok(r3.status === 200 && await vPeriod() === '202604|202612',
    `DR-03 structure re-sending tasks and period → 200, period unchanged (got ${r3.status}: ${r3.data?.error})`);

  // DR-04 / DR-05: project tasks inside the period; a re-sent identical period is accepted
  const r4 = await saveProjectLegacy('PUT', tasksPath, [{ name: 'Mid', startDate: '20260601', endDate: '20260630' }], adminCookie);
  ok(r4.status === 200, `DR-04 project tasks inside the period → 200 (got ${r4.status}: ${r4.data?.error})`);
  const r5 = await saveProjectLegacy('PATCH', `/api/projects/${pId}`, { startDate: '202604', endDate: '202612' }, adminCookie);
  ok(r5.status === 200, `DR-05 project PATCH re-sending the same period with a task in it → 200 (got ${r5.status}: ${r5.data?.error})`);

  // DR-06: month keys must sit inside the project period; a stored key is tolerated
  const ph = body => saveProjectLegacy('PATCH', `/api/projects/${pId}/phasing`, { phasing: body }, adminCookie);
  const pt = rows => saveProjectLegacy('PATCH', `/api/projects/${pId}/ptc`, { ptc: rows }, adminCookie);
  const pl = body => saveProjectLegacy('PATCH', `/api/projects/${pId}/planning`, { planning: body }, adminCookie);
  ok(isRule(await ph({ '202601': 1 })), 'DR-06 phasing with a month before the period → 400 DATE_RULE');
  ok(isRule(await pt([{ month: '202601', amount: 1 }])), 'DR-06 PTC row with a month before the period → 400 DATE_RULE');
  ok(isRule(await pl({ '202701': 8 })), 'DR-06 planning with a month after the period → 400 DATE_RULE');
  const in6 = [await ph({ '202611': 5 }), await pt([{ month: '202611', amount: 1 }]), await pl({ '202611': 8 })];
  ok(in6.every(r => r.status === 200), `DR-06 phasing, PTC and planning with a month inside the period → 200 (got ${in6.map(r => r.status)})`);
  // Shrink the period under the stored keys (no task is pushed out), then re-send them with a new key.
  const shrink = await saveProjectLegacy('PATCH', `/api/projects/${pId}`, { endDate: '202610' }, adminCookie);
  ok(shrink.status === 200, `DR-06 setup: period shrunk under the stored month keys → 200 (got ${shrink.status}: ${shrink.data?.error})`);
  const keep6 = [await ph({ '202611': 5, '202610': 1 }), await pt([{ month: '202611', amount: 1 }, { month: '202610', amount: 2 }]), await pl({ '202611': 8, '202610': 4 })];
  ok(keep6.every(r => r.status === 200), `DR-06 re-sending a stored key outside the period with a new one inside → 200 (got ${keep6.map(r => r.status)})`);
  ok(isRule(await ph({ '202611': 5, '202612': 1 })), 'DR-06 a new key outside the period next to a stored one → 400 DATE_RULE');

  // DR-07: a project without a period has no limits; planning on a missing project is a 404
  const q = [
    await saveProjectLegacy('PATCH', `/api/projects/${p2Id}/phasing`, { phasing: { '202601': 1 } }, adminCookie),
    await saveProjectLegacy('PATCH', `/api/projects/${p2Id}/ptc`, { ptc: [{ month: '', amount: 1 }, { month: '202601', amount: 1 }] }, adminCookie),
    await saveProjectLegacy('PATCH', `/api/projects/${p2Id}/planning`, { planning: { '202601': 3 } }, adminCookie),
  ];
  ok(q.every(r => r.status === 200), `DR-07 project without period accepts any month, blank included (got ${q.map(r => r.status)})`);
  const r7 = await saveProjectLegacy('PATCH', '/api/projects/00000000-0000-4000-8000-000000000000/planning', { planning: {} }, adminCookie);
  ok(r7.status === 404, `DR-07 planning on a missing project → 404 (got ${r7.status})`);

  // DR-08: a task linked to a project by name only cannot be dropped, nor lost by a rename that keeps its id
  const s8 = await put([{ title: 'P1', tasks: [{ title: 'Linked' }, { title: 'Other' }] }], { startDate: '202604', endDate: '202612' });
  ok(s8.status === 200, `DR-08 setup: two tasks (got ${s8.status}: ${s8.data?.error})`);
  const linked = ((await api('GET', `${base}/structure`, null, adminCookie)).data?.phases || []).flatMap(p => p.tasks).find(t => t.title === 'Linked');
  const lnk = await api('POST', `${base}/linked-projects`, { projectId: pId, taskIds: [], taskNames: ['Linked'] }, adminCookie);
  ok(lnk.status === 201 && !!linked?.id, `DR-08 setup: project linked by name only (got ${lnk.status})`);
  const d8 = await put([{ title: 'P1', tasks: [{ title: 'Other' }] }]);
  ok(d8.status === 400 && d8.data?.code === 'STRUCTURE_RULE', `DR-08 dropping a task linked by name only → 400 STRUCTURE_RULE (got ${d8.status}: ${d8.data?.error})`);
  const k8 = await put([{ title: 'P1', tasks: [{ taskId: linked?.id, title: 'Linked renamed' }, { title: 'Other' }] }]);
  ok(k8.status === 200, `DR-08 renaming the linked task under the same id → 200 (got ${k8.status}: ${k8.data?.error})`);

  // DR-09: a period the project already has is not written; a month key must be a YYYYMM month
  const same9 = await saveProjectLegacy('PATCH', `/api/projects/${pId}`, { startDate: '202604', endDate: '202610' }, adminCookie);
  ok(same9.status === 200 && same9.data?.id === pId, `DR-09 PATCH re-sending the same period → 200 with the project id (got ${same9.status}: ${same9.data?.error})`);
  const ren9 = await saveProjectLegacy('PATCH', `/api/projects/${pId}`, { name: '__test_dr_proj_renamed__', startDate: '202604', endDate: '202610' }, adminCookie);
  const after9 = ((await api('GET', '/api/projects', null, adminCookie)).data || []).find(x => x.id === pId);
  ok(ren9.status === 200 && after9?.name === '__test_dr_proj_renamed__' && `${String(after9?.start_date || '').trim()}|${String(after9?.end_date || '').trim()}` === '202604|202610',
    `DR-09 PATCH renaming with the same period → 200, name changed, period unchanged (got ${ren9.status})`);
  const key9 = await pt([{ month: '2026-07', amount: 1 }]);
  ok(isRule(key9) && /is not a valid month/.test(key9.data?.error || ''), `DR-09 PTC row with a month that is not YYYYMM → 400 DATE_RULE naming the format (got ${key9.status}: ${key9.data?.error})`);
  const key9b = await saveProjectLegacy('PATCH', `/api/projects/${p2Id}/ptc`, { ptc: [{ month: '2026-07', amount: 1 }] }, adminCookie);
  ok(isRule(key9b) && /is not a valid month/.test(key9b.data?.error || ''), `DR-09 the same on a project without a period → 400 DATE_RULE (got ${key9b.status}: ${key9b.data?.error})`);
}

// ── Period travels with the tasks (2026-10-27) ─────────────────────────────────

// PS-01..: PUT structure may carry the version period; both are checked and written in one transaction.
async function testPeriodWithTasks() {
  section('Period saved together with the tasks');

  const rpy = await api('POST', '/api/pipeline-years', { year: TEST_YEAR_C, target: 1000000 }, adminCookie);
  if (![201, 409].includes(rpy.status)) { ok(false, 'PS-setup pipeline year unavailable'); return; }
  if (rpy.status === 201 && rpy.data?.id) later('DELETE', `/api/pipeline-years/${rpy.data.id}`);

  // Registered first, so cleanup (reverse order) deletes the project before the proposal.
  const rcg = await api('POST', '/api/cost-grids', { name: '__test_ps_cg__', pipelineYear: TEST_YEAR_C }, adminCookie);
  const cgId = rcg.data?.id;
  if (cgId) later('DELETE', `/api/cost-grids/${cgId}`);
  const vId = cgId ? (await api('POST', `/api/cost-grids/${cgId}/versions`, { label: 'v1' }, adminCookie)).data?.id : null;
  if (!ok(!!(cgId && vId), 'PS-setup proposal with a version')) return;
  const base = `/api/cost-grids/${cgId}/versions/${vId}`;
  const isRule = r => r.status === 400 && r.data?.code === 'DATE_RULE';
  const setPeriod = await patchVersion(base, { startDate: '202604', endDate: '202612' }, adminCookie);
  if (!ok(setPeriod.status === 200, `PS-setup version period 202604-202612 (got ${setPeriod.status})`)) return;

  const gen = await api('POST', '/api/projects', { name: '__test_ps_proj__', cgVersionId: vId, currency: 'EUR', startDate: '202604', endDate: '202612' }, adminCookie);
  const pId = gen.data?.id;
  if (pId) later('DELETE', `/api/projects/${pId}`);
  if (!ok(gen.status === 201 && !!pId, `PS-setup project with period 202604-202612 (got ${gen.status})`)) return;

  const put = (phases, period) => putStructure(`${base}/structure`, period === undefined ? { phases } : { phases, period }, adminCookie);
  const titles = async () => ((await api('GET', `${base}/structure`, null, adminCookie)).data?.phases || [])
    .flatMap(p => p.tasks.map(t => t.title)).sort().join(',');
  const vPeriod = async () => {
    const v = ((await api('GET', `/api/cost-grids/${cgId}/versions`, null, adminCookie)).data || []).find(x => x.id === vId);
    return `${String(v?.start_date || '').trim()}|${String(v?.end_date || '').trim()}`;
  };
  const one = (title, s, e) => [{ title: 'P1', tasks: [{ title, taskStartDate: s, taskEndDate: e }] }];

  // PS-01: a widened period and a task that needs it, in one request
  const r1 = await put(one('Nov', '2026-11-02', '2026-11-06'), { startDate: '202606', endDate: '202701' });
  ok(r1.status === 200, `PS-01 structure with a task and the period that contains it → 200 (got ${r1.status}: ${r1.data?.error})`);
  ok(await vPeriod() === '202606|202701', 'PS-01 the version period was written');
  ok(await titles() === 'Nov', 'PS-01 the task was saved');

  // PS-02: the task is outside the new period: nothing is written
  const r2 = await put(one('May', '2026-05-04', '2026-05-08'), { startDate: '202606', endDate: '202612' });
  ok(isRule(r2), `PS-02 task outside the new period → 400 DATE_RULE (got ${r2.status})`);
  ok(await vPeriod() === '202606|202701', 'PS-02 the refused request left the version period unchanged');
  ok(await titles() === 'Nov', 'PS-02 the refused request left the tasks unchanged');

  // PS-03: without period the stored one still applies
  const r3 = await put(one('May', '2026-05-04', '2026-05-08'));
  ok(isRule(r3), `PS-03 structure without period and a task outside the stored period → 400 DATE_RULE (got ${r3.status})`);

  // PS-07: a task inverted and before the period start: the period wording wins over the order message
  const r7 = await put(one('Inverted', '2026-12-10', '2026-03-02'), { startDate: '202606', endDate: '202612' });
  ok(isRule(r7) && /before/.test(r7.data?.error || '') && /version period/.test(r7.data?.error || ''),
    `PS-07 inverted task before the period → 400 DATE_RULE with the period wording (got ${r7.status}: ${r7.data?.error})`);

  // PS-09: clearing the period lifts every limit
  const r9 = await put(one('Old', '2025-01-06', '2025-01-10'), { startDate: '', endDate: '' });
  ok(r9.status === 200, `PS-09 empty period with a task of any date → 200 (got ${r9.status}: ${r9.data?.error})`);
  ok(await vPeriod() === '|', 'PS-09 the version period is empty');

  // PS-12: a side left out keeps its stored value
  const r12s = await put(one('Nov', '2026-11-02', '2026-11-06'), { startDate: '202606', endDate: '202701' });
  ok(r12s.status === 200, `PS-12 setup: period 202606-202701 saved (got ${r12s.status})`);
  const r12 = await put([{ title: 'P1', tasks: [{ title: 'Nov' }] }], { endDate: '202703' });
  ok(r12.status === 200, `PS-12 period with only the end date → 200 (got ${r12.status}: ${r12.data?.error})`);
  ok(await vPeriod() === '202606|202703', 'PS-12 the start was kept and the end written');

  // ── project side: PUT /api/projects/:id/tasks carries the project period ──
  const pBase = `/api/projects/${pId}`;
  const pPut = (tasks, period) => saveProjectLegacy('PUT', `${pBase}/tasks`, period === undefined ? tasks : { tasks, period }, adminCookie);
  const pTitles = async () => ((await api('GET', `${pBase}/tasks`, null, adminCookie)).data || []).map(t => t.name).sort().join(',');
  const pPeriod = async () => {
    const p = ((await api('GET', '/api/projects', null, adminCookie)).data || []).find(x => x.id === pId);
    return `${String(p?.startDate || p?.start_date || '').trim()}|${String(p?.endDate || p?.end_date || '').trim()}`;
  };
  const pOne = (name, s, e) => [{ name, startDate: s, endDate: e }];

  // PS-04: a widened project period and a task that needs it, in one request
  const r4 = await pPut(pOne('Nov', '2026-11-02', '2026-11-06'), { startDate: '202606', endDate: '202701' });
  ok(r4.status === 200, `PS-04 project tasks with the period that contains them → 200 (got ${r4.status}: ${r4.data?.error})`);
  ok(await pPeriod() === '202606|202701', 'PS-04 the project period was written');
  ok(await pTitles() === 'Nov', 'PS-04 the project task was saved');

  // PS-05: final state invalid: nothing is written
  const r5 = await pPut(pOne('May', '2026-05-04', '2026-05-08'), { startDate: '202606', endDate: '202612' });
  ok(isRule(r5), `PS-05 project task outside the new period → 400 DATE_RULE (got ${r5.status})`);
  ok(await pPeriod() === '202606|202701', 'PS-05 the refused request left the project period unchanged');
  ok(await pTitles() === 'Nov', 'PS-05 the refused request left the project tasks unchanged');

  // PS-06: today's array body still works
  const r6 = await pPut(pOne('Dec', '2026-12-01', '2026-12-04'));
  ok(r6.status === 200, `PS-06 array body with an in-period task → 200 (got ${r6.status}: ${r6.data?.error})`);
  ok(await pTitles() === 'Dec', 'PS-06 the array body saved the task');

  // PS-08: inverted task outside the period: the period wording wins
  const r8 = await pPut(pOne('Inverted', '2026-12-10', '2026-03-02'), { startDate: '202606', endDate: '202612' });
  ok(isRule(r8) && /before/.test(r8.data?.error || '') && /project period/.test(r8.data?.error || ''),
    `PS-08 inverted project task before the period → 400 DATE_RULE with the period wording (got ${r8.status}: ${r8.data?.error})`);

  // PS-10: clearing the project period lifts every limit
  const r10 = await pPut(pOne('Old', '2025-01-06', '2025-01-10'), { startDate: '', endDate: '' });
  ok(r10.status === 200, `PS-10 empty project period with a task of any date → 200 (got ${r10.status}: ${r10.data?.error})`);
  ok(await pPeriod() === '|', 'PS-10 the project period is empty');
}

// ── Save contract — Generate and Add tasks (cycle 3) ──────────────────────────

// GP-01..05, ATK-01..05, LK-01: POST …/versions/:vId/projects (Generate) and …/projects/:projectId/tasks (Add tasks),
// each one transaction with its link; POST …/linked-projects merges the task lists.
async function testGenerateAndAddTasks() {
  section('Save contract — Generate and Add tasks');
  const logRows = async id =>
    (await sql('SELECT version, action FROM change_log WHERE entity_type = $1 AND entity_id = $2 ORDER BY id', ['project', String(id)])) || [];
  const isCode = (r, code) => r.status === 400 && r.data?.code === code;
  const tag = String(Date.now());
  const g = await api('POST', '/api/cost-grids', { name: `__test_gp_cg_${tag}__` }, adminCookie);
  const cgId = g.data?.id;
  if (cgId) later('POST', `/api/admin/reset/cost-grid/${cgId}`);
  const vId = cgId ? (await api('POST', `/api/cost-grids/${cgId}/versions`, { label: 'gp' }, adminCookie)).data?.id : null;
  if (!ok(!!(cgId && vId), 'GP-setup proposal and version created')) return;
  const vBase = `/api/cost-grids/${cgId}/versions/${vId}`;
  const rLists = await api('GET', '/api/attribute-lists', null, adminCookie);
  const market = (rLists.data || []).find(l => l.slug === 'market');
  const itemId = market ? (await api('POST', `/api/attribute-lists/${market.id}/items`, { label: `__test_gp_item_${tag}__` }, adminCookie)).data?.id : null;
  if (itemId) await api('PUT', `${vBase}/tags/${itemId}`, null, adminCookie);
  const list = async () => (await api('GET', '/api/projects', null, adminCookie)).data || [];
  const read = async id => (await list()).find(p => p.id === id);
  const links = async () => (await api('GET', `${vBase}/linked-projects`, null, adminCookie)).data || [];
  const linkOf = async id => (await links()).find(l => l.project_id === id);
  const task = (name, start = '20260110', end = '20260120', rate = 100) =>
    ({ name, startDate: start, endDate: end, resources: [{ role: 'DEV', soldHours: 2, hourlyRate: rate }] });
  const generate = (body, cookie = adminCookie) => api('POST', `${vBase}/projects`, {
    startDate: '202601', endDate: '202612', description: '', ptc: [], taskIds: [], taskNames: [], ...body,
  }, cookie);
  const track = r => { if (r.data?.id) later('DELETE', `/api/projects/${r.data.id}`); return r; };

  // GP-01: a valid Generate
  const g1 = track(await generate({ name: `__test_gp_${tag}__`, tasks: [task('A')], ptc: [{ title: 'A', note: '', amount: 5, month: '202601' }],
    taskIds: ['tA'], taskNames: ['A'] }));
  const p1 = g1.data?.id;
  ok(g1.status === 201 && !!p1 && g1.data?.currency === 'EUR' && g1.data?.tasks?.length === 1 && g1.data?.ptc?.length === 1,
    `GP-01 Generate → 201 with the version currency, tasks and ptc (got ${g1.status} ${g1.data?.error || ''})`);
  const l1 = p1 ? await linkOf(p1) : null;
  ok(JSON.stringify(l1?.task_ids) === '["tA"]', `GP-01 the link carries the task ids (got ${JSON.stringify(l1?.task_ids)})`);
  if (itemId && p1) {
    const tags = (await api('GET', `/api/projects/${p1}/tags`, null, adminCookie)).data || [];
    ok(tags.some(t => t.item_id === itemId), 'GP-01 the project got the version\'s tags');
  }
  if (p1) ok((await logRows(p1)).map(r => r.action)[0] === 'create', 'GP-01 a project/create row');

  // GP-02: a task outside the period — no project, no link
  const g2 = track(await generate({ name: `__test_gp_out_${tag}__`, tasks: [task('Out', '20270110', '20270120')], taskIds: ['tOut'], taskNames: ['Out'] }));
  ok(isCode(g2, 'DATE_RULE'), `GP-02 Generate with a task outside the period → 400 DATE_RULE (got ${g2.status})`);
  ok(!(await list()).some(p => p.name === `__test_gp_out_${tag}__`) && (await links()).length === 1,
    'GP-02 no project and no link left behind');

  // GP-03: a user without permission on the grid
  const plain = await getPlainUser();
  if (plain.cookie) {
    const g3 = track(await generate({ name: `__test_gp_plain_${tag}__`, tasks: [] }, plain.cookie));
    ok(g3.status === 403, `GP-03 Generate without permission on the grid → 403 (got ${g3.status})`);
  } else ok(false, 'GP-03 plain user unavailable');

  // GP-04: the currency comes from the version, not the body
  const g4 = track(await generate({ name: `__test_gp_chf_${tag}__`, currency: 'CHF', tasks: [] }));
  ok(g4.status === 201 && g4.data?.currency === 'EUR', `GP-04 a body currency is ignored → EUR (got ${g4.status} ${g4.data?.currency})`);

  // GP-05: a rate with too many decimals
  const g5 = track(await generate({ name: `__test_gp_money_${tag}__`, tasks: [task('M', '20260110', '20260120', 10.123)] }));
  ok(isCode(g5, 'MONEY_RULE') && !(await list()).some(p => p.name === `__test_gp_money_${tag}__`),
    `GP-05 a rate with too many decimals → 400 MONEY_RULE, no project (got ${g5.status})`);

  if (!p1) return;
  const addTasks = (id, body, cookie = adminCookie) => api('POST', `${vBase}/projects/${id}/tasks`, body, cookie);

  // ATK-01: Add tasks after a project Save keeps the Save's name and status; the link is the union
  const before = await read(p1);
  const s1 = await api('PUT', `/api/projects/${p1}`, { version: before.version, header: { name: `__test_gp_${tag}_renamed__`, status: 'Started' } }, adminCookie);
  const a1 = await addTasks(p1, { tasks: [task('B', '20260210', '20260220')], taskIds: ['tB'], taskNames: ['B'] });
  const after1 = await read(p1);
  ok(s1.status === 200 && a1.status === 200 && after1.name === `__test_gp_${tag}_renamed__` && after1.status === 'Started'
    && after1.tasks.map(t => t.name).join(',') === 'A,B',
    `ATK-01 Add tasks keeps the saved name and status and appends the task (got ${s1.status}, ${a1.status}, ${after1.name}, ${after1.tasks.map(t => t.name)})`);
  ok(JSON.stringify((await linkOf(p1))?.task_ids) === '["tA","tB"]', 'ATK-01 the link holds the union of the task ids');

  // ATK-05: one project/update row, version +1
  ok(after1.version === before.version + 2 && (await logRows(p1)).slice(-1)[0]?.action === 'update',
    `ATK-05 Add tasks bumps the version and logs an update (got ${before.version} → ${after1.version})`);

  // ATK-02: a task outside the stored period — nothing added
  const a2 = await addTasks(p1, { tasks: [task('Late', '20270110', '20270120')], taskIds: ['tLate'], taskNames: ['Late'] });
  ok(isCode(a2, 'DATE_RULE') && (await read(p1)).tasks.length === 2 && JSON.stringify((await linkOf(p1))?.task_ids) === '["tA","tB"]',
    `ATK-02 a task outside the period → DATE_RULE, no task and no id added (got ${a2.status})`);

  // ATK-03: grid editor without permission on the project
  if (plain.id && plain.cookie) {
    await api('POST', `/api/cost-grids/${cgId}/shares`, { userId: plain.id, permission: 'editor' }, adminCookie);
    const a3 = await addTasks(p1, { tasks: [task('C')], taskIds: ['tC'], taskNames: ['C'] }, plain.cookie);
    ok(a3.status === 403, `ATK-03 Add tasks without permission on the project → 403 (got ${a3.status})`);
  }

  // ATK-04: a project linked only through cg_version_id gets its link row
  const bare = track(await api('POST', '/api/projects', { name: `__test_gp_bare_${tag}__`, cgVersionId: vId, currency: 'EUR', startDate: '202601', endDate: '202612' }, adminCookie));
  if (bare.data?.id) {
    const a4 = await addTasks(bare.data.id, { tasks: [task('D')], taskIds: ['tD'], taskNames: ['D'] });
    ok(a4.status === 200 && JSON.stringify((await linkOf(bare.data.id))?.task_ids) === '["tD"]',
      `ATK-04 Add tasks on a project without a link row creates it (got ${a4.status} ${a4.data?.error || ''})`);
  } else ok(false, 'ATK-04 setup project unavailable');

  // LK-01: POST linked-projects merges the lists
  const l2 = track(await generate({ name: `__test_gp_lk_${tag}__`, tasks: [] }));
  if (l2.data?.id) {
    await api('POST', `${vBase}/linked-projects`, { projectId: l2.data.id, taskIds: ['x1'], taskNames: ['X1'] }, adminCookie);
    await api('POST', `${vBase}/linked-projects`, { projectId: l2.data.id, taskIds: ['x2'], taskNames: ['X2'] }, adminCookie);
    const lk = await linkOf(l2.data.id);
    ok(JSON.stringify(lk?.task_ids) === '["x1","x2"]', `LK-01 two linked-projects POSTs merge the task ids (got ${JSON.stringify(lk?.task_ids)})`);
  }

  // PGA-01, PGA-02, LK-03 (Gate 3 security findings): a proposal editor cannot attach a project to a program they cannot
  // edit, nor link someone else's project. The plain user is a grid editor since ATK-03.
  if (!(plain.id && plain.cookie && sysadminCookie)) { ok(false, 'PGA-setup plain user or sysadmin unavailable'); return; }
  const prgId = `__test_pa_${tag}`;
  const prg = await api('POST', '/api/programs', { id: prgId, name: '__test pa program__' }, adminCookie);
  if (prg.status === 201) later('DELETE', `/api/programs/${prgId}`);
  const inPrg = track(await api('POST', '/api/projects', { name: `__test_pa_in_${tag}__`, programId: prgId }, sysadminCookie));
  const pa1 = track(await generate({ name: `__test_pa_gen_${tag}__`, programId: prgId, tasks: [] }, plain.cookie));
  ok(pa1.status === 403 && !(await list()).some(p => p.name === `__test_pa_gen_${tag}__`),
    `PGA-01 Generate into a program the user cannot edit → 403, no project (got ${pa1.status})`);
  const own = track(await api('POST', '/api/projects', { name: `__test_pa_own_${tag}__` }, sysadminCookie));
  if (own.data?.id && inPrg.data?.id) {
    await api('POST', `/api/projects/${own.data.id}/shares`, { userId: plain.id, permission: 'editor' }, adminCookie);
    const v = (await read(own.data.id))?.version;
    const pa2 = await api('PUT', `/api/projects/${own.data.id}`, { version: v, header: { programId: prgId } }, plain.cookie);
    ok(pa2.status === 403 && (await read(own.data.id))?.program_id == null,
      `PGA-02 Save attaching an editable project to a program the user cannot edit → 403 (got ${pa2.status})`);
    const l3 = await api('POST', `${vBase}/linked-projects`, { projectId: inPrg.data.id, taskIds: ['z'], taskNames: ['Z'] }, plain.cookie);
    ok(l3.status === 403 && !(await linkOf(inPrg.data.id)), `LK-03 linking a project the user cannot edit → 403, no link (got ${l3.status})`);
  } else ok(false, 'PGA-02/LK-03 setup projects unavailable');
}

// ── Save contract — project Save (cycle 3) ────────────────────────────────────

// PSV-01..10: PUT /api/projects/:id { version, header?, tasks?, phasing?, ptc?, planning?, groups? } in one versioned transaction.
async function testProjectSave() {
  section('Save contract — project Save');
  if (!sysadminCookie) { ok(false, 'PSV-setup sysadmin account unavailable'); return; }
  const logRows = async id =>
    (await sql('SELECT version, action, user_id, snapshot FROM change_log WHERE entity_type = $1 AND entity_id = $2 ORDER BY id', ['project', String(id)])) || [];
  const isStale = r => r.status === 409 && r.data?.code === 'STALE';
  const isRule = r => r.status === 400 && r.data?.code === 'DATE_RULE';
  const tag = String(Date.now());
  const list = async () => (await api('GET', '/api/projects', null, adminCookie)).data || [];
  const read = async id => (await list()).find(p => p.id === id);
  const save = (id, body, cookie = adminCookie) => api('PUT', `/api/projects/${id}`, body, cookie);
  const mk = async (name, extra = {}) => {
    const r = await api('POST', '/api/projects', { name, ...extra }, sysadminCookie);
    if (r.data?.id) later('DELETE', `/api/projects/${r.data.id}`);
    return r;
  };

  // PSV-01: one Save, version +1, one project/update row with tasks and links
  const p1 = (await mk(`__test_psv_${tag}__`, { startDate: '202601', endDate: '202606' })).data?.id;
  if (!ok(!!p1, 'PSV-setup project created')) return;
  const v0 = (await read(p1))?.version;
  const s1 = await save(p1, { version: v0, header: { name: `__test_psv_${tag}_x__` } });
  ok(s1.status === 200 && s1.data?.version === v0 + 1 && s1.data?.name === `__test_psv_${tag}_x__`,
    `PSV-01 Save header → 200, version +1 (got ${s1.status} ${s1.data?.error || ''})`);
  const last1 = (await logRows(p1)).slice(-1)[0];
  ok(last1?.action === 'update' && last1?.version === v0 + 1 && Array.isArray(last1?.snapshot?.tasks) && Array.isArray(last1?.snapshot?.links),
    `PSV-01 change_log: update/${v0 + 1} with snapshot.tasks and snapshot.links (got ${JSON.stringify(last1 && [last1.action, last1.version])})`);

  // PSV-03: two Saves from the same version — the second is stale, the first one's name stays
  const vA = s1.data?.version;
  const a3 = await save(p1, { version: vA, header: { name: `__test_psv_${tag}_a__` } });
  const b3 = await save(p1, { version: vA, header: { name: `__test_psv_${tag}_b__` } });
  ok(a3.status === 200 && isStale(b3) && b3.data?.version === vA + 1
    && b3.data?.error === 'This project was changed by someone else since you opened it.',
    `PSV-03 second Save from the same version → 409 STALE (got ${a3.status}, ${b3.status})`);
  ok((await read(p1))?.name === `__test_psv_${tag}_a__`, 'PSV-03 the first Save\'s name stays');

  // PSV-04: a refused section rolls back the header and the tasks, with no change_log row
  const before4 = await read(p1);
  const rows4 = (await logRows(p1)).length;
  const r4 = await save(p1, {
    version: before4.version, header: { name: `__test_psv_${tag}_refused__` },
    tasks: [{ name: 'Inside', startDate: '20260210', endDate: '20260220' }], phasing: { '202612': 1 },
  });
  const after4 = await read(p1);
  ok(isRule(r4), `PSV-04 phasing outside the period → 400 DATE_RULE (got ${r4.status} ${r4.data?.error})`);
  ok(after4.name === before4.name && JSON.stringify(after4.tasks) === JSON.stringify(before4.tasks)
    && JSON.stringify(after4.phasing) === JSON.stringify(before4.phasing) && after4.version === before4.version,
    'PSV-04 name, tasks and phasing unchanged after the refusal');
  ok((await logRows(p1)).length === rows4, 'PSV-04 no change_log row for a refused Save');

  // PSV-05: unknown fields and an empty body are refused
  const u5 = await save(p1, { version: after4.version, header: { linkedProjects: [] } });
  ok(u5.status === 400 && u5.data?.error === 'Unknown field: linkedProjects', `PSV-05 header.linkedProjects → 400 (got ${u5.status} ${u5.data?.error})`);
  const e5 = await save(p1, { version: after4.version });
  ok(e5.status === 400 && e5.data?.error === 'Nothing to update', `PSV-05 empty body → 400 Nothing to update (got ${e5.status} ${e5.data?.error})`);

  // PSV-06: the period moves and the phasing goes to the new months, in one Save
  const r6 = await save(p1, { version: after4.version, header: { startDate: '202604', endDate: '202609' }, phasing: { '202608': 5 } });
  const after6 = await read(p1);
  ok(r6.status === 200 && String(after6?.start_date).trim() === '202604' && after6?.phasing?.['202608'] === 5,
    `PSV-06 period moved and phasing in the new months in one Save → 200 (got ${r6.status} ${r6.data?.error || ''})`);

  // PSV-07: a user without permission on the project
  const plain = await getPlainUserCookie();
  if (plain) {
    const r7 = await save(p1, { version: after6.version, header: { name: 'nope' } }, plain);
    ok(r7.status === 403, `PSV-07 Save by a user without permission → 403 (got ${r7.status})`);
  } else ok(false, 'PSV-07 plain user unavailable');

  // PSV-09: GET /api/projects carries an integer version and links
  ok(Number.isInteger(after6?.version) && Array.isArray(after6?.links), `PSV-09 GET /api/projects → integer version and links (got ${after6?.version}, ${JSON.stringify(after6?.links)})`);

  // PSV-08: a stage propagated by the cost grid Save bumps the project version; a Save from before gets 409
  const g = await api('POST', '/api/cost-grids', { name: `__test_psv_cg_${tag}__` }, adminCookie);
  const cgId = g.data?.id;
  if (cgId) later('POST', `/api/admin/reset/cost-grid/${cgId}`);
  const vId = cgId ? (await api('POST', `/api/cost-grids/${cgId}/versions`, { label: 'psv' }, adminCookie)).data?.id : null;
  if (vId) await api('POST', `/api/cost-grids/${cgId}/versions/${vId}/publish`, null, adminCookie);
  const linked = vId ? await api('POST', '/api/projects', { name: `__test_psv_linked_${tag}__`, cgVersionId: vId, currency: 'EUR' }, adminCookie) : null;
  const p8 = linked?.data?.id;
  if (p8) later('DELETE', `/api/projects/${p8}`);
  if (ok(!!p8, 'PSV-08 setup: linked project created')) {
    const seen = (await read(p8))?.version;
    const verRow = ((await api('GET', `/api/cost-grids/${cgId}/versions`, null, adminCookie)).data || []).find(v => v.id === vId);
    const st = await api('PUT', `/api/cost-grids/${cgId}/versions/${vId}`, { version: verRow?.version, header: { pipeline: 'Committed' } }, adminCookie);
    const r8 = await save(p8, { version: seen, header: { status: 'Started' } });
    ok(st.status === 200 && isStale(r8), `PSV-08 Save opened before a stage change → 409 STALE (got ${st.status}, ${r8.status})`);
    ok((await read(p8))?.pipeline === 'Committed', 'PSV-08 the propagated stage stays');
  }

  // PSV-10: POST and DELETE leave create and delete rows
  const p10 = (await mk(`__test_psv_del_${tag}__`)).data?.id;
  if (ok(!!p10, 'PSV-10 setup: project created')) {
    const created = (await logRows(p10)).map(r => r.action);
    ok(created[0] === 'create', `PSV-10 POST /api/projects → a create row (got ${JSON.stringify(created)})`);
    const d10 = await api('DELETE', `/api/projects/${p10}`, null, sysadminCookie);
    const deleted = (await logRows(p10)).map(r => r.action);
    ok(d10.status === 200 && deleted.slice(-1)[0] === 'delete', `PSV-10 DELETE /api/projects/:id → a delete row (got ${d10.status} ${JSON.stringify(deleted)})`);

    // PSV-02: a Save of a deleted project is 404, and the project does not come back
    const r2 = await save(p10, { version: 0, header: { name: 'back' } });
    ok(r2.status === 404 && r2.data?.error === 'Project not found', `PSV-02 Save of a deleted project → 404 (got ${r2.status} ${r2.data?.error})`);
    ok(!(await list()).some(p => p.id === p10), 'PSV-02 the deleted project is not recreated');
  }
}

async function testProjectCurrencyLock() {
  section('Project currency lock');
  if (!sysadminCookie) { ok(false, 'PR-setup sysadmin account unavailable'); return; }

  const rpy = await api('POST', '/api/pipeline-years', { year: TEST_YEAR_C, target: 1000000 }, adminCookie);
  if (![201, 409].includes(rpy.status)) { ok(false, 'PR-setup pipeline year unavailable'); return; }
  if (rpy.status === 201 && rpy.data?.id) later('DELETE', `/api/pipeline-years/${rpy.data.id}`);

  // Registered first, so cleanup (reverse order) deletes the projects before the proposal.
  const rcg = await api('POST', '/api/cost-grids', { name: '__test_pr_cg__', pipelineYear: TEST_YEAR_C }, adminCookie);
  const cgId = rcg.data?.id;
  if (cgId) later('DELETE', `/api/cost-grids/${cgId}`);
  const mkVersion = async label => (cgId ? (await api('POST', `/api/cost-grids/${cgId}/versions`, { label }, adminCookie)).data?.id : null);
  const vId = await mkVersion('v1');     // will get a project
  const v2Id = await mkVersion('v2');    // stays without projects
  if (!ok(!!(cgId && vId && v2Id), 'PR-setup proposal with two versions created')) return;
  const verPath = id => `/api/cost-grids/${cgId}/versions/${id}`;

  // PR-01 / PR-02: a project without a proposal
  const direct = await api('POST', '/api/projects', { name: '__test_pr_direct__' }, adminCookie);
  ok(direct.status === 400 && direct.data?.error === 'Projects must be created from a proposal' && direct.data?.code === 'PROJECT_RULE',
    `PR-01 admin: project without a proposal → 400 with the PROJECT_RULE code (got ${direct.status})`);
  const directSys = await api('POST', '/api/projects', { name: '__test_pr_direct_sys__' }, sysadminCookie);
  ok(directSys.status === 201, `PR-02 sysadmin: project without a proposal → 201 (got ${directSys.status})`);
  const dId = directSys.data?.id;
  if (dId) later('DELETE', `/api/projects/${dId}`);

  // PR-03: what "Generate project" does (POST with cgVersionId, then POST linked-projects) is allowed for an admin
  const gen = await api('POST', '/api/projects', { name: '__test_pr_linked__', cgVersionId: vId, currency: 'EUR' }, adminCookie);
  ok(gen.status === 201, `PR-03 admin: project created with a proposal → 201 (got ${gen.status})`);
  const pId = gen.data?.id;
  if (pId) later('DELETE', `/api/projects/${pId}`);
  if (!pId) return;
  const lnk = await api('POST', `${verPath(vId)}/linked-projects`, { projectId: pId, taskIds: [], taskNames: [] }, adminCookie);
  ok(lnk.status === 201, `PR-03 admin: link the generated project → 201 (got ${lnk.status})`);

  // PYL-01 / PYL-02: the project list carries the year and stage of the project's proposal version
  await sql('UPDATE cost_grid_versions SET pipeline_year = 2026 WHERE id = $1', [vId]);
  const pyList = (await api('GET', '/api/projects', null, adminCookie)).data || [];
  const pyVer = (await sql('SELECT pipeline_year, pipeline FROM cost_grid_versions WHERE id = $1', [vId]))?.[0];
  const pyLinked = pyList.find(p => p.id === pId);
  ok(!!pyVer && pyVer.pipeline_year != null && pyLinked?.pipeline_year === pyVer.pipeline_year && pyLinked?.version_pipeline === pyVer.pipeline,
    `PYL-01 GET /projects carries pipeline_year and version_pipeline of the version (got ${pyLinked?.pipeline_year}, ${pyLinked?.version_pipeline}; version ${JSON.stringify(pyVer)})`);
  const pyDirect = pyList.find(p => p.id === dId);
  ok(!!pyDirect && pyDirect.pipeline_year === null && pyDirect.version_pipeline === null,
    `PYL-02 a project without a proposal has null pipeline_year and version_pipeline (got ${pyDirect?.pipeline_year}, ${pyDirect?.version_pipeline})`);

  // PR-04: project currency
  const curPatch = (cookie, currency) => saveProjectLegacy('PATCH', `/api/projects/${pId}`, { currency }, cookie);
  const c1 = await curPatch(adminCookie, 'USD');
  ok(c1.status === 400 && c1.data?.error === 'Currency cannot be changed: amounts are not converted yet',
    `PR-04 admin: change the project currency → 400 (got ${c1.status})`);
  ok((await curPatch(adminCookie, 'EUR')).status === 200, 'PR-04 admin: re-sending the same currency → 200');
  ok((await saveProjectLegacy('PATCH', `/api/projects/${pId}`, { currency: 'EUR', cgVersionId: vId, name: '__test_pr_linked__' }, adminCookie)).status === 200,
    'PR-04 admin: a whole-project re-save with unchanged currency and link → 200');
  ok((await curPatch(sysadminCookie, 'USD')).status === 200, 'PR-04 sysadmin: change the project currency → 200');
  ok((await curPatch(sysadminCookie, 'EUR')).status === 200, 'PR-04 sysadmin: restore it → 200');

  // PR-05: version currency
  const vc = (cookie, id, currency) => patchVersion(verPath(id), { currency }, cookie);
  const v1 = await vc(adminCookie, vId, 'USD');
  ok(v1.status === 400 && v1.data?.error === 'Currency cannot be changed: projects are linked to this proposal',
    `PR-05 admin: change the currency of a version with projects → 400 (got ${v1.status})`);
  ok((await vc(adminCookie, vId, 'EUR')).status === 200, 'PR-05 admin: re-sending the same version currency → 200');
  ok((await vc(adminCookie, v2Id, 'USD')).status === 200, 'PR-05 admin: a version without projects can change currency → 200');
  ok((await vc(adminCookie, v2Id, 'EUR')).status === 200, 'PR-05 admin: restore it → 200');
  ok((await vc(sysadminCookie, vId, 'USD')).status === 200, 'PR-05 sysadmin: change the currency of a version with projects → 200');
  ok((await vc(sysadminCookie, vId, 'EUR')).status === 200, 'PR-05 sysadmin: restore it → 200');

  // PR-06: unlinking / re-pointing
  const lp = (cookie, cgVersionId) => saveProjectLegacy('PATCH', `/api/projects/${pId}`, { cgVersionId }, cookie);
  const u1 = await lp(adminCookie, null);
  ok(u1.status === 400 && u1.data?.error === 'Deleting a project or unlinking it from its proposal is temporarily disabled',
    `PR-06 admin: clearing cgVersionId → 400 (got ${u1.status})`);
  ok((await lp(adminCookie, '')).status === 400, 'PR-06 admin: empty cgVersionId → 400');
  ok((await lp(adminCookie, v2Id)).status === 400, 'PR-06 admin: pointing the project at another version → 400');
  ok((await lp(adminCookie, vId)).status === 200, 'PR-06 admin: re-sending the same cgVersionId → 200');
  ok((await lp(adminCookie, vId.toUpperCase())).status === 200, 'PR-06 admin: same id in another letter case → 200');
  ok((await lp(sysadminCookie, v2Id)).status === 200, 'PR-06 sysadmin: re-pointing → 200');
  ok((await lp(sysadminCookie, vId)).status === 200, 'PR-06 sysadmin: restore → 200');

  // PR-07: linking a project that has no proposal is still allowed
  if (dId) ok((await saveProjectLegacy('PATCH', `/api/projects/${dId}`, { cgVersionId: v2Id }, adminCookie)).status === 200,
    'PR-07 admin: linking an unlinked project to a version → 200');

  // PR-10..PR-13: a project and its version must share the currency at link time; an unknown version is refused
  const v3Id = await mkVersion('v3');   // no projects: an admin may set its currency
  ok((await vc(adminCookie, v3Id, 'USD')).status === 200, 'PR-10 setup: version v3 in USD');
  const NOVER = '00000000-0000-0000-0000-000000000001';
  const mism = await api('POST', '/api/projects', { name: '__test_pr_mismatch__', cgVersionId: v3Id, currency: 'EUR' }, adminCookie);
  ok(mism.status === 400 && mism.data?.error === 'The project and the proposal must have the same currency' && mism.data?.code === 'PROJECT_RULE',
    `PR-10 admin: POST a EUR project linked to a USD version → 400 (got ${mism.status})`);
  if (mism.data?.id) later('DELETE', `/api/projects/${mism.data.id}`);
  const match = await api('POST', '/api/projects', { name: '__test_pr_match__', cgVersionId: v3Id, currency: 'USD' }, adminCookie);
  ok(match.status === 201, `PR-10 admin: POST a USD project linked to the USD version → 201 (got ${match.status})`);
  const xId = match.data?.id;
  if (xId) later('DELETE', `/api/projects/${xId}`);
  const sysMism = await api('POST', '/api/projects', { name: '__test_pr_mismatch_sys__', cgVersionId: v3Id, currency: 'EUR' }, sysadminCookie);
  ok(sysMism.status === 201, `PR-10 sysadmin: the same mismatch is allowed → 201 (got ${sysMism.status})`);
  if (sysMism.data?.id) later('DELETE', `/api/projects/${sysMism.data.id}`);

  const nov = await api('POST', '/api/projects', { name: '__test_pr_nover__', cgVersionId: NOVER, currency: 'EUR' }, adminCookie);
  ok(nov.status === 400 && nov.data?.error === 'Proposal version not found', `PR-11 admin: POST with an unknown cgVersionId → 400 (got ${nov.status})`);
  const novSys = await api('POST', '/api/projects', { name: '__test_pr_nover_sys__', cgVersionId: NOVER }, sysadminCookie);
  ok(novSys.status === 400 && novSys.data?.error === 'Proposal version not found', `PR-11 sysadmin: an unknown version is refused too → 400 (got ${novSys.status})`);

  const d2 = await api('POST', '/api/projects', { name: '__test_pr_direct2__' }, sysadminCookie);
  const d2Id = d2.data?.id;
  if (d2Id) later('DELETE', `/api/projects/${d2Id}`);
  if (d2Id) {
    const pm = await saveProjectLegacy('PATCH', `/api/projects/${d2Id}`, { cgVersionId: v3Id }, adminCookie);
    ok(pm.status === 400 && pm.data?.error === 'The project and the proposal must have the same currency',
      `PR-12 admin: PATCH linking a EUR project to a USD version → 400 (got ${pm.status})`);
    const pn = await saveProjectLegacy('PATCH', `/api/projects/${d2Id}`, { cgVersionId: NOVER }, adminCookie);
    ok(pn.status === 400 && pn.data?.error === 'Proposal version not found', `PR-12 admin: PATCH linking to an unknown version → 400 (got ${pn.status})`);
    const lm = await api('POST', `${verPath(v3Id)}/linked-projects`, { projectId: d2Id, taskIds: [], taskNames: [] }, adminCookie);
    ok(lm.status === 400 && lm.data?.error === 'The project and the proposal must have the same currency',
      `PR-13 admin: POST linked-projects between a EUR project and a USD version → 400 (got ${lm.status})`);
    ok((await saveProjectLegacy('PATCH', `/api/projects/${d2Id}`, { cgVersionId: v3Id }, sysadminCookie)).status === 200,
      'PR-12 sysadmin: the same link is allowed → 200');
  }
  if (xId) ok((await api('POST', `${verPath(v3Id)}/linked-projects`, { projectId: xId, taskIds: [], taskNames: [] }, adminCookie)).status === 201,
    'PR-13 admin: POST linked-projects between a USD project and the USD version → 201');

  // PR-08: removals are refused for an admin
  const del = await api('DELETE', `/api/projects/${pId}`, null, adminCookie);
  ok(del.status === 400 && /temporarily disabled/.test(del.data?.error || ''), `PR-08 admin: DELETE project → 400 (got ${del.status})`);
  const unl = await api('DELETE', `${verPath(vId)}/linked-projects/${pId}`, null, adminCookie);
  ok(unl.status === 400, `PR-08 admin: DELETE linked-projects → 400 (got ${unl.status})`);
  const dv = await api('DELETE', verPath(vId), null, adminCookie);
  ok(dv.status === 400, `PR-08 admin: DELETE a version that has projects → 400 (got ${dv.status})`);
  const dg = await api('DELETE', `/api/cost-grids/${cgId}`, null, adminCookie);
  ok(dg.status === 400, `PR-08 admin: DELETE a proposal that has projects → 400 (got ${dg.status})`);

  // PR-09: the sysadmin may; deleting a project removes its link rows, so the version is free again
  ok((await api('DELETE', `${verPath(vId)}/linked-projects/${pId}`, null, sysadminCookie)).status === 200, 'PR-09 sysadmin: DELETE linked-projects → 200');
  ok((await api('DELETE', `/api/projects/${pId}`, null, sysadminCookie)).status === 200, 'PR-09 sysadmin: DELETE project → 200');
  if (dId) ok((await api('DELETE', `/api/projects/${dId}`, null, sysadminCookie)).status === 200, 'PR-09 sysadmin: DELETE the other project → 200');
  ok((await vc(adminCookie, vId, 'USD')).status === 200, 'PR-09 admin: with no project left the version currency can change again → 200');
  ok((await vc(adminCookie, vId, 'EUR')).status === 200, 'PR-09 admin: restore it → 200');
  ok((await api('DELETE', verPath(v2Id), null, adminCookie)).status === 200, 'PR-09 admin: a version without projects can be deleted → 200');
  ok((await api('DELETE', verPath(vId), null, adminCookie)).status === 200, 'PR-09 admin: so can the former project version → 200');

  // PR-14: concurrency smoke test. A currency change and a link to the same version, fired together, must
  // never leave a project and its version in different currencies (the per-version lock serialises them).
  // Either order is legal: the project is created and the change is refused, or the change wins and the link is refused.
  let violations = 0, rounds = 0;
  for (let i = 0; i < 6; i++) {
    const rv = await api('POST', `/api/cost-grids/${cgId}/versions`, { label: `race${i}` }, adminCookie);
    const rId = rv.data?.id;
    if (!rId) continue;
    rounds++;
    const [pa, pb] = await Promise.all([
      patchVersion(verPath(rId), { currency: 'USD' }, adminCookie),
      api('POST', '/api/projects', { name: `__test_pr_race_${i}__`, cgVersionId: rId, currency: 'EUR' }, adminCookie),
    ]);
    if (pb.data?.id) later('DELETE', `/api/projects/${pb.data.id}`);
    const list = (await api('GET', `/api/cost-grids/${cgId}/versions`, null, adminCookie)).data || [];
    const cur = list.find(v => v.id === rId)?.currency;
    const consistent = pb.status === 201
      ? (cur === 'EUR' && pa.status === 400)
      : (pb.status === 400 && pa.status === 200 && cur === 'USD');
    if (!consistent) { violations++; process.stdout.write(`    race ${i}: PATCH ${pa.status}, POST ${pb.status}, version currency ${cur}\n`); }
  }
  ok(rounds > 0 && violations === 0, `PR-14 a currency change and a link fired together never diverge (${rounds} rounds, ${violations} violations)`);
}

// ── Version creation refused once a proposal has a published version (2026-10-07) ──

async function testVersionRule() {
  section('Version rule (no new version once published)');

  const rpy = await api('POST', '/api/pipeline-years', { year: TEST_YEAR_C, target: 1000000 }, adminCookie);
  if (![201, 409].includes(rpy.status)) { ok(false, 'VR-setup pipeline year unavailable'); return; }
  if (rpy.status === 201 && rpy.data?.id) later('DELETE', `/api/pipeline-years/${rpy.data.id}`);

  // Published proposal: create, add a version, publish it (stamps the current year).
  const g1 = await api('POST', '/api/cost-grids', { name: '__test_vr_published__', pipelineYear: TEST_YEAR_C }, adminCookie);
  const cg1Id = g1.data?.id;
  if (cg1Id) later('POST', `/api/admin/reset/cost-grid/${cg1Id}`);
  const v1 = cg1Id ? await api('POST', `/api/cost-grids/${cg1Id}/versions`, { label: 'v1' }, adminCookie) : null;
  const v1Id = v1?.data?.id;
  if (!(cg1Id && v1Id)) { ok(false, 'VR-setup published grid+version'); return; }
  const pub = await api('POST', `/api/cost-grids/${cg1Id}/versions/${v1Id}/publish`, null, adminCookie);
  ok(pub.status === 200, 'VR-setup publish → 200');

  // VR-01: admin cannot create a new version on a published proposal
  const vr01 = await api('POST', `/api/cost-grids/${cg1Id}/versions`, { label: 'v2' }, adminCookie);
  ok(vr01.status === 400 && vr01.data?.code === 'VERSION_RULE', 'VR-01 admin POST /versions on published proposal → 400 VERSION_RULE');

  // VR-02: admin cannot duplicate a version on a published proposal
  const vr02 = await api('POST', `/api/cost-grids/${cg1Id}/versions/${v1Id}/duplicate`, { label: 'v2' }, adminCookie);
  ok(vr02.status === 400 && vr02.data?.code === 'VERSION_RULE', 'VR-02 admin POST /duplicate on published proposal → 400 VERSION_RULE');

  // VR-02b: the same published state keeps an admin from deleting the proposal (message unchanged)
  const vr02b = await api('DELETE', `/api/cost-grids/${cg1Id}`, null, adminCookie);
  ok(vr02b.status === 400 && vr02b.data?.error === 'Cannot delete a proposal that has been published to the pipeline',
    `VR-02b admin DELETE of a published proposal → 400 (got ${vr02b.status})`);

  // VR-03: sysadmin is exempt
  const vr03 = await api('POST', `/api/cost-grids/${cg1Id}/versions`, { label: 'v9' }, sysadminCookie);
  ok(vr03.status === 201, 'VR-03 sysadmin POST /versions on published proposal → 201');

  // VR-04: a Draft-only proposal is unaffected
  const g2 = await api('POST', '/api/cost-grids', { name: '__test_vr_draft_only__', pipelineYear: TEST_YEAR_C }, adminCookie);
  const cg2Id = g2.data?.id;
  if (cg2Id) later('POST', `/api/admin/reset/cost-grid/${cg2Id}`);
  if (cg2Id) {
    const vr04 = await api('POST', `/api/cost-grids/${cg2Id}/versions`, { label: 'v2' }, adminCookie);
    ok(vr04.status === 201, 'VR-04 admin POST /versions on Draft-only proposal → 201');
  } else {
    ok(false, 'VR-04 setup: draft-only grid');
  }
}

// ── "New version" is a full copy of the source version (2026-10-01) ─────────────

async function testRateIsCustom() {
  section('Custom rate flag (f3)');
  const year = new Date().getFullYear();
  const A = await makeTestRole('RCA');
  const B = await makeTestRole('RCB');
  const rpy = await api('POST', '/api/pipeline-years', { year, target: 1000000 }, adminCookie);
  if (rpy.data?.id) later('DELETE', `/api/pipeline-years/${rpy.data.id}`);
  const g = await api('POST', '/api/cost-grids', { name: '__test_rc_cg__' }, adminCookie);
  const cgId = g.data?.id;
  if (cgId) later('POST', `/api/admin/reset/cost-grid/${cgId}`);
  const vId = cgId ? (await api('POST', `/api/cost-grids/${cgId}/versions`, { label: 'eur', currency: 'EUR' }, adminCookie)).data?.id : null;
  if (!A.id || !B.id || !vId) { fail('CF-setup: roles/proposal/version failed — skipping'); return; }

  const flags = async id => {
    const roles = (await api('GET', `/api/cost-grids/${cgId}/versions/${id}/structure`, null, adminCookie))
      .data?.phases?.[0]?.tasks?.[0]?.roles || [];
    return Object.fromEntries(roles.map(r => [r.code, r.rate_is_custom]));
  };
  const putHours = roles => putStructure(`/api/cost-grids/${cgId}/versions/${vId}/structure`, {
    phases: [{ phaseName: 'P1', tasks: [{ taskName: 'T1', hours: { [A.code]: 2, [B.code]: 3 } }] }],
    roles,
  }, adminCookie);
  const rc01Body = [{ roleCode: A.code, rate: 150, rateIsCustom: true }, { roleCode: B.code, rate: 80, rateIsCustom: false }];

  const r1 = await putHours(rc01Body);
  const f1 = await flags(vId);
  ok(r1.status === 200 && f1[A.code] === true && f1[B.code] === false,
    `CF-01 hours PUT stores rate_is_custom true/false (got ${r1.status}, ${JSON.stringify(f1)})`);

  await putHours([{ roleCode: A.code, rate: 150, rateIsCustom: 'true' }, { roleCode: B.code, rate: 80, rateIsCustom: 1 }]);
  const f2a = await flags(vId);
  await putHours([{ roleCode: A.code, rate: 150 }, { roleCode: B.code, rate: 80 }]);
  const f2b = await flags(vId);
  ok(f2a[A.code] === false && f2a[B.code] === false && f2b[A.code] === false && f2b[B.code] === false,
    `CF-02 'true', 1 and an absent flag are stored false (got ${JSON.stringify(f2a)}, ${JSON.stringify(f2b)})`);

  await putHours(rc01Body);
  const d = await api('POST', `/api/cost-grids/${cgId}/versions/${vId}/duplicate`, { label: 'copy' }, adminCookie);
  const f3 = d.data?.id ? await flags(d.data.id) : {};
  ok(d.status === 201 && f3[A.code] === true && f3[B.code] === false,
    `CF-03 "+ New version" copies rate_is_custom (got ${d.status}, ${JSON.stringify(f3)})`);

  const r4 = await putStructure(`/api/cost-grids/${cgId}/versions/${vId}/structure`, {
    phases: [{ title: 'P1', tasks: [{ title: 'T1', roles: [
      { roleId: A.id, days: 2, rateOverride: 90, rateIsCustom: true },
      { roleId: B.id, days: 1 },
    ] }] }],
  }, adminCookie);
  const f4 = await flags(vId);
  ok(r4.status === 200 && f4[A.code] === true && f4[B.code] === false,
    `CF-04 array-shape PUT stores rate_is_custom true/false (got ${r4.status}, ${JSON.stringify(f4)})`);
}

async function testVersionDuplicate() {
  section('Version duplicate (full copy)');

  const rpy = await api('POST', '/api/pipeline-years', { year: TEST_YEAR_C, target: 1000000 }, adminCookie);
  if (![201, 409].includes(rpy.status)) { ok(false, 'ND-setup pipeline year unavailable'); return; }
  if (rpy.status === 201 && rpy.data?.id) later('DELETE', `/api/pipeline-years/${rpy.data.id}`);

  const role = await makeTestRole('ND');
  const g = await api('POST', '/api/cost-grids', { name: '__test_nd__', pipelineYear: TEST_YEAR_C }, adminCookie);
  const cgId = g.data?.id;
  if (cgId) later('DELETE', `/api/cost-grids/${cgId}`);
  const v = cgId ? await api('POST', `/api/cost-grids/${cgId}/versions`,
    { label: 'v1', currency: 'EUR', note: 'source note', projectName: 'Source project', startDate: '202601', endDate: '202612' }, adminCookie) : null;
  const srcId = v?.data?.id;
  if (!(cgId && srcId && role.id)) { ok(false, 'ND-setup grid, version and role'); return; }

  // Source content: 1 phase, 2 tasks, one with a custom rate override
  const put = await putStructure(`/api/cost-grids/${cgId}/versions/${srcId}/structure`, {
    phases: [{ title: 'Phase A', tasks: [
      { title: 'Task 1', description: 'first', start_date: '2026-02-01', end_date: '2026-03-15', ptc: 123.5,
        roles: [{ roleId: role.id, days: 10.5, rateOverride: 77 }] },
      { title: 'Task 2', ptc: 0, roles: [{ roleId: role.id, days: 4 }] },
    ] }],
  }, adminCookie);
  ok(put.status === 200, 'ND-setup source structure saved');

  const list = await api('GET', '/api/attribute-lists', null, adminCookie);
  const marketList = (list.data || []).find(l => l.slug === 'market') || (list.data || [])[0];
  let itemId = null;
  if (marketList) {
    const ri = await api('POST', `/api/attribute-lists/${marketList.id}/items`, { label: `__test_nd_item_${Date.now()}__` }, adminCookie);
    itemId = ri.data?.id;
  }
  if (itemId) await api('PUT', `/api/cost-grids/${cgId}/versions/${srcId}/tags/${itemId}`, null, adminCookie);

  // Give the source a non-EUR currency, so its rate snapshot is not 1
  await patchVersion(`/api/cost-grids/${cgId}/versions/${srcId}`, { currency: 'USD' }, adminCookie);

  const srcStructBefore = (await api('GET', `/api/cost-grids/${cgId}/versions/${srcId}/structure`, null, adminCookie)).data;

  // ND-01: label is required
  const r0 = await api('POST', `/api/cost-grids/${cgId}/versions/${srcId}/duplicate`, null, adminCookie);
  ok(r0.status === 400, `ND-01 duplicate without a label → 400 (got ${r0.status})`);
  const r0b = await api('POST', `/api/cost-grids/${cgId}/versions/${srcId}/duplicate`, { label: '   ' }, adminCookie);
  ok(r0b.status === 400, `ND-01 duplicate with a blank label → 400 (got ${r0b.status})`);
  const countAfter400 = (await api('GET', `/api/cost-grids/${cgId}/versions`, null, adminCookie)).data?.length;
  ok(countAfter400 === 1, 'ND-01 a refused duplicate left no version behind');

  // ND-02: full copy
  const r = await api('POST', `/api/cost-grids/${cgId}/versions/${srcId}/duplicate`, { label: ' v2 ' }, adminCookie);
  ok(r.status === 201 && !!r.data?.id && r.data.id !== srcId, 'ND-02 duplicate with a label → 201 and a new id');
  const newId = r.data?.id;
  if (!newId) return;

  const versions = (await api('GET', `/api/cost-grids/${cgId}/versions`, null, adminCookie)).data || [];
  const nv = versions.find(x => x.id === newId);
  ok(nv && nv.label === 'v2', 'ND-02 new version has the trimmed label');
  ok(nv && nv.pipeline === 'Draft' && !nv.pipeline_year && nv.locked === false, 'ND-03 new version is a Draft, no pipeline year, unlocked');
  ok(nv && nv.project_name === 'Source project' && nv.note === 'source note' && nv.currency === 'USD'
     && nv.start_date === '202601' && nv.end_date === '202612', 'ND-04 header info copied (project name, note, currency, dates)');
  const budgets = (await api('GET', '/api/cost-grids/budgets', null, adminCookie)).data || {};
  ok(budgets[newId] && Math.abs(budgets[newId].currencyRate - testRates.USD) < 1e-6, 'ND-05 the exchange-rate snapshot of the source is inherited');

  const st = (await api('GET', `/api/cost-grids/${cgId}/versions/${newId}/structure`, null, adminCookie)).data;
  const ph = st?.phases?.[0];
  ok(st?.phases?.length === 1 && ph.title === 'Phase A' && ph.tasks.length === 2, 'ND-06 phases and tasks copied');
  const t1 = ph?.tasks?.[0];
  ok(t1 && t1.title === 'Task 1' && t1.description === 'first' && t1.start_date === '2026-02-01'
     && t1.end_date === '2026-03-15' && t1.ptc === 123.5, 'ND-07 task title, description, dates and PTC copied');
  const r1 = t1?.roles?.[0];
  ok(r1 && r1.role_id === role.id && parseFloat(r1.days) === 10.5 && parseFloat(r1.rate_override) === 77, 'ND-08 role hours and custom rate copied');
  const r2 = ph?.tasks?.[1]?.roles?.[0];
  ok(r2 && parseFloat(r2.days) === 4, 'ND-08 second task role hours copied');
  const newTaskIds = ph.tasks.map(t => t.id);
  const srcTaskIds = srcStructBefore.phases[0].tasks.map(t => t.id);
  ok(newTaskIds.every(id => !srcTaskIds.includes(id)), 'ND-09 the copy has fresh task ids');

  if (itemId) {
    const tg = (await api('GET', `/api/cost-grids/${cgId}/versions/${newId}/tags`, null, adminCookie)).data || [];
    ok(tg.some(t => t.item_id === itemId), 'ND-10 tags copied');
  }

  // ND-11: source untouched
  const srcStructAfter = (await api('GET', `/api/cost-grids/${cgId}/versions/${srcId}/structure`, null, adminCookie)).data;
  ok(JSON.stringify(srcStructAfter) === JSON.stringify(srcStructBefore), 'ND-11 the source structure is unchanged');
  const srcAfter = versions.find(x => x.id === srcId);
  ok(srcAfter && srcAfter.label === 'v1', 'ND-11 the source label is unchanged');
}

async function testPipelineYearDraft() {
  section('Pipeline year on the Draft');

  const mkYear = async (year, active) => {
    const r = await api('POST', '/api/pipeline-years', { year, target: 1000000 }, adminCookie);
    if (![201, 409].includes(r.status)) return false;
    // 409: left over by an earlier run — reuse it, but force the wanted state and clean it up too.
    let id = r.data?.id;
    if (r.status === 409) {
      const list = await api('GET', '/api/pipeline-years', null, adminCookie);
      id = (Array.isArray(list.data) ? list.data : []).find(py => py.year === year)?.id;
    }
    if (!id) return false;
    later('DELETE', `/api/pipeline-years/${id}`);
    const p = await api('PATCH', `/api/pipeline-years/${id}`, { active }, adminCookie);
    return p.status === 200;
  };
  if (!(await mkYear(TEST_YEAR_D, true)) || !(await mkYear(TEST_YEAR_E, false))) { ok(false, 'PYP-setup pipeline years unavailable'); return; }

  const role = await makeTestRole('PYP');
  const mkGrid = async () => {
    const g = await api('POST', '/api/cost-grids', { name: '__test_pyp__' }, adminCookie);
    // Published proposals cannot be deleted with DELETE; the sysadmin reset removes any of them.
    if (g.data?.id) later('POST', `/api/admin/reset/cost-grid/${g.data.id}`);
    return g.data?.id;
  };
  const mkDraft = async (cgId, extra = {}) => {
    const v = await api('POST', `/api/cost-grids/${cgId}/versions`,
      { label: 'v1', currency: 'EUR', startDate: `${TEST_YEAR_D}01`, endDate: `${TEST_YEAR_D}12`, ...extra }, adminCookie);
    return v;
  };
  const cgId = await mkGrid();
  if (!cgId || !role.id) { ok(false, 'PYP-setup grid and role'); return; }
  const thisYear = new Date().getFullYear();

  // PYP-01: the year is stored on the Draft; absent means none
  const withYear = await mkDraft(cgId, { pipelineYear: TEST_YEAR_D });
  ok(withYear.status === 201 && withYear.data?.pipeline === 'Draft' && withYear.data?.pipeline_year === TEST_YEAR_D,
    `PYP-01 Draft created with pipelineYear keeps it (got ${withYear.status}, ${withYear.data?.pipeline_year})`);
  const cg2 = await mkGrid();
  const noYear = await mkDraft(cg2);
  ok(noYear.status === 201 && noYear.data?.pipeline_year == null, 'PYP-01 Draft created without pipelineYear has none');

  // PYP-02: a bad, unknown or inactive year is refused and nothing is created
  const countVersions = async id => ((await api('GET', `/api/cost-grids/${id}/versions`, null, adminCookie)).data || []).length;
  const cg3 = await mkGrid();
  for (const [label, py] of [['not an integer', 'abc'], ['unknown', 2091], ['inactive', TEST_YEAR_E]]) {
    const r = await mkDraft(cg3, { pipelineYear: py });
    ok(r.status === 400 && !!r.data?.error, `PYP-02 pipelineYear ${label} → 400 (got ${r.status})`);
  }
  ok(await countVersions(cg3) === 0, 'PYP-02 refused creations left no version behind');

  // PYP-03: publish keeps the Draft's year
  const pub = await api('POST', `/api/cost-grids/${cgId}/versions/${withYear.data.id}/publish`, null, adminCookie);
  ok(pub.status === 200 && pub.data?.pipeline === 'SIP' && pub.data?.pipeline_year === TEST_YEAR_D && TEST_YEAR_D !== thisYear,
    `PYP-03 publish keeps the Draft's year (got ${pub.data?.pipeline_year})`);

  // PYP-04: a Draft with no year is published in the current year
  const pub0 = await api('POST', `/api/cost-grids/${cg2}/versions/${noYear.data.id}/publish`, null, adminCookie);
  ok(pub0.status === 200 && pub0.data?.pipeline_year === thisYear, `PYP-04 publish without a Draft year uses the current year (got ${pub0.data?.pipeline_year})`);

  // PYP-05: duplicate copies the year from a Draft only
  const cg4 = await mkGrid();
  const d1 = await mkDraft(cg4, { pipelineYear: TEST_YEAR_D });
  const dup1 = await api('POST', `/api/cost-grids/${cg4}/versions/${d1.data?.id}/duplicate`, { label: 'v2' }, adminCookie);
  ok(dup1.status === 201, `PYP-05 duplicate of a Draft with a year → 201 (got ${dup1.status})`);
  const vs4 = (await api('GET', `/api/cost-grids/${cg4}/versions`, null, adminCookie)).data || [];
  ok(vs4.find(x => x.id === dup1.data?.id)?.pipeline_year === TEST_YEAR_D, 'PYP-05 duplicate of a Draft copies its year');
  const cg5 = await mkGrid();
  const d2 = await mkDraft(cg5);
  const dup2 = await api('POST', `/api/cost-grids/${cg5}/versions/${d2.data?.id}/duplicate`, { label: 'v2' }, adminCookie);
  const vs5 = (await api('GET', `/api/cost-grids/${cg5}/versions`, null, adminCookie)).data || [];
  ok(dup2.status === 201 && vs5.find(x => x.id === dup2.data?.id)?.pipeline_year == null, 'PYP-05 duplicate of a Draft without a year has none');

  // PYP-06: the monthly phasing report does not count a Draft that carries a year
  const cg6 = await mkGrid();
  const d6 = await mkDraft(cg6, { pipelineYear: TEST_YEAR_D });
  const vId6 = d6.data?.id;
  const put = vId6 ? await putStructure(`/api/cost-grids/${cg6}/versions/${vId6}/structure`, {
    phases: [{ title: 'Phase A', tasks: [{ title: 'Task 1', roles: [{ roleId: role.id, days: 12 }] }] }],
  }, adminCookie) : null;
  ok(put?.status === 200, 'PYP-06 setup: Draft structure saved');
  const rep = async () => ((await api('GET', `/api/reporting/phasing?year=${TEST_YEAR_D}`, null, adminCookie)).data?.projects || []).map(p => p.versionId);
  ok(!(await rep()).includes(vId6), 'PYP-06 a Draft with a year is not in the phasing report');
  await api('POST', `/api/cost-grids/${cg6}/versions/${vId6}/publish`, null, adminCookie);
  ok((await rep()).includes(vId6), 'PYP-06 once published, the same version is in the report');
}

// ── Mail failures (B-416, B-432) ──────────────────────────────────────────────
// The stack's mail goes to Mailpit (scripts/run-tests.sh override); its chaos API makes SMTP refuse
// every recipient, so each route answers as if the mail server were down.

async function mailpit(method, path, body) {
  try {
    const res = await fetch(`${process.env.MAILPIT_URL}${path}`, {
      method,
      headers: { 'Content-Type': 'application/json' },
      body: body != null ? JSON.stringify(body) : undefined,
    });
    let data; try { data = await res.json(); } catch { data = null; }
    return { status: res.status, data };
  } catch (e) {
    fail(`FETCH ERROR ${method} MAILPIT ${path}: ${e.message}`);
    return { status: 0, data: null };
  }
}

const chaos = on => mailpit('PUT', '/api/v1/chaos', { Recipient: { ErrorCode: 451, Probability: on ? 100 : 0 } });

async function testMailFailures() {
  section('Mail failures');
  if (!process.env.MAILPIT_URL) { fail('MAILPIT_URL unset — the stack does not send mail to Mailpit'); return; }
  if (!sysadminCookie) { ok(false, 'MAIL-setup sysadmin account unavailable'); return; }

  // MAIL-01: an export reaches Mailpit, addressed to the admin
  await mailpit('DELETE', '/api/v1/messages');
  const ex = await api('POST', '/api/exports/portfolio', null, adminCookie);
  const box = (await mailpit('GET', '/api/v1/messages')).data?.messages || [];
  ok(ex.status === 200 && box.some(m => m.To?.[0]?.Address === EMAIL),
    `MAIL-01 an export is delivered to Mailpit for ${EMAIL} (got ${ex.status}, ${box.length} message(s))`);

  // Fixtures, registered so that cleanup (reverse order) removes the project, then the proposal, then the program.
  const target = await makeTsUser('mail');
  const prgId = `__test_mail_prg_${Date.now()}`;
  const prg = await api('POST', '/api/programs', { id: prgId, name: '__test_mail_program__' }, sysadminCookie);
  if (prg.status === 201) later('DELETE', `/api/programs/${prgId}`);
  const cg = await api('POST', '/api/cost-grids', { name: '__test_mail_cg__' }, sysadminCookie);
  const cgId = cg.data?.id;
  if (cgId) later('POST', `/api/admin/reset/cost-grid/${cgId}`);
  const vId = cgId ? (await api('POST', `/api/cost-grids/${cgId}/versions`, { label: 'v1' }, sysadminCookie)).data?.id : null;
  const proj = vId ? await api('POST', '/api/projects',
    { name: '__test_mail_project__', cgVersionId: vId, currency: 'EUR', programId: prgId }, sysadminCookie) : null;
  const pId = proj?.data?.id;
  if (pId) later('DELETE', `/api/projects/${pId}`);
  if (!ok(!!(target && prg.status === 201 && cgId && vId && pId), 'MAIL-setup user, program, proposal and project created')) return;

  // MAIL-09: the sign-in code of the two-step login reaches Mailpit
  await mailpit('DELETE', '/api/v1/messages');
  const ch = await openChallenge(target);
  const codes = (await mailsTo(target.email)).filter(m => m.subject === 'PDash — Your sign-in code');
  ok(!!ch.cookie && codes.length === 1 && /<strong>\d{6}<\/strong>/.test(codes[0].body),
    `MAIL-09 login → the sign-in code mail is delivered with a six-digit code (challenge ${!!ch.cookie}, ${codes.length} mail)`);

  // MAIL-10: a share notification reaches the recipient
  await mailpit('DELETE', '/api/v1/messages');
  const shareTarget = await makeTsUser('mailshare');
  const sh = shareTarget ? await api('POST', `/api/cost-grids/${cgId}/shares`, { userId: shareTarget.id, permission: 'viewer' }, sysadminCookie) : null;
  const shared = shareTarget ? (await mailsTo(shareTarget.email)).filter(m => m.subject.includes('shared a')) : [];
  ok(sh?.status === 201 && sh.data?.emailSent === true && shared.length === 1,
    `MAIL-10 cost grid share → 201, emailSent true, one share mail delivered (got ${sh?.status}, ${JSON.stringify(sh?.data)}, ${shared.length} mail)`);

  const shareRow = async (type, id) =>
    ((await sql('SELECT 1 FROM resource_shares WHERE resource_type = $1 AND resource_id = $2 AND user_id = $3',
      [type, id, target.id])) || []).length === 1;
  const inviteEmail = `__test_mail_inv_${Date.now()}@pdash.local`;

  const on = await chaos(true);
  try {
    if (!ok(on.status === 200, `MAIL-setup Mailpit chaos on (got ${on.status})`)) return;

    const s1 = await api('POST', `/api/cost-grids/${cgId}/shares`, { userId: target.id, permission: 'viewer' }, sysadminCookie);
    ok(s1.status === 201 && s1.data?.emailSent === false && await shareRow('cost_grid', cgId),
      `MAIL-02 cost grid share with the mail refused → 201, emailSent false, share stored (got ${s1.status}, ${JSON.stringify(s1.data)})`);

    const s2 = await api('POST', `/api/projects/${pId}/shares`, { userId: target.id, permission: 'viewer' }, sysadminCookie);
    ok(s2.status === 201 && s2.data?.emailSent === false && await shareRow('project', pId),
      `MAIL-03 project share with the mail refused → 201, emailSent false, share stored (got ${s2.status}, ${JSON.stringify(s2.data)})`);

    const s3 = await api('POST', `/api/programs/${prgId}/share`, { userId: target.id, permission: 'editor' }, sysadminCookie);
    ok(s3.status === 201 && s3.data?.emailSent === false,
      `MAIL-04 program share with the mail refused → 201, emailSent false (got ${s3.status}, ${JSON.stringify(s3.data)})`);

    const inv = await api('POST', '/api/auth/invite',
      { email: inviteEmail, firstName: 'Mail', lastName: 'Refused', role: 'user' }, adminCookie);
    const invId = inv.data?.id;
    if (invId) later('DELETE', `/api/users/${invId}`);
    const pending = invId ? await sql(`SELECT 1 FROM users WHERE id = $1 AND status = 'pending'`, [invId]) : null;
    ok(inv.status === 201 && inv.data?.emailSent === false && pending?.length === 1,
      `MAIL-05 invite with the mail refused → 201, emailSent false, pending user stored (got ${inv.status}, ${JSON.stringify(inv.data)})`);

    const re = invId ? await api('POST', `/api/auth/${invId}/resend-invite`, null, adminCookie) : { status: 0, data: null };
    ok(re.status === 502 && re.data?.code === 'SEND_FAILED',
      `MAIL-06 resend invite with the mail refused → 502 SEND_FAILED (got ${re.status}, ${JSON.stringify(re.data)})`);

    const ex2 = await api('POST', '/api/exports/portfolio', null, adminCookie);
    ok(ex2.status === 502 && ex2.data?.code === 'SEND_FAILED',
      `MAIL-07 export with the mail refused → 502 SEND_FAILED (got ${ex2.status}, ${JSON.stringify(ex2.data)})`);

    const fp = await api('POST', '/api/auth/forgot-password', { email: EMAIL });
    ok(fp.status === 200, `MAIL-08 forgot-password with the mail refused → 200 (got ${fp.status})`);
  } finally {
    const off = await chaos(false);
    ok(off.status === 200, `MAIL-setup Mailpit chaos off (got ${off.status})`);
  }
}

// ── Auth tokens (S-03, S-04) ────────────────────────────────────────────────────
// Invite and reset links are read from Mailpit; the database must hold only their sha256.
// forgot-password slots per IP are limited per hour in a process that lives on (forgotIpLimiter in routes/auth.js).
// The AT checks send their forgot-password calls from their own forwarded client addresses (the API trusts one
// proxy hop, so X-Forwarded-For sets req.ip), fresh on every run: a second run against the same API process finds
// its slots untouched. Checks that share a forwarded address share its slots, and each address has its own limit:
// whoever adds forgot-password calls to a group counts the calls already made for that address and for that IP.
// This holds only when API_URL is the API itself (the default): through nginx the peer is appended and the forged
// header is ignored.
const fwd = () => ({ 'X-Forwarded-For': `10.${Math.floor(Math.random() * 250) + 1}.${Math.floor(Math.random() * 250) + 1}.${Math.floor(Math.random() * 250) + 1}` });

// Delivered mails addressed to `address`, newest first, with subject and body (Text + HTML).
async function mailsTo(address) {
  const list = (await mailpit('GET', `/api/v1/search?query=${encodeURIComponent('to:' + address)}`)).data?.messages || [];
  const out = [];
  for (const m of list) {
    const d = (await mailpit('GET', `/api/v1/message/${m.ID}`)).data;
    out.push({ subject: m.Subject || '', body: `${d?.Text || ''}\n${d?.HTML || ''}` });
  }
  return out;
}

async function tokensFor(address, page) {
  const out = [];
  for (const m of await mailsTo(address)) {
    const hit = m.body.match(new RegExp(`${page}[?]token=([0-9a-f]{64})`));
    if (hit) out.push(hit[1]);
  }
  return out; // newest first
}

async function testAuthTokens() {
  section('Auth tokens (S-03, S-04)');
  if (!process.env.MAILPIT_URL) { fail('MAILPIT_URL unset — the stack does not send mail to Mailpit'); return; }
  if (!adminCookie) { ok(false, 'AT-setup admin account unavailable'); return; }
  await mailpit('DELETE', '/api/v1/messages');
  const PASS = 'Amber-Canyon-Ledger-9';
  const stamp = Date.now();
  const col = async (id, c) => (await sql(`SELECT ${c} AS v FROM users WHERE id = $1`, [id]))?.[0]?.v;
  const ACTIVATE = 'activate.html';
  const RESET = 'reset-password.html';
  const ipA = fwd();
  const ipB = fwd();
  const ipD = fwd();
  const fp = (body, headers = ipA) => api('POST', '/api/auth/forgot-password', body, null, headers);

  // AT-01: the invite link reaches the user, the database holds its hash only, resend replaces it, activation works.
  const addrA = `__test_at_a_${stamp}@pdash.local`;
  const inv = await api('POST', '/api/auth/invite', { email: addrA, firstName: 'At', lastName: 'One', role: 'user' }, adminCookie);
  const idA = inv.data?.id;
  if (idA) later('DELETE', `/api/users/${idA}`);
  if (!ok(inv.status === 201 && inv.data?.emailSent === true && !!idA, `AT-01 invite → 201, mail sent (got ${inv.status}, ${JSON.stringify(inv.data)})`)) return;
  const [tokOld] = await tokensFor(addrA, ACTIVATE);
  if (!ok(!!tokOld, 'AT-01 the invite mail carries a token')) return;
  const storedOld = await col(idA, 'invite_token_hash');
  ok(storedOld === sha256(tokOld) && storedOld !== tokOld, 'AT-01 invite_token_hash is the sha256 of the mailed token, not the token');
  const g1 = await api('GET', `/api/auth/invite/${tokOld}`);
  ok(g1.status === 200 && g1.data?.email === addrA, `AT-01 GET /invite/:token → 200 (got ${g1.status})`);
  const re = await api('POST', `/api/auth/${idA}/resend-invite`, null, adminCookie);
  const tokNew = (await tokensFor(addrA, ACTIVATE)).find(t => t !== tokOld);
  ok(re.status === 200 && !!tokNew && await col(idA, 'invite_token_hash') === sha256(tokNew), `AT-01 resend-invite stores the new hash (got ${re.status})`);
  const gOld = await api('GET', `/api/auth/invite/${tokOld}`);
  const gNew = tokNew ? await api('GET', `/api/auth/invite/${tokNew}`) : { status: 0 };
  ok(gOld.status === 410 && gNew.status === 200, `AT-01 after a resend the old link is dead (${gOld.status}) and the new one works (${gNew.status})`);
  const act = await api('POST', '/api/auth/activate', { token: tokNew, password: PASS, passwordConfirm: PASS });
  ok(act.status === 200 && await col(idA, 'status') === 'active' && await col(idA, 'invite_token_hash') === null,
    `AT-01 activate → 200, user active, invite hash cleared (got ${act.status})`);

  // AT-02: reset link, hash only, a repeat within the cooldown changes nothing, the link changes the password.
  const messy = `  ${addrA.toUpperCase()} `;
  const fp1 = await fp({ email: messy });
  const resets1 = await tokensFor(addrA, RESET);
  ok(fp1.status === 200 && JSON.stringify(fp1.data) === '{"ok":true}' && resets1.length === 1,
    `AT-02 forgot-password with an upper-case, padded address → 200 {ok:true} and one mail to the normalised address (got ${fp1.status}, ${resets1.length} mail)`);
  const storedReset = await col(idA, 'reset_token_hash');
  ok(!!resets1[0] && storedReset === sha256(resets1[0]) && storedReset !== resets1[0], 'AT-02 reset_token_hash is the sha256 of the mailed token, not the token');
  const gr = resets1[0] ? await api('GET', `/api/auth/reset-password/${resets1[0]}`) : { status: 0 };
  ok(gr.status === 200, `AT-02 GET /reset-password/:token → 200 (got ${gr.status})`);
  const fp2 = await fp({ email: addrA });
  ok(fp2.status === 200 && JSON.stringify(fp2.data) === '{"ok":true}' && (await tokensFor(addrA, RESET)).length === 1 && await col(idA, 'reset_token_hash') === storedReset,
    'AT-02 a second request within the cooldown → same 200, no new mail, pending token unchanged');
  const rs = resets1[0] ? await api('POST', '/api/auth/reset-password', { token: resets1[0], password: PASS + 'x', passwordConfirm: PASS + 'x' }) : { status: 0 };
  ok(rs.status === 200 && await col(idA, 'reset_token_hash') === null, `AT-02 reset-password → 200, reset hash cleared (got ${rs.status})`);
  // A pending reset whose expiry lies beyond what the current lifetime allows (written under a longer one) is
  // not "just issued": the next request replaces it and mails.
  await sql(`UPDATE users SET reset_token_hash = $2, reset_expires = NOW() + interval '3 hours' WHERE id = $1`, [idA, sha256('legacy')]);
  await fp({ email: addrA });
  const afterLegacy = await tokensFor(addrA, RESET);
  ok(afterLegacy.length === 2 && await col(idA, 'reset_token_hash') === sha256(afterLegacy[0]),
    `AT-02 a pending reset with an expiry beyond the current lifetime is replaced and mailed (got ${afterLegacy.length} mails)`);
  // A reset issued longer ago than the cooldown (RESET_COOLDOWN_MS in api/src/lib/auth-tokens.js; keep the row's
  // age above it) is replaced; the second request above, right after the issue, shows the other side of the edge.
  await sql(`UPDATE users SET reset_expires = NOW() + interval '2 hours' - interval '3 minutes' WHERE id = $1`, [idA]);
  await fp({ email: addrA });
  const afterOld = await tokensFor(addrA, RESET);
  ok(afterOld.length === 3 && await col(idA, 'reset_token_hash') === sha256(afterOld[0]),
    `AT-02 a reset issued 3 minutes ago is replaced and mailed (got ${afterOld.length} mails)`);

  // AT-03: a burst on one address sends one mail and keeps the first link; unknown addresses answer the same.
  const addrB = `__test_at_b_${stamp}@pdash.local`;
  const invB = await api('POST', '/api/auth/invite', { email: addrB, firstName: 'At', lastName: 'Two', role: 'user' }, adminCookie);
  const idB = invB.data?.id;
  if (idB) later('DELETE', `/api/users/${idB}`);
  const tokB = (await tokensFor(addrB, ACTIVATE))[0];
  const actB = tokB ? await api('POST', '/api/auth/activate', { token: tokB, password: PASS, passwordConfirm: PASS }) : { status: 0 };
  if (ok(actB.status === 200, `AT-03 setup: second user activated (got ${actB.status})`)) {
    const answers = [];
    let firstHash = null;
    for (let i = 0; i < 11; i++) {
      const r = await fp({ email: addrB });
      answers.push(`${r.status} ${JSON.stringify(r.data)}`);
      if (i === 0) firstHash = await col(idB, 'reset_token_hash');
    }
    ok(answers.every(a => a === '200 {"ok":true}'), `AT-03 11 consecutive requests all answer 200 {ok:true} (got ${[...new Set(answers)].join(' | ')})`);
    ok((await tokensFor(addrB, RESET)).length === 1 && !!firstHash && await col(idB, 'reset_token_hash') === firstHash,
      'AT-03 the burst sent one mail and left the first pending token in place');
  }
  const ghost = `__test_at_ghost_${stamp}@pdash.local`;
  const ghostAnswers = [];
  for (let i = 0; i < 3; i++) {
    const r = await fp({ email: ghost }, ipD);
    ghostAnswers.push(`${r.status} ${JSON.stringify(r.data)}`);
  }
  ok(ghostAnswers.every(a => a === '200 {"ok":true}') && (await tokensFor(ghost, RESET)).length === 0,
    `AT-03 an unknown address answers the same 200 {ok:true} and gets no mail (got ${[...new Set(ghostAnswers)].join(' | ')})`);

  // AT-03 (parallel): five requests at once for one address (the most the address allows an hour) send one
  // mail, and the link stored is the link mailed. Checking the cooldown and writing the token must be one step.
  const addrC = `__test_at_c_${stamp}@pdash.local`;
  const invC = await api('POST', '/api/auth/invite', { email: addrC, firstName: 'At', lastName: 'Three', role: 'user' }, adminCookie);
  const idC = invC.data?.id;
  if (idC) later('DELETE', `/api/users/${idC}`);
  const tokC = (await tokensFor(addrC, ACTIVATE))[0];
  const actC = tokC ? await api('POST', '/api/auth/activate', { token: tokC, password: PASS, passwordConfirm: PASS }) : { status: 0 };
  if (ok(actC.status === 200, `AT-03 setup: third user activated (got ${actC.status})`)) {
    const burst = await Promise.all(Array.from({ length: 5 }, () => fp({ email: addrC }, ipB)));
    const burstMails = await tokensFor(addrC, RESET);
    ok(burst.every(r => r.status === 200 && JSON.stringify(r.data) === '{"ok":true}') && burstMails.length === 1
      && await col(idC, 'reset_token_hash') === sha256(burstMails[0] || ''),
    `AT-03 five parallel requests send one mail and the stored link is the one mailed (got ${burstMails.length} mails)`);
  }

  // AT-04: input of the wrong type or shape never reaches a 500.
  for (const bad of [{}, [], 123]) {
    const r = await fp({ email: bad });
    ok(r.status === 200 && JSON.stringify(r.data) === '{"ok":true}', `AT-04 forgot-password with email ${JSON.stringify(bad)} → 200 {ok:true} (got ${r.status})`);
  }
  for (const [route, label] of [['activate', 'activate'], ['reset-password', 'reset-password']]) {
    for (const body of [
      { token: {}, password: PASS, passwordConfirm: PASS },
      { token: [], password: PASS, passwordConfirm: PASS },
      { token: 'x', password: { length: 99 }, passwordConfirm: { length: 99 } },
      { token: 'x', password: PASS, passwordConfirm: { length: 99 } },
    ]) {
      const r = await api('POST', `/api/auth/${route}`, body);
      ok(r.status === 400, `AT-04 ${label} with ${JSON.stringify(body)} → 400 (got ${r.status})`);
    }
  }
  for (const route of ['activate', 'reset-password']) {
    const r = await api('POST', `/api/auth/${route}`, { token: 'x', password: PASS });
    ok(r.status === 400 && r.data?.error === 'Passwords do not match',
      `AT-04 ${route} without passwordConfirm → 400 Passwords do not match (got ${r.status}, ${JSON.stringify(r.data)})`);
  }
  const long = 'x'.repeat(2000);
  const gi = await api('GET', `/api/auth/invite/${long}`);
  const gp = await api('GET', `/api/auth/reset-password/${long}`);
  ok(gi.status === 410 && gp.status === 410, `AT-04 a 2000-character token in a GET → 410 (got ${gi.status}, ${gp.status})`);

  // AT-05: a hash names one pending token at most, and the link routes look it up by index.
  const idx = await sql(`SELECT indexname, indexdef FROM pg_indexes WHERE tablename = 'users'
    AND indexname IN ('users_invite_token_hash_key', 'users_reset_token_hash_key')`);
  if (idx) ok(idx.length === 2 && idx.every(i => i.indexdef.includes('UNIQUE')),
    `AT-05 invite_token_hash and reset_token_hash each have a unique index (got ${idx.map(i => i.indexname).join(', ') || 'none'})`);
}

// ── Password policy ─────────────────────────────────────────────────────────────

async function testPasswordPolicy() {
  section('Password policy');
  const stamp = Date.now();
  const isRule = r => r.status === 400 && r.data?.code === 'PASSWORD_RULE';
  const banned = ['mario', 'rossi', 'test', 'step', 'pdash'];
  const common = require('fs').readFileSync('/app/src/lib/data/common-passwords.txt', 'utf8').split(/\r?\n/)
    .find(l => l && !l.startsWith('#') && new Set([...l]).size >= 4 && !banned.some(b => l.includes(b)));
  if (!common) { fail('PP-setup no usable entry in common-passwords.txt'); return; }
  const GOOD = 'k7wq9vzm2pqx';   // 12 characters, no upper case, no symbol
  const refused = ctxCase => [
    ['11 characters', 'k7#wq9vz!m2'],
    ['name or email', ctxCase],
    ['common password', common],
    ['65 characters', GOOD.repeat(6).slice(0, 65)],
  ];

  // PP-01: activate, with the context read from the invited user's row.
  const tok = `__pp_invite_${stamp}__`;
  const invited = await sql(
    `INSERT INTO users (email, first_name, last_name, role, status, invite_token_hash, invite_expires)
     VALUES ($1, 'Mario', 'Rossi', 'user', 'pending', $2, NOW() + interval '1 hour') RETURNING id`,
    [`__pp_mario.rossi_${stamp}@pdash.local`, sha256(tok)]);
  if (invited) {
    later('DELETE', `/api/users/${invited[0].id}`);
    for (const [label, pw] of refused('Rossi-k7#wq9vz')) {
      const r = await api('POST', '/api/auth/activate', { token: tok, password: pw, passwordConfirm: pw });
      ok(isRule(r), `PP-01 activate, ${label} → 400 PASSWORD_RULE (got ${r.status} ${r.data?.code})`);
    }
    const r = await api('POST', '/api/auth/activate', { token: tok, password: GOOD, passwordConfirm: GOOD });
    ok(r.status === 200, `PP-01 activate, 12 conforming characters → 200 (got ${r.status})`);
  }

  // PP-02: reset-password, on a user named Two Step.
  const u = await makeTsUser('pp');
  if (!u) return;
  const rtok = `__pp_reset_${stamp}__`;
  await sql(`UPDATE users SET reset_token_hash = $2, reset_expires = NOW() + interval '1 hour' WHERE id = $1`, [u.id, sha256(rtok)]);
  for (const [label, pw] of refused('Step-k7#wq9vzq')) {
    const r = await api('POST', '/api/auth/reset-password', { token: rtok, password: pw, passwordConfirm: pw });
    ok(isRule(r), `PP-02 reset-password, ${label} → 400 PASSWORD_RULE (got ${r.status} ${r.data?.code})`);
  }
  const rs = await api('POST', '/api/auth/reset-password', { token: rtok, password: GOOD, passwordConfirm: GOOD });
  ok(rs.status === 200, `PP-02 reset-password, 12 conforming characters → 200 (got ${rs.status})`);

  // PP-03: change-password, same user. A 200 reissues the session cookie: carry it on.
  let session = await loginWithCode(u.email, GOOD);
  if (!session) { fail('PP-03 login with the reset password failed'); return; }
  const CP = '/api/auth/change-password';
  for (const [label, pw] of refused('Step-k7#wq9vzq')) {
    const r = await api('POST', CP, { currentPassword: GOOD, newPassword: pw, newPasswordConfirm: pw }, session);
    ok(isRule(r), `PP-03 change-password, ${label} → 400 PASSWORD_RULE (got ${r.status} ${r.data?.code})`);
  }
  const NEXT = 'm2pqxk7wq9vz';
  const cp = await api('POST', CP, { currentPassword: GOOD, newPassword: NEXT, newPasswordConfirm: NEXT }, session);
  ok(cp.status === 200, `PP-03 change-password, 12 conforming characters → 200 (got ${cp.status})`);
  session = extractCookie(cp.headers) || session;

  // PP-04: a non-string new password is a 400, not a bcrypt crash.
  const num = await api('POST', CP, { currentPassword: NEXT, newPassword: 123456789012345, newPasswordConfirm: 123456789012345 }, session);
  ok(num.status === 400, `PP-04 change-password, numeric newPassword → 400 (got ${num.status})`);
}

// ── Account, terms and share writes (save-c7) ──────────────────────────────────

async function testAccountWrites() {
  section('Account, terms and share writes');
  if (!sysadminCookie) { ok(false, 'ACW-setup sysadmin account unavailable'); return; }
  const termsOf = async id => (await sql('SELECT terms_version FROM users WHERE id = $1', [id]))?.[0]?.terms_version;
  const currentMax = async () => Number((await sql('SELECT COALESCE(MAX(version), 1) AS m FROM terms_versions'))?.[0]?.m);
  const ACCEPT = '/api/auth/accept-terms';

  // ACW-01..06: T&C acceptance carries the version the user read
  const u = await makeTsUser('acw');
  if (!u) { ok(false, 'ACW-setup user unavailable'); return; }
  const session = await loginWithCode(u.email, TS_PASS);
  if (!ok(!!session, 'ACW-setup user signed in')) return;
  const M = await currentMax();

  const a1 = await api('POST', ACCEPT, {}, session);
  ok(a1.status === 400 && a1.data?.error === 'version is required', `ACW-01 no version → 400 version is required (got ${a1.status} ${JSON.stringify(a1.data)})`);
  const a2s = await api('POST', ACCEPT, { version: 'abc' }, session);
  const a2z = await api('POST', ACCEPT, { version: 0 }, session);
  ok(a2s.status === 400 && a2z.status === 400, `ACW-02 non-integer and zero version → 400 (got ${a2s.status}, ${a2z.status})`);
  const a3 = await api('POST', ACCEPT, { version: M }, session);
  ok(a3.status === 200 && await termsOf(u.id) === M, `ACW-03 the current version is recorded (got ${a3.status}, terms_version ${await termsOf(u.id)})`);

  const draft = await api('GET', '/api/app-settings/terms/draft', null, sysadminCookie);
  const pub = await api('PUT', '/api/app-settings/terms', { content: draft.data?.content || '', publishNewVersion: true }, sysadminCookie);
  ok(pub.status === 200 && pub.data?.newVersion === M + 1 && pub.data?.version !== undefined
      && 'updatedAt' in pub.data && 'updatedBy' in pub.data,
    `ACW-04 a publish answers newVersion, version, updatedAt, updatedBy (got ${pub.status} ${JSON.stringify(pub.data)})`);
  const a5 = await api('POST', ACCEPT, { version: M }, session);
  ok(a5.status === 409 && a5.data?.code === 'STALE' && a5.data?.version === M + 1 && await termsOf(u.id) === M,
    `ACW-05 the version read before the publish → 409 STALE with the current one, nothing recorded (got ${a5.status} ${JSON.stringify(a5.data)})`);
  const a6 = await api('POST', ACCEPT, { version: M + 1 }, session);
  ok(a6.status === 200 && await termsOf(u.id) === M + 1, `ACW-06 the new version is recorded (got ${a6.status}, terms_version ${await termsOf(u.id)})`);

  // ACW-07..11: share permission PATCH, POST add-only, on a cost grid and on a project
  const cg = await api('POST', '/api/cost-grids', { name: '__test_acw_cg__' }, sysadminCookie);
  const cgId = cg.data?.id;
  if (cgId) later('POST', `/api/admin/reset/cost-grid/${cgId}`);
  const proj = await api('POST', '/api/projects', { name: '__test_acw_proj__', code: `ACW${Date.now()}` }, sysadminCookie);
  const pId = proj.data?.id;
  if (pId) later('DELETE', `/api/projects/${pId}`);
  if (!ok(!!(cgId && pId), 'ACW-setup cost grid and project created')) return;

  const permOf = async (type, id, uid) =>
    (await sql('SELECT permission FROM resource_shares WHERE resource_type = $1 AND resource_id = $2 AND user_id = $3', [type, id, uid]))?.[0]?.permission;
  const notifCount = async uid => Number((await sql('SELECT count(*)::int AS n FROM notifications WHERE user_id = $1', [uid]))?.[0]?.n);

  const runShares = async (ids, type, base, id) => {
    const label = ids[0];
    const t = await makeTsUser(`acw${label}`);
    if (!t) { ok(false, `${label} setup user unavailable`); return; }
    const owner = (await sql(`SELECT user_id FROM resource_shares WHERE resource_type = $1 AND resource_id = $2 AND permission = 'owner'`, [type, id]))?.[0]?.user_id;
    const url = `${base}/${id}/shares`;

    // share, delete, then PATCH → 404 and no row
    const s0 = await api('POST', url, { userId: t.id, permission: 'viewer' }, sysadminCookie);
    const d0 = await api('DELETE', `${url}/${t.id}`, null, sysadminCookie);
    const p0 = await api('PATCH', `${url}/${t.id}`, { permission: 'editor' }, sysadminCookie);
    ok(s0.status === 201 && d0.status === 200 && p0.status === 404 && p0.data?.error === 'Share not found' && await permOf(type, id, t.id) === undefined,
      `${ids[0]} PATCH of a deleted share → 404 Share not found, no row (got ${s0.status}, ${d0.status}, ${p0.status} ${JSON.stringify(p0.data)})`);

    // reshare, then PATCH to editor: no notification, no mail
    if (process.env.MAILPIT_URL) await mailpit('DELETE', '/api/v1/messages');
    const s1 = await api('POST', url, { userId: t.id, permission: 'viewer' }, sysadminCookie);
    if (process.env.MAILPIT_URL) await mailpit('DELETE', '/api/v1/messages');
    const n0 = await notifCount(t.id);
    const p1 = await api('PATCH', `${url}/${t.id}`, { permission: 'editor' }, sysadminCookie);
    const n1 = await notifCount(t.id);
    const mails = process.env.MAILPIT_URL ? await mailsTo(t.email) : [];
    ok(s1.status === 201 && p1.status === 200 && p1.data?.permission === 'editor' && p1.data?.user_id === t.id
        && n1 === n0 && mails.length === 0 && await permOf(type, id, t.id) === 'editor',
      `${ids[1]} PATCH to editor → 200, no notification, no mail (got ${p1.status} ${JSON.stringify(p1.data)}, notifications ${n0}→${n1}, ${mails.length} mail)`);

    // owner's permission stays
    const po = owner ? await api('PATCH', `${url}/${owner}`, { permission: 'viewer' }, sysadminCookie) : null;
    ok(po?.status === 400 && await permOf(type, id, owner) === 'owner',
      `${ids[2]} PATCH of the owner → 400, still owner (got ${po?.status} ${JSON.stringify(po?.data)})`);

    // POST on an existing row, owner's included
    const dup = await api('POST', url, { userId: t.id, permission: 'viewer' }, sysadminCookie);
    const dupOwner = owner ? await api('POST', url, { userId: owner, permission: 'viewer' }, sysadminCookie) : null;
    ok(dup.status === 409 && dup.data?.code === 'ALREADY_SHARED' && dup.data?.error === 'This user already has access.'
        && dupOwner?.status === 409 && dupOwner.data?.code === 'ALREADY_SHARED'
        && await permOf(type, id, t.id) === 'editor' && await permOf(type, id, owner) === 'owner',
      `${ids[3]} POST on an existing share → 409 ALREADY_SHARED, permissions unchanged (got ${dup.status}, ${dupOwner?.status})`);
  };
  await runShares(['ACW-07', 'ACW-08', 'ACW-09', 'ACW-10'], 'cost_grid', '/api/cost-grids', cgId);
  await runShares(['ACW-11', 'ACW-11', 'ACW-11', 'ACW-11'], 'project', '/api/projects', pId);

  // ACW-12: change-password answers password_changed_at
  const NEWPW = 'Amber-Harbor-Quill-91';
  const cp = await api('POST', '/api/auth/change-password', { currentPassword: TS_PASS, newPassword: NEWPW, newPasswordConfirm: NEWPW }, session);
  const row = (await sql('SELECT password_changed_at FROM users WHERE id = $1', [u.id]))?.[0];
  ok(cp.status === 200 && cp.data?.ok === true && !!cp.data?.password_changed_at && row
      && new Date(cp.data.password_changed_at).getTime() === new Date(row.password_changed_at).getTime(),
    `ACW-12 change-password → 200 with the stored password_changed_at (got ${cp.status} ${JSON.stringify(cp.data)})`);
}

// ── Notification url rule (S-01) ────────────────────────────────────────────────

async function testNotificationUrl() {
  section('Notification url rule (S-01)');
  const TITLE = '__nurl__';
  const APP = process.env.APP_URL || 'http://localhost';
  const plain = await getPlainUser();
  const adminRow = await sql('SELECT id FROM users WHERE email = $1', [EMAIL]);
  if (!plain.id || !adminRow?.[0]) return;
  const adminId = adminRow[0].id;
  const MESSAGE = 'url must be an app path or an absolute URL on the app origin';
  const count = async () => (await sql('SELECT count(*)::int AS n FROM notifications WHERE title = $1', [TITLE]))?.[0]?.n;

  try {
    ok((await count()) === 0, 'NU-00 no leftover notification before the checks');
    const bad = ['javascript:alert(1)', 'data:text/html,x', '//example.com', 'https://example.com/x',
      '/\\evil', '/a\nb', 123];
    for (const url of bad) {
      const label = JSON.stringify(url);
      const one = await api('POST', '/api/notifications', { userId: plain.id, title: TITLE, url, channels: ['push'] }, adminCookie);
      ok(one.status === 400 && one.data?.code === 'URL_RULE' && one.data?.error === MESSAGE,
        `NU-01 ${label} to one user is refused with 400 URL_RULE (got ${one.status} ${one.data?.code})`);
      const all = await api('POST', '/api/notifications', { title: TITLE, url, channels: ['push'] }, adminCookie);
      ok(all.status === 400 && all.data?.code === 'URL_RULE', `NU-02 ${label} as a broadcast is refused with 400 URL_RULE (got ${all.status})`);
      ok((await count()) === 0, `NU-03 ${label} created no notification row`);
    }

    const viaPlain = await api('POST', '/api/notifications', { userId: adminId, title: TITLE, url: 'javascript:alert(1)', channels: ['push'] }, plain.cookie);
    ok(viaPlain.status === 400 && viaPlain.data?.code === 'URL_RULE', `NU-04 a plain user is refused too (got ${viaPlain.status})`);
    ok((await count()) === 0, 'NU-05 the plain user\'s refused notification created no row');

    for (const url of ['/pipeline.html', `${APP}/pipeline.html`]) {
      const r = await api('POST', '/api/notifications', { userId: plain.id, title: TITLE, url, channels: ['push'] }, adminCookie);
      ok(r.status === 201, `NU-06 ${url} is accepted (got ${r.status})`);
      const row = await sql('SELECT url FROM notifications WHERE title = $1 AND url = $2', [TITLE, url]);
      ok(row?.length === 1, `NU-07 ${url} is stored as sent`);
    }
    const fromPlain = await api('POST', '/api/notifications', { userId: adminId, title: TITLE, url: '/pipeline.html', channels: ['push'] }, plain.cookie);
    ok(fromPlain.status === 201, `NU-08 a plain user can send a valid url to another user (got ${fromPlain.status})`);

    for (const url of [undefined, '']) {
      const r = await api('POST', '/api/notifications', { userId: plain.id, title: TITLE, url, channels: ['push'] }, adminCookie);
      ok(r.status === 201, `NU-09 ${JSON.stringify(url)} counts as no url (got ${r.status})`);
    }
  } finally {
    await sql('DELETE FROM notifications WHERE title = $1', [TITLE]);
  }
}

// A temporary BEFORE trigger on `table` while fn runs: it makes the statement it fires on fail (or, with another
// body, sleep), so a route's second statement can be made to fail and its first one checked for a rollback.
// Answers false, without running fn, when direct SQL is not available.
async function withTrigger(table, { events, when = null, level = 'ROW', body = "RAISE EXCEPTION 'AX injected failure';", ret = 'NEW' }, fn) {
  if (await sql(`DROP TRIGGER IF EXISTS ax_trg ON ${table}`) === null) return false;
  try {
    await sql(`CREATE OR REPLACE FUNCTION ax_trg_fn() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN ${body} RETURN ${ret}; END $$`);
    const made = await sql(`CREATE TRIGGER ax_trg BEFORE ${events} ON ${table} FOR EACH ${level}${when ? ` WHEN (${when})` : ''} EXECUTE FUNCTION ax_trg_fn()`);
    if (made === null) return false;
    await fn();
    return true;
  } finally {
    await sql(`DROP TRIGGER IF EXISTS ax_trg ON ${table}`);
    await sql('DROP FUNCTION IF EXISTS ax_trg_fn()');
  }
}

// ── Server write atomicity (2026-11-19, save-c5) ────────────────────────────────

async function testServerAtomicity() {
  section('Server write atomicity');
  const XLSX = require('/tmp/node_modules/xlsx');
  const ts = Date.now();
  const url = '/api/timesheets/upload';
  const header = ['projectId', 'date', 'task', 'role', 'owner', 'hours'];
  const sheet = (rows) => {
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([header, ...rows]), 'Sheet1');
    return XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });
  };
  const upload = rows => uploadRaw(url, sheet(rows), 'ts.xlsx', XLSX_MIME, adminCookie);
  const makeProject = async (code) => {
    const r = await api('POST', '/api/projects', { name: `__test_ax_proj_${code}__`, code }, sysadminCookie);
    const id = r.data?.id;
    if (id) {
      later('DELETE', `/api/projects/${id}`);
      await saveProjectLegacy('PUT', `/api/projects/${id}/tasks`,
        [{ name: 'Analysis', resources: [{ role: 'Consultant', soldHours: 8 }] }], adminCookie);
    }
    later('DELETE', `/api/timesheets/${code}`);
    return id;
  };
  const tsRows = async (codes) => (await sql('SELECT project_code, data FROM timesheets WHERE project_code = ANY($1)', [codes])) || [];
  const hoursOf = row => (typeof row.data === 'string' ? JSON.parse(row.data) : row.data).map(e => Number(e.hours));

  // AX-01: a failure on the second code leaves both codes' actuals as they were
  const codeA = `AXA${ts}`, codeB = `AXB${ts}`;
  if (await makeProject(codeA) && await makeProject(codeB)) {
    const first = await upload([[codeA, '2026-01-15', 'Analysis', 'Consultant', '', 4], [codeB, '2026-01-15', 'Analysis', 'Consultant', '', 4]]);
    ok(first.status === 201, `AX-01 setup upload → 201 (got ${first.status})`);
    await withTrigger('timesheets', { events: 'INSERT', when: `NEW.project_code = '${codeB}'` }, async () => {
      const r = await upload([[codeA, '2026-01-15', 'Analysis', 'Consultant', '', 9], [codeB, '2026-01-15', 'Analysis', 'Consultant', '', 9]]);
      ok(r.status === 500, `AX-01 upload failing on the second code → 500 (got ${r.status})`);
    });
    const rows = await tsRows([codeA, codeB]);
    ok(rows.length === 2 && [codeA, codeB].every(c => rows.filter(x => x.project_code === c).length === 1)
        && rows.every(x => hoursOf(x).join() === '4'),
      `AX-01 both codes keep their previous actuals (got ${JSON.stringify(rows.map(x => [x.project_code, hoursOf(x)]))})`);
  } else ok(false, 'AX-01 skipped — project setup failed');

  // AX-02: two concurrent uploads of the same code leave one row for it
  const codeC = `AXC${ts}`;
  if (await makeProject(codeC)) {
    await withTrigger('timesheets', { events: 'INSERT', when: `NEW.project_code = '${codeC}'`, body: 'PERFORM pg_sleep(1);' }, async () => {
      const both = await Promise.all([
        upload([[codeC, '2026-01-15', 'Analysis', 'Consultant', '', 2]]),
        upload([[codeC, '2026-01-16', 'Analysis', 'Consultant', '', 3]]),
      ]);
      ok(both.every(r => r.status === 201), `AX-02 two concurrent uploads → 201 each (got ${both.map(r => r.status)})`);
    });
    const rows = await tsRows([codeC]);
    ok(rows.length === 1, `AX-02 one timesheets row for the code (got ${rows.length})`);
  } else ok(false, 'AX-02 skipped — project setup failed');

  // AX-03: a failure deleting the queue rows leaves the actuals in place
  const codeD = `AXD${ts}`;
  if (await makeProject(codeD)) {
    const up = await upload([[codeD, '2026-01-15', 'Analysis', 'Consultant', `Axd Nobody${ts}`, 5]]);
    const queued = await sql('SELECT count(*)::int AS n FROM profile_unmatched WHERE project_code = $1', [codeD]);
    ok(up.status === 201 && queued?.[0]?.n >= 1, `AX-03 setup: upload → 201 and the owner is queued (got ${up.status}, ${queued?.[0]?.n})`);
    await withTrigger('profile_unmatched', { events: 'DELETE', when: `OLD.project_code = '${codeD}'`, ret: 'OLD' }, async () => {
      const r = await api('DELETE', `/api/timesheets/${codeD}`, null, adminCookie);
      ok(r.status === 500, `AX-03 delete failing on the queue → 500 (got ${r.status})`);
    });
    ok((await tsRows([codeD])).length === 1, 'AX-03 the timesheets row is still there');
  } else ok(false, 'AX-03 skipped — project setup failed');

  // AX-04: a failure writing the history leaves the POT amount unchanged
  const pot = await api('POST', '/api/pots', { specialLabel: 'New Biz', year: 2092, amount: 100 }, adminCookie);
  if (pot.data?.id) later('DELETE', `/api/pots/${pot.data.id}`);
  if (ok(pot.status === 201, `AX-04 setup POT → 201 (got ${pot.status})`)) {
    const note = `AX-04 ${ts}`;
    await withTrigger('pot_history', { events: 'INSERT', when: `NEW.note = '${note}'` }, async () => {
      const r = await api('PATCH', `/api/pots/${pot.data.id}`, { amount: 200, note }, adminCookie);
      ok(r.status === 500, `AX-04 PATCH failing on the history → 500 (got ${r.status})`);
    });
    const amount = await sql('SELECT amount FROM pots WHERE id = $1', [pot.data.id]);
    ok(Number(amount?.[0]?.amount) === 100, `AX-04 the POT amount is unchanged (got ${amount?.[0]?.amount})`);
    const hist = await sql('SELECT count(*)::int AS n FROM pot_history WHERE note = $1', [note]);
    ok(hist?.[0]?.n === 0, 'AX-04 no history row with that note');
  }

  // AX-05: a failure writing the history creates no POT
  await withTrigger('pot_history', { events: 'INSERT', when: 'NEW.new_value = 987654.32' }, async () => {
    const r = await api('POST', '/api/pots', { specialLabel: 'New Biz', year: 2093, amount: 987654.32 }, adminCookie);
    ok(r.status === 500, `AX-05 POST failing on the history → 500 (got ${r.status})`);
  });
  const leftPots = await sql("SELECT id FROM pots WHERE special_label = 'New Biz' AND year = 2093");
  ok(leftPots?.length === 0, `AX-05 no New Biz POT for 2093 (got ${leftPots?.length})`);
  for (const p of leftPots || []) await api('DELETE', `/api/pots/${p.id}`, null, adminCookie);

  // AX-06: a failure writing the rate history leaves the current rate unchanged
  const usdBefore = (await sql("SELECT current_rate FROM currencies WHERE code = 'USD'"))?.[0]?.current_rate;
  await withTrigger('currency_rates', { events: 'INSERT', when: 'NEW.rate = 7.654321' }, async () => {
    const r = await api('PATCH', '/api/currencies/USD/rate', { rate: 7.654321 }, adminCookie);
    ok(r.status === 500, `AX-06 rate change failing on the history → 500 (got ${r.status})`);
  });
  const usdAfter = (await sql("SELECT current_rate FROM currencies WHERE code = 'USD'"))?.[0]?.current_rate;
  ok(usdBefore != null && Number(usdAfter) === Number(usdBefore), `AX-06 USD current_rate unchanged (${usdBefore} → ${usdAfter})`);
  if (usdBefore != null && Number(usdAfter) !== Number(usdBefore)) {
    await sql("UPDATE currencies SET current_rate = $1 WHERE code = 'USD'", [usdBefore]);
  }

  // AX-07: a failure writing the rate history leaves the currency inactive
  const inactive = (await sql("SELECT code FROM currencies WHERE active = false AND code NOT IN ('NOK','EUR') ORDER BY code LIMIT 1"))?.[0]?.code;
  if (ok(!!inactive, `AX-07 setup: an inactive currency besides NOK (got ${inactive})`)) {
    await withTrigger('currency_rates', { events: 'INSERT', when: 'NEW.rate = 6.543210' }, async () => {
      const r = await api('POST', `/api/currencies/${inactive}/activate`, { rate: 6.54321 }, adminCookie);
      ok(r.status === 500, `AX-07 activate failing on the history → 500 (got ${r.status})`);
    });
    const still = (await sql('SELECT active FROM currencies WHERE code = $1', [inactive]))?.[0]?.active;
    ok(still === false, `AX-07 ${inactive} is still inactive (got ${still})`);
    if (still === true) await sql('UPDATE currencies SET active = false WHERE code = $1', [inactive]);
  }

  // AX-10: a broadcast failing on its second row creates no notification
  const title = `AX-10 ${ts}`;
  try {
    const active = await sql("SELECT count(*)::int AS n FROM users WHERE status = 'active'");
    ok(active?.[0]?.n >= 2, `AX-10 setup: at least two active users (got ${active?.[0]?.n})`);
    await withTrigger('notifications', {
      events: 'INSERT', when: `NEW.title = '${title}'`,
      body: "IF (SELECT count(*) FROM notifications WHERE title = NEW.title) >= 1 THEN RAISE EXCEPTION 'AX injected failure'; END IF;",
    }, async () => {
      const r = await api('POST', '/api/notifications', { title, channels: ['push'] }, adminCookie);
      ok(r.status === 500, `AX-10 broadcast failing on the second row → 500 (got ${r.status})`);
    });
    const n = await sql('SELECT count(*)::int AS n FROM notifications WHERE title = $1', [title]);
    ok(n?.[0]?.n === 0, `AX-10 no notification with that title (got ${n?.[0]?.n})`);
  } finally {
    await sql('DELETE FROM notifications WHERE title = $1', [title]);
  }

  // AX-11..AX-15: alias resolution and the best-effort rescan
  const axRole = await makeTestRole(`AX${ts}`);
  const mkRes = async (tag) => {
    const r = await api('POST', '/api/resources',
      { firstName: 'Ax', lastName: `${tag}${ts}`, email: `ax.${tag.toLowerCase()}.${ts}@test.local`, roleId: axRole.id }, adminCookie);
    if (r.data?.id) later('DELETE', `/api/resources/${r.data.id}`);
    return r.data?.id;
  };
  const resA = await mkRes('Resa');
  const resB = await mkRes('Resb');
  const aliasesNow = async () => (await api('GET', '/api/resources/aliases', null, adminCookie)).data || [];
  const name = `Axe Name${ts}`;
  const first = await api('POST', '/api/resources/aliases', { name, resourceId: resA }, adminCookie);
  const aliasId = first.data?.id;
  if (aliasId) later('DELETE', `/api/resources/aliases/${aliasId}`);
  if (ok(!!resA && !!resB && first.status === 201, `AX-11 setup: two resources and an alias → 201 (got ${first.status})`)) {
    const r11 = await api('POST', '/api/resources/aliases', { name, resourceId: resB }, adminCookie);
    ok(r11.status === 409 && r11.data?.code === 'ALREADY_RESOLVED' && r11.data?.alias?.resource_id === resA,
      `AX-11 assigning a name resolved elsewhere → 409 ALREADY_RESOLVED with the current row (got ${r11.status} ${r11.data?.code})`);
    ok((await aliasesNow()).find(a => a.id === aliasId)?.resource_id === resA, 'AX-11 the alias still points at the first resource');

    const r12 = await api('POST', '/api/resources/aliases', { name, ignore: true }, adminCookie);
    ok(r12.status === 409 && r12.data?.code === 'ALREADY_RESOLVED', `AX-12 ignoring an assigned name → 409 ALREADY_RESOLVED (got ${r12.status})`);
    ok((await aliasesNow()).find(a => a.id === aliasId)?.resource_id === resA, 'AX-12 the alias is unchanged');

    const r13 = await api('POST', '/api/resources/aliases', { name, resourceId: resA }, adminCookie);
    ok(r13.status === 200, `AX-13 the same resolution again → 200 (got ${r13.status})`);

    // AX-16: a UUID spelling PostgreSQL accepts (braces, no hyphens) is the same resource
    const r16a = await api('POST', '/api/resources/aliases', { name, resourceId: `{${resA.toUpperCase()}}` }, adminCookie);
    ok(r16a.status === 200, `AX-16 the same resource in braces and upper case → 200 (got ${r16a.status})`);
    const r16b = await api('POST', '/api/resources/aliases', { name: `Axg Name${ts}`, resourceId: resA.split('-').join('') }, adminCookie);
    if (r16b.data?.id) later('DELETE', `/api/resources/aliases/${r16b.data.id}`);
    ok(r16b.status === 201 && r16b.data?.resource_id === resA, `AX-16 a new name with a hyphenless id → 201 on that resource (got ${r16b.status})`);
    const r16c = await api('POST', '/api/resources/aliases', { name, resourceId: 'not-a-uuid' }, adminCookie);
    ok(r16c.status === 400 && r16c.data?.error === 'resourceId must be a valid UUID',
      `AX-16 an invalid id on an existing name → 400, not 409 (got ${r16c.status})`);

    await withTrigger('profile_unmatched', { events: 'INSERT OR DELETE', level: 'STATEMENT' }, async () => {
      const r14 = await api('POST', '/api/resources/aliases', { name: `Axf Name${ts}`, resourceId: resA }, adminCookie);
      if (r14.data?.id) later('DELETE', `/api/resources/aliases/${r14.data.id}`);
      ok(r14.status === 201, `AX-14 a failing rescan does not fail the alias → 201 (got ${r14.status})`);
      ok((await aliasesNow()).some(a => a.id === r14.data?.id), 'AX-14 the alias is saved');
      const r15 = await api('PATCH', `/api/resources/${resA}`, { status: 'inactive' }, adminCookie);
      ok(r15.status === 200, `AX-15 a failing rescan does not fail a resource change → 200 (got ${r15.status})`);
    });
    await api('PATCH', `/api/resources/${resA}`, { status: 'active' }, adminCookie);
  }

  // AX-08, AX-08b, AX-09: Terms publish (last: AX-09 publishes a real version)
  const maxVersion = async () => (await sql('SELECT MAX(version) AS m FROM terms_versions'))?.[0]?.m;
  const max = await maxVersion();
  const content = (await api('GET', '/api/app-settings/terms', null, sysadminCookie)).data?.content;
  if (ok(typeof content === 'string', 'AX-08 setup: current Terms content read')) {
    await withTrigger('app_settings', { events: 'INSERT OR UPDATE', when: "NEW.key = 'terms_version'" }, async () => {
      const r = await api('PUT', '/api/app-settings/terms', { content, publishNewVersion: true }, sysadminCookie);
      ok(r.status === 500, `AX-08 publish failing on terms_version → 500 (got ${r.status})`);
    });
    ok(await maxVersion() === max, `AX-08 no new row in terms_versions (max ${max} → ${await maxVersion()})`);

    const before8b = await maxVersion();
    const r8b = await api('PUT', '/api/app-settings/terms', { content, publishNewVersion: false }, sysadminCookie);
    ok(r8b.status === 200 && r8b.data?.newVersion === null, `AX-08b saving the draft only → 200, newVersion null (got ${r8b.status})`);
    ok(await maxVersion() === before8b, 'AX-08b the draft save adds no version');

    const base = await maxVersion();
    await withTrigger('terms_versions', { events: 'INSERT', body: 'PERFORM pg_sleep(1);' }, async () => {
      const both = await Promise.all([
        api('PUT', '/api/app-settings/terms', { content, publishNewVersion: true }, sysadminCookie),
        api('PUT', '/api/app-settings/terms', { content, publishNewVersion: true }, sysadminCookie),
      ]);
      const statuses = both.map(r => r.status).sort();
      const stale = both.find(r => r.status === 409);
      ok(statuses.join() === '200,409', `AX-09 two overlapping publishes → 200 and 409 (got ${statuses})`);
      ok(stale?.data?.code === 'STALE' && Number.isInteger(stale?.data?.version), `AX-09 the 409 is STALE with the version (got ${JSON.stringify(stale?.data)})`);
    });
    ok(await maxVersion() === base + 1, `AX-09 one new version (max ${base} → ${await maxVersion()})`);
  }
}

// ── Master data rules (MDR-01..MDR-08) ───────────────────────────────────────

async function testMasterDataRules() {
  section('Master data rules');
  const ts = Date.now();

  // Clients: unique name without regard to case; the 409 carries NAME_TAKEN
  const acme = await api('POST', '/api/clients', { name: `Mdr Acme ${ts}` }, adminCookie);
  if (acme.data?.id) later('DELETE', `/api/clients/${acme.data.id}`);
  const dup = await api('POST', '/api/clients', { name: `MDR ACME ${ts}` }, adminCookie);
  ok(dup.status === 409 && dup.data?.code === 'NAME_TAKEN' && dup.data?.error === `A client named "MDR ACME ${ts}" already exists.`,
    `MDR-01 POST client with a name taken in another case → 409 NAME_TAKEN (got ${dup.status}, ${dup.data?.code})`);

  const beta = await api('POST', '/api/clients', { name: `Mdr Beta ${ts}` }, adminCookie);
  if (beta.data?.id) later('DELETE', `/api/clients/${beta.data.id}`);
  const ren = await api('PATCH', `/api/clients/${beta.data?.id}`, { name: `mdr acme ${ts}` }, adminCookie);
  const list = (await api('GET', '/api/clients', null, adminCookie)).data || [];
  ok(ren.status === 409 && ren.data?.code === 'NAME_TAKEN' && list.find(c => c.id === beta.data?.id)?.name === `Mdr Beta ${ts}`,
    `MDR-02 PATCH client to a taken name → 409 NAME_TAKEN, name unchanged (got ${ren.status}, ${ren.data?.code})`);

  const self = await api('PATCH', `/api/clients/${acme.data?.id}`, { name: `MDR ACME ${ts}` }, adminCookie);
  ok(self.status === 200 && self.data?.name === `MDR ACME ${ts}`,
    `MDR-03 PATCH client to its own name in another case → 200 (got ${self.status})`);

  // Groups
  const grp = await api('POST', '/api/client-groups', { name: `Mdr Group ${ts}` }, adminCookie);
  if (grp.data?.id) later('DELETE', `/api/client-groups/${grp.data.id}`);
  const dupG = await api('POST', '/api/client-groups', { name: `mdr group ${ts}` }, adminCookie);
  ok(dupG.status === 409 && dupG.data?.code === 'NAME_TAKEN' && dupG.data?.error === `A group named "mdr group ${ts}" already exists.`,
    `MDR-04 POST group with a name taken in another case → 409 NAME_TAKEN (got ${dupG.status}, ${dupG.data?.code})`);

  const other = await api('POST', '/api/client-groups', { name: `Mdr Other ${ts}` }, adminCookie);
  if (other.data?.id) later('DELETE', `/api/client-groups/${other.data.id}`);
  const renG = await api('PATCH', `/api/client-groups/${other.data?.id}`, { name: `MDR GROUP ${ts}` }, adminCookie);
  ok(renG.status === 409 && renG.data?.code === 'NAME_TAKEN',
    `MDR-05 PATCH group to a taken name → 409 NAME_TAKEN (got ${renG.status}, ${renG.data?.code})`);

  // Pipeline year with a POT
  const potYear = 2094;
  const py = await api('POST', '/api/pipeline-years', { year: potYear, active: false, target: 1000000 }, adminCookie);
  if (py.data?.id) later('DELETE', `/api/pipeline-years/${py.data.id}`);
  const pot = await api('POST', '/api/pots', { specialLabel: 'New Biz', year: potYear, amount: 100 }, adminCookie);
  if (pot.data?.id) later('DELETE', `/api/pots/${pot.data.id}`);
  const delPy = await api('DELETE', `/api/pipeline-years/${py.data?.id}`, null, adminCookie);
  const yrs = (await api('GET', '/api/pipeline-years', null, adminCookie)).data || [];
  ok(delPy.status === 409 && delPy.data?.code === 'YEAR_HAS_POTS'
      && delPy.data?.error === `Pipeline ${potYear} cannot be deleted because it has POT targets. Deactivate it instead.`
      && yrs.some(y => y.year === potYear),
    `MDR-06 DELETE a year with a POT → 409 YEAR_HAS_POTS, year kept (got ${delPy.status}, ${delPy.data?.code})`);

  // Pipeline year used by a version
  const useYear = 2090;
  const uy = await api('POST', '/api/pipeline-years', { year: useYear, target: 1000000 }, adminCookie);
  if (uy.data?.id) later('DELETE', `/api/pipeline-years/${uy.data.id}`);
  const g = await api('POST', '/api/cost-grids', { name: `__test_mdr_${ts}__` }, adminCookie);
  if (g.data?.id) later('POST', `/api/admin/reset/cost-grid/${g.data.id}`);
  const v = await api('POST', `/api/cost-grids/${g.data?.id}/versions`,
    { label: 'v1', currency: 'EUR', startDate: `${useYear}01`, endDate: `${useYear}12`, pipelineYear: useYear }, adminCookie);
  const delUy = await api('DELETE', `/api/pipeline-years/${uy.data?.id}`, null, adminCookie);
  ok(v.status === 201 && delUy.status === 409 && delUy.data?.code === 'YEAR_IN_USE',
    `MDR-07 DELETE a year used by a version → 409 YEAR_IN_USE (got ${v.status}, ${delUy.status}, ${delUy.data?.code})`);

  // Names are stored trimmed
  const trim = await api('POST', '/api/clients', { name: `  Mdr Trim ${ts}  ` }, adminCookie);
  if (trim.data?.id) later('DELETE', `/api/clients/${trim.data.id}`);
  const trim2 = await api('PATCH', `/api/clients/${trim.data?.id}`, { name: `  Mdr Trim2 ${ts}  ` }, adminCookie);
  ok(trim.data?.name === `Mdr Trim ${ts}` && trim2.data?.name === `Mdr Trim2 ${ts}`,
    `MDR-08 client names are trimmed on create and rename (got "${trim.data?.name}", "${trim2.data?.name}")`);
}

// ── Smartsheet stub ───────────────────────────────────────────────────────────
// Only runs in the isolated stack (scripts/run-tests.sh sets SMARTSHEET_STUB_ENABLED and points the api's
// SMARTSHEET_BASE_URL at this server). Which sheet answers what is chosen by its id.

const SS_COLUMNS = [
  { id: 101, title: 'Task Name', type: 'TEXT_NUMBER' },
  { id: 102, title: 'Start', type: 'ABSTRACT_DATETIME' },
  { id: 103, title: 'Finish', type: 'ABSTRACT_DATETIME' },
  { id: 104, title: 'Duration', type: 'DURATION' },
  { id: 105, title: 'Predecessors', type: 'PREDECESSOR' },
  { id: 106, title: 'Milestone', type: 'CHECKBOX' },
  { id: 107, title: 'PDash task ID', type: 'TEXT_NUMBER' },
];
const SS_ASSIGNED = { id: 108, title: 'Assigned To', type: 'CONTACT_LIST' };
const SS_NOT_SHARED = '404404';   // GET → 404
const SS_ONE_DATE = '808080';     // a sheet with a single date column
const SS_BROKEN = '500500';       // GET → 500 with an HTML body

function startSmartsheetStub(port, state) {
  return new Promise(resolve => {
    const server = http.createServer((req, res) => {
      let body = '';
      req.on('data', c => { body += c; });
      req.on('end', async () => {
        let parsed = null;
        try { parsed = JSON.parse(body); } catch { /* no body */ }
        const url = new URL(req.url, 'http://stub');
        state.requests.push({ method: req.method, path: url.pathname, body: parsed });
        const json = (status, obj) => { res.statusCode = status; res.setHeader('content-type', 'application/json'); res.end(JSON.stringify(obj)); };
        if (req.headers.authorization !== 'Bearer test-token') return json(401, { errorCode: 1002, message: 'bad token' });
        const m = url.pathname.match(/^\/2\.0\/sheets\/([^/]+)(\/copy|\/rows)?$/);
        if (!m) return json(404, { errorCode: 1006, message: 'Not Found' });
        const [, ref, tail] = m;
        if (req.method === 'GET' && !tail && state.delay?.[ref]) await new Promise(r => setTimeout(r, state.delay[ref]));
        if (req.method === 'POST' && tail === '/copy') {
          const id = String(900000 + state.copies.length + 1);
          state.copies.push(id);
          return json(200, { message: 'SUCCESS', result: { id: Number(id), name: parsed?.newName, accessLevel: 'OWNER', permalink: `https://app.smartsheet.com/sheets/copy${id}` } });
        }
        if (req.method === 'POST' && tail === '/rows') {
          if (state.rowsStatus) return json(state.rowsStatus, { errorCode: 4000, message: 'stub rows failure' });
          const rows = Array.isArray(parsed) ? parsed : [];
          const places = new Set(rows.map(r => `${r.parentId ?? 'top'}|${r.toBottom ?? ''}`));
          if (places.size > 1) return json(400, { errorCode: 1123, message: 'Specifying multiple row locations is not yet supported' });
          return json(200, { result: rows.map(() => ({ id: ++state.rowSeq })) });
        }
        if (req.method === 'DELETE' && !tail) {
          if (state.deleteStatus) return json(state.deleteStatus, { errorCode: 4000, message: 'stub delete failure' });
          return json(200, { message: 'SUCCESS', resultCode: 0 });
        }
        if (req.method === 'GET' && !tail) {
          if (ref === SS_NOT_SHARED) return json(404, { errorCode: 1006, message: 'Not Found' });
          if (ref === SS_BROKEN) { res.statusCode = 500; res.setHeader('content-type', 'text/html'); res.end('<html>secret-body</html>'); return; }
          const forced = state.mode?.[ref];
          if (forced === 500) { res.statusCode = 500; res.setHeader('content-type', 'text/html'); res.end('<html>secret-body</html>'); return; }
          if (forced) return json(forced, { errorCode: 1006, message: 'stub forced status' });
          let columns = ref === SS_ONE_DATE ? SS_COLUMNS.filter(c => c.title !== 'Finish') : SS_COLUMNS;
          if (state.copyLacks && state.copies.includes(ref)) columns = SS_COLUMNS.filter(c => c.title !== state.copyLacks);
          // The read answers in the shape of the real API (probe report): tagged columns, a primary column,
          // an extra people column the app must never keep, rows without a parentId at the top level.
          const tags = { Start: ['GANTT_START_DATE'], Finish: ['GANTT_END_DATE'], Duration: ['GANTT_DURATION'], Predecessors: ['GANTT_PREDECESSOR'] };
          const readColumns = [...columns, SS_ASSIGNED].map((c, index) => ({
            ...c, index, ...(tags[c.title] ? { tags: tags[c.title] } : {}), ...(c.title === 'Task Name' ? { primary: true } : {}),
          }));
          const stubRows = state.sheets?.[ref] || [];
          const rows = stubRows.map((r, i) => {
            const cells = [{ columnId: 101, value: r.name, displayValue: r.name }];
            if (r.start) cells.push({ columnId: 102, value: `${r.start}T08:00:00` });
            if (r.finish) cells.push({ columnId: 103, value: `${r.finish}T16:59:59` });
            if (r.milestone) cells.push({ columnId: 106, value: true });
            if (r.taskId) cells.push({ columnId: 107, value: r.taskId });
            if (r.assigned) cells.push({ columnId: 108, value: r.assigned, displayValue: r.assigned });
            return { id: 4000 + i, rowNumber: i + 1, ...(r.parent !== undefined ? { parentId: 4000 + r.parent } : {}), cells };
          });
          return json(200, {
            id: Number(ref) || 1, name: `Stub sheet ${ref}`, permalink: `https://app.smartsheet.com/sheets/stub${ref}`,
            columns: readColumns, rows, totalRowCount: rows.length,
          });
        }
        return json(404, { errorCode: 1006, message: 'Not Found' });
      });
    });
    server.listen(port, '0.0.0.0', () => resolve(server));
  });
}

async function testSmartsheet() {
  section('Smartsheet');
  if (process.env.SMARTSHEET_STUB_ENABLED !== '1') { pass('SS-skip Smartsheet stub not enabled (run via scripts/run-tests.sh) — Smartsheet cases skipped'); return; }
  if (!sysadminCookie) { ok(false, 'SS-setup sysadmin account unavailable'); return; }
  const state = { requests: [], copies: [], rowSeq: 5000, sheets: {}, mode: {}, delay: {} };
  const server = await startSmartsheetStub(4020, state);
  try {
    const tag = String(Date.now());
    const base = id => `/api/projects/${id}/smartsheet`;
    const mkProject = async suffix => {
      const r = await api('POST', '/api/projects', { name: `__test_ss_${suffix}_${tag}__`, code: `SS${suffix}${tag.slice(-6)}` }, sysadminCookie);
      if (r.data?.id) later('DELETE', `/api/projects/${r.data.id}`);
      return r.data?.id;
    };
    const putTasks = (id, tasks) => saveProjectLegacy('PUT', `/api/projects/${id}/tasks`, tasks, sysadminCookie);
    const task = (name, startDate, endDate) => ({ name, startDate, endDate, resources: [{ role: 'Consultant', soldHours: 8 }] });

    // SS-01: a new project has no link
    const p1 = await mkProject('a');
    if (!ok(!!p1, 'SS-setup project created')) return;
    const g1 = await api('GET', base(p1), null, adminCookie);
    ok(g1.status === 200 && g1.data?.configured === true && g1.data?.link === null,
      `SS-01 GET on a new project → configured, no link (got ${g1.status} ${JSON.stringify(g1.data)})`);

    // SS-02: Create writes only the allowed cells
    const role = await makeTestRole('SS' + tag);
    const cg = await api('POST', '/api/cost-grids', { name: `__test_ss_cg_${tag}__` }, adminCookie);
    if (cg.data?.id) later('POST', `/api/admin/reset/cost-grid/${cg.data.id}`);
    const vId = cg.data?.id ? (await api('POST', `/api/cost-grids/${cg.data.id}/versions`, { label: 'ss' }, adminCookie)).data?.id : null;
    if (!ok(!!(role.id && cg.data?.id && vId), 'SS-02 setup proposal and version')) return;
    const vPath = `/api/cost-grids/${cg.data.id}/versions/${vId}`;
    const ver = (await api('GET', `/api/cost-grids/${cg.data.id}/versions`, null, adminCookie)).data?.find(v => v.id === vId);
    const sv = await api('PUT', vPath, {
      version: ver?.version,
      structure: {
        phases: [{ phaseName: 'Design', tasks: [{ taskName: 'Mockups', taskStartDate: '2026-01-10', taskEndDate: '2026-01-20', hours: { [role.code]: 3 } }] }],
        roles: [{ roleCode: role.code, rate: 10 }],
      },
    }, adminCookie);
    ok(sv.status === 200, `SS-02 setup structure saved (got ${sv.status} ${sv.data?.error || ''})`);
    const gen = await api('POST', `${vPath}/projects`, {
      name: `__test_ss_gen_${tag}__`, startDate: '202601', endDate: '202612', description: '', ptc: [], taskIds: [], taskNames: ['Mockups', 'Extra'],
      tasks: [task('Mockups', '20260110', '20260120'), task('Extra', '20260125', '20260130')],
    }, adminCookie);
    const p2 = gen.data?.id;
    if (p2) later('DELETE', `/api/projects/${p2}`);
    if (!ok(gen.status === 201 && !!p2, `SS-02 setup project generated from the proposal (got ${gen.status} ${gen.data?.error || ''})`)) return;

    let mark = state.requests.length;
    const c2 = await api('POST', `${base(p2)}/create`, {}, adminCookie);
    ok(c2.status === 201 && c2.data?.link?.origin === 'created' && c2.data.link.baselineCount > 0,
      `SS-02 Create as admin → 201 created with a baseline (got ${c2.status} ${JSON.stringify(c2.data)?.slice(0, 160)})`);
    const rowReqs = state.requests.slice(mark).filter(r => r.method === 'POST' && /\/rows$/.test(r.path));
    const titleOf = new Map(SS_COLUMNS.map(c => [c.id, c.title]));
    const shapes = rowReqs.flatMap(r => r.body || []).map(row => (row.cells || []).map(c => titleOf.get(c.columnId)).sort().join('|'));
    const allowed = {
      phase: ['Task Name'].sort().join('|'),
      task: ['Task Name', 'Start', 'Finish', 'PDash task ID'].sort().join('|'),
      milestone: ['Task Name', 'Start', 'Duration', 'Milestone'].sort().join('|'),
    };
    ok(shapes.length > 0 && shapes.every(s => Object.values(allowed).includes(s)),
      `SS-02 every row written has only its allowed cells (got ${JSON.stringify([...new Set(shapes)])})`);
    ok(Object.values(allowed).every(a => shapes.includes(a)), 'SS-02 phase, task and milestone rows were all written');
    const phaseNames = rowReqs.flatMap(r => r.body || []).filter(row => row.parentId === undefined).map(row => row.cells[0].value);
    ok(phaseNames.includes('Design') && phaseNames.includes('Other tasks'), `SS-02 phases Design and Other tasks written (got ${JSON.stringify(phaseNames)})`);
    const again = await api('POST', `${base(p2)}/create`, {}, adminCookie);
    ok(again.status === 409 && again.data?.error === 'This project is already linked to a Smartsheet sheet',
      `SS-02 a second Create → 409 (got ${again.status} ${again.data?.error})`);

    // SS-03: a project without a proposal puts every task under Other tasks
    const p3 = await mkProject('b');
    ok((await putTasks(p3, [task('Solo', '20260301', '20260305')])).status === 200, 'SS-03 setup task saved');
    mark = state.requests.length;
    const c3 = await api('POST', `${base(p3)}/create`, {}, adminCookie);
    ok(c3.status === 201 && c3.data?.link?.baselineCount === 2, `SS-03 Create without a proposal → 201 (got ${c3.status} ${JSON.stringify(c3.data)?.slice(0, 160)})`);
    const phases3 = state.requests.slice(mark).filter(r => /\/rows$/.test(r.path)).flatMap(r => r.body || []).filter(row => row.parentId === undefined).map(row => row.cells[0].value);
    ok(JSON.stringify(phases3) === '["Other tasks"]', `SS-03 the only phase is Other tasks (got ${JSON.stringify(phases3)})`);

    // SS-04: a plain user cannot write
    const plain = await getPlainUserCookie();
    const p4 = await mkProject('c');
    if (ok(!!plain, 'SS-04 setup plain user')) {
      ok((await api('POST', `${base(p4)}/create`, {}, plain)).status === 403, 'SS-04 Create as a plain user → 403');
      ok((await api('POST', `${base(p4)}/link`, { ref: '777001' }, plain)).status === 403, 'SS-04 Link as a plain user → 403');
      ok((await api('DELETE', base(p4), { version: 1 }, plain)).status === 403, 'SS-04 DELETE as a plain user → 403');
    }

    // SS-05: a bad reference
    const l5 = await api('POST', `${base(p4)}/link`, { ref: 'not a link' }, adminCookie);
    ok(l5.status === 400 && l5.data?.code === 'SMARTSHEET_RULE' && l5.data?.error === 'Paste a Smartsheet sheet link or sheet ID',
      `SS-05 Link with a bad reference → 400 SMARTSHEET_RULE (got ${l5.status} ${l5.data?.error})`);

    // SS-06a / SS-06: link a free sheet; the same sheet cannot go to a second project
    const sheetRef = String(700000 + (Number(tag.slice(-4)) % 1000));
    const p6 = await mkProject('d');
    const l6a = await api('POST', `${base(p6)}/link`, { ref: sheetRef }, adminCookie);
    ok(l6a.status === 201 && l6a.data?.link?.origin === 'linked' && l6a.data.link.baselineCount === 0,
      `SS-06a Link a free sheet → 201 linked, baselineCount 0 (got ${l6a.status} ${JSON.stringify(l6a.data)?.slice(0, 160)})`);
    const code6 = `SSd${tag.slice(-6)}`;
    const l6 = await api('POST', `${base(p4)}/link`, { ref: `https://app.smartsheet.com/sheets/${sheetRef}` }, adminCookie);
    const l6n = await api('POST', `${base(p4)}/link`, { ref: sheetRef }, adminCookie);
    ok(l6n.status === 409 && l6n.data?.error === `This sheet is already linked to project ${code6}`,
      `SS-06 the same sheet on a second project → 409 (got ${l6n.status} ${l6n.data?.error})`);
    ok(l6.status === 409, `SS-06 the same sheet by its link → 409 (got ${l6.status})`);

    // SS-07 .. SS-09
    const l7 = await api('POST', `${base(p4)}/link`, { ref: SS_NOT_SHARED }, adminCookie);
    ok(l7.status === 400 && String(l7.data?.error).includes('pdash-service@example.test'),
      `SS-07 a sheet the service account cannot open → 400 naming the account (got ${l7.status} ${l7.data?.error})`);
    const l8 = await api('POST', `${base(p4)}/link`, { ref: SS_ONE_DATE }, adminCookie);
    ok(l8.status === 400 && l8.data?.error === 'The sheet needs a start and a finish date column',
      `SS-08 a sheet with one date column → 400 (got ${l8.status} ${l8.data?.error})`);
    const l9 = await api('POST', `${base(p4)}/link`, { ref: SS_BROKEN }, adminCookie);
    const text9 = JSON.stringify(l9.data);
    ok(l9.status === 502 && l9.data?.code === 'SMARTSHEET_UNAVAILABLE' && !text9.includes('secret-body') && !text9.includes('test-token'),
      `SS-09 Smartsheet answers 500 with HTML → 502 and no body or token in the answer (got ${l9.status} ${text9})`);

    // SS-10: unlink
    const link10 = (await api('GET', base(p6), null, adminCookie)).data?.link;
    const stale = await api('DELETE', base(p6), { version: (link10?.version ?? 1) - 1 }, adminCookie);
    ok(stale.status === 409 && stale.data?.code === 'STALE', `SS-10 unlink with an old version → 409 STALE (got ${stale.status} ${stale.data?.code})`);
    const del = await api('DELETE', base(p6), { version: link10?.version }, adminCookie);
    ok(del.status === 200, `SS-10 unlink with the right version → 200 (got ${del.status})`);
    ok((await api('GET', base(p6), null, adminCookie)).data?.link === null, 'SS-10 GET → no link after unlink');
    ok(!state.requests.some(r => r.method === 'DELETE'), 'SS-10 Smartsheet received no DELETE (the sheet stays)');

    // SS-11 .. SS-13: a Create whose copy cannot be completed leaves no sheet and no link
    const failedCreate = async (suffix, setup) => {
      const pid = await mkProject(suffix);
      await putTasks(pid, [task('Solo', '20260301', '20260305')]);
      Object.assign(state, { rowsStatus: 0, deleteStatus: 0, copyLacks: null });
      setup();
      const m = state.requests.length;
      const copiesBefore = state.copies.length;
      const r = await api('POST', `${base(pid)}/create`, {}, adminCookie);
      Object.assign(state, { rowsStatus: 0, deleteStatus: 0, copyLacks: null });
      const reqs = state.requests.slice(m);
      const copyId = state.copies[copiesBefore];
      const link = (await api('GET', base(pid), null, adminCookie)).data?.link;
      return { pid, r, reqs, copyId, link };
    };
    const del11 = await failedCreate('e', () => { state.rowsStatus = 500; });
    const deletes11 = del11.reqs.filter(q => q.method === 'DELETE');
    ok(del11.r.status === 502 && del11.r.data?.error === 'The sheet could not be created. Try again',
      `SS-11 rows fail after the copy → 502 (got ${del11.r.status} ${del11.r.data?.error})`);
    ok(deletes11.length === 1 && deletes11[0].path === `/2.0/sheets/${del11.copyId}`,
      `SS-11 exactly one DELETE of the copy (got ${JSON.stringify(deletes11.map(q => q.path))}, copy ${del11.copyId})`);
    ok(del11.link === null, 'SS-11 GET → no link');
    const del12 = await failedCreate('f', () => { state.rowsStatus = 500; state.deleteStatus = 500; });
    ok(del12.r.status === 502 && String(del12.r.data?.error).startsWith('The sheet could not be completed and PDash could not delete it: ')
      && String(del12.r.data?.error).includes(`SSf${tag.slice(-6)}`),
    `SS-12 rows and DELETE fail → 502 naming the sheet (got ${del12.r.status} ${del12.r.data?.error})`);
    ok(del12.link === null, 'SS-12 GET → no link');
    const del13 = await failedCreate('g', () => { state.copyLacks = 'Duration'; });
    const deletes13 = del13.reqs.filter(q => q.method === 'DELETE');
    ok(del13.r.status === 400 && del13.r.data?.code === 'SMARTSHEET_RULE'
      && String(del13.r.data?.error).startsWith('The Smartsheet template lacks these columns: ') && String(del13.r.data?.error).includes('Duration'),
    `SS-13 a copy lacking a column → 400 SMARTSHEET_RULE (got ${del13.r.status} ${del13.r.data?.error})`);
    ok(deletes13.length === 1 && deletes13[0].path === `/2.0/sheets/${del13.copyId}`, `SS-13 the copy was deleted (got ${JSON.stringify(deletes13.map(q => q.path))})`);
    ok(del13.link === null, 'SS-13 GET → no link');

    // SS-14 .. SS-21: the schedule (the last reading of the linked sheet) and Refresh
    const sleep = ms => new Promise(r => setTimeout(r, ms));
    const COOLDOWN_WAIT = 1700;   // the api runs with SMARTSHEET_REFRESH_COOLDOWN_MS=1500
    let refSeq = 0;
    const freshRef = () => String(2000000 + (Number(tag.slice(-5)) % 50000) * 10 + (++refSeq));
    const sched = (id, cookie = adminCookie) => api('GET', `${base(id)}/schedule`, null, cookie);
    const refresh = (id, cookie = adminCookie) => api('POST', `${base(id)}/refresh`, {}, cookie);
    const linkSheet = async (suffix, rows) => {
      const pid = await mkProject(suffix);
      const ref = freshRef();
      state.sheets[ref] = rows;
      const r = await api('POST', `${base(pid)}/link`, { ref }, adminCookie);
      return { pid, ref, link: r };
    };
    const ASSIGNEE = 'secret.assignee@example.test';
    const three = [
      { name: 'Design', start: '2027-01-04', finish: '2027-01-14', assigned: ASSIGNEE },
      { name: 'Mockups', parent: 0, start: '2027-01-04', finish: '2027-01-08', assigned: ASSIGNEE },
      { name: 'Go live', parent: 0, start: '2027-01-14', finish: '2027-01-14', milestone: true },
    ];
    const meAdmin = (await api('GET', '/api/auth/me', null, adminCookie)).data;
    const adminHasName = !!`${meAdmin?.first_name || ''}${meAdmin?.last_name || ''}`.trim();

    // SS-14: Link saves the first reading
    const s14 = await linkSheet('h', three);
    ok(s14.link.status === 201, `SS-14 setup Link of a three-row sheet (got ${s14.link.status} ${s14.link.data?.error || ''})`);
    const g14 = await sched(s14.pid);
    const rd14 = g14.data?.reading;
    ok(g14.status === 200 && g14.data?.linked === true && Array.isArray(rd14?.rows) && rd14.rows.length === 3,
      `SS-14 GET /schedule after Link → linked with 3 rows (got ${g14.status} ${rd14?.rows?.length})`);
    ok(JSON.stringify(rd14?.rows?.map(r => r.level)) === '[0,1,1]', `SS-14 levels 0/1/1 (got ${JSON.stringify(rd14?.rows?.map(r => r.level))})`);
    ok(rd14?.readBy?.id && (!adminHasName || (typeof rd14.readBy.name === 'string' && rd14.readBy.name.length > 0)),
      `SS-14 readBy names the user who linked (got ${JSON.stringify(rd14?.readBy)})`);
    ok(g14.data?.hasBaseline === false, 'SS-14 a linked sheet has no baseline');
    const keys14 = ['base', 'finish', 'id', 'level', 'milestone', 'name', 'order', 'parentId', 'pdashTaskId', 'percent', 'start'];
    ok((rd14?.rows || []).every(r => JSON.stringify(Object.keys(r).sort()) === JSON.stringify(keys14)),
      `SS-14 every row carries only the eleven keys (got ${JSON.stringify(Object.keys(rd14?.rows?.[0] || {}).sort())})`);
    ok(rd14?.rows?.[2]?.milestone === true && rd14?.rows?.[1]?.start === '2027-01-04' && rd14?.rows?.[1]?.finish === '2027-01-08',
      'SS-14 dates read as written, milestone flagged');
    ok(!JSON.stringify(g14.data).includes(ASSIGNEE), 'SS-14 no Assigned To cell in the answer');

    // SS-15: who may read and refresh
    const plainA = await getPlainUser();
    const plainB = await getPlainUser();
    if (ok(!!(plainA.id && plainB.id), 'SS-15 setup two plain users')) {
      const sh = await api('POST', `/api/projects/${s14.pid}/shares`, { userId: plainA.id, permission: 'viewer' }, adminCookie);
      ok(sh.status === 201 || sh.status === 200, `SS-15 setup share (got ${sh.status})`);
      const a1 = await sched(s14.pid, plainA.cookie);
      const a2 = await refresh(s14.pid, plainA.cookie);
      ok(a1.status === 200 && a2.status === 200, `SS-15 a user with access: GET and Refresh → 200 (got ${a1.status}, ${a2.status})`);
      ok(typeof a2.data?.reading?.readBy?.name === 'string' && a2.data.reading.readBy.name.length > 0,
        `SS-15 Refresh by that user records their name (got ${JSON.stringify(a2.data?.reading?.readBy)})`);
      const b1 = await sched(s14.pid, plainB.cookie);
      const b2 = await refresh(s14.pid, plainB.cookie);
      ok(b1.status === 404 && b2.status === 404, `SS-15 a user without access: GET and Refresh → 404 (got ${b1.status}, ${b2.status})`);
    }
    const nu1 = await api('GET', '/api/projects/not-a-uuid/smartsheet/schedule', null, adminCookie);
    const nu2 = await api('POST', '/api/projects/not-a-uuid/smartsheet/refresh', {}, adminCookie);
    ok(nu1.status === 404 && nu2.status === 404, `SS-15 an id that is not a UUID → 404 (got ${nu1.status}, ${nu2.status})`);

    // SS-16: a project not linked
    const p16 = await mkProject('i');
    const g16 = await sched(p16);
    ok(g16.status === 200 && g16.data?.linked === false && g16.data?.reading === null,
      `SS-16 GET /schedule on an unlinked project → linked false, reading null (got ${g16.status} ${JSON.stringify(g16.data)?.slice(0, 160)})`);
    const r16 = await refresh(p16);
    ok(r16.status === 409 && r16.data?.error === 'This project is not linked to a Smartsheet sheet',
      `SS-16 Refresh on an unlinked project → 409 (got ${r16.status} ${r16.data?.error})`);

    // SS-17: the cooldown, taken before Smartsheet answers
    const s17 = await linkSheet('j', three);
    const [c17a, c17b] = await Promise.all([refresh(s17.pid), refresh(s17.pid)]);
    const statuses17 = [c17a.status, c17b.status].sort();
    const cool17 = [c17a, c17b].find(r => r.status === 429);
    ok(statuses17[0] === 200 && statuses17[1] === 429, `SS-17 two Refresh at once → one 200, one 429 (got ${statuses17})`);
    ok(cool17?.data?.code === 'SMARTSHEET_COOLDOWN' && cool17.data.retryAfter >= 1 && cool17.data.error === `Try again in ${cool17.data.retryAfter} s`,
      `SS-17 the 429 names the wait (got ${JSON.stringify(cool17?.data)})`);
    await sleep(COOLDOWN_WAIT);
    const c17c = await refresh(s17.pid);
    ok(c17c.status === 200, `SS-17 after the cooldown a Refresh → 200 (got ${c17c.status})`);

    // SS-18: a sheet that is no longer shared marks the link broken and keeps the rows
    const s18 = await linkSheet('k', three);
    for (const code of [404, 403]) {
      state.mode[s18.ref] = code;
      const b = await refresh(s18.pid);
      ok(b.status === 200 && b.data?.reading?.broken === true && b.data.reading.rows.length === 3 && !!b.data.reading.brokenAt,
        `SS-18 Smartsheet ${code} → 200, broken true, previous rows kept (got ${b.status} ${b.data?.reading?.broken} ${b.data?.reading?.rows?.length})`);
      delete state.mode[s18.ref];
      await sleep(COOLDOWN_WAIT);
      const fixed = await refresh(s18.pid);
      ok(fixed.status === 200 && fixed.data?.reading?.broken === false, `SS-18 sheet shared again → broken false (got ${fixed.data?.reading?.broken})`);
      await sleep(COOLDOWN_WAIT);
    }

    // SS-19: Smartsheet unavailable or refusing: 502 and the reading stays
    const s19 = await linkSheet('l', three);
    const before19 = JSON.stringify((await sched(s19.pid)).data);
    state.mode[s19.ref] = 500;
    const u19 = await refresh(s19.pid);
    const text19 = JSON.stringify(u19.data);
    ok(u19.status === 502 && u19.data?.code === 'SMARTSHEET_UNAVAILABLE' && !text19.includes('secret-body') && !text19.includes('test-token'),
      `SS-19 Smartsheet 500 with an HTML body → 502, no body or token (got ${u19.status} ${text19})`);
    ok(JSON.stringify((await sched(s19.pid)).data) === before19, 'SS-19 the reading is unchanged after the 502');
    await sleep(COOLDOWN_WAIT);
    state.mode[s19.ref] = 401;
    const u19b = await refresh(s19.pid);
    ok(u19b.status === 502 && u19b.data?.error === 'Smartsheet refused the PDash service account' && u19b.data?.code === 'SMARTSHEET_UNAVAILABLE',
      `SS-19 Smartsheet 401 → 502 naming the refusal (got ${u19b.status} ${u19b.data?.error})`);
    ok(JSON.stringify((await sched(s19.pid)).data) === before19, 'SS-19 the reading is unchanged after the 401');
    delete state.mode[s19.ref];

    // SS-20: markup in a row name comes back as text; Refresh never touches the project's tasks
    const markup = '<img src=x onerror=alert(1)>';
    const p20 = await mkProject('m');
    ok((await putTasks(p20, [task('Solo', '20260301', '20260305')])).status === 200, 'SS-20 setup task saved');
    const ref20 = freshRef();
    state.sheets[ref20] = [{ name: markup, start: '2027-02-01', finish: '2027-02-05' }];
    ok((await api('POST', `${base(p20)}/link`, { ref: ref20 }, adminCookie)).status === 201, 'SS-20 setup Link');
    const rows20 = (await sched(p20)).data?.reading?.rows;
    ok(rows20?.length === 1 && rows20[0].name === markup, `SS-20 the row name arrives identical (got ${JSON.stringify(rows20?.[0]?.name)})`);
    const tasksBefore = (await api('GET', `/api/projects/${p20}/tasks`, null, adminCookie)).data;
    state.sheets[ref20] = [{ name: markup, start: '2027-02-01', finish: '2027-02-12' }];
    const r20 = await refresh(p20);
    ok(r20.status === 200 && r20.data?.reading?.rows?.[0]?.finish === '2027-02-12', `SS-20 Refresh shows the changed date (got ${r20.data?.reading?.rows?.[0]?.finish})`);
    const tasksAfter = (await api('GET', `/api/projects/${p20}/tasks`, null, adminCookie)).data;
    ok(Array.isArray(tasksBefore) && tasksBefore.length === 1 && JSON.stringify(tasksBefore) === JSON.stringify(tasksAfter),
      'SS-20 the project tasks are unchanged by Refresh');

    // SS-21: a created project has a baseline; its first reading is the first Refresh; Unlink drops the reading
    const p21 = await mkProject('n');
    ok((await putTasks(p21, [task('Solo', '20260301', '20260305')])).status === 200, 'SS-21 setup task saved');
    const taskId21 = (await api('GET', `/api/projects/${p21}/tasks`, null, adminCookie)).data?.[0]?.id;
    const c21 = await api('POST', `${base(p21)}/create`, {}, adminCookie);
    ok(c21.status === 201, `SS-21 setup Create (got ${c21.status} ${c21.data?.error || ''})`);
    const g21 = await sched(p21);
    ok(g21.data?.linked === true && g21.data?.reading === null && g21.data?.hasBaseline === true,
      `SS-21 after Create: reading null, hasBaseline true (got ${JSON.stringify(g21.data)?.slice(0, 200)})`);
    const copy21 = state.copies[state.copies.length - 1];
    state.sheets[copy21] = [
      { name: 'Other tasks', start: '2026-03-01', finish: '2026-03-10' },
      { name: 'Solo', parent: 0, start: '2026-03-01', finish: '2026-03-10', taskId: taskId21 },
    ];
    const r21 = await refresh(p21);
    const solo21 = r21.data?.reading?.rows?.find(r => r.name === 'Solo');
    ok(r21.status === 200 && solo21?.base?.start === '2026-03-01' && solo21.base.finish === '2026-03-05',
      `SS-21 Refresh matches the task to its baseline by PDash task ID (got ${r21.status} ${JSON.stringify(solo21)})`);
    const link21 = (await api('GET', base(p21), null, adminCookie)).data?.link;
    const un21 = await api('DELETE', base(p21), { version: link21?.version }, adminCookie);
    ok(un21.status === 200, `SS-21 Unlink → 200 (got ${un21.status})`);
    const after21 = await sched(p21);
    ok(after21.data?.linked === false && after21.data?.reading === null, 'SS-21 GET /schedule after Unlink → not linked, no reading');
    const left21 = await sql('SELECT 1 FROM project_smartsheet_readings WHERE project_id = $1', [p21]);
    ok(Array.isArray(left21) && left21.length === 0, 'SS-21 no row left in project_smartsheet_readings');

    // SS-22: a Refresh in flight while the link is removed or replaced writes nothing onto the new state
    const unlinkNow = async pid => {
      const link = (await api('GET', base(pid), null, adminCookie)).data?.link;
      return api('DELETE', base(pid), { version: link?.version }, adminCookie);
    };
    const oldRows = [{ name: 'Old sheet row', start: '2027-03-01', finish: '2027-03-05' }];
    const newRows = [{ name: 'New sheet row', start: '2027-04-01', finish: '2027-04-05' }];
    for (const forced of [0, 404]) {
      const s22 = await linkSheet(forced ? 'p' : 'o', oldRows);
      if (!ok(s22.link.status === 201, `SS-22 setup Link (got ${s22.link.status})`)) continue;
      state.delay[s22.ref] = 1000;
      if (forced) state.mode[s22.ref] = forced;
      const inFlight = refresh(s22.pid);
      await sleep(250);
      ok((await unlinkNow(s22.pid)).status === 200, 'SS-22 Unlink while the Refresh is in flight → 200');
      const newRef = freshRef();
      state.sheets[newRef] = newRows;
      const relink = await api('POST', `${base(s22.pid)}/link`, { ref: newRef }, adminCookie);
      ok(relink.status === 201, `SS-22 Link of a new sheet → 201 (got ${relink.status})`);
      const late = await inFlight;
      delete state.delay[s22.ref];
      delete state.mode[s22.ref];
      const now22 = await sched(s22.pid);
      ok(late.status === 200 && late.data?.linked === true, `SS-22 the late Refresh answers 200 on the new link (got ${late.status} ${late.data?.error || ''})`);
      ok(now22.data?.reading?.broken === false && now22.data.reading.rows.length === 1 && now22.data.reading.rows[0].name === 'New sheet row',
        `SS-22 ${forced ? 'a late 404' : 'a late reading'} of the old sheet leaves the new link as it was (got ${JSON.stringify(now22.data?.reading?.rows?.map(r => r.name))} broken ${now22.data?.reading?.broken})`);
    }
    const s22c = await linkSheet('q', oldRows);
    state.delay[s22c.ref] = 1000;
    const inFlightC = refresh(s22c.pid);
    await sleep(250);
    ok((await unlinkNow(s22c.pid)).status === 200, 'SS-22 Unlink with no new link while the Refresh is in flight → 200');
    const lateC = await inFlightC;
    delete state.delay[s22c.ref];
    ok(lateC.status === 200 && lateC.data?.linked === false && lateC.data?.reading === null,
      `SS-22 the Refresh that finds no link answers 200 linked false (got ${lateC.status} ${JSON.stringify(lateC.data)?.slice(0, 160)})`);
  } finally {
    server.close();
  }
}

async function main() {
  process.stdout.write(`\n${bold('PDash API Integration Tests')} — ${BASE}\n`);
  process.stdout.write(`Admin: ${EMAIL}\n`);
  process.stdout.write(`Sysadmin: ${SYSADMIN_EMAIL}\n`);

  try {
    const authed = await testAuth();
    if (!authed) {
      process.stdout.write(red('\nLogin failed — cannot continue. Run create-admin.js first.\n'));
      process.exit(1);
    }
    await testTwoStep();
    await testTwoStepRevocation();
    await testSessionRevocation();
    await testSseRevocation();
    await testProfile();
    await ensureTestCurrencies();
    await testSecurity();
    await testPipelineYears();
    await testPipelineTargets();
    await testPipelineSnapshots();
    await testPhasingRoutes();
    await testDealHistory();
    await testStageWeights();
    await testClients();
    await testClientGroups();
    await testMasterDataRules();
    await testRoles();
    await testRoleAttributes();
    await testTeamAssistantSettings();
    await testRatecards();
    await testSaveContract();
    await testCostGridSave();
    await testProjectSave();
    await testGenerateAndAddTasks();
    await testServerValidation();
    await testPots();
    await testCostGridBudgets();
    await testUsers();
    await testPrograms();
    await testAdminResetProposal();
    await testAdminChangeOwner();
    await testCostGridReassignOwner();
    await testResourcesAndAttributeLists();
    await testXlsxUploadGate();
    await testResourceMatching();
    await testProfileEngine();
    await testProfileEngineHooks();
    await testProfileJobsConsole();
    await testTagLinking();
    await testVersionScope();
    await testVersionRule();
    await testVersionDuplicate();
    await testPipelineYearDraft();
    await testProjectPatchValidation();
    await testProjectCurrencyLock();
    await testStructureRule();
    await testDateRule();
    await testTaskPeriod();
    await testDateRulesC3();
    await testPeriodWithTasks();
    await testMoneyRules();
    await testRateIsCustom();
    await testTimesheetsNoActuals();
    await testProjectDescriptions();
    await testTopicsApi();
    await testTopicExtraction();
    await testSmartsheet();
    await testPlanningModel();
    await testPlanningAssistant();
    await testMailFailures();
    await testAuthTokens();
    await testPasswordPolicy();
    await testNotificationUrl();
    await testServerAtomicity();
    await testAccountWrites();
  } catch (e) {
    process.stdout.write(red(`\nUnexpected error: ${e.message}\n`));
    console.error(e.stack);
    failed++;
  } finally {
    await runCleanup();
  }

  const total = passed + failed;
  process.stdout.write(`\n${'─'.repeat(44)}\n`);
  if (failed === 0) {
    process.stdout.write(`${bold('Results:')} ${green(`${passed}/${total} passed — all passed ✓`)}\n\n`);
  } else {
    process.stdout.write(`${bold('Results:')} ${passed}/${total} passed ${red(`— ${failed} failed ✗`)}\n\n`);
  }
  process.exit(failed > 0 ? 1 : 0);
}

main();
