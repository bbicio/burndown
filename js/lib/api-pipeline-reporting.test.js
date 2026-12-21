import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const src = readFileSync(join(process.cwd(), 'js/api.js'), 'utf8');
const block = src.match(/pipelineReporting:\s*\{([\s\S]*?)\n  \},/);

describe('Api.pipelineReporting', () => {
  it('declares the three GET methods with apiFetch only and no method option', () => {
    expect(block).not.toBeNull();
    const body = block[1];
    for (const name of ['snapshots', 'reading', 'deals']) {
      expect(body, name).toMatch(new RegExp('\\b' + name + ':\\s*\\('));
    }
    expect((body.match(/apiFetch\(/g) || []).length).toBe(3);
    expect(body).not.toMatch(/method\s*:/);
    expect(body).not.toMatch(/\bfetch\(/);
  });
  it('targets the snapshot and reporting routes', () => {
    const body = block[1];
    expect(body).toContain('/pipeline-snapshots?year=');
    expect(body).toContain('/pipeline-reporting/reading?year=');
    expect(body).toContain('/pipeline-reporting/deals?year=');
  });
  it('encodes every parameter with encodeURIComponent', () => {
    const body = block[1];
    expect((body.match(/encodeURIComponent\(year\)/g) || []).length).toBe(3);
    expect((body.match(/encodeURIComponent\(asOf\)/g) || []).length).toBe(2);
    expect(body).not.toMatch(/\$\{(?!encodeURIComponent)/);
  });
});
