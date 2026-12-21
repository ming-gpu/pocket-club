const test = require('node:test');
const assert = require('node:assert/strict');
const P = require('../physics.js');

function play(layout, shot) {
  const balls = structuredClone(layout);
  const cue = balls[0];
  cue.x = shot.pos.x;
  cue.y = shot.pos.y;
  cue.vx = 4500 * shot.power * Math.cos(shot.angle);
  cue.vy = 4500 * shot.power * Math.sin(shot.angle);
  const target = P.goal(balls, 'blue');
  const pots = [];
  let first,
    rails = 0;
  function record(type, a, b) {
    if (type === 'hit' && !a.id && !first) first = b.color;
    if (type === 'pot') pots.push(a.color);
    if (type === 'rail' && a.id === 1) rails++;
  }
  let steps = 0;
  while (P.step(balls, record)) assert.ok(++steps < 2400);
  const result = P.outcome('blue', target, first, pots);
  return { made: result.keep || result.winner === 'blue', result, pots, rails, balls };
}

// Build positions independently of the bot. Keep each one only if a reference
// stroke pockets the intended ball without scratching or banking the object ball.
function openShots() {
  const extended = process.env.EXTENDED === '1';
  const samples = extended ? 80 : 8;
  let seed = extended ? 93258 : 3617;
  const random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 2 ** 32;
  const cases = [];
  for (const p of P.pockets) {
    for (const cut of [0, 25, -35, 50, -60]) {
      let count = 0;
      for (let attempt = 0; attempt < 4000 && count < samples; attempt++) {
        const b = P.ball(
          1,
          count % 8 === 7 ? 'black' : 'blue',
          60 + 680 * random(),
          60 + 1480 * random(),
        );
        const a = Math.atan2(p.y - b.y, p.x - b.x);
        const angle = a + (cut * Math.PI) / 180;
        const d = 100 + 1100 * random();
        const c = P.ball(
          0,
          'cue',
          b.x - 2 * P.R * Math.cos(a) - d * Math.cos(angle),
          b.y - 2 * P.R * Math.sin(a) - d * Math.sin(angle),
        );
        if (!P.canPlace(c, [b])) continue;
        const balls = [c, b];
        for (let i = 2; i < 7; i++) {
          const red = P.ball(i, 'red', 40 + 720 * random(), 40 + 1520 * random());
          if (P.canPlace(red, balls) && P.distance(red, c) > 2 * P.R) balls.push(red);
        }
        const stroke = {
          pos: c,
          angle,
          power: (0.5 * d + (310 + 0.5 * P.distance(b, p)) / Math.cos(angle - a)) / 4500,
        };
        const trial = play(balls, stroke);
        if (!trial.made || trial.rails) continue;
        cases.push(balls);
        count++;
      }
      assert.equal(count, samples, 'missing test positions for cut ' + cut);
    }
  }
  return cases;
}

test('open shots across all six pockets and five cut angles', () => {
  const cases = openShots();
  for (const [skill, accuracy] of P.accuracyLevels.entries()) {
    let seed = 7243;
    const random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 2 ** 32;
    let made = 0;
    for (const balls of cases) {
      const shot = P.plan(balls, false, skill);
      shot.angle = P.executionAngle(shot.angle, skill, random);
      const attempt = play(balls, shot);
      if (attempt.made) made++;
    }
    const observed = (made * 100) / cases.length;
    console.log(accuracy + '% setting:', made, 'of', cases.length, observed.toFixed(2) + '%');
    const tolerance = accuracy === 100 ? 1 : cases.length > 1000 ? 2 : 5;
    assert.ok(Math.abs(observed - accuracy) <= tolerance);
  }
});

test('search stays exact; each execution gets small random angle jitter by skill', () => {
  const balls = [P.ball(0, 'cue', 400, 800), P.ball(1, 'blue', 400, 400)];
  const best = P.plan(balls, false, 2);
  const exact80 = P.plan(balls, false, 0);
  const exact95 = P.plan(balls, false, 1);
  assert.equal(exact80.angle, best.angle);
  assert.equal(exact95.angle, best.angle);

  for (const roll of [0, 0.25, 0.75, 1]) {
    const jitter80 = P.executionAngle(best.angle, 0, () => roll);
    const jitter95 = P.executionAngle(best.angle, 1, () => roll);
    assert.notEqual(jitter80, best.angle);
    assert.notEqual(jitter95, best.angle);
    assert.ok(Math.abs(jitter80 - best.angle) > Math.abs(jitter95 - best.angle));
  }
  assert.equal(P.executionAngle(best.angle, 2, () => 0.75), best.angle);
});

test('At 100% the bot can use the cushion to reach a blue ball hidden behind a red', () => {
  const balls = [P.ball(0, 'cue', 400, 800), P.ball(1, 'blue', 400, 400), P.ball(2, 'red', 400, 600)];
  const original = structuredClone(balls);
  const shot = P.plan(balls, false, 2);
  assert.deepEqual(balls, original);
  assert.equal(P.trace(balls, shot.angle).target, null);
  const result = play(balls, shot);
  assert.ok(result.made);
  assert.deepEqual(result.pots, ['blue']);
});

test('At 100% the bot can bank the blue past blocked corner pockets', () => {
  const balls = [
    P.ball(0, 'cue', 400, 1200),
    P.ball(1, 'blue', 400, 400),
    P.ball(2, 'red', 200, 200),
    P.ball(3, 'black', 600, 200),
  ];
  const result = play(balls, P.plan(balls, false, 2));
  assert.ok(result.rails > 0);
  assert.deepEqual(result.pots, ['blue']);
  assert.ok(result.made);
});

test('At 100% the bot continues after the full break and legally finishes the 8', () => {
  const start = require('./fixture.js')();
  let { balls } = play(start, { pos: start[0], angle: Math.atan2(-715, 35), power: 1 });
  for (let turn = 0; turn < 8; turn++) {
    const shot = P.plan(balls, false, 2);
    const { made, balls: after, result } = play(balls, shot);
    assert.ok(made, 'missed shot ' + (turn + 1));
    if (result.winner) {
      assert.equal(result.winner, 'blue');
      assert.ok(after.filter((b) => b.color === 'blue').every((b) => b.down));
      return;
    }
    balls = after;
  }
  assert.fail('the 8 is still on the table');
});
