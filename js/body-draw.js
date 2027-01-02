'use strict';
// Кто живёт в теле живого корабля и что в нём движется. Правила — body.js, стены частей тела — flesh-gl.js (корпус), органы — flesh-draw.js.
//   Глисты — по стенам ползают белые слепые черви: длинные плоские из члеников, тонкие круглые и клубки мелких. Вылезают из дырки в складке, ползут,
//   уходят в другую; от мяча шарахаются. Ни на что не влияют — просто противно;
//   личинки, которые лечат раны; пылинки в потоке воздуха; свежие заплатки на ранах.
(function (AK) {
  const { R, U } = AK, { clamp, TAU } = U, M = AK.FleshGL.M, K = AK.FleshDraw.kit, { on, flat, off, own } = K;
  const D = AK.BodyDraw = {}, rand = (a, b) => a + (b - a) * Math.random();

  // ---------- Корпусу: где какая часть и что со стенками ----------
  const zones = new Float32Array(14), cramp = new Float32Array(4);
  D.zones = o => { zones.fill(0); for (let i = 0; i < 7; i++) zones[i * 2] = -1e7; (o?.zones || []).slice(0, 7).forEach((z, i, all) => { zones[i * 2] = i < all.length - 1 ? z.top : -1e7; zones[i * 2 + 1] = z.kind; }); return zones; };
  D.cramp = o => { cramp.fill(0); cramp[3] = 0.55; if (o) { const c = o.cramp; cramp[0] = c.y; cramp[1] = o.side * AK.Body.REACH * c.amp; cramp[2] = c.tense; cramp[3] = 0.30 + 0.75 * o.sigh; } return cramp; };

  // ---------- Глисты ----------
  const KINDS = { // звеньев, длина звена, полутолщина, скорость px/с, кольцо (минус — плоский), сколько их, размах и длина извива
    tape: { n: 34, gap: 7.2, w: 6.4, v: 17, ring: -10.5, many: 4, sway: 1.05, wave: 86, col: [1.0, 0.97, 0.88] }, round: { n: 22, gap: 5.4, w: 4.0, v: 28, ring: 3.6, many: 6, sway: 1.15, wave: 58, col: [1.0, 0.93, 0.87] }, pin: { n: 10, gap: 3.6, w: 1.9, v: 30, ring: 2.6, many: 12, sway: 1.0, wave: 26, col: [1.0, 0.98, 0.93] },
  };
  let list = [], ship = null, clock = 0; const pts = new Float32Array(120);
  const born = (k, g, m, start) => { const q = KINDS[k], x = rand(g.L + 20, g.R - 20), y = Math.min((start ? rand(g.T, 760) : rand(g.T - 120, 620)) - m.scroll, m.bow - rand(130, 300)), a = rand(0, TAU); return { k, q, x, y, a, hx: x, hy: y, ex: 0, ey: 0, t: rand(0, 9), s: Math.random(), shown: start ? q.n : 0, mode: start ? 'crawl' : 'out', life: rand(9, 24), wait: 0, scare: 0, gone: 0, path: start ? trail(q, x, y, a) : Array.from({ length: q.n }, () => [x, y]) }; };
  const trail = (q, x, y, a) => { const p = [[x, y]]; for (let i = 1, bend = rand(-0.5, 0.5); i < q.n; i++) { const c = a + bend * i * 0.1 + q.sway * Math.sin(-i * q.gap / q.wave * TAU); p.push([p[i - 1][0] - Math.cos(c) * q.gap, p[i - 1][1] - Math.sin(c) * q.gap]); } return p; }; // уже прополз: след извилистый
  function squirm(g, m, dt) {
    if (ship !== m || !list.length) { ship = m; list = Object.keys(KINDS).flatMap(k => Array.from({ length: KINDS[k].many }, () => born(k, g, m, true))); const pins = list.filter(w => w.k === 'pin'); pins.forEach((w, i) => { const c = pins[i - i % 4]; if (w !== c) { const dx = c.x + rand(-26, 26) - w.x, dy = c.y + rand(-22, 22) - w.y; w.x += dx; w.y += dy; for (const p of w.path) { p[0] += dx; p[1] += dy; } } }); }
    for (const [i, w] of list.entries()) {
      const q = w.q, sy = m.scroll; w.t += dt; w.life -= dt; if (w.wait > 0) { w.wait -= dt; continue; }
      if (w.y + sy > m.bow + sy - 46 || w.y + sy > 930 || (w.y + sy < m.hullTop + sy + 40 && w.mode === 'crawl') || (w.mode !== 'crawl' && w.hy + sy > m.bow + sy - 40)) { list[i] = born(w.k, g, m, false); list[i].wait = rand(0.5, 5); if (list[i].y < m.hullTop + 220) list[i].wait = 2; continue; } // ушёл под воду или к глазу
      if (w.mode === 'in') { w.shown -= q.v * 1.5 / q.gap * dt; if (w.shown <= 0) { list[i] = born(w.k, g, m, false); list[i].wait = rand(1, 7); } continue; } // хвост втягивается в дырку
      if (w.mode === 'out') { w.shown = Math.min(q.n, w.shown + q.v / q.gap * dt); if (w.shown >= q.n) w.mode = 'crawl'; }
      w.scare = Math.max(0, w.scare - dt * 0.9); let want = w.a + (1.5 * Math.sin(w.t * (0.5 + 0.5 * w.s) + w.s * 30) + 1.1 * Math.sin(w.t * 1.37 + w.s * 11)) * dt;
      for (const b of g.balls) if (!b.stuck) { const dx = w.x - b.x, dy = w.y + sy - b.y, d = Math.hypot(dx, dy); if (d < 105) { w.scare = 1; want = Math.atan2(dy, dx) + 0.5 * Math.sin(w.t * 9); } }
      if (w.y > m.bow - 110) want = -Math.PI / 2 + 0.7 * Math.sin(w.t); // край корпуса: обратно вверх
      if (w.x < g.L + 26 || w.x > g.R - 26) want = w.x < 360 ? 0.6 * Math.sin(w.t) : Math.PI + 0.6 * Math.sin(w.t); const da = Math.atan2(Math.sin(want - w.a), Math.cos(want - w.a)), T = (1.1 + 4 * w.scare) * dt + Math.abs(want - w.a) * 0.9; w.a += clamp(da, -T, T);
      const v = q.v * (0.55 + 0.45 * Math.sin(w.t * 4.2 + w.s * 9)) * (1 + 3.2 * w.scare); w.gone += v * dt; const c = w.a + q.sway * (1 - 0.5 * w.scare) * Math.sin(w.gone / q.wave * TAU); w.x += Math.cos(c) * v * dt; w.y += Math.sin(c) * v * dt; w.path[0] = [w.x, w.y];
      for (let j = 1; j < q.n; j++) { const p = w.path[j], o = w.path[j - 1], gap = q.gap * (1 + 0.20 * Math.sin(w.t * 4.2 - j * 0.7 + w.s * 9)), dx = p[0] - o[0], dy = p[1] - o[1], d = Math.hypot(dx, dy) || 1e-3; if (d > gap) { p[0] = o[0] + dx / d * gap; p[1] = o[1] + dy / d * gap; } }
      if (w.life < 0 && w.mode === 'crawl') { w.mode = 'in'; w.hx = w.x; w.hy = w.y; }
    }
  }
  // Тело по точкам: fat(u) — полнота вдоль, off — сдвиг тени
  function body(w, q, sy, from, to, mat) {
    let n = 0; const s = q.w; for (let j = from; j < to; j++) { const p = w.path[j], u = j / (q.n - 1), e = q.ring < 0 ? Math.min(1, 0.28 + 2.4 * u) * (u > 0.94 ? (1 - u) / 0.06 * 0.6 + 0.4 : 1) : Math.sin(Math.PI * (0.06 + 0.90 * u)) ** 0.45, sq = 1 - 0.20 * Math.sin(w.t * 4.2 - j * 0.7 + w.s * 9), c = Math.sin(w.t * 3.1 - j * 0.9 + w.s * 20) * 0.22 * s, o = w.path[Math.min(q.n - 1, j + 1)], a = Math.atan2(o[1] - p[1], o[0] - p[0]); pts[n * 3] = p[0] - Math.sin(a) * c; pts[n * 3 + 1] = p[1] + sy + Math.cos(a) * c; pts[n * 3 + 2] = Math.max(0.35, s * e * sq); n++; }
    if (n > 1) R.meatStrip(mat, pts, n, 0, q.ring, true); return n;
  }
  D.under = (g, t) => {
    const m = g.mine; if (!AK.Fleet.KINDS[m.name].live || !R.fleshReady) return; const dt = clamp(t - clock, 0, 0.05); clock = t; if (dt > 0) squirm(g, m, dt); const sy = m.scroll;
    for (const w of list) {
      if (w.wait > 0) continue; const q = w.q, a = Math.max(0, Math.floor(w.mode === 'out' ? 0 : q.n - w.shown)), b = w.mode === 'out' ? Math.ceil(w.shown) : q.n, from = w.mode === 'in' ? a : 0; if (b - from < 2) continue;
      if (w.mode !== 'crawl') { flat(); R.color(0.014, 0.002, 0.006, 0.95); R.soft(w.hx, w.hy + sy, q.w * 2.4); R.oval(w.hx, w.hy + sy, q.w * 1.5, 0, 0, q.w * 1.15); }
      flat(); for (let j = from; j < b; j += q.w > 3 ? 2 : 3) { const p = w.path[j]; R.color(0.008, 0.001, 0.005, 0.30); R.soft(p[0] + q.w * 0.7, p[1] + sy + q.w * 1.1, q.w * 2.1); } // тень на стене
      on(); const z = 1 - 0.42 * K.calm; R.tint(q.col[0] * z, q.col[1] * z, q.col[2] * z, 0.24 * z * z); body(w, q, sy, from, b, M.WORM); // в бою у глаза прожекторы ярче — черви не должны выгорать
    }
    // личинки — той же породы, только жирные; ползут поверх стены, но под органами их не видно — поэтому рисуем в over
    off();
  };

  // ---------- Личинки, заплатки, пылинки ----------
  function larva(l, sy, t) {
    const s = l.s, n = l.path.length, sink = l.sink, knit = l.mode === 'knit'; if (sink >= 1) return; flat(); for (let i = 0; i < n; i += 2) { const p = l.path[i]; R.color(0.008, 0.001, 0.005, 0.34 * (1 - sink)); R.soft(p[0] + 4 * s, p[1] + sy + 6 * s, 11 * s); }
    if (knit) { R.color(1, 0.86, 0.45, 0.16 + 0.10 * Math.sin(t * 9), 1); R.soft(l.x, l.y + sy, 26 * s); }
    const from = Math.floor(sink * n); let k = 0; for (let i = from; i < n; i++) { const p = l.path[i], q = l.path[Math.max(0, i - 1)], r = l.path[Math.min(n - 1, i + 1)], a = Math.atan2(r[1] - q[1], r[0] - q[0]), u = i / (n - 1), fat = (0.42 + 0.72 * Math.min(1, u * 1.9)) * Math.min(1, (1.06 - u) * 4.5) ** 0.5 * (1 + 0.15 * Math.sin(l.t * 7.5 - i * 0.9 + l.n * 9)), c = 2.6 * s * Math.sin(l.t * 3.4 - u * 4.6 + l.n * 9) * (0.3 + u); pts[k * 3] = p[0] - Math.sin(a) * c; pts[k * 3 + 1] = p[1] + sy + Math.cos(a) * c; pts[k * 3 + 2] = Math.max(0.4, 7.4 * s * fat); k++; }
    on(); if (k > 1) { R.tint(0.98, 0.86, 0.62, 0.07); R.meatStrip(M.WORM, pts, k, 0, 6.2 * s, true); }
    if (sink <= 0) { const hx = l.x + Math.cos(l.a) * 3.2 * s, hy = l.y + sy + Math.sin(l.a) * 3.2 * s, open = knit ? 0.6 + 0.4 * Math.sin(t * 16) : 0.35; flat(); R.color(0.16, 0.02, 0.03, 1); R.oval(hx, hy, 2.6 * s, 0, 0, 2.6 * s * open); on(); // рот без глаз
      if (knit && l.goal) for (let i = 0; i < 4; i++) { const a = i * 1.57 + l.age, r = (10 + 5 * Math.sin(t * 7 + i * 2)) * s; K.strand(hx, hy, hx + r * Math.cos(a), hy + r * Math.sin(a), 0.8, { c: [1, 0.96, 0.84], thin: 0.2, seed: i * 0.2 }); } }
  }
  D.over = (g, t) => {
    const m = g.mine, o = m.body; if (!o) return; const sy = m.scroll;
    for (const k of g.bricks) if (k.healed > 0 && k.alive) { flat(); R.color(1, 0.88, 0.5, 0.22 * k.healed, 1); R.soft(k.x, k.y, k.rad * 1.1); on(); for (let i = 0; i < 5; i++) { const a = own(i, k.phase * 99 | 0) * TAU, b = a + Math.PI + 0.8 * (own(i, 5) - 0.5), r = k.rad * 0.5; K.strand(k.x + r * Math.cos(a), k.y + r * Math.sin(a), k.x + r * Math.cos(b), k.y + r * Math.sin(b), 1.1, { c: [1, 0.96, 0.84], a: k.healed, thin: 0.2, seed: i * 0.2 }); } }
    for (const l of o.larvae) larva(l, sy, t);
    if (o.motes.length) { flat(); const a = o.sigh; for (const s of o.motes) { const v = Math.hypot(s.vx, s.vy), ux = v > 1 ? s.vx / v : 1, uy = v > 1 ? s.vy / v : 0, l = 1.5 + Math.min(15, v * 0.085), e = Math.min(1, s.t * 1.5) * a * (0.35 + 0.65 * s.p); R.color(0.30, 0.72, 1, 0.30 * e, 1); R.oval(s.x - ux * l * 0.5, s.y - uy * l * 0.5, ux * l, uy * l, -uy * 1.7, ux * 1.7); R.color(0.75, 0.95, 1, 0.75 * e, 1); R.disc(s.x, s.y, 0.9 + 0.7 * s.p); } }
  };
  D.gi = g => { const o = g.mine.body; if (!o) return; for (const l of o.larvae) if (l.mode === 'knit') { R.color(0.5, 0.36, 0.14, 1); R.disc(l.x, l.y + g.mine.scroll, 7 * l.s); } };
  D.test = { get worms() { return list; } };
})(window.AK);
