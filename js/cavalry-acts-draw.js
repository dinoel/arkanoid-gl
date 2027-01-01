'use strict';
// Как выглядят приёмы «Морской кавалерии» (cavalry-acts.js): шёлковый дракон, медузы-парашюты, сети и нитка жемчуга,
// которая показывает, сколько всадников освобождено на параде. Прямых линий нет: шёлк и верёвки провисают и колышутся.
(function (AK) {
  const { U, R } = AK, C = AK.Cavalry, X = C.Acts, { clamp, lerp } = U;
  const { at, aim, ribbon, oval, disc, eyes, col, X: PX, Y: PY } = C.pen, { RED, GOLD, CYAN } = C;
  const N = 96, xs = new Float32Array(N), ys = new Float32Array(N), ws = new Float32Array(N), as = new Float32Array(N);
  const strip = n => R.ribbon(xs, ys, ws, as, n);
  const SILK = [0.05, 0.62, 0.42], CREST = [1, 0.74, 0.22], MANE = [1, 0.34, 0.4], VIOLET = [0.62, 0.42, 1], ROPE = [0.95, 0.8, 0.5];

  // ---------- Дракон ----------
  // Тело: плавная лента через звенья цепочки, к хвосту уже; всадники сидят верхом, по ней чешуя и гребень
  const spl = (a, b, c, d, u) => 0.5 * (2 * b + (c - a) * u + (2 * a - 5 * b + 4 * c - d) * u * u + (3 * b - a - 3 * c + d) * u * u * u);
  const way = [];
  function silk(ch, t, light) {
    const on = ch.links.filter(u => !u.wait && !u.ride); if (on.length < 2) return;
    way.length = 0;
    const per = Math.min(5, Math.floor((N - 1) / (on.length - 1)));
    for (let i = 0; i < on.length - 1; i++) for (let j = 0; j < per + (i === on.length - 2 ? 1 : 0); j++) {
      const g = k => on[clamp(k, 0, on.length - 1)], u = j / per, q = (i + u) / (on.length - 1), wave = 3.5 * Math.sin(t * 5 - (i + u) * 0.9);
      way.push([spl(g(i - 1).x, g(i).x, g(i + 1).x, g(i + 2).x, u), spl(g(i - 1).y, g(i).y, g(i + 1).y, g(i + 2).y, u) + 13 + wave, lerp(18.5, 8, q ** 1.3)]);
    }
    const n = way.length, cloth = (c, k, wide, off) => {
      for (let i = 0; i < n; i++) {
        const a = way[Math.max(0, i - 1)], b = way[Math.min(n - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, nx = -(b[1] - a[1]) / l, ny = (b[0] - a[0]) / l, s = ny < 0 ? -1 : 1;
        xs[i] = way[i][0] + nx * off * way[i][2] * s; ys[i] = way[i][1] + ny * off * way[i][2] * s; ws[i] = way[i][2] * wide; as[i] = 1;
      }
      R.color(c[0] * k * light, c[1] * k * light, c[2] * k * light, 1); strip(n);
    };
    cloth([0.02, 0.2, 0.2], 1, 1.12, 0); cloth(SILK, 1, 0.98, 0); cloth([0.35, 0.95, 0.62], 1, 0.4, 0.34); cloth(CREST, 1, 0.16, 0.9);
    // чешуя поперёк и гребень — язычками вверх
    for (let i = 1; i < n; i += 1) {
      const [x, y, w] = way[i], a = way[i - 1], l = Math.hypot(x - a[0], y - a[1]) || 1, dx = (x - a[0]) / l, dy = (y - a[1]) / l, up = dx < 0 ? -1 : 1;
      if (i % 2) { R.color(0.02 * light, 0.36 * light, 0.3 * light, 0.75); R.oval(x, y, dx * w * 0.16, dy * w * 0.16, -dy * w * 0.62, dx * w * 0.62); }
      else { const h = w * (0.62 + 0.12 * Math.sin(t * 9 + i)); R.color(CREST[0] * light, (0.42 + 0.3 * (i % 4 ? 1 : 0)) * light, 0.24 * light, 1); R.oval(x + dy * up * (w + h * 0.5) - dx * 3, y - dx * up * (w + h * 0.5) - dy * 3, dy * up * h - dx * h * 0.5, -dx * up * h - dy * h * 0.5, dx * w * 0.24, dy * w * 0.24); }
    }
    // хвост — веером из трёх лент
    const [ex, ey] = way[n - 1], p = way[Math.max(0, n - 4)], l = Math.hypot(ex - p[0], ey - p[1]) || 1, dx = (ex - p[0]) / l, dy = (ey - p[1]) / l;
    for (const q of [-1, 0, 1]) {
      for (let i = 0; i < 9; i++) { const s = i / 8, side = q * 13 * s + 5 * Math.sin(t * 7 - s * 4 + q) * s; xs[i] = ex + dx * 32 * s - dy * side; ys[i] = ey + dy * 32 * s + dx * side; ws[i] = 4.6 * Math.sin(Math.PI * Math.min(1, s * 0.86 + 0.14)) + 0.4; as[i] = 1; }
      R.color(...(q ? MANE : CREST).map(v => v * light), 1); strip(9);
    }
  }
  // Голова дракона вместо первого всадника: пасть открывается под барабан, рога, грива и усы
  X.head = (u, t) => {
    const bite = clamp(0.25 + 0.75 * (u.arm ? 1 : Math.sin(Math.PI * u.beat) * 0.5) + u.rear * 0.4, 0, 1), flash = clamp(u.flash || 0, 0, 1);
    at(u.x, u.y + 5 - 2 * Math.sin(Math.PI * u.beat), clamp(u.vy / 420, -0.55, 0.75) - 0.2 * u.rear, 1.75, u.yaw);
    if (u.arm) { R.color(...(u.arm === 2 ? GOLD : RED), 0.5, 1); R.soft(u.x, u.y, 74); }
    const green = SILK.map(v => lerp(v * 1.15, 1, flash * 0.6)), pale = [0.45, 0.98, 0.66];
    aim(u.yt); // грива догоняет голову
    for (let k = 0; k < 6; k++) { const a = -0.95 + k * 0.44; col(k % 2 ? MANE : [1, 0.55, 0.28], 1); ribbon(9, q => [-4 - (15 + 5 * (k % 2)) * q, -7 + 24 * a * q * 0.62 + 5 + 2.6 * Math.sin(t * 8 - q * 4 + k) * q, 5.2 * (1 - q) ** 0.7 + 0.5, 1, 4 * Math.cos(k * 2.1) * q]); }
    aim(u.yaw);
    for (const w of [-1, 1]) { col(CREST, 1.05); ribbon(9, q => [-1 - 15 * q, -13 - 14 * q + 7 * q * q, 2.9 * (1 - q) + 0.7, 1, w * (5 + 5 * q)]); } // рога
    col([0.03, 0.28, 0.24], 1); oval(2, -1, 15, 13, 0, 13);
    col(green, 1); oval(2, -2, 13.6, 11.8, 0, 12);
    // нижняя челюсть, язык, верхняя
    col(green, 0.72); oval(14 - bite * 2, 7 + 5 * bite, 11, 3.6, 0.2 + 0.4 * bite, 7);
    col([0.75, 0.08, 0.16], 1); oval(14, 4 + 2.4 * bite, 9.5, 1.4 + 3.2 * bite, 0.12 + 0.2 * bite, 6);
    col(MANE, 1.1); ribbon(7, q => [10 + 15 * q, 5 + 4 * bite + 2 * Math.sin(q * 3 + t * 9), 1.9 * (1 - 0.5 * q)]);
    for (const w of [-1, 1]) for (let i = 0; i < 3; i++) { col([1, 0.98, 0.9], 1); oval(12 + i * 4.6, 3.2 - i * 0.5, 1, 2.2, 0, 1, w * (5.4 - i)); }
    col(green, 1.12); oval(15, -2.6, 12, 5.2, -0.06, 7.6); col(pale, 1); oval(24.5, -4.6, 4.2, 3.6, 0, 5.4);
    for (const w of [-1, 1]) { R.color(0.02, 0.2, 0.18, 1); disc(27, -5.6, 1.1, w * 2.6); }
    eyes(8.5, -8.6, 7.6, 4.3, green, 1.5);
    for (const w of [-1, 1]) { col(CREST, 1); ribbon(7, q => [3 + 12 * q, -14.4 + 1.2 * Math.sin(q * Math.PI) * -1 + 3 * q, 1.7 * Math.sin(Math.PI * (0.15 + 0.8 * q)), 1, w * 8]); } // брови
    for (const w of [-1, 1]) { col(CREST, 1.15); ribbon(12, q => [25 - 14 * q * q + 7 * Math.sin(q * 2.4), 0 + 17 * q + 3 * Math.sin(t * 6 - q * 5 + w), 1.4 * (1 - 0.6 * q), 1, w * (4 + 8 * q)]); } // усы
  };

  // ---------- Медуза-парашют ----------
  X.jelly = (u, t, lum) => {
    const q = u.drop, k = U.smooth(clamp(q.t / 0.55, 0, 1)), pulse = 0.5 + 0.5 * Math.sin(t * 4.2 + u.ph), low = clamp((u.y - 560) / 240, 0, 1);
    const x = u.x + clamp(u.vx * -0.12, -10, 10), y = u.y - X.DOME * k, w = (31 + 2.5 * pulse) * k, h = (23 - 2.5 * pulse) * k, lean = clamp(u.vx * 0.004, -0.3, 0.3);
    const alarm = low * (0.5 + 0.5 * Math.sin(t * 13)); // вот-вот сядет: мигает красным
    const c = VIOLET.map((v, i) => lerp(v, [1, 0.4, 0.45][i], alarm * 0.8) * Math.max(lum, 0.45));
    for (let i = 0; i < 5; i++) { // щупальца-стропы
      const s = i / 2 - 1;
      for (let j = 0; j < 10; j++) { const v = j / 9; xs[j] = lerp(x + s * w * 0.78, u.x + s * 8, v) + 4 * Math.sin(v * Math.PI) * (s + 0.4 * Math.sin(t * 3 + i)); ys[j] = lerp(y + h * 0.2, u.y - 12, v); ws[j] = 1.7 - 0.5 * v; as[j] = 1; }
      R.color(c[0] * 1.1, c[1] * 1.3, c[2], 0.85); strip(10);
    }
    R.color(...c, 0.42, 1); R.soft(x, y, 66 * k);
    at(x, y, lean, 1);
    // купол: тёмный край, прозрачное тело, светлые дольки
    const dome = (wide, high, lift) => { const v = []; for (let i = 0; i <= 18; i++) { const a = Math.PI * (1 + i / 18); v.push(PX(Math.cos(a) * w * wide, Math.sin(a) * h * high - lift), PY(Math.cos(a) * w * wide, Math.sin(a) * h * high - lift)); } for (let i = 12; i >= 0; i--) { const e = i / 12 * 2 - 1, r = -e; v.push(PX(-r * w * wide, (5 + 2.4 * Math.sin(i * Math.PI / 2 + t * 5)) * high * k - lift), PY(-r * w * wide, (5 + 2.4 * Math.sin(i * Math.PI / 2 + t * 5)) * high * k - lift)); } R.poly(v); };
    R.color(c[0] * 0.3, c[1] * 0.25, c[2] * 0.55, 0.95); dome(1.08, 1.08, 0);
    R.color(c[0] * 0.85, c[1] * 0.8, c[2], 0.95); dome(0.97, 0.98, 0);
    for (const s of [-0.62, 0, 0.62]) { R.color(1, 0.9, 1, 0.3, 0.5); ribbon(8, v => [s * w * (0.35 + 0.65 * v) , -h * Math.cos(v * 1.35) * (1 - 0.3 * s * s) * 0.93, (2.6 + 2.2 * v) * k]); }
    R.color(1, 1, 1, 0.75 * k); oval(-w * 0.42, -h * 0.55, 6 * k, 2.6 * k, -0.6);
  };

  // ---------- Невод ----------
  const rope = (n, fn) => { for (let i = 0; i < n; i++) { const [x, y, w] = fn(i / (n - 1)); xs[i] = x; ys[i] = y; ws[i] = w; as[i] = 1; } strip(n); };
  // Сеть между a и b: верхний канат и три нижних, между ними — ячейки. hang — насколько она висит тряпкой на одном из них
  // (free — упавший край: 0 — у a, 1 — у b), heat — вот-вот бросит пойманное обратно
  function mesh({ a, b, k, push = 0, at: at0 = 0.5, glow = 0, hang = 0, free = 1, fade = 1, heat = 0 }, t, light) {
    const dx = b.x - a.x, dy = b.y - a.y, l = Math.hypot(dx, dy) || 1, nx = -dy / l * (dx < 0 ? -1 : 1) * hang, ny = lerp(1, dx / l, hang), sag = lerp(46 * k - 34 * push, 40, hang);
    const jolt = heat * 5 * Math.sin(t * 47), deep = (q, m) => {
      const s = lerp(4 * q * (1 - q), Math.max(0, free ? q : 1 - q) ** 0.7, hang), off = (sag * (m - 0.5 * hang) - 14 * push * Math.exp(-(((q - at0) * 5) ** 2)) + jolt) * s, w = (1.6 + 5 * hang * q) * Math.sin(t * 3 + q * 9 + m * 4);
      return [a.x + dx * q + nx * off + w * hang, a.y + dy * q + ny * off + w * (1 - hang)];
    };
    const cells = 9, rows = [0.04, 0.38, 0.72, 1.06], hue = (v, i) => lerp(lerp(v, CYAN[i], glow * 0.8), RED[i], heat * 0.75);
    const paint = (c, o) => R.color(hue(c[0], 0) * light, hue(c[1], 1) * light, hue(c[2], 2) * light, o * fade);
    if (glow > 0.03) { const [x, y] = deep(at0, 0.8); R.color(...CYAN, 0.6 * glow * fade, 1); R.soft(x, y, 80); }
    paint([0.5, 0.36, 0.16], 0.85);
    for (let i = 0; i <= cells; i++) for (const d of [-1, 1]) rope(9, v => { const q = clamp((i + 0.5 + d * (v - 0.5) * 1.9) / (cells + 1), 0, 1), [x, y] = deep(q, lerp(rows[0], rows[3], v)); return [x, y, 1.15]; });
    paint(ROPE, 1);
    for (const [i, m] of rows.entries()) rope(22, q => { const [x, y] = deep(q, m); return [x, y, i === 0 || i === 3 ? 2.3 : 1.2]; });
    for (let i = 1; i < 8; i++) { const [x, y] = deep(i / 8, 1.06); paint([1, 0.55, 0.35], 1); R.disc(x, y + 3, 3.7); R.color(1, 1, 1, 0.6 * fade); R.disc(x - 1.1, y + 1.7, 1.1); } // поплавки
    return deep;
  }
  function net(n, t, light) {
    const heat = n.shake > 0 ? 0.75 + 0.25 * Math.sin(t * 22) : 0;
    const deep = mesh({ ...n, heat, free: n.a.loose ? 0 : 1, a: { x: n.a.x - X.WING * n.cover, y: n.a.y - 2 + X.SKIRT * n.cover }, b: { x: n.b.x + X.WING * n.cover, y: n.b.y - 2 + X.SKIRT * n.cover } }, t, light((n.a.x + n.b.x) / 2, n.a.y));
    for (const q of n.kept) { // пойманные выстрелы бьются в сети; перед броском краснеют
      const [x, y] = deep(q.at, 0.7), c = CYAN.map((v, i) => lerp(v, RED[i], heat)), a = 0.5 * Math.sin(t * 9 + q.at * 20);
      R.color(...c, 0.4, 1); R.soft(x, y, 30);
      R.color(...c, 1, 0.25); rope(9, z => { const u = z * 2 - 1; return [x + 15 * u * Math.cos(a), y + 15 * u * Math.sin(a) + 6 * u * u, 4.2 * Math.sqrt(1 - u * u) + 0.2]; });
    }
  }
  // Дракон — поверх своих всадников, голова — поверх шёлка
  X.dragons = (c, t, light) => {
    for (const g of c.groups) if (g.chains) for (const ch of g.chains) {
      const u = ch.links[0];
      silk(ch, t, light(u.x, u.y));
      if (!u.wait && !u.ride && u.kind === 'l') { u.beat = C.phase(c); X.head(u, t); }
    }
  };
  // Сети — поверх тех, кто их держит
  X.webs = (c, t, light) => {
    for (const n of c.nets) net(n, t, light);
    for (const q of c.torn) { const y = 60 * q.t + 330 * q.t * q.t, in1 = 26 * q.t; mesh({ a: { x: q.ax + in1, y: q.ay + y }, b: { x: q.bx - in1, y: q.by + y }, k: q.k * (1 - q.t * 1.4), hang: q.hang * (1 - q.t * 0.6), fade: 1 - clamp((q.t - 0.8) / 0.5, 0, 1) }, t, 1); }
  };
  X.under = (c, t) => { if (c.parade) beads(c.parade, t); };
  // Нитка жемчуга над водой: бусины зажигаются за каждого освобождённого. Голубая — жизнь, большая в конце — за всех
  // до одного; упустил столько, что награды уже не взять, — она гаснет
  function beads(q, t) {
    const n = 28, k = q.got / q.all * n, life = Math.round(q.need / q.all * n) - 1, line = s => [lerp(130, 590, s), 776 + 24 * Math.sin(s * Math.PI)];
    R.color(0.7, 0.85, 1, 0.35); rope(24, s => [...line(s), 1.1]);
    for (let i = 0; i < n; i++) {
      const [x, y] = line(i / (n - 1)), end = i === n - 1, prize = end || i === life, on = clamp(k - i, 0, 1), r = end ? 13 : prize ? 11 : 5.6, c = end ? [1, 0.7, 0.86] : prize ? CYAN : [1, 0.86, 0.5];
      const gone = prize && !on && q.lost > (end ? 0 : q.all - q.need);
      if (on > 0) { R.color(...(prize ? c : GOLD), 0.6 * on, 1); R.soft(x, y, r * 3.6); }
      R.color(0.16, 0.22, 0.36, gone ? 0.45 : 0.8); R.disc(x, y, r);
      if (on > 0) { R.color(...c, on); R.disc(x, y, r * 0.9 * (0.5 + 0.5 * on)); }
      if (gone) continue;
      R.color(1, 1, 1, 0.25 + 0.6 * on); R.disc(x - r * 0.3, y - r * 0.34, r * 0.24);
      if (prize && !on) { R.color(...c, 0.4 + 0.25 * Math.sin(t * 4 + i)); R.ring(x, y, r * 1.35, 0.12); }
    }
  }
})(window.AK);
