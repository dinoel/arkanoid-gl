'use strict';
// События моря (events.js): как они выглядят. Слои: under — за кирпичами (кит, струи дождя), over — перед ними (фонтан,
// молния, сундук, пузыри), gi — свет от них.
(function (AK) {
  const { U, R, Water: Wt, Events } = AK;
  const { TAU, clamp, lerp } = U;
  const T = 72, L = 16, RX = 704;
  const { at, disc, soft, line, pts, oval, shade, quadG, X, Y } = AK.Ufo.pen;
  const surf = x => (Wt.on ? Wt.shoreAt(x) : 900);
  let gold = null; // самородки в пузырях и в сундуке
  const nuggets = () => gold || (gold = Array.from({ length: 9 }, () => ({})));

  // ---------- Пузыри ----------
  const shell = { x: 0, y: 0, r: 0, ph: 0, wob: 0, pop: 0, t: 0 };
  function bubbles(e, t) {
    for (let i = 0; i < e.list.length; i++) {
      const q = e.list[i];
      if (q.t <= 0 || !q.r) continue;
      const k = q.r / 30, sway = Math.sin(t * 2 + q.ph);
      if (!q.pop) {
        if (q.what === 'gold') { const g = nuggets(); for (let j = 0; j < 3; j++) AK.Draw.gold(g[(i + j) % 9], q.x + (j - 1) * 10 * k, q.y + (j === 1 ? -6 : 5) * k + sway, t * 0.7 + j * 2, k, t, 0.5, 8.5); }
        else if (q.what === 'bonus') AK.Draw.pill('multi', q.x, q.y + sway, 0.62 * k);
        else mine(q, t, k);
      }
      R.lit(0);
      Object.assign(shell, { x: q.x, y: q.y, r: q.r, ph: q.ph, wob: q.t < 0.6 ? 1 - q.t / 0.6 : 0, pop: q.pop });
      if (q.pop < 0.25) AK.Pals.bubble(shell, t);
    }
  }
  // Морская мина: шипы, тёмный шар и красный глазок, который моргает
  function mine(q, t, k) {
    const on = 0.5 + 0.5 * Math.sin(t * 9 + q.ph), a = 0.3 * Math.sin(t * 1.4 + q.ph);
    at(q.x, q.y, a, k);
    R.lit(0);
    R.color(1, 0.14, 0.06, 0.3 + 0.35 * on, 1); soft(0, 0, 38);
    R.color(0.55, 0.5, 0.58, 1);
    for (let i = 0; i < 8; i++) { const h = (i / 8) * TAU; line(Math.cos(h) * 10, Math.sin(h) * 10, Math.cos(h) * 18, Math.sin(h) * 18, 3.4); }
    R.color(0.95, 0.75, 0.75, 1);
    for (let i = 0; i < 8; i++) { const h = (i / 8) * TAU; disc(Math.cos(h) * 18, Math.sin(h) * 18, 2.5); }
    R.lit(R.gi ? 0.4 : 0);
    R.color(0.24, 0.12, 0.17, 1); R.color2(0.6, 0.5, 0.6, 1); shade(oval(0, 0, 13.5, 13.5, 0, TAU, 20), -3, -4, 0.7);
    R.lit(0);
    R.color(0.05, 0.02, 0.03, 1); disc(0, 0, 5.4);
    R.color(1, 0.15 + 0.35 * on, 0.08, 0.5 + 0.5 * on); disc(0, 0, 3.8);
    R.color(1, 1, 1, 0.55); disc(-5, -6.5, 2.2);
  }

  // ---------- Шквал ----------
  const hash = n => { const s = Math.sin(n * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); };
  function rain(e, t) {
    const n = 46;
    R.lit(0);
    for (let i = 0; i < n; i++) {
      const v = 900 + 500 * hash(i), len = 26 + 22 * hash(i + 60), H = 1000, y = T + ((hash(i + 9) * H + t * v) % H), x = L + ((hash(i + 30) * 900 - (y - T) * 0.16 + 900) % (RX - L));
      const a = 0.16 * e.k;
      R.color(0.6, 0.78, 1, 0, 1); R.color2(0.6, 0.78, 1, a, 1);
      R.quadG(x + len * 0.16 - 0.7, y - len, x + len * 0.16 + 0.7, y - len, x + 0.9, y, x - 0.9, y);
    }
  }
  // Куда ударит: столб света набирает силу, на воде сходится кольцо
  function warning(s, t) {
    const k = clamp(s.t / (s.help ? 0.7 : 0.95), 0, 1), y = s.help ? s.k.y : surf(s.x), w = lerp(26, 7, k), f = 0.75 + 0.25 * Math.sin(t * (30 + 40 * k));
    const Rays = AK.Rays, C = [0.55, 0.8, 1];
    Rays.haze(s.x, T, s.x, y, t, { col: C, w: w * 1.3, k: (0.35 + 0.9 * k * k) * f, amp: 5, seed: s.x });
    // пробные разряды тянутся вниз из тучи: чем ближе удар, тем ниже и чаще
    const n = Math.floor(t * 16), reach = lerp(0.25, 1, k);
    for (let j = 0; j < 2; j++) if (hash(n * 3 + j + s.x) < 0.45 + 0.5 * k) {
      let px = s.x + 8 * (hash(n + j * 7) - 0.5), py = T;
      const m = 14, y2 = T + (y - T) * reach * (0.6 + 0.4 * hash(n + j * 11));
      for (let i = 1; i <= m; i++) {
        const u = i / m, x = s.x + (hash(n * 5 + i * 3 + j * 31) - 0.5) * (16 + 14 * (1 - k)), v = lerp(T, y2, u), q = (0.25 + 0.75 * k) * (1 - 0.75 * u);
        R.color(0.55, 0.8, 1, 0.28 * q, 1); R.line(px, py, x, v, 7); R.color(0.88, 0.96, 1, 0.9 * q, 1); R.line(px, py, x, v, 1.3 + 0.8 * k);
        px = x; py = v;
      }
    }
    for (let i = 0; i < 2; i++) { const u = (t * 1.4 + i / 2) % 1; R.color(0.75, 0.92, 1, 0.8 * k * Math.sin(u * Math.PI), 1); Rays.ripple(s.x, y - 4, lerp(66, 16, u), lerp(17, 5, u), 2, t, i); }
    R.color(0.7, 0.9, 1, 0.9 * f, 1); R.ring(s.x, y - 3, lerp(66, 22, k), 0.1);
    R.color(0.6, 0.85, 1, 0.35 * k * f, 1); R.soft(s.x, y, 60);
  }

  // ---------- Сундук ----------
  const WOOD0 = [0.27, 0.13, 0.055], WOOD1 = [0.62, 0.34, 0.15], BRASS0 = [0.5, 0.31, 0.07], BRASS1 = [1, 0.8, 0.34];
  function plank(u, v, w, h, k = 1) { R.color(WOOD1[0] * k, WOOD1[1] * k, WOOD1[2] * k, 1); R.color2(WOOD0[0] * k, WOOD0[1] * k, WOOD0[2] * k, 1); quadG(u, v, u + w, v, u + w, v + h, u, v + h); }
  function band(u, v, w, h) { R.color(...BRASS1, 1); R.color2(...BRASS0, 1); quadG(u, v, u + w, v, u + w, v + h, u, v + h); R.color(1, 0.95, 0.75, 0.55); line(u + 0.6, v, u + 0.6, v + h, 1); }
  function chest(e, t) {
    const x0 = e.x0, y0 = T, dx = e.x - x0, dy = e.y - 42 - y0, d = Math.hypot(dx, dy), n = Math.max(1, Math.round(d / 13)), hot = 0.5 + 0.5 * Math.sin(t * 5);
    R.lit(0);
    if (!R.gi) { R.color(0, 0, 0, 0.3); R.soft(e.x + 14, e.y + 22, 62); }
    // цепь: звенья через одно — плашмя и ребром
    for (let i = 0; i < n; i++) {
      const u = (i + 0.5) / n, x = x0 + dx * u, y = y0 + dy * u;
      if (i % 2) { R.color(0.2, 0.22, 0.28, 1); R.ring(x, y, 6.4, 0.42); R.color(0.68, 0.73, 0.84, 1); R.ring(x - 0.6, y - 0.8, 6, 0.24); }
      else { R.color(0.2, 0.22, 0.28, 1); R.line(x, y - 9, x, y + 9, 4.6); R.color(0.72, 0.77, 0.88, 1); R.line(x - 0.7, y - 8, x - 0.7, y + 8, 1.7); }
    }
    at(e.x, e.y, e.a + 0.05 * e.jolt * Math.sin(t * 40), 1.3);
    R.color(1, 0.72, 0.25, (0.12 + 0.3 * e.open) * (0.85 + 0.15 * hot), 1); soft(0, 0, 86);
    const lift = 20 * e.open;
    // крышка сзади, золото и свет в щели, перёд
    R.lit(R.gi ? 0.4 : 0);
    if (e.open > 0.02) {
      R.lit(0);
      R.color(0.05, 0.025, 0.01, 1); R.poly(pts([-35, -8, 35, -8, 33, -10 - lift, -33, -10 - lift]));
      R.color(1, 0.75, 0.28, 0.95, 1); R.color2(1, 0.55, 0.12, 0, 1); quadG(-33, -7, 33, -7, 46, -34 - lift * 1.6, -46, -34 - lift * 1.6);
      const g = nuggets(); for (let i = 0; i < 6; i++) { const u = (i - 2.5) * 10.5; AK.Draw.gold(g[i], X(u, -9 - 5 * e.open - (i % 2) * 4), Y(u, -9 - 5 * e.open - (i % 2) * 4), i * 1.9, 0.95, t, 0.7, 8.5); }
      R.lit(R.gi ? 0.4 : 0);
    }
    const lid = v => pts(v.map((c, i) => (i % 2 ? c - lift : c)));
    R.color(...WOOD0, 1); R.color2(WOOD1[0] * 1.15, WOOD1[1] * 1.15, WOOD1[2] * 1.15, 1);
    shade(lid([-37, -8, -37, -17, -31, -27, -20, -32, 20, -32, 31, -27, 37, -17, 37, -8]), -6, -20 - lift, 0.35);
    R.color(0.1, 0.045, 0.02, 0.6); line(-35, -17 - lift, 35, -17 - lift, 1.4); line(-29, -25 - lift, 29, -25 - lift, 1.2);
    for (const u of [-27, 20]) { R.color(...BRASS1, 1); R.color2(...BRASS0, 1); quadG(u, -31 - lift, u + 7, -31 - lift, u + 7, -8 - lift, u, -8 - lift); }
    band(-37, -11 - lift, 74, 4);
    // корпус
    plank(-36, -7, 72, 11); plank(-35, 4, 70, 11, 0.92); plank(-34, 15, 68, 11, 0.84);
    R.color(0.1, 0.045, 0.02, 0.7); line(-35, 4, 35, 4, 1.4); line(-34, 15, 34, 15, 1.4);
    band(-37, -8, 74, 4.5); band(-28, -7, 7.5, 33); band(20.5, -7, 7.5, 33); band(-35, 23, 70, 4.5);
    for (const u of [-24.2, 24.2]) for (const v of [2, 11, 19]) { R.color(0.35, 0.2, 0.04, 1); disc(u, v + 0.6, 2.2); R.color(1, 0.93, 0.65, 1); disc(u - 0.4, v - 0.3, 1.3); }
    // замок
    R.color(...BRASS0, 1); R.color2(...BRASS1, 1); shade(pts([-9, -10, 9, -10, 9, 6, 0, 12, -9, 6]), -1, -3, 0.5);
    R.lit(0);
    R.color(0.06, 0.03, 0.01, 1); disc(0, -2, 2.9); R.poly(pts([-1.4, -1, 1.4, -1, 2.3, 6, -2.3, 6]));
    if (e.jolt > 0.02) { R.color(1, 0.95, 0.8, 0.45 * e.jolt * e.jolt, 1); soft(0, -4, 60); }
  }

  // ---------- Кит ----------
  // Плывёт у самой поверхности: спина горбом над водой, брюхо в ней, хвост поднят. Контур — в px, нос вправо; между
  // точками — плавная кривая. u — вдоль тела, верх и низ — v над серединой и под ней
  const SPINE = [[158, -4, 8], [150, -28, 34], [126, -48, 50], [82, -62, 58], [28, -66, 57], [-30, -58, 47], [-86, -42, 31], [-136, -24, 16], [-178, -11, 5], [-206, -5, 3]];
  const curve = (k => {
    const out = [], n = SPINE.length, p = i => SPINE[clamp(i, 0, n - 1)];
    for (let i = 0; i + 1 < n; i++) for (let j = 0; j < k; j++) {
      const f = j / k, [a, b, c, d] = [p(i - 1), p(i), p(i + 1), p(i + 2)];
      out.push(b.map((_, q) => 0.5 * (2 * b[q] + (c[q] - a[q]) * f + (2 * a[q] - 5 * b[q] + 4 * c[q] - d[q]) * f * f + (3 * b[q] - a[q] - 3 * c[q] + d[q]) * f * f * f)));
    }
    return [...out, SPINE[n - 1]];
  })(4);
  // Цвет по высоте на боку: спина, бок, граница с брюхом, низ (он глубже в воде и синее)
  const COAT = [[-1, 0.5, 0.78, 0.95], [-0.8, 0.27, 0.52, 0.75], [-0.1, 0.09, 0.25, 0.44], [0.22, 0.08, 0.21, 0.37], [0.3, 0.42, 0.62, 0.72], [0.75, 0.26, 0.47, 0.6], [1, 0.1, 0.3, 0.44]];
  function whale(e, t) {
    if (e.x < -330 || e.x > 1050) return;
    const dir = e.dir, K = 0.68, Z = 0.64, swim = Math.sin(t * 2.4), x0 = e.x - dir * 62 * K, y0 = surf(clamp(e.x, L, RX)) + 18 + 4 * Math.sin(t * 1.3 + e.seed) - 4 * e.h; // Z — мелочи: глаз, пятна, толщина линий
    // точка тела: хвост загнут вверх и ходит вверх-вниз
    const P = (u, v) => { const w = u < -40 ? (u + 40) / 166 : 0; return [x0 + dir * u * K, y0 + (v - 40 * w * w + 13 * swim * w * w) * K]; };
    const at2 = (p, h) => P(p[0], h < 0 ? -h * p[1] : h * p[2]);
    R.lit(0);
    R.color(0.2, 0.55, 0.9, 0.1, 1); R.soft(x0, y0 - 8, 150);
    // лопасти хвоста
    const [c0, c1] = P(-204, -1), flap = 1 - 0.35 * swim;
    for (const s of [-1, 1]) {
      const q = v => { const o = []; for (let i = 0; i < v.length; i += 2) o.push(c0 + s * v[i] * K, c1 + v[i + 1] * K * flap); return o; };
      R.color(0.1, 0.27, 0.45, 1); R.color2(0.26, 0.5, 0.72, 1); R.polyShade(q([-3, 9, 10, -14, 31, -33, 62, -40, 53, -19, 30, 0, 9, 7]), c0 + s * 24 * K, c1 - 14 * K * flap, 0, -1, 0.5);
      const r = q([3, 0, 10, -14, 31, -33, 62, -40]);
      R.color(0.65, 0.9, 1, 0.7, 1); for (let i = 0; i + 3 < r.length; i += 2) R.line(r[i], r[i + 1], r[i + 2], r[i + 3], 1.4);
    }
    for (let j = 0; j + 1 < COAT.length; j++) {
      const [h0, r0, g0, b0] = COAT[j], [h1, r1, g1, b1] = COAT[j + 1];
      R.color(r0, g0, b0, 1); R.color2(r1, g1, b1, 1);
      for (let i = 0; i + 1 < curve.length; i++) R.quadG(...at2(curve[i], h0), ...at2(curve[i + 1], h0), ...at2(curve[i + 1], h1), ...at2(curve[i], h1));
    }
    R.color(0.75, 0.95, 1, 0.8, 1);
    for (let i = 1; i + 1 < curve.length; i++) R.line(...at2(curve[i], -1), ...at2(curve[i + 1], -1), 1.6);
    // складки на горле, улыбка, плавник, глаз, пятнышки
    const arc = (u0, h0, u1, h1, sag, w) => { let p = P(u0, h0); for (let i = 1; i <= 10; i++) { const f = i / 10, q = P(lerp(u0, u1, f), lerp(h0, h1, f) + sag * Math.sin(f * Math.PI)); R.line(...p, ...q, w * Z); p = q; } };
    R.color(0.07, 0.24, 0.38, 0.6); for (let j = 0; j < 5; j++) arc(138 - j * 5, 25 + j * 6, 20 + j * 9, 27 + j * 6, 5, 1.5);
    R.color(0.02, 0.07, 0.14, 0.9); arc(157, 6, 76, 9, 12, 2.6);
    const f = 0.4 * Math.sin(t * 1.9), fin = [48, 22, 14, 30, -22, 62 + 16 * f, -40, 88 + 22 * f, -8, 80 + 20 * f, 30, 50 + 8 * f], fw = []; for (let i = 0; i < fin.length; i += 2) fw.push(...P(fin[i], fin[i + 1]));
    R.color(0.16, 0.37, 0.56, 1); R.color2(0.07, 0.2, 0.36, 1); R.polyShade(fw, ...P(6, 52), 0, -1, 0.5);
    const [ex, ey] = P(92, -4);
    R.color(0.03, 0.09, 0.17, 0.8); R.disc(ex, ey, 9.5 * Z); R.color(0.93, 0.98, 1, 1); R.disc(ex, ey, 7.4 * Z);
    R.color(0.02, 0.05, 0.1, 1); R.disc(ex + dir * 1.4 * Z, ey - 1.6 * Z * e.h, 5.2 * Z); R.color(1, 1, 1, 1); R.disc(ex + (dir * 0.4 - 1.6) * Z, ey - 3 * Z, 1.9 * Z);
    R.color(0.07, 0.2, 0.36, 1); { const [a0, a1] = P(82, -13 - 3 * e.h), [b0, b1] = P(103, -14 - 3 * e.h); R.line(a0, a1, b0, b1, 4 * Z); }
    for (const [u, v, r] of [[126, -30, 3.6], [138, -20, 2.4], [114, -37, 2.6], [-24, -38, 3.6], [-40, -33, 2.4], [-10, -46, 2.2]]) { R.color(0.62, 0.86, 0.96, 0.5); R.disc(...P(u, v), r * Z); }
  }
  // Фонтан: пучок струй, каждая вьётся сама; наверху они рассыпаются в стороны и падают
  const STRANDS = 15;
  function fountain(e, t) {
    if (e.h < 0.02) return;
    const x = e.x0, y0 = surf(x) - 42, y1 = lerp(y0, 300, e.h), N = 12, A = e.h;
    R.lit(0);
    R.color(0.3, 0.75, 1, 0.12 * A, 1); R.soft(x, y0 - 30, 150); R.soft(x, y1 + 30, 150);
    R.color(0.2, 0.55, 0.85, 0.34 * A); R.color2(0.3, 0.7, 0.95, 0.16 * A); R.quadG(x - 16, y0, x + 16, y0, x + 34, y1, x - 34, y1);
    for (let j = 0; j < STRANDS; j++) {
      const o = (j / (STRANDS - 1)) * 2 - 1, f1 = 4 + 5 * hash(j), f2 = 9 + 7 * hash(j + 20), top = y1 + 46 * o * o + 26 * hash(j + 50) * Math.sin(t * 4 + j), light = j % 3 === 0;
      let px = x + o * 13, py = y0;
      for (let i = 1; i <= N; i++) {
        const u = i / N, qx = x + o * (13 + 24 * u) + (3 + 6 * u) * Math.sin(u * f1 * 2 - t * f2 + j), qy = lerp(y0, top, u), flow = 0.55 + 0.45 * Math.sin(u * 16 - t * 24 + j * 2.4);
        if (light) R.color(0.62, 0.86, 1, 0.42 * A * flow, 0.2); else R.color(0.2, 0.5, 0.78, 0.36 * A * (0.5 + 0.5 * flow), 0.12);
        R.line(px, py, qx, qy, light ? 2.6 : 6);
        px = qx; py = qy;
      }
      // загиб наверху
      const s = o === 0 ? 1 : Math.sign(o), far = 26 + 74 * Math.abs(o) + 16 * hash(j + 80);
      for (let i = 1; i <= 7; i++) {
        const u = i / 7, qx = x + o * 37 + s * far * u, qy = top - 30 * Math.sin(u * 2.3) + (90 + 60 * hash(j + 9)) * u * u;
        R.color(light ? 0.7 : 0.35, light ? 0.9 : 0.66, 0.95, (light ? 0.55 : 0.4) * A * (1 - u), 0.25); R.line(px, py, qx, qy, (light ? 2.6 : 5) * (1 - 0.5 * u));
        px = qx; py = qy;
      }
    }
    for (let i = 0; i < 40; i++) { // капли
      const p = (hash(i) + t * (0.7 + 0.5 * hash(i + 40))) % 1, s = i % 2 ? 1 : -1, qx = x + s * (12 + 150 * hash(i + 20)) * p, qy = y1 - 80 * Math.sin(p * Math.PI) * hash(i + 70) + 330 * p * p, r = 1.5 + 2.2 * hash(i + 5);
      R.color(0.45, 0.8, 1, 0.8 * A * (1 - p)); R.disc(qx, qy, r); R.color(1, 1, 1, 0.9 * A * (1 - p)); R.disc(qx - r * 0.3, qy - r * 0.3, r * 0.4);
    }
    for (let i = 0; i < 9; i++) { const p = (hash(i + 3) + t * 0.8) % 1, a = hash(i + 33) * TAU; R.color(0.8, 0.95, 1, 0.16 * A * (1 - p)); R.soft(x + Math.cos(a) * (20 + 60 * p), y1 + 10 + Math.sin(a) * 24 + 40 * p, 26 + 30 * p); }
  }

  Events.under = (G, t) => {
    const e = G.event;
    if (!e) return;
    if (e.kind === 'whale') whale(e, t); else if (e.kind === 'squall') rain(e, t);
    R.lit(0);
  };
  const raft = { x: 0, y: 0, r: 0, ph: 0, wob: 0.3, pop: 0, t: 0 };
  Events.over = (G, t) => {
    const e = G.event;
    if (G.more?.fly) for (const k of G.more.fly) if (k.alive && k.raft > 0) { raft.x = k.x; raft.y = k.y; raft.r = k.rad * 1.05; raft.ph = k.phase; AK.Pals.bubble(raft, t, clamp((1.5 - k.raft) * 4 + 0.35, 0.35, 1)); }
    if (G.mop) warning(G.mop, t);
    if (!e) return;
    if (e.kind === 'whale') fountain(e, t);
    else if (e.kind === 'chest') chest(e, t);
    else if (e.kind === 'squall') { if (e.bolt) warning(e.bolt, t); }
    else bubbles(e, t);
    R.lit(0);
  };
  Events.gi = (G, t) => {
    const e = G.event;
    if (!e) return;
    if (e.list) for (const q of e.list) if (q.t > 0 && q.r && !q.pop) { const m = q.what === 'mine', k = m ? 0.25 + 0.25 * Math.sin(t * 9 + q.ph) : 0.35; R.color(m ? 1.4 * k : k * 0.9, m ? 0.15 * k : k * 0.8, m ? 0.08 * k : k * 0.7, 1); R.disc(q.x, q.y, q.r * 0.5); }
    if (e.kind === 'squall' && e.bolt) { const k = clamp(e.bolt.t / 0.95, 0, 1); R.color(0.5 * k, 0.75 * k, 1.1 * k, 1); R.disc(e.bolt.x, surf(e.bolt.x) - 8, 12); }
    if (e.kind === 'chest') { const k = 0.3 + 1.6 * e.open; R.color(k, 0.68 * k, 0.22 * k, 1); R.disc(e.x, e.y - 12, 26); }
    if (e.kind === 'whale' && e.h > 0.05) { R.color(0.08 * e.h, 0.18 * e.h, 0.26 * e.h, 1); R.disc(e.x0, lerp(surf(e.x0), 300, e.h) + 20, 20); }
  };
})(window.AK);
