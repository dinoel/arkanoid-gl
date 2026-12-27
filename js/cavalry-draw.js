'use strict';
// Как выглядит «Морская кавалерия» (правила — в cavalry.js): коньки со шлемами и плюмажами, черепахи-щитоносцы,
// рыба-ёж, барабанщик и генерал, гирлянда фонарей, которая показывает такт, раковина с кристаллом, выстрелы.
// Ни одной прямой: копья чуть изогнуты, плащи и плюмажи колышутся. Ночью видно то, что светится само или освещено:
// на каждую долю барабана вспыхивают гривы, а вблизи светят выстрелы, жемчуг и ракетка.
(function (AK) {
  const { U, R } = AK, C = AK.Cavalry, { clamp, lerp, TAU } = U;
  const N = 40, xs = new Float32Array(N), ys = new Float32Array(N), ws = new Float32Array(N), as = new Float32Array(N);
  const { RED, GOLD, CYAN } = C;
  let ox = 0, oy = 0, ca = 1, sa = 0, sc = 1, fl = 1, lum = 1; // местные координаты: центр, поворот, размер, куда смотрит; свет
  const at = (x, y, a, s, f = 1) => { ox = x; oy = y; ca = Math.cos(a); sa = Math.sin(a); sc = s; fl = f; };
  const X = (u, v) => ox + (u * fl * ca - v * sa) * sc, Y = (u, v) => oy + (u * fl * sa + v * ca) * sc;
  const col = (c, k = 1, a = 1, add = 0) => R.color(c[0] * k * lum, c[1] * k * lum, c[2] * k * lum, a, add);
  const disc = (u, v, r) => R.disc(X(u, v), Y(u, v), r * sc);
  const oval = (u, v, rx, ry, a = 0) => { // эллипс, повёрнутый на a
    const c = Math.cos(a), s = Math.sin(a), px = X(u, v), py = Y(u, v);
    R.oval(px, py, X(u + rx * c, v + rx * s) - px, Y(u + rx * c, v + rx * s) - py, X(u - ry * s, v + ry * c) - px, Y(u - ry * s, v + ry * c) - py);
  };
  // Плавная кривая через точки p = [x, y, полуширина…]: n отрезков на пролёт; bend(i, u) добавляет изгиб
  const spl = (a, b, c, d, u) => 0.5 * (2 * b + (c - a) * u + (2 * a - 5 * b + 4 * c - d) * u * u + (3 * b - a - 3 * c + d) * u * u * u);
  function curve(p, per) {
    const n = p.length / 3, out = [];
    for (let i = 0; i < n - 1; i++) for (let j = 0; j < per + (i === n - 2 ? 1 : 0); j++) {
      const g = k => Math.max(0, Math.min(n - 1, k)) * 3, u = j / per;
      out.push([0, 1, 2].map(d => spl(p[g(i - 1) + d], p[g(i) + d], p[g(i + 1) + d], p[g(i + 2) + d], u)));
    }
    return out;
  }
  // Лента через точки fn(u) → [x, y, полуширина, яркость] в местных координатах
  function ribbon(n, fn) {
    for (let i = 0; i < n; i++) { const [x, y, w, a = 1] = fn(i / (n - 1)); xs[i] = X(x, y); ys[i] = Y(x, y); ws[i] = Math.max(0.2, w * sc); as[i] = a; }
    R.ribbon(xs, ys, ws, as, n);
  }

  // ---------- Морской конёк ----------
  // Хребет от кончика хвоста до макушки; тело — сетка поперёк него: светлое брюшко, тёмная спина, кольца
  const SPINE = curve([8, 24, 1, 4, 29, 1.8, -3, 28, 2.4, -6, 22, 3.2, -3, 14, 5, 2, 6, 7.4, 3, -3, 8.8, 0, -11, 8, -3, -18, 5.6, -1, -25, 5.4, 4, -29, 6.4, 8, -29, 5], 3);
  const M = SPINE.length, XY = new Float32Array(M * 8), INK = new Float32Array(M * 16), QUAD = new Int32Array((M - 1) * 12);
  for (let i = 0, q = 0; i < M - 1; i++) for (let j = 0; j < 3; j++) { const p = i * 4 + j; QUAD[q++] = p; QUAD[q++] = p + 1; QUAD[q++] = p + 5; QUAD[q++] = p + 4; }
  const NORMAL = SPINE.map((p, i) => { const a = SPINE[Math.max(0, i - 1)], b = SPINE[Math.min(M - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [-(b[1] - a[1]) / l, (b[0] - a[0]) / l]; });
  const ACROSS = [-1, -0.45, 0.35, 1], SHADE = [0.42, 0.8, 1.12, 0.78];
  function body(c1, c2, t, ph, flash) {
    for (let i = 0; i < M; i++) {
      const [x, y, w] = SPINE[i], [nx, ny] = NORMAL[i], u = i / (M - 1), sway = 2.6 * (1 - u) ** 2 * Math.sin(t * 5 + ph - u * 4), ringed = u < 0.72 && i % 3 === 0 ? 0.74 : 1;
      for (let j = 0; j < 4; j++) {
        const o = ACROSS[j] * w, p = i * 4 + j, k = SHADE[j] * ringed, belly = j > 1 ? 0.55 : 0;
        XY[p * 2] = X(x + nx * o + sway, y + ny * o); XY[p * 2 + 1] = Y(x + nx * o + sway, y + ny * o);
        for (let d = 0; d < 3; d++) INK[p * 4 + d] = (lerp(lerp(c1[d], c2[d], belly) * k, 1, flash * 0.5)) * lum;
        INK[p * 4 + 3] = 1;
      }
    }
    R.mesh(XY, INK, QUAD, QUAD.length);
  }
  const SQUAD = [[[0.12, 0.62, 0.78], [0.7, 1, 0.92], [1, 0.36, 0.42]], [[0.42, 0.34, 0.86], [0.88, 0.82, 1], [1, 0.72, 0.25]], [[0.1, 0.62, 0.42], [0.86, 1, 0.66], [1, 0.45, 0.75]], [[0.78, 0.34, 0.5], [1, 0.86, 0.8], [0.4, 0.85, 1]]];
  const LORD = [[0.4, 0.14, 0.56], [1, 0.76, 0.42], [1, 0.8, 0.3]], DRUM = [[0.85, 0.5, 0.12], [1, 0.92, 0.6], [0.3, 0.8, 1]];

  function horse(u, t, s, coat, beat, extra) {
    const hop = -3.4 * Math.sin(Math.PI * beat) * (u.ride ? 0 : 1), up = u.rear || 0, [c1, c2, c3] = coat, ph = u.ph;
    at(u.x, u.y + hop, u.face * (u.lean * 0.7 - up * 0.42) + 0.05 * Math.sin(t * 3 + ph), s, u.face);
    if (Math.abs(fl) < 0.25) fl = 0.25 * (fl < 0 ? -1 : 1);
    if (u.arm && lum > 0) { const a = u.arm === 2 ? GOLD : RED; R.color(...a, 0.34 + 0.2 * beat, 1); R.soft(u.x, u.y, 58 * s); }
    // спинной плавник — дрожащий веер
    for (let k = 0; k < 5; k++) { const a = Math.PI - 0.55 + k * 0.28 + 0.1 * Math.sin(t * 22 + k * 1.3 + ph); col(c1, 1.5, 0.5); oval(-8 + 6.5 * Math.cos(a), 0 + 7.5 * Math.sin(a) - 2, 7.5, 2.1, a); }
    if (extra) extra();
    body(c1, c2, t, ph, clamp(u.flash || 0, 0, 1));
    // рыльце, грудной плавничок, глаз
    col(c1, 1.12); ribbon(8, q => [8 + 15 * q, -28.5 + 5.5 * q + 1.5 * Math.sin(q * 3), 4.6 * (1 - 0.45 * q) + (q > 0.85 ? 1.3 : 0)]);
    col(c2, 0.95); oval(5, -14 + Math.sin(t * 16 + ph) * 0.8, 5, 2.5, 0.7);
    // шлем с гребнем и плюмаж
    col(GOLD, 0.62); oval(2.4, -34, 8, 4.6, -0.12);
    col(GOLD, 1); oval(1.6, -35.4, 6, 3, -0.2);
    col(c3, 1); ribbon(12, q => [0.5 - 17 * q, -38 - 9 * Math.sin(q * 2.5) + 13 * q * q + 2.4 * Math.sin(t * 7 - q * 5 + ph) * q, 4.2 * (1 - q) ** 0.6 + 0.6]);
    R.color(1, 1, 1, Math.max(lum, 0.55)); disc(7.4, -29.6, 3);
    R.color(0.02, 0.03, 0.07, 1); disc(8.3, -29.4, 1.7);
  }
  // Копьё: чуть изогнутое, на остриё — огонёк. up — поднято для броска
  function lance(u, t) {
    if (u.arm === 2) { // держит жемчужину
      R.color(1, 0.8, 0.35, 0.7, 1); R.soft(X(17, -9), Y(17, -9), 20 * sc); pearl(X(17, -9), Y(17, -9), 7.5 * sc, t); return;
    }
    const h = u.rear || 0, x0 = -6, y0 = 10 - 12 * h, x1 = 25 - 5 * h, y1 = 6 - 22 * h + 32 * h * (u.arm ? 0 : 1);
    col([0.95, 0.82, 0.6], 0.85); ribbon(9, q => [lerp(x0, x1, q), lerp(y0, y1, q) - 3.2 * Math.sin(q * Math.PI), 1.9 * (1 - 0.4 * q)]);
    R.color(...RED, u.arm ? 1 : 0.55 * Math.max(lum, 0.4), u.arm ? 0.5 : 0); disc(x1, y1, 2.9);
  }

  // ---------- Остальные ----------
  function turtle(u, t) {
    const o = u.open, s = u.r / 30;
    at(u.x, u.y - 2.4 * Math.sin(Math.PI * u.beat), 0.06 * Math.sin(t * 2 + u.ph), s, u.face);
    // ласты и голова прячутся
    col([0.32, 0.66, 0.36], 1);
    for (const q of [-1, 1]) oval(q * (17 + 8 * o), 10 + 3 * Math.sin(t * 6 + q), 5 + 6 * o, 4.4, q * 0.5);
    if (o > 0.05) {
      col([0.42, 0.8, 0.44], 1); oval(25 * o + 4, 5, 8 * o + 2, 7 * o + 1);
      R.color(0.02, 0.05, 0.05, o); disc(28 * o + 2, 3, 1.8);
      R.color(1, 0.42, 0.5, 0.95 * o); oval(0, 10, 23, 7 * o + 1); // мягкое брюшко: сюда и стрелять
      R.color(1, 0.7, 0.72, 0.55 * o, 1); R.soft(X(0, 11), Y(0, 11), 36 * s * o);
    }
    const y = -7 * o;
    col([0.1, 0.24, 0.3], 1); oval(0, y, 29, 19);
    col([0.2, 0.46, 0.52], lerp(1, 2.2, u.flash)); oval(0, y - 1.5, 26, 16);
    col([0.36, 0.72, 0.76], lerp(1, 1.7, u.flash));
    for (const [a, b, r] of [[0, -4, 7.6], [-14, -2.5, 5.6], [14, -2.5, 5.6], [-7, 7, 5], [7, 7, 5]]) oval(a, y + b, r, r * 0.78);
    col([0.8, 1, 1], 1, 0.5, 1); oval(-9, y - 11, 9, 2, -0.35);
    R.color(...CYAN, (0.3 + 0.7 * (u.ring || 0)) * (1 - o) * Math.max(lum, 0.35), 1); R.ring(X(0, y), Y(0, y), 31 * s, 0.07);
  }
  function puffer(u, t) {
    const k = Math.min(1, u.swell / 1.1), r = 15 + 14 * k + (k > 0 ? 1.5 * Math.sin(t * 40) * k : 0), hot = u.swell > 0 ? 0.5 + 0.5 * Math.sin(t * 34) : 0;
    at(u.x, u.y - 3 * Math.sin(Math.PI * u.beat), 0.08 * Math.sin(t * 3 + u.ph), 1.12, u.face);
    if (k > 0) { R.color(1, 0.5, 0.12, 0.5 * k + 0.3 * hot, 1); R.soft(u.x, u.y, r * 3); }
    for (let i = 0; i < 14; i++) { const a = i / 14 * TAU + 0.1 * Math.sin(t * 4 + i), l = r + 2 + 5 * k; col([1, 0.86, 0.5], 0.9); oval(Math.cos(a) * l, Math.sin(a) * l, 3.4 + 3.6 * k, 1.3, a); }
    col([1, 0.62, 0.18], 0.8); oval(-r - 4, 1 + 2 * Math.sin(t * 13), 7, 5, 0.3 * Math.sin(t * 13));
    col([0.86, 0.36, 0.08], 1); disc(0, 0, r * 1.04);
    col([1, 0.64 + 0.2 * hot, 0.2 + 0.4 * hot], 1); disc(-0.8, -1.4, r * 0.9);
    col([1, 0.94, 0.78], 1); oval(2, r * 0.42, r * 0.62, r * 0.4);
    col([0.72, 0.28, 0.06], 1, 0.8); for (const [a, b] of [[-0.4, -0.5], [0.05, -0.62], [-0.62, -0.08]]) disc(a * r, b * r, 2.4);
    for (const q of [0.28, 0.72]) { R.color(1, 1, 1, Math.max(lum, 0.55)); disc(q * r, -0.2 * r, 4 + k); R.color(0.02, 0.03, 0.07, 1); disc(q * r + 0.7, -0.18 * r, 2.1); }
    col([0.6, 0.18, 0.06], 1); oval(r * 0.62, r * 0.26, 2.6 + k, 2 + 1.4 * k);
  }
  function drummer(u, t, c) {
    horse(u, t, 1.3, DRUM, u.beat, () => {});
    const hit = c.glow, strike = Math.sin(Math.PI * u.beat);
    // барабан у живота и две палочки-плавника
    col([0.55, 0.12, 0.14], 1); oval(17, 7, 14, 10); col([0.95, 0.75, 0.3], 1); oval(17, 1.5, 14, 6);
    col([1, 0.96, 0.86], 1); oval(17, 0.6, 12.4, 4.9);
    for (const q of [-1, 1]) { col([1, 0.86, 0.6], 1); ribbon(6, k => [lerp(8, 17 + q * 6, k), lerp(-9, -3 - 9 * (q > 0 ? strike : 1 - strike), k) - 2 * Math.sin(k * Math.PI), 1.5]); disc(17 + q * 6, -3 - 9 * (q > 0 ? strike : 1 - strike), 2.6); }
    if (hit > 0.05) for (const k of [0, 0.3]) { R.color(1, 0.8, 0.4, 0.4 * hit * (1 - k), 1); R.ring(X(17, 2), Y(17, 2), 24 + 74 * (1 - hit) + 40 * k, 0.05); }
  }
  function general(u, t, c) {
    const s = 2.3;
    R.color(1, 0.7, 0.35, 0.22 + 0.12 * c.glow, 1); R.soft(u.x, u.y, 150);
    horse(u, t, s, LORD, u.beat, () => { // плащ
      const w = (k, d) => 2.6 * Math.sin(t * 3.4 - k * 3 + d);
      const hem = curve([2, -20, 0, -9, -19, 0, -19, -7 + w(0.4, 0), 0, -30 + w(0.7, 1), 9, 0, -36 + w(1, 2), 23, 0, -29, 19 + w(1, 1), 0, -23, 25 + w(1, 2), 0, -16, 19 + w(1, 3), 0, -9, 22, 0, -1, 10, 0], 4), v = [];
      for (const [x, y] of hem) v.push(X(x, y), Y(x, y));
      R.color(0.4 * lum, 0.03 * lum, 0.1 * lum, 1); R.color2(0.92 * lum, 0.16 * lum, 0.24 * lum, 1); R.polyShade(v, X(-8, -6), Y(-8, -6), -0.45, -0.89, 0.35);
      for (const [a, b] of [[-18, 16], [-27, 17]]) { R.color(0.25 * lum, 0, 0.06 * lum, 0.75); ribbon(10, q => [lerp(-6, a, q), -14 + (b + 13) * q + w(q, a) * q - 3 * Math.sin(q * 3), 1.9 * q + 0.5]); }
      R.color(1, 0.8, 0.35, 0.9); ribbon(12, q => { const h = hem[Math.round(lerp(16, 32, q))]; return [h[0], h[1], 1.5]; });
    });
    // корона из коралла, эполет, усы
    for (let i = 0; i < 5; i++) { col([1, 0.5, 0.42], 1.05); ribbon(6, q => [-5 + i * 3.6 + (i - 2) * 2.4 * q, -36 - (7 + 3 * Math.sin(i * 1.6)) * q, 1.7 * (1 - 0.6 * q)]); col(GOLD, 1.1); disc(-5 + i * 3.6 + (i - 2) * 2.4, -36 - (7 + 3 * Math.sin(i * 1.6)), 1.5); }
    col(GOLD, 0.95); oval(-3, -10, 6, 3.6, 0.5); for (let i = 0; i < 4; i++) { col(GOLD, 0.7); oval(-7 + i * 2.6, -6 + i * 0.8, 1, 2.6); }
    for (const q of [-1, 1]) { col([1, 0.97, 0.9], 1); ribbon(8, k => [18 + q * 7 * k + 1, -21 + 5 * Math.sin(k * 2.2) - 3 * k * k, 1.9 * (1 - k) + 0.4]); }
    const max = u.max, r = 96;
    // здоровье — дуга над короной
    for (let i = 0; i <= 26; i++) { const q = i / 26, a = Math.PI / 2 - (q - 0.5) * 1.5, on = q <= u.hp / max; R.color(...(on ? [1, 0.36, 0.4] : [0.2, 0.2, 0.32]), on ? 0.95 : 0.5, on ? 0.35 : 0); R.disc(u.x + Math.cos(a) * r * 1.02, u.y + Math.sin(a) * r * 1.02 + 2, 3.3); }
    if (u.bubble > 0) bubble(u.x, u.y - 4, 86, t, u.ring || 0);
    if (u.pop > 0) { R.color(...CYAN, u.pop * 0.8, 1); R.ring(u.x, u.y, 86 + 60 * (1 - u.pop), 0.08); }
  }
  // Пузырь: радужная плёнка по краю и блик
  const film = [0, 0, 0];
  function bubble(x, y, r, t, ring) {
    const n = 33;
    for (const [k, w, a] of [[1, 6, 0.62], [0.93, 13, 0.24]]) {
      for (let i = 0; i < n; i++) { const g = i / (n - 1) * TAU, q = r * k * (1 + (0.014 + 0.05 * ring) * Math.sin(g * 5 + t * (4 + 14 * ring))); xs[i] = x + Math.cos(g) * q; ys[i] = y + Math.sin(g) * q; ws[i] = w * (0.75 + 0.35 * Math.sin(g * 2 - t * 1.4)); as[i] = 1; }
      U.film(t * 0.13 + k * 3, film); R.color(0.5 + 0.5 * film[0], 0.6 + 0.4 * film[1], 0.8 + 0.2 * film[2], a + 0.4 * ring, 1); R.ribbon(xs, ys, ws, as, n);
    }
    R.color(0.5, 0.85, 1, 0.1 + 0.2 * ring, 1); R.disc(x, y, r);
    R.color(1, 1, 1, 0.5, 1); at(x, y, 0, 1); ribbon(9, q => { const a = -2.5 + q * 0.9; return [Math.cos(a) * r * 0.8, Math.sin(a) * r * 0.8, r * 0.055 * Math.sin(q * Math.PI)]; });
  }

  // ---------- Снаряды ----------
  function pearl(x, y, r, t) {
    R.color(0.78, 0.5, 0.18, 1); R.disc(x, y, r * 1.06); R.color(1, 0.84, 0.46, 1); R.disc(x - r * 0.06, y - r * 0.08, r * 0.9);
    U.film(t * 0.3, film); R.color(0.8 + 0.2 * film[0], 0.75 + 0.25 * film[1], 0.7 + 0.3 * film[2], 0.6); R.disc(x + r * 0.12, y + r * 0.16, r * 0.56);
    R.color(1, 1, 0.94, 0.95); R.disc(x - r * 0.32, y - r * 0.36, r * 0.25);
  }
  function foe(f, t) {
    const v = Math.hypot(f.vx, f.vy) || 1, dx = f.vx / v, dy = f.vy / v;
    if (f.kind === 'pearl') {
      const pu = 0.5 + 0.5 * Math.sin(t * 9 + f.x * 0.05);
      if (f.up) AK.Rays.bolt(f.x, f.y, dx, dy, t, { col: GOLD, l: 96, w: 11, seed: f.x * 0.02 });
      R.color(1, 0.76, 0.3, 0.55, 1); R.soft(f.x, f.y, f.r * (3.1 + pu));
      R.color(1, 0.86, 0.5, 0.7 * (1 - pu), 1); R.ring(f.x, f.y, f.r * (1.3 + 0.9 * pu), 0.09);
      pearl(f.x, f.y, f.r, t);
      return;
    }
    // копьё: красное, с изогнутым дрожащим хвостом
    R.color(...RED, 0.5, 1); R.soft(f.x, f.y, 27);
    AK.Rays.bolt(f.x + dx * 6, f.y + dy * 6, dx, dy, t, { col: RED, l: 46, w: 6.4, seed: f.x });
    at(f.x, f.y, Math.atan2(dy, dx), 1); R.color(1, 0.9, 0.86, 1); oval(7, 0, 8, 2.9);
  }
  // Пленный уплывает в пузыре
  function gone(q, t, c) {
    const k = clamp(q.t / 0.16, 0, 1), end = clamp((q.t - 1.15) / 0.35, 0, 1), was = lum;
    lum = Math.max(lum, 0.85);
    R.fade(1 - end);
    const u = { x: q.x, y: q.y, face: q.face, lean: 0.7 * Math.sin(q.t * 3 + q.ph), rear: 0, ph: q.ph, flash: Math.max(0, 1 - q.t * 7), beat: 0, swell: 0, open: 1, r: q.r * 0.86, ride: true };
    if (q.kind === 't') turtle(u, t); else if (q.kind === 'p') puffer(u, t); else horse(u, t, q.kind === 'g' ? 1.9 : 0.92, q.kind === 'g' ? LORD : q.kind === 'd' ? DRUM : SQUAD[Math.max(c.n, 0) % 4], 0, null);
    bubble(q.x, q.y, (q.r + 13) * lerp(0.4, 1, k) * (1 + 0.5 * end), t + q.ph, 1 - k);
    R.fade(1);
    lum = was;
  }

  // ---------- Сцена ----------
  // Гирлянда: четыре фонаря показывают такт; четвёртый — большой: на него бросают копья и открываются панцири
  const LAMP = [[96, 116], [190, 137], [286, 146], [392, 140]];
  function garland(G, c, t) {
    const k = C.count(c), a = 1 - 0.35 * c.night;
    at(0, 0, 0, 1);
    R.color(0.5, 0.62, 0.78, 0.5 * a); ribbon(30, q => [lerp(18, 556, q), 74 + 46 * Math.sin(q * Math.PI) + 2 * Math.sin(t + q * 9), 1.7]);
    for (let i = 0; i < 4; i++) {
      const big = i === 3, on = c.phase !== 'done' && i === k ? Math.max(0.25, c.glow) : 0, [x, y0] = LAMP[i], y = y0 + 2.2 * Math.sin(t * 1.4 + i), r = big ? 15 : 10.5, hue = big ? RED : CYAN;
      R.color(...hue, 0.16 + 0.75 * on, 1); R.soft(x, y, r * (3 + 1.6 * on));
      R.color(0.05, 0.08, 0.16, 0.95); R.disc(x, y, r * 1.12);
      R.color(lerp(hue[0] * 0.42, 1, on), lerp(hue[1] * 0.42, big ? 0.62 : 1, on), lerp(hue[2] * 0.42, big ? 0.55 : 1, on), 1); R.oval(x, y, r * 0.92, 0, 0, r * 0.86);
      R.color(1, 1, 1, 0.16 + 0.7 * on); R.oval(x - r * 0.3, y - r * 0.32, r * 0.24, -r * 0.1, r * 0.06, r * 0.17);
      R.color(0.85, 0.66, 0.3, 0.9 * a); R.oval(x, y - r * 1.02, r * 0.42, 0, 0, r * 0.17); R.oval(x, y + r * 1.02, r * 0.34, 0, 0, r * 0.15);
    }
  }
  // Раковина с кристаллом: створки-веера
  function shell(c, t) {
    const s = c.shell, o = s.open, q = 2 * s.ring * Math.sin(t * 46);
    lum = lerp(0.72, 0.5, c.night);
    const fan = (dir, k) => {
      at(s.x + q, s.y + (dir > 0 ? 9 : 5 + 9 * o), dir * -0.5 * o * k, 1.25, 1);
      for (let i = 0; i < 7; i++) {
        const a = -Math.PI / 2 * dir + (i - 3) * 0.36, l = 26 - Math.abs(i - 3) * 2.2;
        col(i % 2 ? [0.96, 0.62, 0.72] : [1, 0.8, 0.82], dir > 0 ? 1 : 0.72); oval(Math.cos(a) * l * 0.52, Math.sin(a) * l * 0.52 * (dir > 0 ? 1 : 0.62), l * 0.56, 5.6, a);
      }
      col([0.8, 0.42, 0.55], 1); oval(0, 0, 9, 4.4);
    };
    if (o > 0.05) { R.color(0.45, 1, 0.78, 0.6 * o, 1); R.soft(s.x, s.y - 4, 62); }
    fan(-1, 0.2);
    if (!s.got) { // кристалл
      const y = s.y - 4 - 3 * o, r = 13;
      R.color(0.12, 0.62, 0.5, o); R.poly([s.x, y - r * 1.25, s.x + r, y, s.x, y + r * 1.25, s.x - r, y]);
      R.color(0.6, 1, 0.85, o); R.poly([s.x, y - r * 1.25, s.x + r * 0.45, y - r * 0.1, s.x - r * 0.1, y + r * 0.6, s.x - r, y]);
      R.color(1, 1, 1, 0.9 * o); R.disc(s.x - 3, y - 4, 2.2);
    }
    at(s.x + q, s.y + 6 - 26 * o, 0, 1.25);
    for (let i = 0; i < 7; i++) { // верхняя створка откидывается: сжимается и уходит вверх
      const a = -Math.PI / 2 + (i - 3) * 0.36, l = (27 - Math.abs(i - 3) * 2.2), sy = lerp(1, 0.34, o);
      col(i % 2 ? [0.98, 0.66, 0.76] : [1, 0.86, 0.86], 1); oval(Math.cos(a) * l * 0.52, Math.sin(a) * l * 0.52 * sy, l * 0.55, lerp(5.6, 3.6, o), Math.atan2(Math.sin(a) * sy, Math.cos(a)));
    }
    lum = 1;
  }
  // Свет ночью: сколько его в точке (x, y)
  function light(G, c, x, y) {
    let k = 0.05 + 0.95 * c.glow ** 0.8;
    const lamp = (lx, ly, r, p) => { const d = ((x - lx) ** 2 + (y - ly) ** 2) / (r * r); if (d < 1) k += p * (1 - d) ** 2; };
    for (const b of c.bolts) lamp(b.x, b.y, 170, 0.95);
    for (const f of c.foes) lamp(f.x, f.y, f.kind === 'pearl' ? 190 : 110, f.kind === 'pearl' ? 1 : 0.5);
    lamp(G.paddle.x, G.paddle.y, 260, 0.9);
    return Math.min(1, k);
  }

  C.under = (G, t) => {
    const c = G.cav;
    R.lit(0);
    if (c.night > 0.01) { R.color(0, 0.004, 0.02, 0.84 * c.night); R.rect(-200, -400, 1120, 2160); }
    garland(G, c, t);
    shell(c, t);
  };
  C.over = (G, t) => {
    const c = G.cav, beat = C.phase(c), coat = SQUAD[Math.max(c.n, 0) % 4];
    R.lit(0);
    const order = c.units.slice().sort((a, b) => (a.kind === 'g') - (b.kind === 'g') || (a.ride ? 1 : 0) - (b.ride ? 1 : 0) || a.y - b.y);
    for (const u of order) {
      if (u.wait) continue;
      u.beat = beat; lum = lerp(1, light(G, c, u.x, u.y), c.night);
      if (u.arm || u.ride) lum = Math.max(lum, 0.75);
      if (u.ride) { // след атаки и предупреждение
        const hot = u.ride.t < 0 ? 0.5 + 0.5 * Math.sin(t * 30) : 1;
        R.color(...RED, 0.5 * hot, 1); R.soft(u.x, u.y, 66);
        const v = Math.hypot(u.vx, u.vy);
        if (v > 120) AK.Rays.bolt(u.x - u.vx / v * 14, u.y - u.vy / v * 14, u.vx / v, u.vy / v, t, { col: [1, 0.45, 0.3], l: Math.min(120, v * 0.17), w: 15, a: 0.7, hot: 0.4, seed: u.ph });
      }
      if (u.kind === 't') turtle(u, t); else if (u.kind === 'p') puffer(u, t); else if (u.kind === 'd') drummer(u, t, c);
      else if (u.kind === 'g') { general(u, t, c); lance(u, t); } else { horse(u, t, 1.12, coat, beat, null); lance(u, t); }
      if (c.dizzy > 0) for (let i = 0; i < 3; i++) { const a = t * 4 + i * TAU / 3 + u.ph; R.color(1, 0.9, 0.45, 0.95, 0.4); R.disc(u.x + 17 * Math.cos(a), u.y - u.r - 20 + 5 * Math.sin(a), 2.6); }
    }
    for (const q of c.freed) gone(q, t, c);
    lum = 1;
  };
  // Поверх ракетки: дуло, вспышка, защита после удара; выстрелы и всё, что падает
  C.top = (G, t) => {
    const c = G.cav, p = G.paddle, q = p.r / 11, y = p.y - p.r - 3 * q + 5 * c.recoil;
    R.lit(0);
    for (const b of c.bolts) {
      R.color(...CYAN, 0.45, 1); R.soft(b.x, b.y, 24);
      AK.Rays.bolt(b.x, b.y, b.vx / BOLTV, -1, t, { col: CYAN, l: 40, w: 7.4, seed: b.x });
      R.color(1, 1, 1, 1); R.disc(b.x, b.y, 4.2);
    }
    for (const f of c.foes) foe(f, t);
    if (G.state === 'over') return;
    at(p.x, y, clamp(p.vx / 4200, -0.2, 0.2), q);
    R.color(0.05, 0.1, 0.2, 1); oval(0, 0, 13, 8.6); R.color(0.42, 0.62, 0.8, 1); oval(0, -1, 11, 6.8);
    R.color(0.06, 0.12, 0.22, 1); oval(0, -9, 6.2, 10); R.color(0.72, 0.92, 1, 1); oval(-0.6, -9, 4.4, 8.6);
    R.color(0.1, 0.5, 0.75, 1); oval(0, -16.5, 4.6, 2.4); R.color(...CYAN, 0.9, 0.6); oval(0, -17, 3.2, 1.5);
    if (c.recoil > 0) { R.color(...CYAN, c.recoil, 1); R.soft(p.x, y - 20 * q, 34 * c.recoil + 8); }
    if (c.safe > 0) { const a = Math.min(1, c.safe * 1.6) * (0.55 + 0.45 * Math.sin(t * 16)); R.color(...CYAN, 0.16 * a, 1); R.oval(p.x, p.y, p.hw + 30, 0, 0, 34); R.color(...CYAN, 0.2 * a, 1); R.soft(p.x, p.y, 110); }
  };
  const BOLTV = 860;
  // Свет на стены и воду
  C.gi = (G, t) => {
    const c = G.cav;
    for (const b of c.bolts) R.giLight(b.x, b.y, 7, 0.5, 1.4, 1.7);
    for (const f of c.foes) { const k = f.kind === 'pearl' ? GOLD : RED, a = f.up ? 3 : 1.5; R.giLight(f.x, f.y, f.kind === 'pearl' ? 9 : 6, k[0] * a, k[1] * a, k[2] * a); }
    if (c.phase !== 'done') { const i = C.count(c), k = i === 3 ? RED : CYAN, a = 1.7 * c.glow; R.giLight(LAMP[i][0], LAMP[i][1], i === 3 ? 14 : 9, k[0] * a, k[1] * a, k[2] * a); }
    const lord = c.units.find(u => u.kind === 'g');
    if (lord) R.giLight(lord.x, lord.y, 16, 0.8, 0.45, 0.3);
  };
})(window.AK);
