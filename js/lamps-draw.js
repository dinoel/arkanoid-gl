'use strict';
// Рисунок ламп (lamps.js): раковина, фонарь, прожектор, чаша с огнём, актиния; дымка их лучей, взвесь, которая искрится в
// свету, и темнота. Лампа не освещается светом поля: у самой себя она видела бы один сплошной блик. Свет и тень на ней свои.
(function (AK) {
  const { R, U, Lamps } = AK;
  const { TAU, clamp, lerp } = U;
  const WHITE = [1, 0.96, 0.9];
  const mix = (a, b, k) => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
  const col = (c, k = 1, a = 1, add = 0) => R.color(c[0] * k, c[1] * k, c[2] * k, a, add);
  const col2 = (c, k = 1, a = 1, add = 0) => R.color2(c[0] * k, c[1] * k, c[2] * k, a, add);
  // Металл фонаря и цвет раковины — по морю
  const METAL = { 2: [0.42, 0.5, 0.46], 4: [0.78, 0.55, 0.28], 6: [0.5, 0.47, 0.46], 7: [0.85, 0.62, 0.3], 8: [0.46, 0.5, 0.6], 9: [0.3, 0.56, 0.48] };
  const SHELL = { 1: [1, 0.74, 0.62], 3: [0.76, 0.8, 0.98] };

  // Мазок по точкам: x, y — подряд, w — полуширина у начала и у конца
  const BX = new Float32Array(16), BY = new Float32Array(16), BW = new Float32Array(16), BA = new Float32Array(16);
  function stroke(pts, w0, w1, a1 = 1) {
    const n = pts.length / 2;
    for (let i = 0; i < n; i++) { const u = i / (n - 1); BX[i] = pts[i * 2]; BY[i] = pts[i * 2 + 1]; BW[i] = lerp(w0, w1, u); BA[i] = lerp(1, a1, u); }
    R.ribbon(BX, BY, BW, BA, n);
  }
  // Кривая Безье от (x0, y0) к (x2, y2) через (x1, y1), n точек
  const CV = new Float32Array(20);
  function bend(x0, y0, x1, y1, x2, y2, n = 7) {
    for (let i = 0; i < n; i++) { const u = i / (n - 1), v = 1 - u; CV[i * 2] = v * v * x0 + 2 * u * v * x1 + u * u * x2; CV[i * 2 + 1] = v * v * y0 + 2 * u * v * y1 + u * u * y2; }
    return CV.subarray(0, n * 2);
  }
  // Тело из рядов точек: rows рядов по cols точек, точку и цвет ставит at(i, j, out)
  const nets = {}, o = new Float32Array(6);
  function net(key, rows, cols, at) {
    let m = nets[key];
    if (!m) {
      m = nets[key] = { xy: new Float32Array(rows * cols * 2), c: new Float32Array(rows * cols * 4), q: new Int32Array((rows - 1) * (cols - 1) * 4) };
      for (let j = 0, k = 0; j < rows - 1; j++) for (let i = 0; i < cols - 1; i++) { const p = j * cols + i; m.q[k++] = p; m.q[k++] = p + 1; m.q[k++] = p + cols + 1; m.q[k++] = p + cols; }
    }
    for (let j = 0, p = 0; j < rows; j++) for (let i = 0; i < cols; i++, p++) {
      at(i, j, o);
      m.xy[p * 2] = o[0]; m.xy[p * 2 + 1] = o[1]; m.c[p * 4] = o[2]; m.c[p * 4 + 1] = o[3]; m.c[p * 4 + 2] = o[4]; m.c[p * 4 + 3] = 1;
    }
    R.mesh(m.xy, m.c, m.q, m.q.length);
  }

  // ---------- Раковина ----------
  // Веер с рёбрами раскрывается в поле, у замка лежит жемчужина — она и светит
  const RIBS = 8, RINGS = [0.08, 0.26, 0.42, 0.56, 0.68, 0.78, 0.87, 0.94, 1];
  function shell(q, g) {
    const base = SHELL[g.sea?.sea] || SHELL[1], c = q.c, e = q.e, spread = lerp(0.85, 1.42, q.open), rad = lerp(24, 28, q.open), n = RIBS * 2 + 1;
    const dim = lerp(0.3, 0.42, clamp(q.on, 0, 1));
    net('shell', RINGS.length, n, (i, j, o) => {
      const u = i / (n - 1) * 2 - 1, ridge = i & 1, v = RINGS[j], a = q.a + u * spread * (0.92 + 0.08 * v * v); // рёбра чуть расходятся
      const r = rad * v * (j === RINGS.length - 1 ? (ridge ? 1.02 : 0.93) : 1) * (1 - 0.12 * u * u), up = -Math.sin(a) * 0.12; // сверху чуть светлее
      const own = (ridge ? 1.12 : 0.34) * (dim + up) * (0.75 + 0.35 * v) * (j % 3 === 2 && j < 8 ? 0.72 : 1), hot = (ridge ? 0.9 : 0.34) * e * (1.12 - 0.88 * v) * (1 - 0.35 * u * u);
      o[0] = q.x + Math.cos(a) * r; o[1] = q.y + Math.sin(a) * r;
      for (let k = 0; k < 3; k++) o[2 + k] = base[k] * own + base[k] * (0.25 + 0.75 * c[k]) * hot * 0.62;
    });
    // светлая кайма по краю створки
    col(mix(base, WHITE, 0.4), 0.45 + 0.3 * e, 0.85);
    for (let i = 0; i < RIBS; i++) { const u = (2 * i + 1) / RIBS - 1, a = q.a + u * spread, r = (rad - 0.8) * (1 - 0.12 * u * u); R.disc(q.x + Math.cos(a) * r, q.y + Math.sin(a) * r, 1.8 - 0.6 * u * u); }
    const px = q.x + Math.cos(q.a) * 9, py = q.y + Math.sin(q.a) * 9;
    col([0.12, 0.08, 0.1], 1, 0.55); R.soft(px, py, 11);
    col(c, 0.55 * e, 1, 1); R.soft(px, py, 30);
    col(mix(c, WHITE, 0.45), 0.35 + 0.75 * e); R.sphere(px, py, 6.4);
    col(WHITE, Math.min(1.2, 0.8 * e), 0.8, 1); R.soft(px, py, 7);
    col(WHITE, 0.9, 0.7, 1); R.disc(px - 2, py - 2.4, 1.2);
    // замок у стены
    col(base, 0.4); R.disc(q.x, q.y, 5); col(base, 0.7); R.disc(q.x - 0.6, q.y - 1, 3.2);
  }

  // ---------- Корабельный фонарь ----------
  function lantern(q, g, t) {
    const m = METAL[g.sea?.sea] || METAL[4], c = q.c, e = q.e, s = Math.sin(q.sw), k = Math.cos(q.sw);
    const X = (x, y) => q.hx + x * k - y * s, Y = (x, y) => q.hy + x * s + y * k; // координаты фонаря: y вниз от крюка
    const shine = 0.55 + 0.25 * Math.min(1, e);
    // кронштейн с завитком или верёвка
    if (q.side) {
      const d = q.side;
      const arm = () => bend(q.x, q.y + 5, q.x + d * 4, q.y - 27, q.hx, q.hy - 1);
      R.color(0.02, 0.03, 0.05, 0.85); stroke(arm(), 3.2, 2.3);
      col(m, 1.05 * shine); stroke(arm(), 2.3, 1.5);
      col(mix(m, WHITE, 0.45), 1.2 * shine, 0.8); stroke(bend(q.x + d * 0.6, q.y - 3, q.x + d * 2.4, q.y - 14, q.x + d * 7.5, q.y - 17.5, 6), 0.7, 0.5);
      col(m, 0.85 * shine); R.ring(q.x + d * 7.5, q.y - 9, 4.2, 0.34);
      col(m, 0.75); R.disc(q.x, q.y + 5, 3.6); col(mix(m, WHITE, 0.3), 0.9); R.disc(q.x - 0.6, q.y + 4, 1.6);
    } else {
      col([0.4, 0.33, 0.24], 0.8); stroke(bend(q.x, q.y, q.x + 1.5, q.y + 5, q.hx, q.hy + 1, 4), 1.3, 1.1);
      col(m, 0.6); R.disc(q.x, q.y + 1, 3.6);
    }
    // сияние вокруг — под корпусом, чтобы он читался тёмным силуэтом
    col(c, 0.5 * e, 1, 1); R.soft(q.mx, q.my, 42);
    R.color(0.02, 0.03, 0.05, 0.8); R.oval(X(0, 20), Y(0, 20), 10.4 * k, 10.4 * s, -13.5 * s, 13.5 * k);
    // стекло: бочонок, внутри пламя
    const flick = 0.5 * Math.sin(t * 13 + q.seed) + 0.5 * Math.sin(t * 21 + q.seed * 2), hot = mix(c, WHITE, 0.55), fx = 0.9 * flick - 5 * q.sv * 0.02;
    net('glass', 7, 7, (i, j, o) => {
      const u = i / 3 - 1, v = j / 6, w = 6.2 + 2.3 * Math.sin(Math.PI * v), y = 11.5 + 16.5 * v, x = u * w;
      const d = ((x - fx) / 5.2) ** 2 + ((y - 20.5) / 7.5) ** 2, core = Math.exp(-d * 1.3), edge = 1 - 0.5 * u * u;
      o[0] = X(x, y); o[1] = Y(x, y);
      for (let z = 0; z < 3; z++) o[2 + z] = 0.035 + 0.03 * z + e * edge * (0.42 * c[z] + 1.05 * hot[z] * core);
    });
    if (e > 0.05) { col(WHITE, Math.min(1.3, 1.1 * e), 0.95, 0.6); R.oval(X(fx, 20.4), Y(fx, 20.4), 1.9 * k, 1.9 * s, -(4.4 + 0.7 * flick) * s, (4.4 + 0.7 * flick) * k); }
    // прутья — по выпуклости стекла, и обруч посередине
    for (const u of [-0.98, -0.42, 0.42, 0.98]) {
      col(m, (u < 0 ? 0.62 : 0.4) * shine);
      const p = CV; for (let i = 0; i < 5; i++) { const v = i / 4, x = u * (6.4 + 2.4 * Math.sin(Math.PI * v)), y = 11 + 17.5 * v; p[i * 2] = X(x, y); p[i * 2 + 1] = Y(x, y); }
      stroke(p.subarray(0, 10), 0.85, 0.85);
    }
    { const p = CV; for (let i = 0; i < 7; i++) { const u = i / 3 - 1; p[i * 2] = X(8.7 * u, 20.6 + 1.5 * (1 - u * u)); p[i * 2 + 1] = Y(8.7 * u, 20.6 + 1.5 * (1 - u * u)); } col(m, 0.55 * shine); stroke(p.subarray(0, 14), 0.8, 0.8); }
    // купол, дно, кольцо
    net('cap', 4, 7, (i, j, o) => {
      const u = i / 3 - 1, v = j / 3, w = 9.6 * Math.sin((0.12 + 0.88 * v) * Math.PI / 2), y = 5 + 6.8 * v + 1.2 * v * (1 - u * u);
      const f = shine * (0.95 - 0.55 * u) * (0.7 + 0.45 * v) * (j === 3 ? 0.55 : 1);
      o[0] = X(u * w, y); o[1] = Y(u * w, y);
      for (let z = 0; z < 3; z++) o[2 + z] = m[z] * f + (j === 3 ? 0.3 * c[z] * e : 0);
    });
    col(m, 0.42 * shine); R.oval(X(0, 28.8), Y(0, 28.8), 6.9 * k, 6.9 * s, -2.4 * s, 2.4 * k);
    col(mix(m, c, 0.4), 0.8 * shine); R.oval(X(-0.6, 28), Y(-0.6, 28), 5.6 * k, 5.6 * s, -1.3 * s, 1.3 * k);
    col(m, 0.8 * shine); R.ring(X(0, 3), Y(0, 3), 3, 0.42);
    // в «Затонувшем городе» фонари обросли водорослями
    if (g.sea?.sea === 9) for (let i = 0; i < 3; i++) {
      const x = -4 + i * 4, l = 8 + 3 * i % 5, w = 2.4 * Math.sin(t * 1.4 + i + q.seed) - q.sv * 0.8;
      R.color(0.08, 0.36, 0.2, 0.95); stroke(bend(X(x, 29.5), Y(x, 29.5), X(x + w * 0.4, 29.5 + l * 0.5), Y(x + w * 0.4, 29.5 + l * 0.5), X(x + w, 29.5 + l), Y(x + w, 29.5 + l), 5), 1.3, 0.3);
    }
  }

  // ---------- Прожектор ----------
  function beacon(q, g) {
    const m = METAL[g.sea?.sea] || [0.42, 0.52, 0.66], c = q.c, e = q.e, ca = Math.cos(q.a), sa = Math.sin(q.a), low = ca * 0.45 + sa * 0.89 > 0 ? 1 : -1;
    const X = (x, y) => q.hx + x * ca - y * sa, Y = (x, y) => q.hy + x * sa + y * ca; // x — вдоль луча
    // основание и вилка
    R.color(0.02, 0.03, 0.05, 0.8); R.disc(q.x + q.side, q.y + (q.side ? 0 : 1), 11);
    col(m, 0.42); R.disc(q.x + q.side, q.y + (q.side ? 0 : 1), 9.6);
    col(m, 0.68); R.ring(q.x + q.side, q.y + (q.side ? 0 : 1), 9.6, 0.16);
    col(c, 0.4 * e, 1, 1); R.soft(X(13, 0), Y(13, 0), 34);
    // барабан: задняя крышка круглая, спереди раструб; два тёмных паза
    const P = [[-10, 0.6], [-9, 4.6], [-6.4, 7.2], [-2, 8.2], [-0.6, 7.4], [0.8, 8.4], [4, 8.6], [5.4, 7.8], [6.8, 9], [10.5, 10.4], [12, 10.4]];
    R.color(0.02, 0.03, 0.05, 0.75); R.oval(X(0.5, 0), Y(0.5, 0), 12.6 * ca, 12.6 * sa, -10.4 * sa, 10.4 * ca);
    net('drum', P.length, 7, (i, j, o) => {
      const u = i / 3 - 1, [x, r] = P[j], n = Math.sin(u * 1.35), groove = j === 4 || j === 7 ? 0.45 : 1, lid = j >= P.length - 2 ? 1.25 : 1;
      const f = (0.42 - 0.3 * n * low + 0.38 * Math.exp(-((n * low + 0.45) ** 2) * 9)) * groove * lid;
      o[0] = X(x, n * r); o[1] = Y(x, n * r);
      for (let z = 0; z < 3; z++) o[2 + z] = m[z] * f + (j === P.length - 1 ? 0.25 * c[z] * e : 0);
    });
    // ось вилки и линза
    col(m, 0.9); R.disc(q.hx, q.hy, 2.6); R.color(0.04, 0.05, 0.08, 1); R.disc(q.hx, q.hy, 1.2);
    col(mix(c, WHITE, 0.15), 0.25 + 0.7 * e); R.oval(X(12.6, 0), Y(12.6, 0), 3.4 * ca, 3.4 * sa, -9 * sa, 9 * ca);
    col(mix(c, WHITE, 0.7), Math.min(1.3, 0.2 + e)); R.oval(X(13, 0), Y(13, 0), 1.7 * ca, 1.7 * sa, -5.6 * sa, 5.6 * ca);
  }

  // ---------- Чаша с лавой ----------
  const ROCK = [0.24, 0.19, 0.19];
  function brazier(q, g, t) {
    const c = q.c, e = q.e, x = q.hx, y = q.hy;
    if (q.side) { R.color(0.02, 0.02, 0.03, 0.8); stroke(bend(q.x, q.y + 14, q.x + q.side * 9, q.y + 13, x, y + 5), 5, 4); col(ROCK, 0.7); stroke(bend(q.x, q.y + 14, q.x + q.side * 9, q.y + 13, x, y + 5), 3.8, 3); }
    else for (const d of [-1, 1]) { col([0.4, 0.34, 0.3], 0.7); stroke(bend(q.x + d * 5, q.y, q.x + d * 14, q.y + 12, x + d * 12, y - 2, 6), 1.3, 1.1); }
    col(c, 0.5 * e, 1, 1); R.soft(x, y - 8, 44);
    // чаша из базальта, из трещин светится лава
    net('bowl', 5, 9, (i, j, o) => {
      const u = i / 4 - 1, v = j / 4, w = 14.5 * Math.cos(v * 1.25), f = (0.95 - 0.5 * u * 0.8) * (1 - 0.45 * v);
      o[0] = x + u * w + (j === 0 ? 0 : 0.8 * Math.sin(i * 2.3 + j)); o[1] = y + 13 * v * (1 - 0.12 * u * u);
      for (let z = 0; z < 3; z++) o[2 + z] = ROCK[z] * 1.5 * f + (j === 0 ? 0.35 * c[z] * e : 0);
    });
    const crack = 0.55 + 0.25 * Math.sin(t * 2.1 + q.seed);
    col(c, crack * (0.35 + 0.65 * e), 0.95, 0.5);
    stroke(bend(x - 7, y + 2, x - 3, y + 5, x - 5, y + 9, 5), 1, 0.4); stroke(bend(x + 5, y + 1.5, x + 7, y + 5, x + 2, y + 10, 5), 1.1, 0.4); stroke(bend(x - 3, y + 5.5, x + 1, y + 5, x + 4.5, y + 6, 4), 0.7, 0.4);
    col(mix(c, WHITE, 0.25), 0.4 + 0.8 * e); R.oval(x, y - 0.4, 12.6, 0, 0, 3.1);
    col([1, 0.86, 0.5], 0.3 + 0.8 * e, 0.9); R.oval(x + Math.sin(t * 1.3 + q.seed), y - 0.2, 7.6, 0, 0, 1.7);
    // языки пламени и искры
    const tall = 0.55 + 0.45 * Math.min(1.6, e);
    for (const [dx, h, w, s] of [[-5.5, 13, 3.6, 0], [5, 14.5, 3.8, 2], [-0.4, 21, 5, 4]]) {
      const l = h * tall * (0.86 + 0.14 * Math.sin(t * 11 + q.seed + s)), lean = 3.2 * Math.sin(t * 5.3 + s + q.seed) - 1.5 * q.sv;
      const tongue = (k, ww) => { const p = bend(x + dx, y + 0.5, x + dx * 0.9 - lean * 0.6, y - l * 0.5 * k, x + dx * 0.5 + lean, y - l * k, 8); for (let i = 0; i < 8; i++) { const u = i / 7; BX[i] = p[i * 2]; BY[i] = p[i * 2 + 1]; BW[i] = ww * Math.sin(Math.PI * Math.min(1, 0.32 + 0.68 * u)) ** 0.9; BA[i] = 1 - 0.55 * u; } R.ribbon(BX, BY, BW, BA, 8); };
      col(c, 0.8 * e, 0.7, 0.8); tongue(1, w);
      col([1, 0.8, 0.42], 0.9 * Math.min(1.2, e), 0.8, 0.7); tongue(0.62, w * 0.55);
    }
    for (let i = 0; i < 4; i++) {
      const u = (t * (0.42 + 0.07 * i) + i * 0.27 + q.seed) % 1;
      col(mix(c, WHITE, 0.3), 1.1 * e, 0.9 * (1 - u) * Math.min(1, u * 6), 1); R.disc(x + 9 * Math.sin(i * 2.4 + q.seed + u * 4), y - 6 - 34 * u, 1.3 * (1 - 0.4 * u));
    }
  }

  // ---------- Актиния ----------
  // Щупальца с огоньками тянутся на свет музыки; заденешь — вздрогнет и вспыхнет
  function bloom(q, g, t) {
    const c = q.c, e = q.e, n = 11, shy = q.flare > 0.75 ? (1 - q.flare) * 4 : 1, len = lerp(17, 27, q.open) * lerp(0.55, 1, clamp(shy, 0, 1)), body = mix([0.42, 0.26, 0.62], c, 0.35);
    col(c, 0.42 * e, 1, 1); R.soft(q.mx, q.my, 44);
    for (let i = 0; i < n; i++) {
      const back = i & 1, u = i / (n - 1) * 2 - 1, a = q.a + u * 1.38, l = len * (back ? 0.82 : 1) * (1 - 0.18 * u * u), w = 0.3 * Math.sin(t * 1.5 + i * 1.7 + q.seed) - 0.05 * q.sv;
      const x1 = q.x + Math.cos(a) * l * 0.55, y1 = q.y + Math.sin(a) * l * 0.55, x2 = q.x + Math.cos(a + w) * l, y2 = q.y + Math.sin(a + w) * l;
      const x0 = q.x + Math.cos(a) * 2, y0 = q.y + Math.sin(a) * 2, tone = mix(q.pal[i % 3], c, 0.5);
      col(mix(body, tone, 0.35), (back ? 0.5 : 0.8) * (0.55 + 0.45 * Math.min(1.3, e)), 0.95); stroke(bend(x0, y0, x1, y1, x2, y2, 6), 3.4, 1.3);
      if (!back) { col(mix(tone, WHITE, 0.4), 0.55 * (0.4 + 0.6 * Math.min(1.3, e)), 0.6); stroke(bend(x0, y0, x1, y1, x2, y2, 6), 1, 0.5); }
      col(tone, 0.6 * e, 0.8, 1); R.soft(x2, y2, 7.5);
      col(mix(tone, WHITE, 0.5), 0.3 + 0.85 * e); R.disc(x2, y2, 1.9);
    }
    col(body, 0.5); R.disc(q.x, q.y, 9.5); col(body, 0.85); R.disc(q.x - 0.8, q.y - 1.2, 7.8); col(mix(body, c, 0.4), 0.6 + 0.4 * e); R.disc(q.x + Math.cos(q.a) * 2, q.y + Math.sin(q.a) * 2, 5.2);
    col(mix(c, WHITE, 0.5), 0.8 * e, 0.9, 0.7); R.soft(q.x + Math.cos(q.a) * 4, q.y + Math.sin(q.a) * 4, 6);
  }

  const DRAW = { shell, lantern, beacon, brazier, bloom };
  Lamps.draw = (g, t) => {
    if (!g.spots) return;
    R.lit(0);
    for (const q of g.spots) {
      const own = Lamps.KINDS[q.kind].own, c = q.c;
      Lamps.place(q);
      if (own) q.c = mix(c, q.col, own); // огонь остаётся огнём, когда луч уже зелёный
      R.zoom(q.x, q.y, Lamps.SIZE, () => DRAW[q.kind](q, g, t));
      q.c = c;
    }
  };

  // ---------- Свет ламп ----------
  // Источники в этом кадре — для каскадов (пол) и для верха кирпичей (renderer.js)
  const lights = [];
  Lamps.lights = (g, gloom) => {
    lights.length = 0;
    for (const q of g.spots) {
      const K = Lamps.KINDS[q.kind], wide = K.round ? R.dark : 0, s = q.light || (q.light = { col: [0, 0, 0] });
      const e = lerp(K.e, K.round || K.e, wide) * q.e * (1 - 0.72 * gloom) * (q.burn > 0 ? 1 + 1.3 * R.dark : 1);
      Lamps.place(q);
      if (e < 0.4) continue;
      s.x = q.bx; s.y = q.by; s.r = K.src; s.ang = q.a; s.gi = lerp(Lamps.GI, 1.2, wide); s.half = lerp(K.half * lerp(0.85, 1.1, q.open), Lamps.FULL, wide); s.soft = lerp(Lamps.SOFT, 1, wide);
      for (let i = 0; i < 3; i++) s.col[i] = q.c[i] ** 1.5 * e; // сам свет гуще, чем лампа: иначе у лампы пол выгорает добела
      lights.push(s);
    }
    if (g.boss && g.boss.lights) for (const s of g.boss.lights()) lights.push(s); // взгляд Горгоны
    return lights;
  };
  // Дымка луча — на полу, под кирпичами
  Lamps.beams = (g, t, gloom) => {
    const k = (R.gi ? 0.17 : 0.24) * (1 + 0.25 * gloom); // в полутьме луч только виднее
    const dark = Lamps.gloom(g);
    if (dark > 0.02) for (const b of g.balls) if (!b.grip?.hide) { // мяч в темноте — с ореолом, как фонарь ныряльщика
      const c = g.ablaze(b) ? [1, 0.45, 0.15] : [0.2, 0.62, 0.85];
      col(c, 0.12 * dark, 1, 1); R.soft(b.x, b.y, 240); col(c, 0.12 * dark, 1, 1); R.soft(b.x, b.y, 105);
    }
    for (const q of g.spots) {
      const K = Lamps.KINDS[q.kind];
      if (q.e < 0.03) continue;
      if (K.round && dark > 0.02) { const h = k * dark * Math.min(1.4, q.e); col(q.c, 0.42 * h, 1, 1); R.soft(q.bx, q.by, 210); col(q.c, 0.3 * h, 1, 1); R.soft(q.bx, q.by, 90); }
      col(q.c, k * q.e * (q.burn > 0 ? 1 + 0.8 * dark : 1), 1, 1);
      R.beam(q.bx, q.by, q.a, K.half * lerp(0.85, 1.1, q.open), 480, t * 0.5 + q.seed);
    }
  };

  // ---------- Взвесь ----------
  // Мельчайший планктон висит в воздухе и виден, только когда на него падает свет: в луче искрится, в тени пропадает
  const MOTES = 64, mote = Array.from({ length: MOTES }, (_, i) => [U.hash(i, 1, 5), U.hash(i, 2, 5), U.hash(i, 3, 5), U.hash(i, 4, 5)]);
  Lamps.motes = (g, t) => {
    if (!R.gi) return;
    for (const [a, b, c, d] of mote) {
      const x = 16 + (((a * 688 + 9 * t * (c - 0.5) + 26 * Math.sin(t * 0.21 + d * 30)) % 688) + 688) % 688, y = 80 + (((b * 780 - 7 * t * (0.3 + d) + 16 * Math.sin(t * 0.33 + a * 40)) % 780) + 780) % 780;
      R.lit(1); R.color(0.85, 0.95, 1, 0.34 * (0.6 + 0.4 * Math.sin(t * (0.8 + c) + d * TAU)), 1); R.disc(x, y, 0.9 + 1.2 * c * c);
    }
    R.lit(0);
  };

  // ---------- Темнота ----------
  // Пелена — для графики без расчёта света и для этажа Удильщика в «Часовой башне»: сетка поверх поля, у каждой точки
  // своя густота. holes — проталины: x, y, радиус, сила подряд
  const GX = 25, GY = 34, STEP = 30, X0 = -24, Y0 = 40, XY = new Float32Array(GX * GY * 2), INK = new Float32Array(GX * GY * 4), Q = new Int32Array((GX - 1) * (GY - 1) * 4);
  for (let j = 0, q = 0; j < GY; j++) for (let i = 0; i < GX; i++) {
    const p = j * GX + i;
    XY[p * 2] = X0 + i * (768 / (GX - 1)); XY[p * 2 + 1] = Y0 + j * STEP;
    if (i < GX - 1 && j < GY - 1) { Q[q++] = p; Q[q++] = p + 1; Q[q++] = p + GX + 1; Q[q++] = p + GX; }
  }
  Lamps.veil = (holes, k) => {
    for (let p = 0; p < GX * GY; p++) {
      const x = XY[p * 2], y = XY[p * 2 + 1];
      let v = 1;
      for (let i = 0; i < holes.length; i += 4) {
        const dx = x - holes[i], dy = y - holes[i + 1], r = holes[i + 2], d = (dx * dx + dy * dy) / (r * r);
        if (d < 1) v *= 1 - holes[i + 3] * (1 - d) * (1 - d);
      }
      const e = clamp((y - 40) / 60, 0, 1) * clamp((980 - y) / 120, 0, 1); // к небу и воде тает
      INK[p * 4] = 0.004; INK[p * 4 + 1] = 0.008; INK[p * 4 + 2] = 0.03; INK[p * 4 + 3] = k * v * e;
    }
    R.mesh(XY, INK, Q, Q.length);
  };
  const holes = [];
  function veil(g, k) {
    holes.length = 0;
    for (const b of g.balls) holes.push(b.x, b.y, 240, 1);
    holes.push(g.paddle.x, g.paddle.y, 170, 0.9);
    for (const q of g.spots) if (q.e > 0.2) holes.push(q.bx, q.by, 340, 0.95 * Math.min(1, q.e));
    for (const s of g.shots) holes.push(s.x, s.y, 60, 0.8);
    for (const w of g.waves) holes.push(w.x, w.y, w.r * 1.2, 1 - w.t / w.max);
    for (const e of g.explQ) if (e.k) holes.push(e.x, e.y, 90, 0.7);
    for (const u of g.powerups) holes.push(u.x, u.y, 60, 0.7);
    Lamps.veil(holes, 0.93 * k);
  }
  // Камень, который помнит свет: края светятся, к середине гаснут
  const COLD = [0.16, 0.8, 1];
  function ember(k, a, t) {
    const n = k.n, wo = k.world, wi = k.worldIn, c = mix(k.color, COLD, 0.55);
    a *= 0.92 + 0.08 * Math.sin(t * 3 + k.phase);
    for (let i = 0; i < n; i++) {
      const j = i + 1 < n ? i + 1 : 0;
      col(c, 0.95 * a, 1, 1); col2(c, 0.36 * a, 1, 1);
      R.quadG(wo[i * 2], wo[i * 2 + 1], wo[j * 2], wo[j * 2 + 1], wi[j * 2], wi[j * 2 + 1], wi[i * 2], wi[i * 2 + 1]);
    }
    col(c, 0.36 * a, 1, 1); col2(c, 0.16 * a, 1, 1); R.polyShade(wi, k.x, k.y, 0, 0, 0);
  }
  Lamps.over = (g, t) => {
    const d = g.dark, k = Lamps.gloom(g);
    if (!d || k < 0.01) return;
    R.lit(0);
    if (!R.gi) veil(g, k);
    if (d.kind === 'glow') for (const b of g.bricks) if (b.alive && !b.ghost && b.glow > 0.03 && b.show >= 1) ember(b, Math.min(1, b.glow) * k, t);
  };
})(window.AK);
