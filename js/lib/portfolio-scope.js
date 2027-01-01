// js/lib/portfolio-scope.js
// The Portfolio overview's scope rules (pipeline year, Completed/Canceled hidden unless asked for) and the
// programme grouping. Pure: no DOM, no globals. Loaded as a native ES module and bridged onto `window`
// (read the bridges only inside functions that run after DOMContentLoaded).

// The stage of a project: the linked version's, else the project's own.
export function projectStage(cfg) {
  return (cfg && (cfg.versionPipeline || cfg.pipeline)) || '';
}

// Whether a project is in the overview's scope. The Stage/Status filters proper stay with the page.
export function inPortfolioScope(cfg, { year, showAll, stageFilter, statusFilter } = {}) {
  if (showAll) return true;
  const stage = projectStage(cfg);
  const status = cfg.status || 'Not started yet';
  if (cfg.pipelineYear !== year) return false;
  if (status === 'Completed' && !(statusFilter || []).includes('Completed')) return false;
  if (stage === 'Canceled' && !(stageFilter || []).includes('Canceled')) return false;
  return true;
}

// The projects of the overview's scope: those `inPortfolioScope` keeps, plus every child of the selected year
// of a programme that has at least one such child (its Completed and Canceled children included).
export function scopeProjects(cfgs, programs, opts = {}) {
  const active = new Set();
  cfgs.forEach(cfg => {
    if (cfg.programId && inPortfolioScope(cfg, opts) && cfg.pipelineYear === opts.year) active.add(cfg.programId);
  });
  return cfgs.filter(cfg => inPortfolioScope(cfg, opts)
    || (cfg.programId && cfg.pipelineYear === opts.year && active.has(cfg.programId)
        && programs.some(p => p.id === cfg.programId)));
}

// One group per programme that has at least one of `cfgs` (already filtered and ordered), by programme name.
export function groupPrograms(cfgs, programs) {
  const grouped = {};
  cfgs.forEach(cfg => {
    if (cfg.programId && programs.find(p => p.id === cfg.programId)) {
      (grouped[cfg.programId] = grouped[cfg.programId] || []).push(cfg);
    }
  });
  return programs
    .filter(prog => grouped[prog.id] && grouped[prog.id].length)
    .sort((a, b) => a.name.localeCompare(b.name))
    .map(prog => {
      const children = [...grouped[prog.id]].sort((a, b) => (a.id || '').localeCompare(b.id || ''));
      const stages = children.map(projectStage).filter(Boolean);
      return { ...prog, children, domPipeline: stages.length ? stages[0] : '' };
    });
}

if (typeof window !== 'undefined') {
  window.projectStage = projectStage;
  window.inPortfolioScope = inPortfolioScope;
  window.scopeProjects = scopeProjects;
  window.groupPrograms = groupPrograms;
}
