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
// A role without byProject cannot be split and keeps its hours, and so does a topic whose hours on the target
// no task records (a profile built before task topicIds existed): "Rebuild all" in profile-jobs.html fixes both.
// finalTopicId(rawId) → the approved final topic id or null, for tasks that carry raw `topicIds`.
function profileWithoutProjects(profile, codes, finalTopicId) {
  if (!profile) return profile;
  const gone = new Set([...(codes || [])].filter(c => profile.projects && profile.projects[c]));
  if (!gone.size) return profile;
  const p = structuredClone(profile);

  // Hours per final topic carried by the removed projects' tasks. The profile added a task's hours once per
  // RAW topic id and resolveProfileTopics summed the raw ids merged into one final topic, so with raw
  // `topicIds` (and finalTopicId to resolve them) the same is subtracted; resolved `topics` count once each.
  const topicHours = new Map();
  const add = (id, h) => topicHours.set(id, (topicHours.get(id) || 0) + h);
  for (const c of gone) {
    for (const t of p.projects[c].tasks || []) {
      const h = Number(t.hours) || 0;
      if (Array.isArray(t.topicIds) && finalTopicId) {
        for (const raw of t.topicIds) { const f = finalTopicId(raw); if (f) add(f, h); }
      } else for (const tp of t.topics || []) add(tp.id, h);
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
    if (!t.direct) return projectCodes.length ? { ...t, projectCodes, ...(context ? { context } : {}) } : null;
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
