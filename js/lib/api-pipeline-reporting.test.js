import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const src = readFileSync(join(process.cwd(), 'js/api.js'), 'utf8');
const block = src.match(/pipelineReporting:\s*\{([\s\S]*?)\n  \},/);

describe('Api.pipelineReporting', () => {
  it('declares the GET methods with apiFetch only and no method option', () => {
    expect(block).not.toBeNull();
    const body = block[1];
    const names = ['snapshots', 'reading', 'deals', 'pots', 'dealHistory', 'yearGrid', 'phasing'];
    for (const name of names) {
      expect(body, name).toMatch(new RegExp('\\b' + name + ':\\s*\\('));
    }
    expect((body.match(/apiFetch\(/g) || []).length).toBe(names.length);
    expect(body).not.toMatch(/method\s*:/);
    expect(body).not.toMatch(/\bfetch\(/);
  });
  it('targets the snapshot and reporting routes', () => {
    const body = block[1];
    expect(body).toContain('/pipeline-snapshots?year=');
    expect(body).toContain('/pipeline-reporting/reading?year=');
    expect(body).toContain('/pipeline-reporting/deals?year=');
    expect(body).toContain('/pipeline-reporting/pots?year=');
    expect(body).toContain('/pipeline-reporting/deal-history?costGridId=');
    expect(body).toContain('/pipeline-reporting/year-grid?year=');
    expect(body).toContain('/pipeline-reporting/phasing?year=');
  });
  it('dealHistory encodes the cost grid id', () => {
    const calls = [];
    const apiFetch = (p) => { calls.push(p); return Promise.resolve({}); };
    const Api = new Function('apiFetch', 'return { pipelineReporting: {' + block[1] + '\n} };')(apiFetch);
    Api.pipelineReporting.dealHistory('a b');
    expect(calls).toEqual(['/pipeline-reporting/deal-history?costGridId=a%20b']);
  });
  it('phasing encodes year, asOf and kind', () => {
    const calls = [];
    const apiFetch = (p) => { calls.push(p); return Promise.resolve({}); };
    const Api = new Function('apiFetch', 'return { pipelineReporting: {' + block[1] + '\n} };')(apiFetch);
    Api.pipelineReporting.phasing(2027, 'a b', 'project');
    expect(calls).toEqual(['/pipeline-reporting/phasing?year=2027&asOf=a%20b&kind=project']);
  });
  it('encodes every parameter with encodeURIComponent', () => {
    const body = block[1];
    expect((body.match(/encodeURIComponent\(year\)/g) || []).length).toBe(6);
    expect((body.match(/encodeURIComponent\(asOf\)/g) || []).length).toBe(4);
    expect(body).not.toMatch(/\$\{(?!encodeURIComponent)/);
  });
});
