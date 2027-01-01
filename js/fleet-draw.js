'use strict';
// Как выглядят корабли («Крушение»): остов вещи, подвесы, пушки, луч прицела и заряд. Корпус за ними рисует renderer.js, сами плиты —
// обычные кирпичи (draw.js). Правила — pods.js и guns.js, чертежи — fleet.js, формы — holds.js. Зайчик на воде и дуга над ракеткой —
// те же, что у зеркального шара (disco-volley-draw.js): голубой — отобьёт, красный — надколет, бледный — мимо.
(function (AK) {
  const { R, U, P, Rays } = AK, { clamp, TAU, lerp, smooth } = U;
  const Z = AK.FleetDraw = {};
  const ease = u => smooth(clamp(u, 0, 1)), own = (i, k) => U.hash(i, k, 37), mix = (a, b, k) => lerp(a, b, k);
  const GLASS = [0.55, 0.9, 1], STEEL = [1, 1.05, 1.15], HEMP = [0.86, 0.66, 0.40];
  const AMBER = [1, 0.62, 0.16], RED = [1, 0.2, 0.12], HOT = [1, 0.62, 0.28], ICE = [0.45, 0.95, 1];
  const metal = () => R.lit(R.gi ? 0.9 : 0), shiny = () => R.lit(R.gi ? 0.5 : 0), flat = () => R.lit(0); // shiny — подвесы: в тени корабля их всё равно видно
  // Точка вещи q: (x, y) — от его середины; дрожит, пока скрипит
  let ox = 0, oy = 0;
  const X = (q, x, y) => q.x + q.dx + x * q.c - y * q.s + ox, Y = (q, x, y) => q.y + q.dy + x * q.s + y * q.c + oy;
  const bolt = (x, y, r) => { R.color(0.03, 0.035, 0.05, 0.9); R.disc(x + 0.8, y + 1.2, r * 1.2); R.color(0.52, 0.56, 0.64, 1); R.disc(x, y, r); R.color(0.86, 0.9, 0.96, 0.8); R.disc(x - r * 0.3, y - r * 0.35, r * 0.4); };

  // ---------- Остов вещи ----------
  // Стальная подложка точно по её форме: каждый кирпич чуть раздут, вместе они сливаются в силуэт. Пока вещь цела, виден один кант,
  // а разбил кирпичи — остаётся тёмное ложе с заклёпками
  const pen = new Float32Array(64);
  function plate(q) {
    if (q.plate) return q.plate;
    return (q.plate = q.bricks.filter(k => !k.gun).map(k => { const grow = d => P.inset(k.local, -d).map((v, i) => v + (i % 2 ? k.by - q.y : k.bx - q.x)); return { k, wide: grow(5), bed: grow(2.6), x: k.bx - q.x, y: k.by - q.y }; }));
  }
  function put(q, v, sx, sy) { for (let i = 0; i < v.length; i += 2) { pen[i] = X(q, v[i], v[i + 1]) + sx; pen[i + 1] = Y(q, v[i], v[i + 1]) + sy; } R.poly(pen.subarray(0, v.length)); }
  function frame(q, tint) {
    const a = clamp((AK.Pods.SINK - q.sink) / 1.1, 0, 1), list = plate(q), m = q.metal;
    if (a <= 0) return;
    metal();
    R.color(0.008, 0.011, 0.018, 0.5 * a); for (const e of list) put(q, e.wide, 5, 7);
    R.color(0.34 * m[0], 0.36 * m[1], 0.40 * m[2], a); for (const e of list) put(q, e.wide, -0.8, -1);
    R.color(0.10 * tint[0], 0.11 * tint[1], 0.13 * tint[2], a); for (const e of list) put(q, e.wide, 0.8, 1);
    R.color(0.035, 0.042, 0.058, a); for (const e of list) put(q, e.bed, 0, 0);
    for (const e of list) if (!e.k.alive) bolt(X(q, e.x, e.y), Y(q, e.x, e.y), 2);
  }

  // ---------- Подвесы ----------
  // chain — цепь с замком, rope — витой канат с узлом, vine — живая лоза с бутоном, brass — латунная тяга с бусинами. Огонёк посередине
  // — сюда бить: пока подвесов два, он цвета корабля, остался один — красный и частит. u — во сколько раз крупнее мелкого
  // Трубка с бликом: c — яркость, m — оттенок
  function tube(x0, y0, x1, y1, w, c, m = STEEL) {
    const dx = x1 - x0, dy = y1 - y0, l = Math.hypot(dx, dy) || 1, nx = -dy / l * w, ny = dx / l * w;
    R.color(c * 0.24 * m[0], c * 0.24 * m[1], c * 0.24 * m[2], 1); R.color2(c * m[0], c * m[1], c * m[2], 1);
    R.quadG(x0 + nx, y0 + ny, x1 + nx, y1 + ny, x1 - nx * 0.25, y1 - ny * 0.25, x0 - nx * 0.25, y0 - ny * 0.25);
    R.color(c * m[0], c * m[1], c * m[2], 1); R.color2(c * 0.18 * m[0], c * 0.18 * m[1], c * 0.18 * m[2], 1);
    R.quadG(x0 - nx * 0.25, y0 - ny * 0.25, x1 - nx * 0.25, y1 - ny * 0.25, x1 - nx, y1 - ny, x0 - nx, y0 - ny);
  }
  // Звено: кольцо из прутка, освещённое сверху слева. a — наклон
  const SEG = 12;
  function loop(x, y, a, rx, ry, w, m, k = 1) {
    const c = Math.cos(a), s = Math.sin(a), at = (i, d) => { const b = i / SEG * TAU, u = (rx + d) * Math.cos(b), v = (ry + d) * Math.sin(b); return [x + u * c - v * s, y + u * s + v * c]; };
    for (let i = 0; i < SEG; i++) {
      const b = (i + 0.5) / SEG * TAU + a, l = 0.5 + 0.5 * (-0.5 * Math.cos(b) - 0.86 * Math.sin(b)), hi = (0.42 + 0.86 * l) * k, lo = (0.10 + 0.22 * l) * k, [ax, ay] = at(i, w / 2), [bx, by] = at(i + 1, w / 2), [cx, cy] = at(i + 1, 0), [dx, dy] = at(i, 0), [ex, ey] = at(i + 1, -w / 2), [fx, fy] = at(i, -w / 2);
      R.color(lo * m[0], lo * m[1], lo * m[2], 1); R.color2(hi * m[0], hi * m[1], hi * m[2], 1); R.quadG(ax, ay, bx, by, cx, cy, dx, dy);
      R.color(hi * m[0], hi * m[1], hi * m[2], 1); R.color2(lo * m[0], lo * m[1], lo * m[2], 1); R.quadG(dx, dy, cx, cy, ex, ey, fx, fy);
    }
  }
  const bar = (x, y, a, l, w, m, k = 1) => { const dx = -Math.sin(a) * l, dy = Math.cos(a) * l; tube(x - dx, y - dy, x + dx, y + dy, w, 0.95 * k, m); R.color(0.5 * m[0], 0.5 * m[1], 0.5 * m[2], 1); R.disc(x - dx, y - dy, w); R.disc(x + dx, y + dy, w); };
  // Одно звено, прядь, лист или бусина — и в подвесе, и когда они сыплются
  const PIECE = {
    chain: (x, y, a, u, m, flat) => { if (flat) bar(x, y, a, 5.6 * u, 2.1 * u, m); else loop(x, y, a, 4.6 * u, 7.6 * u, 3.1 * u, m); },
    rope: (x, y, a, u, m) => { for (const [d, k] of [[0, 0.22], [-0.5, 0.72], [-1.1, 1.15]]) { const c = Math.cos(a + 0.95), s = Math.sin(a + 0.95); R.color(HEMP[0] * k * (0.5 + 0.5 * m[0]), HEMP[1] * k * (0.5 + 0.5 * m[1]), HEMP[2] * k * (0.5 + 0.5 * m[2]), 1); R.oval(x + d * 0.5 * u, y + d * 0.8 * u, -s * (6.6 + d * 1.6) * u, c * (6.6 + d * 1.6) * u, c * (3.3 + d * 1.5) * u, s * (3.3 + d * 1.5) * u); } },
    vine: (x, y, a, u, m, flat) => { const d = flat ? 1 : -1, c = Math.cos(a + d * 1.05), s = Math.sin(a + d * 1.05); R.color(0.10, 0.26, 0.09, 1); R.oval(x + d * 6 * u, y + 2 * u, c * 8 * u, s * 8 * u, -s * 3.6 * u, c * 3.6 * u); R.color(0.30, 0.62, 0.20, 1); R.oval(x + d * 6 * u - u * 0.6, y + 1.2 * u, c * 6.6 * u, s * 6.6 * u, -s * 2.3 * u, c * 2.3 * u); },
    brass: (x, y, a, u, m, flat) => { if (flat) bar(x, y, a, 5 * u, 1.8 * u, m); else ball(x, y, 4.6 * u, [0.55, 0.85, 1]); },
  };
  const ball = (x, y, r, c, k = 1) => { R.color(c[0] * 0.16 * k, c[1] * 0.16 * k, c[2] * 0.2 * k, 1); R.disc(x, y, r); R.color(c[0] * 0.55 * k, c[1] * 0.55 * k, c[2] * 0.6 * k, 1); R.disc(x + r * 0.08, y + r * 0.14, r * 0.78); R.color(1, 1, 1, 0.75 * k); R.disc(x - r * 0.34, y - r * 0.36, r * 0.24); };
  const ROPE = {
    chain(q, x0, y0, x1, y1, a, u, t) {
      const l = Math.hypot(x1 - x0, y1 - y0), n = Math.max(3, Math.round(l / (9.4 * u))) | 1;
      for (const flat of [0, 1]) for (let i = 0; i < n; i++) if (i % 2 === flat && i !== n >> 1) { const v = (i + 0.5) / n; PIECE.chain(lerp(x0, x1, v), lerp(y0, y1, v), a, u * clamp(l / n / (9.4 * u), 0.85, 1.15), q.metal, flat); }
    },
    rope(q, x0, y0, x1, y1, a, u, t) {
      const l = Math.hypot(x1 - x0, y1 - y0), n = Math.max(5, Math.round(l / (6.2 * u)));
      R.color(0.05, 0.04, 0.03, 1); R.line(x0, y0, x1, y1, 8 * u);
      for (let i = 0; i <= n; i++) PIECE.rope(lerp(x0, x1, i / n), lerp(y0, y1, i / n), a, u, q.metal);
    },
    vine(q, x0, y0, x1, y1, a, u, t) {
      const l = Math.hypot(x1 - x0, y1 - y0), n = Math.max(6, Math.round(l / (6 * u))), nx = Math.cos(a), ny = Math.sin(a), off = v => Math.sin(Math.PI * v) * 5 * u * Math.sin(v * 9 + q.ph + 0.5 * Math.sin(t * 0.9 + q.ph)), at = v => [lerp(x0, x1, v) + nx * off(v), lerp(y0, y1, v) + ny * off(v)];
      for (let i = 1; i < n; i += 2) { const [x, y] = at(i / n); if (Math.abs(i / n - 0.5) > 0.14) PIECE.vine(x, y, a + 0.12 * Math.sin(t * 1.4 + i), u, q.metal, i % 4 === 1); }
      for (let i = 0; i < n; i++) { const [xa, ya] = at(i / n), [xb, yb] = at((i + 1) / n); tube(xa, ya, xb, yb, 3.3 * u, 0.9, [0.34, 0.60, 0.22]); R.color(0.16, 0.30, 0.10, 1); R.disc(xb, yb, 3 * u); }
    },
    brass(q, x0, y0, x1, y1, a, u, t) {
      tube(x0, y0, x1, y1, 3 * u, 1.15, q.metal);
      const l = Math.hypot(x1 - x0, y1 - y0), n = Math.max(2, Math.round(l / (17 * u)) & ~1);
      for (let i = 0; i <= n; i++) { const v = i / n; if (Math.abs(v - 0.5) < 0.05) continue; const x = lerp(x0, x1, v), y = lerp(y0, y1, v); if (i % 2) ball(x, y, 5 * u, GLASS, 1.2); else { R.color(0.34 * q.metal[0], 0.34 * q.metal[1], 0.34 * q.metal[2], 1); R.oval(x, y, 4.6 * u * Math.cos(a), 4.6 * u * Math.sin(a), 0, 2 * u); } }
    },
  };
  // Слабое место посередине: замок, узел, бутон, хрустальный шар. e — чем светится, on — 0…1, hurt — надломлен
  const HEART = {
    chain(q, x, y, a, u, e, on) {
      const m = q.metal, c = Math.cos(a), s = Math.sin(a), w = 8.6 * u, h = 8 * u, at = (px, py) => [x + px * c - py * s, y + px * s + py * c];
      loop(...at(0, -h * 0.95), a, 4.7 * u, 5.4 * u, 3 * u, m, 0.95); loop(...at(0, h * 1.25), a, 4 * u, 4.6 * u, 2.8 * u, m, 0.85);
      R.color(0.05, 0.055, 0.07, 1); R.poly(slab(at, w + 1.3 * u, h + 1.3 * u, 4 * u)); R.color(0.50 * m[0], 0.50 * m[1], 0.52 * m[2], 1); R.poly(slab(at, w, h, 3 * u)); R.color(0.80 * m[0], 0.80 * m[1], 0.82 * m[2], 1); R.poly(slab((px, py) => at(px - 0.5 * u, py - 1.2 * u), w * 0.86, h * 0.72, 2.6 * u)); R.color(0.58 * m[0], 0.58 * m[1], 0.60 * m[2], 1); R.poly(slab(at, w * 0.8, h * 0.66, 2.4 * u));
      const [kx, ky] = at(0, -1.2 * u), [lx, ly] = at(0, 4 * u); R.color(0.02, 0.02, 0.03, 1); R.disc(kx, ky, 3.3 * u); R.line(kx, ky, lx, ly, 3 * u);
      flat(); R.color(e[0], e[1], e[2], on, 1); R.disc(kx, ky, 2.3 * u); R.line(kx, ky, lx, ly, 1.6 * u); shiny();
    },
    rope(q, x, y, a, u, e, on) {
      const c = Math.cos(a), s = Math.sin(a), m = q.metal;
      for (const [d, r] of [[-5.5, 8], [5.5, 8], [0, 9.6]]) for (const [o, k] of [[0, 0.36], [-1, 0.95]]) { R.color(HEMP[0] * k * (0.5 + 0.5 * m[0]), HEMP[1] * k * (0.5 + 0.5 * m[1]), HEMP[2] * k * (0.5 + 0.5 * m[2]), 1); R.oval(x - d * s * u + o * 0.5 * u, y + d * c * u + o * u, (r + o) * c * u, (r + o) * s * u, -(3.6 + o * 0.8) * s * u, (3.6 + o * 0.8) * c * u); }
      loop(x, y, a, 5.4 * u, 5.4 * u, 2.6 * u, m); flat(); R.color(e[0], e[1], e[2], on, 1); R.disc(x, y, 3.2 * u); shiny();
    },
    vine(q, x, y, a, u, e, on) {
      for (const d of [-1, 1]) { const b = a + d * 0.7, c = Math.cos(b), s = Math.sin(b); R.color(0.12, 0.30, 0.10, 1); R.oval(x + d * 6 * u, y, c * 3.8 * u, s * 3.8 * u, -s * 10 * u, c * 10 * u); R.color(0.32, 0.66, 0.24, 1); R.oval(x + d * 5.6 * u, y - u, c * 2.4 * u, s * 2.4 * u, -s * 8.4 * u, c * 8.4 * u); }
      ball(x, y, 7.6 * u, e, 0.7 + 0.5 * on); flat(); R.color(e[0], e[1], e[2], 0.5 * on, 1); R.disc(x, y, 5 * u); shiny();
    },
    brass(q, x, y, a, u, e, on) {
      const m = q.metal; for (const d of [-1, 1]) { R.color(0.4 * m[0], 0.4 * m[1], 0.4 * m[2], 1); R.oval(x + Math.sin(a) * d * -9 * u, y + Math.cos(a) * d * 9 * u, 6 * u * Math.cos(a), 6 * u * Math.sin(a), 0, 2.8 * u); R.color(0.9 * m[0], 0.9 * m[1], 0.9 * m[2], 1); R.oval(x + Math.sin(a) * d * -9 * u - u, y + Math.cos(a) * d * 9 * u - 0.7 * u, 3.6 * u, 0, 0, u); }
      ball(x, y, 8.4 * u, e, 0.8 + 0.5 * on); flat(); R.color(e[0], e[1], e[2], 0.45 * on, 1); R.disc(x, y, 5.5 * u); shiny();
    },
  };
  // Скруглённая пластина: at(x, y) — её точки на экране
  const slabs = new Float32Array(32);
  function slab(at, w, h, r) { let i = 0; for (const [sx, sy, a] of [[1, -1, -Math.PI / 2], [1, 1, 0], [-1, 1, Math.PI / 2], [-1, -1, Math.PI]]) for (let j = 0; j < 4; j++) { const b = a + j / 3 * Math.PI / 2, [x, y] = at(sx * (w - r) + r * Math.cos(b), sy * (h - r) + r * Math.sin(b)); slabs[i++] = x; slabs[i++] = y; } return slabs; }
  const scale = k => k.ex / (AK.Fleet.BEAM.wide / 2) * 0.96;
  // Подвес целиком: от крюка до петли на вещи. breaking — лопается прямо сейчас
  function rig(q, h, t, show, breaking) {
    const k = h.beam, u = scale(k) * show, sy = AK.G.mine.scroll, x0 = h.x, y0 = h.y + sy, x1 = q.x + q.dx + h.lx * q.c - h.ly * q.s, y1 = q.y + q.dy + h.lx * q.s + h.ly * q.c + sy, j = q.jit > 0.02 ? q.jit * 1.6 * Math.sin(t * 71 + k.bx) : 0, a = Math.atan2(x0 - x1, y1 - y0);
    const last = q.held === 1 && q.hooks.length > 1, lamp = AK.Fleet.KINDS[AK.G.mine.name].lamp, e = last || breaking ? RED : lamp, on = breaking ? 1 : last ? 0.3 + 0.7 * (0.5 + 0.5 * Math.sin(t * 10)) ** 2 : 0.55 + 0.2 * Math.sin(t * 2.6 + k.bx * 0.05), mx = (x0 + x1) / 2 + j, my = (y0 + y1) / 2;
    shiny();
    R.color(0.008, 0.011, 0.018, 0.42); R.line(x0 + 4, y0 + 6, x1 + 4, y1 + 6, 6 * u);
    ROPE[q.rope](q, x0, y0, mx, my, a, u, t); ROPE[q.rope](q, mx, my, x1, y1, a, u, t);
    HEART[q.rope](q, mx, my, a, u, e, on);
    flat(); R.color(e[0], e[1], e[2], 0.24 * on * show, 1); R.soft(mx, my, 24 * u);
    if (k.hp < k.maxHp || breaking) for (let i = 0; i < 6; i++) { const g = 0.5 + 0.5 * Math.sin(t * 13 + i * 2), r = (4 + 7 * own(i, 2)) * u, b = own(i, 1) * TAU; R.color(1, 0.55, 0.2, 0.8 * g, 1); R.disc(mx + r * Math.cos(b), my + r * Math.sin(b), 1 + own(i, 3)); R.color(1, 0.45, 0.12, 0.3 * g, 1); R.soft(mx + r * Math.cos(b), my + r * Math.sin(b), 9); }
    if (k.flash > 0) { R.color(1, 0.95, 0.85, 0.5 * k.flash, 1); R.soft(mx, my, 20 * u); }
  }
  Z.beam = (k, t, show) => rig(k.pod, k.hook, t, show, false);
  // Крюк на корпусе, петля на вещи и обрывок, если подвеса больше нет
  function hook(q, h, t, a) {
    const u = scale(h.beam), m = q.metal, sy = AK.G.mine.scroll, x = h.x, y = h.y + sy;
    metal();
    if (q.rope === 'vine') { for (let i = 0; i < 5; i++) { R.color(0.07 + 0.03 * i, 0.17 + 0.05 * i, 0.06 + 0.02 * i, a); R.oval(x + (own(i, 21) - 0.5) * 10 * u, y - 4 * u + i * u, (11 - 1.6 * i) * u, 0, 0, (6 - 0.8 * i) * u); } } else {
      const at = (px, py) => [x + px * u, y - 5 * u + py * u]; R.color(0.02, 0.024, 0.032, a); R.poly(slab((px, py) => at(px + 1.5, py + 2.5), 15, 6.4, 3.5)); R.color(0.16 * m[0] + 0.06, 0.16 * m[1] + 0.065, 0.16 * m[2] + 0.075, a); R.poly(slab(at, 15, 6.4, 3.5)); R.color(0.28 * m[0] + 0.05, 0.28 * m[1] + 0.05, 0.28 * m[2] + 0.06, a); R.poly(slab((px, py) => at(px, py - 1.2), 13.6, 4.2, 2.8));
      for (const d of [-1, 1]) bolt(x + d * 10.5 * u, y - 5 * u, 1.9 * u); loop(x, y + 0.5 * u, 0, 4.4 * u, 4.8 * u, 2.8 * u, m, 0.9);
    }
    if (q.mode === 'fall' || h.beam.alive || (q.mode === 'creak' && q.last === h)) return;
    const w = 0.5 * Math.sin(t * 2.3 + h.x) * Math.exp(-0.2); for (let i = 1; i < 4; i++) PIECE[q.rope](x + Math.sin(w * i * 0.4) * i * 8 * u, y + i * 8.4 * u, -w * 0.4 * i, u, m, i % 2);
  }
  // Звенья, что сыплются в море
  function links(m) { metal(); for (const l of m.links) { const u = (AK.G.big ? 1.45 : 1) * 0.96; R.fade(clamp((5 - l.t) * 1.2, 0, 1)); PIECE[l.rope](l.x, l.y, l.a, u, l.metal, l.flat); } R.fade(1); }

  // ---------- Пушка ----------
  // Башенка под днищем: полушарие на вертлюге и два коротких ствола, которые следят за ракеткой
  Z.gun = (g, k, t, show) => {
    const s = g.mine.guns.shots.find(o => o.k === k && o.on && !o.gone), G = AK.Guns, r = k.circle * show, u = s ? clamp(s.t / G.AIM, 0, 1) : 0, hot = s ? (s.still ? 1 : 0.55 * ease(u)) : 0;
    const want = s ? Math.atan2(g.paddle.y - k.y, s.x - k.x) : Math.PI / 2 + 0.5 * Math.sin(t * 0.7 + k.bx), a = k.aim = k.aim === undefined ? want : k.aim + (want - k.aim) * 0.12, c = Math.cos(a), n = Math.sin(a), back = 4 * k.flash;
    metal();
    R.color(0.06, 0.07, 0.09, 1); R.disc(k.x, k.y - r * 0.55, r * 0.85); // вертлюг
    for (const d of [-1, 1]) { const px = k.x - n * d * r * 0.40, py = k.y + c * d * r * 0.40; tube(px + c * (r * 0.3 - back), py + n * (r * 0.3 - back), px + c * (r * 1.42 - back), py + n * (r * 1.42 - back), r * 0.27, 0.9); }
    R.color(0.10, 0.11, 0.14, 1); R.disc(k.x, k.y, r); R.color(0.34, 0.38, 0.45, 1); R.disc(k.x - r * 0.06, k.y - r * 0.08, r * 0.84); R.color(0.58, 0.63, 0.72, 0.55); R.disc(k.x - r * 0.22, k.y - r * 0.26, r * 0.5);
    flat();
    const e = k.hp < k.maxHp ? RED : AMBER, live = 0.4 + 0.25 * Math.sin(t * 2.4 + k.by);
    R.color(mix(e[0], 1, hot * 0.5), mix(e[1], 1, hot * 0.5), mix(e[2], 1, hot * 0.5), live + hot * 0.6, 1); R.disc(k.x, k.y, r * 0.30); R.color(e[0], e[1], e[2], 0.3 * live + 0.5 * hot, 1); R.soft(k.x, k.y, r * 1.6);
    if (hot > 0 || k.flash > 0) { const x = k.x + c * r * 1.5, y = k.y + n * r * 1.5, v = Math.max(hot, k.flash); R.color(1, 0.55, 0.2, 0.8 * v, 1); R.soft(x, y, r * (0.8 + 1.1 * v)); R.color(1, 0.92, 0.75, v, 1); R.disc(x, y, r * 0.24 * (1 + v)); }
  };
  // Кирпич — деталь корабля? Рисуем её сами (draw.js)
  Z.brick = (g, k, t, show) => { if (k.beam) Z.beam(k, t, show); else if (k.gun) Z.gun(g, k, t, show); else return false; return true; };

  // ---------- Слои ----------
  Z.under = (g, t) => {
    const m = g.mine, tint = AK.Fleet.KINDS[m.name].hull;
    oy = m.scroll; ox = 0;
    for (const q of m.pods) {
      if (q.mode === 'over') continue;
      const j = q.jit * 1.6; ox = q.mode === 'creak' ? j * Math.sin(t * 67 + q.ph) : 0;
      frame(q, tint);
    }
    ox = oy = 0;
    for (const q of m.pods) if (q.mode !== 'over' && m.phase !== 'sink') { const k = q.mode === 'fall' ? clamp(1 - q.t, 0, 1) : 1; if (k > 0) for (const h of q.hooks) hook(q, h, t, k); if (q.mode === 'creak') for (const h of q.hooks) if (q.last === h && !h.beam.alive) rig(q, h, t, 1, true); }
    links(m);
  };
  Z.over = (g, t) => {
    const m = g.mine, G = AK.Guns, Q = AK.VolleyDraw, p = g.paddle;
    flat();
    // куда рухнет вещь: вода там горит красным
    for (const q of m.pods) {
      if ((q.mode !== 'creak' && q.mode !== 'fall') || q.wet || !q.bricks.some(k => k.alive)) continue;
      const x = q.x + q.dx, v = q.mode === 'creak' ? ease(Math.max(0, q.t) / 0.25) * (0.5 + 0.5 * Math.sin(t * 20) ** 2) : 1, n = 9;
      for (let i = 0; i < n; i++) { const u = 2 * (i + 0.5) / n - 1, y = Q.waterline(g, x + u * q.hw) + 2; R.color(1, 0.22, 0.12, 0.42 * v, 1); R.soft(x + u * q.hw, y, 30); R.color(1, 0.55, 0.35, 0.8 * v * (0.6 + 0.4 * Math.sin(t * 9 + i * 1.9)), 1); R.oval(x + u * q.hw + 4 * Math.sin(t * 3 + i), y + 3 * Math.sin(i * 2.3), q.hw / n * 0.8, 0, 0, 1.4); }
    }
    for (const s of m.guns.shots) {
      if (!s.on || s.over) continue;
      if (s.back) { charge(s, t, u => G.home(s, u), s.back, ICE); continue; }
      const c = Q.hue(g, s), y = Q.waterline(g, s.x), on = ease(s.t / 0.5), lock = ease((s.t - G.AIM) / G.LOCK), fly = clamp((s.t - G.AIM - G.LOCK) / G.FLY, 0, 1);
      if (!s.gone) { const a = s.k.aim ?? Math.PI / 2, r = s.k.circle * 1.5; Rays.haze(s.k.x + r * Math.cos(a), s.k.y + r * Math.sin(a), s.x, y, t, { col: [1, 0.5, 0.28], w: 3.5, w1: lerp(30, 17, lock), k: on * lerp(0.65, 1.2, lock), amp: 3, seed: s.k.bx }); flat(); }
      Q.spot(s.x, s.side + 2, y, c, on, lock, fly, t);
      if (s.gone) charge(s, t, u => G.path(s, u), fly, HOT);
    }
  };
  // Заряд: раскалённое ядро со следом; отбитый — голубой
  function charge(s, t, at, u, col) {
    flat(); u = clamp(u, 0, 1);
    for (let i = 10; i > 0; i--) {
      const v = u - i * 0.03; if (v <= 0) continue;
      const [x, y] = at(v), k = (1 - i / 11) ** 1.3; R.color(col[0], col[1], col[2], 0.5 * k, 1); R.soft(x, y, 7 + 14 * k);
      if (i % 2) { const f = Math.floor(t * 26); R.color(mix(col[0], 1, 0.5), mix(col[1], 1, 0.5), mix(col[2], 1, 0.5), 0.9 * k, 1); R.disc(x + 14 * (own(i, f) - 0.5), y + 10 * (own(i, f + 7) - 0.5), 0.8 + 1.5 * k); }
    }
    const [x, y] = at(u), r = 9 + 1.3 * Math.sin(t * 31);
    R.color(col[0], col[1], col[2], 1, 1); R.soft(x, y, 38); R.color(col[0], col[1], col[2], 1); R.disc(x, y, r); R.color(1, 0.97, 0.9, 1); R.disc(x - 1, y - 1, r * 0.6);
  }
  // Поверх ракетки
  Z.top = (g, t) => {
    const m = g.mine, p = g.paddle, k = m.guns.plate, G = AK.Guns;
    if (k < 0.02 || g.state === 'over') return;
    AK.VolleyDraw.shield(p, k, t);
    for (const s of m.guns.shots) if (s.on && !s.back && !s.over) AK.VolleyDraw.mark(p, s.x, AK.VolleyDraw.hue(g, s), ease(s.t / 0.5) * (0.35 + 0.65 * ease((s.t - G.AIM) / G.LOCK)));
  };
  // Свет: огни подвесов, дула, заряды
  Z.gi = (g, t) => {
    const m = g.mine;
    const lamp = AK.Fleet.KINDS[m.name].lamp;
    for (const q of m.pods) if (q.mode === 'hang') for (const k of q.beams) if (k.alive) { const e = q.held === 1 && q.hooks.length > 1 ? RED : lamp; R.color(0.34 * e[0], 0.34 * e[1], 0.34 * e[2], 1); R.disc(k.x, k.y, 4); }
    for (const s of m.guns.shots) if (s.on && !s.over) { const [x, y] = AK.Guns.at(s), c = s.back ? ICE : HOT, v = s.gone ? 7 : s.still ? 3 : 1; R.color(v * c[0], v * c[1], v * c[2], 1); R.disc(x, y + (s.gone ? 0 : s.k.circle), 7); }
  };
})(window.AK);
