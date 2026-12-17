'use strict';
// Golden set of the team assistant (spec 2026-12-16-team-assistant-measure §4): checks a planner's
// expectations against the three team tables and turns them into one metric. Pure.
// An assertion marked `known: 'cycle N'` fails today because of a defect that cycle fixes: it is
// counted apart, and a known assertion that starts passing must lose its mark.

// rankResult: rankTeam's output ({ best|alternative|available: [{ role, rows: [{ name }] }] }).
function evaluateCase(caseDef, rankResult) {
  return caseDef.assertions.map(assertion => {
    const { type, table, role, name } = assertion;
    let section = ((rankResult && rankResult[table]) || []).find(s => s.role === role);
    // proposed: one entry per role; its section has the assigned person as the only row.
    if (section && table === 'proposed') section = { rows: section.status === 'assigned' ? [{ name: section.person.name }] : [] };
    if (!section) return { assertion, ok: false, detail: `no ${table} section for role ${role}` };
    const pos = section.rows.findIndex(r => r.name === name) + 1;
    const where = pos ? `${name} at position ${pos} of ${table} ${role}` : `${name} not found in ${table} ${role}`;
    const ok = type === 'expect' ? pos > 0 && pos <= (assertion.within || 1)
      : type === 'forbid' ? pos === 0
      : false;
    return { assertion, ok, detail: type === 'expect' || type === 'forbid' ? where : `unknown assertion type ${type}` };
  });
}

// evaluations: [{ id, results: evaluateCase(...) }].
function summarize(evaluations) {
  let passed = 0, total = 0, knownTotal = 0;
  const nowPassing = [];
  const perCase = evaluations.map(({ id, results }) => {
    let p = 0, t = 0;
    for (const r of results) {
      if (r.assertion.known) {
        knownTotal++;
        if (r.ok && !nowPassing.includes(id)) nowPassing.push(id);
        continue;
      }
      t++;
      if (r.ok) p++;
    }
    passed += p; total += t;
    return { id, passed: p, total: t };
  });
  return { perCase, passed, total, ratio: total ? passed / total : 1, known: { total: knownTotal, nowPassing } };
}

module.exports = { evaluateCase, summarize };
