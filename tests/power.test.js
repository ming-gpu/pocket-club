const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const test = require('node:test');
const vm = require('node:vm');
const { join } = require('node:path');
const Pool = require('../physics.js');
const game = readFileSync(join(__dirname, '../game.js'), 'utf8');

// Run the actual game handlers with predictable geometry, frames and opening turn.
function sliderRig(pointerType = 'touch') {
  const elements = new Map(), frames = [], shots = [];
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
    Paint: { resize() {}, frame() {} },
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
    pointer(type, clientY) {
      slider.dispatchEvent(Object.assign(new Event('pointer' + type, { cancelable: true }), {
        pointerId: 1, pointerType, button: 0, clientX: 25, clientY,
      }));
    },
    advance() {
      for (let t = 16; t <= 160; t += 16) frames.shift()?.(t);
    },
  };
}

for (const type of ['touch', 'mouse']) {
  test(`${type} release fires at the last displayed power, not the lift position`, () => {
    const r = sliderRig(type);
    r.pointer('down', 100);
    r.pointer('move', 185);
    assert.equal(r.shown(), '50');
    r.pointer('up', 176);
    r.advance();
    assert.deepEqual(r.shots, [0.5]);
  });
}

test('small touch movements around the chosen power do not change the shot', () => {
  const r = sliderRig();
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
  const r = sliderRig();
  r.pointer('down', 100);
  r.pointer('move', 185);
  r.pointer('move', 100);
  assert.equal(r.shown(), '0');
  r.pointer('up', 115);
  r.advance();
  assert.deepEqual(r.shots, []);
});
