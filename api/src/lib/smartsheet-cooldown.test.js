const test = require('node:test');
const assert = require('node:assert/strict');
const { cooldownMs, createCooldown, createBudget, BUDGET_LIMIT, BUDGET_WINDOW_MS, DEFAULT_COOLDOWN_MS } = require('./smartsheet-cooldown');

test('cooldownMs: positive finite override, else 30000', () => {
  assert.equal(cooldownMs({}), DEFAULT_COOLDOWN_MS);
  assert.equal(cooldownMs({ SMARTSHEET_REFRESH_COOLDOWN_MS: '2000' }), 2000);
  for (const bad of ['0', '-5', 'abc', '', 'Infinity']) {
    assert.equal(cooldownMs({ SMARTSHEET_REFRESH_COOLDOWN_MS: bad }), DEFAULT_COOLDOWN_MS);
  }
});

test('take: free key starts the cooldown, a second take is refused with seconds rounded up', () => {
  let t = 1000;
  const c = createCooldown({ now: () => t, ms: 30000 });
  assert.equal(c.take('p1'), 0);
  assert.equal(c.take('p1'), 30);
  t += 100;
  assert.equal(c.take('p1'), 30);
  t += 29000;
  assert.equal(c.take('p1'), 1);
  t += 800;
  assert.equal(c.take('p1'), 1);
  t += 100;
  assert.equal(c.take('p1'), 0);
});

test('take: a refused take does not restart the window; keys are independent; window ends', () => {
  let t = 0;
  const c = createCooldown({ now: () => t, ms: 30000 });
  assert.equal(c.take('a'), 0);
  t = 20000;
  assert.equal(c.take('a'), 10);
  assert.equal(c.take('b'), 0);
  t = 30000;
  assert.equal(c.take('a'), 0);
});

test('peek: answers the seconds left without starting or restarting the cooldown', () => {
  let t = 0;
  const c = createCooldown({ now: () => t, ms: 30000 });
  assert.equal(c.peek('a'), 0);
  assert.equal(c.peek('a'), 0);
  assert.equal(c.take('a'), 0);
  t = 10000;
  assert.equal(c.peek('a'), 20);
  assert.equal(c.peek('a'), 20);
  t = 30000;
  assert.equal(c.peek('a'), 0);
  assert.equal(c.take('a'), 0);
});

test('take: ms may be a function read at each call', () => {
  let t = 0;
  let ms = 5000;
  const c = createCooldown({ now: () => t, ms: () => ms });
  assert.equal(c.take('a'), 0);
  t = 3000;
  assert.equal(c.take('a'), 2);
  ms = 1000;
  assert.equal(c.take('a'), 0);
});

test('createBudget: the limit+1th take inside the window is refused with the seconds until the oldest leaves', () => {
  let t = 0;
  const b = createBudget({ now: () => t, limit: 3, windowMs: 60000 });
  assert.equal(b.take('u'), 0);
  t = 10000;
  assert.equal(b.take('u'), 0);
  t = 20000;
  assert.equal(b.take('u'), 0);
  t = 30000;
  assert.equal(b.take('u'), 30);
  assert.equal(b.take('u'), 30);
  t = 59999;
  assert.equal(b.take('u'), 1);
});

test('createBudget: a refused take is not counted, takes leave the window one by one, keys are independent', () => {
  let t = 0;
  const b = createBudget({ now: () => t, limit: 2, windowMs: 60000 });
  assert.equal(b.take('u'), 0);
  t = 1000;
  assert.equal(b.take('u'), 0);
  assert.equal(b.take('v'), 0);
  t = 2000;
  assert.equal(b.take('u'), 58);
  t = 60000;
  assert.equal(b.take('u'), 0);
  assert.equal(b.take('u'), 1);
  t = 61000;
  assert.equal(b.take('u'), 0);
});

test('createBudget: defaults are 20 takes per 60 s', () => {
  let t = 0;
  const b = createBudget({ now: () => t });
  for (let i = 0; i < BUDGET_LIMIT; i += 1) assert.equal(b.take('u'), 0);
  assert.equal(b.take('u'), BUDGET_WINDOW_MS / 1000);
  assert.equal(BUDGET_LIMIT, 20);
});
