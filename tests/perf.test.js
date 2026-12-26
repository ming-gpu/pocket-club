const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const test = require('node:test');
const vm = require('node:vm');
const Pool = require('../physics.js');
const fixture = require('./fixture.js');

const drawSrc = readFileSync(join(__dirname, '../draw.js'), 'utf8');
const gameSrc = readFileSync(join(__dirname, '../game.js'), 'utf8');
const styleSrc = readFileSync(join(__dirname, '../style.css'), 'utf8');

function makeCanvas(w = 1010, h = 1810) {
  const counts = {};
  const bump = (k) => {
    counts[k] = (counts[k] || 0) + 1;
  };
  const gradient = { addColorStop() {} };
  const ctx = new Proxy(
    {
      canvas: { width: w, height: h },
      createLinearGradient() {
        bump('createLinearGradient');
        return gradient;
      },
      createRadialGradient() {
        bump('createRadialGradient');
        return gradient;
      },
      getImageData(x, y, gw, gh) {
        bump('getImageData');
        return { data: new Uint8ClampedArray(gw * gh * 4) };
      },
      putImageData() {
        bump('putImageData');
      },
      drawImage() {
        bump('drawImage');
      },
      save() {
        bump('save');
      },
      restore() {
        bump('restore');
      },
      fillText() {
        bump('fillText');
      },
    },
    {
      get(target, prop) {
        if (prop in target) return target[prop];
        return () => {};
      },
      set(target, prop, value) {
        if (prop === 'shadowBlur' && value > 0) bump('shadowBlurSetNonZero');
        target[prop] = value;
        return true;
      },
    },
  );
  const canvas = {
    width: w,
    height: h,
    clientWidth: 400,
    clientHeight: 716,
    getContext: () => ctx,
  };
  return {
    canvas,
    counts,
    reset() {
      for (const k of Object.keys(counts)) delete counts[k];
    },
  };
}

function drawRig(dpr = 2) {
  const wood = makeCanvas();
  const game = makeCanvas();
  const offscreen = [];
  const context = {
    Pool,
    document: {
      querySelector: (q) => (q === '#wood' ? wood.canvas : game.canvas),
      createElement: () => {
        const c = makeCanvas(128, 128);
        offscreen.push(c);
        return c.canvas;
      },
    },
    window: { devicePixelRatio: dpr },
    console,
  };
  vm.runInNewContext(drawSrc + '\nglobalThis.Paint = Paint;', context);
  return { Paint: context.Paint, wood, game, offscreen, window: context.window };
}

test('draw avoids shadowBlur and full-canvas noise readback, and caches sprites', () => {
  const { Paint, wood, game, offscreen } = drawRig(2);
  Paint.resize();

  assert.equal(wood.counts.getImageData || 0, 0, 'table resize must not read back pixels for noise');
  assert.equal(wood.counts.putImageData || 0, 0, 'table resize must not upload noise pixels');
  assert.equal(wood.counts.shadowBlurSetNonZero || 0, 0, 'table resize must not use shadowBlur');
  assert.ok(offscreen.length >= 5, 'resize should cache ball and cue stick sprites');

  // Redundant resize with identical dimensions/scale must not rebuild the table.
  wood.reset();
  Paint.resize();
  assert.equal(wood.counts.save || 0, 0, 'unchanged resize must skip rebuilding wood table');

  const balls = fixture();
  const state = {
    balls,
    angle: Pool.openingAngle(balls),
    pull: 0.4,
    phase: 'aim',
    turn: 'red',
    preview: false,
    hand: false,
    effects: [],
    turnId: 0,
  };

  for (const mode of ['aim', 'preview', 'rolling']) {
    game.reset();
    state.preview = mode === 'preview';
    state.phase = mode === 'rolling' ? 'rolling' : 'aim';
    Paint.frame(state, 16);
    assert.equal(game.counts.shadowBlurSetNonZero || 0, 0, `${mode} frame must not use shadowBlur`);
    assert.equal(
      (game.counts.createRadialGradient || 0) + (game.counts.createLinearGradient || 0),
      0,
      `${mode} frame must reuse cached sprites instead of creating gradients`,
    );
    assert.ok(game.counts.drawImage >= 16, `${mode} frame should blit cached sprites`);
  }
});

test('CSS removes costly full-viewport noise filter and canvas drop-shadow', () => {
  assert.ok(!/feTurbulence/.test(styleSrc), 'body SVG turbulence noise overlay should be removed');
  const woodBlock = styleSrc.match(/#wood\s*\{[^}]*\}/)?.[0] || '';
  assert.ok(!/filter\s*:/.test(woodBlock), '#wood canvas must not apply CSS drop-shadow filter');
});

test('game loop skips redundant canvas redraws while idle with notice, waiting for ball-in-hand, bot thinking, or no-op touch wobble', () => {
  const elements = new Map();
  let rafQueue = [];
  let frameCalls = 0;
  let now = 0;
  let timerId = 1;
  const timers = new Map();
  const element = (id) => {
    if (!elements.has(id)) {
      elements.set(id, Object.assign(new EventTarget(), {
        textContent: '',
        classList: {
          classes: new Set(),
          toggle(name, force) {
            if (force === undefined) {
              if (this.classes.has(name)) this.classes.delete(name);
              else this.classes.add(name);
            } else if (force) this.classes.add(name);
            else this.classes.delete(name);
          },
          contains(name) {
            return this.classes.has(name);
          },
        },
        style: { setProperty() {} },
        setPointerCapture() {},
        attributes: {},
        clientHeight: 200,
        clientWidth: 400,
        setAttribute(name, value) {
          this.attributes[name] = String(value);
        },
        querySelector: element,
        getBoundingClientRect: () => ({ left: 0, top: 0, width: 400, height: 600 }),
      }));
    }
    return elements.get(id);
  };

  vm.runInNewContext(gameSrc, {
    Pool: {
      ...Pool,
      rack: () => Pool.rack(() => 0.1), // Player breaks first
    },
    Paint: {
      resize() {},
      frame() {
        frameCalls++;
      },
    },
    document: Object.assign(new EventTarget(), {
      querySelector: element,
      body: element('body'),
      hidden: false,
      fonts: { ready: Promise.resolve() },
    }),
    window: Object.assign(new EventTarget(), { innerHeight: 600 }),
    performance: { now: () => now },
    requestAnimationFrame: (fn) => {
      rafQueue.push(fn);
      return rafQueue.length;
    },
    setTimeout: (fn, ms) => {
      const id = timerId++;
      timers.set(id, { fn, at: now + (ms || 0) });
      return id;
    },
    clearTimeout: (id) => timers.delete(id),
    matchMedia: () => ({ matches: false }),
    ResizeObserver: class {
      observe() {}
    },
  });

  function stepFrames(count, dtMs = 16.67) {
    for (let i = 0; i < count; i++) {
      now += dtMs;
      for (const [id, t] of [...timers]) {
        if (t.at <= now) {
          timers.delete(id);
          t.fn();
        }
      }
      const q = rafQueue;
      rafQueue = [];
      for (const fn of q) fn(now);
    }
  }

  // Player break notice runs 1150ms: must draw at most the initial frame, not every rAF.
  stepFrames(75, 16.67);
  assert.ok(frameCalls <= 2, `expected <= 2 redraws during idle notice, got ${frameCalls}`);
  assert.equal(element('#notice').textContent, '', 'notice must still clear after timeout');

  // Sub-slop slider touch wobble must not trigger redundant redraws.
  const slider = element('#slider');
  slider.dispatchEvent(Object.assign(new Event('pointerdown', { cancelable: true }), {
    pointerId: 1, pointerType: 'touch', button: 0, clientX: 25, clientY: 100,
  }));
  stepFrames(1);
  frameCalls = 0;
  for (let i = 0; i < 10; i++) {
    slider.dispatchEvent(Object.assign(new Event('pointermove', { cancelable: true }), {
      pointerId: 1, pointerType: 'touch', button: 0, clientX: 25, clientY: 101,
    }));
    stepFrames(1);
  }
  assert.equal(frameCalls, 0, 'no-op slider touch wobble must not redraw the canvas');

  // Cancel slider and verify a real aim change still redraws immediately.
  slider.dispatchEvent(Object.assign(new Event('pointercancel', { cancelable: true }), {
    pointerId: 1, pointerType: 'touch',
  }));
  stepFrames(2);
  frameCalls = 0;
  const game = element('#game');
  game.dispatchEvent(Object.assign(new Event('pointerdown', { cancelable: true }), {
    pointerId: 2, pointerType: 'touch', button: 0, clientX: 260, clientY: 440,
  }));
  stepFrames(1);
  frameCalls = 0;
  game.dispatchEvent(Object.assign(new Event('pointermove', { cancelable: true }), {
    pointerId: 2, pointerType: 'touch', button: 0, clientX: 260, clientY: 439,
  }));
  stepFrames(1);
  assert.equal(frameCalls, 1, '1px aim move must still redraw immediately');
});

test('game loop skips redundant canvas redraws during bot thinking', () => {
  const elements = new Map();
  let rafQueue = [];
  let frameCalls = 0;
  let now = 0;
  let timerId = 1;
  const timers = new Map();
  let searchYields = 0;
  const element = (id) => {
    if (!elements.has(id)) {
      elements.set(id, Object.assign(new EventTarget(), {
        textContent: '',
        classList: { toggle() {} },
        style: { setProperty() {} },
        setPointerCapture() {},
        attributes: {},
        clientHeight: 200,
        clientWidth: 400,
        setAttribute(name, value) {
          this.attributes[name] = String(value);
        },
        querySelector: element,
        getBoundingClientRect: () => ({ left: 0, top: 0, width: 400, height: 600 }),
      }));
    }
    return elements.get(id);
  };

  // Start on player turn, then foul-miss (shoot straight at nothing/weak shot) so bot enters thinking.
  const customBalls = [
    Pool.ball(0, 'cue', 400, 800),
    Pool.ball(1, 'red', 200, 400),
    Pool.ball(2, 'blue', 600, 400),
  ];
  vm.runInNewContext(gameSrc, {
    Pool: {
      ...Pool,
      rack: () => structuredClone(customBalls),
      *search(balls, hand) {
        for (let i = 0; i < 6; i++) {
          searchYields++;
          now += 6; // exceed the 5ms frame slice budget so search spans multiple frames
          yield;
        }
        return Pool.plan(balls, hand, 2);
      },
    },
    Paint: {
      resize() {},
      frame() {
        frameCalls++;
      },
    },
    document: Object.assign(new EventTarget(), {
      querySelector: element,
      body: element('body'),
      hidden: false,
      fonts: { ready: Promise.resolve() },
    }),
    window: Object.assign(new EventTarget(), { innerHeight: 600 }),
    performance: { now: () => now },
    requestAnimationFrame: (fn) => {
      rafQueue.push(fn);
      return rafQueue.length;
    },
    setTimeout: (fn, ms) => {
      const id = timerId++;
      timers.set(id, { fn, at: now + (ms || 0) });
      return id;
    },
    clearTimeout: (id) => timers.delete(id),
    matchMedia: () => ({ matches: false }),
    ResizeObserver: class {
      observe() {}
    },
  });

  function stepFrames(count, dtMs = 16.67) {
    for (let i = 0; i < count; i++) {
      now += dtMs;
      for (const [id, t] of [...timers]) {
        if (t.at <= now) {
          timers.delete(id);
          t.fn();
        }
      }
      const q = rafQueue;
      rafQueue = [];
      for (const fn of q) fn(now);
    }
  }

  // Pull minimal shot toward empty space (balls[1] is red at 200,400 -> cue goes right/up away from it)
  stepFrames(1);
  // Nudge to shoot weakly so it stops fast and hands turn to bot ('thinking')
  const slider = element('#slider');
  slider.dispatchEvent(Object.assign(new Event('pointerdown', { cancelable: true }), {
    pointerId: 1, pointerType: 'mouse', button: 0, clientX: 25, clientY: 100,
  }));
  slider.dispatchEvent(Object.assign(new Event('pointermove', { cancelable: true }), {
    pointerId: 1, pointerType: 'mouse', button: 0, clientX: 25, clientY: 112,
  }));
  slider.dispatchEvent(Object.assign(new Event('pointerup', { cancelable: true }), {
    pointerId: 1, pointerType: 'mouse', button: 0, clientX: 25, clientY: 112,
  }));

  // Let stroke + roll settle into bot thinking
  while (searchYields === 0 && now < 5000) stepFrames(1);
  assert.ok(searchYields >= 1, 'bot should enter thinking search');

  // Now bot is thinking across multiple frames with static balls -> should not redraw every frame
  frameCalls = 0;
  for (let i = 0; i < 4; i++) stepFrames(1);
  assert.equal(frameCalls, 0, `expected 0 redraws during static bot thinking ticks, got ${frameCalls}`);
});

test('physics preserves exact deterministic break positions and collision order', () => {
  const balls = fixture();
  const events = [];
  Pool.strike(balls[0], Math.atan2(-715, 35), 1);
  let ticks = 0;
  while (
    Pool.step(balls, (type, a, b, speed) =>
      events.push([ticks, type, a.id, b ? (b.id ?? `${b.x},${b.y}`) : null, +speed.toFixed(12)]),
    )
  ) {
    ticks++;
  }
  const payload = JSON.stringify({
    ticks,
    balls: balls.map((b) => [b.id, b.down, b.x, b.y, b.vx, b.vy, b.axes]),
    events,
  });
  const hash = crypto.createHash('sha256').update(payload).digest('hex');
  assert.equal(ticks, 1397);
  assert.equal(events.length, 58);
  assert.equal(hash, '2a2fc12b6d8d005a84fece9cbd19682faa93aa9ff57ffe5453b3653c1ff800bb');
});
