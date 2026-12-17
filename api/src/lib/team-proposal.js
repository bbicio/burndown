'use strict';
// Joint "Proposed team" of the team assistant (spec 2026-12-17-team-assistant-proposed-team §2).
// Greedy: the feasible (role, candidate) pair with the highest score is assigned first, and the hours
// are taken from the candidate's weekly free-hours register so nobody goes over capacity.
const { WEEKLY_TARGET_HOURS } = require('./team-load');

const EPS = 0.01;
const REASONS = {
  'no-future-window': 'no-future-window',
  'no-candidates': 'no-candidates',
  'capacity-taken': 'capacity-taken',
  'no-capacity': 'no-capacity',
};
const round1 = x => Math.round(x * 10) / 10;

// roles: [{ code, label, neededHours, window, weeks: [weekKey] (future only), candidates }]; loads: Map resourceId → { weeks }.
function proposeTeam({ roles, loads }) {
  const register = new Map(); // resourceId → { weekKey: free hours }
  const freeOf = (id, k) => {
    let reg = register.get(id);
    if (!reg) { reg = {}; register.set(id, reg); }
    if (reg[k] === undefined) {
      const l = loads && loads.get(id);
      reg[k] = Math.max(0, WEEKLY_TARGET_HOURS - ((l && l.weeks[k] && l.weeks[k].hours) || 0));
    }
    return reg[k];
  };
  const freeIn = (id, weeks) => weeks.reduce((s, k) => s + freeOf(id, k), 0);

  const entries = roles.map(r => ({ role: r.code, roleLabel: r.label, neededHours: r.neededHours, window: r.window }));
  const initialFree = new Map(); // `${roleIdx}|${id}` → free in the window before any assignment
  roles.forEach((r, i) => r.candidates.forEach(c => initialFree.set(`${i}|${c.resourceId}`, freeIn(c.resourceId, r.weeks))));

  const pending = new Set();
  roles.forEach((r, i) => {
    if (!(r.neededHours > EPS)) entries[i].status = 'no-hours-left';
    else pending.add(i);
  });

  const assignments = []; // { roleIdx, resourceId, name }
  for (;;) {
    let best = null;
    for (const i of pending) {
      const r = roles[i];
      if (!r.weeks.length) continue;
      for (const c of r.candidates) {
        const free = freeIn(c.resourceId, r.weeks);
        if (free < r.neededHours - EPS) continue;
        const better = !best || c.score > best.c.score
          || (c.score === best.c.score && (free > best.free
            || (free === best.free && (c.name.localeCompare(best.c.name) < 0
              || (c.name === best.c.name && i < best.i)))));
        if (better) best = { i, c, free };
      }
    }
    if (!best) break;
    const { i, c, free } = best;
    const r = roles[i];
    let remaining = r.neededHours;
    const used = new Set(); // weeks this assignment took hours from
    while (remaining > EPS) {
      const open = r.weeks.filter(k => freeOf(c.resourceId, k) > 0);
      if (!open.length) break;
      const share = remaining / open.length;
      for (const k of open) {
        const take = Math.min(share, freeOf(c.resourceId, k));
        register.get(c.resourceId)[k] -= take;
        remaining -= take;
        if (take > 0) used.add(k);
      }
    }
    entries[i].status = 'assigned';
    entries[i].person = {
      resourceId: c.resourceId, name: c.name, roleCode: c.roleCode, roleLabel: c.roleLabel, score: c.score,
      table: c.table, rationale: c.rationale, freeBefore: round1(free), freeAfter: round1(freeIn(c.resourceId, r.weeks)),
      hoursPerWeek: round1(r.neededHours / r.weeks.length),
    };
    assignments.push({ roleIdx: i, resourceId: c.resourceId, name: c.name, used });
    pending.delete(i);
  }

  for (const i of pending) {
    const r = roles[i];
    const e = entries[i];
    e.status = 'not-covered';
    if (!r.weeks.length) {
      e.reason = REASONS['no-future-window'];
      e.reasonText = 'The role has no future dates, so availability cannot be checked.';
    } else if (!r.candidates.length) {
      e.reason = REASONS['no-candidates'];
      e.reasonText = 'Nobody in the pool qualifies for this role.';
    } else {
      const had = new Set(r.candidates.filter(c => initialFree.get(`${i}|${c.resourceId}`) >= r.neededHours - EPS).map(c => c.resourceId));
      // One entry per candidate, naming only the assignments that took hours from this role's weeks:
      // those are the ones that used up the capacity.
      const byPerson = new Map(); // resourceId → { name, labels }, in assignment order
      for (const a of assignments) {
        if (!had.has(a.resourceId) || !r.weeks.some(k => a.used.has(k))) continue;
        if (!byPerson.has(a.resourceId)) byPerson.set(a.resourceId, { name: a.name, labels: [] });
        byPerson.get(a.resourceId).labels.push(roles[a.roleIdx].label);
      }
      const took = [...byPerson.values()].map(p => `${p.name} → ${p.labels.join(', ')}`);
      if (took.length) {
        e.reason = REASONS['capacity-taken'];
        e.reasonText = `The candidates with enough free hours were assigned to other roles: ${took.join(', ')}.`;
      } else {
        const closest = r.candidates.map(c => ({ c, free: freeIn(c.resourceId, r.weeks) }))
          .sort((a, b) => b.free - a.free || b.c.score - a.c.score || a.c.name.localeCompare(b.c.name))[0];
        e.reason = REASONS['no-capacity'];
        e.reasonText = `Nobody has ${Math.round(r.neededHours)} h free between ${r.window.from} and ${r.window.to}; the closest, ${closest.c.name}, has ${Math.round(closest.free)} h.`;
      }
    }
  }
  return entries;
}

module.exports = { proposeTeam, REASONS };
