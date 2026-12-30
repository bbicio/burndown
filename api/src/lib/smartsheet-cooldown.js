// Per-key cooldown kept in memory (no I/O). `take(key)` answers 0 and starts the cooldown when the key is
// free, otherwise the seconds left (rounded up, at least 1) without restarting it.

const DEFAULT_COOLDOWN_MS = 30000;

function cooldownMs(env = process.env) {
  const n = Number(env.SMARTSHEET_REFRESH_COOLDOWN_MS);
  return Number.isFinite(n) && n > 0 ? n : DEFAULT_COOLDOWN_MS;
}

function createCooldown({ now = Date.now, ms = cooldownMs } = {}) {
  const last = new Map();
  return {
    take(key) {
      const t = now();
      const window = typeof ms === 'function' ? ms() : ms;
      const before = last.get(key);
      if (before !== undefined && t - before < window) {
        return Math.max(1, Math.ceil((window - (t - before)) / 1000));
      }
      last.set(key, t);
      return 0;
    },
  };
}

module.exports = { DEFAULT_COOLDOWN_MS, cooldownMs, createCooldown };
