// Deal history rules, pure. The fee of a version read from its change-log structure snapshot
// (the /budgets rule without the ratecard entry: rate_override, else the role's hourly_rate, else 0,
// divided by the currency rate), and the stage events of a proposal's versions.

function num(v) {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
}

function structureFee(snapshot) {
  const phases = snapshot && snapshot.structure && snapshot.structure.phases;
  if (!Array.isArray(phases)) return 0;
  let total = 0;
  for (const ph of phases) {
    for (const tk of (ph && ph.tasks) || []) {
      for (const r of (tk && tk.roles) || []) {
        total += num(r.days) * num(r.rate_override ?? r.hourly_rate ?? 0);
      }
    }
  }
  const rate = Number(snapshot.currency_rate) || 1;
  return Math.round((total / rate) * 100) / 100;
}

// rows: [{ entityId, version, id, action, at, userName, snapshot }], entityId = the cost-grid version.
function stageEvents(rows) {
  const sorted = (rows || []).filter((r) => r.action !== 'delete').slice().sort((a, b) => {
    if (a.entityId !== b.entityId) return String(a.entityId) < String(b.entityId) ? -1 : 1;
    if (a.version !== b.version) return num(a.version) - num(b.version);
    return num(a.id) - num(b.id);
  });
  const events = [];
  let prev = null;
  let prevEntity = null;
  for (const r of sorted) {
    const snap = r.snapshot || {};
    const stage = snap.pipeline;
    const base = { at: r.at, versionId: r.entityId, versionLabel: snap.label, by: r.userName ?? null };
    if (r.entityId !== prevEntity) {
      prev = null;
      prevEntity = r.entityId;
      if (r.action === 'create' && stage !== 'Draft') {
        events.push({ type: 'versionCreated', ...base, stage, fee: structureFee(snap) });
      }
    } else if (prev && stage !== prev.stage) {
      if (stage !== 'Draft') {
        if (prev.stage === 'Draft') {
          events.push({ type: 'published', ...base, stage, fee: structureFee(snap) });
        } else {
          events.push({
            type: 'stage', ...base, from: prev.stage, to: stage,
            feeBefore: prev.fee, feeAfter: structureFee(snap),
          });
        }
      }
    }
    prev = { stage, fee: structureFee(snap) };
  }
  return events.sort((a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : 0));
}

function inStageSince(events, versionId, stage) {
  let best = null;
  for (const e of events || []) {
    if (e.versionId !== versionId) continue;
    const reaches = e.type === 'stage' ? e.to === stage : e.stage === stage;
    if (reaches && (best === null || e.at > best)) best = e.at;
  }
  return best === null ? { date: null, recorded: false } : { date: best, recorded: true };
}

module.exports = { structureFee, stageEvents, inStageSince };
