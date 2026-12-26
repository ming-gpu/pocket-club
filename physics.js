'use strict';

const Pool = (() => {
  const DRAG = 0.47,
    RESTITUTION = 0.93,
    TRANSFER = (1 + RESTITUTION) / 2,
    MAX_SPEED = 4500;
  const R = 23.5,
    W = 800,
    H = 1600,
    dt = 1 / 240;
  const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
  const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
  const pockets = [],
    rails = [],
    cushions = [];
  for (const x of [0, W]) {
    const sx = x ? -1 : 1;
    pockets.push({ x: x - 34 * sx, y: 800, r: 46 });
    for (const y of [0, H]) {
      const sy = y ? -1 : 1;
      pockets.push({ x: x - 23 * sx, y: y - 23 * sy, r: 53 });
      cushions.push([
        [x - 40 * sx, y + 23 * sy],
        [x, y + 84 * sy],
        [x, y + 745 * sy],
        [x - 40 * sx, y + 759 * sy],
      ]);
    }
  }
  for (const y of [0, H]) {
    const sy = y ? -1 : 1;
    cushions.push([
      [22, y - 40 * sy],
      [84, y],
      [716, y],
      [778, y - 40 * sy],
    ]);
  }
  for (const points of cushions) {
    for (let i = 1; i < points.length; i++) {
      const [x, y] = points[i - 1],
        dx = points[i][0] - x,
        dy = points[i][1] - y;
      rails.push({ x, y, dx, dy, len2: dx * dx + dy * dy });
    }
  }
  function ball(id, color, x, y) {
    // The local axes follow the printed markings. Positive z faces the viewer.
    const tilt = color === 'black' ? 0 : color === 'cue' ? 0.38 : id * 2.35;
    const c = Math.cos(tilt),
      s = Math.sin(tilt);
    return { id, color, x, y, vx: 0, vy: 0, axes: [c, 0, -s, 0, 1, 0, s, 0, c], down: false };
  }

  function rollBall(b, dx, dy) {
    const travel = Math.hypot(dx, dy);
    if (!travel) return;
    const ux = dx / travel,
      uy = dy / travel;
    const c = Math.cos(travel / R),
      s = Math.sin(travel / R);
    // Rotate the component along the direction of travel into the table.
    // The perpendicular component stays fixed, even when the path bends.
    const axes = b.axes;
    for (let i = 0; i < 9; i += 3) {
      const along = axes[i] * ux + axes[i + 1] * uy;
      const change = along * (c - 1) + axes[i + 2] * s;
      axes[i] += ux * change;
      axes[i + 1] += uy * change;
      axes[i + 2] = axes[i + 2] * c - along * s;
    }
  }

  function rack(random = Math.random) {
    // The color at the tip determines who breaks.
    const opener = random() < 0.5 ? 'red' : 'blue';
    const other = opener === 'red' ? 'blue' : 'red';
    const corners = random() < 0.5 ? ['blue', 'red'] : ['red', 'blue'];
    const colors = [...Array(5).fill(opener), ...Array(6).fill(other)];
    for (let i = colors.length - 1; i > 0; i--) {
      const j = Math.floor(random() * (i + 1));
      [colors[i], colors[j]] = [colors[j], colors[i]];
    }
    const fixed = { 1: opener, 5: 'black', 11: corners[0], 15: corners[1] };
    const balls = [ball(0, 'cue', 365, 1200)];
    // Use finer steps through the first 1/24 second of rack contact.
    balls[0].breakTicks = 10;
    for (let row = 0; row < 5; row++) {
      for (let j = 0; j <= row; j++) {
        const id = balls.length;
        balls.push(ball(id, fixed[id] ?? colors.pop(), 400 + (j - row / 2) * 47.18, 485 - row * 40.86));
      }
    }
    return balls;
  }

  function openingAngle([cue, tip]) {
    return Math.atan2(tip.y - cue.y, tip.x - cue.x);
  }
  function canPlace(p, balls) {
    return (
      p.x >= R &&
      p.x <= W - R &&
      p.y >= R &&
      p.y <= H - R &&
      balls.every((b) => b.down || !b.id || distance(p, b) >= R * 2 + 0.1) &&
      pockets.every((h) => distance(p, h) > h.r + R)
    );
  }
  function freeSpot(balls) {
    for (let y = 1200; y > 60; y -= 50)
      for (const offset of [0, 60, -60, 120, -120, 180, -180]) {
        const p = { x: 400 + offset, y };
        if (canPlace(p, balls)) return p;
      }
  }
  function railHit(b) {
    for (const s of rails) {
      const t = clamp(((b.x - s.x) * s.dx + (b.y - s.y) * s.dy) / s.len2, 0, 1);
      const x = b.x - s.x - s.dx * t,
        y = b.y - s.y - s.dy * t,
        d2 = x * x + y * y;
      if (d2 < R * R) {
        const d = Math.sqrt(d2) || 0.001;
        return { nx: x / d, ny: y / d, depth: R - d };
      }
    }
  }
  function hole(b) {
    return pockets.find((p) => (b.x - p.x) ** 2 + (b.y - p.y) ** 2 < p.r * p.r);
  }
  function strike(cue, angle, power) {
    cue.vx = power * MAX_SPEED * Math.cos(angle);
    cue.vy = power * MAX_SPEED * Math.sin(angle);
  }
  // First contact between two balls moving in straight lines during a time step.
  // Shared by collision handling and the aim trace so both use the same geometry.
  function sweepPair(ax, ay, avx, avy, bx, by, bvx, bvy, maxT) {
    const rx = bx - ax,
      ry = by - ay,
      vx = bvx - avx,
      vy = bvy - avy,
      c = rx * rx + ry * ry - 4 * R * R;
    let t;
    if (c <= 0) {
      if (rx * vx + ry * vy >= 0) return null;
      t = 0;
    } else {
      const a = vx * vx + vy * vy;
      if (!a) return null;
      const b = rx * vx + ry * vy;
      if (b >= 0) return null;
      const disc = b * b - a * c;
      if (disc <= 0) return null;
      t = (-b - Math.sqrt(disc)) / a;
      if (t < 0 || t > maxT) return null;
    }
    const cx = rx + vx * t,
      cy = ry + vy * t,
      len = Math.hypot(cx, cy) || 1,
      nx = cx / len,
      ny = cy / len;
    return {
      t,
      nx,
      ny,
      speed: nx * (avx - bvx) + ny * (avy - bvy),
      ax: ax + avx * t,
      ay: ay + avy * t,
      bx: bx + bvx * t,
      by: by + bvy * t,
    };
  }
  function step(balls, event, animate = true, projection = null) {
    const cue = balls[0];
    if (!cue.breakTicks) return advance(balls, event, animate, projection, dt);
    let moving = false;
    for (let i = 0; i < 4; i++) {
      moving = advance(balls, event, animate, projection, dt / 4);
    }
    if (balls.some((b) => b.id && (b.vx || b.vy))) cue.breakTicks--;
    return moving;
  }

  let startX = new Float64Array(16),
    startY = new Float64Array(16),
    startVx = new Float64Array(16),
    startVy = new Float64Array(16);

  function advance(balls, event, animate, projection, dt) {
    let moving = false;
    const count = balls.length;
    if (count > startX.length) {
      startX = new Float64Array(count);
      startY = new Float64Array(count);
      startVx = new Float64Array(count);
      startVy = new Float64Array(count);
    }
    for (let i = 0; i < count; i++) {
      const b = balls[i];
      if (b.down || (!b.vx && !b.vy)) continue;
      const speed = Math.hypot(b.vx, b.vy);
      const drag = Math.max(0, 1 - dt * (DRAG + (speed < 160 ? 145 : 0) / speed));
      b.vx *= drag;
      b.vy *= drag;
      if (speed < 5) {
        b.vx = b.vy = 0;
        continue;
      }
      moving = true;
    }
    for (let i = 0; i < count; i++) {
      const b = balls[i];
      startX[i] = b.x;
      startY[i] = b.y;
      startVx[i] = b.vx;
      startVy[i] = b.vy;
    }
    for (let i = 0; i < count; i++) {
      const b = balls[i];
      if (b.down || (!b.vx && !b.vy)) continue;
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      if (animate) rollBall(b, b.vx * dt, b.vy * dt);
      if (b.x > 55 && b.x < W - 55 && b.y > 55 && b.y < H - 55) continue;
      const p = hole(b);
      if (p || b.x < -55 || b.x > W + 55 || b.y < -55 || b.y > H + 55) {
        const speed = Math.hypot(b.vx, b.vy);
        b.down = true;
        b.vx = b.vy = 0;
        event('pot', b, p || pockets.reduce((a, h) => (distance(b, a) < distance(b, h) ? a : h)), speed);
        continue;
      }
      const hit = railHit(b);
      if (hit) {
        const { nx, ny, depth } = hit;
        b.x += nx * depth;
        b.y += ny * depth;
        const v = nx * b.vx + ny * b.vy;
        if (v < 0) {
          b.vx -= 1.9 * v * nx;
          b.vy -= 1.9 * v * ny;
          event('rail', b, null, -v);
        }
      }
    }
    if (projection?.object) return moving;
    // Snapshot contact normals and closing speeds before changing any ball.
    // A row of touching balls must receive the same incoming impulse together.
    let contacts;
    const minDist2 = 4 * R * R;
    for (let i = 0; i < count; i++) {
      const a = balls[i];
      if (a.down) continue;
      const px = startX[i],
        py = startY[i],
        pvx = startVx[i],
        pvy = startVy[i];
      for (let j = i + 1; j < count; j++) {
        const b = balls[j];
        if (b.down) continue;
        const dx = b.x - a.x,
          dy = b.y - a.y,
          d2 = dx * dx + dy * dy;
        const qx = startX[j],
          qy = startY[j],
          qvx = startVx[j],
          qvy = startVy[j];
        // Lossless AABB cull: skip sweepPair when the pair neither overlaps nor
        // can close within 2*R during this step.
        if (d2 >= minDist2) {
          const maxDx = 2 * R + 1 + Math.abs(qvx - pvx) * dt;
          const maxDy = 2 * R + 1 + Math.abs(qvy - pvy) * dt;
          if (Math.abs(qx - px) > maxDx || Math.abs(qy - py) > maxDy) continue;
        }
        const sweep = sweepPair(px, py, pvx, pvy, qx, qy, qvx, qvy, dt);
        if (d2 >= minDist2 && !sweep) continue;
        // Use exact first-contact geometry for the cue ball, and for any pair
        // that would otherwise tunnel through each other during this step.
        // Dense rack contacts keep the simultaneous tick snapshot below.
        const cueContact = (a === balls[0] || b === balls[0]) && !balls[0].breakTicks;
        if (sweep && (cueContact || d2 >= 4 * R * R)) {
          contacts ??= [];
          contacts.push({
            a,
            b,
            nx: sweep.nx,
            ny: sweep.ny,
            speed: sweep.speed,
            depth: 0,
            exact: true,
            t: sweep.t,
            ax: sweep.ax,
            ay: sweep.ay,
            bx: sweep.bx,
            by: sweep.by,
          });
          continue;
        }
        const d = Math.sqrt(d2) || 0.001,
          nx = dx / d,
          ny = dy / d;
        const speed = nx * (a.vx - b.vx) + ny * (a.vy - b.vy);
        contacts ??= [];
        contacts.push({
          a,
          b,
          nx,
          ny,
          speed,
          depth: (2 * R - d) / 2,
          exact: false,
          t: sweep ? sweep.t : dt,
        });
      }
    }
    if (!contacts) return moving;
    contacts.sort((a, b) => a.t - b.t);
    const changes = new Map();
    for (const { a, b, nx, ny, speed, depth, exact, ax, ay, bx, by } of contacts) {
      if (exact) {
        a.x = ax;
        a.y = ay;
        b.x = bx;
        b.y = by;
      } else {
        a.x -= depth * nx;
        a.y -= depth * ny;
        b.x += depth * nx;
        b.y += depth * ny;
      }
      if (speed <= 0) continue;
      const da = changes.get(a) || { x: 0, y: 0 };
      const db = changes.get(b) || { x: 0, y: 0 };
      da.x -= speed * nx;
      da.y -= speed * ny;
      db.x += speed * nx;
      db.y += speed * ny;
      changes.set(a, da);
      changes.set(b, db);
      event('hit', a, b, speed);
      if (projection) break;
    }
    if (!changes.size) return moving;
    // Scale combined impulses with the same normal restitution as a single
    // pair. Opposite impulses cancel, so momentum is conserved and the shared
    // scale cannot add kinetic energy while RESTITUTION is below one.
    let work = 0,
      norm = 0;
    for (const [b, d] of changes) {
      work -= b.vx * d.x + b.vy * d.y;
      norm += d.x * d.x + d.y * d.y;
    }
    const scale = changes.size === 2 ? TRANSFER : ((1 + RESTITUTION) * work) / norm;
    for (const [b, d] of changes) {
      b.vx += scale * d.x;
      b.vy += scale * d.y;
    }
    return true;
  }

  // Follow the normal table until first contact. After that, roll the two
  // balls independently so the preview never transfers speed to a third ball.
  function preview(layout, angle, power) {
    const balls = layout.filter((b) => !b.down).map((b) => ({ ...b }));
    const cue = balls[0];
    const point = (b) => ({ x: b.x, y: b.y });
    const path = (b) => ({ id: b.id, points: [point(b)], pocket: null });
    const white = path(cue);
    const projection = { white };
    let target;
    function record(type, a, b) {
      const route = a === cue ? white : projection.object;
      if (type === 'rail') route.points.push(point(a));
      if (type === 'pot') route.pocket = point(b);
      if (type === 'hit') {
        projection.contact = point(a);
        white.points.push(projection.contact);
        target = b;
        projection.object = path(b);
      }
    }
    strike(cue, angle, power);
    while (step(balls, record, false, projection)) {}
    white.points.push(point(cue));
    if (target) projection.object.points.push(point(target));
    return projection;
  }

  function trace(balls, angle) {
    const c = balls[0],
      dx = Math.cos(angle),
      dy = Math.sin(angle);
    let len = 2000,
      target = null;
    for (const b of balls) {
      if (!b.id || b.down) continue;
      const hit = sweepPair(c.x, c.y, dx, dy, b.x, b.y, 0, 0, len);
      if (hit && hit.t < len) {
        len = hit.t;
        target = b;
      }
    }
    // Only samples near the cushions need rail and pocket checks. Skip the
    // interior samples while preserving the same 2px sampling grid.
    let t = 0;
    if (c.x > 55 && c.x < W - 55 && c.y > 55 && c.y < H - 55) {
      const tx = dx > 0 ? (W - 55 - c.x) / dx : dx < 0 ? (55 - c.x) / dx : Infinity;
      const ty = dy > 0 ? (H - 55 - c.y) / dy : dy < 0 ? (55 - c.y) / dy : Infinity;
      t = Math.max(0, Math.floor(Math.min(tx, ty) / 2) * 2);
    }
    for (; t < len; t += 2) {
      const point = { x: c.x + t * dx, y: c.y + t * dy };
      if (point.x > 55 && point.x < W - 55 && point.y > 55 && point.y < H - 55) continue;
      if (railHit(point) || hole(point)) {
        len = t;
        target = null;
        break;
      }
    }
    return { x: c.x + len * dx, y: c.y + len * dy, target };
  }
  const remaining = (balls, color) => balls.some((b) => !b.down && b.color === color);
  const goal = (balls, color) => (remaining(balls, color) ? color : 'black');
  function outcome(turn, aim, first, pots) {
    const other = turn === 'red' ? 'blue' : 'red';
    const foul = pots.includes('cue') || first !== aim;
    if (pots.includes('black')) return { winner: aim === 'black' && !foul ? turn : other };
    const keep = !foul && pots.includes(turn);
    return { turn: keep ? turn : other, foul, keep };
  }
  function clear(a, b, balls, ignore) {
    const dx = b.x - a.x,
      dy = b.y - a.y;
    return balls.every((o) => {
      if (!o.id || o === ignore || o.down) return true;
      const t = clamp(((o.x - a.x) * dx + (o.y - a.y) * dy) / (dx * dx + dy * dy), 0, 1);
      return (o.x - a.x - dx * t) ** 2 + (o.y - a.y - dy * t) ** 2 >= (2 * R - 0.01) ** 2;
    });
  }
  // Reflect the destination across a cushion, accounting for the 10% loss
  // of normal velocity on rebound. Skip impacts in the pocket openings.
  function rebounds(from, to) {
    const paths = [];
    for (const axis of ['x', 'y']) {
      const other = axis === 'x' ? 'y' : 'x';
      for (const rail of [R, (axis === 'x' ? W : H) - R]) {
        const before = Math.abs(rail - from[axis]);
        const after = Math.abs(rail - to[axis]) / 0.9;
        if (before < 1 || after < 1) continue;
        const along = from[other] + ((to[other] - from[other]) * before) / (before + after);
        if (
          along < 84 ||
          along > (axis === 'x' ? H : W) - 84 ||
          (axis === 'x' && Math.abs(along - 800) < 55)
        )
          continue;
        paths.push({ [axis]: rail, [other]: along });
      }
    }
    return paths;
  }

  // Unfold the second rebound first, then solve the two cushion contacts in order.
  function* kickPaths(from, to, double) {
    if (!double) {
      for (const point of rebounds(from, to)) yield [point];
      return;
    }
    for (const axis of ['x', 'y']) {
      for (const rail of [R, (axis === 'x' ? W : H) - R]) {
        const image = { ...to, [axis]: rail + (rail - to[axis]) / 0.9 };
        for (const first of rebounds(from, image)) {
          if (first[axis] === rail) continue;
          for (const second of rebounds(first, to)) {
            if (second[axis] === rail) yield [first, second];
          }
        }
      }
    }
  }

  function addKicks(choices, balls, b, ghost, dx, dy, travel, double) {
    const origin = balls[0];
    for (const path of kickPaths(origin, ghost, double)) {
      const first = path[0],
        last = path[path.length - 1];
      if (!clear(origin, first, balls, b) || !clear(last, ghost, balls, b)) continue;
      if (double && !clear(first, last, balls, b)) continue;
      const dist = distance(origin, first),
        after = distance(last, ghost);
      const cos = ((ghost.x - last.x) * dx + (ghost.y - last.y) * dy) / after;
      if (cos < 0.15) continue;
      const middle = distance(first, last);
      let speed = after * DRAG + (250 + travel * DRAG) / (TRANSFER * cos);
      if (double) speed = middle * DRAG + speed / 0.9;
      choices.push({
        origin,
        dist,
        angle: Math.atan2(first.y - origin.y, first.x - origin.x),
        speed: dist * DRAG + speed / 0.9,
        cost: dist + middle + after + travel + 1350 * (1 - cos),
      });
    }
  }

  // Work backwards from the pocket through the two object balls.
  function addCombinations(choices, balls, b, ghost, dx, dy, travel, hand) {
    for (const lead of balls) {
      if (lead === b || lead.down || lead.color !== b.color) continue;
      const middle = distance(lead, ghost);
      if (middle < 0.01 || !clear(lead, ghost, balls, lead)) continue;
      const ux = (ghost.x - lead.x) / middle,
        uy = (ghost.y - lead.y) / middle;
      const transfer = ux * dx + uy * dy;
      if (transfer < 0.2) continue;
      const hit = { x: lead.x - 2 * R * ux, y: lead.y - 2 * R * uy };
      if (railHit(hit) || hole(hit)) continue;
      const origin = cueOrigin(balls, hand, lead, hit, ux, uy);
      const dist = distance(origin, hit);
      if (dist < 0.01 || !clear(origin, hit, balls, lead)) continue;
      const cos = ((hit.x - origin.x) * ux + (hit.y - origin.y) * uy) / dist;
      if (cos < 0.15) continue;
      const speedAfterHit = middle * DRAG + (240 + travel * DRAG) / (TRANSFER * transfer);
      choices.push({
        origin,
        dist,
        angle: Math.atan2(hit.y - origin.y, hit.x - origin.x),
        speed: dist * DRAG + speedAfterHit / (TRANSFER * cos),
        cost: dist + middle + travel + 1350 * (2 - transfer - cos),
      });
    }
  }

  function cueOrigin(balls, hand, b, ghost, dx, dy) {
    if (hand) {
      for (const d of [220, 110, 55, 18]) {
        const q = { x: ghost.x - d * dx, y: ghost.y - d * dy };
        if (canPlace(q, balls) && clear(q, ghost, balls, b)) return q;
      }
    }
    return balls[0];
  }

  function routes(balls, hand, color, kind) {
    const choices = [];
    for (const b of balls) {
      if (b.down || b.color !== color) continue;
      for (const p of pockets) {
        const edge = { x: clamp(p.x, 0, W), y: clamp(p.y, 0, H) };
        const points =
          kind === 'bank'
            ? rebounds(b, edge)
            : kind !== 'edge'
              ? [p, edge]
              : p.y === 800
                ? [
                    { x: edge.x, y: 780 },
                    { x: edge.x, y: 820 },
                  ]
                : [
                    { x: edge.x, y: clamp(p.y, 24, H - 24) },
                    { x: clamp(p.x, 24, W - 24), y: edge.y },
                  ];
        for (const point of points) {
          const leg = distance(b, point);
          if (leg < 0.01 || !clear(b, point, balls, b)) continue;
          if (kind === 'bank' && !clear(point, edge, balls, b)) continue;
          const travel = leg + (kind === 'bank' ? distance(point, edge) / 0.9 : 0);
          const dx = (point.x - b.x) / leg,
            dy = (point.y - b.y) / leg;
          const ghost = { x: b.x - 2 * R * dx, y: b.y - 2 * R * dy };
          if (railHit(ghost) || hole(ghost)) continue;
          if (kind === 'kick' || kind === 'double') {
            addKicks(choices, balls, b, ghost, dx, dy, travel, kind === 'double');
            continue;
          }
          if (kind === 'combination') {
            addCombinations(choices, balls, b, ghost, dx, dy, travel, hand);
            continue;
          }
          const origin = cueOrigin(balls, hand, b, ghost, dx, dy);
          const dist = distance(origin, ghost);
          if (dist < 0.001 || !clear(origin, ghost, balls, b)) continue;
          const cos = ((ghost.x - origin.x) * dx + (ghost.y - origin.y) * dy) / dist;
          if (cos < 0.06) continue;
          const speed = dist * DRAG + (225 + travel * DRAG) / (TRANSFER * cos);
          choices.push({
            origin,
            dist,
            angle: Math.atan2(ghost.y - origin.y, ghost.x - origin.x),
            speed,
            cost: dist + travel + 1350 * (1 - cos) + (point === p ? 0 : 30),
          });
        }
      }
    }
    return choices.sort((a, b) => a.cost - b.cost);
  }

  function stroke(route, multiplier) {
    const { dist, origin, angle } = route;
    let speed = clamp(route.speed * multiplier, 200, MAX_SPEED);
    // Match first contact to a physics tick. Overshooting even a few pixels
    // changes the contact normal and sends a thin cut wide of the pocket.
    const decay = 1 - DRAG * dt;
    const loss = ((dist + 0.02) * DRAG) / decay;
    if (speed - loss > 160) {
      const ticks = Math.max(1, Math.round(Math.log1p(-loss / speed) / Math.log(decay)));
      const adjusted = loss / (1 - decay ** ticks);
      if (Math.abs(adjusted - speed) < speed * 0.12) speed = adjusted;
    }
    return { pos: origin, angle, power: clamp(speed / MAX_SPEED, 0.03, 1) };
  }

  function trial(layout, shot, target) {
    const balls = layout.map((b) => ({ ...b }));
    const cue = balls[0];
    cue.x = shot.pos.x;
    cue.y = shot.pos.y;
    strike(cue, shot.angle, shot.power);
    const pots = [];
    let first;
    function record(type, a, b) {
      if (type === 'hit' && !a.id && !first) first = b.color;
      if (type === 'pot') pots.push(a.color);
    }
    for (let i = 0; i < 2400; i++) {
      if (!step(balls, record, false)) break;
      if ((first && first !== target) || cue.down || (target !== 'black' && pots.includes('black')))
        return;
      if (i === 2399) return;
    }
    const result = outcome('blue', target, first, pots);
    if (result.foul || result.winner === 'red') return;
    return { balls, made: result.keep || result.winner === 'blue', pots };
  }

  function* chooseShot(balls, hand) {
    const target = goal(balls, 'blue');
    const direct = routes(balls, hand, target, 'direct');
    const cue = balls[0];
    const targets = balls
      .filter((b) => !b.down && b.color === target)
      .sort((a, b) => distance(cue, a) - distance(cue, b));
    const fallback = {
      pos: cue,
      angle: Math.atan2(targets[0].y - cue.y, targets[0].x - cue.x),
      power: 0.35,
    };
    let best,
      safety,
      bestScore = -Infinity,
      safetyScore = -Infinity,
      successes = 0;
    function consider(shot) {
      const result = trial(balls, shot, target);
      if (!result) return;
      const { balls: after, made, pots } = result;
      if (made) {
        // Prefer leaving a playable next shot, especially on the last blue.
        const next = routes(after, false, goal(after, 'blue'), 'direct')[0];
        const score =
          (next ? 5 - next.cost / 1000 : 0) +
          pots.filter((c) => c === 'blue').length * 3 -
          pots.filter((c) => c === 'red').length * 2 -
          shot.power;
        if (score > bestScore) {
          bestScore = score;
          best = shot;
        }
        successes++;
      } else {
        const reply = routes(after, false, goal(after, 'red'), 'direct')[0];
        const score = (reply ? reply.cost : 5000) - pots.length * 6000;
        if (score > safetyScore) {
          safetyScore = score;
          safety = shot;
        }
      }
    }

    for (const kind of ['direct', 'edge', 'combination', 'bank', 'kick', 'double']) {
      const options = kind === 'direct' ? direct : routes(balls, hand, target, kind);
      for (const force of [1, 1.35, 0.86]) {
        for (const route of options.slice(0, 12)) {
          yield;
          consider(stroke(route, force));
          if (successes >= 6) return best;
        }
        if (best && (bestScore > 5 || target === 'black')) return best;
      }
      if (best) return best;
    }

    // With no pot available, try a legal hit directly or off a cushion.
    for (const b of targets) {
      for (const point of [b, ...rebounds(cue, b)]) {
        if (!clear(cue, point, balls, b)) continue;
        yield;
        consider({
          pos: cue,
          angle: Math.atan2(point.y - cue.y, point.x - cue.x),
          power: (450 + 0.6 * (distance(cue, point) + distance(point, b))) / MAX_SPEED,
        });
        if (best) return best;
      }
    }
    if (!safety) {
      for (const b of targets) {
        const angle = Math.atan2(b.y - cue.y, b.x - cue.x);
        const offset = Math.asin(Math.min(1, (2 * R) / distance(cue, b)));
        for (const cut of [-0.9, 0.9, -0.5, 0.5]) {
          yield;
          consider({ pos: cue, angle: angle + offset * cut, power: 0.29 });
          if (best) return best;
        }
      }
    }
    return safety || fallback;
  }

  const accuracyLevels = [80, 95, 100];

  function executionAngle(angle, skill = 1, random = Math.random) {
    const accuracy = accuracyLevels[skill] ?? 95;
    if (accuracy === 100) return angle;
    // Keep the solver's aim exact; only the physical cue strike gets jitter.
    // Calibrated to the continuous first-contact geometry so 80/95 still land
    // near their intended open-shot accuracy.
    const spread = accuracy === 80 ? 0.0085 : 0.0025;
    return angle + (random() * 2 - 1) * spread;
  }

  function* search(balls, hand) {
    return yield* chooseShot(balls, hand);
  }

  function plan(...args) {
    const searcher = search(...args);
    let result;
    do {
      result = searcher.next();
    } while (!result.done);
    return result.value;
  }
  return {
    R,
    W,
    H,
    dt,
    cushions,
    pockets,
    rack,
    openingAngle,
    ball,
    step,
    strike,
    trace,
    preview,
    canPlace,
    freeSpot,
    outcome,
    goal,
    plan,
    search,
    executionAngle,
    accuracyLevels,
    clamp,
    distance,
  };
})();
if (typeof module !== 'undefined') module.exports = Pool;
