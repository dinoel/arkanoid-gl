'use strict';
// Прицел головоломок. В полёте физика стоит, на подаче моторы могут идти замедленно.
// До первого отскока мяч идёт по лучу без разброса, вращения и притяжения кладки.
(function (AK) {
  const { clamp } = AK.U;
  const UP = -Math.PI / 2;
  const ICE = [0.24, 0.96, 1], GOLD = [1, 0.72, 0.18], ROSE = [1, 0.28, 0.52];

  function create(G) {
    const of = kind => G.bricks.filter(k => k.kind === kind);
    const hearts = of('heart'), motors = G.bricks.filter(k => k.motion && k.pz?.mt != null);
    const center = { x: 0, y: 0 };
    for (const k of hearts) { center.x += k.x / hearts.length; center.y += k.y / hearts.length; }
    return {
      ...G.lv.puzzle.focus, motors, keys: of('key'), hearts, door: of('door')[0],
      lamp: of('switch').find(k => k.pz.once), gem: of('crystal').find(k => k.pz?.star),
      inlet: G.puzzle.portals.find(p => p.pull), lantern: G.puzzle.portals.find(p => !p.pull) || center,
      ready: true, aim: null, slow: 0, clean: true, strokes: 0, result: null,
    };
  }

  function objective(G) {
    const f = G.focus;
    if (f.keys.length && !G.puzzle.flip.a) return 'keys';
    if (f.lamp && !G.puzzle.flip[f.lamp.pz.fires]) return 'switch';
    return 'hearts';
  }

  function charge(G, source) {
    const f = G.focus;
    if (f.result) return;
    f.ready = true;
    if (source.kind === 'key' || source.kind === 'heart') AK.A.chime?.(source.x / 450 - 0.8);
    if (source === f.gem) AK.UI.banner(AK.T('★ CRYSTAL'), AK.T('Finish the level to keep the star'), 1.8);
  }

  // Короткое замедление даёт время поймать момент поворота в тесном проходе.
  function enter(G, source) {
    if (G.focus.result) return;
    charge(G, source);
    G.focus.slow = 0.95;
  }
  function checkDoor(G, b, y0) {
    const f = G.focus, k = f.door;
    if (!k.ghost || G.puzzle.flip.b) return;
    const top = k.y + k.local[1] - b.r;
    if (y0 >= top && b.y < top && Math.abs(b.x - k.x) < -k.local[0]) enter(G, k);
  }

  function begin(G, control) {
    const f = G.focus;
    if (!f?.ready || f.aim || G.demo || G.paused || (G.state !== 'serve' && G.state !== 'play')) return false;
    // У мультимяча выбираем самый высокий — тот, что уже забрался в башню.
    let b;
    for (const ball of G.balls) {
      if (ball.y < G.paddle.y && (!b || ball.y < b.y)) b = ball;
    }
    if (!b) return false;
    f.aim = { b, control, angle: b.stuck ? UP : Math.atan2(b.vy, b.vx) };
    G.input.held = G.input.fire = false;
    G.shake = G.aberr = G.flash = 0; // после взрыва прицел должен стоять на месте
    G.magnet = 0;
    AK.A.magnet(0, 0);
    return true;
  }
  function steer(aim, angle) {
    aim.angle = aim.b.stuck ? clamp(angle, UP - 1.24, UP + 1.24) : angle;
  }
  function point(aim, x, y) {
    const dx = x - aim.b.x, dy = y - aim.b.y;
    if (Math.hypot(dx, dy) < 6) return;
    steer(aim, Math.atan2(aim.b.stuck ? Math.min(-24, dy) : dy, dx));
  }
  function release(G) {
    const f = G.focus, aim = f?.aim;
    if (!aim || G.paused) return;
    const { b, angle } = aim, speed = G.targetSpeed();
    f.aim = null;
    f.slow = 0;
    f.ready = b.stuck; // подача бесплатна
    if (b.stuck) f.strokes++;
    b.vx = speed * Math.cos(angle); b.vy = speed * Math.sin(angle);
    b.w = 0; b.stuck = false; b.precise = true;
    b.trail.length = 0;
    G.state = 'play';
    G.puzzle.idle = 0;
    AK.A.launch?.(b.x / 450 - 0.8);
  }

  function finish(G) {
    const f = G.focus;
    const stars = 1 + Number(f.clean) + Number(!f.gem.alive);
    const extra = (stars - 1) * 750;
    f.result = { id: f.id, stars, strokes: f.strokes, gem: !f.gem.alive, clean: f.clean };
    f.slow = 0;
    return extra;
  }

  // Отсекаем всё, кроме участка луча на орбите или в полосе хода заслонки.
  // На нём проверяем будущую позу в те же моменты, что и при реальном полёте.
  const pose = {}, blade = new Float32Array(8);
  function intercept(k, b, dx, dy, d, step, substeps, dt) {
    const m = k.motion, pad = k.rad + b.r;
    let start = 0, end = d, mid, across;
    if (m.type === 'orbit') {
      const x = m.cx - b.x, y = m.cy - b.y;
      mid = x * dx + y * dy;
      across = (x * dy - y * dx) ** 2;
      const span2 = (m.r + pad) ** 2 - across;
      if (span2 < 0) return d;
      const span = Math.sqrt(span2);
      start = Math.max(0, mid - span);
      end = Math.min(end, mid + span);
    } else {
      const h = -k.local[1] + b.r, y = k.by - b.y;
      if (Math.abs(dy) < 1e-8) {
        if (Math.abs(y) > h) return d;
      } else {
        start = Math.max(0, y / dy - h / Math.abs(dy));
        end = Math.min(end, y / dy + h / Math.abs(dy));
      }
    }
    for (let i = Math.max(1, Math.ceil(start / step)); i * step <= end; i++) {
      const s = i * step;
      if (m.type === 'orbit' && m.r > pad && (s - mid) ** 2 + across < (m.r - pad) ** 2) continue;
      const time = k.pz.mt + Math.ceil(i / substeps) * dt;
      AK.P.pose(m, k.bx, k.by, k.bang, time, pose);
      const x = b.x + s * dx, y = b.y + s * dy;
      if ((x - pose.x) ** 2 + (y - pose.y) ** 2 > pad * pad) continue;
      AK.P.transform(k.local, pose.x, pose.y, pose.ang, blade);
      if (AK.P.circleVsPoly(x, y, b.r, blade, k.orient)) return s;
    }
    return d;
  }

  // Луч до первого отскока. Для каждой грани проверяем отрезок, сдвинутый на радиус
  // мяча, и дугу у вершины.
  function circle(x, y, dx, dy, r) {
    const along = x * dx + y * dy, across = x * dy - y * dx;
    if (along <= 0 || Math.abs(across) > r) return Infinity;
    return Math.max(0, along - Math.sqrt(r * r - across * across));
  }
  // Если сейчас путь закрыт, но к прилёту мяча освободится, покажем, куда
  // уйдут мешающие детали. У каждой своё время встречи с лучом.
  function openings(G, a, b, dx, dy, d) {
    a.gaps ||= [];
    a.count = 0;
    for (const k of G.focus.motors) {
      if (!k.alive || k === a.target || !AK.Puzzle.running(G, k)) continue;
      const x = k.x - b.x, y = k.y - b.y;
      const s = k.motion.type === 'slide' && Math.abs(dy) > 0.01 ? y / dy : dx * x + dy * y;
      if (s <= 0 || s >= d || Math.abs(dy * x - dx * y) > k.rad + b.r) continue;
      if (!AK.P.circleVsPoly(b.x + s * dx, b.y + s * dy, b.r, k.world, k.orient)) continue;
      const time = k.pz.mt + s / G.targetSpeed();
      AK.P.pose(k.motion, k.bx, k.by, k.bang, time, pose);
      const out = a.gaps[a.count++] ||= new Float32Array(8);
      AK.P.transform(k.local, pose.x, pose.y, pose.ang, out);
    }
  }
  function trace(G, b, angle, preview) {
    const dx = Math.cos(angle), dy = Math.sin(angle);
    const stride = G.targetSpeed() * G.STEP, substeps = Math.max(1, Math.ceil(stride / (b.r * 0.45)));
    let target = null;
    let d = Math.min(dx < 0 ? (G.L + b.r - b.x) / dx : dx > 0 ? (G.R - b.r - b.x) / dx : Infinity,
      dy < 0 ? (G.T + b.r - b.y) / dy : dy > 0 ? (G.paddle.y - b.y) / dy : Infinity);
    for (const k of G.bricks) {
      if (!k.alive || k.ghost || k.kind === 'glass' || (G.pw.fire > 0 && !G.isFixed(k))) continue;
      if (k.kind === 'gate' && dx * k.pz.pass[0] + dy * k.pz.pass[1] > 0) continue;
      if ((k.motion?.type === 'orbit' || k.motion?.type === 'slide') && AK.Puzzle.running(G, k)) {
        const hit = intercept(k, b, dx, dy, d, stride / substeps, substeps, G.STEP);
        if (hit < d) {
          d = hit; target = k;
          if (preview) (preview.outline ||= new Float32Array(8)).set(blade);
        }
        continue;
      }
      if (Math.abs((k.x - b.x) * dy - (k.y - b.y) * dx) > k.rad + b.r) continue;
      const v = k.world, before = d;
      for (let i = 0; i < v.length; i += 2) {
        const j = (i + 2) % v.length;
        const x = v[i] - b.x, y = v[i + 1] - b.y;
        const ex = v[j] - v[i], ey = v[j + 1] - v[i + 1];
        const dot = dx * ey - dy * ex;
        d = Math.min(d, circle(x, y, dx, dy, b.r));
        if (dot >= 0) continue;
        const t = (x * ey - y * ex + b.r * Math.hypot(ex, ey)) / dot;
        const u = (t * dx - x) * ex + (t * dy - y) * ey;
        if (t >= -0.01 && u >= 0 && u <= ex * ex + ey * ey) d = Math.min(d, t);
      }
      if (d < before) target = k;
    }
    for (const p of G.puzzle.portals) {
      if (b.skip === p || !AK.Puzzle.portalOn(G, p)) continue;
      const hit = circle(p.x - b.x, p.y - b.y, dx, dy, p.r * (p.pull ? 0.95 : 0.8));
      if (hit < d) { d = hit; target = p; }
    }
    if (preview) {
      preview.target = target;
      preview.blade = target?.motion && AK.Puzzle.running(G, target) ? preview.outline : null;
      preview.clear = !!target && (target.pair != null || !G.isFixed(target) || target.kind === 'switch');
      if (G.focus.timed) openings(G, preview, b, dx, dy, d);
    }
    return Math.max(0, d);
  }

  function outline(r, v, color, alpha) {
    r.color(...color, 0.23 * alpha, 1); r.poly(v);
    r.color(...color, 0.92 * alpha, 1);
    for (let i = 0; i < 8; i += 2) r.line(v[i], v[i + 1], v[(i + 2) % 8], v[(i + 3) % 8], 1.5);
  }

  function sight(G, t) {
    const r = AK.R, f = G.focus;
    if (!f.ready || f.result) return;
    const a = f.aim;
    r.lit(0);
    if (!a) {
      for (const b of G.balls) {
        r.color(...ICE, 0.55 + 0.2 * Math.sin(t * 5), 1);
        r.ring(b.x, b.y, b.r + 6 + Math.sin(t * 5), 0.09);
      }
      return;
    }
    const { b, angle } = a, dx = Math.cos(angle), dy = Math.sin(angle);
    if (a.traced !== angle) { a.traced = angle; a.distance = trace(G, b, angle, a); }
    const d = a.distance, x = b.x + d * dx, y = b.y + d * dy;
    const color = a.clear ? ICE : GOLD;
    for (let i = 0; i < a.count; i++) outline(r, a.gaps[i], ICE, 0.53);
    if (a.blade) outline(r, a.blade, color, 1);
    r.color(...ICE, 0.28, 1); r.soft(b.x, b.y, 52);
    r.color(...ICE, 0.9, 1); r.ring(b.x, b.y, 19, 0.07);
    r.color(...ICE, 0.38, 1); r.line(b.x, b.y, x, y, 1.4);
    for (let s = 23 + t * 54 % 17; s < d - 9; s += 17) {
      r.color(0.7, 1, 1, 0.9, 1); r.disc(b.x + s * dx, b.y + s * dy, 2.2);
    }
    r.color(0, 0.06, 0.12, 0.84); r.disc(x, y, 10);
    r.color(...color, 1, 1); r.ring(x, y, 9, 0.23); r.disc(x, y, 2.3);
    for (const side of [-1, 1]) {
      r.line(x + side * 6, y, x + side * 14, y, 1.6);
      r.line(x, y + side * 6, x, y + side * 14, 1.6);
    }
  }

  // Уголки отмечают только текущую цель. У двери они остаются и после исчезновения створки.
  function markers(G, t) {
    const r = AK.R, f = G.focus;
    r.lit(0);
    if (f.result) {
      const a = -G.clearT * 3.2, p = f.lantern;
      for (const s of [0, Math.PI]) {
        const u = a + s;
        r.color(1, 0.78, 0.35, 0.26, 1);
        r.tri(p.x, p.y, p.x + 820 * Math.cos(u - 0.12), p.y + 820 * Math.sin(u - 0.12),
          p.x + 820 * Math.cos(u + 0.12), p.y + 820 * Math.sin(u + 0.12));
      }
      r.color(1, 0.85, 0.45, 1, 1); r.soft(p.x, p.y, 105); r.disc(p.x, p.y, 16);
      return;
    }
    const pulse = 0.5 + 0.5 * Math.sin(t * 4);
    function mark(k, c) {
      const w = -k.local[0] + 1 + pulse * 2, h = -k.local[1] + 1 + pulse * 2;
      r.color(...c, 0.65 + pulse * 0.35, 1);
      for (const sx of [-1, 1]) for (const sy of [-1, 1]) {
        const x = k.x + w * sx, y = k.y + h * sy;
        r.line(x, y, x - 10 * sx, y, 2.4); r.line(x, y, x, y - 7 * sy, 2.4);
      }
    }
    function arrows(x, y, c) {
      for (let i = 0; i < 3; i++) {
        const u = (t * 0.8 + i / 3) % 1, top = y - 54 * u;
        r.color(...c, 0.6 * Math.sin(u * Math.PI), 1);
        r.line(x - 8, top + 6, x, top, 2.4); r.line(x, top, x + 8, top + 6, 2.4);
      }
    }
    const stage = objective(G);
    if (stage === 'keys') {
      for (const k of f.keys) if (k.alive) {
        mark(k, GOLD);
        if (f.inlet) arrows(k.x, f.door.y, GOLD);
      }
    } else if (stage === 'switch') {
      mark(f.door, ICE); mark(f.lamp, GOLD); arrows(f.door.x, f.door.y + 75, ICE);
    } else {
      for (const k of f.hearts) if (k.alive) mark(k, ROSE);
      if (f.inlet) {
        r.color(1, 0.45, 1, 0.7 + 0.3 * pulse, 1); r.ring(f.inlet.x, f.inlet.y, f.inlet.r + 5 + pulse * 5, 0.06);
      } else if (f.door) mark(f.door, ICE);
    }
  }

  AK.Focus = { create, objective, charge, enter, checkDoor, begin, steer, point, release, finish, trace, sight, markers };
})(window.AK);
