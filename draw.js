'use strict';

const Paint = (() => {
  const { R, pockets, cushions } = Pool;
  const wood = document.querySelector('#wood'),
    game = document.querySelector('#game');
  let ctx,
    scale,
    width = 0,
    height = 0,
    ballSprites = null,
    stickSprite = null;
  const SPRITE_ORIGIN = 40,
    SPRITE_SIZE = 84,
    STICK_W = 766,
    STICK_H = 24,
    STICK_HALF = 12;
  const tau = Math.PI * 2;
  const path = () => ctx.beginPath();
  const fill = (c) => {
    ctx.fillStyle = c;
    ctx.fill();
  };
  const stroke = (color, width) => {
    ctx.lineWidth = width;
    ctx.strokeStyle = color;
    ctx.stroke();
  };
  const rect = (x, y, w, h, r, c) => {
    if (!r) {
      ctx.fillStyle = c;
      ctx.fillRect(x, y, w, h);
      return;
    }
    path();
    ctx.roundRect(x, y, w, h, r);
    fill(c);
  };
  const circle = (x, y, r, c) => {
    path();
    ctx.arc(x, y, r, 0, tau);
    fill(c);
  };
  const line = (x, y, u, v, c, w) => {
    path();
    ctx.moveTo(x, y);
    ctx.lineTo(u, v);
    stroke(c, w);
  };
  function gradient(g, colors) {
    colors.forEach((c, i) => g.addColorStop(i / (colors.length - 1), c));
    return g;
  }
  const linear = (a, b, c, d, ...colors) => gradient(ctx.createLinearGradient(a, b, c, d), colors);
  const radial = (x, y, r, ...colors) => gradient(ctx.createRadialGradient(x, y, 0, x, y, r), colors);
  function polygon(points, c) {
    path();
    for (const [x, y] of points) ctx.lineTo(x, y);
    ctx.closePath();
    fill(c);
  }

  function table() {
    ctx = wood.getContext('2d');
    ctx.lineJoin = 'round';
    rect(-103, -98, 1006, 1802, 106, '#070e1b');
    rect(-100, -100, 1000, 1794, 103, '#4e251c');
    rect(
      -99,
      -101,
      998,
      1789,
      100,
      linear(0, -100, 0, 1688, '#e69b5a', '#a7502d', '#74321c', '#a55530', '#592519'),
    );
    rect(
      -95,
      -96,
      990,
      1777,
      96,
      linear(-95, 0, 895, 0, '#7c351f', '#bc6436', '#a74e2a', '#84371d', '#af5529', '#80331d'),
    );
    // Curved wood grain runs along each rail.
    ctx.save();
    ctx.clip();
    for (let i = 0; i < 220; i++) {
      const n = (i * 17.23) % 70;
      path();
      for (let j = 0; j <= 1800; j += 12) {
        const wobble = Math.sin(j / 80 + i * 0.5) * 1.5 + Math.sin(j / 300 + i) * 3.2;
        if (i % 2) ctx.lineTo(-98 + n + wobble, j - 98);
        else ctx.lineTo(898 - n + wobble, j - 98);
      }
      stroke(i % 5 ? '#35160e1c' : '#ffc48636', (i % 3) + 0.45);
      path();
      for (let j = 0; j <= 1000; j += 10) {
        const y = -98 + n + Math.cos(j / 120 + i) * 3;
        ctx.lineTo(j - 98, i % 2 ? y : 1585 - y);
      }
      stroke(i % 3 ? '#3b140d15' : '#ffc8871c', (i % 2) + 0.45);
    }
    ctx.restore();
    for (const [inset, color, width] of [
      [88, '#402119', 4],
      [84, '#eeaa6877', 2],
      [47, '#481f12', 5],
      [44, '#efae5c', 2],
    ]) {
      path();
      ctx.roundRect(-inset, -inset, 800 + 2 * inset, 1600 + 2 * inset, inset);
      stroke(color, width);
    }
    for (const x of [-65, 865]) for (const y of [195, 395, 595, 995, 1195, 1395]) diamond(x, y, false);
    for (const y of [-65, 1662]) for (const x of [200, 400, 600]) diamond(x, y, true);

    rect(-41, -41, 882, 1682, 55, '#082923');
    rect(-39, -39, 878, 1678, 52, '#07604f');
    ctx.save();
    ctx.clip();
    ctx.translate(400, 760);
    ctx.scale(1, 1.9);
    circle(0, 0, 720, radial(-55, -45, 670, '#19a181', '#129277', '#0d806a', '#09614f', '#063e35'));
    ctx.restore();
    ctx.save();
    ctx.translate(0, 7);
    for (const points of cushions) polygon(points, '#034e4199');
    ctx.restore();
    for (const points of cushions) {
      const [a, b, c] = points;
      const horiz = b[1] === c[1];
      polygon(
        points,
        linear(a[0], a[1], horiz ? a[0] : b[0], horiz ? b[1] : a[1], '#075848', '#158870', '#1ba584'),
      );
      ctx.save();
      ctx.clip();
      stroke('#004335bb', 7);
      line(b[0], b[1], c[0], c[1], '#55e4b7aa', 9);
      line(a[0], a[1], points[3][0], points[3][1], '#00281ebe', 10);
      ctx.restore();
    }
    // Brass castings at each pocket.
    for (const p of pockets) {
      const side = p.y === 800;
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.scale(p.x < 0 ? 1 : -1, p.y > 800 ? -1 : 1);
      const brass = linear(-67, -73, 49, 60, '#a46730', '#fff0ad', '#ce8741', '#f8ca7c', '#85441e');
      if (side) {
        rect(-67, -94, 60, 188, 11, '#452515');
        rect(-66, -88, 59, 176, 9, brass);
        rect(-60, -66, 72, 132, 18, '#4b2a1e');
        for (const y of [-77, 77]) circle(-36, y, 4, '#714328');
      } else {
        path();
        ctx.moveTo(-77, 96);
        ctx.lineTo(-77, 17);
        ctx.arcTo(-77, -77, 17, -77, 94);
        ctx.lineTo(96, -77);
        ctx.lineTo(96, -20);
        ctx.lineTo(14, -17);
        ctx.lineTo(-17, 14);
        ctx.lineTo(-20, 96);
        ctx.closePath();
        fill(brass);
        stroke('#4d291b', 4);
        for (const [x, y] of [
          [-45, 78],
          [78, -45],
        ]) {
          circle(x, y, 6, '#ffe29a');
          circle(x, y, 4.7, '#744024');
          line(x - 2, y + 2, x + 2, y - 2, '#351d15', 1.8);
        }
      }
      const r = p.r;
      circle(0, 3, r + 13, '#23171a');
      circle(0, 0, r + 11, linear(0, -r, 0, r, '#5d4031', '#1f1618', '#433330'));
      circle(0, 0, r + 3, '#0e1117');
      circle(0, -2, r, radial(0, 12, r + 3, '#03060a', '#04080e', '#090e13', '#1d1919'));
      path();
      ctx.arc(0, 0, r + 3, 0.14, Math.PI - 0.14);
      stroke('#99735377', 2.4);
      ctx.restore();
    }
    // Head string, foot spot and baulk semicircle.
    line(2, 1200, 798, 1200, '#b4ffe52e', 2.1);
    path();
    ctx.arc(400, 1200, 155, 0, Math.PI);
    stroke('#b4ffe52e', 2.1);
    for (const y of [485, 1200]) circle(400, y, 5, '#daffe64d');
  }
  function diamond(x, y, horiz) {
    const dx = horiz ? 10 : 6,
      dy = horiz ? 6 : 10;
    polygon(
      [
        [x - dx, y],
        [x, y - dy],
        [x + dx, y],
        [x, y + dy],
      ],
      '#ffda94',
    );
    stroke('#482417aa', 2.2);
  }

  const palettes = {
    red: ['#ffbe94', '#ff6651', '#f83933', '#bc1621', '#801529'],
    blue: ['#b8f5ff', '#59c4ff', '#1498f8', '#0756c2', '#122f86'],
    cue: ['#ffffff', '#fffef7', '#fff6df', '#e8dec9', '#aea99b'],
    black: ['#767d89', '#373d46', '#151921', '#0a0c12', '#02050a'],
  };
  function drawSphereBase(c) {
    circle(2, 7, R + 11, radial(2, 6, R + 11, '#001713c4', '#00171399', '#001c1800'));
    circle(1, 4, R, '#001c1a70');
    circle(0, 0, R, radial(-8, -10, 38, ...palettes[c]));
    path();
    ctx.ellipse(-8, -12, 6, 3.8, -0.52, 0, tau);
    fill('#ffffffba');
    path();
    ctx.arc(0, 0, R - 3, 0.42, 1.96);
    stroke('#ffffff38', 1.7);
  }

  function drawStickBody() {
    ctx.save();
    polygon(
      [
        [0, 1.4],
        [765, -4],
        [765, 16],
        [0, 10.6],
      ],
      '#0005',
    );
    polygon(
      [
        [0, -4.6],
        [765, -10],
        [765, 10],
        [0, 4.6],
      ],
      linear(0, -7, 0, 7, '#864413', '#e5a450', '#ffebac', '#efbb75', '#9d531f'),
    );
    ctx.clip();
    for (const [x, w, color] of [
      [0, 6, '#52d3e2'],
      [6, 4, '#32251b'],
      [10, 20, '#fff5dc'],
      [30, 3, '#77491c'],
      [217, 4, '#623d26'],
      [224, 5, '#59331a'],
      [232, 510, '#13253c'],
      [244, 5, '#ffb934'],
      [258, 3, '#fecd64'],
      [310, 250, '#803324'],
      [335, 190, '#b45028'],
      [595, 6, '#ffc460'],
      [740, 26, '#121722'],
    ])
      rect(x, -12, w, 24, 0, color);
    for (const sign of [-1, 1])
      polygon(
        [
          [262, 0],
          [288, sign * 6],
          [310, 0],
        ],
        '#ffda83',
      );
    rect(0, -9, 760, 18, 0, linear(0, -9, 0, 9, '#0006', '#fff5', '#0000', '#0005'));
    ctx.restore();
  }

  function makeSprite(w, h, originX, originY, render) {
    if (typeof document.createElement !== 'function') return null;
    const cv = document.createElement('canvas');
    cv.width = Math.ceil(w * scale);
    cv.height = Math.ceil(h * scale);
    const prev = ctx;
    const next = cv.getContext('2d');
    if (!next) return null;
    ctx = next;
    ctx.setTransform(scale, 0, 0, scale, originX * scale, originY * scale);
    render();
    ctx = prev;
    return { cv, w: cv.width / scale, h: cv.height / scale };
  }

  function buildSprites() {
    if (typeof document.createElement !== 'function') {
      ballSprites = null;
      stickSprite = null;
      return;
    }
    const nextBalls = {};
    for (const color of Object.keys(palettes)) {
      const sprite = makeSprite(SPRITE_SIZE, SPRITE_SIZE, SPRITE_ORIGIN, SPRITE_ORIGIN, () =>
        drawSphereBase(color),
      );
      if (!sprite) {
        ballSprites = null;
        stickSprite = null;
        return;
      }
      nextBalls[color] = sprite;
    }
    ballSprites = nextBalls;
    stickSprite = makeSprite(STICK_W, STICK_H, 0, STICK_HALF, drawStickBody);
  }

  function sphere(b, size = 1, frameTime = 0) {
    const c = b.color;
    const sprite = ballSprites?.[c];
    if (sprite) {
      ctx.drawImage(
        sprite.cv,
        b.x - SPRITE_ORIGIN * size,
        b.y - SPRITE_ORIGIN * size,
        sprite.w * size,
        sprite.h * size,
      );
    } else {
      ctx.save();
      ctx.translate(b.x, b.y);
      if (size !== 1) ctx.scale(size, size);
      drawSphereBase(c);
      ctx.restore();
    }
    const [ux, uy, , vx, vy, , nx, ny, nz] = b.axes;
    if (Math.abs(nz) <= 0.01) return;
    // The two labels are on opposite faces. Project only the nearer face.
    // Fade fast rotations when the display cannot resolve successive labels.
    let alpha = 1;
    if (frameTime > 0 && (b.vx || b.vy)) {
      const radians = (Math.hypot(b.vx, b.vy) * frameTime) / R;
      alpha = Pool.clamp((1.6 - radians) / 0.85, 0, 1);
      if (alpha <= 0) return;
    }
    ctx.save();
    ctx.translate(b.x, b.y);
    if (size !== 1) ctx.scale(size, size);
    path();
    ctx.arc(0, 0, R, 0, tau);
    ctx.clip();
    if (alpha < 1) ctx.globalAlpha *= alpha;
    const side = nz < 0 ? -1 : 1;
    const radius = c === 'black' ? 11.9 : c === 'cue' ? 3 : 7;
    const depth = Math.sqrt(R * R - radius * radius);
    ctx.transform(side * ux, side * uy, vx, vy, side * nx * depth, side * ny * depth);
    circle(0, 0, radius, c === 'black' ? '#fff6df' : c === 'cue' ? '#dc5c42' : '#ffffff53');
    if (c === 'black') {
      ctx.fillStyle = '#14151d';
      ctx.font = '800 20px Barlow';
      ctx.textAlign = 'center';
      ctx.fillText('8', 0, 7);
    }
    ctx.restore();
  }

  function stick(c, angle, pull) {
    ctx.save();
    ctx.translate(c.x, c.y);
    ctx.rotate(angle + Math.PI);
    ctx.translate(R + 16 + pull * 158, 0);
    if (stickSprite) {
      ctx.drawImage(stickSprite.cv, 0, -STICK_HALF, stickSprite.w, stickSprite.h);
    } else {
      drawStickBody();
    }
    ctx.restore();
  }

  let previous,
    guide;
  function showPreview(s) {
    const cue = s.balls[0];
    const power = s.phase === 'stroke' ? s.strength : s.pull || 0.5;
    if (
      !previous ||
      previous.balls !== s.balls ||
      previous.angle !== s.angle ||
      previous.x !== cue.x ||
      previous.y !== cue.y ||
      previous.power !== power ||
      previous.turnId !== s.turnId
    ) {
      previous = {
        balls: s.balls,
        x: cue.x,
        y: cue.y,
        angle: s.angle,
        power,
        turnId: s.turnId,
        path: Pool.preview(s.balls, s.angle, power),
      };
    }
    const { white, object, contact } = previous.path;
    ctx.save();
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    function trajectory(route, color) {
      const pts = route.points;
      const end = route.pocket || pts[pts.length - 1];
      path();
      ctx.moveTo(pts[0].x, pts[0].y);
      for (const p of pts.slice(1)) ctx.lineTo(p.x, p.y);
      if (route.pocket) ctx.lineTo(end.x, end.y);
      ctx.setLineDash(route === white ? [] : [14, 11]);
      stroke(color, route === white ? 4 : 5);
      ctx.setLineDash([]);
      for (const p of pts.slice(1, -1)) {
        if (p !== contact) circle(p.x, p.y, 6, color);
      }
    }
    trajectory(white, '#fffdf2');
    if (contact) {
      if (Pool.distance(contact, white.points.at(-1)) > R * 2) {
        circle(contact.x, contact.y, R, '#ffffff14');
        stroke('#ffffffa8', 3);
      }
      trajectory(object, '#ffdb67');
    }
    ctx.restore();
  }

  function endpoints() {
    const { white, object } = previous.path;
    function marker(route, color) {
      const p = route.pocket || route.points.at(-1);
      circle(p.x, p.y, route.pocket ? 33 : R, color + '32');
      stroke('#05282488', 8);
      stroke(color, 4.5);
      circle(p.x, p.y, 6, color);
    }
    marker(white, '#fffdf2');
    if (object) marker(object, '#ffdb67');
  }

  function aim(s) {
    if (s.preview && s.turn === 'red') return showPreview(s);
    const c = s.balls[0];
    if (
      !guide ||
      guide.balls !== s.balls ||
      guide.angle !== s.angle ||
      guide.x !== c.x ||
      guide.y !== c.y ||
      guide.turnId !== s.turnId
    ) {
      guide = {
        balls: s.balls,
        x: c.x,
        y: c.y,
        angle: s.angle,
        turnId: s.turnId,
        path: Pool.trace(s.balls, s.angle),
      };
    }
    const { x, y, target } = guide.path;
    ctx.save();
    ctx.lineCap = 'round';
    const dx = Math.cos(s.angle),
      dy = Math.sin(s.angle);
    if (Pool.distance(c, { x, y }) > 2 * R)
      line(c.x + dx * R, c.y + dy * R, x - dx * R, y - dy * R, '#fffef1e6', 4);
    circle(x, y, R - 1, '#ffffff1a');
    stroke('#fffef6', 4.5);
    if (target) {
      const a = Math.atan2(target.y - y, target.x - x);
      const nx = Math.cos(a),
        ny = Math.sin(a);
      const dot = dx * nx + dy * ny;
      const len = 125 * Math.max(0.28, dot);
      line(target.x, target.y, target.x + len * nx, target.y + len * ny, '#fffdf4', 5);
      if (dot < 0.991) line(x, y, x + (dx - dot * nx) * 90, y + (dy - dot * ny) * 90, '#fffdf4cf', 4);
    }
    ctx.restore();
  }
  let lastFrame = 0;
  function frame(s, t) {
    const frameTime = Math.min(0.05, Math.max(0, (t - lastFrame) / 1000));
    lastFrame = t;
    ctx = game.getContext('2d');
    ctx.clearRect(-106, -106, 1012, 1812);
    if (s.hand) {
      const c = s.balls[0];
      circle(c.x, c.y, 48, '#ffed8355');
      stroke('#ffea8c', 3);
    }
    for (const fx of s.effects) {
      const f = (t - fx.start) / 340;
      if (f >= 1) continue;
      ctx.save();
      ctx.globalAlpha = 1 - f;
      circle(fx.p.x, fx.p.y, fx.p.r * (0.75 + f), 'transparent');
      stroke(palettes[fx.b.color][1], 7);
      sphere({ ...fx.b, x: fx.b.x + (fx.p.x - fx.b.x) * f, y: fx.b.y + (fx.p.y - fx.b.y) * f }, 1 - f);
      ctx.restore();
    }
    const aiming = s.phase === 'aim' || s.phase === 'stroke';
    if (aiming) aim(s);
    for (const b of s.balls) if (!b.down) sphere(b, 1, frameTime);
    if (aiming && s.preview && s.turn === 'red') endpoints();
    if (aiming) stick(s.balls[0], s.angle, s.pull);
  }
  function resize() {
    const nextScale = Math.min(2, Math.max(1.25, (game.clientWidth * window.devicePixelRatio) / 1010));
    const nextW = Math.round(1010 * nextScale);
    const nextH = Math.round(1810 * nextScale);
    if (nextW === width && nextH === height && nextScale === scale) return false;
    scale = nextScale;
    width = nextW;
    height = nextH;
    for (const cv of [wood, game]) {
      cv.width = width;
      cv.height = height;
      cv.getContext('2d').setTransform(scale, 0, 0, scale, 105 * scale, 105 * scale);
    }
    table();
    buildSprites();
    return true;
  }
  return { resize, frame };
})();
