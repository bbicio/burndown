import { describe, it, expect } from 'vitest';
import { projectStage, inPortfolioScope, groupPrograms } from './portfolio-scope.js';

const opts = (o = {}) => ({ year: 2026, showAll: false, stageFilter: [], statusFilter: [], ...o });
const proj = (o = {}) => ({ id: 'p', pipelineYear: 2026, versionPipeline: 'Committed', pipeline: 'Committed', status: 'Started', ...o });

describe('groupPrograms', () => {
  const programs = [
    { id: 'pb', uid: 'ub', name: 'Beta' },
    { id: 'pa', uid: 'ua', name: 'Alpha' },
    { id: 'pe', uid: 'ue', name: 'Empty' },
  ];

  it('groups only the given children and orders programmes by name', () => {
    const cfgs = [
      { id: 'b2', programId: 'pb', versionPipeline: 'Committed' },
      { id: 'a1', programId: 'pa', versionPipeline: 'Expected' },
      { id: 'b1', programId: 'pb', versionPipeline: 'Committed' },
      { id: 'o1', programId: 'gone', versionPipeline: 'Committed' },
    ];
    const groups = groupPrograms(cfgs, programs);
    expect(groups.map(g => g.name)).toEqual(['Alpha', 'Beta']);
    expect(groups[1].children.map(c => c.id)).toEqual(['b1', 'b2']);
    expect(groups[0].uid).toBe('ua');
    expect(groups.flatMap(g => g.children).some(c => c.id === 'o1')).toBe(false);
  });

  it('takes the stage of the first child that has one', () => {
    const cfgs = [
      { id: 'a1', programId: 'pa' },
      { id: 'a2', programId: 'pa', pipeline: 'Anticipated' },
      { id: 'a3', programId: 'pa', versionPipeline: 'Committed' },
    ];
    expect(groupPrograms(cfgs, programs)[0].domPipeline).toBe('Anticipated');
    expect(groupPrograms([{ id: 'a1', programId: 'pa' }], programs)[0].domPipeline).toBe('');
  });

  it('keeps only the already filtered children of a programme that also has other years', () => {
    const all = [
      proj({ id: 'a1', programId: 'pa', pipelineYear: 2026 }),
      proj({ id: 'a2', programId: 'pa', pipelineYear: 2027 }),
    ];
    const scoped = all.filter(c => inPortfolioScope(c, opts()));
    expect(groupPrograms(scoped, programs)[0].children.map(c => c.id)).toEqual(['a1']);
  });
});

describe('inPortfolioScope', () => {
  it('keeps a 2026 started project when 2026 is selected', () => {
    expect(inPortfolioScope(proj(), opts())).toBe(true);
    expect(inPortfolioScope(proj({ pipelineYear: 2027 }), opts())).toBe(false);
  });

  it('hides Completed and Canceled by default', () => {
    expect(inPortfolioScope(proj({ status: 'Completed' }), opts())).toBe(false);
    expect(inPortfolioScope(proj({ versionPipeline: 'Canceled' }), opts())).toBe(false);
  });

  it('shows them with showAll', () => {
    const all = opts({ showAll: true });
    expect(inPortfolioScope(proj({ status: 'Completed' }), all)).toBe(true);
    expect(inPortfolioScope(proj({ versionPipeline: 'Canceled' }), all)).toBe(true);
  });

  it('shows Completed when the Status filter explicitly selects it', () => {
    expect(inPortfolioScope(proj({ status: 'Completed' }), opts({ statusFilter: ['Completed'] }))).toBe(true);
  });

  it('shows Canceled when the Stage filter explicitly selects it', () => {
    expect(inPortfolioScope(proj({ versionPipeline: 'Canceled' }), opts({ stageFilter: ['Canceled'] }))).toBe(true);
  });

  it('hides a project without a linked version unless showAll', () => {
    const p = proj({ pipelineYear: null });
    expect(inPortfolioScope(p, opts())).toBe(false);
    expect(inPortfolioScope(p, opts({ showAll: true }))).toBe(true);
  });

  it('reads the stage from the version before the project', () => {
    expect(projectStage({ versionPipeline: 'Committed', pipeline: 'Anticipated' })).toBe('Committed');
    expect(projectStage({ versionPipeline: '', pipeline: 'Anticipated' })).toBe('Anticipated');
    expect(projectStage({})).toBe('');
    const p = { versionPipeline: '', pipeline: 'Canceled', pipelineYear: null };
    expect(inPortfolioScope(p, opts({ showAll: true }))).toBe(true);
    expect(inPortfolioScope(p, opts())).toBe(false);
  });
});
