const test = require('node:test');
const assert = require('node:assert/strict');
const { cooldownMs, createCooldown, DEFAULT_COOLDOWN_MS } = require('./smartsheet-cooldown');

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
