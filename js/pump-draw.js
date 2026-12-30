'use strict';
// Рисунок водомёта (pump.js). На стенах — медные иллюминаторы: море поднимается, и вода в них прибывает; налились доверху —
// можно бить. Тогда из ракетки поднимается низкая чаша, как у фонтана, и на ней горят огоньки: один, два или три — столько
// накоплено. По двойному тапу море уходит в чашу водоворотом, и бьёт столб. Сама вода — программа на видеокарте (pump-gl.js).
(function (AK) {
  const { U, R, Water: Wt, Pump, PumpGL: GL } = AK, { clamp, lerp, TAU } = U;
  const D = AK.PumpDraw = {};
  const DARK = [0.13, 0.07, 0.04], COPPER = [0.8, 0.45, 0.2], SHINE = [1, 0.82, 0.5], DEEP = [0.02, 0.06, 0.11], SEA = [0.05, 0.42, 0.62], GLOW = [0.25, 0.95, 1];
  const HOOK = Pump.BASE - Pump.MARK; // y иллюминаторов на стенах
  const N = 28, coin = new Float32Array(N * 2), pool = new Float32Array(64), SIDE = 9, bowl = new Float32Array((SIDE * 2 + 2) * 2);
  const xs = new Float32Array(16), ys = new Float32Array(16), ws = new Float32Array(16), as = new Float32Array(16);
  const ease = k => k * k * (3 - 2 * k);

  // ---------- Иллюминатор ----------
  // Стекло со светом внутри: k — насколько горит
  function lens(x, y, r, k, t) {
    const b = 0.8 + 0.2 * Math.sin(t * 3.2 + x);
    if (k > 0.03) { R.color(...GLOW, 0.2 * k * b, 1); R.soft(x, y, r * 3.4); }
    R.color(...DARK, 1); R.disc(x, y, r * 1.42);
    R.color(lerp(0.06, 0.3, k), lerp(0.13, 0.92, k), lerp(0.2, 1, k), 1); R.sphere(x, y, r);
    R.color(1, 1, 1, 0.2 + 0.6 * k, 1); R.disc(x - r * 0.3, y - r * 0.36, r * 0.27);
  }
  // Медный обод с заклёпками; full — на сколько налит (0..1), k — готов ли залп
  function porthole(x, y, r, full, k, t) {
    for (let i = 0; i < N; i++) { const a = i / N * TAU; coin[i * 2] = x + Math.cos(a) * r; coin[i * 2 + 1] = y + Math.sin(a) * r; }
    R.color(0, 0, 0, 0.4); R.soft(x + 2, y + 4, r * 1.5);
    R.lit(R.gi ? 0.35 : 0);
    R.color(...DARK, 1); R.disc(x, y, r * 1.13);
    R.color(COPPER[0] * 0.8, COPPER[1] * 0.8, COPPER[2] * 0.8, 1); R.color2(...COPPER, 1); R.polyShade(coin, x, y, -0.45, -0.89, 0.55);
    for (let i = 0; i < 8; i++) {
      const a = (i + 0.5) / 8 * TAU, u = x + Math.cos(a) * r * 0.85, v = y + Math.sin(a) * r * 0.85;
      R.color(...DARK, 0.8); R.disc(u + 0.3, v + 0.5, r * 0.1); R.color(...SHINE, 1); R.disc(u, v, r * 0.075);
    }
    R.lit(0);
    const q = r * 0.7;
    R.color(...DARK, 1); R.disc(x, y, q * 1.13);
    R.color(...DEEP, 1); R.disc(x, y, q);
    // вода: сегмент круга с живой кромкой
    const h = clamp(full, 0, 1), top = y + q * lerp(0.96, -0.98, h), w = q * 0.95;
    if (h > 0.02) {
      const d = clamp((top - y) / w, -1, 1), a0 = Math.asin(d), M = pool.length / 2, crest = M - 6;
      for (let i = 0; i < M; i++) {
        if (i < crest) { const a = lerp(a0, Math.PI - a0, i / (crest - 1)); pool[i * 2] = x + Math.cos(a) * w; pool[i * 2 + 1] = y + Math.sin(a) * w; } // по стеклу снизу
        else { const f = (i - crest + 1) / 7, c = Math.cos(a0) * w; pool[i * 2] = x + lerp(-c, c, f); pool[i * 2 + 1] = top + q * 0.07 * Math.sin(f * 9 + t * 4) * Math.sin(f * Math.PI); }
      }
      const g = 0.75 + 0.75 * k;
      R.color(SEA[0] * g, SEA[1] * g, SEA[2] * g, 1); R.color2(lerp(0.1, 0.5, k), lerp(0.62, 1, k), lerp(0.8, 1, k), 1);
      R.polyShade(pool, x, lerp(y + w, top, 0.55), 0, -1, 0.25);
      for (let i = 0; i < 4; i++) { // пузырьки
        const f = (t * (0.35 + 0.08 * i) + i * 0.37) % 1, by = lerp(y + w * 0.8, top, f), bw = Math.sqrt(Math.max(0, w * w - (by - y) ** 2));
        R.color(0.8, 1, 1, 0.6 * Math.sin(f * Math.PI), 1); R.disc(x + bw * 0.6 * Math.sin(i * 2.4 + t * 0.9), by, r * 0.055);
      }
    }
    if (k > 0.03) { R.color(...GLOW, 0.3 * k * (0.85 + 0.15 * Math.sin(t * 3.4)), 1); R.soft(x, y, r * 1.9); }
    // блик на стекле — дугой
    for (let i = 0; i < 7; i++) { const f = i / 6, a = lerp(3.5, 4.9, f); xs[i] = x + Math.cos(a) * q * 0.74; ys[i] = y + Math.sin(a) * q * 0.74; ws[i] = r * 0.1 * Math.sin((0.12 + 0.76 * f) * Math.PI); as[i] = 1; }
    R.color(1, 1, 1, 0.42, 0.6); R.ribbon(xs, ys, ws, as, 7);
  }

  // ---------- Отметка на стенах ----------
  D.marks = (g, t) => {
    if (!Pump.on(g) || !g.pump) return;
    const q = g.pump, near = clamp((Pump.depth() - 18) / (Pump.MARK - 18), 0, 1), full = clamp(Pump.depth() / Pump.MARK, 0, 1);
    for (const s of [-1, 1]) {
      const x = s < 0 ? g.L + 3 : g.R - 3, y = HOOK;
      if (near > 0.05) { R.color(...GLOW, 0.05 * near + 0.16 * q.glow, 1); R.soft(x, y, 44 + 18 * q.glow); }
      porthole(x, y, 17, Math.max(full, q.glow), q.glow, t + s);
      // уровень, до которого ждём: цепочка пузырьков от стены, гаснет к середине
      if (near > 0.1 && q.glow < 0.98) for (let i = 1; i < 12; i++) {
        const f = (1 - i / 12) * near * (1 - q.glow);
        R.color(0.6, 0.95, 1, 0.85 * f, 1); R.disc(x - s * (15 + i * 13), y + 3 * Math.sin(i * 0.8 + t * 2.4), 2.6 - 0.1 * i);
      }
    }
  };

  // ---------- Чаша на ракетке ----------
  // Размеры: k — насколько поднялась, шире и чуть выше, когда пьёт и бьёт
  const cup = { x: 0, y: 0, h: 0, w: 0, low: 0, z: 1 };
  function shape(g) {
    const q = g.pump, p = g.paddle, k = q.open;
    if (k < 0.02) return null;
    const z = p.r / 11, wide = ease(clamp((k - 0.34) / 0.66, 0, 1)), jig = q.phase === 'jet' ? 0.5 * Math.sin(g.time * 61) : 0;
    cup.z = z; cup.x = p.x; cup.y = p.y - p.r + 3 * z; cup.h = (12 + 2 * wide) * z * ease(Math.min(1, k / 0.3)) + jig * z;
    cup.w = Math.min(p.hw * 0.86, (36 + 7 * wide) * z); cup.low = cup.w * 0.66;
    return cup;
  }
  // Дальний край и вода внутри — за столбом
  function basin(g, t) {
    const c = shape(g), q = g.pump;
    if (!c) return;
    const y = c.y - c.h, k = q.phase === 'drink' ? clamp(q.t / Pump.DRINK, 0, 1) : q.phase === 'jet' ? 1 : q.glow, rim = 3.4 * c.z;
    R.color(...DARK, 1); R.oval(c.x, y, c.w + 1.6 * c.z, 0, 0, rim + 1.4 * c.z);
    R.color(...COPPER, 1); R.oval(c.x, y - 0.3 * c.z, c.w, 0, 0, rim);
    R.color(lerp(DEEP[0], 0.12, k), lerp(DEEP[1], 0.68, k), lerp(DEEP[2], 0.86, k), 1); R.oval(c.x, y + 0.4 * c.z, c.w * 0.93, 0, 0, rim * 0.72);
    // вода в чаше играет: капли подпрыгивают по всей ширине
    if (k > 0.05 && q.phase !== 'jet') for (let i = 0, n = 5 + 3 * q.ready; i < n; i++) {
      const f = (t * (1.1 + 0.13 * (i % 4)) + i * 0.618) % 1, u = (i + 0.5) / n * 2 - 1, hop = (6 + 5 * ((i * 0.618) % 1) + 2 * q.ready) * c.z;
      R.color(0.7, 0.97, 1, 0.85 * k * Math.min(1, 5 * f, 5 * (1 - f)), 0.6); R.disc(c.x + (u * 0.84 + 0.07 * (f - 0.5) * (i % 2 ? 1 : -1)) * c.w, y - 4 * f * (1 - f) * hop, 1.5 * c.z);
    }
  }
  // Ближняя стенка с огоньками — перед столбом
  function wall(g, t) {
    const c = shape(g), q = g.pump;
    if (!c) return;
    const edge = grow => { // бока плавно расходятся кверху, как у чаши фонтана
      for (let i = 0; i <= SIDE; i++) {
        const f = i / SIDE, w = lerp(c.low, c.w, f ** 1.9) + grow, y = c.y - c.h * f + (1 - f) * grow;
        bowl[i * 2] = c.x + w; bowl[i * 2 + 1] = y; bowl[bowl.length - 2 - i * 2] = c.x - w; bowl[bowl.length - 1 - i * 2] = y;
      }
    };
    R.lit(R.gi ? 0.35 : 0);
    edge(1.4 * c.z); R.color(...DARK, 1); R.color2(...DARK, 1); R.polyShade(bowl, c.x, c.y - c.h * 0.5, 0, -1, 0);
    edge(0); R.color(COPPER[0] * 0.72, COPPER[1] * 0.72, COPPER[2] * 0.72, 1); R.color2(COPPER[0] * 1.05, COPPER[1] * 1.05, COPPER[2] * 1.05, 1); R.polyShade(bowl, c.x, c.y - c.h * 0.6, 0, -1, 0.35);
    R.lit(0);
    // губа чаши провисает дугой
    const lip = (w, dy, col, a) => {
      for (let i = 0; i < 13; i++) { const f = i / 6 - 1; xs[i] = c.x + f * (c.w + 0.8 * c.z); ys[i] = c.y - c.h + (dy + 3 * Math.sqrt(Math.max(0, 1 - f * f))) * c.z; ws[i] = w * c.z; as[i] = 1; }
      R.color(...col, a); R.ribbon(xs, ys, ws, as, 13);
    };
    lip(2.2, 0.3, DARK, 0.9); lip(1.6, -0.6, SHINE, 1);
    const n = q.phase === 'drink' || q.phase === 'jet' ? q.n : q.ready, live = q.phase === 'off' ? 0 : q.phase === 'idle' ? q.glow : 1, s = clamp(c.h / (11 * c.z), 0, 1);
    for (let i = 0; i < 3; i++) lens(c.x + (i - 1) * 15 * c.z, c.y - c.h * 0.4 + 0.6 * c.z, 3.1 * c.z * s, i < n ? live : 0, t + i);
  }
  D.back = (g, t) => {
    const q = g.pump, p = g.paddle;
    if (!q || !Pump.on(g) && !q.nodes.length) return;
    const z = p.r / 11, n = q.phase === 'drink' ? q.n : q.ready, k = q.phase === 'drink' ? 1 - clamp(q.t / 0.25, 0, 1) : n ? q.glow : 0;
    if (k > 0.03) { R.color(...GLOW, (0.12 + 0.07 * Math.sin(t * 3.4)) * k, 1); R.soft(p.x, p.y - p.r - 6 * z, (58 + 8 * n) * z); }
    basin(g, t);
    water(g, q, t);
  };
  D.front = (g, t) => {
    const q = g.pump;
    if (!q || !Pump.on(g) && !q.nodes.length) return;
    wall(g, t);
    if (q.ready && !Pump.known) { // как стрелять: под ракеткой дважды подряд расходятся круги, будто по ней стукнули пальцем
      const p = g.paddle, u = (q.lit % 1.5) / 0.34;
      for (const at of [0, 0.72]) { const k = (u - at) / 1.5; if (k > 0 && k < 1) { R.color(0.75, 0.98, 1, 0.8 * (1 - k) ** 1.4, 1); R.ring(p.x, p.y + 6, lerp(12, 66, 1 - (1 - k) ** 2), 0.1); } }
    }
    if (q.phase === 'jet') { const p = g.paddle; R.color(0.7, 0.95, 1, 0.16, 1); R.soft(p.x, p.y - p.r - 8, 46 + 5 * Math.sin(t * 47)); }
  };

  // ---------- Вода ----------
  const put = (x, y, a, b, c, m, e0, e1, e2, e3) => [x, y, a, b, c, m, e0, e1, e2, e3];
  const box = (x, y, w, up, down, m, e0, e1) => { const v = (a, b) => put(x + a, y + b, a, b, 0, m, e0, e1, 0, 0); R.jet(v(-w, -up), v(w, -up), v(-w, down), v(w, down)); };
  function water(g, q, t) {
    const v = q.nodes, p = g.paddle, n = v.length;
    if (q.phase === 'drink' || q.phase === 'jet' && q.t < 0.25) {
      const f = q.phase === 'jet' ? 1 : q.t / Pump.DRINK, k = q.phase === 'jet' ? 1 - q.t / 0.25 : ease(clamp(f * 3.5, 0, 1)), r = lerp(120, 215, ease(f));
      box(p.x, p.y + p.r + 5, r, r * 0.22, r * 0.36, GL.WHIRL, k, r);
    }
    if (n > 1) {
      const top = v[n - 1], hit = q.hit ? 1 : 0, off = q.phase === 'jet' ? 0 : clamp(q.t / 0.55, 0, 1), M = 60, WIDE = 34, thick = 0.92 + 0.08 * q.n;
      if (q.n === 3 && hit) box(top.x, q.top + 175, 215, 215, 0, GL.BOW, 0.16 * clamp(q.t * 2, 0, 1) * (1 - off), 178);
      let last = null;
      for (let i = 0; i <= n; i++) { // последнее кольцо — чуть выше верха: туда выбрасывает пену
        const o = v[Math.min(i, n - 1)], a = v[Math.max(0, Math.min(i, n - 1) - 1)], b = v[Math.min(n - 1, i + 1)], up = i === n ? 16 : 0;
        const dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy) || 1, nx = -dy / d, ny = dx / d, y = o.y - up, h = q.y - y;
        const m = M + WIDE * Math.max(Math.exp(-Math.max(0, y - top.y) / 40), Math.exp(-h / 40)); // у ракетки и наверху столб шире
        const e = [-m, m].map(w => put(o.x + nx * w, y + ny * w, w, h, o.s - up, GL.JET, y - top.y, hit, off, thick));
        if (last) R.jet(last[0], last[1], e[0], e[1]);
        last = e;
      }
      if (hit) box(top.x, q.top, 156, 26, 150, GL.CROWN, (0.86 + 0.07 * q.n) * (1 - off), 1.7 * q.n);
    }
    R.jets(t);
    for (const d of q.rain) { // капли вытянуты по полёту
      const s = Math.hypot(d.vx, d.vy) || 1, l = d.r * (1 + s / 300), a = Math.min(1, d.t * 12);
      R.color(0.66, 0.9, 1, 0.55 * a, 0.75); R.oval(d.x, d.y, d.vx / s * l, d.vy / s * l, -d.vy / s * d.r * 0.8, d.vx / s * d.r * 0.8);
    }
  }

  // ---------- Свет ----------
  D.gi = (g, t) => {
    const q = g.pump;
    if (!q || !Pump.on(g)) return;
    const n = q.nodes.length;
    if (q.glow > 0.05) {
      const k = q.glow * (0.8 + 0.2 * Math.sin(t * 3.4));
      R.color(0.05 * k, 0.36 * k, 0.42 * k, 1);
      R.disc(g.paddle.x, g.paddle.y - g.paddle.r - 5, 6);
      for (const x of [g.L + 10, g.R - 10]) R.disc(x, HOOK, 5);
    }
    if (n > 1) {
      const off = q.phase === 'jet' ? 1 : 1 - clamp(q.t / 0.5, 0, 1);
      for (let i = 1; i < n; i++) { const a = q.nodes[i - 1], b = q.nodes[i]; R.color(0.07 * off, 0.3 * off, 0.36 * off, 0.6 * off); R.quad(a.x - 11, a.y, a.x + 11, a.y, b.x + 11, b.y, b.x - 11, b.y); }
    }
  };
  // Столб подсвечивает верх кирпичей вокруг места удара
  const lamp = { r: 9, ang: 0, half: Math.PI, soft: 1, col: [0, 0, 0], over: true };
  D.lamp = g => {
    const q = g.pump;
    if (!q || !q.hit || q.nodes.length < 2) return null;
    const k = 5 * (q.phase === 'jet' ? 1 : 1 - clamp(q.t / 0.5, 0, 1));
    lamp.x = q.nodes[q.nodes.length - 1].x; lamp.y = q.top + 12; lamp.col[0] = 0.35 * k; lamp.col[1] = 0.9 * k; lamp.col[2] = k;
    return lamp;
  };
})(window.AK);
