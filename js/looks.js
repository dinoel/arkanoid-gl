'use strict';
// Виды ракетки: катер, а за каждые десять нашивок (badges.js) — деревянная, перламутровая, двухголовый угорь и золотая.
// Разница только в красоте: каждая вписана в одну и ту же физическую капсулу. Пушки лазера, камень, лава и оглушение
// рисуются поверх любой (draw.js). Картинки для страницы нашивок делает tools/looks.cjs.
(function (AK) {
  const { U, R } = AK, { clamp, TAU } = U;
  const NAMES = ['The Launch', 'Old Wood', 'Mother-of-Pearl', 'Two-Headed Eel', 'Gold of the Sea'];
  const LX = -0.45, LY = -0.89;
  const MAX = 64, xs = new Float32Array(MAX), ys = new Float32Array(MAX), ws = new Float32Array(MAX), as = new Float32Array(MAX), cap = new Float32Array(52);
  const film = [0, 0, 0];

  // ---------- Чем рисуем ----------
  // Детали нарисованы для корпуса высотой 22 (r = 11), q — во сколько раз этот больше. Место на ракетке: u — px от середины, v — высота в долях корпуса (−1 — верх, 1 — низ): у торцов всё сходится
  let p, q, half;
  const tall = u => { const d = Math.abs(u) - p.hw; return d <= 0 ? p.r : Math.sqrt(Math.max(0, p.r * p.r - d * d)); };
  const Y = (u, v) => p.y + v * tall(u);
  // Полоса вдоль корпуса от v = a(z) до b(z), z = −1…1; сверху цвет c, снизу d
  function band(a, b, c, d = c, inset = 0, n = 22) {
    R.color(...c); R.color2(...d);
    const at = i => { const s = i / n * 2 - 1; return Math.sign(s) * (half - inset) * (1 - (1 - Math.abs(s)) ** 1.6); }; // к торцам — чаще
    for (let i = 0; i < n; i++) {
      const u = at(i), w = at(i + 1), k = u / half, l = w / half;
      R.quadG(p.x + u, Y(u, a(k)), p.x + w, Y(w, a(l)), p.x + w, Y(w, b(l)), p.x + u, Y(u, b(k)));
    }
  }
  const is = v => () => v;
  function ribbon(n, fn) { for (let i = 0; i < n; i++) { const [x, y, w, a = 1] = fn(i / (n - 1)); xs[i] = x; ys[i] = y; ws[i] = w; as[i] = a; } R.ribbon(xs, ys, ws, as, n); }
  function hull(r) { let i = 0; for (let e = 1; e >= -1; e -= 2) for (let s = 0; s <= 12; s++) { const a = e * (-Math.PI / 2 + s / 12 * Math.PI); cap[i++] = p.x + e * (p.hw + Math.cos(a) * r); cap[i++] = p.y + Math.sin(a) * r * e * e; } return cap; }
  const back = (c, a) => { R.lit(0); R.color(...c, a + p.flash * 0.15, 1); R.soft(p.x, p.y, 52 * q); };

  // ---------- Катер ----------
  // С него начинают все: корпус с кабиной и боковые двигатели
  function launch(g, t, glow) {
    const { x, y, hw, r } = p;
    R.color(0.04, 0.66, 1, 0.22 + p.flash * 0.15, 1); R.soft(x, y, 52 * q);
    R.lit(R.gi ? 0.48 : 0);
    R.color(0.025, 0.055, 0.12, 1); R.poly(hull(r));
    R.color(0.19, 0.35, 0.56, 1); R.color2(0.9, 0.97, 1, 1);
    R.polyShade(hull(r - 1.2 * q), x, y - 5 * q, LX, LY, 0.68);
    R.color(0.92, 0.98, 1, 1); R.color2(0.21, 0.39, 0.59, 1);
    R.rectV(x - hw, y - r + q, 2 * hw, 14 * q);
    R.color(0.018, 0.048, 0.12, 1); R.rect(x - hw, y - 4 * q, 2 * hw, 10 * q);
    R.lit(0);
    R.color(0.55, 1, 1, 1); R.rect(x - hw, y - r + q, 2 * hw, 1.6 * q);
    R.color(0.02, 0.68 + glow * 0.52, 1.2, 1); R.rect(x - hw, y - 2 * q, 2 * hw, 3.2 * q);
    // Фонарь кабины с двойной гранью, воздухозаборники, жар сопел
    for (const side of [-1, 1]) {
      const ex = x + side * hw, sx = side * q;
      R.color(0.08, 0.16, 0.28, 1);
      R.quad(x, y - 9 * q, x + sx * 9, y - 9 * q, x + sx * 18, y + 6 * q, x, y + 8 * q);
      R.color(0.32, 1, 1, 1); R.color2(0.01, 0.18, 0.48, 1);
      R.quadG(x, y - 7 * q, x + sx * 7, y - 7 * q, x + sx * 13, y + 3 * q, x, y + 5 * q);
      R.color(0.7, 0.92, 1, 1); R.line(x + sx * 9, y - 8 * q, x + sx * 17, y + 5 * q, 1.5 * q);
      R.color(0.025, 0.07, 0.14, 1);
      for (let k = 0; k < 3; k++) {
        const a = ex - sx * (12 + k * 4);
        R.line(a, y - 6 * q, a - sx * 4, y + 4 * q, 2 * q);
      }
      R.disc(ex, y, r - 1.2 * q);
      R.color(1, 0.25, 0.025, 1); R.ring(ex, y, r - 2 * q, 0.22);
      R.color(1, 0.43, 0.08, 1); R.sphere(ex, y, r - 5 * q);
      R.color(1, 0.88, 0.47, 1); R.disc(ex, y, 2.6 * q);
      R.color(1, 0.24, 0.04, glow * 0.75, 1); R.soft(ex, y, r * 2.3);
    }
  }

  // ---------- Деревянная ----------
  // Доски с прожилками, верёвочные обмотки, медные гвозди и фонарик в иллюминаторе
  function wood(g, t, glow) {
    back([1, 0.55, 0.16], 0.16);
    R.lit(R.gi ? 0.3 : 0);
    R.color(0.09, 0.035, 0.012, 1); R.poly(hull(p.r));
    band(is(-0.9), is(-0.34), [0.98, 0.66, 0.34, 1], [0.8, 0.44, 0.17, 1], 1.4 * q);
    band(is(-0.28), is(0.3), [0.74, 0.39, 0.15, 1], [0.6, 0.29, 0.1, 1], 1.4 * q);
    band(is(0.36), is(0.9), [0.52, 0.24, 0.085, 1], [0.27, 0.11, 0.04, 1], 1.4 * q);
    // прожилки: волнистые, у каждой доски свои; сучок
    R.color(0.3, 0.12, 0.04, 0.5);
    for (let i = 0; i < 6; i++) {
      const v = [-0.72, -0.52, -0.1, 0.12, 0.52, 0.7][i], x0 = [-0.88, -0.35, -0.6, 0.05, -0.8, -0.1][i], x1 = [0.2, 0.9, 0.4, 0.92, 0.1, 0.8][i];
      ribbon(14, z => { const u = (x0 + (x1 - x0) * z) * half; return [p.x + u, Y(u, v + 0.06 * Math.sin(u * 0.13 / q + i * 2)), 0.75 * q, Math.sin(z * Math.PI)]; });
    }
    for (const [u, v] of [[-0.3, -0.62], [0.34, 0.02]]) { R.color(0.42, 0.18, 0.06, 0.9); R.oval(p.x + u * half, Y(u * half, v), 3.4 * q, 0, 0, 1.7 * q); R.color(0.22, 0.08, 0.03, 0.9); R.oval(p.x + u * half, Y(u * half, v), 1.7 * q, 0, 0, 0.8 * q); }
    // верёвка: витки наискось, у каждого тень и блик
    for (const s of [-1, 1]) for (const [at, n] of [[p.hw - 3 * q, 4], [p.hw * 0.42, 3]]) for (let i = 0; i < n; i++) {
      const u = s * (at - (i - (n - 1) / 2) * 3.7 * q);
      for (const [c, w, d] of [[[0.16, 0.08, 0.03, 0.95], 2.7, 0], [[0.93, 0.68, 0.36, 1], 2, 0], [[1, 0.9, 0.62, 0.9], 0.8, -0.5]]) {
        R.color(...c); ribbon(9, z => { const v = z * 2 - 1; return [p.x + u + (1.7 * v + d) * q, p.y + v * p.r * 0.99, w * q * (1 - 0.25 * v * v)]; });
      }
    }
    R.lit(0);
    for (const s of [-1, 1]) for (const k of [0.66, 0.24]) { // гвозди
      const u = s * p.hw * k;
      R.color(0.3, 0.12, 0.03, 1); R.disc(p.x + u, Y(u, 0), 2.6 * q); R.color(1, 0.72, 0.36, 1); R.sphere(p.x + u, Y(u, 0), 2.1 * q);
    }
    // фонарик
    R.color(0.2, 0.08, 0.02, 1); R.disc(p.x, p.y, 9 * q); R.color(0.93, 0.62, 0.26, 1); R.disc(p.x, p.y, 8 * q); R.color(1, 0.86, 0.5, 1); R.ring(p.x, p.y, 7.9 * q, 0.16);
    R.color(0.4, 0.13, 0.02, 1); R.disc(p.x, p.y, 5.8 * q);
    const f = 0.9 + 0.1 * Math.sin(t * 9) * Math.sin(t * 5.3);
    R.color(1, 0.6 + 0.2 * glow, 0.18, 1); R.sphere(p.x, p.y, 5.4 * q); R.color(1, 0.95, 0.7, 1); R.disc(p.x, p.y + 0.8 * q, 2.5 * f * q);
    R.color(1, 0.55, 0.15, (0.35 + 0.5 * glow) * f, 1); R.soft(p.x, p.y, 25 * q);
  }

  // ---------- Перламутровая ----------
  // Раковины на торцах, перламутр переливается, по борту — нитка жемчуга
  function pearl(g, t, glow) {
    back([0.75, 0.6, 1], 0.2);
    R.lit(R.gi ? 0.25 : 0);
    R.color(0.17, 0.1, 0.28, 1); R.poly(hull(p.r));
    const n = 26, at = i => (i / n * 2 - 1) * (half - 1.3 * q);
    for (let i = 0; i < n; i++) {
      const u = at(i), w = at(i + 1);
      U.film(u * 0.006 / q + t * 0.1, film);
      const c = k => k.map((v, j) => v * (0.5 + 0.5 * film[j]));
      R.color(...c([0.98, 0.9, 1]), 1); R.color2(...c([0.5, 0.42, 0.72]), 1);
      R.quadG(p.x + u, Y(u, -0.92), p.x + w, Y(w, -0.92), p.x + w, Y(w, 0.92), p.x + u, Y(u, 0.92));
    }
    // волны перламутра
    for (let i = 0; i < 4; i++) {
      R.color(i % 2 ? 1 : 0.55, i % 2 ? 0.7 : 0.95, i % 2 ? 0.85 : 1, 0.6);
      ribbon(26, z => { const u = (z * 2 - 1) * (p.hw - 4 * q); return [p.x + u, Y(u, -0.6 + 0.36 * i + 0.12 * Math.sin(u * 0.09 / q + i * 1.7 + t * 0.5)), 1.1 * q, Math.sin(z * Math.PI) ** 0.5]; });
    }
    // раковина: веер рёбер от середины к торцу
    for (const s of [-1, 1]) {
      const x = p.x + s * (p.hw - 7 * q), l = p.r + 5.6 * q;
      for (let i = 0; i < 7; i++) {
        const a = (i - 3) * 0.37, c = Math.cos(a), sn = Math.sin(a), len = Math.min(l, (p.r - 1.6 * q) / Math.max(0.001, Math.abs(sn)) + 0.2 * q);
        R.color(0.5, 0.26, 0.42, 1); ribbon(6, z => [x + s * c * len * z, p.y + sn * len * z, (0.8 + 3.1 * z) * q]);
        R.color(1, 0.6 + 0.07 * (3 - Math.abs(i - 3)), 0.7, 1); ribbon(6, z => [x + s * c * len * z * 0.96, p.y + sn * len * z * 0.96, (0.5 + 2.3 * z) * q]);
      }
      R.color(0.5, 0.2, 0.2, 1); R.disc(x, p.y, 5.6 * q); R.color(1, 0.86, 0.55, 1); R.sphere(x, p.y, 4.6 * q);
    }
    R.lit(0);
    // жемчуг: по одному загорается, пробегая от середины
    const m = Math.max(3, Math.round((p.hw - 14 * q) / (7.6 * q)));
    for (let i = -m + 1; i < m; i++) {
      const x = p.x + i * (p.hw - 14 * q) / m, big = i ? 3.3 : 5, run = Math.max(0, Math.cos(Math.abs(i) * 0.7 - t * 2.6)) ** 6;
      R.color(0.2, 0.08, 0.34, 0.9); R.disc(x + 0.4 * q, p.y + 0.7 * q, (big + 1.1) * q);
      R.color(1, 0.95, 0.99, 1); R.sphere(x, p.y, big * q);
      R.color(1, 1, 1, 0.95); R.disc(x - big * 0.3 * q, p.y - big * 0.34 * q, big * 0.3 * q);
      if (run > 0.05) { R.color(0.8, 0.75, 1, (0.3 + 0.3 * glow) * run, 1); R.soft(x, p.y, 10 * q); }
    }
    R.color(1, 1, 1, 0.5); ribbon(24, z => { const u = (z * 2 - 1) * (p.hw + 2 * q); return [p.x + u, Y(u, -0.84), 0.8 * q, Math.sin(z * Math.PI) ** 0.4]; });
  }

  // ---------- Двухголовый угорь ----------
  // Голова с каждого конца, и обе следят за мячом; от удара по бокам пробегает ток
  const TOP = [0.03, 0.27, 0.36, 1], MID = [0.05, 0.5, 0.52, 1], LOW = [0.95, 0.86, 0.45, 1];
  function eel(g, t) {
    back([0.1, 1, 0.75], 0.2);
    R.lit(R.gi ? 0.5 : 0);
    R.color(0.008, 0.06, 0.09, 1); R.poly(hull(p.r));
    const wave = z => 0.24 + 0.09 * Math.sin(z * 9 + t * 2.4);
    band(is(-0.9), is(-0.3), [0.12, 0.66, 0.62, 1], MID, 1.3 * q);
    band(is(-0.32), z => wave(z), MID, TOP, 1.3 * q, 30);
    band(z => wave(z), is(0.9), LOW, [0.75, 0.5, 0.2, 1], 1.3 * q, 30);
    // пятна на спине
    const n = Math.max(3, Math.round((p.hw - 14 * q) / (10 * q)));
    for (let i = -n + 1; i < n; i++) { const x = p.x + i * (p.hw - 14 * q) / n; R.color(0.015, 0.2, 0.27, 0.8); R.oval(x, p.y - (0.5 + (i & 1) * 0.12) * p.r, 3.8 * q, 0, 0, 1.9 * q); }
    R.lit(0);
    // огоньки бегут от середины к головам, после удара — ярче
    for (let i = -n + 1; i < n; i++) {
      const x = p.x + i * (p.hw - 14 * q) / n, on = Math.max(0, Math.cos(Math.abs(i) * 0.8 - t * 4.4)) ** 4 * 0.75 + p.flash * 0.8 + 0.2;
      R.color(0.3 + 0.6 * on, 1, 0.8 + 0.2 * on, 1); R.disc(x, Y(i, -0.02), 1.9 * q);
      R.color(0.15, 1, 0.75, 0.6 * on, 1); R.soft(x, Y(i, -0.02), 9 * q);
    }
    // головы
    let b = null;
    for (const o of g.balls) if (!b || Math.hypot(o.x - p.x, o.y - p.y) < Math.hypot(b.x - p.x, b.y - p.y)) b = o;
    const blink = (t * 0.31) % 1 > 0.965 ? 0.15 : 1, awe = 1 + 0.16 * clamp(p.flash, 0, 1);
    for (const s of [-1, 1]) {
      const x = p.x + s * (p.hw - 1.5 * q), y = p.y;
      R.color(1, 0.42, 0.36, 0.7); R.oval(x - s * 5.6 * q, y + 5.4 * q, 2.3 * q, 0, 0, 1.3 * q); // щека
      R.color(0.012, 0.09, 0.12, 1); // улыбка, от удара — рот приоткрыт
      if (p.flash > 0.25) R.oval(x + s * 5 * q, y + 6.4 * q, 2.7 * q, 0, 0, 2.4 * p.flash * q);
      else ribbon(10, z => [x + s * (-2.4 + 12.6 * z) * q, y + (5.4 + 2.2 * Math.sin(z * 2.5) - 3.6 * z * z) * q, 1.25 * q, Math.min(1, 6 * Math.sin(z * Math.PI))]);
      R.color(0.012, 0.09, 0.12, 1); R.disc(x, y - 2.5 * q, 6.5 * awe * q);
      R.color(1, 0.98, 0.9, 1); R.oval(x, y - 2.5 * q, 5.4 * awe * q, 0, 0, 5.4 * awe * blink * q);
      if (blink < 1) continue;
      const d = b ? Math.atan2(b.y - y, b.x - x) : -Math.PI / 2, ex = x + Math.cos(d) * 2 * q, ey = y - 2.5 * q + Math.sin(d) * 2 * q;
      R.color(0.05, 0.42, 0.42, 1); R.disc(ex, ey, 3.5 * q); R.color(0.01, 0.03, 0.05, 1); R.disc(ex, ey, 2.4 * q);
      R.color(1, 1, 1, 1); R.disc(ex - 0.9 * q, ey - 1.1 * q, 1 * q);
    }
    if (p.flash > 0.05) for (let i = 0; i < 2; i++) { // ток
      R.color(0.6, 1, 0.9, 0.85 * p.flash, 1);
      ribbon(20, z => { const u = (z * 2 - 1) * (p.hw - 8 * q); return [p.x + u, Y(u, 0.55 * Math.sin(u * 0.21 / q + i * 2.6 + t * 40) * Math.sin(u * 0.083 / q + t * 23)), 1.2 * q, Math.sin(z * Math.PI)]; });
    }
  }

  // ---------- Золотая ----------
  // Чешуя литого золота, синий бархат с волной-завитком, рубин; раз в несколько секунд по ней пробегает блик
  function gold(g, t, glow) {
    back([1, 0.72, 0.2], 0.26);
    R.lit(R.gi ? 0.22 : 0);
    R.color(0.24, 0.1, 0.01, 1); R.poly(hull(p.r));
    R.color(0.78, 0.44, 0.08, 1); R.color2(1, 0.8, 0.32, 1); R.polyShade(hull(p.r - 1.2 * q), p.x, p.y - 4 * q, LX, LY, 0.55);
    // чешуя по краям
    const inner = p.hw * 0.46;
    for (const s of [-1, 1]) for (let i = 0; i < 9; i++) {
      const u = inner + (p.hw + p.r - 3 * q - inner) * i / 8;
      for (const v of i % 2 ? [-0.62, 0, 0.62] : [-0.32, 0.32]) {
        const x = p.x + s * u, y = Y(u, v), r = 4.1 * q * clamp(tall(u) / p.r + 0.15, 0.4, 1);
        R.color(0.46, 0.2, 0.02, 1); R.disc(x, y, r); R.color(0.95, 0.56, 0.1, 1); R.disc(x + s * 0.8 * q, y - 0.3 * q, r * 0.86); R.color(1, 0.84, 0.4, 1); R.disc(x + s * 1 * q, y - 1.1 * q, r * 0.52);
      }
    }
    // бархат с золотой волной
    const w = p.hw * 0.62, box = (k, h) => { let i = 0; for (let e = 1; e >= -1; e -= 2) for (let j = 0; j <= 12; j++) { const a = e * (-Math.PI / 2 + j / 12 * Math.PI); cap[i++] = p.x + e * (w - h + Math.cos(a) * h * k); cap[i++] = p.y + Math.sin(a) * h; } return cap; };
    R.color(0.3, 0.13, 0.01, 1); R.poly(box(1, 8.6 * q)); R.color(1, 0.84, 0.42, 1); R.poly(box(1, 7.8 * q)); R.color(0.02, 0.05, 0.2, 1); R.poly(box(1, 6.5 * q));
    R.color(0.05, 0.13, 0.42, 1); R.color2(0.09, 0.22, 0.62, 1); R.polyShade(box(1, 5.8 * q), p.x, p.y - 2 * q, LX, LY, 0.3);
    R.color(1, 0.8, 0.36, 1);
    const n = Math.max(1, Math.round((w - 15 * q) / (13 * q)));
    for (const s of [-1, 1]) for (let i = 0; i < n; i++) { // завитки-волны бегут от рубина
      const x = p.x + s * (15.5 + 13 * i) * q;
      ribbon(14, z => { const a = 3.5 - z * 5.6, r = (4.2 - 3 * z) * q; return [x + s * (r * Math.cos(a) + 0.6 * q), p.y + 0.4 * q + r * 0.92 * Math.sin(a), 1.15 * q * (1.1 - 0.5 * z)]; });
    }
    R.lit(0);
    // рубин
    R.color(0.35, 0.14, 0.01, 1); R.disc(p.x, p.y, 9.6 * q); R.color(1, 0.84, 0.42, 1); R.sphere(p.x, p.y, 8.8 * q); R.color(0.3, 0.01, 0.04, 1); R.disc(p.x, p.y, 6.8 * q);
    R.color(0.95, 0.07, 0.16, 1); R.sphere(p.x, p.y, 6.2 * q); R.color(1, 0.45, 0.45, 0.9); R.oval(p.x - 1.6 * q, p.y - 2.2 * q, 2.4 * q, -1 * q, 0.5 * q, 1.2 * q);
    R.color(1, 0.12, 0.2, 0.25 + 0.6 * glow, 1); R.soft(p.x, p.y, 20 * q);
    for (const s of [-1, 1]) { R.color(0.3, 0.1, 0.01, 1); R.disc(p.x + s * p.hw, p.y, 5.6 * q); R.color(1, 0.86, 0.45, 1); R.sphere(p.x + s * p.hw, p.y, 4.8 * q); R.color(0.12, 0.55, 1, 1); R.sphere(p.x + s * p.hw, p.y, 3.2 * q); R.color(1, 1, 1, 0.9); R.disc(p.x + s * p.hw - 0.9 * q, p.y - 1.1 * q, 0.9 * q); }
    // блик
    const k = (t % 3.4) / 0.9;
    if (k < 1) { R.color(1, 0.95, 0.75, 0.75 * Math.sin(k * Math.PI), 1); ribbon(7, z => { const v = z * 2 - 1, u = clamp((k * 2 - 1) * half + 5 * v * q, -half, half); return [p.x + u, Y(u, v * 0.86), 5 * q, 1 - v * v * 0.6]; }); }
    for (let i = 0; i < 3; i++) { // искорки
      const f = (t * 0.7 + i / 3) % 1, s = Math.floor(t * 0.7 + i / 3) * 7 + i * 3, u = ((Math.sin(s * 12.9898) * 43758.5453 % 1 + 1) % 1 * 2 - 1) * p.hw, a = Math.sin(f * Math.PI);
      const x = p.x + u, y = Y(u, -0.7), l = 5.5 * a * q;
      R.color(1, 0.96, 0.8, a, 1); for (const [dx, dy] of [[1, 0], [0, 1]]) ribbon(5, z => [x + dx * l * (z * 2 - 1), y + dy * l * (z * 2 - 1), 1.1 * q * Math.sin(z * Math.PI)]);
    }
  }

  const DRAW = [launch, wood, pearl, eel, gold];
  AK.Looks = {
    NAMES,
    // n — какая: 0 — катер, 1…4 — наградные
    draw(n, g, t) {
      p = g.paddle; q = p.r / 11; half = p.hw + p.r;
      DRAW[n](g, t, 0.45 + 0.15 * Math.sin(t * 5) + p.flash * 0.5);
      R.lit(0);
    },
  };
  void TAU;
})(window.AK);
