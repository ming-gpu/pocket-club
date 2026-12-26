'use strict';

(() => {
  const $ = (q) => document.querySelector(q);
  const { step, dt, clamp, distance } = Pool;
  const game = $('#game'),
    slider = $('#slider'),
    modal = $('#modal');
  const aimButtons = [$('#aim-left'), $('#aim-right')];
  let s,
    gesture,
    keyStart,
    frameId,
    noticeTimer = 0,
    dirty = true,
    last = 0,
    elapsed = 0,
    skill = 1,
    muted = true,
    initialPreview = false;
  const levels = Pool.accuracyLevels.map((value) => value + '%');
  try {
    skill = levels.indexOf(localStorage.getItem('clubAccuracy') || '95%');
    if (skill < 0) skill = 1;
    initialPreview = localStorage.getItem('clubPreview') === '1';
  } catch {}
  function save() {
    try {
      localStorage.setItem('clubAccuracy', levels[skill]);
      localStorage.setItem('clubPreview', s.preview ? '1' : '0');
    } catch {}
  }
  let audio, soundPlayer, endedSound = false;
  try {
    audio = new (window.AudioContext || window.webkitAudioContext)();
    soundPlayer = GameAudio.createPlayer(audio);
  } catch {}
  function setPlayback(enabled) {
    if (typeof GameAudio !== 'undefined') GameAudio.setPlayback(enabled);
  }
  function unlock() {
    if (muted) return;
    // Request playback synchronously in the gesture before Web Audio resumes.
    setPlayback(true);
    soundPlayer?.unlock();
  }
  function playEffect(type) {
    if (!soundPlayer) return false;
    const name = GameAudio.eventSound(type, { muted, ended: endedSound });
    return name ? soundPlayer.play(name) : false;
  }
  function shotSound(speed) {
    if (muted || !soundPlayer || audio.state !== 'running') return;
    const t = audio.currentTime;
    const f = 565;
    const loud = clamp((speed || 800) / 1600, 0.08, 1) * 0.16;
    for (const n of [1, 1.79, 3.8]) {
      const osc = audio.createOscillator(),
        gain = audio.createGain();
      const freq = f * n * (0.96 + Math.random() * 0.08);
      osc.frequency.setValueAtTime(freq, t);
      osc.frequency.exponentialRampToValueAtTime(freq * 0.73, t + 0.04);
      gain.gain.setValueAtTime(loud / n, t);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.067 / Math.sqrt(n));
      osc.connect(gain);
      gain.connect(soundPlayer.output);
      osc.start(t);
      osc.stop(t + 0.08);
    }
  }
  function soundButton() {
    soundPlayer?.setMuted(muted);
    $('#sound use').setAttribute('href', muted ? '#mute' : '#volume');
    $('#sound').title = muted ? 'Enable sounds' : 'Mute sounds';
    $('#sound').setAttribute('aria-label', $('#sound').title);
  }
  function score() {
    for (const color of ['red', 'blue']) {
      const el = $('#' + color);
      el.classList.toggle('active', s.turn === color);
      el.querySelector('b').textContent = s.balls.filter((b) => b.color === color && b.down).length;
    }
    $('#playerStatus').textContent =
      s.turn === 'blue'
        ? 'Waiting'
        : s.hand
          ? 'Place ball'
          : s.phase === 'rolling'
            ? 'Shooting'
            : s.preview
              ? previewStatus()
              : 'Your turn';
    $('#difficulty span').textContent = levels[skill];
    $('#difficulty').setAttribute('aria-label', 'Bot accuracy ' + levels[skill]);
    document.body.classList.toggle('busy', !ready());
    slider.setAttribute('aria-disabled', !ready());
    for (const button of aimButtons) button.disabled = !ready();
  }
  function ready() {
    return s.turn === 'red' && s.phase === 'aim' && !modal.open;
  }
  function previewStatus() {
    return Math.round((s.pull || 0.5) * 100) + '% power';
  }
  function power(v) {
    s.pull = clamp(v, 0, 1);
    if (s.preview && ready() && !s.hand) $('#playerStatus').textContent = previewStatus();
    slider.style.setProperty('--value', s.pull);
    const value = Math.round(s.pull * 100);
    slider.setAttribute('aria-valuenow', value);
    $('#level').textContent = value ? value + '%' : 'Power';
    slider.classList.toggle('charging', value > 0);
  }
  function notify(message, ms = 1450) {
    if (noticeTimer && typeof clearTimeout === 'function') {
      clearTimeout(noticeTimer);
      noticeTimer = 0;
    }
    const el = $('#notice');
    el.textContent = message;
    el.classList.toggle('show', !!message);
    if (message && ms > 0 && typeof setTimeout === 'function') {
      noticeTimer = setTimeout(() => {
        noticeTimer = 0;
        notify('');
      }, ms);
    }
  }
  function newGame() {
    gesture = null;
    keyStart = null;
    endedSound = false;
    const balls = Pool.rack();
    // Avoid an identical color order on consecutive restarts.
    if (s && balls.every((ball, i) => ball.color === s.balls[i].color)) {
      [balls[11].color, balls[15].color] = [balls[15].color, balls[11].color];
    }
    s = {
      balls,
      phase: 'aim',
      turn: balls[1].color,
      turnId: 0,
      preview: s?.preview ?? initialPreview,
      hand: false,
      effects: [],
      angle: Pool.openingAngle(balls),
    };
    const botBreak = s.turn === 'blue';
    if (botBreak) {
      s.plan = { power: [0.8, 0.9, 1][Math.floor(Math.random() * 3)] };
      s.timer = 1.65;
    }
    power(0);
    notify(botBreak ? 'Bot breaks' : 'You break', 1150);
    score();
    redraw();
  }
  function release() {
    const strength = s.pull;
    if (strength < 0.022) {
      power(0);
      return;
    }
    s.phase = 'stroke';
    s.strength = strength;
    s.timer = 0.09;
    s.hand = false;
    notify('');
    score();
    redraw();
  }
  function launch() {
    const c = s.balls[0];
    const shotAngle = s.turn === 'blue' ? Pool.executionAngle(s.angle, skill) : s.angle;
    Pool.strike(c, shotAngle, s.strength);
    shotSound(Math.hypot(c.vx, c.vy));
    power(0);
    s.phase = 'rolling';
    s.turnId++;
    s.first = null;
    s.pots = [];
    s.goal = Pool.goal(s.balls, s.turn);
    elapsed = 0;
    score();
  }
  function collision(type, a, b) {
    playEffect(type);
    if (type === 'hit' && !a.id && !s.first) s.first = b.color;
    if (type === 'pot') {
      s.pots.push(a.color);
      s.effects.push({ b: a, p: b, start: performance.now() });
      dirty = true;
      score();
    }
  }
  function resolve() {
    const result = Pool.outcome(s.turn, s.goal, s.first, s.pots);
    if (result.winner) {
      s.phase = 'over';
      s.turn = result.winner;
      playEffect('end');
      endedSound = true;
      score();
      show(
        s.turn === 'red' ? 'You win!' : 'Bot wins',
        s.goal === 'black' && !s.pots.includes('cue') && s.first === 'black'
          ? 'The 8 ball is in.'
          : 'The 8 ball went in on a foul.',
        [['Play again', newGame, true]],
      );
      return;
    }
    const c = s.balls[0];
    s.turn = result.turn;
    s.hand = result.foul;
    if (c.down) {
      Object.assign(c, Pool.freeSpot(s.balls), { down: false, vx: 0, vy: 0 });
    }
    if (s.turn === 'blue') {
      s.phase = 'thinking';
      s.plan = null;
      s.timer = result.foul ? 1 : 0.52;
      notify(result.foul ? 'Foul · Bot places the ball' : 'Bot’s turn', 1000);
    } else {
      s.phase = 'aim';
      if (result.foul) notify('Foul · Drag the cue ball', 2200);
      else if (Pool.goal(s.balls, 'red') === 'black') notify('Aim for the 8 ball');
      else notify(result.keep ? 'Shoot again' : 'Your turn', 1100);
    }
    score();
    dirty = true;
  }
  function wake() {
    if (!frameId && !modal.open && !document.hidden) frameId = requestAnimationFrame(loop);
  }
  function redraw() {
    dirty = true;
    wake();
  }
  function loop(t) {
    frameId = 0;
    if (modal.open || document.hidden) {
      last = 0;
      return;
    }
    const delta = last ? Math.min((t - last) / 1000, 0.08) : 0;
    last = t;
    let shouldDraw = dirty;
    if (keyStart !== null) {
      power((t - keyStart) / 1250);
      shouldDraw = true;
    }
    if (s.phase === 'rolling') {
      elapsed += delta;
      while (elapsed >= dt && s.phase === 'rolling') {
        elapsed -= dt;
        if (!step(s.balls, collision)) resolve();
      }
      shouldDraw = true;
    } else if (s.phase === 'thinking') {
      // Spread shot simulations over frames so touch controls stay responsive.
      if (!s.plan) {
        s.search ??= Pool.search(s.balls, s.hand, skill);
        const deadline = performance.now() + 5;
        do {
          const result = s.search.next();
          if (result.done) {
            s.plan = result.value;
            s.search = null;
            break;
          }
        } while (performance.now() < deadline);
      }
      if ((s.timer -= delta) <= 0 && s.plan) {
        const c = s.balls[0];
        c.x = s.plan.pos.x;
        c.y = s.plan.pos.y;
        s.hand = false;
        s.angle = s.plan.angle;
        s.phase = 'aim';
        s.timer = 0.92;
        shouldDraw = true;
      }
    } else if (s.phase === 'aim' && s.turn === 'blue') {
      s.timer -= delta;
      if (s.timer < 0.44) power(s.plan.power * (1 - Math.max(s.timer, 0) / 0.44));
      if (s.timer <= 0) release();
      shouldDraw = true;
    } else if (s.phase === 'stroke') {
      s.timer -= delta;
      s.pull = s.strength * Math.max(0, s.timer / 0.09);
      if (s.timer <= 0) launch();
      shouldDraw = true;
    }
    const hadEffects = s.effects.length > 0;
    if (hadEffects) {
      s.effects = s.effects.filter((f) => t - f.start < 340);
      shouldDraw = true;
    }
    if (shouldDraw) {
      dirty = false;
      Paint.frame(s, t);
    }
    if (
      s.phase !== 'aim' ||
      s.turn === 'blue' ||
      s.effects.length ||
      keyStart !== null
    )
      wake();
    else last = 0;
  }
  const TOUCH_SLOP = 3; // CSS pixels
  const horizontal = matchMedia('(min-aspect-ratio: 3/2) and (max-height: 600px)');
  function coords(e) {
    const box = game.getBoundingClientRect();
    let x = (e.clientX - box.left) / box.width,
      y = (e.clientY - box.top) / box.height;
    if (horizontal.matches) [x, y] = [1 - y, x];
    return { x: x * 1010 - 105, y: y * 1810 - 105 };
  }
  function start(e) {
    if (!ready() || gesture || keyStart !== null || e.button !== 0) return;
    e.preventDefault();
    unlock();
    const p = coords(e),
      c = s.balls[0],
      meter = e.currentTarget === slider;
    const kind = meter ? 'power' : s.hand && distance(p, c) < 65 ? 'place' : 'aim';
    gesture = {
      id: e.pointerId,
      kind,
      point: p,
      y: e.clientY,
      length: Math.max(60, Math.min(slider.clientHeight * 0.85, window.innerHeight - e.clientY - 24)),
    };
    e.currentTarget.setPointerCapture(e.pointerId);
    notify('');
  }
  function move(e) {
    if (!gesture || gesture.id !== e.pointerId) return;
    if (gesture.kind === 'power') {
      const pull = clamp((e.clientY - gesture.y) / gesture.length, 0, 1);
      // Ignore small touch wobbles, but always let the slider reach either end.
      if (
        (e.pointerType !== 'touch' ||
          pull === 0 ||
          pull === 1 ||
          Math.abs(pull - s.pull) * gesture.length >= TOUCH_SLOP) &&
        pull !== s.pull
      ) {
        power(pull);
        redraw();
      }
      return;
    }
    const p = coords(e),
      c = s.balls[0],
      prev = gesture.point;
    if (gesture.kind === 'place') {
      const point = { x: clamp(p.x, RADIUS, 800 - RADIUS), y: clamp(p.y, RADIUS, 1600 - RADIUS) };
      if ((c.x !== point.x || c.y !== point.y) && Pool.canPlace(point, s.balls)) {
        c.x = point.x;
        c.y = point.y;
        redraw();
      }
    } else if (distance(p, c) > 32 && distance(prev, c) > 32) {
      const diff = Math.atan2(p.y - c.y, p.x - c.x) - Math.atan2(prev.y - c.y, prev.x - c.x);
      const nextAngle = s.angle + Math.atan2(Math.sin(diff), Math.cos(diff));
      if (nextAngle !== s.angle) {
        s.angle = nextAngle;
        redraw();
      }
    }
    gesture.point = p;
  }
  const RADIUS = Pool.R;
  function end(e) {
    if (!gesture || gesture.id !== e.pointerId) return;
    const fire = gesture.kind === 'power';
    // Preserve the last drag update for both aim and power when lifting.
    if (gesture.kind === 'place') move(e);
    gesture = null;
    if (fire) release();
  }
  function cancel(e) {
    if (e && gesture && e.pointerId !== undefined && gesture.id !== e.pointerId) return;
    if (gesture?.kind === 'fine') clearTimeout(gesture.timer);
    if (gesture || keyStart !== null) {
      gesture = null;
      keyStart = null;
      power(0);
      redraw();
    }
  }
  function nudge(direction) {
    s.angle += (direction * Math.PI) / 1800;
    notify('');
    redraw();
  }
  aimButtons.forEach((button, index) => {
    const direction = index === 0 ? -1 : 1;
    button.addEventListener('pointerdown', (e) => {
      if (!ready() || gesture || keyStart !== null || e.button !== 0) return;
      e.preventDefault();
      unlock();
      button.setPointerCapture(e.pointerId);
      const hold = { kind: 'fine', id: e.pointerId };
      gesture = hold;
      nudge(direction);
      function repeat() {
        if (gesture !== hold || !ready()) return;
        nudge(direction);
        hold.timer = setTimeout(repeat, 70);
      }
      hold.timer = setTimeout(repeat, 330);
    });
    for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) {
      button.addEventListener(type, (e) => {
        if (gesture?.kind === 'fine' && gesture.id === e.pointerId) {
          clearTimeout(gesture.timer);
          gesture = null;
        }
      });
    }
    button.addEventListener('contextmenu', (e) => e.preventDefault());
    button.addEventListener('click', (e) => {
      if (!e.detail && ready() && !gesture && keyStart === null) nudge(direction);
    });
  });
  for (const el of [game, slider]) {
    el.addEventListener('pointerdown', start);
    el.addEventListener('pointermove', move);
    el.addEventListener('pointerup', end);
    el.addEventListener('pointercancel', cancel);
    el.addEventListener('lostpointercapture', cancel);
    el.addEventListener('contextmenu', (e) => e.preventDefault());
  }
  window.addEventListener('keydown', (e) => {
    if (!ready() || gesture || e.target.closest('button')) return;
    if (e.code === 'Space') {
      e.preventDefault();
      if (keyStart === null && !e.repeat) {
        unlock();
        keyStart = performance.now();
        redraw();
      }
    } else if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      e.preventDefault();
      s.angle += (e.key === 'ArrowLeft' ? -1 : 1) * (e.shiftKey ? 0.001 : 0.009);
      redraw();
    } else if (e.key === 'Escape') cancel();
  });
  window.addEventListener('keyup', (e) => {
    if (e.code === 'Space' && keyStart !== null) {
      keyStart = null;
      release();
    }
  });
  function show(title, description, actions) {
    cancel();
    $('#heading').textContent = title;
    $('#content').innerHTML = description;
    $('#actions').replaceChildren();
    for (const [label, action, primary] of actions) {
      const b = document.createElement('button');
      b.textContent = label;
      if (primary) b.className = 'primary';
      b.onclick = () => {
        modal.close();
        action?.();
        redraw();
      };
      $('#actions').append(b);
    }
    modal.showModal();
  }
  modal.oncancel = (e) => {
    if (s.phase === 'over') e.preventDefault();
  };
  modal.onclose = () => {
    last = 0;
    score();
    redraw();
  };
  $('#restart').onclick = () =>
    show('New game?', 'This will end the current game.', [['Cancel'], ['New game', newGame, true]]);
  function setAccuracy(i) {
    skill = i;
    if (s.phase === 'thinking') {
      s.plan = null;
      s.search = null;
    }
    save();
    score();
  }

  $('#difficulty').onclick = () =>
    show(
      'Bot accuracy',
      'Choose how often the bot should sink an open shot. At 100%, it always plays its best shot.',
      levels.map((label, i) => [label, () => setAccuracy(i), skill === i]),
    );

  $('#rules').onclick = () => {
    show(
      'Settings',
      `<div class="settings">
        <button id="preview" type="button" role="switch" aria-checked="${s.preview}" aria-describedby="hint">
          Shot preview <span aria-hidden="true"></span>
        </button>
        <div id="hint">The white line follows the cue ball. Gold dashes follow the first ball it hits. Circles mark where they stop. Later collisions are ignored.</div>
        <p>Preview starts at 50% power. Pull the handle to see the shot at your chosen power.</p>
        <strong>Bot accuracy</strong>
        <div id="accuracy">${levels.map((label, i) => `<button aria-pressed="${i === skill}">${label}</button>`).join('')}</div>
        <details><summary>How to play</summary>
          <p>Drag around the white ball to rotate the cue. Tap an arrow to adjust your aim by 0.1° or hold it to keep turning. Pull the gold handle down for power and release to shoot. Slide back up to cancel.</p>
          <p>You play red. The bot plays blue. Each player has an equal chance to break. Sink one of your balls to shoot again. Clear all seven, then sink the black 8 to win.</p>
          <p>Missing your color or sinking the white ball gives your opponent a foul shot. Drag the white ball to place it after the bot fouls. Sinking the 8 early or on a foul loses the game.</p>
        </details>
      </div>`,
      [['Done', null, true]],
    );
    $('#preview').onclick = () => {
      s.preview = !s.preview;
      $('#preview').setAttribute('aria-checked', s.preview);
      save();
      score();
      redraw();
    };
    const buttons = [...document.querySelectorAll('#accuracy button')];
    buttons.forEach((button, i) => {
      button.onclick = () => {
        setAccuracy(i);
        buttons.forEach((b, j) => b.setAttribute('aria-pressed', j === i));
      };
    });
  };
  $('#sound').onclick = () => {
    const enabling = muted;
    muted = !muted;
    if (enabling) unlock();
    else setPlayback(false);
    save();
    soundButton();
    playEffect('hit');
  };
  function resize() {
    cancel();
    if (Paint.resize() !== false) redraw();
  }
  document.addEventListener('visibilitychange', () => {
    cancel();
    last = 0;
    redraw();
  });
  // Touch activation is delivered on release, including when the bot is on the table.
  window.addEventListener('pointerup', unlock, { passive: true });
  window.addEventListener('click', unlock);
  window.addEventListener('blur', () => cancel());
  new ResizeObserver(resize).observe(game);
  window.addEventListener('orientationchange', () => cancel());
  soundButton();
  newGame();
  resize();
  document.fonts.ready.then(redraw);
})();
