const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const test = require('node:test');
const vm = require('node:vm');
const { join } = require('node:path');
const Pool = require('../physics.js');
const game = readFileSync(join(__dirname, '../game.js'), 'utf8');

// Run the actual game handlers with predictable geometry, frames and opening turn.
function controlsRig(pointerType = 'touch') {
  const elements = new Map(), frames = [], shots = [];
  let angle, time = 0;
  const element = (id) => {
    if (!elements.has(id)) elements.set(id, Object.assign(new EventTarget(), {
      classList: { toggle() {} }, style: { setProperty() {} }, setPointerCapture() {},
      attributes: {}, clientHeight: 200,
      setAttribute(name, value) { this.attributes[name] = String(value); },
      querySelector: element,
      getBoundingClientRect: () => ({ left: 0, top: 0, width: 400, height: 600 }),
    }));
    return elements.get(id);
  };
  vm.runInNewContext(game, {
    Pool: {
      ...Pool, rack: () => Pool.rack(() => 0.1),
      strike(ball, angle, strength) {
        shots.push(strength);
        Pool.strike(ball, angle, strength);
      },
    },
    Paint: { resize() {}, frame(state) { angle = state.angle; } },
    document: Object.assign(new EventTarget(), {
      querySelector: element, body: element('body'), fonts: { ready: Promise.resolve() },
    }),
    window: Object.assign(new EventTarget(), { innerHeight: 600 }),
    requestAnimationFrame: (fn) => frames.push(fn),
    matchMedia: () => ({ matches: false }),
    ResizeObserver: class { observe() {} },
  });
  const slider = element('#slider');
  return {
    shots,
    shown: () => slider.attributes['aria-valuenow'],
    angle: () => angle,
    pointer(type, clientY, clientX = 25, target = '#slider') {
      element(target).dispatchEvent(Object.assign(new Event('pointer' + type, { cancelable: true }), {
        pointerId: 1, pointerType, button: 0, clientX, clientY,
      }));
    },
    advance(count = 10) {
      for (let i = 0; i < count; i++) {
        time += 16;
        frames.shift()?.(time);
      }
    },
  };
}

for (const type of ['touch', 'mouse']) {
  test(`${type} release fires at the last displayed power, not the lift position`, () => {
    const r = controlsRig(type);
    r.pointer('down', 100);
    r.pointer('move', 185);
    assert.equal(r.shown(), '50');
    r.pointer('up', 176);
    r.advance();
    assert.deepEqual(r.shots, [0.5]);
  });
}

test('small touch movements around the chosen power do not change the shot', () => {
  const r = controlsRig();
  r.pointer('down', 100);
  r.pointer('move', 180);
  r.pointer('move', 185); // A small but intentional adjustment still works.
  r.pointer('move', 183); // A lift can produce a final pointermove as well.
  assert.equal(r.shown(), '50');
  r.pointer('up', 182);
  r.advance();
  assert.deepEqual(r.shots, [0.5]);
});

test('dragging back to zero cancels even if the lift position moves down again', () => {
  const r = controlsRig();
  r.pointer('down', 100);
  r.pointer('move', 185);
  r.pointer('move', 100);
  assert.equal(r.shown(), '0');
  r.pointer('up', 115);
  r.advance();
  assert.deepEqual(r.shots, []);
});

for (const type of ['touch', 'mouse']) {
  test(`${type} aim release keeps the last dragged angle`, () => {
    const r = controlsRig(type);
    const aim = (event, x, y) => r.pointer(event, y, x, '#game');
    r.advance(1);
    const initial = r.angle();
    aim('down', 260, 440);
    aim('move', 260, 400);
    r.advance(1);
    const selected = r.angle();
    assert.notEqual(selected, initial);
    aim('up', 260, 380);
    r.advance(1);
    assert.equal(r.angle(), selected);
    assert.deepEqual(r.shots, []);
  });
}

test('one-pixel touch aim steps move the cue continuously and release keeps the angle', () => {
  const r = controlsRig();
  const aim = (event, y) => r.pointer(event, y, 260, '#game');
  aim('down', 440);
  r.advance(1);
  let selected = r.angle();
  for (const y of [439, 438, 437]) {
    aim('move', y);
    r.advance(1);
    const next = r.angle();
    assert.notEqual(next, selected, `1px touch aim step to y=${y} must turn the cue`);
    assert.ok(Math.abs(next - selected) < 0.05, 'a 1px step must stay a fine adjustment');
    selected = next;
  }
  aim('up', 400); // Lifting away from the last drag point must not jump the aim.
  r.advance(1);
  assert.equal(r.angle(), selected);
  assert.deepEqual(r.shots, []);
});

test('sub-pixel touch aim remains continuous with no deadband or snap', () => {
  const r = controlsRig();
  const aim = (event, y) => r.pointer(event, y, 260, '#game');
  aim('down', 440);
  r.advance(1);
  let previous = r.angle();
  const seen = new Set([previous]);
  for (const y of [439.75, 439.5, 439.25, 439, 438.75]) {
    aim('move', y);
    r.advance(1);
    const current = r.angle();
    assert.notEqual(current, previous, `sub-pixel aim move to ${y} must not be deadbanded`);
    assert.ok(Math.abs(current - previous) < 0.01, 'each sub-pixel move should stay a small continuous step');
    seen.add(current);
    previous = current;
  }
  assert.equal(seen.size, 6);
  aim('up', 438.75);
  r.advance(1);
  assert.equal(r.angle(), previous);
});
