const examples = {
  Combination: [
    [700, 800],
    [430, 800],
    [230, 800, 'blue'],
    [225, 408],
    [225, 1192],
  ],
  'Bank shot': [
    [400, 1200],
    [400, 400],
    [200, 200],
    [600, 200, 'black'],
  ],
  'One cushion': [
    [400, 800],
    [400, 400],
    [400, 600],
  ],
  'Two cushions': [
    [412.17435910366476, 812.2170715965331],
    [74.00424116291106, 430.1042879000306],
    [243.0893001332879, 621.1606797482818],
    [588.0096154194325, 768.7290200404823],
    [685.5372762400657, 1094.388795569539],
    [500.77139935456216, 177.60966720059514],
    [308.4194702003151, 188.76304935663939],
    [291.6185491811484, 465.0454697571695],
  ],
};

function simulate(points) {
  const balls = points.map(([x, y, color], i) =>
    Pool.ball(i, color || ['cue', 'blue'][i] || 'red', x, y),
  );
  const shot = Pool.plan(balls, false, 2);
  const copy = balls.map((b) => ({ ...b }));
  Pool.strike(copy[0], shot.angle, shot.power);
  const contacts = [],
    pots = [];
  let kicks = 0,
    bank = false;
  function record(type, a, b) {
    if (type === 'rail' && !a.id && !contacts.length) kicks++;
    if (type === 'rail' && a.color === 'blue') bank = true;
    if (type === 'hit') contacts.push([a.id, b.id]);
    if (type === 'pot') pots.push(a.color);
  }
  while (Pool.step(copy, record)) {}
  const made =
    contacts.length > 0 &&
    copy[contacts[0][1]].color === 'blue' &&
    pots.includes('blue') &&
    !pots.includes('cue') &&
    !pots.includes('black');
  return { balls, shot, made, kicks, bank, contacts, pots };
}

window.replay = async (name) => {
  const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  const el = document.querySelector('#notice');
  const label = (text) => {
    el.textContent = text;
    el.classList.toggle('show', !!text);
  };
  document.querySelector('#red').classList.remove('active');
  document.querySelector('#blue').classList.add('active');
  document.querySelector('#playerStatus').textContent = 'Waiting';
  document.querySelector('#blue b').textContent = '0';
  let points = examples[name],
    test = simulate(points);
  const { balls, shot, made, kicks, bank, contacts, pots } = test;
  const expected = {
    Combination: contacts.some(([a, b]) => a === 1 && b === 2),
    'Bank shot': bank,
    'One cushion': kicks === 1,
    'Two cushions': kicks === 2,
  }[name];
  const state = { balls, angle: shot.angle, pull: 0, effects: [], phase: 'aim' };
  label(name);
  Paint.frame(state, performance.now());
  await pause(1250);
  label('');
  state.pull = shot.power;
  Paint.frame(state, performance.now());
  await pause(450);
  state.phase = 'rolling';
  Pool.strike(balls[0], shot.angle, shot.power);
  await new Promise((resolve) => {
    let last = performance.now(),
      elapsed = 0;
    function frame(t) {
      elapsed += Math.max(0, Math.min(0.08, (t - last) / 1000));
      last = t;
      let moving = true;
      while (elapsed >= Pool.dt && moving) {
        moving = Pool.step(balls, (type, b, p) => {
          if (type === 'pot') {
            state.effects.push({ b, p, start: t });
            if (b.color === 'blue') document.querySelector('#blue b').textContent = '1';
          }
        });
        elapsed -= Pool.dt;
      }
      Paint.frame(state, t);
      if (moving) requestAnimationFrame(frame);
      else resolve();
    }
    requestAnimationFrame(frame);
  });
  label(made ? 'Blue pocketed' : 'Miss');
  await pause(700);
  return { made, expected, kicks, bank, contacts, pots, points };
};
