'use strict';
// Липкая ракетка: бонус покрывает её присосками осьминога. Мяч прилипает там, где коснулся, и держится, пока бонус не
// кончится. Куда он полетит, видно лучом, как в головоломках: до первого кирпича, с одним отскоком от стенки (trace).
// Навести — показать место на поле пальцем, мышью или стрелками (G.input.point, main.js); не показал — решает место, которым
// мяч поймали: к краю — положе. С присосок мяч летит ровно по лучу (b.sure, game.js): прямо, пока не ударится о кирпич.
// На каменной ракетке и под коркой лавы присоски не держат. Рыба-прилипала (pals.js) спасённый мяч кладёт на ракетку.
// Мяч на присосках — b.stuck вместе с b.held; b.left — сколько секунд его ещё удержат.
(function (AK) {
  const { U, P } = AK, { clamp, TAU, lerp } = U;
  const TIME = 14, KEEP = 1.2;       // с: бонус; столько мяч продержат, даже если бонус вот-вот кончится
  const FAN = 0.95, DRIFT = 0.0006;  // рад: насколько косо уходит мяч с самого края; сколько добавляет ход ракетки
  const UP = -Math.PI / 2, SIDE = 1.24, PLUMB = 0.082; // рад: вверх; положе SIDE не целятся; сам, без прицела, мяч уходит не отвесно
  const FIELD = 720, NEAR = 70;      // px: выше FIELD и хотя бы на NEAR над ракеткой — поле, там целятся; ниже — полоса, там её ведут
  const TIRED = 0.9;                 // с: за столько до броска щупальца начинают соскальзывать
  const HOP = 0.55, ARC = 78;        // с, px: рыба кладёт мяч на ракетку — дугой над ней
  const COL = [0.74, 0.42, 1];
  const Sticky = AK.Sticky = { TIME, KEEP, COL };
  let api = null, goo = 0, wasT = 0;
  Sticky.init = a => { api = a; };

  Sticky.on = G => G.pw.sticky > 0 && !G.focus && !G.cav && !(G.paddle.stone > 0) && !(G.paddle.crust > 0);
  // Высота, на которой мяч лежит в off px от середины: у торцов ракетка закругляется
  const rest = (p, b, off) => { const l = p.r + b.r + 0.5, d = Math.max(0, Math.abs(off) - p.hw); return p.y - Math.sqrt(Math.max(l * l - d * d, 0)); };
  // Свободное место рядом с off: мячи не ложатся друг в друга
  function seat(G, b, off) {
    const p = G.paddle, lim = p.hw + p.r * 0.35, taken = G.balls.filter(o => o !== b && o.stuck).map(o => o.seat ?? o.off), gap = b.r * 2 + 2;
    const free = x => taken.every(t => Math.abs(t - x) >= gap - 0.01), at = clamp(off, -lim, lim);
    if (free(at)) return at;
    const spots = taken.flatMap(t => [t - gap, t + gap]).filter(x => Math.abs(x) <= lim && free(x)).sort((x, y) => Math.abs(x - at) - Math.abs(y - at));
    return spots[0] ?? at;
  }
  function hold(G, b, off) {
    b.stuck = b.held = true; b.keep = b.left = KEEP; b.host = null; b.off = off; b.seat = seat(G, b, off);
    b.vx = b.vy = b.w = 0; b.rise = b.straight = b.sure = false; b.pierce = b.keen = 0; b.trail.length = 0;
  }
  Sticky.grab = (G, b) => {
    const p = G.paddle;
    hold(G, b, b.x - p.x);
    api.sfx('stick', api.pan(b.x));
    api.sparks(b.x, b.y + b.r, 7, COL, 170, 0, -1, 1.3);
    AK.Pals.tell('stick', () => [AK.T('CAUGHT!'), AK.UI.aimTip?.() || '']);
  };
  // Рыба-прилипала f подбросила мяч на ракетку: по дороге его никто не трогает, а держат его, пока рыбка золотая
  Sticky.toss = (G, b, f) => { hold(G, b, 0); b.host = f; b.hop = { t: 0, x: b.x, y: b.y }; };
  // Есть ли на присосках мяч, который можно пустить; можно ли целиться, показывая на высоту y; летит ли ещё какой-нибудь мяч
  Sticky.held = G => G.state === 'play' && G.balls.some(b => b.stuck && b.held && !b.hop);
  Sticky.aims = (G, y) => y < Math.min(FIELD, G.paddle.y - NEAR);
  Sticky.busy = G => G.balls.some(b => !b.stuck);
  // Мяч на ракетке за шаг dt; true — отпустили, пора лететь
  Sticky.ride = (G, b, dt) => {
    const p = G.paddle;
    b.seat = clamp(b.seat, -p.hw - p.r * 0.35, p.hw + p.r * 0.35);
    b.off += (b.seat - b.off) * (1 - Math.exp(-dt * 16));
    b.vx = p.vx; b.vy = 0; b.ang += p.vx * dt * 0.004;
    const y = rest(p, b, b.off);
    if (b.hop) {
      const h = b.hop, u = Math.min(1, (h.t += dt) / HOP), top = Math.min(h.y, y) - ARC;
      // вверх мимо ракетки и сверху на неё
      const k = Math.sqrt(Math.max(h.y - top, 0)) / (Math.sqrt(Math.max(h.y - top, 0)) + Math.sqrt(y - top));
      b.x = lerp(h.x, p.x + b.off, u * u * (3 - 2 * u));
      b.y = u < k ? top + (h.y - top) * (1 - u / k) ** 2 : top + (y - top) * ((u - k) / (1 - k)) ** 2;
      if (u < 1) return false;
      b.hop = null;
      api.sfx('stick', api.pan(b.x));
      return false;
    }
    b.x = p.x + b.off; b.y = y;
    b.keep = Math.max(0, b.keep - dt);
    b.left = p.stone > 0 || p.crust > 0 ? 0 : Math.max(G.pw.sticky, b.host?.left || 0, b.keep);
    return G.state === 'play' && b.left <= 0;
  };
  // Куда полетит мяч с ракетки
  Sticky.angle = (G, b) => {
    const p = G.paddle, drift = clamp(p.vx * DRIFT, -0.45, 0.45), off = clamp(b.off / (p.hw + p.r), -1, 1), at = G.input.point;
    if (!b.held) return UP + drift + off * 0.35; // обычная подача
    if (at && !G.demo) return clamp(Math.atan2(Math.min(-24, at.y - b.y), at.x - b.x), UP - SIDE, UP + SIDE);
    const a = drift + off * FAN;
    return UP + (Math.abs(a) < PLUMB ? U.sign(a) * PLUMB : a);
  };
  Sticky.free = b => { b.held = false; b.host = null; b.hop = null; b.sure = b.straight = true; b.banks = 0; b.pop = 0.16; }; // pop — ещё миг за мячом тянется щупальце

  // Путь мяча с ракетки — теми же шагами, какими он полетит (game.js updateBall): разгон, ветер, стенки. Кончается на
  // первом, от чего мяч отскочит, или на второй стенке; стекло, а горящим мячом и кирпичи он проходит насквозь.
  // out: path — прямые участки x0, y0, x1, y1; joints — где отскочил от стенки; far — сколько px до этого отскока; target
  const AHEAD = 0.4, LONG = 900, BEND = 12; // с: насколько вперёд угадываем, куда сдвинется кирпич (у босса — на секунду); шагов; px: участок в ветре
  const LOOK = 8;                           // раз в столько шагов смотрим, какие кирпичи рядом: дальше проверяем только их
  const touch = (k, x, y, r) => (k.circle ? P.circleVsCircle(x, y, r, k.x, k.y, k.circle) : P.circleVsPoly(x, y, r, k.world, k.orient));
  const probe = { x: 0, y: 0, vx: 0, vy: 0 }, near = [];
  Sticky.trace = (G, b, out) => {
    const a = Sticky.angle(G, b), r = b.r, dt = G.STEP, q = probe, ahead = G.boss ? 1 : AHEAD, wind = AK.Fan.rehearse(G), breath = !(b.pierce > 0) && AK.Body.windy(G); // breath — лёгкие «Инкубатора»
    const x0 = G.L + r, x1 = G.R - r, y0 = G.T + r, end = G.paddle.y - G.paddle.r - r;
    const gone = [], sky = AK.Ufo.about(G), chest = G.event?.kind === 'chest' ? AK.Events.targets(G)[0] : null;
    const path = out.path ||= [], joints = out.joints ||= [];
    path.length = joints.length = 0; out.target = null; out.far = Infinity;
    q.x = b.x; q.y = b.y;
    let v = G.targetSpeed(), fire = b.burn > 0 ? 99 : b.heat || (G.lit(b) ? 99 : 0), px = q.x, py = q.y, len = 0;
    q.vx = Math.cos(a) * v; q.vy = Math.sin(a) * v;
    const cut = () => { const l = Math.hypot(q.x - px, q.y - py); if (l > 0.01) path.push(px, py, q.x, q.y); len += l; px = q.x; py = q.y; };
    const stop = k => { out.target = k; cut(); wind?.back(); return out; };
    for (let i = 0; i < LONG; i++) {
      wind?.ahead(dt);
      if (i % LOOK === 0) {
        const pad = Math.max(v, G.targetSpeed() * 1.2) * dt * LOOK + r + 2; near.length = 0;
        for (const k of G.bricks) {
          const z = k.rad + pad + (Math.abs(k.vx) + Math.abs(k.vy)) * ahead;
          if (Math.abs(k.x - q.x) < z && Math.abs(k.y - q.y) < z && k.alive && !k.ghost) near.push(k);
        }
      }
      if (breath || wind) { const s = v + (G.targetSpeed() * AK.Flow.up(G, b) - v) * (1 - Math.exp(-dt * 1.8)); q.vx *= s / v; q.vy *= s / v; v = s; } // мяч разгоняется (game.js regulate): чем он быстрее, тем меньше его гнёт
      const n = Math.max(1, Math.ceil(v * dt / (r * 0.45))), h = dt / n, t = Math.min(i * dt, ahead);
      for (let j = 0; j < n; j++) {
        let bent = wind && !(b.pierce > 0) && AK.Fan.turn(G, q, h); if (breath && AK.Body.turn(G, q, h, (i + 1) * dt)) bent = true;
        q.x += q.vx * h; q.y += q.vy * h;
        if (bent && Math.hypot(q.x - px, q.y - py) > BEND) cut();
        const side = q.x < x0 || q.x > x1, top = q.y < y0;
        if (side || top) {
          q.x = clamp(q.x, x0, x1); q.y = Math.max(q.y, y0);
          if (side) q.vx = q.x === x0 ? Math.abs(q.vx) : -Math.abs(q.vx);
          if (top) q.vy = Math.abs(q.vy);
          if (joints.length) return stop(null);
          cut(); joints.push(q.x, q.y); out.far = len;
        }
        if (q.vy > 0 && q.y > end) return stop(null);
        for (const k of near) {
          const x = q.x - k.vx * t, y = q.y - k.vy * t, rr = k.rad + r;
          if (Math.abs(x - k.x) > rr || Math.abs(y - k.y) > rr || gone.includes(k)) continue;
          const c = touch(k, x, y, r);
          if (!c) continue;
          const glass = k.kind === 'glass', soft = k.kind !== 'bumper' && k.boss !== 'core' && !G.armored(k, c.nx, c.ny);
          if (!soft || !(glass || (fire > 0 && !k.boss && !k.esc))) return stop(k);
          gone.push(k); if (!glass) fire--;
        }
        if (chest && Math.hypot(q.x - chest.x - chest.vx * t, q.y - chest.y) < chest.rad + r) return stop(chest);
        const u = sky && AK.Ufo.meets(G, q.x, q.y, r, t);
        if (u) return stop(u);
      }
      // разгон, как в regulate
      const to = G.targetSpeed() * AK.Flow.up(G, q), was = v;
      v += (to - v) * (1 - Math.exp(-dt * (v > to ? 5 : 1.8)));
      q.vx *= v / was; q.vy *= v / was;
    }
    return stop(null);
  };

  // ---------- Вид ----------
  const mix = (a, b, k) => a + (b - a) * k;
  // Щупальце: от корня дугой к кончику; pts(u) → [x, y], w(u) — толщина, side — с какой стороны от него мяч: там присоски
  function arm(R, pts, w, side, a) {
    const N = 18;
    for (let pass = 0; pass < 3; pass++) for (let i = 0; i <= N; i++) {
      const u = i / N, [x, y] = pts(u), r = w(u);
      if (!pass) { R.color(0.2, 0.07, 0.36, a); R.disc(x, y, r + 0.7); }
      else if (pass === 1) { R.color(mix(0.5, 0.92, u), mix(0.22, 0.6, u), mix(0.88, 1, u), a); R.disc(x, y, r); }
      else if (i % 3 === 1 && i > 3) {
        const [x2, y2] = pts(Math.min(1, u + 0.03)), l = Math.hypot(x2 - x, y2 - y) || 1, nx = (y2 - y) / l * side, ny = -(x2 - x) / l * side;
        R.color(1, 0.9, 1, a); R.disc(x + nx * r * 0.55, y + ny * r * 0.55, r * 0.42);
      }
    }
  }
  // Присоска: ножка-колокол, светлый край чашки и тёмное дно с бликом
  const oval = new Float32Array(32), bell = new Float32Array(20);
  function ring(x, y, rx, ry, a) { const c = Math.cos(a), s = Math.sin(a); for (let i = 0; i < 16; i++) { const f = i / 16 * TAU, u = Math.cos(f) * rx, v = Math.sin(f) * ry; oval[i * 2] = x + u * c - v * s; oval[i * 2 + 1] = y + u * s + v * c; } return oval; }
  function cup(R, x, y, s, h, a) {
    const H = 12.5 * s * h, tx = x + Math.sin(a) * H, ty = y - Math.cos(a) * H;
    for (let i = 0; i < 5; i++) { const u = i / 4, w = (4.2 + 3.4 * u * u) * s; bell[i * 2] = mix(x, tx, u) - w; bell[i * 2 + 1] = bell[18 - i * 2 + 1] = mix(y, ty, u); bell[18 - i * 2] = mix(x, tx, u) + w; }
    R.color(0.34, 0.12, 0.6, 1); R.color2(0.78, 0.44, 1, 1); R.polyShade(bell, x - 2 * s, y - H * 0.5, -0.45, -0.89, 0.7);
    R.color(1, 0.78, 1, 1); R.poly(ring(tx, ty, 7.6 * s, 3.5 * s, a));
    R.color(0.36, 0.1, 0.5, 1); R.poly(ring(tx, ty + 0.3 * s, 5.2 * s, 2 * s, a));
    R.color(1, 0.92, 1, 0.9); R.poly(ring(tx - 4.6 * s, ty - 1.5 * s, 1.7 * s, 0.7 * s, a - 0.3));
  }
  Sticky.draw = (g, t) => {
    const R = AK.R, p = g.paddle, dt = clamp(t - wasT, 0, 0.1), q = p.r / 11, on = g.pw.sticky > 0;
    wasT = t;
    goo += ((on ? 1 : 0) - goo) * (1 - Math.exp(-dt * 9));
    const held = g.balls.some(b => b.stuck && b.held || b.pop > 0);
    if (goo < 0.02 && !held) return;
    const end = on && g.pw.sticky < 2.5 ? 0.62 + 0.38 * Math.sin(g.pw.sticky * 9) : 1, up = goo * end;
    if (up > 0.02) {
      R.lit(0); R.color(COL[0], COL[1], COL[2], 0.2 * up, 1); R.soft(p.x, p.y - p.r, p.hw * 0.9 + 26 * q);
      R.lit(R.gi ? 0.7 : 0);
      // ряд присосок по верхнему краю: чашечки разного роста, дышат по очереди; под мячом сплющены
      const n = Math.max(5, Math.round(p.hw * 2 / (17 * q))), span = p.hw + p.r * 0.3;
      for (let i = 0; i < n; i++) {
        const off = ((i + 0.5) / n * 2 - 1) * span, d = Math.max(0, Math.abs(off) - p.hw), tilt = off / span * 0.35;
        let s = (0.86 + 0.14 * Math.sin(i * 2.3)) * up * q, h = 1 + 0.16 * Math.sin(t * 3.1 - i * 0.9);
        for (const b of g.balls) if (b.stuck && b.held && !b.hop) h *= 1 - 0.6 * Math.max(0, 1 - Math.abs(b.off - off) / (b.r * 1.3));
        cup(R, p.x + off, p.y - Math.sqrt(p.r * p.r - d * d) + 1.5 * q, s, h, tilt);
      }
      R.lit(0);
    }
    R.lit(R.gi ? 0.4 : 0);
    for (const b of g.balls) {
      const caught = b.stuck && b.held && !b.hop;
      if (!caught && !(b.pop > 0)) continue;
      if (b.pop > 0) b.pop -= dt;
      const tired = caught ? clamp(1 - b.left / TIRED, 0, 1) : 1, a = caught ? 1 : clamp(b.pop / 0.16, 0, 1), r = b.r;
      // два щупальца обнимают мяч; устали — дрожат и соскальзывают
      const x0 = caught ? b.x : p.x + (b.seat0 ?? 0), y0 = caught ? b.y + r : p.y - p.r;
      b.seat0 = caught ? b.off : b.seat0;
      for (const side of [-1, 1]) {
        const shake = tired * Math.sin(t * 46 + side) * 1.1, grip = 2.05 - 1.1 * tired;
        const pts = u => {
          if (!caught) { const w = Math.sin(u * 7 - t * 30) * 2.5 * u; return [x0 + side * (r * 1.5 - u * 2) + w, y0 - u * r * 2.4 * a]; } // отпустили — распрямились
          // корень — на ракетке сбоку от мяча, дальше вокруг него снизу вверх, а самый кончик завивается наружу
          const f = Math.PI / 2 - side * (0.62 + u * grip), curl = Math.max(0, u - 0.72) / 0.28, l = r + (5.2 * (1 - u) + 2.4) * q + curl * curl * 4.5 * q + tired * 4 * u;
          return [b.x + Math.cos(f) * l + shake * u, b.y + Math.sin(f) * l + shake * 0.6 * u];
        };
        arm(R, pts, u => (3.7 - 2.5 * u) * q, side, a);
      }
    }
    R.lit(0);
  };
  // Луч до первого удара — поверх всего, как в головоломках
  Sticky.sight = (g, t) => {
    if (!g.demo && Sticky.held(g)) for (const b of g.balls) if (b.stuck && b.held && !b.hop) AK.Focus.ray(Sticky.trace(g, b, b.ray ||= {}), t, b.ray.target && !g.isFixed(b.ray.target));
  };
  // Значок бонуса: мяч, который обняли два щупальца
  Sticky.icon = (R, x, y, q) => {
    R.disc(x, y - 1.6 * q, 3.2 * q);
    for (const side of [-1, 1]) for (let i = 0; i < 8; i++) {
      const u = i / 7, f = Math.PI / 2 - side * (0.1 + u * 1.95), l = (6 - 0.3 * u) * q;
      R.disc(x + Math.cos(f) * l, y - 1.2 * q + Math.sin(f) * l, (1.35 - 0.6 * u) * q);
    }
  };
})(window.AK);
