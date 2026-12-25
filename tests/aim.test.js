const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const test = require('node:test');
const vm = require('node:vm');
const Pool = require('../physics.js');
const draw = readFileSync(join(__dirname, '../draw.js'), 'utf8');

function canvas() {
  const gradient = { addColorStop() {} };
  const ctx = new Proxy(
    {},
    {
      get(target, prop) {
        if (prop === 'createLinearGradient' || prop === 'createRadialGradient') return () => gradient;
        if (prop in target) return target[prop];
        return () => {};
      },
      set(target, prop, value) {
        target[prop] = value;
        return true;
      },
    },
  );
  return { getContext: () => ctx, clientWidth: 400, clientHeight: 600 };
}

function drawRig() {
  const calls = { trace: 0, preview: 0 };
  const context = {
    Pool: {
      ...Pool,
      trace(...args) {
        calls.trace++;
        return Pool.trace(...args);
      },
      preview(...args) {
        calls.preview++;
        return Pool.preview(...args);
      },
    },
    document: { querySelector: () => canvas() },
    window: { devicePixelRatio: 1 },
    console,
  };
  vm.runInNewContext(draw + '\nglobalThis.Paint = Paint;', context);
  const balls = [Pool.ball(0, 'cue', 400, 800), Pool.ball(1, 'red', 600, 650)];
  const state = {
    balls,
    angle: 0,
    pull: 0.5,
    phase: 'aim',
    turn: 'red',
    preview: false,
    hand: false,
    effects: [],
    turnId: 0,
  };
  return { calls, state, Paint: context.Paint };
}

test('preview-off aim caches the cue trace and never runs full preview', () => {
  const { calls, state, Paint } = drawRig();
  Paint.frame(state, 0);
  assert.deepEqual(calls, { trace: 1, preview: 0 });
  Paint.frame(state, 16);
  state.pull = 0.8;
  Paint.frame(state, 32);
  assert.deepEqual(calls, { trace: 1, preview: 0 });
  state.angle += 0.01;
  Paint.frame(state, 48);
  assert.deepEqual(calls, { trace: 2, preview: 0 });
  state.balls[0].x += 1;
  Paint.frame(state, 64);
  assert.deepEqual(calls, { trace: 3, preview: 0 });
  state.turnId++;
  Paint.frame(state, 80);
  assert.deepEqual(calls, { trace: 4, preview: 0 });
});

test('preview-on aim still runs the full cached preview', () => {
  const { calls, state, Paint } = drawRig();
  state.preview = true;
  Paint.frame(state, 0);
  assert.deepEqual(calls, { trace: 0, preview: 1 });
  Paint.frame(state, 16);
  assert.deepEqual(calls, { trace: 0, preview: 1 });
  state.angle += 0.01;
  Paint.frame(state, 32);
  assert.deepEqual(calls, { trace: 0, preview: 2 });
});

test('tiny angle changes invalidate the trace without quantization or snapping', () => {
  const { calls, state, Paint } = drawRig();
  for (let i = 0; i < 5; i++) {
    state.angle += 1e-6;
    Paint.frame(state, i * 16);
    assert.equal(calls.trace, i + 1, 'every tiny angle change must refresh the aim trace');
    assert.equal(calls.preview, 0);
  }
  const positions = [];
  for (let i = 0; i < 5; i++) {
    const { state: s, Paint: p } = drawRig();
    s.angle = i * 1e-6;
    p.frame(s, 0);
    positions.push(Pool.trace(s.balls, s.angle).x);
  }
  assert.ok(new Set(positions).size === positions.length, 'sub-degree aim changes must remain distinct');
});
