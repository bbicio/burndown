// Month-end pipeline snapshot job (spec 2026-12-18-pipeline-reporting-c2-snapshot-engine §4). Every 60 s it
// asks whether the last month end (in Europe/Rome) is due — no snapshot, no recorded failure, at most 7 days
// late — and takes it. The state lives in the database, never in memory; a failure is never retried here,
// only on request (POST /api/pipeline-snapshots/retry).
const { todayInRome } = require('../lib/dates');
const { lastMonthEnd, monthEndDue } = require('../lib/pipeline-reporting');

const TICK_MS = 60 * 1000;
let busy = false;

const service = () => require('./pipeline-snapshots');

async function tickOnce({ now = new Date(), state = (a) => service().monthEndState(a), take = (a) => service().takeMonthEnd(a) } = {}) {
  const today = todayInRome(now);
  const asOf = lastMonthEnd(today);
  const s = await state(asOf);
  const { due } = monthEndDue({ today, hasSnapshot: s.hasSnapshot, hasFailure: !!s.failure });
  if (!due) return { ran: false, asOf };
  const result = await take({ asOf, trigger: 'automatic', userId: null });
  return { ran: true, asOf, result };
}

async function tick() {
  if (busy) return;
  busy = true;
  try {
    await tickOnce();
  } catch (err) {
    console.warn('[pipeline-snapshot-worker] tick:', err.message);
  } finally {
    busy = false;
  }
}

function start() {
  setInterval(tick, TICK_MS).unref();
  console.log('[pipeline-snapshot-worker] started (tick every 60 s)');
}

module.exports = { tickOnce, start };
