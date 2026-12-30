'use strict';
// Рисунок водомёта (pump.js). На стенах — раковины-отметки: дойдёт до них вода, они раскроются и покажут жемчуг. Такая же
// раскрывается на ракетке, жемчужин в ней — сколько залпов накоплено. По двойному тапу она распахивается цветком, море уходит в
// неё водоворотом, и бьёт столб. Сама вода — программа на видеокарте (pump-gl.js).
(function (AK) {
  const { U, R, Water: Wt, Pump, PumpGL: GL } = AK, { clamp, lerp, TAU } = U;
  const D = AK.PumpDraw = {};
  const CORAL = [0.92, 0.38, 0.33], CREAM = [1, 0.8, 0.66], RIB = [0.5, 0.15, 0.13], NACRE = [0.66, 0.56, 0.7], GLOW = [0.25, 0.95, 1];
  const HOOK = Pump.BASE - Pump.MARK; // y раковин на стенах
  const N = 21, fan = new Float32Array(N * 2 + 2), xs = new Float32Array(16), ys = new Float32Array(16), ws = new Float32Array(16), as = new Float32Array(16);
  const ease = k => k * k * (3 - 2 * k);

  // ---------- Раковина ----------
  // Створка гребешка: из (x, y) веером в сторону a, длиной l, полуразворот w; inside — видна изнанка, перламутр
  function valve(x, y, a, l, w, inside, lit) {
    const ribs = 5;
    fan[0] = x; fan[1] = y;
    for (let i = 0; i < N; i++) {
      const u = i / (N - 1) * 2 - 1, f = a + u * w, r = l * (1 - 0.2 * u * u) * (1 + 0.075 * Math.abs(Math.cos((u + 1) * ribs * Math.PI / 2)));
      fan[i * 2 + 2] = x + Math.cos(f) * r; fan[i * 2 + 3] = y + Math.sin(f) * r;
    }
    const [e, m] = inside ? [NACRE, [0.42, 0.28, 0.4]] : [CORAL, CREAM], g = 1 + 0.12 * lit;
    R.lit(R.gi ? 0.4 : 0);
    R.color(RIB[0] * 0.5, RIB[1] * 0.5, RIB[2] * 0.6, 0.9); R.color2(RIB[0] * 0.5, RIB[1] * 0.5, RIB[2] * 0.6, 0.9);
    grow(1.05); R.poly(fan); grow(1 / 1.05);
    R.color(e[0] * g, e[1] * g, e[2] * g, 1); R.color2(m[0] * 0.8, m[1] * 0.8, m[2] * 0.8, 1);
    R.polyShade(fan, x + Math.cos(a) * l * 0.12, y + Math.sin(a) * l * 0.12, -0.45, -0.89, 0.24);
    // рёбра расходятся от замка дугами
    for (let k = 1; k < ribs; k++) {
      const u = k / ribs * 2 - 1;
      for (let i = 0; i < 7; i++) {
        const z = i / 6, f = a + u * w * (0.55 + 0.45 * z), r = l * (0.14 + 0.78 * z) * (1 - 0.2 * u * u);
        xs[i] = x + Math.cos(f) * r; ys[i] = y + Math.sin(f) * r; ws[i] = l * (0.018 + 0.03 * z); as[i] = 0.35 + 0.65 * z;
      }
      R.color(...(inside ? [0.95, 0.85, 1] : RIB), inside ? 0.3 : 0.7); R.ribbon(xs, ys, ws, as, 7);
    }
    R.lit(0);
  }
  function grow(k) { for (let i = 2; i < fan.length; i += 2) { fan[i] = fan[0] + (fan[i] - fan[0]) * k; fan[i + 1] = fan[1] + (fan[i + 1] - fan[1]) * k; } }
  function pearl(x, y, r, k, t) {
    const b = 0.75 + 0.25 * Math.sin(t * 3.2 + x);
    R.color(...GLOW, 0.17 * k * b, 1); R.soft(x, y, r * 4.6);
    R.color(0.86, 0.95, 1, 0.35 + 0.65 * k); R.sphere(x, y, r);
    R.color(1, 1, 1, 0.75 * k, 1); R.disc(x - r * 0.3, y - r * 0.36, r * 0.26);
  }

  // ---------- Отметка на стенах ----------
  // Чем ближе вода, тем заметнее; дошла — створки раскрыты
  D.marks = (g, t) => {
    if (!Pump.on(g) || !g.pump) return;
    const q = g.pump, near = clamp((Pump.depth() - 18) / (Pump.MARK - 18), 0, 1), k = Math.max(q.glow, 0.3 * near), gap = lerp(0.05 * near * Math.sin(t * 5) ** 2, 0.62, ease(q.glow));
    for (const s of [-1, 1]) {
      const x = s < 0 ? g.L - 5 : g.R + 5, y = HOOK, a = s < 0 ? 0 : Math.PI, l = 35;
      R.color(...GLOW, 0.06 + 0.2 * k, 1); R.soft(x - s * 14, y, 46 + 20 * k);
      for (const v of [1, -1]) if (gap > 0.2) valve(x, y, a + v * -s * (gap + 0.22), l, 0.42, true, q.glow);
      if (q.glow > 0.05) pearl(x - s * 19, y, 6 * ease(q.glow), q.glow, t);
      for (const v of [1, -1]) valve(x, y, a + v * -s * (gap + 0.24), l * 0.96, 0.44, false, q.glow);
      // уровень, до которого ждём: цепочка пузырьков от раковины, гаснет к середине
      if (near > 0.1 && q.glow < 0.98) for (let i = 1; i < 12; i++) {
        const f = (1 - i / 12) * near * (1 - q.glow);
        R.color(0.6, 0.95, 1, 0.85 * f, 1); R.disc(x - s * (30 + i * 13), y + 3 * Math.sin(i * 0.8 + t * 2.4), 2.6 - 0.1 * i);
      }
    }
  };

  // ---------- На ракетке ----------
  // Лепестки: задние — за столбом, передние — перед ним. side: сторона, k: насколько раскрыта
  function petals(g, front) {
    const q = g.pump, p = g.paddle, k = q.open;
    if (k < 0.02) return;
    const z = p.r / 11, x = p.x, y = p.y - p.r + 3.5 * z, wide = ease(clamp((k - 0.34) / 0.66, 0, 1)), l = (front ? 17 : 22) * z * Math.min(1, k / 0.3) * (1 + 0.42 * wide), jig = q.phase === 'jet' ? 0.05 * Math.sin(g.time * 61) : q.phase === 'drink' ? 0.06 * Math.sin(g.time * 38) : 0;
    for (const s of [-1, 1]) valve(x + s * (front ? 7 : 4) * z * (1 + wide), y, -Math.PI / 2 + s * (lerp(front ? 1.05 : 0.6, front ? 1.22 : 0.82, wide) + jig), l, front ? 0.5 : 0.56, !front, q.glow);
  }
  D.back = (g, t) => {
    const q = g.pump, p = g.paddle;
    if (!q || !Pump.on(g) && !q.nodes.length) return;
    const z = p.r / 11, n = q.phase === 'drink' ? q.n : q.ready, k = q.phase === 'drink' ? 1 - clamp(q.t / 0.25, 0, 1) : n ? q.glow : 0;
    if (k > 0.03) { R.color(...GLOW, (0.13 + 0.09 * Math.sin(t * 3.4)) * k, 1); R.soft(p.x, p.y - p.r - 6 * z, (56 + 8 * n) * z); }
    petals(g, false);
    if (n) {
      if (k > 0.03) for (let i = 0; i < n; i++) pearl(p.x + [0, -5.6, 5.6][n === 2 ? i + 1 : i] * z, p.y - p.r - (n === 3 && !i ? 13 : n === 1 ? 7 : 5) * z, (n === 1 ? 5 : 4.4) * z, k, t + i);
    }
    water(g, q, t);
  };
  D.front = (g, t) => {
    const q = g.pump;
    if (!q || !Pump.on(g) && !q.nodes.length) return;
    petals(g, true);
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
