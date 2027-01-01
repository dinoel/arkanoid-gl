'use strict';
// Глубина под полем. Стоящий телефон выше поля, и там, где раньше было пусто, сцена продолжается вниз до морского дна
// (renderer.js deepAt: картина рифа из art/reef.webp, блики, лучи). Здесь — её жители и всё, что туда падает: осколки
// опускаются на песок и лежат, упущенный мяч тонет и гаснет, у рифа ходит стайка мальков, всплывают медузы, из сундука
// и обломков корабля поднимаются пузыри, по песку бегает краб. На ход игры это не влияет; рыбки, водоросли, бонусы
// и крошки знают, где дно, по AK.Water.floor. На остальных экранах глубины нет (depth = 0), и модуль молчит.
(function (AK) {
  const { U, R } = AK;
  const { clamp, TAU, lerp } = U;
  const H = 960, L = 16, RX = 704, CX = 360;
  const SUNK_MAX = 60, REST = 9;            // осколков на дне и сколько секунд они лежат
  const SAND = [6, 46];                     // px над нижним краем: полоса песка
  const VENTS = [[507, 70], [430, 150], [70, 120], [655, 96]]; // откуда идут пузыри: x и высота над дном (сундук, корабль, губки, коралл)
  const rand = (a, b) => a + Math.random() * (b - a);

  const Deep = { depth: 0, sunk: [], balls: [], fry: [], jelly: [], bub: [], crab: null };
  let time = 0, scare = 0, sx = 0, sy = 0, ventT = 1;
  const floor = () => H + Deep.depth;

  // Глубина воды под полем, px поля (main.js при смене размеров экрана)
  Deep.set = d => {
    d = Math.max(0, Math.round(d));
    if (d < 40) d = 0;
    const old = Deep.depth;
    if (d === old) return;
    AK.Water.floor = H + d;
    AK.Seabed.shift(d - old);
    Deep.depth = d;
    // Браузер спрятал свою строку — дно чуть опустилось: жители остаются на местах
    if (d && old && Math.abs(d - old) < 150) {
      for (const q of [...Deep.sunk, ...Deep.balls]) if (q.lie) q.y += d - old;
      for (const q of [...Deep.fry, ...Deep.jelly]) q.y = H + (q.y - H) * d / old;
    } else { Deep.sunk = []; Deep.balls = []; populate(); }
  };

  function populate() {
    const D = Deep.depth;
    Deep.fry = []; Deep.jelly = []; Deep.bub = []; Deep.crab = null;
    if (!D) return;
    for (let i = 0, n = Math.round(clamp(D / 16, 7, 18)); i < n; i++) {
      Deep.fry.push({ x: rand(100, 620), y: H + D * rand(0.3, 0.7), vx: 40, vy: 0, ox: rand(-62, 62), oy: rand(-26, 26), ph: rand(0, TAU), s: rand(0.8, 1.25), dir: 1 });
    }
    for (let i = 0, n = D < 130 ? 1 : D < 280 ? 2 : 3; i < n; i++) Deep.jelly.push(jelly({}, rand(0.2, 0.9), i));
    Deep.crab = { x: rand(120, 600), to: 300, wait: 1, t: 0, v: 0, up: 0 };
  }
  // Медуза: k — где она по высоте (0 — у дна), size — радиус купола
  function jelly(m, k, i) {
    const D = Deep.depth;
    return Object.assign(m, { x: [130, 590, 380][i % 3] + rand(-50, 50), y: floor() - 60 - k * Math.max(D - 90, 0), s: rand(11, 17) * clamp(D / 190, 0.7, 1.2), ph: rand(0, TAU),
      a: 0, hue: [[1, 0.42, 0.85], [0.35, 0.8, 1], [0.75, 0.55, 1]][i % 3], vx: rand(-5, 5) });
  }

  // Осколок ушёл под нижний край поля — опускается на дно
  Deep.sink = d => {
    if (!Deep.depth) return;
    Deep.sunk.push(Object.assign(d, { t: 0, lie: 0, ph: rand(0, TAU), at: rand(SAND[0], SAND[1]), vx: d.vx * 0.6, vy: Math.min(d.vy, 150), w: clamp(d.w, -3, 3) }));
    if (Deep.sunk.length > SUNK_MAX) Deep.sunk.splice(0, Deep.sunk.length - SUNK_MAX);
  };
  // Упущенный мяч тонет, гаснет и какое-то время лежит на песке
  Deep.lose = b => {
    if (!Deep.depth) return;
    Deep.balls.push({ x: b.x, y: b.y, vx: b.vx * 0.35, vy: Math.min(b.vy, 420), r: b.r, t: 0, lie: 0, ph: rand(0, TAU), at: rand(16, 34) });
    fright(b.x, b.y, 1);
  };
  // Стайка бросается врассыпную от (x, y)
  function fright(x, y, k) { scare = Math.max(scare, k); sx = x; sy = y; }

  function bubble(x, y, r) { if (Deep.bub.length < 70) Deep.bub.push({ x, y, r, vy: rand(38, 62) + r * 5, ph: rand(0, TAU), t: 0 }); }

  Deep.bubble = bubble;

  Deep.reset = () => { Deep.sunk = []; Deep.balls = []; };

  Deep.step = (dt, G) => {
    const D = Deep.depth;
    if (!D) return;
    time += dt;
    const F = floor(), Wt = AK.Water;
    for (const q of Deep.sunk) {
      q.t += dt;
      if (q.lie) { q.lie += dt; continue; }
      const e = 1 - Math.exp(-dt * 2.4);
      q.vx += (Math.sin(q.t * 2.6 + q.ph) * 26 - q.vx) * e; q.vy += (62 + q.r * 2 - q.vy) * e; q.w *= Math.exp(-dt * 0.5);
      q.x = clamp(q.x + q.vx * dt, L, RX); q.y += q.vy * dt; q.a += (q.w + Math.cos(q.t * 2.6 + q.ph) * 0.7) * dt;
      if (q.y > F - q.at) { q.y = F - q.at; q.lie = 1e-6; }
    }
    Deep.sunk = Deep.sunk.filter(q => q.lie < REST);
    for (const b of Deep.balls) {
      b.t += dt;
      if (b.lie) { b.lie += dt; continue; }
      const e = 1 - Math.exp(-dt * 2);
      b.vx += (Math.sin(b.t * 3 + b.ph) * 20 - b.vx) * e; b.vy += (110 - b.vy) * e;
      b.x = clamp(b.x + b.vx * dt, L + 8, RX - 8); b.y += b.vy * dt;
      if (Math.random() < dt * 16) bubble(b.x + rand(-5, 5), b.y - b.r, rand(1.2, 3));
      if (b.y > F - b.at) { b.y = F - b.at; b.lie = 1e-6; for (let i = 0; i < 5; i++) bubble(b.x + rand(-9, 9), b.y - 4, rand(1.5, 3.4)); }
    }
    Deep.balls = Deep.balls.filter(b => b.lie < 6);

    // мяч или осколок рядом — стайка врассыпную
    if (scare < 0.3) {
      const c = Deep.fry[0];
      for (const b of Deep.balls) if (c && !b.lie && Math.hypot(b.x - c.x, b.y - c.y) < 110) fright(b.x, b.y, 1);
      for (const f of G.fishes || []) if (c && Math.hypot(f.x - c.x, f.y - c.y) < 60) fright(f.x, f.y, 0.7);
    }
    if (G.shake > 9) fright(CX, H - 80, 0.8);
    scare *= Math.exp(-dt * 0.9);
    const my = H + D * 0.46, mx = CX + 245 * Math.sin(time * 0.13 + 1), gy = my + D * 0.17 * Math.sin(time * 0.21);
    for (const f of Deep.fry) {
      const swirl = time * 0.35 + f.ph;
      let tx = mx + f.ox + 14 * Math.sin(swirl * 1.7), ty = gy + f.oy + 8 * Math.cos(swirl * 2.1), v = 1.5;
      if (scare > 0.08) {
        const dx = f.x - sx, dy = f.y - sy, d = Math.hypot(dx, dy) || 1;
        tx += (dx / d) * 260 * scare; ty += (dy / d) * 120 * scare; v = 1.5 + 4 * scare;
      }
      ty = clamp(ty, H + 26, F - 34);
      const e = 1 - Math.exp(-dt * 3);
      f.vx += ((tx - f.x) * v - f.vx) * e; f.vy += ((ty - f.y) * v - f.vy) * e;
      f.x = clamp(f.x + f.vx * dt, L + 10 + (f.ox + 62) * 0.5, RX - 10 - (62 - f.ox) * 0.5); f.y += f.vy * dt; // у стенки не слипаются
      if (Math.abs(f.vx) > 5) f.dir += (Math.sign(f.vx) - f.dir) * (1 - Math.exp(-dt * 8));
    }
    // медуза сжимает купол — толчок вверх, потом медленно опускается; уплыв к полю, появляется снова у дна
    for (const m of Deep.jelly) {
      const i = Deep.jelly.indexOf(m), p = pulse(m);
      m.a = Math.min(1, m.a + dt * 0.5);
      m.y -= (6 + 30 * p) * dt * clamp(D / 260, 0.4, 1); m.x = clamp(m.x + (m.vx + 9 * Math.sin(time * 0.3 + m.ph)) * dt, L + 24, RX - 24);
      const top = H + 12 + m.s;
      if (m.y < top + 40) m.a = clamp((m.y - top) / 40, 0, 1);
      if (m.y < top) { jelly(m, 0, i); m.a = 0; }
    }
    if ((ventT -= dt) < 0) {
      ventT = rand(1.2, 3.6);
      const [x, up] = VENTS[(Math.random() * VENTS.length) | 0];
      if (up < D - 20) for (let i = 0, n = 2 + ((Math.random() * 5) | 0); i < n; i++) bubble(x + rand(-10, 10), F - up + rand(-2, 24), rand(1, 3.2));
    }
    for (const b of Deep.bub) { b.t += dt; b.y -= b.vy * dt; b.x += Math.sin(b.t * 5 + b.ph) * 14 * dt; }
    Deep.bub = Deep.bub.filter(b => b.y > (Wt.on ? Wt.shoreAt(b.x) : H) + 3);

    // краб: перебежит, постоит, щёлкнет клешнями; упало что-то рядом — удирает
    const c = Deep.crab;
    c.t += dt;
    for (const q of [...Deep.balls, ...Deep.sunk]) if (!q.lie && F - q.y < 90 && Math.abs(q.x - c.x) < 60) { c.to = clamp(c.x + (c.x > q.x ? 170 : -170), 50, 670); c.wait = 0; c.v = 150; c.up = 1; }
    c.up = Math.max(0, c.up - dt * 0.6);
    if (c.wait > 0) { if ((c.wait -= dt) <= 0) { c.to = rand(60, 660); c.v = rand(24, 46); } }
    else {
      const dx = c.to - c.x;
      c.x += Math.sign(dx) * Math.min(Math.abs(dx), c.v * dt);
      if (Math.abs(dx) < 1) c.wait = rand(1.5, 5);
    }
  };
  const pulse = m => Math.max(0, Math.sin(time * 1.7 + m.ph)) ** 2;

  // ---------- Рисунок ----------
  const FILM = [0.02, 0.11, 0.16];
  // front = false — за рыбками и водорослями, true — перед ними
  Deep.draw = (g, t, front) => {
    const D = Deep.depth;
    if (!D) return;
    const F = floor();
    R.lit(0);
    if (front) {
      for (const b of Deep.bub) {
        R.color(0.6, 0.9, 1, 0.42, 1); R.ring(b.x, b.y, b.r, 0.34);
        R.color(1, 1, 1, 0.6, 1); R.disc(b.x - b.r * 0.35, b.y - b.r * 0.35, b.r * 0.32);
      }
      return;
    }
    for (const m of Deep.jelly) drawJelly(m);
    for (const f of Deep.fry) drawFry(f);
    drawCrab(Deep.crab, F - 13);
    // Лежащие осколки не шевелятся: их строим десять раз в секунду, чтобы они плавно таяли, и когда упал новый
    sunkTape ||= R.tape();
    const lying = Deep.sunk.reduce((n, q) => n + (q.lie ? 1 : 0), 0), late = Math.abs(t - sunkTape.t) > 0.1 || sunkTape.n !== lying || sunkTape.last !== Deep.sunk[0];
    if (late) { sunkTape.t = t; sunkTape.n = lying; sunkTape.last = Deep.sunk[0]; }
    R.play(sunkTape, late, () => { for (const q of Deep.sunk) if (q.lie) drawSunk(q, t); });
    for (const q of Deep.sunk) if (!q.lie) drawSunk(q, t);
    R.lit(0);
    for (const b of Deep.balls) {
      const k = Math.exp(-b.t * 0.7), a = clamp((6 - b.lie) / 1.5, 0, 1);
      if (b.lie) { R.color(0, 0.01, 0.02, 0.45 * a); R.soft(b.x + 3, b.y + 6, b.r * 2.2); }
      R.color(0.3, 0.75, 1, 0.5 * k * a, 1); R.soft(b.x, b.y, b.r * (3 + 3 * k));
      R.color(lerp(0.34, 0.95, k) * a, lerp(0.5, 1, k) * a, lerp(0.58, 1, k) * a, a); R.sphere(b.x, b.y, b.r);
    }
  };

  let sunkTape = null;
  function drawSunk(q, t) {
    const a = q.lie ? clamp((REST - q.lie) / 2, 0, 1) : 1, z = 1 - 0.3 * clamp((q.lie ? q.at : 0) / SAND[1], 0, 1);
    if (q.lie) { R.color(0, 0.01, 0.02, 0.4 * a); R.soft(q.x + 3, q.y + 4, q.r * 2); }
    AK.Draw.shard(q, q.x, q.y, q.a, z, a, t, q.lie ? 0 : 0.38, FILM); // в толще — под плёнкой воды
  }

  // Малёк: каплевидное тельце с полосой, хвост виляет; dir — куда смотрит. На развороте поворачивается к нам лицом
  function drawFry(f) {
    const s = 6.5 * f.s * AK.Pals.grow(AK.G), d = f.dir, tilt = clamp(f.vy / 160, -0.6, 0.6), w = Math.sin(time * (9 + Math.min(Math.hypot(f.vx, f.vy) / 14, 14)) + f.ph) * 0.32;
    const P = (u, v) => [f.x + u * s * d - v * s * tilt * d * 0.4, f.y + v * s + u * s * tilt];
    const [ax, ay] = P(1.15, 0), [bx, by] = P(0.15, -0.46), [cx, cy] = P(0.15, 0.46), [ex, ey] = P(-0.95, w * 0.35), [hx, hy] = P(-1.6, -0.48 + w), [ix, iy] = P(-1.6, 0.48 + w);
    R.color(1, 0.74, 0.22, 0.95); R.color2(0.75, 0.32, 0.1, 0.9);
    R.quadG(ax, ay, bx, by, ex, ey, ex, ey); R.quadG(ax, ay, cx, cy, ex, ey, ex, ey);
    R.color(1, 0.62, 0.2, 0.85); R.tri(ex, ey, hx, hy, ix, iy);
    const g = 1 - d * d;
    if (g > 0.05) { R.color(0.92, 0.55, 0.17, 0.95 * Math.min(1, g * 2)); R.disc(f.x, f.y, 0.46 * s * g); }
    const [mx, my] = P(0.3, -0.36), [nx, ny] = P(0.3, 0.36);
    R.color(0.85, 0.97, 1, 0.75); R.line(mx, my, nx, ny, 1.5 * f.s);
    const [ox, oy] = P(0.75, -0.08); R.color(0.02, 0.03, 0.06, 0.95);
    for (const w of g > 0.15 ? [-1, 1] : [0]) R.disc(ox + w * g * 0.26 * s, oy, 0.95 * f.s); // анфас видны оба глаза
  }

  const N = 11;
  function drawJelly(m) {
    const p = pulse(m), s = m.s, [r, gg, b] = m.hue, w = s * (1.12 - 0.3 * p), h = s * (0.86 + 0.26 * p), a = m.a;
    if (a <= 0) return;
    R.color(r, gg, b, 0.17 * a, 1); R.soft(m.x, m.y, s * 3.4);
    // щупальца тянутся за куполом
    for (let i = 0; i < 7; i++) {
      const u = (i - 3) / 3;
      let x0 = m.x + u * w * 0.8, y0 = m.y;
      for (let j = 1; j <= 7; j++) {
        const x1 = m.x + u * w * (0.8 - 0.05 * j) + Math.sin(time * 1.7 + m.ph - j * 0.62 + i * 0.5) * j * 0.9, y1 = m.y + j * s * (0.36 + 0.05 * (i % 2)) * (1 + 0.15 * p);
        R.color(r, gg, b, 0.36 * a * (1 - j / 8), 1); R.line(x0, y0, x1, y1, 1.5 - 0.13 * j);
        x0 = x1; y0 = y1;
      }
    }
    // купол: прозрачный, к краю ярче
    let px = m.x - w, py = m.y;
    for (let i = 1; i <= N; i++) {
      const q = Math.PI * (1 - i / N), x = m.x + Math.cos(q) * w, y = m.y - Math.sin(q) * h;
      R.color(r, gg, b, 0.42 * a, 1); R.color2(r * 0.6, gg * 0.6, b, 0.10 * a, 1);
      R.quadG(px, py, x, y, m.x, m.y - h * 0.2, m.x, m.y - h * 0.2);
      R.color(1, 0.92, 1, 0.42 * a, 1); R.line(px, py, x, y, 1.1);
      px = x; py = y;
    }
    for (let i = 0; i < 6; i++) { const u = (i + 0.5) / 6 * 2 - 1; R.color(r, gg, b, 0.5 * a, 1); R.disc(m.x + u * w * 0.86, m.y + 0.8, s * 0.15); }
    R.color(1, 0.85, 1, 0.34 * a, 1); R.ring(m.x - w * 0.24, m.y - h * 0.46, s * 0.2, 0.4); R.ring(m.x + w * 0.24, m.y - h * 0.46, s * 0.2, 0.4);
  }

  function drawCrab(c, y) {
    const run = c.wait <= 0, k = run ? time * c.v * 0.28 : 0, hop = run ? Math.abs(Math.sin(k)) * 1.2 : 0, X = c.x, Y = y - hop;
    R.color(0, 0.01, 0.02, 0.4); R.soft(X + 2, y + 7, 17);
    for (const d of [-1, 1]) {
      for (let i = 0; i < 3; i++) {
        const st = Math.sin(k + i * 2.1 + (d > 0 ? 1 : 0)) * (run ? 2.4 : 0.3), x1 = X + d * (11 + i * 1.6), y1 = Y - 2 + i * 1.3;
        R.color(0.72, 0.2, 0.1, 1); R.line(X + d * 6, Y + i * 1.3, x1, y1, 1.9); R.line(x1, y1, X + d * (14 + i * 1.2) + st, y + 6.5, 1.5);
      }
      // клешня: щёлкает, испугавшись — поднята
      const snip = 0.25 + 0.3 * Math.max(0, Math.sin(c.t * 5) * Math.sin(c.t * 0.9)), up = 5 + 6 * c.up, hx = X + d * 12.5, hy = Y - up;
      R.color(0.85, 0.27, 0.12, 1); R.line(X + d * 7, Y - 2, hx, hy + 2, 2.4); R.disc(hx, hy, 3.3);
      for (const q of [-1, 1]) { const an = -Math.PI / 2 + d * 0.25 + q * snip; R.line(hx, hy, hx + Math.cos(an) * 6.2, hy + Math.sin(an) * 6.2, 2.1); }
      R.color(0.85, 0.27, 0.12, 1); R.line(X + d * 2.6, Y - 4, X + d * 3.2, Y - 8.5, 1.2);
      R.color(1, 1, 1, 1); R.disc(X + d * 3.2, Y - 9, 1.9); R.color(0.02, 0.02, 0.05, 1); R.disc(X + d * 3.2 + (c.to > c.x ? 0.6 : -0.6), Y - 9, 0.95);
    }
    const B = [];
    for (let i = 0; i < 14; i++) { const q = i / 14 * TAU; B.push(X + Math.cos(q) * 9.4, Y + Math.sin(q) * (Math.sin(q) < 0 ? 5.6 : 4.2)); }
    R.color(0.62, 0.15, 0.08, 1); R.color2(1, 0.42, 0.18, 1); R.polyShade(B, X - 1.5, Y - 2, -0.45, -0.89, 0.35);
    R.color(1, 0.75, 0.5, 0.5); R.soft(X - 3, Y - 3, 4);
    R.color(FILM[0], FILM[1], FILM[2], 0.12); R.disc(X, Y, 9);
  }

  AK.Deep = Deep;
})(window.AK);
