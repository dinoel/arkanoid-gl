'use strict';
// Рисунок водомёта (pump.js). В медных иллюминаторах на стенах прибывает вода. Когда они полны, на ракетке
// раскрываются два сопла, а три огонька между ними показывают запас. Вода уходит в турбины водоворотом,
// две струи встречаются над ракеткой и дальше летят одной (pump-gl.js).
(function (AK) {
  const { U, R, Water: Wt, Pump, PumpGL: GL } = AK, { clamp, lerp, TAU } = U;
  const D = AK.PumpDraw = {};
  const DARK = [0.13, 0.07, 0.04], COPPER = [0.8, 0.45, 0.2], SHINE = [1, 0.82, 0.5], DEEP = [0.02, 0.06, 0.11], SEA = [0.05, 0.42, 0.62], GLOW = [0.25, 0.95, 1];
  const HOOK = Pump.BASE - Pump.MARK; // y иллюминаторов на стенах
  const N = 28, coin = new Float32Array(N * 2), pool = new Float32Array(64);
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

  // ---------- Парные водомёты ----------
  // Сопла смотрят в одну точку на настоящей струе. У широкой ракетки она выше, у низкого потолка — ближе.
  // Обе половины рисунка (за ракеткой и перед ней) пользуются одним положением сопел.
  const pair = [{ side: -1 }, { side: 1 }];
  const head = { z: 1, open: 0, power: 0, flow: 0, x: 0, y: 0 };
  function aim(g) {
    const p = g.paddle, q = g.pump, z = p.r / 11, jet = q.phase === 'jet', drink = q.phase === 'drink';
    const open = ease(clamp(q.open / 0.32, 0, 1)), lift = ease(clamp((q.open - 0.34) / 0.66, 0, 1));
    const arm = p.hw - (g.pw.laser > 0 ? 9 : 1) * z, top = p.y - p.r;
    head.z = z; head.open = open;
    head.power = jet || drink ? q.n : q.ready;
    head.flow = jet ? 1 : drink ? ease(clamp((q.t / Pump.DRINK - 0.67) * 3.2, 0, 1)) : 0;
    head.y = top - 12 * z - 0.44 * arm;
    if (jet && q.hit) head.y = Math.min(top - 10 * z, Math.max(head.y, q.top + 10 * z));
    head.x = jet ? Pump.at(q, head.y) ?? p.x : p.x;
    for (const a of pair) {
      const x = p.x + a.side * arm, y = top + (12 - 9 * open - 2 * lift) * z;
      const dx = head.x - x, dy = head.y - y, len = Math.hypot(dx, dy);
      a.dx = dx / len; a.dy = dy / len;
      const reach = Math.min(len * 0.59, (10 + 5 * lift) * open * z);
      a.x = x + a.dx * reach; a.y = y + a.dy * reach;
    }
  }

  // У катера оранжевые двигатели раскручиваются навстречу друг другу. На наградных корпусах оставляем их родные торцы.
  function turbine(x, y, z, angle) {
    R.color(0.06, 0.09, 0.16); R.disc(x, y, 11 * z);
    R.color(1.3, 0.31, 0.025); R.disc(x, y, 10 * z);
    R.color(1.4, 0.83, 0.2); R.ring(x, y, 8.7 * z, 0.15);
    R.color(0.045, 0.07, 0.16); R.disc(x, y, 7.6 * z);
    for (let i = 0; i < 6; i++) {
      const a = angle + i * TAU / 6, u = Math.cos(a) * z, v = Math.sin(a) * z;
      R.color(0.62, 0.32, 0.22); R.color2(0.15, 0.22, 0.36);
      R.quadG(x + u * 2, y + v * 2, x + u * 6, y + v * 6,
        x + u * 5 - v * 4, y + v * 5 + u * 4, x + u + v, y + v - u);
    }
    R.color(1.1, 0.4, 0.03); R.sphere(x, y, 3.8 * z);
    R.color(1, 0.9, 0.4); R.disc(x, y, 1.8 * z);
    R.color(1, 0.23, 0.04, 0.22, 1); R.soft(x, y, 17 * z);
  }

  // Холодный металл, бронза, перламутр, плавники угря и золото. В каждой паре тень и блик.
  const METAL = [
    [[0.12, 0.25, 0.44], [0.87, 0.98, 1]], [[0.43, 0.15, 0.035], [1, 0.82, 0.4]],
    [[0.47, 0.21, 0.67], [1, 0.8, 1]], [[0.02, 0.34, 0.4], [0.25, 1, 0.84]],
    [[0.58, 0.22, 0.01], [1.3, 0.93, 0.3]],
  ];
  function nozzle(a, t) {
    const { x, y, dx, dy, side } = a, { z, power, flow } = head;
    const u = -dy * z, v = dx * z, [shade, shine] = METAL[AK.Badges.worn];
    // Локальные оси — поперёк дула и от среза к основанию.
    function band(l, r, h, k) {
      R.quadG(x + l * u + h * v, y + l * v - h * u, x + l * u + k * v, y + l * v - k * u,
        x + r * u + k * v, y + r * v - k * u, x + r * u + h * v, y + r * v - h * u);
    }
    R.color(...DEEP); R.color2(...DEEP); band(-6.5, 6.5, -12, 0);
    R.color(...shade); R.color2(...shine); band(-5.4, -1.6, -11, 0);
    R.color(...shine); R.color2(...shade); band(-1.6, 5.4, -11, 0);
    R.color(...DEEP); R.color2(...DEEP); band(-6.8, 6.8, -5, -3);
    R.color(1, 0.29, 0.015); R.color2(1, 0.68, 0.14); band(-6.6, 6.6, -3, 0);
    R.color(...DEEP); R.oval(x, y, u * 5.8, v * 5.8, -v * 2, u * 2);
    R.color(0.38, 1, 1.25); R.oval(x, y, u * 4.2, v * 4.2, -v * 1.3, u * 1.3);
    R.color(0.04, 0.8, 1, 0.15 + 0.14 * flow, 1); R.soft(x, y, (9 + power) * z);
    // В ожидании залпа из обоих сопел срываются капли.
    if (flow < 1 && power) for (let i = 0; i < 3; i++) {
      const f = (t * (1.35 + i * 0.12) + i * 0.34 + side * 0.12 + 1) % 1;
      const h = Math.sin(Math.PI * f);
      R.color(0.4, 0.92, 1, h * (1 - flow), 0.45);
      R.disc(x + dx * (8 + 4 * i) * z * f, y - (6 + power * 2 + i) * z * h, 1.35 * z);
    }
  }

  function gauge(g, t) {
    const p = g.paddle, { z, power, open } = head, x = p.x, y = p.y - p.r + (4 - 6 * open) * z;
    const gap = Math.min(10 * z, (g.pw.laser > 0 ? 0.24 : 0.31) * p.hw);
    R.color(...DEEP); R.color2(0.13, 0.26, 0.4);
    R.quadG(x - gap - 4 * z, y - 4 * z, x + gap + 4 * z, y - 4 * z, x + gap + 8 * z, y + 4 * z, x - gap - 8 * z, y + 4 * z);
    R.color(0.57, 0.84, 1); R.rect(x - gap - 4 * z, y - 4.5 * z, 2 * gap + 8 * z, z);
    for (let i = 0; i < 3; i++) lens(x + (i - 1) * gap, y, 2.65 * z, i < power ? 1 : 0, t + i);
  }

  D.back = (g, t) => {
    const q = g.pump;
    if (!q || !Pump.on(g) && !q.nodes.length) return;
    if (q.open > 0.01 || q.phase !== 'idle') {
      aim(g);
      R.fade(head.open);
      for (const a of pair) nozzle(a, t);
      R.fade(1);
    }
    water(g, q, t);
  };
  D.front = (g, t) => {
    const q = g.pump;
    if (!q || !Pump.on(g) && !q.nodes.length) return;
    if (q.open > 0.01) {
      const p = g.paddle;
      R.fade(head.open);
      if (!AK.Badges.worn) {
        const spin = q.phase === 'drink' ? q.t * q.t / (2 * Pump.DRINK) : q.phase === 'jet' ? q.t + Pump.DRINK / 2 : 0;
        const angle = t * 2 + 30 * spin;
        for (const a of pair) turbine(p.x + a.side * p.hw, p.y, head.z, angle * a.side);
      }
      gauge(g, t);
      R.fade(1);
    }
    if (q.ready && !Pump.known) { // как стрелять: под ракеткой дважды подряд расходятся круги, будто по ней стукнули пальцем
      const p = g.paddle, u = (q.lit % 1.5) / 0.34;
      for (const at of [0, 0.72]) { const k = (u - at) / 1.5; if (k > 0 && k < 1) { R.color(0.75, 0.98, 1, 0.8 * (1 - k) ** 1.4, 1); R.ring(p.x, p.y + 6, lerp(12, 66, 1 - (1 - k) ** 2), 0.1); } }
    }
  };

  // ---------- Кирпич под напором ----------
  // Его прижимает вверх и трясёт; от места удара по будущему излому бегут трещины, и в них светится вода
  D.strain = (g, k, t, brick) => {
    const a = k.strain, j = 1.5 * a * a, dx = j * Math.sin(t * 171 + k.x), dy = -2.4 * a + j * Math.sin(t * 233 + k.y);
    R.nudge(dx, dy, () => {
      brick(g, k, t);
      if (!k.frac || k.gear || k.boss === 'core' || g.isFixed(k)) return;
      const c = Math.cos(k.ang), s = Math.sin(k.ang), [hx, hy] = Pump.local(k, k.hitX, k.hitY), far = 2.1 * k.rad * a * (k.hp > 1 ? 0.6 : 1);
      for (const pts of k.frac.cuts) for (let i = 0; i + 3 < pts.length; i += 2) {
        const d = Math.hypot((pts[i] + pts[i + 2]) / 2 - hx, (pts[i + 1] + pts[i + 3]) / 2 - hy), m = clamp((far - d) / 9, 0, 1);
        if (m <= 0) continue;
        const x0 = k.x + pts[i] * c - pts[i + 1] * s, y0 = k.y + pts[i] * s + pts[i + 1] * c, x1 = k.x + pts[i + 2] * c - pts[i + 3] * s, y1 = k.y + pts[i + 2] * s + pts[i + 3] * c;
        R.color(0.02, 0.03, 0.06, 0.85 * m); R.line(x0, y0, x1, y1, 1 + 1.4 * m);
        R.color(0.35, 0.95, 1.1, 0.85 * m * a, 0.7); R.line(x0, y0, x1, y1, 0.4 + 0.9 * m * a);
      }
    });
  };
  // На мокрых кирпичах — капли: сползают и сохнут
  const dot = n => { const v = Math.sin(n * 91.7) * 43758.5; return v - Math.floor(v); };
  D.beads = t => {
    for (const k of AK.Splash.damp) {
      if (!k.alive || k.ghost) continue;
      const w = k.worldIn, n = k.n, id = k.phase * 50;
      for (let i = 0; i < 6; i++) {
        const h = id + i * 7.3, a = clamp(k.wet * 3 - 1.6 * dot(h + 3), 0, 1);
        if (a <= 0) continue;
        const e = (dot(h) * n) | 0, f = (e + 1) % n; let p = 0.15 + 0.8 * dot(h + 1), q = 0.15 + 0.8 * dot(h + 2); if (p + q > 0.92) { p = 0.95 - p; q = 0.95 - q; }
        const x = k.x + (w[e * 2] - k.x) * p + (w[f * 2] - k.x) * q, y = k.y + (w[e * 2 + 1] - k.y) * p + (w[f * 2 + 1] - k.y) * q + 1.5 * (1 - k.wet), r = 1.1 + 1.3 * dot(h + 4);
        R.color(0, 0.02, 0.05, 0.34 * a); R.disc(x + 0.4, y + 0.7, r * 1.15);
        R.color(0.5, 0.85, 1, 0.3 * a, 1); R.disc(x, y + r * 0.25, r * 0.75);
        R.color(1, 1, 1, 0.8 * a, 1); R.disc(x - r * 0.3, y - r * 0.35, r * 0.32);
      }
    }
  };

  // ---------- Вода ----------
  let bow = 0, bowY = 0; // радуга над полным залпом
  const put = (x, y, a, b, c, m, e0, e1, e2, e3) => [x, y, a, b, c, m, e0, e1, e2, e3];
  const box = (x, y, w, up, down, m, e0, e1) => { const v = (a, b) => put(x + a, y + b, a, b, 0, m, e0, e1, 0, 0); R.jet(v(-w, -up), v(w, -up), v(-w, down), v(w, down)); };
  // Две короткие ленты сходятся там, где начинается общий столб. Рисуются в той же пачке, что и он.
  function feeds() {
    const { z, x, y, flow, power } = head;
    for (const a of pair) {
      const w = (3.4 + 0.4 * power) * z, u = -a.dy * w, v = a.dx * w;
      const point = (side, f) => put(lerp(a.x, x, f) + u * side, lerp(a.y, y, f) + v * side, side, f, a.side, GL.FEED, flow, 0, 0, 0);
      R.jet(point(-2, 0), point(2, 0), point(-2, 1), point(2, 1));
    }
  }

  // Брызги из точки встречи разлетаются по дугам, пока напор держится.
  function splash(t) {
    const { z, x, y, flow, power } = head, k = clamp((flow - 0.84) * 6.25, 0, 1);
    R.color(0.06, 0.82, 1, 0.27 * k, 1); R.soft(x, y, 29 * z);
    R.color(0.56, 1, 1, 0.74 * k, 0.25); R.oval(x, y, 8 * z, 0, 0, 5 * z);
    for (const a of pair) {
      const reach = 20 + 4 * Math.sin(t * 25 + a.side);
      for (let j = 0; j < 8; j++) {
        const f = j / 7;
        xs[j] = x + a.side * reach * z * f;
        ys[j] = y - z * f * (23 - 13 * f + 4 * Math.sin(t * 18 + a.side + f * 3));
        ws[j] = (5 - 4.5 * f) * z; as[j] = k * (1 - 0.36 * f);
      }
      R.color(0.34, 0.97, 1, 1, 0.26); R.ribbon(xs, ys, ws, as, 8);
    }
    for (let i = 0; i < 10; i++) {
      const f = (t * (2.6 + i * 0.07) + i * 0.618) % 1, s = i % 2 ? 1 : -1;
      const d = (18 + 4 * power + (i % 3) * 5) * z, h = (6 + i % 5 * 3) * z;
      const a = k * (1 - f * f), px = x + s * (5 * z + d * f), py = y - h * f * (3 - 3.4 * f);
      R.color(0.43, 0.98, 1.18, a, 0.4);
      R.oval(px, py, s * (3.6 - 2 * f) * z, h * (6.8 * f - 3) * 0.1, 0, 1.25 * z);
    }
  }
  function water(g, q, t) {
    const v = q.nodes, p = g.paddle, n = v.length;
    if (q.phase === 'drink' || q.phase === 'jet' && q.t < 0.25) {
      const f = q.phase === 'jet' ? 1 : q.t / Pump.DRINK, k = q.phase === 'jet' ? 1 - q.t / 0.25 : ease(clamp(f * 3.5, 0, 1)), r = lerp(120, 215, ease(f));
      box(p.x, p.y + p.r + 5, r, r * 0.22, r * 0.36, GL.WHIRL, k, r);
    }
    const feeding = q.phase === 'drink' || q.phase === 'jet';
    if (feeding && head.flow > 0) feeds();
    if (n > 1) {
      const top = v[n - 1], hit = q.hit ? 1 : 0, off = q.phase === 'jet' ? 0 : clamp(q.t / 0.55, 0, 1), thick = 0.84 + 0.08 * q.n;
      // После залпа хвост отрывается от сопел, пена продолжает лететь вместе с водой.
      const start = Math.min(head.y, v[0].y);
      bow += ((q.n === 3 && hit ? 1 : 0) - bow) * 0.09; bowY = bow < 0.1 ? q.top : bowY + (q.top - bowY) * 0.12; // разгорается и гаснет плавно
      if (bow > 0.02) box(top.x, bowY + 175, 215, 215, 0, GL.BOW, 0.16 * bow * (1 - off), 178);
      let last = null;
      const hand = AK.Splash.hand;
      for (let i = 0; i < n; i++) {
        // Горизонтальные сечения не перекрываются даже при резкой смене направления.
        const o = v[i], y = o.y, h = start - y, m = 62, s = !i && !feeding ? v[1].s + y - v[1].y : o.s;
        const e = [-m, m].map(w => put(o.x + w, y, w, h, s, GL.JET, y - hand, off, thick, 0));
        if (last) R.jet(last[0], last[1], e[0], e[1]);
        last = e;
        if (y < hand - 66) break; // выше — уже частицы
      }
    }
    R.jets(t);
    if (feeding && head.flow > 0.84) splash(t);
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
