'use strict';
// Рисунок машин из gear.js: печь и лава, пресс, принтер, пушка, корка на ракетке; вентилятор (fan.js) и бамперы (bumper.js). Всё рисуется примитивами R в местных
// координатах (at): единица — пиксель обычного размера, на телефоне машины крупнее.
(function (AK) {
  const { U, R, Gear } = AK;
  const { clamp, lerp, TAU } = U;
  const LX = -0.45, LY = -0.89, T = 72, L = 16, RX = 704;
  let ox = 0, oy = 0, oc = 1, os = 0, sc = 1;
  const at = (x, y, a, s) => { ox = x; oy = y; oc = Math.cos(a) * s; os = Math.sin(a) * s; sc = s; };
  const X = (u, v) => ox + u * oc - v * os, Y = (u, v) => oy + u * os + v * oc;
  const disc = (u, v, r) => R.disc(X(u, v), Y(u, v), r * sc), soft = (u, v, r) => R.soft(X(u, v), Y(u, v), r * sc), ring = (u, v, r, k) => R.ring(X(u, v), Y(u, v), r * sc, k);
  const line = (a, b, c, d, w) => R.line(X(a, b), Y(a, b), X(c, d), Y(c, d), w * sc);
  const box = (x, y, w, h) => R.quad(X(x, y), Y(x, y), X(x + w, y), Y(x + w, y), X(x + w, y + h), Y(x + w, y + h), X(x, y + h), Y(x, y + h));
  const boxG = (x, y, w, h) => R.quadG(X(x, y), Y(x, y), X(x + w, y), Y(x + w, y), X(x + w, y + h), Y(x + w, y + h), X(x, y + h), Y(x, y + h)); // color сверху, color2 снизу
  const pts = v => { const o = new Array(v.length); for (let i = 0; i < v.length; i += 2) { o[i] = X(v[i], v[i + 1]); o[i + 1] = Y(v[i], v[i + 1]); } return o; };
  const oval = (u, v, rx, ry, n = 24) => { const o = []; for (let i = 0; i < n; i++) { const a = (i / n) * TAU; o.push(u + Math.cos(a) * rx, v + Math.sin(a) * ry); } return pts(o); };
  const shade = (v, u, w, k) => R.polyShade(v, X(u, w), Y(u, w), LX, LY, k);
  const metal = () => { R.lit(R.gi ? 0.62 : 0); };
  const hash = n => { const s = Math.sin(n * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); };
  // Цвет раскалённого металла: 0 — тёмный, 1 — жёлто-белый
  const hot = (h, out = [0, 0, 0]) => { out[0] = Math.min(1.1, 0.14 + h * 1.7); out[1] = Math.max(0.1, h * h * 0.95); out[2] = 0.1 + Math.max(0, h - 0.75) * 1.6; return out; };
  const bolt = (u, v, r = 2) => { R.color(0.03, 0.03, 0.06, 0.8); disc(u + 0.5, v + 0.8, r * 1.25); R.color(0.82, 0.86, 0.95, 1); disc(u, v, r); R.color(0.35, 0.38, 0.46, 1); disc(u + 0.3, v + 0.4, r * 0.5); };

  // ---------- Печь ----------
  function pipe(g, t) { // за кирпичами, от потолка до печи; остаётся висеть и тогда, когда печь разбита
    at(g.x, T, 0, g.q);
    const on = !g.k.alive, len = (g.y - T) / g.q - (on ? 10 : 8), n = Math.floor((len - 12) / 34), full = on ? clamp(g.pour / 3, 0, 1) : g.pour > 0 ? 1 : g.heat;
    metal();
    R.color(0.03, 0.03, 0.05, 1); box(-17, -2, 34, len + 1);
    R.color(0.16, 0.17, 0.22, 1); box(-15.5, 0, 31, len);
    R.color(0.5, 0.54, 0.63, 1); box(-9, 0, 5, len);
    R.color(0.1, 0.1, 0.14, 1); box(7, 0, 8.5, len);
    R.color(0.3, 0.32, 0.4, 1); box(-21, 0, 42, 7); R.color(0.62, 0.67, 0.78, 1); box(-21, 0, 42, 1.6);
    for (const u of [-16, 16]) bolt(u, 3.8, 1.8);
    // стыки с окошками: чем горячее печь, тем больше их горит
    for (let i = 0; i < n; i++) {
      const y = 24 + i * 34, h = clamp(full * n - (n - 1 - i), 0, 1);
      metal();
      R.color(0.05, 0.05, 0.08, 1); box(-19, y - 5, 38, 11); R.color(0.3, 0.32, 0.4, 1); box(-18, y - 4, 36, 9); R.color(0.62, 0.67, 0.78, 1); box(-18, y - 4, 36, 1.5);
      R.color(0.03, 0.02, 0.03, 1); disc(0, y + 12, 6.2);
      R.lit(0);
      if (h > 0.02) { R.color(1, 0.4, 0.07, 0.4 * h, 1); soft(0, y + 12, 16); }
      R.color(0.2 + 0.85 * h, 0.05 + 0.5 * h, 0.03 + 0.1 * h, 1); disc(0, y + 12, 4.6);
    }
    R.lit(0);
    if (!on) return;
    // рваный край трубы: из него льётся
    R.color(0.16, 0.17, 0.22, 1); for (let i = 0; i < 5; i++) R.poly(pts([-15.5 + i * 6.2, len - 0.5, -9.3 + i * 6.2, len - 0.5, -12.6 + i * 6.2 + hash(i) * 2, len + 3 + hash(i + 3) * 5]));
    const k = clamp(g.pour / 1.5, 0, 1), f = 0.85 + 0.15 * Math.sin(t * 9);
    R.color(1, 0.4, 0.08, 0.25 + 0.55 * k * f, 1); soft(0, len, 34);
    R.color(1, 0.5 + 0.3 * k, 0.12, 0.35 + 0.65 * k); R.poly(oval(0, len - 1, 11, 4, 14));
  }
  function forge(g, k, t, s) {
    const top = k.local[1] / g.q, bot = k.local[7] / g.q, hurt = 1 - k.hp / k.maxHp, mid = (top + bot) / 2, f = 0.82 + 0.12 * Math.sin(t * 8.3 + g.seed) + 0.06 * Math.sin(t * 21);
    const boil = k.pz ? 0 : g.pour > 0 ? 1 : clamp((g.heat - 0.6) / 0.4, 0, 1); // вот-вот перельётся: дрожит и светит ярче
    at(k.x, k.y - 1.6 * boil * Math.abs(Math.sin(t * 17)) * g.q, 0.012 * boil * Math.sin(t * 31), g.q * s);
    const jx = hurt > 0.5 || boil > 0.3 ? 0.7 * Math.sin(t * 47) : 0;
    R.color(1, 0.35, 0.06, (0.2 + 0.2 * Math.max(hurt, boil)) * f, 1); soft(0, mid + 6, 78 + 22 * boil);
    metal();
    const body = d => pts([-46 - d, top - d, 46 + d, top - d, 46 + d, top + (bot - top) * 0.63 + d * 0.4, 29 + d * 0.6, bot + d, -29 - d * 0.6, bot + d, -46 - d, top + (bot - top) * 0.63 + d * 0.4].map((v, i) => (i % 2 ? v : v + jx)));
    R.color(0.02, 0.02, 0.04, 1); R.poly(body(1.6));
    R.color(0.2, 0.19, 0.24, 1); R.color2(0.5, 0.48, 0.55, 1); shade(body(0), -14, top + 12, 0.5);
    R.color(0.1, 0.1, 0.14, 1); box(-46, top + 9, 92, 1.6);
    R.color(0.36, 0.37, 0.45, 1); box(-46, top, 92, 8.5); R.color(0.72, 0.76, 0.86, 0.9); box(-46, top, 92, 1.5);
    for (const u of [-39, -23, 23, 39]) bolt(u, top + 5, 1.9);
    for (const d of [-1, 1]) { R.color(0.1, 0.1, 0.14, 1); line(d * 36, top + 12, d * 27, bot - 4, 3.4); R.color(0.5, 0.52, 0.6, 1); line(d * 35.2, top + 12, d * 26.2, bot - 4, 1.4); }
    R.lit(0);
    // топка за решёткой
    const y = mid + 4;
    R.color(0.05, 0.02, 0.02, 1); R.poly(oval(0, y, 23.5, 14.5));
    R.color(1.05, 0.28 * f, 0.04, 1); R.color2(1.15, 0.86 * f, 0.3, 1); shade(oval(0, y, 21, 12.4), 0, y + 5, 0);
    for (let i = 0; i < 4; i++) { const u = -12 + i * 8, h = 7 + 5 * Math.sin(t * (7 + i) + i * 2.1); R.color(1.1, 0.95, 0.45, 0.85); R.poly(pts([u - 3.4, y + 9, u + 3.4, y + 9, u + 1.2 * Math.sin(t * 9 + i), y + 6 - h])); }
    R.color(1, 0.5, 0.1, 0.5 * f, 1); soft(0, y, 34);
    metal();
    for (let i = -2; i <= 2; i++) { const l = 12.6 * Math.sqrt(1 - (i * 8 / 23) ** 2); R.color(0.1, 0.09, 0.11, 1); line(i * 8, y - l, i * 8, y + l, 2.8); R.color(0.42, 0.4, 0.45, 1); line(i * 8 - 0.7, y - l, i * 8 - 0.7, y + l, 0.9); }
    { const v = oval(0, y, 23, 14); R.color(0.46, 0.46, 0.54, 1); for (let i = 0; i < v.length; i += 2) { const j = (i + 2) % v.length; R.line(v[i], v[i + 1], v[j], v[j + 1], 2.4 * sc); } }
    R.lit(0);
    if (g.pour > 0) { const e = clamp(g.pour / 0.4, 0, 1); R.color(1, 0.42, 0.08, 0.7 * e * f, 1); soft(0, bot + 2, 42); R.color(1, 0.72, 0.2, e); R.poly(oval(0, bot + 1, 13, 4.5, 14)); }
    // из носка сочится, из трещин светит — тем ярче, чем ближе к концу
    R.color(1, 0.45 + 0.2 * boil, 0.08, 0.5 + 0.5 * Math.max(hurt, boil)); R.poly(oval(0, bot - 1, 17, 2.6 + 1.6 * boil, 12));
    for (const c of k.cracks) for (let i = 0; i + 3 < c.length; i += 2) {
      const a = [k.x + c[i] * s, k.y + c[i + 1] * s, k.x + c[i + 2] * s, k.y + c[i + 3] * s];
      R.color(1, 0.3, 0.05, 0.5, 1); R.line(a[0], a[1], a[2], a[3], 6 * g.q);
      R.color(1.1, 0.7 * f, 0.2, 1); R.line(a[0], a[1], a[2], a[3], 1.8 * g.q);
    }
    if (k.flash > 0) { R.color(1, 1, 1, k.flash * 0.55, 1); R.poly(body(0)); }
  }
  // Лава: капли идут друг за другом, соседние соединены перемычкой — выходит сплошная струя. Рисуется слоями: сперва
  // тёмная кромка у всей струи, потом жар, потом сердцевина
  const JOIN = 30; // px: дальше струя рвётся на капли
  function layer(D, grow, k, col) {
    for (let i = 0; i < D.length; i++) {
      const d = D[i], r = d.r * k + grow, h = Math.max(0, 1 - d.t * 0.15), a = clamp((11 - d.t) / 1.5, 0, 1);
      col(h, a);
      R.disc(d.x, d.y, r);
      const e = D[i - 1];
      if (e && r > 1 && Math.abs(e.x - d.x) + Math.abs(e.y - d.y) < JOIN * 1.4 && (e.x - d.x) ** 2 + (e.y - d.y) ** 2 < JOIN * JOIN) R.line(e.x, e.y, d.x, d.y, r + e.r * k + grow);
      else if (d.vy > 150) R.tri(d.x - r * 0.9, d.y, d.x + r * 0.9, d.y, d.x - d.vx * 0.05, d.y - r - d.vy * 0.05); // хвост оторвавшейся капли
    }
  }
  function flow(g, t) {
    if (g.bare && AK.GeodeDraw.lava(g, t)) return;
    if (!g.drops.length) return;
    R.lit(0);
    const D = g.drops;
    if (!R.gi) for (let i = 0; i < D.length; i += 3) { const d = D[i]; R.color(1, 0.36, 0.06, 0.13, 1); R.soft(d.x, d.y, d.r * 6); }
    layer(D, 1.6, 1, (h, a) => R.color(0.26, 0.035, 0.02, a));
    layer(D, 0, 1, (h, a) => R.color(0.72 + 0.16 * h, 0.1 + 0.1 * h, 0.02, a));
    layer(D, 0, 0.68, (h, a) => R.color(0.95, 0.27 + 0.2 * h, 0.03, a * (0.55 + 0.45 * h)));
    layer(D, 0, 0.3, (h, a) => R.color(1, 0.6 + 0.25 * h, 0.16 + 0.2 * h, a * h));
    // остывшие корочки плывут по струе
    for (let i = 0; i < D.length; i += 3) {
      const d = D[i], a = d.ph + d.t * 2, r = d.r * (0.35 + 0.25 * (i % 2)), q = d.r * 0.4 * Math.sin(d.ph * 7);
      R.color(0.2, 0.035, 0.03, 0.8 * clamp((11 - d.t) / 1.5, 0, 1));
      R.poly([d.x + q + Math.cos(a) * r, d.y + Math.sin(a) * r, d.x + q + Math.cos(a + 2.2) * r * 0.8, d.y + Math.sin(a + 2.2) * r * 0.8, d.x + q + Math.cos(a + 4) * r, d.y + Math.sin(a + 4) * r]);
    }
  }
  function stone(s) {
    const v = [], w = [], n = 7;
    for (let i = 0; i < n; i++) { const a = s.a + (i / n) * TAU, r = s.r * (0.82 + 0.36 * hash(i + s.id)); v.push(s.x + Math.cos(a) * r, s.y + Math.sin(a) * r); w.push(s.x - s.r * 0.14 + Math.cos(a) * r * 0.62, s.y - s.r * 0.2 + Math.sin(a) * r * 0.62); }
    if (s.lie) { R.color(0, 0.01, 0.02, 0.45); R.soft(s.x + 2, s.y + 3, s.r * 2); }
    if (s.hot > 0) { R.color(1, 0.35, 0.06, 0.5 * s.hot, 1); R.soft(s.x, s.y, s.r * 3); }
    R.color(0.1 + 0.6 * s.hot, 0.1 + 0.08 * s.hot, 0.12, 1); R.poly(v);
    R.color(0.25 + 0.7 * s.hot, 0.25 + 0.2 * s.hot, 0.28, 1); R.poly(w);
    if (s.hot > 0) { R.color(1, 0.6, 0.15, s.hot, 1); R.line(s.x, s.y, v[0], v[1], 1.2); R.line(s.x, s.y, v[6], v[7], 1.2); }
  }
  // Корка на ракетке: тёмные плиты с раскалёнными швами
  Gear.crust = (p, t) => {
    if (!(p.crust > 0)) return;
    const a = clamp(p.crust / 0.8, 0, 1), n = 8, w = p.hw + p.r * 0.7, q = p.r / 11, rise = 5 * q * a;
    R.lit(0);
    R.color(1, 0.35, 0.05, (0.3 + 0.08 * Math.sin(t * 9)) * a, 1); R.soft(p.x - w * 0.5, p.y - p.r, 40 * q); R.soft(p.x + w * 0.5, p.y - p.r, 40 * q);
    R.color(1.05, 0.42 + 0.12 * Math.sin(t * 6), 0.06, a); R.rect(p.x - w, p.y - p.r - rise * 0.35, 2 * w, p.r * 1.25);
    for (let i = 0; i < n; i++) {
      const x0 = p.x - w + (2 * w * i) / n + 1.3 * q, x1 = p.x - w + (2 * w * (i + 1)) / n - 1.3 * q, y0 = p.y - p.r - rise * (0.6 + 0.8 * hash(i)), y1 = p.y + p.r * (0.1 + 0.5 * hash(i + 7)), m = (hash(i + 3) - 0.5) * 5 * q;
      R.color(0.06, 0.04, 0.05, a); R.quad(x0, y0 + 2 * q, x1, y0 + 1.2 * q * hash(i + 5), x1 + m, y1, x0 + m, y1 - 2 * q);
      R.color(0.3, 0.24, 0.24, a); R.quad(x0 + 1.5 * q, y0 + 2.4 * q, x1 - 1.5 * q, y0 + 2 * q, x1 - 3 * q, y0 + 5 * q, x0 + 3 * q, y0 + 5.4 * q);
    }
  };

  // ---------- Пресс ----------
  function rails(g, t) {
    const h = g.h / 2 + (g.k.pz ? 2 : 4), d = g.dir, x0 = d > 0 ? L + 40 * g.q : RX - 40 * g.q, x1 = d > 0 ? RX : L;
    R.lit(0);
    R.color(0, 0.004, 0.012, 0.42); R.rect(Math.min(x0, x1), g.y - h, Math.abs(x1 - x0), h * 2);
    metal();
    for (const s of [-1, 1]) {
      R.color(0.13, 0.15, 0.21, 1); R.rect(Math.min(x0, x1), g.y + s * h - 1.8, Math.abs(x1 - x0), 3.6);
      R.color(0.48, 0.55, 0.68, 0.9); R.rect(Math.min(x0, x1), g.y + s * h - 1.8, Math.abs(x1 - x0), 1.1);
    }
    R.lit(0);
    // стрелки бегут туда, куда толкает, — ярче, когда пресс накалился
    if (!g.bricks.length || g.k.pz) return;
    for (let i = 0, n = 9; i < n; i++) {
      const f = ((i + t * (0.25 + 0.5 * g.heat)) % n) / n, x = lerp(x0, x1, f), a = Math.sin(f * Math.PI) * (0.18 + 0.4 * g.heat);
      R.color(1, 0.62, 0.2, a, 1); R.line(x - d * 5, g.y - 7, x + d * 3, g.y, 2.2); R.line(x + d * 3, g.y, x - d * 5, g.y + 7, 2.2);
    }
  }
  function pusher(g, k, t, s) {
    const c = hot(g.phase === 'push' ? 1 : g.heat * 0.95), d = g.dir, h = k.local[5] / g.q, shake = g.heat > 0.8 && g.phase === 'heat' ? (g.heat - 0.8) * 5 * Math.sin(t * 71) : 0;
    at(k.x, k.y + shake, 0, g.q * s);
    // шток-телескоп: три колена до плиты
    if (g.ext > 0) {
      metal();
      const len = g.ext / g.q + 2;
      for (let i = 0; i < 3; i++) {
        const u0 = 20 + (len * i) / 3, l = len / 3 + (i < 2 ? 2 : 0), r = 8 - i * 1.9;
        R.color(0.05, 0.06, 0.1, 1); box(d > 0 ? u0 : -u0 - l, -r - 1, l, 2 * r + 2);
        R.color(0.86, 0.91, 1, 1); R.color2(0.3, 0.34, 0.44, 1); boxG(d > 0 ? u0 : -u0 - l, -r, l, 2 * r);
        R.color(0.95, 0.75, 0.2, 1); box(d * (u0 + l) - 1.6, -r - 1, 3.2, 2 * r + 2);
      }
      R.lit(0);
    }
    if (g.heat > 0.3) { R.color(1, 0.4, 0.08, 0.4 * (g.heat - 0.3), 1); soft(d * 6, 0, 54); }
    metal();
    R.color(0.02, 0.02, 0.05, 1); box(-21, -h - 1.4, 42, 2 * h + 2.8);
    R.color(0.4, 0.45, 0.56, 1); R.color2(0.15, 0.17, 0.23, 1); boxG(-20, -h, 40, 2 * h);
    R.color(0.72, 0.79, 0.92, 1); box(-20, -h, 40, 1.8);
    R.color(0.1, 0.11, 0.16, 1); box(-15, -h + 5, 25 + 4, 2 * h - 10);
    R.lit(0);
    if (k.pz) { // сейф: цвет лампы, и столько огоньков, на сколько клеток ряд уже сдвинут
      const gc = AK.Puzzle.GROUP[k.pz.group], e = 0.6 + 0.4 * Math.max(g.heat, k.flash);
      R.color(gc[0], gc[1], gc[2], 0.3 + 0.5 * g.heat, 1); soft(0, 0, 40);
      for (let i = 0; i < g.steps; i++) {
        const u = d * (-10.5 + i * 7), on = i <= g.n;
        R.color(0.01, 0.01, 0.03, 1); box(u - 2.7, -h + 7, 5.4, 2 * h - 14);
        R.color(gc[0] * (on ? e : 0.16), gc[1] * (on ? e : 0.16), gc[2] * (on ? e : 0.16), 1); box(u - 1.8, -h + 8, 3.6, 2 * h - 16);
      }
    } else { // спираль: греется
      for (let i = 0; i < 4; i++) { const u = -11 + i * 7; R.color(0.02, 0.01, 0.02, 1); line(u, -h + 6, u, h - 6, 5.4); R.color(c[0], c[1], c[2], 1); line(u, -h + 7, u, h - 7, 3.6); if (g.heat > 0.55) { R.color(1.1, 0.85, 0.5, (g.heat - 0.55) * 1.8); line(u, -h + 9, u, h - 9, 1.3); } }
    }
    metal();
    for (const [u, v] of [[-17.2, -h + 3.4], [17.2, -h + 3.4], [-17.2, h - 3.4], [17.2, h - 3.4]]) bolt(u, v, 1.6);
    R.lit(0);
    if (k.flash > 0) { R.color(1, 1, 1, k.flash * 0.5, 1); box(-20, -h, 40, 2 * h); }
  }
  function ram(g, k, s) {
    const h = k.local[5] / g.q, d = g.dir, w = 7;
    at(k.x, k.y, 0, g.q * s);
    metal();
    R.color(0.02, 0.02, 0.04, 1); box(-w - 1, -h - 1, 2 * w + 2, 2 * h + 2);
    R.color(0.95, 0.72, 0.12, 1); box(-w, -h, 2 * w, 2 * h);
    R.color(0.08, 0.07, 0.08, 1); // косые полосы
    for (let v = -h; v < h - 1; v += 9) R.poly(pts([-w, v + 4.5, w, v, w, Math.min(h, v + 4.5), -w, Math.min(h, v + 9)]));
    R.color(0.9, 0.95, 1, 1); R.color2(0.45, 0.5, 0.62, 1); boxG(d > 0 ? w - 4 : -w, -h, 4, 2 * h);
    R.lit(0);
    if (g.heat > 0.4) { R.color(1, 0.45, 0.1, 0.55 * (g.heat - 0.4), 1); box(-w, -h, 2 * w, 2 * h); }
    if (k.flash > 0) { R.color(1, 1, 1, k.flash * 0.6, 1); box(-w, -h, 2 * w, 2 * h); }
  }

  // ---------- Принтер ----------
  const MINT = [0.25, 1, 0.85];
  function maker(g, k, t, s) {
    at(k.x, k.y, 0, g.q * s);
    const TEAL = g.tint || MINT, work = !!g.job, pu = 0.6 + 0.4 * Math.sin(t * (work ? 14 : 3));
    R.color(TEAL[0], TEAL[1], TEAL[2], 0.16 + 0.12 * pu, 1); soft(0, 0, 72);
    metal();
    R.color(0.02, 0.03, 0.06, 1); disc(0, 0, 31.4);
    // зубчатый обод крутится, быстрее — когда печатает
    g.rot = (g.rot || 0) + (work ? 0.045 : 0.012);
    R.color(0.34, 0.4, 0.52, 1);
    for (let i = 0; i < 12; i++) { const a = g.rot + (i / 12) * TAU, b = 0.13; R.poly(pts([Math.cos(a - b * 1.3) * 24, Math.sin(a - b * 1.3) * 24, Math.cos(a - b) * 30, Math.sin(a - b) * 30, Math.cos(a + b) * 30, Math.sin(a + b) * 30, Math.cos(a + b * 1.3) * 24, Math.sin(a + b * 1.3) * 24])); }
    R.color(0.24, 0.29, 0.4, 1); R.color2(0.72, 0.8, 0.95, 1); shade(oval(0, 0, 25.5, 25.5, 28), -7, -10, 0.35);
    R.color(0.05, 0.07, 0.12, 1); disc(0, 0, 18.5);
    R.lit(0);
    // сколько ещё ударов — столько горит секторов
    for (let i = 0; i < k.maxHp; i++) {
      const a0 = -Math.PI / 2 + ((i + 0.08) / k.maxHp) * TAU, a1 = -Math.PI / 2 + ((i + 0.92) / k.maxHp) * TAU, on = i < k.hp;
      if (on) R.color(TEAL[0] * 0.9, TEAL[1], TEAL[2], 1); else R.color(0.3, 0.08, 0.08, 1);
      for (let j = 0; j < 5; j++) { const a = lerp(a0, a1, j / 5), b = lerp(a0, a1, (j + 1) / 5); line(Math.cos(a) * 21.8, Math.sin(a) * 21.8, Math.cos(b) * 21.8, Math.sin(b) * 21.8, 3); }
    }
    // печатающая головка смотрит туда, где работает
    const a = g.job ? g.aim : g.rot * 1.7, c = Math.cos(a), z = Math.sin(a);
    R.color(0.55, 0.64, 0.8, 1); R.poly(pts([-z * 6 - c * 4, c * 6 - z * 4, c * 16 - z * 2.6, z * 16 + c * 2.6, c * 16 + z * 2.6, z * 16 - c * 2.6, z * 6 - c * 4, -c * 6 - z * 4]));
    R.color(TEAL[0], TEAL[1], TEAL[2], 0.6 + 0.4 * pu); R.sphere(X(0, 0), Y(0, 0), 8.4 * sc);
    R.color(0.5 + TEAL[0] / 2, 0.5 + TEAL[1] / 2, 0.5 + TEAL[2] / 2, 0.7 * pu, 1); soft(0, 0, 22);
    R.color(1, 1, 1, 0.9); disc(-2.4, -3, 2);
    for (const q of k.cracks) for (let i = 0; i + 3 < q.length; i += 2) { R.color(0.02, 0.03, 0.05, 0.9); R.line(k.x + q[i] * s, k.y + q[i + 1] * s, k.x + q[i + 2] * s, k.y + q[i + 3] * s, 1.8 * g.q); }
    if (k.flash > 0) { R.color(1, 1, 1, k.flash * 0.6, 1); disc(0, 0, 30); }
  }
  // Кирпич, который сейчас печатается: каркас, наполовину залитый, и яркая строка; к нему — луч от головки
  function printing(g, t) {
    if (!g.job || !g.job.k.alive) return;
    const TEAL = g.tint || MINT, k = g.job.k, f = k.printing, w = g.bw / 2, h = g.bh / 2, y = k.y + h - 2 * h * f, c = k.color, sx = k.x + w * 0.92 * Math.sin(t * 31);
    const x0 = g.x + Math.cos(g.aim) * 16 * g.q, y0 = g.y + Math.sin(g.aim) * 16 * g.q;
    R.lit(0);
    R.color(c[0] * 0.55, c[1] * 0.55, c[2] * 0.55, 0.85); R.rect(k.x - w, y, 2 * w, k.y + h - y);
    { const x0 = k.x - w, x1 = k.x + w, y0 = k.y - h, y1 = k.y + h, { rim } = AK.Rays; rim(x0, y0, x1, y0, t, TEAL, 0.6); rim(x1, y0, x1, y1, t, TEAL, 0.6); rim(x1, y1, x0, y1, t, TEAL, 0.6); rim(x0, y1, x0, y0, t, TEAL, 0.6); }
    for (const d of [-0.62, 0, 0.62]) AK.Rays.beam(x0, y0, k.x + w * d, y, t, { col: TEAL, w0: 2, w1: w * 0.42, a: 0.2, amp: 2, hot: 0.2, strands: 0, step: 12, seed: d * 5 });
    AK.Rays.beam(x0, y0, sx, y, t, { col: TEAL, w0: 2.4, w1: 3.2, a: 0.9, amp: 3, strands: 1, step: 10 });
    R.color(1, 1, 1, 0.95, 1); R.line(k.x - w, y, k.x + w, y, 2);
    R.color(TEAL[0], TEAL[1], TEAL[2], 0.9, 1); R.soft(sx, y, 13);
  }

  // ---------- Пушка ----------
  function cannon(g, k, t, s) {
    at(k.x, k.y, 0, g.q * s);
    const ready = !g.cool && !g.ball, load = !!g.ball, c = load ? [1, 0.75, 0.25] : ready ? [0.25, 0.9, 1] : [0.9, 0.25, 0.2], pu = 0.6 + 0.4 * Math.sin(t * (load ? 12 : 3.4));
    R.color(c[0], c[1], c[2], 0.2 + 0.14 * pu, 1); soft(0, 0, 66);
    metal();
    R.color(0.02, 0.03, 0.06, 1); disc(0, 0, 29.4);
    R.color(0.22, 0.26, 0.36, 1); R.color2(0.62, 0.7, 0.86, 1); shade(oval(0, 0, 28, 28, 28), -8, -11, 0.35);
    R.color(0.07, 0.09, 0.15, 1); disc(0, 0, 22.5);
    for (let i = 0; i < 8; i++) { const a = (i / 8) * TAU + 0.39; bolt(Math.cos(a) * 25.2, Math.sin(a) * 25.2, 1.6); }
    R.lit(0);
    // обод: полный — готова, растёт — остывает
    const full = ready || load ? 1 : 1 - g.cool / Gear.COOL, n = 24;
    for (let i = 0; i < n; i++) { const a = -Math.PI / 2 + (i / n) * TAU, b = -Math.PI / 2 + ((i + 0.72) / n) * TAU, on = i / n < full; R.color(c[0] * (on ? 1 : 0.2), c[1] * (on ? 1 : 0.2), c[2] * (on ? 1 : 0.2), 1); line(Math.cos(a) * 20, Math.sin(a) * 20, Math.cos(b) * 20, Math.sin(b) * 20, 2.6); }
    // ствол: дуло вдоль оси u, при выстреле откатывается
    at(k.x, k.y, g.a, g.q * s);
    const back = -9 * g.recoil;
    metal();
    R.color(0.02, 0.03, 0.06, 1); R.poly(pts([-14 + back, -12.5, 34 + back, -10.6, 36 + back, -13.4, 46 + back, -13.4, 46 + back, 13.4, 36 + back, 13.4, 34 + back, 10.6, -14 + back, 12.5]));
    const lay = (v0, v1, a, b) => { R.color(a[0], a[1], a[2], 1); R.color2(b[0], b[1], b[2], 1); R.quadG(X(-13 + back, v0), Y(-13 + back, v0), X(34 + back, v0 * 0.86), Y(34 + back, v0 * 0.86), X(34 + back, v1 * 0.86), Y(34 + back, v1 * 0.86), X(-13 + back, v1), Y(-13 + back, v1)); };
    const up = Math.cos(g.a) >= 0 ? 1 : -1; // светлая сторона — верхняя
    lay(-11 * up, -3 * up, [0.5, 0.57, 0.7], [0.86, 0.92, 1]); lay(-3 * up, 11 * up, [0.62, 0.69, 0.83], [0.17, 0.2, 0.28]);
    R.color(0.95, 0.72, 0.16, 1); box(2 + back, -11.2, 4, 22.4); box(25 + back, -10.2, 4, 20.4);
    R.color(0.72, 0.79, 0.92, 1); box(37 + back, -12.2, 8, 24.4); R.color(0.3, 0.35, 0.46, 1); box(42 + back, -12.2, 3, 24.4);
    R.lit(0);
    R.color(0.01, 0.02, 0.04, 1); R.poly(oval(45 + back, 0, 2.6, 8.6, 14));
    if (load || g.recoil > 0.05) { R.color(1, 0.8, 0.35, load ? 0.5 + 0.4 * pu : g.recoil, 1); soft(46 + back, 0, 22 + 26 * g.recoil); R.color(0.75, 0.95, 1, load ? 0.9 : 0, 1); R.poly(oval(45, 0, 2, 7, 12)); }
    at(k.x, k.y, 0, g.q * s);
    R.color(0.1, 0.12, 0.2, 1); disc(0, 0, 8.6); R.color(c[0], c[1], c[2], 1); R.sphere(X(0, 0), Y(0, 0), 6.4 * sc);
    if (k.flash > 0) { R.color(1, 1, 1, k.flash * 0.5, 1); disc(0, 0, 28); }
  }
  // Прицел: пунктир по стволу; кирпичи, которые снаряд прошибёт, обведены
  function sight(G, g, t) {
    if (!g.ball) return;
    const c = Math.cos(g.a), s = Math.sin(g.a), r = g.ball.r, hit = [];
    let d = 56 * g.q;
    for (; d < 900; d += 7) {
      const x = g.x + c * d, y = g.y + s * d;
      if (x < L + r || x > RX - r || y < T + r) break;
      let stop = false;
      for (const k of G.bricks) {
        if (!k.alive || k.ghost || k === g.k || hit.includes(k) || Math.abs(x - k.x) > k.rad + r || Math.abs(y - k.y) > k.rad + r) continue;
        if (!(k.circle ? AK.P.circleVsCircle(x, y, r, k.x, k.y, k.circle) : AK.P.circleVsPoly(x, y, r, k.world, k.orient))) continue;
        if (G.isFixed(k) || k.armor || hit.length >= Gear.SHOT) { stop = true; break; }
        hit.push(k);
      }
      if (stop) break;
      if (Math.round(d / 7) % 2 === 0) { const f = 0.5 + 0.5 * Math.sin(d * 0.06 - t * 16); R.color(1, 0.85, 0.45, 0.35 + 0.6 * f, 1); R.disc(x, y, 2.3 + 1.1 * f); }
    }
    for (const k of hit) { const w = k.world; R.color(1, 0.8, 0.35, 0.75, 1); for (let i = 0, n = k.n; i < n; i++) { const j = (i + 1) % n; R.line(w[i * 2], w[i * 2 + 1], w[j * 2], w[j * 2 + 1], 2.2); } }
  }

  // ---------- Вентилятор ----------
  // Сбоку: кожух с раструбом на поворотной вилке, в прорези мелькают лопасти. Ось u — куда дует.
  function fan(g, k, t, s) {
    const wall = g.side ? (g.side > 0 ? -1 : 1) : 0, on = Math.min(1, g.spin), gust = g.gust > 0 ? 1 : 0, rest = g.tired > 0 ? 1 : 0;
    const c = gust ? [1, 0.9, 0.55] : rest ? [1, 0.35, 0.2] : on > 0.1 ? [0.45, 0.95, 1] : [0.45, 0.5, 0.6], pu = 0.6 + 0.4 * Math.sin(t * (gust ? 17 : rest ? 5 : 3));
    at(k.x, k.y, 0, g.q * s);
    R.color(c[0], c[1], c[2], (0.1 + 0.12 * pu) * (0.4 + on), 1); soft(0, 0, 68);
    metal();
    if (wall) { // кронштейн от стены
      R.color(0.03, 0.04, 0.07, 1); box(wall > 0 ? 0 : -33, -7.5, 33, 15);
      R.color(0.5, 0.56, 0.68, 1); R.color2(0.2, 0.23, 0.31, 1); boxG(wall > 0 ? 0 : -33, -6, 33, 12);
      R.color(0.3, 0.34, 0.43, 1); box(wall > 0 ? 28 : -33, -17, 5, 34); for (const v of [-13, 13]) bolt(wall * 30.5, v, 1.7);
    }
    at(k.x, k.y, g.shown, g.q * s);
    const shell = d => pts([-26 - d, -13 - d, -14, -21 - d, 16, -25 - d, 26 + d, -25 - d, 26 + d, 25 + d, 16, 25 + d, -14, 21 + d, -26 - d, 13 + d]);
    R.color(0.02, 0.03, 0.06, 1); R.poly(shell(1.6));
    const up = Math.cos(g.shown) >= 0 ? 1 : -1;
    R.color(0.21, 0.25, 0.34, 1); R.color2(0.66, 0.74, 0.88, 1); shade(shell(0), -4, -14 * up, 0.5);
    R.lit(0);
    // прорезь: темно, в ней мелькают лопасти — чем быстрее, тем смазаннее
    R.color(0.015, 0.03, 0.06, 1); box(-8, -19.5, 23, 39);
    const blur = clamp(on * 1.2, 0, 0.85);
    R.color(0.5, 0.72, 0.85, 0.22 * blur); box(-6, -18.5, 19, 37);
    for (let i = 0; i < 4; i++) {
      const a = g.rot + (i / 4) * TAU, v = Math.sin(a) * 18.5, w = Math.cos(a), f = w > 0 ? 1 - 0.55 * blur : 0.35;
      R.color(0.72 * f + 0.1, 0.82 * f + 0.1, 0.95 * f + 0.1, 1 - 0.35 * blur);
      R.poly(pts([1.5, 0, 6, 0, 9 + 4 * w, v, -2.5 + 4 * w, v]));
    }
    metal();
    R.color(0.1, 0.12, 0.18, 1); box(-5, -4.4, 18, 8.8); R.color(0.85, 0.9, 1, 1); box(-5, -3.4 * up - 0.6, 18, 1.4);
    // решётка раструба и кольцо
    R.color(0.45, 0.51, 0.63, 1); for (const v of [-13, -6.5, 6.5, 13]) box(14, v - 0.8, 9, 1.6);
    R.color(0.95, 0.72, 0.16, 1); box(19, -25, 6, 50); R.color(0.08, 0.07, 0.08, 1); for (let v = -22; v < 24; v += 11) R.poly(pts([19, v + 5, 25, v, 25, v + 5, 19, v + 10]));
    R.color(1, 1, 1, 0.5); box(24, -25, 1.6, 50);
    for (const v of [-9, 9]) bolt(-21, v, 1.6);
    R.lit(0);
    R.color(c[0], c[1], c[2], 1); disc(-17, 0, 3.6); R.color(c[0], c[1], c[2], 0.5 * pu, 1); soft(-17, 0, 15);
    if (k.flash > 0) { R.color(1, 1, 1, k.flash * 0.5, 1); R.poly(shell(0)); }
  }
  // Струя: воздух виден по бегущим росчеркам и лёгкой дымке у сопла
  function jet(g, t) {
    const p = Math.min(2.2, g.power);
    if (p < 0.04) return;
    const len = g.len, v0 = g.k.pz ? 0.62 : 0.55 + 0.35 * p, n = g.k.pz ? 26 : Math.round(18 + 9 * Math.min(p, 2));
    at(g.x, g.y, g.shown, 1);
    R.lit(0);
    const w0 = g.half, w1 = g.half * 1.35, a = 0.05 * Math.min(1, p) + 0.03 * Math.max(0, p - 1);
    R.color(0.55, 0.9, 1, a, 1); R.color2(0.55, 0.9, 1, 0, 1);
    R.quadG(X(24 * g.q, -w0 * 0.8), Y(24 * g.q, -w0 * 0.8), X(24 * g.q, w0 * 0.8), Y(24 * g.q, w0 * 0.8), X(len, w1), Y(len, w1), X(len, -w1), Y(len, -w1));
    for (let i = 0; i < n; i++) {
      const cyc = t * v0 * (0.8 + 0.5 * hash(i)) + hash(i + 40), f = cyc - Math.floor(cyc), id = i + 57 * (Math.floor(cyc) % 91), lane = (hash(id) * 2 - 1) * 0.92;
      const u = 26 * g.q + f * (len - 30 * g.q), l = (34 + 40 * hash(id + 3)) * (0.6 + 0.4 * p), wob = 5 * Math.sin(f * 9 + id), al = Math.sin(Math.PI * Math.min(1, f * 1.08)) * (0.2 + 0.2 * hash(id + 9)) * Math.min(1.5, p);
      const e = x => lane * lerp(w0, w1, x / len) + wob * Math.min(1, x / 90);
      let px = u, py = e(u);
      for (let j = 1; j <= 3; j++) { const x = Math.min(len, u + (l * j) / 3), y = e(x) + 2.4 * Math.sin((x + id * 13) * 0.05); R.color(0.72, 0.96, 1, al * (j === 2 ? 1 : 0.55), 1); line(px, py, x, y, 1.5 + (g.gust > 0 ? 0.8 : 0)); px = x; py = y; }
    }
  }

  // ---------- Бамперы ----------
  // Юбка, кольцо и колпак со звездой; задетый проседает и вспыхивает, зажжённый светит колпаком
  function bumper(g, k, t, s) {
    const c = AK.Bumper.HUES[g.hue], lit = g.lit || (k.pz && k.pz.fires && AK.Puzzle.flipped(AK.G, k.pz.fires)), on = Math.max(lit ? 0.75 + 0.15 * Math.sin(t * 5 + g.hue * 2) : 0.12, g.pop, g.burst > 0 ? 0.5 + 0.5 * Math.sin(t * 40 + g.hue * 2) : 0);
    const r = k.circle / g.q, q = 1 + 0.16 * g.pop;
    at(k.x, k.y, 0, g.q * s);
    R.color(c[0], c[1], c[2], 0.12 + 0.2 * on, 1); soft(0, 0, r * (2 + 0.5 * g.pop)); // прицел может замереть на самой вспышке: звезда должна читаться
    metal();
    R.color(0.02, 0.03, 0.06, 1); disc(0, 0, r + 1.4);
    R.color(0.2, 0.24, 0.34, 1); R.color2(0.7, 0.78, 0.94, 1); shade(oval(0, 0, r, r, 28), -r * 0.3, -r * 0.42, 0.35);
    for (let i = 0; i < 9; i++) { const a = (i / 9) * TAU + 0.2; bolt(Math.cos(a) * r * 0.87, Math.sin(a) * r * 0.87, 1.4); }
    R.lit(0);
    // пружинное кольцо: при ударе бьёт наружу
    const rr = r * (0.74 + 0.2 * g.pop);
    R.color(0.02, 0.03, 0.06, 1); disc(0, 0, rr + 1.8);
    R.color(c[0] * (0.35 + 0.5 * on), c[1] * (0.35 + 0.5 * on), c[2] * (0.35 + 0.5 * on), 1); disc(0, 0, rr);
    R.color(0.02, 0.03, 0.07, 1); disc(0, 0, r * 0.62);
    // колпак
    const e = 0.3 + 0.55 * on;
    R.color(c[0] * e * 0.55, c[1] * e * 0.55, c[2] * e * 0.55, 1); R.color2(Math.min(1.2, c[0] * e + 0.1 * on), Math.min(1.2, c[1] * e + 0.1 * on), Math.min(1.2, c[2] * e + 0.1 * on), 1); shade(oval(0, 0, r * 0.57 * q, r * 0.57 * q, 24), -r * 0.16, -r * 0.24, 0.2);
    if (on > 0.5) R.color(0.05, 0.03, 0.1, 0.9); else R.color(1, 1, 1, 0.55); // на светящемся колпаке белая звезда тонет
    for (let i = 0; i < 5; i++) { const a = -Math.PI / 2 + (i / 5) * TAU, p = (b, l) => [Math.cos(b) * l * q, Math.sin(b) * l * q]; R.poly(pts([...p(a - 0.63, r * 0.15), ...p(a, r * 0.38), ...p(a + 0.63, r * 0.15), 0, 0])); }
    R.color(1, 1, 1, 0.5); disc(-r * 0.2, -r * 0.3, r * 0.09);
  }
  function arcs(G) {
    R.lit(0);
    for (const a of G.arcs) {
      const f = 1 - a.t / 0.26, p = a.pts, w = 0.6 + f;
      for (let i = 0; i + 3 < p.length; i += 2) {
        R.color(a.col[0], a.col[1], a.col[2], 0.35 * f, 1); R.line(p[i], p[i + 1], p[i + 2], p[i + 3], 9 * w);
        R.color(0.85, 0.97, 1, f, 1); R.line(p[i], p[i + 1], p[i + 2], p[i + 3], 2.2 * w);
      }
    }
  }
  // Заряд на мяче: искры бегают вокруг него, по дуге на каждый бампер
  function volts(G, t) {
    for (const b of G.balls) {
      if (!(b.volt > 0) || b.grip) continue;
      const c = AK.Bumper.HUES[b.hue || 0];
      R.color(c[0], c[1], c[2], 0.4, 1); R.soft(b.x, b.y, b.r * 3.6);
      for (let i = 0; i < b.volt; i++) {
        const a0 = t * 9 + (i / b.volt) * TAU, r = b.r + 5;
        let x = b.x + Math.cos(a0) * r, y = b.y + Math.sin(a0) * r;
        for (let j = 1; j <= 5; j++) { const a = a0 + j * 0.24, q = r + 3.4 * Math.sin(t * 60 + j * 2.6 + i * 4), u = b.x + Math.cos(a) * q, v = b.y + Math.sin(a) * q; R.color(0.8, 0.97, 1, 1, 1); R.line(x, y, u, v, 1.9); x = u; y = v; }
      }
    }
  }

  // ---------- Слои ----------
  Gear.under = (G, t) => {
    if (G.stones.length) { R.lit(0); for (const s of G.stones) stone(s); }
    for (const g of G.gears) if (g.type === 'press') rails(g, t); else if (g.type === 'lava' && !g.bare) pipe(g, t);
  };
  // Кирпич — часть машины? Тогда рисуем сами (true); напечатанный наполовину — printing
  Gear.brick = (k, t, s) => {
    const g = k.gear;
    if (k.printing != null) return true;
    if (g.type === 'ram') { ram(g.press, k, s); return true; }
    if (!g.k) return false; // ряд пресса и готовые кирпичи принтера — обычные
    if (s > 0) ({ lava: forge, press: pusher, maker, cannon, fan, bumper })[g.type](g, k, t, s);
    R.lit(0);
    return true;
  };
  Gear.over = (G, t) => {
    // раскалённые лавой: тот, что плавится, светлеет до оранжевого, прочный — только тлеет по краям
    for (const k of G.bricks) if (k.alive && k.melt > 0.06 && !k.ghost && k.pz?.geo == null) {
      const m = k.melt / Gear.MELT, soft = k.hp - k.plus <= 1 && !k.armor && !G.isFixed(k), w = k.world;
      R.color(0.9, 0.2 + 0.16 * m, 0.03, (soft ? 0.5 : 0.16) * m * (0.85 + 0.15 * Math.sin(t * 11 + k.phase))); R.poly(w);
      R.color(1, 0.34, 0.06, 0.55 * m);
      for (let i = 0, n = k.n; i < n; i++) { const j = (i + 1) % n; R.line(w[i * 2], w[i * 2 + 1], w[j * 2], w[j * 2 + 1], 2); }
    }
    for (const g of G.gears) if (g.type === 'lava') flow(g, t); else if (g.type === 'maker') printing(g, t); else if (g.type === 'cannon') sight(G, g, t); else if (g.type === 'fan') jet(g, t);
    if (G.arcs.length) arcs(G);
    volts(G, t);
    R.lit(0);
  };
  // Свет от машин (draw.js giScene)
  Gear.gi = (G, t) => {
    for (const a of G.arcs) { const p = a.pts, e = 5 * (1 - a.t / 0.26); R.color(a.col[0] * e, a.col[1] * e, a.col[2] * e, 1); for (let i = 0; i + 3 < p.length; i += 2) R.line(p[i], p[i + 1], p[i + 2], p[i + 3], 5); }
    for (const s of G.stones) if (s.hot > 0.1) { R.color(2 * s.hot, 0.7 * s.hot, 0.1 * s.hot, 1); R.disc(s.x, s.y, s.r); }
    for (const g of G.gears) {
      if (g.type === 'lava') {
        const f = 0.85 + 0.15 * Math.sin(t * 8.3 + g.seed);
        if (g.k.alive) { const e = f * (g.k.pz ? 1 : g.pour > 0 ? 1.5 : 0.6 + 0.7 * g.heat); R.color(4.5 * e, 1.5 * e, 0.25, 1); R.disc(g.k.x, g.k.y + 5 * g.q, 13 * g.q); }
        else if (g.pour > 0) { R.color(5 * f, 1.8 * f, 0.3, 1); R.disc(g.x, g.y - 8 * g.q, 9 * g.q); }
        for (let i = 0; i < g.drops.length; i += 2) { const d = g.drops[i], h = Math.max(0.25, 1 - d.t * 0.14); R.color(1.7 * h, 0.5 * h, 0.07, 1); R.disc(d.x, d.y, d.r); }
      } else if (g.type === 'press') {
        if (g.heat > 0.3) { const e = 3 * (g.heat - 0.3); R.color(e, e * 0.4, e * 0.08, 1); R.disc(g.k.x, g.y, 12 * g.q); }
      } else if (g.type === 'maker') {
        const TEAL = g.tint || MINT;
        if (g.k.alive) { const e = g.job ? 2.6 : 1.3; R.color(TEAL[0] * e, TEAL[1] * e, TEAL[2] * e, 1); R.disc(g.x, g.y, 9 * g.q); }
        if (g.job) { R.color(TEAL[0] * 2.6, TEAL[1] * 2.6, TEAL[2] * 2.6, 1); R.rect(g.job.k.x - g.bw / 2, g.job.k.y + g.bh / 2 - g.bh * g.job.k.printing - 2, g.bw, 3); }
      } else if (g.type === 'fan') {
        const e = g.gust > 0 ? [2.6, 2, 0.8] : g.tired > 0 ? [1, 0.25, 0.12] : [0.35 * g.spin, 1.1 * g.spin, 1.3 * g.spin], c = Math.cos(g.shown), s = Math.sin(g.shown);
        R.color(e[0], e[1], e[2], 1); R.disc(g.k.x - c * 17 * g.q, g.k.y - s * 17 * g.q, 4 * g.q);
      } else if (g.type === 'bumper') {
        const c = AK.Bumper.HUES[g.hue], e = (g.lit ? 1.4 : 0.35) + 1.5 * g.pop + (g.burst > 0 ? 2 : 0);
        R.color(c[0] * e, c[1] * e, c[2] * e, 1); R.disc(g.k.x, g.k.y, g.k.circle * 0.6);
      } else {
        const c = g.ball ? [2.6, 1.8, 0.6] : g.cool ? [0.9, 0.2, 0.15] : [0.35, 1.6, 1.9], x = g.x + Math.cos(g.a) * 44 * g.q, y = g.y + Math.sin(g.a) * 44 * g.q;
        R.color(c[0], c[1], c[2], 1); R.disc(g.x, g.y, 8 * g.q); if (g.ball || g.recoil > 0.2) { R.color(5 * (g.ball ? 0.5 : g.recoil), 3.4 * (g.ball ? 0.5 : g.recoil), 1.2, 1); R.disc(x, y, 8 * g.q); }
      }
    }
  };
})(window.AK);
