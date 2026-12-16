'use strict';
// The target project out of a resource profile (spec 2026-12-16-team-assistant-fixes §2): the score
// measures experience outside the project being staffed; hours already on it stay in hoursOnProject.
// Pure. The profile has its topics resolved (resolveProfileTopics) and its tasks' topics resolved
// (resolveProfileTaskTopics: tasks[].topics = [{ id, name }]).

const round2 = n => Math.round((n + Number.EPSILON) * 100) / 100;
const minus = (a, b) => Math.max(0, round2((Number(a) || 0) - (Number(b) || 0)));
const without = (list, gone) => (list || []).filter(c => !gone.has(c));

// The profile's project codes whose project is the target.
function targetCodes(profile, projectId) {
  if (!profile || !profile.projects || !projectId) return [];
  return Object.entries(profile.projects).filter(([, p]) => p && p.projectId === projectId).map(([code]) => code);
}

// A copy of the profile without the given project codes: projects, role hours (by byProject), topic
// direct hours (by the removed projects' tasks) and tag hours (by the removed projects' hours).
// A role without byProject cannot be split and keeps its hours.
function profileWithoutProjects(profile, codes) {
  if (!profile) return profile;
  const gone = new Set([...(codes || [])].filter(c => profile.projects && profile.projects[c]));
  if (!gone.size) return profile;
  const p = structuredClone(profile);

  // Hours per topic carried by the removed projects' tasks.
  const topicHours = new Map();
  for (const c of gone) {
    for (const t of p.projects[c].tasks || []) {
      for (const tp of t.topics || []) topicHours.set(tp.id, (topicHours.get(tp.id) || 0) + (Number(t.hours) || 0));
    }
  }

  p.roles = (p.roles || []).map(r => {
    if (!r.byProject) return r;
    let hours = r.hours;
    for (const c of gone) if (r.byProject[c]) { hours = minus(hours, r.byProject[c].hours); delete r.byProject[c]; }
    return { ...r, hours, ...(r.projectCodes ? { projectCodes: without(r.projectCodes, gone) } : {}) };
  });

  for (const [slug, d] of Object.entries(p.dimensions || {})) {
    d.values = (d.values || []).map(v => {
      const removed = (v.projectCodes || []).filter(c => gone.has(c)).reduce((s, c) => s + (Number(p.projects[c].hours) || 0), 0);
      return { ...v, hours: minus(v.hours, removed), projectCodes: without(v.projectCodes, gone) };
    }).filter(v => v.hours > 0);
    if (!d.values.length) delete p.dimensions[slug];
  }

  p.topics = (p.topics || []).map(t => {
    const projectCodes = without(t.projectCodes, gone);
    const context = t.context ? { ...t.context, projectCodes: without(t.context.projectCodes, gone) } : t.context;
    if (!t.direct) return { ...t, projectCodes, ...(context ? { context } : {}) };
    const hours = minus(t.direct.hours, topicHours.get(t.id));
    const directCodes = without(t.direct.projectCodes, gone);
    if (hours > 0 && directCodes.length) return { ...t, projectCodes, direct: { hours, projectCodes: directCodes }, context };
    if (!projectCodes.length) return null;
    // No direct hours left: the topic is still named by the remaining projects, so it is context there.
    return { ...t, projectCodes, direct: { hours: 0, projectCodes: [] }, context: { projectCodes } };
  }).filter(Boolean);

  for (const c of gone) delete p.projects[c];
  return p;
}

module.exports = { profileWithoutProjects, targetCodes };
