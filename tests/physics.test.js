const test = require('node:test');
const assert = require('node:assert/strict');
const P = require('../physics.js');

function roll(balls) {
  const events = [];
  let ticks = 0;
  while (P.step(balls, (type, a, b) => events.push({ type, a, b }))) {
    assert.ok(++ticks < 2400, 'shot must settle within ten seconds');
  }
  return events;
}

function sumSquaredSpeed(balls) {
  return balls.reduce((sum, b) => sum + b.vx * b.vx + b.vy * b.vy, 0);
}

test('equal-mass full hits conserve momentum, separate once, and lose moderate energy', () => {
  const cue = P.ball(0, 'cue', 400, 800);
  const object = P.ball(1, 'blue', 400 + 2 * P.R - 0.01, 800);
  cue.vx = 1000;
  const before = sumSquaredSpeed([cue, object]);
  const hits = [];
  P.step([cue, object], (type, a, b) => {
    if (type === 'hit') hits.push({ a, b, avx: a.vx, avy: a.vy, bvx: b.vx, bvy: b.vy });
  });
  assert.equal(hits.length, 1);
  const hit = hits[0];
  const after = sumSquaredSpeed([cue, object]);
  const struck = Math.hypot(object.vx, object.vy);
  assert.ok(Math.abs(hit.avx + hit.bvx - (cue.vx + object.vx)) < 1e-9, 'impact momentum x');
  assert.ok(Math.abs(hit.avy + hit.bvy - (cue.vy + object.vy)) < 1e-9, 'impact momentum y');
  assert.ok(struck > 900 && struck < 980, `struck speed ${struck} should be clearly below 1000`);
  assert.ok(Math.hypot(cue.vx, cue.vy) < struck * 0.1, 'striker should slow sharply on a full hit');
  assert.ok(after > before * 0.85 && after < before * 0.95, `summed squared speeds ${before} -> ${after}`);
  const repeat = [];
  P.step([cue, object], (type) => repeat.push(type));
  assert.ok(!repeat.includes('hit'), 'separating balls must not receive another impulse');
});

test('glancing hits preserve tangential velocity and impact momentum', () => {
  const angle = Math.PI / 4;
  const cue = P.ball(0, 'cue', 200, 800);
  const object = P.ball(
    1,
    'blue',
    200 + 2 * P.R * Math.cos(angle) + 0.99 * 1000 * P.dt,
    800 + 2 * P.R * Math.sin(angle),
  );
  cue.vx = 1000;
  let hit;
  P.step([cue, object], (type, a, b) => {
    if (type !== 'hit') return;
    const d = P.distance(a, b);
    hit = { a, b, nx: (b.x - a.x) / d, ny: (b.y - a.y) / d, avx: a.vx, avy: a.vy, bvx: b.vx, bvy: b.vy };
  });
  assert.ok(hit, 'offset balls should collide');
  const tx = -hit.ny,
    ty = hit.nx;
  const aBefore = hit.avx * tx + hit.avy * ty;
  const aAfter = cue.vx * tx + cue.vy * ty;
  const bBefore = hit.bvx * tx + hit.bvy * ty;
  const bAfter = object.vx * tx + object.vy * ty;
  assert.ok(Math.abs(aAfter - aBefore) < 1e-9, 'cue tangential velocity changed');
  assert.ok(Math.abs(bAfter - bBefore) < 1e-9, 'object tangential velocity changed');
  assert.ok(Math.abs(hit.avx + hit.bvx - cue.vx - object.vx) < 1e-9, 'momentum x');
  assert.ok(Math.abs(hit.avy + hit.bvy - cue.vy - object.vy) < 1e-9, 'momentum y');
  const closing = hit.nx * (hit.avx - hit.bvx) + hit.ny * (hit.avy - hit.bvy);
  const opening = hit.nx * (cue.vx - object.vx) + hit.ny * (cue.vy - object.vy);
  assert.ok(closing > 0 && opening < 0 && Math.abs(opening) < closing, 'normal speed should reverse with loss');
});

test('overlapping separating balls are not given an impulse', () => {
  const cue = P.ball(0, 'cue', 400, 800);
  const object = P.ball(1, 'blue', 400 + 2 * P.R - 10, 800);
  cue.vx = -600;
  object.vx = 600;
  const drag = 1 - P.dt * 0.47;
  const hits = [];
  P.step([cue, object], (type) => hits.push(type));
  assert.deepEqual(hits, []);
  assert.ok(Math.abs(cue.vx + 600 * drag) < 1e-9);
  assert.ok(Math.abs(object.vx - 600 * drag) < 1e-9);
  assert.ok(P.distance(cue, object) >= 2 * P.R - 1e-9);
});

test('full rack impacts never increase summed squared speeds', () => {
  const balls = P.rack();
  P.strike(balls[0], P.openingAngle(balls), 1);
  let previous = sumSquaredSpeed(balls),
    hits = 0,
    ticks = 0;
  while (P.step(balls, (type) => (type === 'hit' ? hits++ : 0))) {
    assert.ok(++ticks < 2400);
    const current = sumSquaredSpeed(balls);
    assert.ok(current <= previous + 1e-6, `energy increased ${previous} -> ${current}`);
    previous = current;
  }
  assert.ok(hits >= 14);
});

test('the rack has seven balls per side and a legal opening shot', () => {
  const balls = P.rack();
  for (const color of ['red', 'blue']) assert.equal(balls.filter((b) => b.color === color).length, 7);
  const a = Math.atan2(-715, 35);
  const guide = P.trace(balls, a);
  assert.equal(guide.target, balls[1]);
  assert.ok(Math.abs(P.distance(guide.target, guide) - 2 * P.R) < 0.001);
  balls[0].vx = 4500 * Math.cos(a);
  balls[0].vy = 4500 * Math.sin(a);
  const events = roll(balls);
  assert.equal(events[0].b, guide.target);
  assert.ok(events.filter((e) => e.type === 'hit').length >= 14);
  assert.equal(balls[5].down, false);
});
test('a strong break moves every ball clear of its starting position', () => {
  for (const [power, offset] of [
    [0.8, 0],
    [0.9, 0],
    [1, 0],
    [1, -0.01],
    [1, 0.01],
  ]) {
    const balls = P.rack();
    const start = balls.map(({ x, y }) => ({ x, y }));
    const farthest = balls.map(() => 0);
    P.strike(balls[0], P.openingAngle(balls) + offset, power);
    let ticks = 0;
    while (P.step(balls, () => {}, false)) {
      assert.ok(++ticks < 2400);
      for (const b of balls) farthest[b.id] = Math.max(farthest[b.id], P.distance(start[b.id], b));
    }
    for (const b of balls.slice(1)) {
      assert.ok(
        farthest[b.id] > 2 * P.R,
        `Ball ${b.id} moved ${farthest[b.id]} at power ${power}, offset ${offset}`,
      );
    }
  }
});

test('a 20% shot matches the recorded two-cushion path within a ball radius', () => {
  const c = P.ball(0, 'cue', 596, 186);
  c.vx = 900;
  // Android recording at 60 fps. The left cushion is at x = 142.
  const readings = [
    [100, 801],
    [130, 498],
    [160, 262],
    [190, 248],
    [220, 380],
    [250, 483],
    [280, 564],
    [300, 597],
  ];
  let frame = 79;
  for (const [sample, x] of readings) {
    for (; frame < sample; frame++) for (let i = 0; i < 4; i++) P.step([c], () => {});
    assert.ok(Math.abs(c.x + 142 - x) < P.R, 'frame ' + sample + ' measured ' + (c.x + 142));
  }
});
test('all six pockets accept straight shots and register one scratch each', () => {
  for (const p of P.pockets) {
    const c = P.ball(0, 'cue', 400, 800);
    c.vx = (p.x - c.x) * 2;
    c.vy = (p.y - c.y) * 2;
    const events = roll([c]);
    assert.deepEqual(
      events.map((e) => e.type),
      ['pot'],
    );
    assert.equal(events[0].b, p);
    assert.ok(c.down);
  }
});
test('a scratch, wrong first contact or miss gives ball in hand', () => {
  for (const [first, pots] of [
    ['red', ['red', 'cue']],
    ['black', []],
    ['blue', ['red']],
    [null, []],
  ]) {
    assert.deepEqual(P.outcome('red', 'red', first, pots), { turn: 'blue', foul: true, keep: false });
  }
  assert.equal(P.outcome('red', 'red', 'red', ['red']).turn, 'red');
  assert.equal(P.outcome('red', 'red', 'red', []).turn, 'blue');
});
test('the 8 must be last and the cue must stay up', () => {
  assert.equal(P.outcome('blue', 'blue', 'blue', ['blue', 'black']).winner, 'red');
  assert.equal(P.outcome('blue', 'black', 'black', ['black', 'cue']).winner, 'red');
  assert.equal(P.outcome('blue', 'black', 'black', ['black']).winner, 'blue');
});
test('the bot can place the cue ball and pocket an open shot', () => {
  const balls = [P.ball(0, 'cue', 200, 1130), P.ball(1, 'blue', 300, 800)];
  const plan = P.plan(balls, true, 2);
  assert.ok(P.canPlace(plan.pos, balls));
  assert.equal(P.canPlace(balls[1], balls), false);
  Object.assign(balls[0], plan.pos, {
    vx: 4500 * plan.power * Math.cos(plan.angle),
    vy: 4500 * plan.power * Math.sin(plan.angle),
  });
  roll(balls);
  assert.ok(balls[1].down);
  assert.equal(P.goal(balls, 'blue'), 'black');
});

test('1,000 shuffled racks retain the triangle, center 8 and legal first shot', () => {
  let seed = 147;
  const random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 2 ** 32;
  const orders = new Set();
  let playerStarts = 0;
  for (let n = 0; n < 1000; n++) {
    const balls = P.rack(random);
    assert.equal(balls.length, 16);
    for (const color of ['red', 'blue']) assert.equal(balls.filter((b) => b.color === color).length, 7);
    assert.equal(balls[5].color, 'black');
    if (balls[1].color === 'red') playerStarts++;
    assert.notEqual(balls[11].color, balls[15].color);
    assert.deepEqual([balls[0].x, balls[0].y], [365, 1200]);
    let id = 1;
    for (let row = 0; row < 5; row++)
      for (let j = 0; j <= row; j++) {
        const b = balls[id++];
        assert.equal(b.x, 400 + (j - row / 2) * 47.18);
        assert.equal(b.y, 485 - row * 40.86);
      }
    assert.equal(P.trace(balls, P.openingAngle(balls)).target, balls[1]);
    orders.add(balls.map((b) => b.color).join(','));
  }
  assert.ok(orders.size > 500);
  assert.ok(playerStarts > 440 && playerStarts < 560);
  console.log(playerStarts, 'player breaks and', 1000 - playerStarts, 'bot breaks');
  console.log(orders.size, 'distinct orders in 1,000 games');
});

test('each ball rolls by distance divided by radius and retains orientation through rebounds', () => {
  for (const [vx, vy] of [
    [420, 0],
    [-400, 310],
    [0, -540],
  ]) {
    const b = P.ball(1, 'black', 400, 800);
    b.vx = vx;
    b.vy = vy;
    let previous = [...b.axes];
    let bounced = false;
    for (let i = 0; i < 500; i++) {
      const before = { x: b.x, y: b.y };
      let collision = false;
      P.step([b], () => {
        collision = true;
        bounced = true;
      });
      const dots = [0, 3, 6].map((k) =>
        previous.slice(k, k + 3).reduce((sum, v, j) => sum + v * b.axes[j + k], 0),
      );
      const cos = (dots[0] + dots[1] + dots[2] - 1) / 2;
      if (!collision) assert.ok(Math.abs(cos - Math.cos(P.distance(before, b) / P.R)) < 1e-9);
      assert.ok(cos > 0.99);
      if (!i) assert.ok(b.axes[6] * vx + b.axes[7] * vy > 0);
      previous = [...b.axes];
    }
    if (vx !== 0 && vy !== 0) assert.ok(bounced);
  }
});

test('both players can legally break at each bot power', () => {
  for (const opener of ['red', 'blue']) {
    for (const power of [0.8, 0.9, 1]) {
      const balls = P.rack();
      if (balls[1].color !== opener) {
        for (const b of balls)
          if (['red', 'blue'].includes(b.color)) b.color = b.color === 'red' ? 'blue' : 'red';
      }
      P.strike(balls[0], P.openingAngle(balls), power);
      const events = roll(balls);
      assert.equal(events.find((e) => e.type === 'hit').b.color, opener);
      assert.ok(balls.every((b) => !b.down));
    }
  }
});

test('preview endpoints and pocket calls match real shots at different powers', () => {
  for (const power of [0.03, 0.09, 0.2, 0.24, 0.31, 0.44, 0.6]) {
    const balls = [P.ball(0, 'cue', 120, 650), P.ball(1, 'red', 500, 665)];
    const original = structuredClone(balls);
    const prediction = P.preview(balls, 0, power);
    assert.deepEqual(balls, original);
    P.strike(balls[0], 0, power);
    const events = roll(balls);
    assert.equal(
      !!prediction.object,
      events.some((e) => e.type === 'hit'),
    );
    for (const route of [prediction.white, prediction.object].filter(Boolean)) {
      const b = balls[route.id];
      assert.deepEqual(route.points.at(-1), { x: b.x, y: b.y });
      assert.equal(!!route.pocket, b.down);
      const pocket = events.find((e) => e.type === 'pot' && e.a === b)?.b;
      if (pocket) assert.deepEqual(route.pocket, { x: pocket.x, y: pocket.y });
    }
  }
});
test('preview follows the cue off a cushion before first contact', () => {
  const balls = [P.ball(0, 'cue', 400, 600), P.ball(1, 'blue', 150, 600)];
  const prediction = P.preview(balls, 0, 0.24);
  assert.equal(prediction.white.points[1].x, 800 - P.R);
  assert.equal(prediction.object.id, 1);
  assert.ok(prediction.object.points.length > 2);
});
test('preview ignores the rest of the rack after the first hit', () => {
  const balls = P.rack();
  const angle = P.openingAngle(balls);
  for (const power of [0.15, 0.3, 0.5, 1]) {
    assert.deepEqual(P.preview(balls, angle, power), P.preview(balls.slice(0, 2), angle, power));
  }
});
test('trace picks the earliest direct hit regardless of ball order and ignores balls behind', () => {
  const balls = [
    P.ball(0, 'cue', 400, 800),
    P.ball(1, 'red', 600, 800),
    P.ball(2, 'blue', 500, 800),
    P.ball(3, 'red', 300, 800),
  ];
  const original = structuredClone(balls);
  const guide = P.trace(balls, 0);
  assert.equal(guide.target, balls[2]);
  assert.ok(Math.abs(guide.x - (500 - 2 * P.R)) < 1e-9);
  assert.equal(guide.y, 800);
  assert.deepEqual(balls, original);
});
test('trace includes glancing contacts and stops at rail or pocket limits otherwise', () => {
  const cue = P.ball(0, 'cue', 400, 800);
  const within = P.ball(1, 'red', 600, 800 + 1.9 * P.R);
  const glancing = P.trace([cue, within], 0);
  assert.equal(glancing.target, within);
  assert.ok(Math.abs(P.distance(glancing, within) - 2 * P.R) < 1e-9);

  const beyond = P.ball(1, 'red', 600, 800 + 2.01 * P.R);
  const missed = P.trace([cue, beyond], 0);
  assert.equal(missed.target, null);
  assert.ok(missed.x > 780 && missed.x < 800 && missed.y === 800);

  const top = P.trace([cue], -Math.PI / 2);
  assert.equal(top.target, null);
  assert.ok(top.y > 0 && top.y < 55 && Math.abs(top.x - 400) < 1e-9);
});

test('grazing targets cannot be tunneled and the trace matches the first runtime hit', () => {
  for (const power of [0.2, 0.5, 1]) {
    for (const cross of [44, 45.5, 46, 46.5, 46.8, 46.95]) {
      const balls = [P.ball(0, 'cue', 400, 800), P.ball(1, 'blue', 600, 800 + cross)];
      const guide = P.trace(balls, 0);
      assert.equal(guide.target, balls[1], `trace should see grazing target at cross ${cross}`);
      let hit;
      P.strike(balls[0], 0, power);
      let ticks = 0;
      while (P.step(balls, (type, a, b) => {
        if (type === 'hit' && !hit) hit = { a, b, x: a.x, y: a.y, d: P.distance(a, b) };
      })) {
        assert.ok(++ticks < 2400);
        if (hit) break;
      }
      assert.ok(hit, `grazing target at power ${power}, cross ${cross} was missed`);
      assert.equal(hit.b, balls[1]);
      assert.ok(
        Math.hypot(hit.x - guide.x, hit.y - guide.y) < 0.05,
        `contact geometry differs at power ${power}, cross ${cross}`,
      );
      assert.ok(hit.d <= 2 * P.R + 1e-6);
    }
  }
});

test('runtime collision ordering follows first contact geometry, not ball array order', () => {
  const make = (swap) => {
    const cue = P.ball(0, 'cue', 400, 800);
    const early = P.ball(2, 'blue', 640, 830);
    const late = P.ball(1, 'red', 650, 770);
    return [cue, ...(swap ? [early, late] : [late, early])];
  };
  for (const swap of [false, true]) {
    const balls = make(swap);
    const guide = P.trace(balls, 0);
    assert.equal(guide.target.color, 'blue');
    P.strike(balls[0], 0, 1);
    let first;
    let ticks = 0;
    while (P.step(balls, (type, a, b) => {
      if (type === 'hit' && !first) first = { a, b };
    })) {
      assert.ok(++ticks < 2400);
      if (first) break;
    }
    assert.ok(first);
    assert.equal(first.b.color, 'blue', `swap=${swap} first hit must follow geometry`);
  }
});

test('trace remains aligned with runtime across powers, cut angles and rail edges', () => {
  for (const power of [0.03, 0.2, 0.5, 1]) {
    for (const offset of [-1, -0.5, 0, 0.5, 1]) {
      for (const cut of [0, 15, 30, 44, -35, -46]) {
        const angle = (cut * Math.PI) / 180;
        const target = { x: 560, y: 800 + offset * 7 };
        const ghost = { x: target.x - 2 * P.R * Math.cos(angle), y: target.y - 2 * P.R * Math.sin(angle) };
        const balls = [
          P.ball(0, 'cue', ghost.x, ghost.y),
          P.ball(1, 'blue', target.x, target.y),
        ];
        const original = structuredClone(balls);
        const guide = P.trace(balls, angle);
        assert.deepEqual(balls, original);
        if (cut === 0 && offset === 0) {
          // Exact full hit: the cue must contact the target head-on.
          assert.equal(guide.target, balls[1]);
          continue;
        }
        if (guide.target === balls[1]) {
          P.strike(balls[0], angle, power);
          let hit;
          let ticks = 0;
          while (P.step(balls, (type, a, b) => {
            if (type === 'hit' && !hit) hit = { a, b };
          })) {
            assert.ok(++ticks < 2400);
            if (hit) break;
          }
          assert.ok(hit, `runtime missed traced contact at power ${power}, cut ${cut}, offset ${offset}`);
          assert.equal(hit.b, balls[1]);
        }
      }
    }
  }
});
