import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { extractBlock } from '../../scripts/lib/extract-source.mjs';

// js/api-sync.js is a classic script: _apiProjectToLocal is cut out of it.
const syncJs = readFileSync('js/api-sync.js', 'utf8');
const { _apiProjectToLocal } = new Function(`
  ${extractBlock(syncJs, 'function _apiProjectToLocal(')}
  return { _apiProjectToLocal };
`)();

describe('_apiProjectToLocal pipeline year and version stage', () => {
  it('maps pipeline_year and version_pipeline', () => {
    const p = _apiProjectToLocal({ id: 'p', pipeline_year: 2027, version_pipeline: 'Committed' });
    expect(p.pipelineYear).toBe(2027);
    expect(p.versionPipeline).toBe('Committed');
  });

  it('defaults to null and an empty string when the project has no proposal', () => {
    const p = _apiProjectToLocal({ id: 'p' });
    expect(p.pipelineYear).toBeNull();
    expect(p.versionPipeline).toBe('');
  });
});
