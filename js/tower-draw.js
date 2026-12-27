'use strict';
// Как выглядит «Часовая башня» (правила — в tower.js): циферблат и шестерни на стене, цепи, на которых башня идёт ко дну,
// ключ на спине у каждой заводной игрушки, темнота на этаже удильщика и двенадцатый удар в конце.
// Как и везде в игре, ничего прямого: стрелки — изогнутые лепестки, цепи провисают, свет дрожит.
(function (AK) {
  const { U, R } = AK, Tower = AK.Tower;
  const { clamp, lerp, TAU } = U;
  const CX = 360, CY = 330, DIAL = 214, FLOOR = 860;
  const GOLD = [1, 0.76, 0.32], BRASS = [0.78, 0.55, 0.26];
  const xs = new Float32Array(64), ys = new Float32Array(64), as = new Float32Array(64), ws = new Float32Array(64);

  // Лепесток от (x, y) под углом a: длина l, ширина w, изгиб b — стрелки и ключи
  function petal(x, y, a, l, w, b, col, alpha, add) {
    const c = Math.cos(a), s = Math.sin(a), n = 12;
    for (let i = 0; i < n; i++) {
      const u = i / (n - 1), v = b * Math.sin(Math.PI * u);
      xs[i] = x + c * l * u - s * v; ys[i] = y + s * l * u + c * v;
      ws[i] = w * (0.35 + 1.5 * u * (1 - u) * (1.6 - u)) * (u > 0.96 ? 0.2 : 1); as[i] = alpha;
    }
    R.color(...col, 1, add); R.ribbon(xs, ys, ws, as, n);
  }
  // Кольцо из точек: мягкие бусины вместо делений
  function gear(x, y, r, n, a, col, alpha) {
    R.color(...col, 0.34 * alpha); R.ring(x, y, r, 0.16); R.ring(x, y, r * 0.34, 0.3);
    for (let i = 0; i < n; i++) {
      const w = a + (i / n) * TAU, c = Math.cos(w), s = Math.sin(w);
      R.color(...col, 0.36 * alpha); R.oval(x + c * r * 1.04, y + s * r * 1.04, c * r * 0.13, s * r * 0.13, -s * r * 0.09, c * r * 0.09);
    }
    for (let i = 0; i < 5; i++) petal(x, y, a + (i / 5) * TAU, r * 0.9, r * 0.13, r * 0.16, col, 0.4 * alpha, 0);
  }

  // Стена одного этажа, сдвинутая на oy: n — какой это этаж
  function wall(T, t, n, oy, gold) {
    if (Math.abs(oy) >= FLOOR) return;
    const y = CY + oy, sun = T.floors[n].rule === 'sun', dim = 1 - 0.85 * T.night, turn = T.away / 90 + (gold ? t * 0.9 : 0);
    const a = dim * (sun ? 0.75 : 1);
    R.color(0.05, 0.06, 0.13, 0.42 * a); R.disc(CX, y, DIAL + 34);
    R.color(GOLD[0], GOLD[1], GOLD[2], (0.05 + 0.22 * gold) * a, 1); R.soft(CX, y, DIAL * 1.5);
    gear(96, y + 330, 62, 14, turn + n, BRASS, a); gear(632, y + 338, 78, 18, -turn * 0.8 - n, BRASS, a); gear(640, y - 170, 46, 12, turn * 1.3, BRASS, a);
    R.color(...BRASS, 0.5 * a); R.ring(CX, y, DIAL + 30, 0.018); R.ring(CX, y, DIAL - 26, 0.014);
    // двенадцать часов: пробитые светятся
    for (let i = 0; i < 12; i++) {
      const w = (i / 12) * TAU - Math.PI / 2, x = CX + Math.cos(w) * DIAL, yy = y + Math.sin(w) * DIAL;
      const on = T.toll ? i < T.toll : i > 0 && i <= Math.round((T.clock / T.floors.length) * 12);
      R.color(0.03, 0.03, 0.07, 0.7 * a); R.disc(x, yy, i % 3 ? 9 : 13);
      R.color(...(on ? GOLD : BRASS), (on ? 0.95 : 0.5) * a, on ? 0.6 : 0); R.disc(x, yy, i % 3 ? 5 : 8);
      if (on) { R.color(...GOLD, 0.3 * a, 1); R.soft(x, yy, 30); }
    }
    // стрелки: часовая показывает этаж, минутная спешит, когда башня едет
    const h = (T.clock / T.floors.length) * TAU - Math.PI / 2, m = gold ? -Math.PI / 2 : h * 12 + 0.1 * Math.sin(t * 0.7) + turn;
    const k = 0.4 + 0.6 * gold;
    petal(CX, y, h, DIAL * 0.62, 13, 7, BRASS, k * a, 0); petal(CX, y, m, DIAL * 0.88, 8, -8, BRASS, 0.8 * k * a, 0);
    R.color(...BRASS, 0.8 * a); R.disc(CX, y, 13); R.color(0.1, 0.07, 0.04, 0.8 * a); R.disc(CX, y, 5);
    // карниз между этажами: лепная волна
    for (let j = 0; j < 2; j++) {
      for (let i = 0; i < 40; i++) { xs[i] = 8 + i * 18.05; ys[i] = oy + 66 - j * 11 + 5 * Math.sin(i * 0.8 + j * 1.5); ws[i] = 9 - 3 * j; as[i] = 0.5 * a; }
      R.color(...BRASS, 1); R.ribbon(xs, ys, ws, as, 40);
    }
  }
  // Цепи: звенья через одно развёрнуты, бегут, пока башня едет
  function chains(G, T, t) {
    const a = 1 - 0.8 * T.night, step = 26, run = T.away % (step * 2);
    for (const x0 of [26, 694]) for (let i = -2; i < 34; i++) {
      const y = i * step + run + 20, x = x0 + 4 * Math.sin(y * 0.011 + t * 0.6 + x0), side = i & 1;
      if (y < 60 || y > 900) continue;
      R.color(0.03, 0.03, 0.06, 0.5 * a); R.oval(x + 1.5, y + 2, side ? 3.4 : 7.6, 0, 0, 15);
      R.color(...BRASS, 0.6 * a); R.oval(x, y, side ? 2.8 : 6.8, 0, 0, 14);
      if (!side) { R.color(0.04, 0.05, 0.1, 0.9 * a); R.oval(x, y, 3.2, 0, 0, 9.5); }
      R.color(1, 0.9, 0.6, 0.35 * a, 1); R.oval(x - 2, y - 5, 1.6, 0, 0, 4.5);
    }
  }

  Tower.under = (G, t) => {
    const T = G.tower;
    if (!T) return;
    const gold = T.phase === 'bell' || T.phase === 'done' ? U.smooth(clamp(T.t / 0.8, 0, 1)) : 0;
    R.lit(0);
    chains(G, T, t);
    wall(T, t, T.n, T.off, gold);
    if (T.old) wall(T, t, T.n - 1, T.away, 0);
    if (gold) midnight(T, t, gold);
    if (T.phase !== 'sink') pips(T, gold);
    if (T.old && T.hung) for (const h of T.hung) AK.Ropes.draw(h, t, T.away); // верёвки ушедшего этажа едут вниз вместе с ним
    if (T.phase === 'play' || T.phase === 'sink' || T.phase === 'won') T.rule.under?.(T, t);
    if (T.phase === 'play') hint(G, T, t);
    key(T, t);
  };
  // Под осью стрелок — сколько раз игрушка уже подбита и сколько осталось
  function pips(T, gold) {
    const [n, all] = Tower.done(T.G), a = (1 - 0.85 * T.night) * (1 - gold);
    for (let i = 0; i < all; i++) {
      const x = CX + (i - (all - 1) / 2) * 28, y = CY + 58, on = i < n;
      R.color(0.03, 0.03, 0.07, 0.75 * a); R.disc(x, y, 11.5);
      R.color(...(on ? GOLD : BRASS), (on ? 1 : 0.6) * a, on ? 0.5 : 0); R.ring(x, y, 10, 0.2);
      if (on) { R.disc(x, y, 6.5); R.color(...GOLD, 0.35 * a, 1); R.soft(x, y, 24); }
    }
  }
  // Полночь: из-за циферблата расходится золотой свет, лепестками
  function midnight(T, t, gold) {
    const e = T.phase === 'done' ? 1 : clamp(1.15 - Math.abs(T.t / 4.4 - 0.55), 0, 1);
    for (let i = 0; i < 14; i++) {
      const w = (i / 14) * TAU + t * 0.12, r = 26;
      petal(CX + Math.cos(w) * r, CY + Math.sin(w) * r, w, 400 + 90 * Math.sin(t * 1.3 + i * 2.1), 38, 40 * Math.sin(t * 0.6 + i), [1, 0.66, 0.26], 0.11 * gold * e, 1);
    }
    R.color(1, 0.75, 0.4, 0.26 * gold * e, 1); R.soft(CX, CY, 330);
  }

  // Ключ на спине: крутится, пока завод не кончился
  const BACK = { serpent: [0, 0], angler: [0, -34], gorgon: [40, -34], phoenix: [0, -22] };
  function key(T, t) {
    const m = T.m, bs = m.bs, c = m.core, at = BACK[bs.kind || m.kind];
    if (!at || !bs.born || m.frozen && T.stone < 1.4 && Math.random() < 0.1) return;
    let x = c.x + at[0] * m.s * 1.15, y = c.y + at[1] * m.s * 1.15, a = Math.atan2(at[1], at[0]);
    if (m.kind === 'angler') { // сердце у него — фонарь на удочке, а ключ — на спине: середина тела
      let n = 0; x = y = 0;
      for (const k of m.parts) if (k.alive && k !== c) { x += k.x; y += k.y; n++; }
      x = x / n; y = y / n + at[1] * m.s;
    }
    if (m.kind === 'serpent') { const k = bs.segs.filter(q => q.alive)[2]; if (!k) return; x = k.x; y = k.y; a = k.ang - Math.PI / 2; }
    if (T.egg || c.show <= 0 || bs.dying) return;
    const spin = m.frozen ? 0.7 : t * 4.2, w = Math.cos(spin), l = 40, f = (1 - T.night) * clamp(c.show, 0, 1);
    if (f < 0.05) return;
    const cs = Math.cos(a), sn = Math.sin(a), hx = x + cs * l, hy = y + sn * l, e = 0.75 + 0.25 * Math.abs(w);
    petal(x, y, a, l, 8, 2, [0.85, 0.6, 0.28], f, 0.2);
    for (const sd of [-1, 1]) {
      const ox = hx + cs * 7 - sn * sd * 15 * w, oy = hy + sn * 7 + cs * sd * 15 * w, r = 14;
      R.color(0.12, 0.07, 0.03, 0.8 * f); R.oval(ox, oy, cs * (r + 1.5), sn * (r + 1.5), -sn * (r + 1.5) * Math.max(0.24, Math.abs(w)), cs * (r + 1.5) * Math.max(0.24, Math.abs(w)));
      R.color(1 * e, 0.76 * e, 0.34 * e, f); R.oval(ox, oy, cs * r, sn * r, -sn * r * Math.max(0.2, Math.abs(w)), cs * r * Math.max(0.2, Math.abs(w)));
      if (Math.abs(w) > 0.4) { R.color(0.1, 0.07, 0.05, 0.9 * f); R.oval(ox, oy, cs * r * 0.45, sn * r * 0.45, -sn * r * 0.45 * Math.abs(w), cs * r * 0.45 * Math.abs(w)); }
      R.color(1, 0.95, 0.75, 0.6 * f * Math.abs(w), 1); R.soft(ox - 3, oy - 3, 6);
    }
    R.color(0.9, 0.65, 0.3, f); R.disc(hx, hy, 7);
  }

  // Подсказка тому, кто застрял: где встать ракеткой — мягкий столб света от воды
  function hint(G, T, t) {
    const a = clamp((T.stuck - 22) / 2, 0, 1);
    if (a <= 0) return;
    for (const x of Tower.stand(G)) for (let i = 0; i < 4; i++) {
      const u = (t * 0.45 + i / 4) % 1, y = G.paddle.y + 16 - 120 * u;
      R.color(...GOLD, 0.6 * a * Math.sin(Math.PI * u), 1);
      AK.Rays.ripple(x, y, lerp(62, 20, u), lerp(13, 4, u), 2.2, t, i);
    }
  }

  // Дужки вокруг цели: четыре коротких дуги дышат и медленно плывут по кругу
  const ICE = [0.45, 0.95, 1];
  function arcs(k, t, c) {
    const w = (k.circle || (k.local ? Math.max(-k.local[0], 12) : 20)) + 9, h = (k.circle || (k.local ? Math.max(-k.local[1], 10) : 14)) + 9, p = 2.5 * Math.sin(t * 4), n = 9;
    for (let q = 0; q < 4; q++) {
      for (let i = 0; i < n; i++) {
        const u = i / (n - 1), a = q * Math.PI / 2 + Math.PI / 4 + (u - 0.5) * 0.85 + 0.12 * Math.sin(t * 1.3);
        xs[i] = k.x + Math.cos(a) * (w + p) * 1.12; ys[i] = k.y + Math.sin(a) * (h + p) * 1.12; ws[i] = 3.2 * Math.sin(Math.PI * (0.08 + 0.84 * u)); as[i] = 0.75 + 0.25 * Math.sin(t * 4);
      }
      R.color(...c, 1, 0.7); R.ribbon(xs, ys, ws, as, n);
    }
  }
  Tower.markers = (G, t) => {
    const T = G.tower;
    R.lit(0);
    if (T.night > 0.6) return;
    for (const k of Tower.want(G)) arcs(k, t, k.mini ? [1, 0.45, 0.6] : k.kind === 'switch' ? ICE : GOLD);
    const g = G.focus.gem;
    if (g && g.alive && T.phase === 'play') { R.color(0.6, 1, 0.95, 0.22 + 0.12 * Math.sin(t * 3), 1); R.soft(g.x, g.y, 42); }
  };

  // Поверх кирпичей: приманка светится, планеты тлеют, у жестяного корпуса — блик
  Tower.over = (G, t) => {
    const T = G.tower;
    if (!T) return;
    R.lit(0);
    for (const k of G.bricks) if (k.alive && k.pz?.treat && k.pz.fly) {
      const e = 0.8 + 0.2 * Math.sin(t * 9);
      R.color(1, 0.6, 0.2, 0.55 * e, 1); R.soft(k.x, k.y, 74); R.color(1, 0.9, 0.6, 0.6 * e, 1); R.soft(k.x, k.y, 26);
      if (k.pz.fly.t > 0.9) for (let i = 0; i < 3; i++) { const u = (t * 0.7 + i / 3) % 1; R.color(1, 0.75, 0.35, 0.6 * (1 - u), 1); AK.Rays.ripple(k.x, k.y, 24 + 60 * u, 24 + 60 * u, 2, t, i); }
    }
    if (T.phase === 'play') T.rule.over?.(T, t);
    dark(G, T, t);
  };

  // ---------- Темнота ----------
  // Сетка поверх поля: у каждой точки своя густота, у ламп, мяча и фонаря — проталины
  const GX = 25, GY = 34, STEP = 30, X0 = -24, Y0 = 40, XY = new Float32Array(GX * GY * 2), INK = new Float32Array(GX * GY * 4), Q = new Int32Array((GX - 1) * (GY - 1) * 4);
  for (let j = 0, q = 0; j < GY; j++) for (let i = 0; i < GX; i++) {
    const p = j * GX + i;
    XY[p * 2] = X0 + i * (768 / (GX - 1)); XY[p * 2 + 1] = Y0 + j * STEP;
    if (i < GX - 1 && j < GY - 1) { Q[q++] = p; Q[q++] = p + 1; Q[q++] = p + GX + 1; Q[q++] = p + GX; }
  }
  const holes = [];
  function dark(G, T, t) {
    const n = T.night;
    if (n < 0.01) return;
    holes.length = 0;
    const add = (x, y, r, k = 1) => holes.push(x, y, r, k);
    for (const b of G.balls) add(b.x, b.y, 150);
    add(G.paddle.x, G.paddle.y, 170, 0.9);
    for (const k of G.bricks) if (k.alive && k.pz?.hold && AK.Puzzle.flipped(G, k.pz.fires)) add(k.x, k.y, 150);
    for (const s of G.shots) add(s.x, s.y, 60, 0.8);
    const m = T.m, lamp = m.core; // фонарь удильщика
    if (lamp.alive) add(lamp.x, lamp.y, 120 + 8 * Math.sin(t * 5), 0.95);
    for (let p = 0; p < GX * GY; p++) {
      const x = XY[p * 2], y = XY[p * 2 + 1];
      let v = 1;
      for (let i = 0; i < holes.length; i += 4) {
        const dx = x - holes[i], dy = y - holes[i + 1], r = holes[i + 2], d = (dx * dx + dy * dy) / (r * r);
        if (d < 1) v *= 1 - holes[i + 3] * (1 - d) * (1 - d);
      }
      const e = clamp((y - 40) / 60, 0, 1) * clamp((980 - y) / 120, 0, 1); // к небу и воде тает
      INK[p * 4] = 0.004; INK[p * 4 + 1] = 0.008; INK[p * 4 + 2] = 0.03; INK[p * 4 + 3] = 0.965 * n * v * e;
    }
    R.mesh(XY, INK, Q, Q.length);
  }

  // Свет для глобального освещения
  Tower.gi = (G, t) => {
    const T = G.tower;
    if (!T) return;
    for (const k of G.bricks) if (k.alive && k.pz?.treat && k.pz.fly) { R.color(5, 2.6, 0.8, 1); R.disc(k.x, k.y, 11); }
    if (T.phase === 'bell' || T.phase === 'done') { const e = 3 * U.smooth(clamp(T.t / 0.8, 0, 1)); R.color(e, 0.74 * e, 0.34 * e, 1); R.disc(CX, CY, 40); }
    T.rule.gi?.(T, t);
  };
})(window.AK);
