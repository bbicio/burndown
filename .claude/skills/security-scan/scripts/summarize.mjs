#!/usr/bin/env node
// Reads the raw JSON written by scan.sh and prints a Markdown digest:
// counts per tool and severity, then every finding as one row (file:line, rule, message).
// Usage: node summarize.mjs <output-dir>  > <output-dir>/digest.md
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';

const dir = process.argv[2];
if (!dir || !existsSync(dir)) { console.error('usage: summarize.mjs <output-dir>'); process.exit(2); }

const load = (f) => {
  const p = join(dir, f);
  if (!existsSync(p)) return null;
  try { return JSON.parse(readFileSync(p, 'utf8')); } catch (e) { return { __error: e.message }; }
};
const cell = (s) => String(s ?? '').replace(/\|/g, '\\|').replace(/\s+/g, ' ').slice(0, 220);
const SEV = ['CRITICAL', 'HIGH', 'ERROR', 'MEDIUM', 'WARNING', 'LOW', 'INFO', 'UNKNOWN'];
const bySev = (a, b) => SEV.indexOf(a.sev) - SEV.indexOf(b.sev);

const sections = [];
const counts = [];

// Semgrep
{
  const j = load('semgrep.json');
  const rows = (j?.results ?? []).map((r) => ({
    sev: (r.extra?.severity ?? 'UNKNOWN').toUpperCase(),
    where: `${r.path}:${r.start?.line}`,
    rule: r.check_id,
    msg: r.extra?.message,
  })).sort(bySev);
  const errs = (j?.errors ?? []).length;
  counts.push(['Semgrep', j ? rows : null, j?.__error ?? (errs ? `${errs} scan errors (see semgrep.json .errors)` : '')]);
  sections.push(['Semgrep — code patterns', rows]);
}

// Gitleaks
{
  const j = load('gitleaks.json');
  const rows = (Array.isArray(j) ? j : []).map((r) => ({
    sev: 'HIGH',
    where: `${r.File}:${r.StartLine} @ ${String(r.Commit).slice(0, 8)} (${String(r.Date).slice(0, 10)})`,
    rule: r.RuleID,
    msg: r.Description,
  }));
  counts.push(['Gitleaks', j ? rows : null, j?.__error ?? '']);
  sections.push(['Gitleaks — secrets in git history (values redacted)', rows]);
}

// Trivy (fs + images)
const trivyFiles = readdirSync(dir).filter((f) => /^trivy-.*\.json$/.test(f)).sort();
for (const f of trivyFiles) {
  const j = load(f);
  const rows = [];
  for (const res of j?.Results ?? []) {
    for (const v of res.Vulnerabilities ?? []) rows.push({
      sev: v.Severity, where: `${res.Target} → ${v.PkgName}@${v.InstalledVersion}`,
      rule: v.VulnerabilityID, msg: `${v.Title ?? ''}${v.FixedVersion ? ` (fixed in ${v.FixedVersion})` : ' (no fix)'}`,
    });
    for (const m of res.Misconfigurations ?? []) if (m.Status !== 'PASS') rows.push({
      sev: m.Severity, where: `${res.Target}${m.CauseMetadata?.StartLine ? ':' + m.CauseMetadata.StartLine : ''}`,
      rule: m.ID, msg: m.Title,
    });
    for (const s of res.Secrets ?? []) rows.push({
      sev: s.Severity, where: `${res.Target}:${s.StartLine}`, rule: s.RuleID, msg: s.Title,
    });
  }
  rows.sort(bySev);
  const label = f.replace(/\.json$/, '');
  counts.push([label, j ? rows : null, j?.__error ?? '']);
  sections.push([`Trivy — ${label}`, rows]);
}

const out = [];
out.push('# Security scan digest (raw, untriaged)', '');
const runLog = existsSync(join(dir, 'run.log')) ? readFileSync(join(dir, 'run.log'), 'utf8').trim() : '';
if (runLog) out.push('```', runLog, '```', '');
out.push('| Tool | Total | ' + SEV.join(' | ') + ' | Note |', '|' + '---|'.repeat(SEV.length + 3));
for (const [tool, rows, note] of counts) {
  if (!rows) { out.push(`| ${tool} | — | ${SEV.map(() => '').join(' | ')} | no output file |`); continue; }
  const c = SEV.map((s) => rows.filter((r) => r.sev === s).length || '');
  out.push(`| ${tool} | ${rows.length} | ${c.join(' | ')} | ${cell(note)} |`);
}
for (const [title, rows] of sections) {
  out.push('', `## ${title}`, '');
  if (!rows.length) { out.push('No findings.'); continue; }
  out.push('| # | Severity | Where | Rule | Message |', '|---|---|---|---|---|');
  rows.forEach((r, i) => out.push(`| ${i + 1} | ${r.sev} | ${cell(r.where)} | ${cell(r.rule)} | ${cell(r.msg)} |`));
}
console.log(out.join('\n'));
