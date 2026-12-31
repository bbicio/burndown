// Per-key cooldown kept in memory (no I/O). `take(key)` answers 0 and starts the cooldown when the key is
// free, otherwise the seconds left (rounded up, at least 1) without restarting it.

const DEFAULT_COOLDOWN_MS = 30000;

function cooldownMs(env = process.env) {
  const n = Number(env.SMARTSHEET_REFRESH_COOLDOWN_MS);
  return Number.isFinite(n) && n > 0 ? n : DEFAULT_COOLDOWN_MS;
}

function createCooldown({ now = Date.now, ms = cooldownMs } = {}) {
  const last = new Map();
  function peek(key) {
    const t = now();
    const window = typeof ms === 'function' ? ms() : ms;
    const before = last.get(key);
    if (before !== undefined && t - before < window) {
      return Math.max(1, Math.ceil((window - (t - before)) / 1000));
    }
    return 0;
  }
  return {
    // Same answer as `take`, without starting the cooldown.
    peek,
    take(key) {
      const left = peek(key);
      if (left === 0) last.set(key, now());
      return left;
    },
  };
}

const BUDGET_LIMIT = 20;
const BUDGET_WINDOW_MS = 60000;

// Sliding-window budget per key: at most `limit` takes in any `windowMs`. `take(key)` answers 0 and counts
// the take when the key is under budget, otherwise the seconds until its oldest take leaves the window
// (rounded up, at least 1) without counting.
function createBudget({ now = Date.now, limit = BUDGET_LIMIT, windowMs = BUDGET_WINDOW_MS } = {}) {
  const takes = new Map();
  return {
    take(key) {
      const t = now();
      const window = typeof windowMs === 'function' ? windowMs() : windowMs;
      const max = typeof limit === 'function' ? limit() : limit;
      const live = (takes.get(key) || []).filter(x => t - x < window);
      if (live.length >= max) {
        takes.set(key, live);
        return Math.max(1, Math.ceil((window - (t - live[0])) / 1000));
      }
      live.push(t);
      takes.set(key, live);
      return 0;
    },
  };
}

module.exports = { DEFAULT_COOLDOWN_MS, BUDGET_LIMIT, BUDGET_WINDOW_MS, cooldownMs, createCooldown, createBudget };
