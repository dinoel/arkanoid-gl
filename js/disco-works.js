'use strict';
// Механизм внутри зеркального шара (правила — disco.js): настоящие тела, а не рисунок. Крутятся вместе с шаром, шестерни сцеплены.
//
// Двадцать шесть конических шестерён лежат на сфере, оси у всех сходятся в её середине: шесть больших — как грани куба, восемь
// средних — как его вершины, двенадцать малых — как рёбра. Углы между такими осями — 54,74° и 45°, и зубьев у них 48, 30 и 16: тогда
// каждая большая держит четыре средних и четыре малых сразу, все зубья попадают во впадины, и крутится всё от любой одной.
// Под ними — клетка из колец и дуг, в ней гироскоп, пружина и лампа. Снаружи — большое колесо на рельсе.
//
// Тела строятся один раз при загрузке (build), рисуются в свою картинку с глубиной (render), а шар показывает её через дыры
// (disco-gl.js). Лампа — ровно в середине, а бока шестерён смотрят на неё ребром, поэтому тень от колеса — это само колесо: где
// какая, известно по направлению от лампы (shadeAt), и считать лучи не надо.
(function (AK) {
  const D = AK.Disco, { R, RING } = D, TAU = Math.PI * 2;
  const f1 = v => (Number.isInteger(v) ? v + '.0' : String(+v.toFixed(6)));
  const W = AK.DiscoWorks = {};
  const TEETH = [48, 30, 16], CORNER = Math.acos(1 / Math.sqrt(3));
  const MID = Math.atan2(Math.sin(CORNER), TEETH[0] / TEETH[1] + Math.cos(CORNER)), BIG = CORNER - MID, SMALL = Math.PI / 4 - BIG; // полуугол делительного конуса, рад
  const RHO = 0.62;                                // где сходятся зубья, радиусов шара от середины
  const CAM = 5.2;                                 // откуда смотрим: ближе настоящего, чтобы объём чувствовался
  const DIST = [BIG, MID, SMALL].map(a => RHO * Math.cos(a));
  const CELL = 256, COLS = 3, LINES = 2, WIDE = [0.80, 0.80, 0.80, 0.46, 0.46, 0.25]; // картинка теней: клетка на вид колеса, полуширина клетки (тангенс угла)
  const FINE = [1.5, 1.2];                         // точек картинки на точку экрана: мелкие блики не рябят. Открытый механизм и сквозь дыры
  const WHEEL = 40, INR = (RING - 25) / R, ROOT = (RING - 7) / R, OUTR = RING / R;
  // Из чего: 0 — своё у каждой детали, шлифовано по кругу; 1 — то же, полировано; 2, 3 — сталь; 4 — рубин; 5 — синёная сталь; 6 — золото; 7 — лампа
  const BRUSHED = 0, SHINY = 1, STEEL = 2, BRIGHT = 3, RUBY = 4, BLUE = 5, GOLD = 6, LAMP = 7;

  // ---------- Тела ----------
  function shape() {
    const v = [], ix = [];
    const put = (p, n, m) => { const l = Math.hypot(...n) || 1; v.push(p[0], p[1], p[2], m, n[0] / l, n[1] / l, n[2] / l); return v.length / 7 - 1; };
    // Обход — чтобы лицом наружу: по нормалям вершин
    const tri = (a, b, c) => {
      const A = a * 7, B = b * 7, C = c * 7, ux = v[B] - v[A], uy = v[B + 1] - v[A + 1], uz = v[B + 2] - v[A + 2], wx = v[C] - v[A], wy = v[C + 1] - v[A + 1], wz = v[C + 2] - v[A + 2];
      const nx = uy * wz - uz * wy, ny = uz * wx - ux * wz, nz = ux * wy - uy * wx;
      if (nx * nx + ny * ny + nz * nz < 1e-16) return;
      const s = nx * (v[A + 4] + v[B + 4] + v[C + 4]) + ny * (v[A + 5] + v[B + 5] + v[C + 5]) + nz * (v[A + 6] + v[B + 6] + v[C + 6]);
      if (s >= 0) ix.push(a, b, c); else ix.push(a, c, b);
    };
    const quad = (a, b, c, d) => { tri(a, b, c); tri(a, c, d); };
    return { v, ix, put, tri, quad };
  }
  // Как плоская деталь ложится в пространство: коническая (всё сходится к середине шара) или обычная пластина
  const cone = d => ({ at: (x, y, h) => [x * d * (1 + h), y * d * (1 + h), d * (1 + h)], side: (x, y, nx, ny) => [nx, ny, -(x * nx + y * ny)] });
  const flat = z => ({ at: (x, y, h) => [x, y, z + h], side: (x, y, nx, ny) => [nx, ny, 0] });
  // Нормали края: поперёк хода, от другого края
  function edge(a, b, closed) {
    const n = a.length;
    return a.map(([x, y], i) => {
      const p = a[closed ? (i + n - 1) % n : Math.max(0, i - 1)], q = a[closed ? (i + 1) % n : Math.min(n - 1, i + 1)];
      let nx = q[1] - p[1], ny = p[0] - q[0]; const l = Math.hypot(nx, ny) || 1, s = nx * (x - b[i][0]) + ny * (y - b[i][1]) < 0 ? -1 / l : 1 / l;
      return [x, y, nx * s, ny * s];
    });
  }
  // Пластина между двумя краями с равным числом точек, h0…h1 толщиной, фаски c. thin — снизу без фаски
  function band(o, map, a, b, closed, h0, h1, c, m = BRUSHED, thin = false) {
    const n = a.length, last = closed ? n : n - 1, sides = [edge(a, b, closed), edge(b, a, closed)], row = [];
    for (const s of sides) {
      const r = { top: [], bot: [], t0: [], t1: [], b0: [], b1: [], w0: [], w1: [] }, ch = c * 0.9, cl = thin ? 0 : c, hl = thin ? 0 : ch;
      for (const [x, y, nx, ny] of s) {
        const w = map.side(x, y, nx, ny), up = [w[0], w[1], w[2] + 1.05], dn = [w[0], w[1], w[2] - 1.05];
        const hi = map.at(x - nx * c, y - ny * c, h1), lo = map.at(x - nx * cl, y - ny * cl, h0), e1 = map.at(x, y, h1 - ch), e0 = map.at(x, y, h0 + hl);
        r.top.push(o.put(hi, [0, 0, 1], m)); r.bot.push(o.put(lo, [0, 0, -1], m));
        r.t0.push(o.put(hi, up, m | 1)); r.t1.push(o.put(e1, up, m | 1)); r.w1.push(o.put(e1, w, m | 1)); r.w0.push(o.put(e0, w, m | 1));
        if (!thin) { r.b0.push(o.put(e0, dn, m | 1)); r.b1.push(o.put(lo, dn, m | 1)); }
      }
      row.push(r);
    }
    for (let i = 0; i < last; i++) {
      const j = (i + 1) % n, [p, q] = row;
      o.quad(p.top[i], p.top[j], q.top[j], q.top[i]); o.quad(p.bot[i], p.bot[j], q.bot[j], q.bot[i]);
      for (const r of row) { o.quad(r.t0[i], r.t0[j], r.t1[j], r.t1[i]); o.quad(r.w1[i], r.w1[j], r.w0[j], r.w0[i]); if (!thin) o.quad(r.b0[i], r.b0[j], r.b1[j], r.b1[i]); }
    }
  }
  const circle = (r, n, a0 = 0) => Array.from({ length: n }, (_, i) => { const a = a0 + i / n * TAU; return [r * Math.cos(a), r * Math.sin(a)]; });
  // Зубчатый край: n зубьев, впадина, середина и верхушка зуба; gap — против нуля впадина, а не зуб
  const TOOTH = [[-0.86, 0], [-0.62, 0.20], [-0.30, 0.90], [-0.17, 1], [0.17, 1], [0.30, 0.90], [0.62, 0.20], [0.86, 0]];
  const teeth = (n, r0, r1, gap) => {
    const out = [];
    for (let i = 0; i < n; i++) for (const [a, h] of TOOTH) { const u = (i + (gap ? 0.5 : 0) + a / 2) / n * TAU, r = r0 + (r1 - r0) * h; out.push([r * Math.cos(u), r * Math.sin(u)]); }
    return out;
  };
  // Точёная деталь: профиль [r, z, грань?] вокруг оси z; x, y — где ось. Гранью отмечена точка, на которой блик ломается
  function lathe(o, prof, seg, m, x = 0, y = 0) {
    const ring = (r, z, nr, nz) => { const a = []; for (let i = 0; i <= seg; i++) { const u = i / seg * TAU, c = Math.cos(u), s = Math.sin(u); a.push(o.put([x + r * c, y + r * s, z], [nr * c, nr * s, nz], m)); } return a; };
    const nrm = i => { const [r0, z0] = prof[i], [r1, z1] = prof[i + 1], l = Math.hypot(r1 - r0, z1 - z0) || 1; return [(z0 - z1) / l, (r1 - r0) / l]; };
    let was = null;
    for (let i = 0; i + 1 < prof.length; i++) {
      const n = nrm(i), p = i > 0 && !prof[i][2] ? nrm(i - 1) : n, q = i + 2 < prof.length && !prof[i + 1][2] ? nrm(i + 1) : n;
      const a = was && !prof[i][2] ? was : ring(prof[i][0], prof[i][1], n[0] + p[0], n[1] + p[1]), b = ring(prof[i + 1][0], prof[i + 1][1], n[0] + q[0], n[1] + q[1]);
      for (let k = 0; k < seg; k++) o.quad(a[k], a[k + 1], b[k + 1], b[k]);
      was = b;
    }
  }
  // Протянуть сечение вдоль пути: sec — [вбок, вверх], up(i) — куда верх; round — сглажено
  function sweep(o, path, up, sec, m, closed = false, round = false) {
    const n = path.length, k = sec.length, rows = [];
    for (let i = 0; i < n; i++) {
      const p = path[closed ? (i + n - 1) % n : Math.max(0, i - 1)], q = path[closed ? (i + 1) % n : Math.min(n - 1, i + 1)], t = unit(sub(q, p)), u0 = up(i), s = unit(cross(t, u0)), u = cross(s, t), w = [];
      for (let j = 0; j < k; j++) {
        const a = sec[j], b = sec[(j + 1) % k], pt = e => [0, 1, 2].map(c => path[i][c] + s[c] * e[0] + u[c] * e[1]);
        if (round) { const l = Math.hypot(...a) || 1; w.push(o.put(pt(a), [0, 1, 2].map(c => (s[c] * a[0] + u[c] * a[1]) / l), m)); continue; }
        let nx = b[1] - a[1], ny = a[0] - b[0]; if (nx * (a[0] + b[0]) + ny * (a[1] + b[1]) < 0) { nx = -nx; ny = -ny; }
        const nn = [0, 1, 2].map(c => s[c] * nx + u[c] * ny); w.push(o.put(pt(a), nn, m), o.put(pt(b), nn, m));
      }
      rows.push(w);
    }
    const step = round ? 1 : 2, c = rows[0].length;
    for (let i = 0; i < (closed ? n : n - 1); i++) { const a = rows[i], b = rows[(i + 1) % n]; for (let j = 0; j < c; j += step) { const h = round ? (j + 1) % c : j + 1; o.quad(a[j], a[h], b[h], b[j]); } }
  }
  const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], unit = a => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
  const box = (w, h, c) => [[-w + c, -h], [w - c, -h], [w, -h + c], [w, h - c], [w - c, h], [-w + c, h], [-w, h - c], [-w, -h + c]]; // прямоугольник со срезанными углами

  // Спица: от r0 до r1, bend(t) — угол её оси, half(t) — полуширина, t — 0…1
  function spokes(o, map, n, r0, r1, bend, half, h, c, m = BRUSHED, steps = 9) {
    for (let k = 0; k < n; k++) {
      const a = [], b = [];
      for (let i = 0; i <= steps; i++) {
        const t = i / steps, r = r0 + (r1 - r0) * t, w = half(t), u = k / n * TAU + bend(t), cs = Math.cos(u), sn = Math.sin(u);
        const e = 1e-3, u2 = k / n * TAU + bend(t + e), r2 = r + (r1 - r0) * e, dx = r2 * Math.cos(u2) - r * cs, dy = r2 * Math.sin(u2) - r * sn, l = Math.hypot(dx, dy), px = -dy / l, py = dx / l;
        a.push([r * cs + px * w, r * sn + py * w]); b.push([r * cs - px * w, r * sn - py * w]);
      }
      band(o, map, a, b, false, -h, h, c, m);
    }
  }
  // Камень на оси: золотая оправа и рубин; винт с синей головкой
  const jewel = (o, z, r) => { lathe(o, [[r * 1.75, z - 0.006], [r * 1.75, z + 0.004, 1], [r * 1.5, z + 0.010], [r * 1.12, z + 0.009, 1], [r * 1.0, z - 0.001]], 20, GOLD); lathe(o, [[r * 1.12, z - 0.001], [r * 0.95, z + 0.007], [r * 0.6, z + 0.013], [0, z + 0.016]], 16, RUBY); };
  const screw = (o, x, y, z, r) => lathe(o, [[r, z - 0.006], [r, z + 0.005, 1], [r * 0.72, z + 0.009], [0, z + 0.0095]], 10, BLUE, x, y);

  // Конические шестерни. Радиусы — тангенсы углов: колесо видно из середины шара ровно таким
  function rim(o, k, inner, thick, cut) {
    const a = [BIG, MID, SMALL][k], n = TEETH[k], m = 2 * Math.sin(a) / n, map = cone(DIST[k]);
    const out = teeth(n, Math.tan(a - 1.15 * m), Math.tan(a + 0.92 * m), k > 0);
    band(o, map, out, circle(inner, out.length, (k > 0 ? 0.5 : 0) / n * TAU - 0.44 / n * TAU), true, -thick, thick, cut);
    return map;
  }
  const smooth = t => t * t * (3 - 2 * t);
  function bigGear(kind) {
    const o = shape(), d = DIST[0], map = rim(o, 0, 0.545, 0.050, 0.0085);
    band(o, map, circle(0.565, 96), circle(0.532, 96), true, -0.030, 0.062, 0.006, SHINY);
    if (kind === 0) spokes(o, map, 5, 0.12, 0.56, t => 0.62 * Math.sin(t * Math.PI) * (1 - 0.35 * t) + 0.10 * t, t => 0.044 - 0.020 * Math.sin(Math.PI * t) + 0.02 * t ** 6, 0.026, 0.007, BRUSHED, 12);
    if (kind === 1) { spokes(o, map, 6, 0.12, 0.56, () => 0, t => 0.030 - 0.012 * Math.sin(Math.PI * t) + 0.030 * smooth(Math.max(0, t * 4 - 3)), 0.026, 0.006); band(o, map, circle(0.375, 72), circle(0.335, 72), true, -0.030, 0.034, 0.006); }
    if (kind === 2) spokes(o, map, 8, 0.12, 0.56, t => 0.95 * smooth(t), t => 0.026 - 0.006 * Math.sin(Math.PI * t) + 0.016 * t ** 5, 0.026, 0.006, BRUSHED, 12);
    lathe(o, [[0.074, d * 0.955], [0.080, d * 0.965, 1], [0.080, d * 1.040, 1], [0.074, d * 1.052]], 36, BRUSHED);
    // коронка на ступице: стальная, с мелкими зубьями
    band(o, map, teeth(18, 0.142, 0.176), circle(0.085, 18 * TOOTH.length, -0.44 / 18 * TAU), true, 0.026, 0.092, 0.006, STEEL, true);
    lathe(o, [[0.052, d * 1.09], [0.050, d * 1.115, 1], [0.040, d * 1.125], [0, d * 1.125]], 28, GOLD);
    jewel(o, d * 1.128, 0.020);
    for (let i = 0; i < 3; i++) { const a = i / 3 * TAU + 0.5; screw(o, 0.074 * Math.cos(a), 0.074 * Math.sin(a), d * 1.095, 0.0115); }
    for (let i = 0; i < 6; i++) { const a = i / 6 * TAU + 0.26; screw(o, 0.302 * Math.cos(a), 0.302 * Math.sin(a), d * 1.052, 0.0095); }
    lathe(o, [[0.018, 0.455], [0.018, d * 0.96]], 12, BRIGHT);
    lathe(o, [[0, d * 0.94], [0.050, d * 0.94, 1], [0.058, d * 0.955]], 28, SHINY);
    return o;
  }
  function midGear(kind) {
    const o = shape(), d = DIST[1], map = rim(o, 1, 0.292, 0.036, 0.0075);
    if (kind === 0) spokes(o, map, 5, 0.06, 0.30, () => 0, t => 0.030 - 0.013 * Math.sin(Math.PI * Math.min(1, t * 1.2)) + 0.012 * t ** 4, 0.020, 0.005, BRUSHED, 7);
    else spokes(o, map, 3, 0.05, 0.30, t => 1.35 * t - 0.4 * t * t, t => 0.040 - 0.020 * t + 0.018 * t ** 5, 0.020, 0.006, BRUSHED, 12);
    lathe(o, [[0.044, d * 0.97], [0.050, d * 0.98, 1], [0.050, d * 1.030, 1], [0.044, d * 1.040], [0, d * 1.040]], 28, SHINY);
    lathe(o, [[0, d * 0.965], [0.046, d * 0.968]], 24, SHINY);
    lathe(o, [[0.013, 0.53], [0.013, d * 0.97]], 10, BRIGHT);
    jewel(o, d * 1.043, 0.021);
    return o;
  }
  function pinion() {
    const o = shape(), d = DIST[2]; rim(o, 2, 0.128, 0.034, 0.0070);
    lathe(o, [[0.080, d * 0.985], [0.070, d * 0.992], [0.034, d * 0.994, 1], [0.034, d * 1.02]], 24, STEEL);
    lathe(o, [[0.080, d * 1.016], [0.070, d * 1.004], [0.036, d * 1.002, 1], [0.034, d * 1.018, 1], [0.028, d * 1.022], [0, d * 1.022]], 24, STEEL);
    lathe(o, [[0, d * 0.984], [0.08, d * 0.985]], 20, STEEL);
    lathe(o, [[0.011, 0.45], [0.011, d * 0.99]], 8, BRIGHT);
    jewel(o, d * 1.024, 0.015);
    return o;
  }
  // Клетка: три кольца-экватора (через большие и малые колёса) и дуги к средним; кольца-гнёзда под осями
  const AXES = [[0, 0, 1], [1, 0, 0], [0, 1, 0]], signs = [1, -1];
  function arc(o, a, b, r0, r1, sec, m, n = 12) {
    const p = [], w = Math.acos(Math.max(-1, Math.min(1, dot(a, b))));
    for (let i = 0; i <= n; i++) { const t = i / n, s0 = Math.sin((1 - t) * w) / Math.sin(w), s1 = Math.sin(t * w) / Math.sin(w), r = r0 + (r1 - r0) * t; p.push([0, 1, 2].map(c => (a[c] * s0 + b[c] * s1) * r)); }
    sweep(o, p, i => unit(p[i]), sec, m);
  }
  function turned(o, axis, build) { // построить точёное вокруг другой оси
    const q = shape(), [x, y] = basis(axis); build(q);
    const base = o.v.length / 7, t = (a, b, c) => [0, 1, 2].map(i => x[i] * a + y[i] * b + axis[i] * c);
    for (let i = 0; i < q.v.length; i += 7) o.put(t(q.v[i], q.v[i + 1], q.v[i + 2]), t(q.v[i + 4], q.v[i + 5], q.v[i + 6]), q.v[i + 3]);
    for (const i of q.ix) o.ix.push(base + i);
  }
  const basis = z => { const x = unit(cross(Math.abs(z[1]) < 0.9 ? [0, 1, 0] : [0, 0, 1], z)); return [x, cross(z, x)]; };
  function cage() {
    const o = shape();
    for (const a of AXES) turned(o, a, q => lathe(q, [[0.459, -0.006], [0.455, -0.010], [0.445, -0.010], [0.441, -0.006], [0.441, 0.006], [0.445, 0.010], [0.455, 0.010], [0.459, 0.006], [0.459, -0.006]].map(p => [...p, 1]), 72, SHINY));
    for (const a of AXES) for (const s of signs) {
      const z = a.map(c => c * s);
      turned(o, z, q => lathe(q, [[0.062, 0.448], [0.062, 0.466, 1], [0.056, 0.472], [0.030, 0.472, 1], [0.024, 0.466], [0.024, 0.448]], 28, BRUSHED));
      for (const x of signs) for (const y of signs) { // дуги к четырём соседним вершинам куба
        const i = AXES.indexOf(a), c = unit([0, 1, 2].map(j => a[j] * s + AXES[(i + 1) % 3][j] * x + AXES[(i + 2) % 3][j] * y));
        arc(o, z, c, 0.452, 0.526, box(0.0072, 0.0060, 0.0022), SHINY);
      }
    }
    for (const x of signs) for (const y of signs) for (const z of signs) turned(o, unit([x, y, z]), q => lathe(q, [[0.046, 0.516], [0.046, 0.532, 1], [0.040, 0.537], [0.020, 0.537, 1], [0.016, 0.530], [0.016, 0.516]], 22, BRUSHED));
    // ось шара: от верхней и нижней шестерни к рельсу
    for (const s of signs) turned(o, [0, s, 0], q => lathe(q, [[0.017, 0.50], [0.017, 0.60], [0.030, 0.612], [0.030, 0.630], [0.018, 0.642], [0.018, 0.676]], 18, BRIGHT));
    return o;
  }
  // Гироскоп: два кольца на цапфах, на внутреннем — грузики
  const hoop = (o, r, w, t, m, n = 80) => lathe(o, [[r, -w + 0.004], [r - 0.004, -w], [r - t + 0.004, -w], [r - t, -w + 0.004], [r - t, w - 0.004], [r - t + 0.004, w], [r - 0.004, w], [r, w - 0.004], [r, -w + 0.004]].map(p => [...p, 1]), n, m);
  function gyro(inner) {
    const o = shape(), r = inner ? 0.350 : 0.405;
    hoop(o, r, inner ? 0.013 : 0.014, inner ? 0.014 : 0.015, SHINY);
    for (const s of signs) turned(o, inner ? [s, 0, 0] : [0, s, 0], q => lathe(q, [[0.010, r - 0.004], [0.010, r + 0.034], [0.018, r + 0.036, 1], [0.018, r + 0.044, 1], [0, r + 0.046]], 12, BRIGHT));
    if (inner) for (let i = 0; i < 14; i++) { const a = (i + 0.5) / 14 * TAU; turned(o, [Math.cos(a), Math.sin(a), 0], q => lathe(q, [[0.007, r - 0.002], [0.007, r + 0.006, 1], [0.013, r + 0.007, 1], [0.013, r + 0.018, 1], [0, r + 0.020]], 10, GOLD)); }
    return o;
  }
  // Виток шаровой пружины: синяя лента по сфере, три оборота от макушки до низа — по одному на виток
  function coil(k) {
    const o = shape(), p = [], n = 60, r = 0.300;
    for (let i = 0; i <= n; i++) { const u = (k + i / n) / 3, a = u * 3 * TAU, la = (0.5 - u) * 2.35; p.push([r * Math.cos(la) * Math.sin(a), r * Math.sin(la), r * Math.cos(la) * Math.cos(a)]); }
    sweep(o, p, i => unit(p[i]), box(0.0225, 0.0045, 0.0018), BLUE);
    return o;
  }
  function lampBody() {
    const o = shape(), p = [];
    for (let i = 0; i <= 12; i++) { const a = -Math.PI / 2 + i / 12 * Math.PI; p.push([0.066 * Math.cos(a), 0.066 * Math.sin(a) * 1.12]); }
    turned(o, [0, 1, 0], q => { lathe(q, p, 28, LAMP); for (const s of signs) lathe(q, (s > 0 ? [[0.030, 0.062], [0.034, 0.070, 1], [0.034, 0.082, 1], [0.012, 0.094], [0.008, 0.10], [0.008, 0.44]] : [[0.008, -0.44], [0.008, -0.10], [0.012, -0.094], [0.034, -0.082, 1], [0.034, -0.070, 1], [0.030, -0.062]]), 18, GOLD); });
    return o;
  }
  // Большое колесо с прорезями (их рисует шейдер), рельс с роликами и вилка, на которой всё висит
  function wheel() { const o = shape(), out = teeth(WHEEL, ROOT, OUTR); band(o, flat(0), out, circle(INR, out.length, -0.44 / WHEEL * TAU), true, -0.045, 0.045, 0.0085, STEEL); return o; }
  function rail() {
    const o = shape();
    lathe(o, [[0.694, -0.012], [0.690, -0.018], [0.676, -0.018], [0.672, -0.012], [0.672, 0.012], [0.676, 0.018], [0.690, 0.018], [0.694, 0.012], [0.694, -0.012]].map(p => [...p, 1]), 120, BRUSHED);
    for (let i = 0; i < 8; i++) { const a = (i + 0.5) / 8 * TAU, x = 0.690 * Math.cos(a), y = 0.690 * Math.sin(a); lathe(o, [[0.012, -0.060], [0.020, -0.056, 1], [0.020, 0.056, 1], [0.012, 0.060], [0, 0.060]], 16, GOLD, x, y); screw(o, x, y, 0.062, 0.009); }
    for (const s of signs) { const p = [[0, 0.680, 0.02 * s], [0, 0.690, 0.055 * s], [0, 0.712, 0.080 * s], [0, 0.78, 0.088 * s], [0, 0.862, 0.080 * s], [0, 0.905, 0.045 * s], [0, 0.94, 0.012 * s], [0, 1.0, 0]]; sweep(o, p, () => [1, 0, 0], Array.from({ length: 10 }, (_, i) => [0.013 * Math.cos(i / 10 * TAU), 0.013 * Math.sin(i / 10 * TAU)]), BRIGHT, false, true); }
    return o;
  }

  // Какие тела стоят: вид, из чего, ось и что против нуля (место соседа), передача от больших
  const BRASS = [1.0, 0.66, 0.22], ROSE = [1.0, 0.42, 0.22], PALE = [1.0, 0.78, 0.40], SILVER = [0.74, 0.79, 0.88], BRONZE = [0.85, 0.50, 0.22];
  const PLAN = (() => {
    const list = [];
    AXES.forEach((a, i) => { for (const s of signs) { const z = a.map(c => c * s), x = AXES[(i + 1) % 3]; list.push({ body: 'big' + i, z, x, turn: 1, tint: [BRASS, PALE, BRASS][i] }); } });
    for (const x of signs) for (const y of signs) for (const z of signs) list.push({ body: 'mid' + (x * y * z > 0 ? 0 : 1), z: unit([x, y, z]), x: unit([2 * x, -y, -z]), turn: -TEETH[0] / TEETH[1], tint: x * y * z > 0 ? ROSE : SILVER });
    AXES.forEach((a, i) => { const b = AXES[(i + 1) % 3]; for (const s of signs) for (const q of signs) list.push({ body: 'pin', z: unit(a.map((c, j) => c * s + b[j] * q)), x: unit(a.map((c, j) => c * s - b[j] * q)), turn: -TEETH[0] / TEETH[2], tint: PALE }); });
    for (const p of list) p.y = cross(p.z, p.x);
    return list;
  })();
  W.CAM = CAM; W.PLAN = PLAN; W.ANGLES = [BIG, MID, SMALL]; W.TEETH = TEETH;
  const BODIES = {
    big0: () => bigGear(0), big1: () => bigGear(1), big2: () => bigGear(2), mid0: () => midGear(0), mid1: () => midGear(1), pin: pinion, cage, gyro0: () => gyro(false), gyro1: () => gyro(true),
    coil0: () => coil(0), coil1: () => coil(1), coil2: () => coil(2), lamp: lampBody, wheel, rail,
  };
  W.build = () => Object.fromEntries(Object.entries(BODIES).map(([k, make]) => [k, make()]));
  const SHADOWS = ['big0', 'big1', 'big2', 'mid0', 'mid1', 'pin'];

  // ---------- Тень от лампы ----------
  // d — куда от середины шара (в осях шара), lod — насколько размыта: 0 — резкая, 1 — вдвое шире и дальше. Ответ: 1 — темно
  W.SHADE = `
  uniform sampler2D u_cog; uniform float u_run; // картинка колёс сверху; поворот больших
  float cogAt(vec2 p, float k, float wide, float a, float lod) {
    p = mat2(cos(a), -sin(a), sin(a), cos(a)) * p / wide;
    if (max(abs(p.x), abs(p.y)) > 0.98) return 0.0;
    return textureLod(u_cog, (vec2(mod(k, ${f1(COLS)}), floor(k / ${f1(COLS)})) + p * 0.5 + 0.5) / vec2(${f1(COLS)}, ${f1(LINES)}), lod).r;
  }
  float shadeAt(vec3 d, float lod) {
    vec3 a = abs(d), s = vec3(d.x < 0.0 ? -1.0 : 1.0, d.y < 0.0 ? -1.0 : 1.0, d.z < 0.0 ? -1.0 : 1.0);
    // большое колесо — у ближайшей оси, среднее — у ближайшей вершины куба, малое — у ближайшего ребра
    float k = a.z >= a.x && a.z >= a.y ? 0.0 : a.x >= a.y ? 1.0 : 2.0;
    vec3 e = k < 0.5 ? d.xyz : k < 1.5 ? d.yzx : d.zxy; float sg = e.z < 0.0 ? -1.0 : 1.0;
    float v = cogAt(vec2(e.x, e.y * sg) / abs(e.z), k, ${f1(WIDE[0])}, u_run, lod);
    vec3 z = s * ${f1(1 / Math.sqrt(3))}, x = vec3(2.0 * s.x, -s.y, -s.z) * ${f1(1 / Math.sqrt(6))}; float t = dot(d, z);
    v = max(v, cogAt(vec2(dot(d, x), dot(d, cross(z, x))) / t, s.x * s.y * s.z > 0.0 ? 3.0 : 4.0, ${f1(WIDE[3])}, u_run * ${f1(-TEETH[0] / TEETH[1])}, lod));
    float low = min(a.x, min(a.y, a.z)); // малое лежит в плоскости двух больших координат
    vec3 p = low == a.x ? vec3(0.0, s.y, 0.0) : low == a.y ? vec3(0.0, 0.0, s.z) : vec3(s.x, 0.0, 0.0), q = low == a.x ? vec3(0.0, 0.0, s.z) : low == a.y ? vec3(s.x, 0.0, 0.0) : vec3(0.0, s.y, 0.0);
    z = (p + q) * 0.70710678; x = (p - q) * 0.70710678; t = dot(d, z);
    v = max(v, cogAt(vec2(dot(d, x), dot(d, cross(z, x))) / t, 5.0, ${f1(WIDE[5])}, u_run * ${f1(-TEETH[0] / TEETH[2])}, lod));
    return v;
  }
  // Клетка под колёсами: кольца (одна координата — ноль) и дуги (две одинаковые)
  float barsAt(vec3 d, float soft) {
    vec3 a = abs(d); float lo = min(a.x, min(a.y, a.z)), hi = max(a.x, max(a.y, a.z)), mi = a.x + a.y + a.z - lo - hi;
    return 1.0 - min(smoothstep(0.030 - soft, 0.030 + soft, lo), smoothstep(0.022 - soft, 0.022 + soft, (mi - lo) * 0.7071));
  }`;
  // Картинка колёс сверху — сами тела, спроецированные из середины шара
  W.VS_COG = `#version 300 es
  layout(location=0) in vec4 a_p; uniform vec3 u_cell; // клетка и полуширина
  void main() { vec2 p = a_p.xy / a_p.z / u_cell.z * 0.5 + 0.5; gl_Position = vec4((p + u_cell.xy) / vec2(${f1(COLS)}, ${f1(LINES)}) * 2.0 - 1.0, 0.0, 1.0); }`;
  W.FS_COG = `#version 300 es
  precision mediump float; out vec4 o; void main() { o = vec4(1.0); }`;

  // ---------- Рисунок ----------
  W.VS = `#version 300 es
  layout(location=0) in vec4 a_p; layout(location=1) in vec3 a_n;
  uniform mat3 u_m, u_f;    // деталь → механизм, механизм → к зрителю
  uniform vec4 u_grow;      // во сколько раз больше, виток: на сколько раскрутился; закручено всё, стянуто
  uniform vec2 u_shake;
  out vec3 v_p, v_n, v_l, v_f; out float v_m;
  void main() {
    vec3 p = a_p.xyz * u_grow.x; float w = u_grow.y * (0.5 - p.y); p.xz = mat2(cos(w), sin(w), -sin(w), cos(w)) * p.xz;
    vec3 f = u_m * p, q = u_f * f, n = u_f * (u_m * a_n);
    // пространство закручено вокруг взгляда: у края сильнее, чем в середине
    float t = u_grow.z * dot(q, q) * 1.6, c = cos(t), s = sin(t); mat2 tw = mat2(c, s, -s, c); q.xy = tw * q.xy; n.xy = tw * n.xy;
    q *= 1.0 - u_grow.w * exp(-dot(q, q) * 2.0);
    v_p = q; v_n = n; v_l = a_p.xyz / 32000.0; v_f = f; v_m = a_p.w;
    gl_Position = vec4(q.xy + u_shake, -q.z * 0.7, 1.0 - q.z / ${f1(CAM)});
  }`;
  W.FS = (lib, hall, room) => `#version 300 es
  precision highp float;
  in vec3 v_p, v_n, v_l, v_f; in float v_m; out vec4 o;
  uniform vec4 u_tint, u_mr, u_in; // свой металл и цела ли скорлупа; большое колесо: где просвет, половина, 0, это колесо?; мяч внутри: x, y, сила, z
  uniform vec3 u_ax, u_mo; uniform vec4 u_k; // ось детали; свет зала; лампа, виден ли сквозь скорлупу зал, накал детали, время
  uniform vec2 u_cs; uniform vec4 u_mc[4];
  ${lib}${hall}${room}
  ${W.SHADE}
  const vec3 WARM = vec3(1.0, 0.66, 0.30);
  float n1(float x) { float i = floor(x), f = fract(x); return mix(h11(i), h11(i + 1.0), f * f * (3.0 - 2.0 * f)); }
  void main() {
    vec3 N = normalize(v_n), P = v_p, V = normalize(vec3(0.0, 0.0, ${f1(CAM)}) - P); float r = length(P); bool back = !gl_FrontFacing; if (back) N = -N;
    float m = floor(v_m + 0.5); bool own = m < 1.5; float gloss = mod(m, 2.0) > 0.5 || m > 3.5 ? 1.0 : 0.0;
    vec3 base = own ? u_tint.rgb : m < 3.5 ? vec3(0.70, 0.74, 0.80) * (1.0 + 0.25 * u_mr.w) : m < 4.5 ? vec3(0.9, 0.05, 0.10) : m < 5.5 ? vec3(0.10, 0.24, 0.85) : vec3(1.0, 0.72, 0.30);
    float ao = 1.0, slot = 0.0, lr = length(v_l.xy) / max(v_l.z, 0.05);
    if (u_mr.w > 0.5) { // большое колесо: просвет выломан, в ободе прорези
      float th = atan(v_f.y, v_f.x), part = mod(th - u_mr.x + PI, TAU) - PI, wr = length(v_l.xy), jag = 0.030 * (n1(wr * 60.0 + 9.0 * sign(part)) - 0.5) + 0.02 * (n1(v_l.z * 90.0 + wr * 40.0) - 0.5);
      if (abs(part) < u_mr.y + jag) discard;
      if (back) { o = vec4(sqrt(vec3(0.9, 0.42, 0.15) * (0.25 + 0.6 * u_k.x) * (0.6 + 0.6 * n1(wr * 150.0 + v_l.z * 70.0)) * 0.25), 1.0); return; } // излом: рваный металл светится от лампы
      if (abs(v_l.z) > 0.044) {
        float wa = atan(v_l.y, v_l.x), lane = (wr - ${f1(INR + 0.017)}) / 0.0245, row = floor(lane), n0 = 96.0, col = floor(wa / TAU * n0);
        vec2 s = vec2((fract(wa / TAU * n0) - 0.5) * TAU / n0 * wr, (fract(lane) - 0.5) * 0.0245); float ho = length(vec2(max(abs(s.x) - 0.006, 0.0), s.y)) - 0.0068;
        float cut = step(0.0, row) * step(row, 2.0) * step(0.60, h11(mod(col, n0) * 1.7 + row * 37.0));
        slot = cut * (1.0 - smoothstep(-0.0015, 0.0015, ho)); ao *= 1.0 - 0.5 * cut * (1.0 - smoothstep(0.0, 0.006, ho));
        ao *= 1.0 - 0.6 * (exp(-pow((wr - ${f1(ROOT - 0.010)}) / 0.0035, 2.0)) + exp(-pow((wr - ${f1(INR + 0.012)}) / 0.0035, 2.0)));
      }
    } else if (own && gloss < 0.5) { // канавки на ободе и ступице
      ao *= 1.0 - 0.55 * (exp(-pow((lr - 0.600) / 0.004, 2.0)) + exp(-pow((lr - 0.322) / 0.0035, 2.0)) + 0.7 * exp(-pow((lr - 0.146) / 0.003, 2.0)));
    }
    // шлифовка по кругу: тонкие риски качают блик
    vec3 G = normalize(cross(u_ax, P) + 1e-5); float fine = length(v_l.xy) * 420.0, line = (n1(fine + u_tint.g * 50.0) - 0.5) * (1.0 - smoothstep(0.35, 1.0, fwidth(fine))); vec3 Nb = gloss > 0.5 ? N : normalize(N + 0.07 * line * normalize(cross(G, N)));
    vec3 pt = P * RB, E = reflect(-V, Nb); float nv = max(dot(Nb, V), 0.0), fres = pow(1.0 - nv, 5.0);
    vec3 tone = mix(base, vec3(1.0), fres * 0.8);
    vec3 d = vec3(P.x * u_cs.x - P.z * u_cs.y, P.y, P.x * u_cs.y + P.z * u_cs.x); // в осях шара
    // зал отражается в металле; внутрь клетки его свет доходит слабо, и колёса спереди его застят
    float deep = smoothstep(0.30, 0.60, r), seen = u_k.y * (0.22 + 0.78 * deep) * (0.35 + 0.65 * smoothstep(-0.5, 0.3, P.z));
    vec3 sky = u_mo * (0.10 + 1.5 * smoothstep(-0.1, 0.9, E.y) + 0.9 * smoothstep(0.35, 0.75, abs(E.x)) * (1.0 - smoothstep(0.75, 0.95, abs(E.x))));
    vec3 rm = vec3(0.0); if (seen > 0.05) rm = room(pt, E, gloss > 0.5 ? 2.5 : 4.0) * 1.2; float hi = max(rm.r, max(rm.g, rm.b)); rm *= (0.30 + 0.70 * smoothstep(0.05, 0.75, hi)) / (1.0 + 2.0 * hi); // яркое в отражении — не добела, тёмное — темнее: металл контрастен
    vec3 c = tone * (rm * 0.95 + sky * 0.5) * seen * ao;
    // лампа в середине
    vec3 L = -P / max(r, 1e-3); float power = u_k.x * (0.04 + 0.27 / (r * r + 0.05));
    float bars = 1.0, shade = 1.0; if (r > 0.47) bars -= 0.75 * barsAt(normalize(d), 0.008); if (r > 0.665) shade -= 0.92 * shadeAt(normalize(d), 1.5);
    float nl = max(dot(Nb, L), 0.0); vec3 H = normalize(L + V); float nh = max(dot(Nb, H), 0.0), th = dot(H, G), silk = gloss > 0.5 ? pow(nh, 60.0) * 2.0 : pow(nh, 9.0) * exp(-th * th * 26.0);
    c += base * WARM * power * bars * shade * ao * (0.75 * nl + 1.6 * silk * smoothstep(0.0, 0.1, nl));
    // целая скорлупа изнутри вся в свете лампы, с тенями колёс, — он возвращается на внешние стороны
    if (u_tint.a > 0.0) { vec3 b = vec3(E.x * u_cs.x - E.z * u_cs.y, E.y, E.x * u_cs.y + E.z * u_cs.x); c += tone * WARM * u_k.x * u_tint.a * ao * (0.025 + (deep > 0.05 ? (gloss > 0.5 ? 0.30 : 0.15) * (1.0 - 0.85 * shadeAt(b, 2.5)) * deep : 0.0)); }
    // окна зала: на шлифованном круге блик — «бабочкой», и колесо поворачивается под ним
    vec3 win = 0.16 * u_mo / (0.10 + max(u_mo.r, max(u_mo.g, u_mo.b)));
    for (int i = 0; i < 2; i++) {
      L = i == 0 ? vec3(-0.62, 0.38, 0.69) : vec3(0.70, 0.10, 0.71); H = normalize(L + V); nh = max(dot(Nb, H), 0.0); th = dot(H, G);
      c += tone * win * seen * ao * (gloss > 0.5 ? 5.0 * pow(nh, 90.0) : 4.0 * pow(nh, 14.0) * exp(-th * th * 110.0));
    }
    c += base * WARM * u_k.x * ao * 0.30 * pow(1.0 - nv, 3.0) * smoothstep(0.35, 0.55, r); // края против лампы светятся
    // цветные прожекторы
    for (int i = 0; i < 4; i++) {
      vec3 q = u_mc[i].rgb; if (q.r + q.g + q.b <= 0.0) break;
      L = normalize(vec3(cos(u_mc[i].w), sin(u_mc[i].w), 1.25)); H = normalize(L + V); nh = max(dot(Nb, H), 0.0); th = dot(H, G);
      c += tone * q * ao * (0.25 + 0.75 * deep) * smoothstep(-0.55, 0.15, P.z) * (0.07 * max(dot(Nb, L), 0.0) + (gloss > 0.5 ? 0.9 * pow(nh, 70.0) : 0.55 * pow(nh, 18.0) * exp(-th * th * 90.0)));
    }
    // мяч внутри светит сам
    if (u_in.z > 0.0) { vec3 q = vec3(u_in.xy, u_in.w) - P; float l2 = dot(q, q); q *= inversesqrt(l2); H = normalize(q + V); c += base * vec3(1.0, 0.72, 0.42) * u_in.z * ao * (0.030 / (l2 + 0.02)) * (0.6 * max(dot(Nb, q), 0.0) + 1.6 * pow(max(dot(Nb, H), 0.0), 24.0)); }
    c = mix(c, vec3(1.0, 0.55, 0.20) * (0.12 + 0.8 * u_k.x), slot);
    float top = max(c.r, max(c.g, c.b)); if (top > 0.4) c *= (0.4 + 0.62 * (1.0 - exp((0.4 - top) * 1.3))) / top; // сколько света ни падай, металл не выгорает добела
    if (u_mr.w > 0.5) c += vec3(1.0, 0.70, 0.36) * u_k.x * ao * smoothstep(0.02, 0.5, dot(N, -P / max(r, 1e-3))) * 0.5; // внутренний край большого колеса — весь в свете лампы
    if (m > 3.5 && m < 4.5) c = vec3(0.50, 0.012, 0.035) * (0.10 * u_k.y + u_k.x * (0.25 + 0.9 * pow(1.0 - nv, 1.5))) + 0.5 * c;
    if (m > 4.5 && m < 5.5) c += vec3(0.05, 0.16, 0.62) * (0.10 * u_k.y + 0.55 * u_k.x * (0.35 + 0.65 * pow(1.0 - nv, 2.0))); // воронёная сталь: синева
    if (m > 6.5) c = mix(vec3(1.0, 0.55, 0.18), vec3(1.0, 0.86, 0.60), pow(nv, 1.6)) * (0.3 + 1.9 * nv) * u_k.x + 0.02;
    c += vec3(1.0, 0.42, 0.12) * u_k.z;
    o = vec4(sqrt(clamp(c, 0.0, 4.0) * 0.25), 1.0);
  }`;

  // ---------- В кадре ----------
  // mech(q) — что видно в точке q (доли радиуса шара, y вверх): цвет, умноженный на непрозрачность, и она сама. haze — свет лампы в пыли
  W.LOOK = `
  uniform sampler2D u_mech; uniform vec4 u_lk, u_in; // механизм; сила лампы, время, скорлупа 0…1, 0; мяч внутри: x, y, сила, радиус
  const vec3 WARM = vec3(1.0, 0.66, 0.30);
  vec3 tone(vec3 c) { return pow(c, vec3(0.92)) * 1.08; } // в игре свет складывается без поправки на глаз: тени здесь поднимаем сами
  vec4 mech(vec2 q) {
    vec4 t = textureLod(u_mech, q * 0.5 + 0.5, 0.3); vec3 c = t.rgb / max(t.a, 1e-3); c = tone(c * c * 4.0) * t.a;
    if (u_in.z > 0.0) { // мяч: светится сам, виден всегда
      float d = length(q - u_in.xy) / max(u_in.w, 1e-3), on = (1.0 - smoothstep(0.86, 1.06, d)) * min(1.0, u_in.z * 3.0);
      c += vec3(1.0, 0.6, 0.3) * u_in.z * exp(-d * d * 0.35) * 0.35; c = mix(c, mix(vec3(1.0, 0.62, 0.28), vec3(1.0, 0.95, 0.85), smoothstep(0.9, 0.1, d)) * 1.5, on); t.a = max(t.a, on);
    }
    return vec4(c, t.a);
  }
  vec3 haze(vec2 q) { // лампа светится в пыли, а колёса перед ней её застят: где спереди металл, там дымка тоньше
    vec4 s = textureLod(u_mech, q * 0.5 + 0.5, 4.0); vec3 g = s.rgb * s.rgb * 4.0; float r = length(q);
    return max(g - 0.5, 0.0) * 0.16 + WARM * WARM * u_lk.x * (0.42 * exp(-r * 5.0) + 0.008 * u_lk.z);
  }`;

  // ---------- Видеокарта ----------
  W.painter = function (gl, program, lib, hall, room) {
    const pWork = program(W.VS, W.FS(lib, hall, room), true), pCog = program(W.VS_COG, W.FS_COG, true);
    const A = { programs: [pWork, pCog], cogs: null, tex: null }, parts = {};
    let size = 0, soft = null, msaa = null, zbuf = null, fbIn = null, fbOut = null;
    const bind = (unit, t) => { gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, t); };
    A.count = 0;
    A.init = async pause => {
      const all = {}; let nv = 0, ni = 0;
      for (const k in BODIES) { const t = performance.now(); all[k] = BODIES[k](); if (performance.now() - t > 5) await pause(); } // частями, чтобы меню не дёргалось
      for (const k in all) { nv += all[k].v.length / 7; ni += all[k].ix.length; }
      const buf = new ArrayBuffer(nv * 12), s = new Int16Array(buf), b = new Int8Array(buf), ix = new Uint32Array(ni); let v = 0, i = 0;
      for (const k in all) {
        const q = all[k], base = v;
        parts[k] = [i, q.ix.length];
        for (let j = 0; j < q.v.length; j += 7, v++) { for (let c = 0; c < 3; c++) { s[v * 6 + c] = Math.round(q.v[j + c] * 32000); b[v * 12 + 8 + c] = Math.round(q.v[j + 4 + c] * 127); } s[v * 6 + 3] = q.v[j + 3]; }
        for (const j of q.ix) ix[i++] = base + j;
      }
      A.count = ni / 3; A.verts = nv;
      A.vao = gl.createVertexArray(); gl.bindVertexArray(A.vao);
      gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, buf, gl.STATIC_DRAW);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, ix, gl.STATIC_DRAW);
      gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 4, gl.SHORT, false, 12, 0); gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 3, gl.BYTE, true, 12, 8);
      gl.bindVertexArray(null);
      await pause();
      // тени: колёса сверху
      const w = CELL * COLS, h = CELL * LINES;
      A.cogs = gl.createTexture(); bind(0, A.cogs); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      const fb = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, fb); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, A.cogs, 0);
      gl.viewport(0, 0, w, h); gl.disable(gl.BLEND); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); gl.useProgram(pCog.p); gl.bindVertexArray(A.vao);
      SHADOWS.forEach((k, n) => { gl.uniform3f(pCog.u.u_cell, n % COLS, Math.floor(n / COLS), WIDE[n] * 32000 / 32000); gl.drawElements(gl.TRIANGLES, parts[k][1], gl.UNSIGNED_INT, parts[k][0] * 4); });
      gl.bindVertexArray(null); gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.deleteFramebuffer(fb);
      bind(0, A.cogs); gl.generateMipmap(gl.TEXTURE_2D);
      for (const [k, x] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, x);
    };
    function resize(n) {
      if (n === size && soft === AK.R.aa) return;
      for (const t of [A.tex]) if (t) gl.deleteTexture(t);
      for (const t of [msaa, zbuf]) if (t) gl.deleteRenderbuffer(t);
      size = n; soft = AK.R.aa; // без сглаживания — процессору вместо видеокарты и слабым картам
      const many = soft ? Math.min(4, gl.getParameter(gl.MAX_SAMPLES)) : 0;
      fbIn = fbIn || gl.createFramebuffer(); fbOut = fbOut || gl.createFramebuffer();
      msaa = gl.createRenderbuffer(); gl.bindRenderbuffer(gl.RENDERBUFFER, msaa); gl.renderbufferStorageMultisample(gl.RENDERBUFFER, many, gl.RGBA8, n, n);
      zbuf = gl.createRenderbuffer(); gl.bindRenderbuffer(gl.RENDERBUFFER, zbuf); gl.renderbufferStorageMultisample(gl.RENDERBUFFER, many, gl.DEPTH_COMPONENT24, n, n);
      gl.bindFramebuffer(gl.FRAMEBUFFER, fbIn); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, msaa); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, zbuf);
      A.tex = gl.createTexture(); bind(0, A.tex); gl.texStorage2D(gl.TEXTURE_2D, Math.floor(Math.log2(n)) + 1, gl.RGBA8, n, n);
      for (const [k, x] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, x);
      gl.bindFramebuffer(gl.FRAMEBUFFER, fbOut); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, A.tex, 0);
    }
    const m = new Float32Array(9), spun = (x, y, z, a) => { const c = Math.cos(a), s = Math.sin(a); for (let i = 0; i < 3; i++) { m[i] = x[i] * c + y[i] * s; m[3 + i] = y[i] * c - x[i] * s; m[6 + i] = z[i]; } return m; };
    const turnY = a => { const c = Math.cos(a), s = Math.sin(a); return [c, 0, -s, 0, 1, 0, s, 0, c]; };
    const X0 = [1, 0, 0], Y0 = [0, 1, 0], Z0 = [0, 0, 1];
    // e.wk: run — поворот больших, phi — шара, face — колеса, gap/half/spin — просвет и поворот колеса, core — целых витков, snap — лопается ещё один 0…1,
    // twist, pinch — пространство, lamp — сила лампы, hall — виден ли зал, bare — без скорлупы
    A.render = (e, px, setHall) => {
      const q = e.wk, u = pWork.u;
      resize(Math.max(64, Math.min(Math.max(640, px), px * (AK.R.aa ? FINE[q.shell > 0.5 ? 1 : 0] : 1))) >> 4 << 4);
      gl.bindFramebuffer(gl.FRAMEBUFFER, fbIn); gl.viewport(0, 0, size, size); gl.disable(gl.BLEND); gl.enable(gl.DEPTH_TEST); gl.depthMask(true); gl.depthFunc(gl.LEQUAL); gl.clearColor(0, 0, 0, 0); gl.clearDepth(1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      gl.enable(gl.CULL_FACE); gl.cullFace(gl.BACK); gl.frontFace(gl.CCW);
      gl.useProgram(pWork.p); setHall(u);
      gl.activeTexture(gl.TEXTURE0 + 10); gl.bindTexture(gl.TEXTURE_2D, A.cogs); gl.uniform1i(u.u_cog, 10); gl.uniform1f(u.u_run, q.run);
      gl.uniform2f(u.u_cs, Math.cos(q.phi), Math.sin(q.phi)); gl.uniform3fv(u.u_mo, e.mo); gl.uniform4fv(u.u_mc, e.mc); gl.uniform4fv(u.u_in, e.inside); gl.uniform2f(u.u_shake, 0, 0);
      gl.bindVertexArray(A.vao);
      const ball = turnY(q.phi), face = turnY(q.face);
      const put = (name, mat, frame, tint, axis, hot = 0, grow = 1, wind = 0) => {
        gl.uniformMatrix3fv(u.u_m, false, mat); gl.uniformMatrix3fv(u.u_f, false, frame); gl.uniform4f(u.u_tint, tint[0], tint[1], tint[2], q.shell);
        gl.uniform3f(u.u_ax, frame[0] * axis[0] + frame[3] * axis[1] + frame[6] * axis[2], frame[1] * axis[0] + frame[4] * axis[1] + frame[7] * axis[2], frame[2] * axis[0] + frame[5] * axis[1] + frame[8] * axis[2]);
        gl.uniform4f(u.u_grow, grow / 32000, wind, q.twist, q.pinch); gl.uniform4f(u.u_k, q.lamp, q.hall, hot, e.t);
        gl.drawElements(gl.TRIANGLES, parts[name][1], gl.UNSIGNED_INT, parts[name][0] * 4);
      };
      gl.uniform4f(u.u_mr, 0, 0, 0, 0);
      // от ближних к дальним: закрытое передними не считается
      const sn = Math.sin(q.phi), cs = Math.cos(q.phi), near = PLAN.map(p => [cs * p.z[2] - sn * p.z[0], p]).sort((a, b) => b[0] - a[0]), gears = list => { for (const [, p] of list) put(p.body, spun(p.x, p.y, p.z, q.run * p.turn), ball, p.tint, p.z); }, half = near.findIndex(a => a[0] < 0);
      gears(near.slice(0, half));
      put('cage', spun(X0, Y0, Z0, 0), ball, BRONZE, Y0);
      // гироскоп: внешнее кольцо — вокруг оси шара, внутреннее в нём — вокруг своих цапф
      const a = q.run * 1.35 + 0.6, b = q.run * 2.1 + 1.1, ca = Math.cos(a), sa = Math.sin(a), cb = Math.cos(b), sb = Math.sin(b), gx = [ca, 0, -sa], gz = [sa, 0, ca], iy = [gz[0] * sb, cb, gz[2] * sb], iz = [gz[0] * cb, -sb, gz[2] * cb];
      put('gyro0', spun(gx, Y0, gz, 0), ball, ROSE, gz); put('gyro1', spun(gx, iy, iz, 0), ball, PALE, iz);
      put('lamp', spun(X0, Y0, Z0, 0), ball, BRASS, Y0);
      const br = 0.03 * Math.sin(b);
      for (let k = 0; k < 3; k++) if (k < q.core) put('coil' + k, spun(X0, Y0, Z0, 0), ball, SILVER, Y0, 0, 1 + br, br * 3);
      if (q.snap > 0 && q.core < 3) { const s = q.snap; put('coil' + q.core, spun(X0, Y0, Z0, 0), ball, SILVER, Y0, 1.4 * (1 - s), 1 + 1.2 * s * s, 9 * s); }
      gears(near.slice(half));
      if (q.wheel) {
        put('rail', spun(X0, Y0, Z0, 0), face, BRONZE, Z0);
        gl.disable(gl.CULL_FACE); gl.uniform4f(u.u_mr, q.gap, q.half, 0, 1);
        put('wheel', spun(X0, Y0, Z0, q.spin), face, SILVER, Z0);
      }
      gl.bindVertexArray(null); gl.disable(gl.CULL_FACE); gl.disable(gl.DEPTH_TEST);
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER, fbIn); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, fbOut); gl.blitFramebuffer(0, 0, size, size, 0, 0, size, size, gl.COLOR_BUFFER_BIT, gl.NEAREST);
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER, fbIn); gl.invalidateFramebuffer(gl.READ_FRAMEBUFFER, [gl.COLOR_ATTACHMENT0, gl.DEPTH_ATTACHMENT]);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null); bind(0, A.tex); gl.generateMipmap(gl.TEXTURE_2D); bind(0, null);
    };
    return A;
  };
})(window.AK);
