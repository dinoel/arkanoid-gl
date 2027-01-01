'use strict';
// Как выглядит «Жеода» (правила — geode.js, камень и статуя на видеокарте — geode-gl.js): что сейчас светит на глыбу, какие
// куски на месте, корни под потолком, трещины, жемчужина, падающие доли, оживший конёк. Сюрпризы — geode-tricks-draw.js. Без картинок (страница открыта с
// диска, файлы ещё едут) куски рисуются простыми многоугольниками.
(function (AK) {
  const { U, P, H } = AK, { clamp, TAU, lerp, smooth } = U;
  const ART = AK.GeodeArt, Z = AK.Geode, Q = AK.GeodeGL, R = AK.R, N = Z.N, [SX, SY] = ART.statue;
  const GOLD = [1, 0.66, 0.26], LAVA = [1, 0.36, 0.07];
  const CAM = [360, 430], DEEP = 0.075;    // откуда смотрим и насколько дальний край глыбы мельче ближнего
  const byte = v => (v <= 0 ? 0 : v >= 1 ? 255 : (v * 255 + 0.5) | 0);
  const D = AK.GeodeDraw = {};
  const ready = () => R.geodeReady;

  // ---------- Отрезки разломов между долями ----------
  const SEAMS = [];
  for (const c of Z.CELLS) for (const [j] of c.near) if (j > c.i && Z.CELLS[j].lobe !== c.lobe) {
    const o = Z.CELLS[j].pts, on = [];
    for (let i = 0; i < c.pts.length; i += 2) for (let k = 0; k < o.length; k += 2) if (Math.hypot(c.pts[i] - o[k], c.pts[i + 1] - o[k + 1]) < 4) { on.push([c.pts[i], c.pts[i + 1]]); break; }
    if (on.length > 1) SEAMS.push([c.i, j, ...on[0], ...on[on.length - 1], on]);
  }

  // ---------- Чем освещена глыба ----------
  // Мячи, вспышки, лава и сама статуя — близкие огни; их направление шейдер берёт точно, поэтому рельеф поворачивает тени за мячом
  const lights = [], art = { amb: [0, 0, 0], key: [0, 0, 0], live: new Float32Array(4), touch: new Float32Array(4), lights };
  const light = (x, y, h, r, col, k) => { if (lights.length < Q.LIGHTS && k > 0.01) lights.push({ x, y, h, r, col: col.map(c => c * k) }); };
  function lit(G, t) {
    const g = G.geode, w = g.wake;
    lights.length = 0;
    for (const b of G.balls) if (!b.stuck && lights.length < 4) light(b.x, b.y, 20, 62, G.ablaze(b) ? [1, 0.5, 0.18] : [0.8, 0.92, 1], 1.5);
    const open = g.show, s = w ? Z.path(w.t) : null;
    if (w) light(s.x, s.y, 60, 170, GOLD, 0.5 + 0.35 * w.up);
    else light(...Z.put(SX, SY), 34, 120, GOLD, open * (0.5 + 0.4 * g.pulse) + 0.3 * g.warm);
    for (const l of g.spill) if (l.pour > 0) light(l.x, l.y + 10, 18, 74, LAVA, 2.3 + 0.4 * Math.sin(t * 9 + l.seed));
    for (const q of G.waves) { const f = (q.f || 0) / q.max; if (f < 0.3 && !q.cold) light(q.x, q.y, 34, 130, [1, 0.82, 0.58], (0.3 - f) * 9); }
    AK.GeodeTricksDraw.lights(G, t, light);
    for (const b of g.lobes) if (b.creak > 0) { const c = Z.put(...Z.center(g, b.l)); light(c[0], c[1], 30, 90, LAVA, 1.2 * b.heat); }
    const dim = (R.gi ? 1 : 1.5) * (1 - 0.86 * g.ink);
    for (let i = 0; i < 3; i++) { art.amb[i] = R.amb[i] * 6 * dim + [0.24, 0.25, 0.3][i] * (1 - 0.86 * g.ink); art.key[i] = [1.7, 1.85, 2.15][i] * (0.75 + 0.25 * g.dim) * dim; }
    art.live.set([t, g.pulse, g.free, w ? 0 : 1]);
    const c = g.touch;
    art.touch.set([c ? c[0] : 0, c ? c[1] : 0, c ? c[2] : 0, w ? w.up : 0]);
  }

  // ---------- Таблица кусков ----------
  let was = null, wasOwn = new Uint8Array(N * 2);
  const stain = (g, i) => { const e = g.tricks.now; return e && e.kind === 'ink' && e.i === i ? e.stain : 0; };
  function table(G, t) {
    const g = G.geode, s = R.geodeState(), row = Q.CELLS * 4;
    let dirty = was !== g || !g.masked;
    was = g;
    const arm = new Map();
    for (const e of G.explQ) if (e.k?.pz?.geo != null) arm.set(e.k.pz.geo, clamp(1 - e.t / e.T, 0, 1));
    const fall = new Map();
    g.falls.forEach((b, n) => { for (const c of b.cells) fall.set(c.i, n); });
    for (let i = 0; i < N; i++) {
      const k = g.cells[i], c = Z.CELLS[i], f = fall.get(i), a = arm.get(i), at = i * 4, b = at + row, hurt = (k.maxHp - k.hp) / k.maxHp;
      const own = k.alive && k.ice ? Q.ICE : k.alive || a != null ? 1 : f != null ? 2 + f : 0, crack = byte(k.alive ? hurt : f != null ? 0.4 : 0);
      if (wasOwn[i] !== own || wasOwn[i + N] !== crack) { dirty = true; wasOwn[i] = own; wasOwn[i + N] = crack; }
      s[at] = own; s[at + 1] = byte(k.slag && k.alive ? 0 : g.skin[i]); s[at + 2] = crack; s[at + 3] = byte(k.flash * 0.9);
      const pocket = k.kind === 'explosive' ? (a != null ? 0.45 + 0.55 * a * (0.8 + 0.2 * Math.sin(t * 40)) : 0.2 + 0.06 * Math.sin(t * 2.3 + i)) : 0;
      s[b] = byte(f != null ? g.falls[f].hot * 0.7 : c.lobe < 0 ? 0 : g.lobes[c.lobe].heat);
      s[b + 1] = byte(Math.max(pocket, (k.melt || 0) / AK.Gear.MELT * 0.5));
      s[b + 2] = byte(c.layer / 2); s[b + 3] = byte(g.fresh[i]);
      const e = g.tricks.now, m = b + row;
      s[m] = byte(k.ice || 0); s[m + 1] = byte(k.slag || 0); s[m + 2] = byte(f != null ? (g.falls[f].pumice ? 1 : 0) : e?.kind === 'raft' && e.ids.includes(i) ? e.pale : 0);
      s[m + 3] = byte(k.ice ? (e?.kind === 'ice' && !e.stopped && e.seed === i ? 1 : 0) : stain(g, i));
    }
    g.masked = true;
    return dirty;
  }
  // До начала кадра (draw.js): таблица, маска и лучи
  D.prepare = (G, t) => {
    const g = G.geode;
    if (!ready()) { R.geodeArt(); return; }
    const w = g.wake, n = g.parts.reduce((s, k, i) => s + (Z.COVER[i] < 0 || !g.cells[Z.COVER[i]].alive ? 1 : 0), 0) / g.parts.length;
    g.show += (n - g.show) * 0.06;
    const s = w ? Z.path(w.t) : { x: SX, y: SY }, out = w ? 1 - smooth(clamp((w.t - Z.T.dive) / 0.8, 0, 1)) : 1;
    g.haze = (w ? lerp(0.6, 0.2, w.up) : 0.3 + 0.55 * g.free + 0.35 * g.pulse * (0.3 + g.free) + 0.4 * g.warm) * out;
    lit(G, t);
    const at = w && w.t > Z.T.up ? Z.back(s.x, s.y) : [s.x, s.y]; // лучи считаются на чертеже: там же, где маска
    if (w && w.t <= Z.T.up) { at[0] = SX; at[1] = SY; }
    R.geodePrepare(table(G, t), [at[0], at[1] - 8, 95 * (w ? 1 - 0.4 * w.up : 1), g.haze], t);
  };

  // ---------- Слои ----------
  let data = null, n = 0;
  const FL = Q.FL;
  function v(x, y, sx, sy, c, s, ox, oy, a, b, h, w) { const i = n++ * FL; data[i] = x; data[i + 1] = y; data[i + 2] = sx; data[i + 3] = sy; data[i + 4] = c; data[i + 5] = s; data[i + 6] = ox; data[i + 7] = oy; data[i + 8] = a; data[i + 9] = b; data[i + 10] = h; data[i + 11] = w; }
  const SIX = [0, 1, 2, 0, 2, 3];
  // Прямоугольник картинки (x0, y0)–(x1, y1), где (px, py) стоит в точке (x, y) поля и повёрнут на (c, s)
  function sheet(x0, y0, x1, y1, px, py, x, y, c, s, id, dim, w) {
    for (const k of SIX) {
      const u = k === 1 || k === 2 ? x1 : x0, q = k > 1 ? y1 : y0, dx = u - px, dy = q - py, X = x + dx * c - dy * s, Y = y + dx * s + dy * c;
      const ex = (X - CAM[0]) * DEEP, ey = (Y - CAM[1]) * DEEP;
      v(X, Y, u, q, c, s, ex * c + ey * s, ey * c - ex * s, id, 0, dim, w);
    }
  }
  const layer = (mode, fill) => { n = 0; data = R.geodeData(); fill(); if (n) R.geodeDraw(mode, n); };
  const WHOLE = [ART.x, ART.y, ART.x + ART.side, ART.y + ART.side], RAYS = [Q.RX0, Q.RY0, Q.RX0 + Q.RS, Q.RY0 + Q.RS], [PX, PY] = Z.PIVOT;
  // Картинка с чертежа — на поле, туда, где глыба сейчас; (ox, oy) — ещё сдвинуть
  const hung = (box, id, dim, w, ox = 0, oy = 0) => sheet(...box, PX, PY - Z.pose.dy, PX + ox, PY + oy, Z.pose.c, Z.pose.s, id, dim, w);
  Object.assign(D, { v: (...a) => v(...a), sheet: (...a) => sheet(...a), hung, layer, art, get n() { return n; } }); // geode-tricks-draw.js рисует тем же

  D.under = (G, t) => {
    const g = G.geode;
    if (!ready()) { AK.GeodeTricksDraw.behind(G, t); plain(G, t); return; }
    R.geodeFrame(art);
    const left = g.cells.some(k => k.alive);
    if (left) layer(0, () => hung(RAYS, 0, 1, 0.55, 9, 17));
    if (g.lobes[0].gone || g.lobes[1].gone || g.torn) roots(G, true);
    if (!g.wake || g.wake.t < Z.T.swim) statue(G, t);
    if (AK.GeodeTricksDraw.behind(G, t)) R.geodeFrame(art);
    for (const b of g.falls) if (b.hang || b.cords) cords(G, b, t); // из-под камня
    if (left || G.explQ.length) layer(1, () => hung(WHOLE, 1, 1, 1));
    roots(G, false);
    AK.GeodeTricksDraw.under(G, t);
    cracks(G);
    const k = g.cells[Z.STAR];
    if (k.alive) pearl(k.x, k.y, t);
  };
  D.over = (G, t) => {
    const g = G.geode, on = ready();
    // тень под падающей глыбой, потом она сама
    for (const b of g.falls) if (!b.wet) { R.color(0, 0.004, 0.012, 0.4); R.soft(b.x + 10, b.y + 20, b.r * 1.25); }
    if (on && g.falls.length) {
      R.geodeFrame(art);
      layer(1, () => g.falls.forEach((b, i) => {
        let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
        for (const c of b.cells) for (let j = 0; j < c.poly.length; j += 2) { x0 = Math.min(x0, c.poly[j]); x1 = Math.max(x1, c.poly[j]); y0 = Math.min(y0, c.poly[j + 1]); y1 = Math.max(y1, c.poly[j + 1]); }
        sheet(x0 - 26, y0 - 26, x1 + 26, y1 + 26, b.x0, b.y0, b.x, b.y, Math.cos(b.a), Math.sin(b.a), 2 + i, lerp(1, 0.5, clamp(b.wet / 1.2, 0, 1)), 1);
      }));
    }
    for (const b of g.falls) {
      const c = Math.cos(b.a), s = Math.sin(b.a);
      if (!on) for (const q of b.cells) { R.color(q.k.color[0] * 0.8, q.k.color[1] * 0.8, q.k.color[2] * 0.8); const o = []; for (let j = 0; j < q.poly.length; j += 2) { const x = q.poly[j] - b.x0, y = q.poly[j + 1] - b.y0; o.push(b.x + x * c - y * s, b.y + x * s + y * c); } R.poly(o); }
      if (b.gem && !b.gem.k.got) pearl(b.x + b.gem.dx * c - b.gem.dy * s, b.y + b.gem.dx * s + b.gem.dy * c, t);
    }
    if (g.wake && g.wake.t >= Z.T.swim) { trail(G, t); if (on) statue(G, t); }
    if (on && g.haze > 0.01) { R.geodeFrame(art); layer(4, () => hung(RAYS, 0, 1, 1)); }
    if (g.chips.length) { // щебень — кусочки того же камня
      if (on) layer(3, () => { for (const c of g.chips) { if (n + 15 > Q.MAX) break; const C = Math.cos(c.a), S = Math.sin(c.a), f = Math.min(1, (c.max - c.t) * 4); for (let j = 0; j < 5; j++) { v(c.x, c.y, c.sx, c.sy, C, S, 0, 0, c.layer, 1, 0, f); for (const i of [j, (j + 1) % 5]) { const e = i * TAU / 5 + c.a, r = c.r * (0.7 + 0.5 * U.hash(i + c.sx)); v(c.x + Math.cos(e) * r, c.y + Math.sin(e) * r, c.sx + Math.cos(e - c.a) * r, c.sy + Math.sin(e - c.a) * r, C, S, Math.cos(e) * 0.8, Math.sin(e) * 0.8, c.layer, 0, 0, f); } } } });
      else for (const c of g.chips) { R.color(0.4, 0.38, 0.45); R.disc(c.x, c.y, c.r * 0.7); }
    }
    for (const c of g.crumbs) { // осколки света
      const f = c.t / c.max, a = Math.min(1, c.t * 8) * (1 - f) * (0.6 + 0.4 * Math.sin(t * 13 + c.ph)), k = c.s * (1 - 0.4 * f);
      R.color(1, 0.75, 0.38, 0.4 * a, 1); R.soft(c.x, c.y, k * 5); R.color(1, 0.94, 0.8, a, 1); R.disc(c.x, c.y, k * 0.75);
    }
    AK.GeodeTricksDraw.over(G, t);
  };

  // Лава из кармана (gear-draw.js): капли связаны в одну струю, корка плывёт вместе с ней
  D.lava = (g, t) => {
    if (!ready()) return false;
    const D = g.drops, N = D.length, run = t * 230, old = d => clamp(d.t / 7, 0, 1), seen = d => clamp((11 - d.t) / 1.5, 0, 1), near = (a, b) => a && b && (a.x - b.x) ** 2 + (a.y - b.y) ** 2 < 2600;
    const blob = (x, y, r, age, a) => { for (const k of SIX) { const u = k === 1 || k === 2 ? 1 : -1, q = k > 1 ? 1 : -1; v(x + u * r, y + q * r, u, y + q * r - run, 1, 0, u, q, r, age, 1, a); } };
    const px = D.map((d, i) => { const a = near(D[i - 1], d) ? D[i - 1] : d, b = near(D[i + 1], d) ? D[i + 1] : d; return [(a.x + 2 * d.x + b.x) / 4, (a.y + 2 * d.y + b.y) / 4, (a.r + 2 * d.r + b.r) / 4 * 1.42]; });
    R.lit(0);
    for (let i = 0; i < N; i += 3) { R.color(1, 0.34, 0.06, 0.1, 1); R.soft(D[i].x, D[i].y, 46); }
    R.geodeFrame(art);
    layer(6, () => {
      if (g.pour > 0) { const k = Math.min(1, g.pour / 1.2) * Math.min(1, g.t * 3); blob(g.x, g.y - 6, 15 * k, 0, 1); }
      for (let i = 0; i < N && n < Q.MAX - 12; i++) blob(...px[i], old(D[i]), seen(D[i]));
      for (let i = 1; i < N && n < Q.MAX - 6; i++) {
        const d = D[i], e = D[i - 1];
        if (!near(d, e)) continue;
        const side = j => { const a = px[Math.max(0, j - 1)], b = px[Math.min(N - 1, j + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return l > 70 ? [1, 0] : [-(b[1] - a[1]) / l, (b[0] - a[0]) / l]; };
        const A = side(i - 1), B = side(i), put = (j, m, u) => v(px[j][0] + m[0] * u * px[j][2], px[j][1] + m[1] * u * px[j][2], u, px[j][1] - run, 1, 0, 0, 0, px[j][2], old(D[j]), 0, seen(D[j]));
        put(i - 1, A, -1); put(i - 1, A, 1); put(i, B, 1); put(i - 1, A, -1); put(i, B, 1); put(i, B, -1);
      }
    });
    return true;
  };
  // Корни: держат две верхние доли; доля упала — обрываются. Глубже — те, что оплели самого конька: рвутся, когда он проснулся.
  // Обрыв (geode-tricks.js): передние лопаются, а глубокие вытягиваются вслед за глыбой и держат
  function roots(G, deep) {
    const g = G.geode, [x, y, w, h] = ART.roots, up = [0, 1].map(l => (g.lobes[l].gone || (g.torn || 0) > l ? 0 : 1)), hold = g.wake && g.wake.t > 0.7 ? 0 : 1;
    if (!deep) g.roots = (g.roots || [1, 1, 1]).map((v, i) => v + (((i < 2 ? up[i] : hold) ? 1 : i < 2 ? 0.3 : 0.12) - v) * 0.12);
    const [a, b] = deep ? [268, 440] : [x, x + w], k = deep ? 1.62 : 1, wide = deep ? 0.86 : 1, r = g.roots || [1, 1, 1], top = (72 - y) / h, far = Z.pose.dy * r[2] || 0;
    const put = (X, q) => { const u = deep ? SX + 2 + (X - 354) * wide : X, z = 72 + (q - top) * h * k; if (!deep || !far) return [u, z]; const [m, n] = Z.put(u, z), f = smooth(clamp((q - top) / (1 - top) * 1.25, 0, 1)); return [lerp(u, m, f), lerp(z, n, f)]; };
    const rows = deep && far ? 7 : 1, cols = rows > 1 ? 4 : 1;
    layer(5, () => { for (let i = 0; i < rows; i++) for (let c = 0; c < cols; c++) for (const j of SIX) {
      const X = lerp(a, b, (c + (j === 1 || j === 2 ? 1 : 0)) / cols), q = lerp(top, 1, (i + (j > 1 ? 1 : 0)) / rows), [u, z] = put(X, q);
      v(u, z, (X - x) / w, q, 1, 0, 0, 0, deep ? r[2] : r[0], deep ? r[2] : r[1], (deep ? hold : up[0] + up[1]) ? 0 : 1, 1);
    } });
  }
  // Корни, на которых висит оторванная доля: две половинки одного корня с картинки, толстым концом к камню, сходятся посередине.
  // VEINS — середины корней на картинке: доля ширины, доля высоты, полуширина (px поля)
  const VEINS = [[[833, 14, 22], [815, 90, 20], [797, 160, 17], [786, 230, 14], [776, 300, 13], [760, 380, 9], [750, 470, 5]], [[724, 20, 25], [726, 130, 26], [714, 200, 20], [698, 260, 12], [686, 330, 11], [671, 440, 5]], [[234, 20, 20], [272, 90, 17], [281, 170, 14], [271, 240, 13], [254, 300, 9], [265, 370, 5]]]
    .map(l => l.map(([x, y, r]) => [x / 1000, y / 576, r]));
  const vein = (m, f) => { const q = clamp(f, 0, 0.999) * (m.length - 1), i = q | 0; return m[i].map((a, n) => lerp(a, m[i + 1][n], q - i)); };
  function cords(G, b, t) {
    const list = (b.hang?.cords || b.cords || []).filter(c => c.cut < 0.7);
    for (const c of list) {
      const [x0, y0] = c.from < 0 && G.geode.sway ? c.up : Z.put(...c.up), [x1, y1] = Z.tip(b, c), l = Math.hypot(x1 - x0, y1 - y0) || 1, nx = -(y1 - y0) / l, ny = (x1 - x0) / l;
      const tense = c.cut ? 0 : b.hang?.tense && b.hang.next < 0.7 && c === b.hang.order.map(i => b.hang.cords[i]).find(q => q && !q.cut) ? b.hang.tense : 0;
      const bow = (9 * Math.sin(c.seed) + 5 * Math.sin(t * 1.9 + c.seed)) * (1 - 0.8 * tense) + 1.6 * tense * Math.sin(t * 70), slack = smooth(clamp(c.cut / 0.5, 0, 1));
      c.pts = [];
      for (let i = 0; i <= 14; i++) {
        const f = i / 14, up = f <= 0.5, e = up ? 2 * f : 2 - 2 * f; // e: 0 — у камня, 1 — посередине
        const r = (1 - 0.72 * slack) * (up ? f : 1 - f), q = up ? r : 1 - r, s = bow * Math.sin(Math.PI * q) + 3 * Math.sin(q * 9 + c.seed) * Math.sin(Math.PI * q), curl = slack * e * e * 16 * Math.sin(c.seed * 3 + t * 9);
        c.pts.push([lerp(x0, x1, q) + nx * (s + curl), lerp(y0, y1, q) + ny * (s + curl), e, (1 - 0.45 * tense * e * e) * (1 - slack * 0.6), up]);
      }
    }
    R.lit(0); R.color(0, 0.004, 0.012, 0.4);
    for (const c of list) for (const [x, y, e] of c.pts) R.soft(x + 7, y + 12, 15 - 6 * e);
    if (!ready()) { R.color(0.36, 0.25, 0.18); for (const c of list) for (let i = 0; i < 14; i++) if (i !== 7 || !c.cut) R.line(c.pts[i][0], c.pts[i][1], c.pts[i + 1][0], c.pts[i + 1][1], 9 - 4 * c.pts[i][2]); return; }
    R.geodeFrame(art);
    layer(5, () => { for (const c of list) {
      const m = VEINS[(c.seed * 10 | 0) % 3], row = i => {
        const [x, y, e, w] = c.pts[i], a = c.pts[Math.max(0, i - 1)], d = c.pts[Math.min(14, i + 1)], l = Math.hypot(d[0] - a[0], d[1] - a[1]) || 1, ux = (d[0] - a[0]) / l, uy = (d[1] - a[1]) / l, [u, z, r] = vein(m, 0.08 + 0.74 * e), R0 = r * 0.62 * w + 1.5, U = r / 792;
        return [-1, 1].map(k => [x - uy * R0 * k, y + ux * R0 * k, u + k * U, z]);
      };
      for (let i = 0; i < 14; i++) { if (i === 7 && c.cut) continue; const p = row(i), q = row(i + 1); for (const o of [p[0], p[1], q[1], p[0], q[1], q[0]]) v(o[0], o[1], o[2], o[3], 1, 0, 0, 0, 1, 1, 0, 0); }
    } });
  }
  // Трещины: внутри глыбы свет, и он пробивается наружу
  const cracks = D.cracks = G => {
    const g = G.geode, C = Z.pose.c, S = Z.pose.s, seg = (k, p, i, w) => { const a = p[i], b = p[i + 1], c = p[i + 2], d = p[i + 3]; R.line(k.x + a * C - b * S, k.y + a * S + b * C, k.x + c * C - d * S, k.y + c * S + d * C, w); };
    R.lit(0);
    for (const k of g.cells) {
      if (!k.alive || !k.cracks.length) continue;
      const gem = k.kind === 'quartz', e = 0.55 + 0.45 * g.pulse + 0.7 * k.flash, near = Math.exp(-((k.x - SX) ** 2 + (k.y - SY) ** 2) / 50000);
      const line = (w, a, c) => { R.color(c[0], c[1], c[2], a, 1); for (const p of k.cracks) for (let i = 0; i + 3 < p.length; i += 2) seg(k, p, i, w); };
      R.color(0.01, 0.008, 0.02, 0.8 * (1 - g.ink)); for (const p of k.cracks) for (let i = 0; i + 3 < p.length; i += 2) seg(k, p, i, 2.6);
      line(6, 0.16 * e, GOLD); line(2.6, 0.4 * e * (0.5 + near), GOLD); line(1.1, 0.9 * e, gem ? [1, 0.93, 0.8] : [1, 0.82, 0.5]);
    }
  };
  // Жемчужина: розовая, в раскрытой раковине-гребешке — с мячом не спутать
  D.pearl = pearl;
  function pearl(x, y, t) {
    const n = 9, s = Math.max(0, Math.sin(t * 1.7)) ** 6, at = (i, r) => { const a = -Math.PI / 2 + (i / n - 0.5) * 3.5; return [x + Math.cos(a) * r, y + 5 + Math.sin(a) * r * 0.95]; };
    R.lit(0);
    R.color(0, 0, 0.02, 0.6); R.soft(x + 2, y + 4, 30);
    R.color(1, 0.5, 0.62, 0.2 + 0.07 * Math.sin(t * 2.4), 1); R.soft(x, y, 38);
    R.lit(R.gi ? 0.6 : 0, 0, 0, R.gi ? 1 : 0);
    for (let i = 0; i < n; i++) { // створка: рёбра веером
      const r = 19 + 1.2 * Math.sin(i * 2.6), [ax, ay] = at(i, r), [bx, by] = at(i + 1, r), [mx, my] = at(i + 0.5, r + 2.6);
      R.color(0.66, 0.27, 0.34); R.quad(x, y + 6, ax, ay, mx, my, bx, by);
      R.color(1, 0.62, 0.6); R.tri(x, y + 6, ...at(i + 0.16, r - 0.6), ...at(i + 0.56, r + 1.2));
      R.color(1, 0.86, 0.8, 0.7); R.tri(x, y + 6, ...at(i + 0.26, r - 3), ...at(i + 0.4, r - 2.4));
    }
    R.color(0.85, 0.42, 0.46); R.oval(x, y + 7, 9, 0, 0, 3.6);
    R.lit(0);
    R.color(0.2, 0.02, 0.08, 0.55); R.soft(x + 1, y + 2.5, 12);
    R.color(0.95, 0.78, 0.84); R.sphere(x, y - 0.5, 7.6);
    R.color(1, 0.6, 0.8, 0.25, 1); R.soft(x + 2.6, y + 2, 6); R.color(0.6, 1, 0.95, 0.2, 1); R.soft(x - 3, y + 1.4, 5);
    R.color(1, 1, 1, 0.85, 1); R.soft(x - 2.5, y - 3.2, 3.4);
    R.color(1, 0.95, 0.9, 0.9 * s, 1); R.oval(x - 2.4, y - 3, 10 * s, 0, 0, 0.8); R.oval(x - 2.4, y - 3, 0.8, 0, 0, 10 * s);
  }

  // ---------- Конёк ----------
  // Скелет: углы хребта на картинке и длины звеньев. Ожив, он тянется вдоль своего пути, хвост разворачивается
  const B = ART.bone, M = B.length, [HW, HH] = ART.horse, REST = [], LEN = [];
  for (let i = 0; i < M; i++) { const a = B[Math.max(0, i - 1)], b = B[Math.min(M - 1, i + 1)]; let r = Math.atan2(b[1] - a[1], b[0] - a[0]); if (i) while (r - REST[i - 1] > Math.PI) r -= TAU; if (i) while (REST[i - 1] - r > Math.PI) r += TAU; REST.push(r); }
  for (let i = 0; i + 1 < M; i++) { const dx = B[i + 1][0] - B[i][0], dy = B[i + 1][1] - B[i][1], d = Math.atan2(dy, dx) - REST[i]; LEN.push([Math.hypot(dx, dy), Math.atan2(Math.sin(d), Math.cos(d))]); } // длина и угол звена от REST
  const LONG = LEN.reduce((s, l) => s + l[0], 0);
  // Голова — часть картинки по ту сторону от первого позвонка
  const HEAD = (() => {
    const [bx, by] = B[0], c = Math.cos(REST[0]), s = Math.sin(REST[0]), f = (x, y) => (x - bx) * c + (y - by) * s;
    let q = [[-HW / 2, -HH / 2], [HW / 2, -HH / 2], [HW / 2, -30], [-HW / 2, -30]];
    const out = [];
    for (let i = 0; i < q.length; i++) { const a = q[i], b = q[(i + 1) % q.length], u = f(...a), w = f(...b); if (u <= 0.4) out.push(a); if ((u - 0.4) * (w - 0.4) < 0) { const k = (0.4 - u) / (w - u); out.push([lerp(a[0], b[0], k), lerp(a[1], b[1], k)]); } }
    return out;
  })();
  const EYE = [-27, -115];
  // Кадр скелета: положение и угол каждого звена
  const pose = { x: new Float32Array(M), y: new Float32Array(M), a: new Float32Array(M), q: 1 };
  function pose1(g, t) {
    const w = g.wake, up = w ? w.up : 0, s0 = w ? Z.path(w.t) : null, go = w ? s0.go : 0, q = pose.q = 1 + 0.12 * up;
    let x = w ? s0.x : SX + B[0][0], y = w ? s0.y : SY + B[0][1], s = 0;
    const breath = Math.sin(t * 1.7) * 0.012 * (1 - go);
    for (let i = 0; i < M; i++) {
      const f = s / LONG, back = w ? Z.path(w.t, s * q).a : -Math.PI / 2;              // куда плыл, когда был здесь
      const tail = smooth(clamp((f - 0.34) / 0.3, 0, 1)), keep = 1 - tail * 0.86 * up - 0.45 * go * (1 - tail);
      const wave = up * Math.sin(t * (4 + 3 * go) - f * 7) * (0.05 + 0.5 * f * f) * (0.6 + 0.4 * go);
      let turn = back + Math.PI / 2;
      turn = Math.atan2(Math.sin(turn - (pose.turn || 0)), Math.cos(turn - (pose.turn || 0))) + (pose.turn || 0); // без скачка через полный оборот
      pose.turn = i ? turn : (pose.base = turn);
      const a = Math.PI / 2 + turn + (REST[i] - Math.PI / 2) * keep + wave + breath * f * 3;
      pose.x[i] = x; pose.y[i] = y; pose.a[i] = a;
      if (i + 1 < M) { const l = LEN[i][0] * q, b = a + LEN[i][1] * keep; x += Math.cos(b) * l; y += Math.sin(b) * l; s += LEN[i][0]; }
    }
    pose.turn = pose.base;
  }
  function statue(G, t) {
    const g = G.geode, w = g.wake;
    if (w && w.t > w.end) return;
    R.geodeFrame(art);
    if (!w || w.t < Z.T.up) { // спит
      const y = w ? Math.sin(w.t * 34) * 0.7 * Math.exp(-w.t) : 0, C = Z.pose.c, S = Z.pose.s;
      layer(2, () => { for (const k of SIX) { const u = k === 1 || k === 2 ? 1 : 0, q = k > 1 ? 1 : 0, [X, Y] = Z.put(SX + (u - 0.5) * HW + y, SY + (q - 0.5) * HH); v(X, Y, u, q, C, S, 0, 0, 0, 0, 1, 1); } });
      if (w) eye(...Z.put(SX + EYE[0] + y, SY + EYE[1]), C, S, w.eye, t);
      return;
    }
    pose1(g, t);
    const q = pose.q, flap = Math.sin(t * 15) * w.up, shore = G.surfAt(360);
    layer(2, () => {
      const p = [0, 1].map(() => []);
      for (let i = 0; i < M; i++) {
        const [bx, by, l, r, half] = B[i], a = pose.a[i], da = a - REST[i], c = Math.cos(da), s = Math.sin(da), nx = -Math.sin(REST[i]), ny = Math.cos(REST[i]);
        const cap = i > 61 ? half + 5 : 99; // у кончика хвоста рядом на картинке соседний виток — его не захватывать
        [-Math.min(l, cap), Math.min(r, cap)].forEach((d, side) => { // l — сторона против нормали, r — по ней
          const fin = Math.abs(d) > half * 1.45 ? flap * Math.sin(i * 0.55 - t * 9) * 3.4 : 0; // спинной плавник трепещет
          const ux = nx * d, uy = ny * d, X = ux * c - uy * s, Y = ux * s + uy * c;
          p[side].push([pose.x[i] + (X + Math.cos(a) * fin) * q, pose.y[i] + (Y + Math.sin(a) * fin) * q, (bx + ux) / HW + 0.5, (by + uy) / HH + 0.5, c, s]);
        });
      }
      const put = o => v(o[0], o[1], o[2], o[3], o[4], o[5], 0, 0, 0, w.in ? 0.75 * smooth(clamp((o[1] - shore) / 320, 0, 1)) : 0, 1, 1); // под водой золото синеет
      for (let i = M - 2; i >= 0; i--) { const [A, C] = p; put(A[i]); put(C[i]); put(C[i + 1]); put(A[i]); put(C[i + 1]); put(A[i + 1]); } // хвост — под туловищем
      const da = pose.a[0] - REST[0], c = Math.cos(da), s = Math.sin(da), o = HEAD.map(([x, y]) => { const dx = x - B[0][0], dy = y - B[0][1]; return [pose.x[0] + (dx * c - dy * s) * q, pose.y[0] + (dx * s + dy * c) * q, x / HW + 0.5, y / HH + 0.5, c, s]; });
      for (let i = 1; i + 1 < o.length; i++) { put(o[0]); put(o[i]); put(o[i + 1]); }
    });
    const da = pose.a[0] - REST[0], c = Math.cos(da) * q, s = Math.sin(da) * q, dx = EYE[0] - B[0][0], dy = EYE[1] - B[0][1];
    eye(pose.x[0] + dx * c - dy * s, pose.y[0] + dx * s + dy * c, c, s, w.eye, t);
  }
  // Глаз: в золоте загорается синий огонёк, потом виден живой зрачок с бликом
  function eye(x, y, c, s, k, t) {
    if (k <= 0) return;
    const r = 5.2 * Math.hypot(c, s), blink = Math.abs(((t * 0.37) % 1) - 0.5) < 0.012 ? 0.15 : 1;
    R.lit(0);
    R.color(0.35, 0.85, 1, 0.5 * k, 1); R.soft(x, y, r * (2 + 3 * (1 - Math.abs(2 * k - 1))));
    R.color(0.01, 0.03, 0.07, k); R.oval(x, y, c * 4.6 * k, s * 4.6 * k, -s * 4.4 * blink * k, c * 4.4 * blink * k);
    R.color(0.1, 0.62, 0.85, k); R.oval(x, y, c * 3.5, s * 3.5, -s * 3.3 * blink, c * 3.3 * blink);
    R.color(0.005, 0.01, 0.03, k); R.disc(x, y, r * 0.36 * blink);
    R.color(1, 1, 1, 0.95 * k, 1); R.disc(x - r * 0.24, y - r * 0.28, r * 0.17 * blink);
  }
  // Светящийся след за плывущим коньком
  function trail(G, t) {
    const w = G.geode.wake, k = clamp((w.t - Z.T.swim) / 0.8, 0, 1), p0 = Z.path(w.t), far = Math.min(620, p0.d);
    R.lit(0);
    for (let d = LONG * 0.8; d < far; d += 9) {
      const f = d / 640, a = (1 - f) * (1 - f) * k, p = Z.path(w.t, d), o = Math.sin(d * 0.035 - t * 3) * 9;
      const nx = -Math.sin(p.a), ny = Math.cos(p.a);
      R.color(1, 0.62, 0.22, 0.06 * a, 1); R.soft(p.x + nx * o, p.y + ny * o, 46 * (1 - 0.5 * f));
      R.color(1, 0.86, 0.5, 0.17 * a, 1); R.soft(p.x + nx * o, p.y + ny * o, 12 * (1 - 0.6 * f)); R.soft(p.x - nx * o * 1.6, p.y - ny * o * 1.6, 7 * (1 - 0.6 * f));
    }
  }

  // ---------- Осколки ----------
  // Куски глыбы разлетаются со своим рисунком: шейдеру нужна точка камня, от которой они откололись. true — нарисован
  D.debris = (G, t, film) => {
    const g = G.geode;
    if (!g || !ready()) return false;
    const list = G.debris.filter(d => d.k.pz?.geo != null);
    if (!list.length) return true;
    R.geodeFrame(art);
    layer(3, () => {
      for (const d of list) {
        const m = d.local.length / 2;
        if (n + m * 3 > Q.MAX) break;
        const c = Z.CELLS[d.k.pz.geo], kind = d.glassy ? 3 : g.skin[c.i] < 0.5 ? Math.max(1, c.layer) : c.layer, q = d.piece, sx = c.x + q.x, sy = c.y + q.y, C = Math.cos(d.a), S = Math.sin(d.a), l = d.local, hot = d.hot > 0 ? Math.min(1, d.hot) : 0, dim = 1;
        const at = j => { const x = l[j * 2], y = l[j * 2 + 1], X = x * C - y * S, Y = x * S + y * C, e = Math.hypot(X, Y) || 1; v(d.x + X, d.y + Y, sx + x, sy + y, C, S, X / e * 0.8, Y / e * 0.8, kind, 0, hot, dim); };
        for (let j = 0; j < m; j++) { v(d.x, d.y, sx, sy, C, S, 0, 0, kind, 1, hot, dim); at(j); at((j + 1) % m); }
      }
    });
    for (const d of list) if (d.inW) { // под водой
      const a = film(d.x, d.y, 70);
      if (a > 0) { R.color(0.03, 0.13, 0.16, a); R.fan(P.transform(d.local, d.x, d.y, d.a, d.world), d.x, d.y); }
    }
    return true;
  };

  // ---------- Свет поля ----------
  // Статуя светит золотом: пока куски на месте, они её заслоняют, а в пролом вырываются лучи. Рисуется до кирпичей.
  D.gi = (G, t) => {
    const g = G.geode, w = g.wake, e = (w ? 1.1 + 0.7 * w.up : 0.75 + 0.5 * g.pulse + 0.5 * g.warm) * (1 + 0.35 * g.free);
    if (!w) { R.color(GOLD[0] * e, GOLD[1] * e, GOLD[2] * e * 0.8, 1); for (const k of g.parts) R.disc(k.x, k.y, k.circle * 0.8); return; }
    if (w.t > w.end) return;
    pose1(g, t);
    R.color(GOLD[0] * e, GOLD[1] * e, GOLD[2] * e * 0.9, 1);
    for (let i = 0; i < M; i += 3) R.disc(pose.x[i], pose.y[i], B[i][4] * pose.q * 0.8);
  };
  // Жилы лавы поверх темноты; a — сила
  D.seams = (G, a) => {
    const g = G.geode;
    R.lit(0);
    for (const [i, j, , , , , on] of SEAMS) {
      const p = Z.CELLS[i].lobe, q = Z.CELLS[j].lobe, h = Math.max(p < 0 ? 0 : g.lobes[p].heat, q < 0 ? 0 : g.lobes[q].heat) * a;
      if (h < 0.05 || !g.cells[i].alive || !g.cells[j].alive || g.cells[i].slag || g.cells[j].slag) continue;
      const w = on.map(o => Z.put(...o));
      for (const [k, al, c] of [[7, 0.13, 0.25], [2.2, 0.75, 0.5]]) { R.color(1, c, 0.08, al * h, 1); for (let n = 0; n + 1 < w.length; n++) R.line(...w[n], ...w[n + 1], k); }
    }
  };
  // После кирпичей: разломы с лавой, падающие глыбы
  D.gi2 = (G, t) => {
    const g = G.geode;
    AK.GeodeTricksDraw.gi(G);
    for (const [a, b, x0, y0, x1, y1] of SEAMS) {
      const p = Z.CELLS[a].lobe, q = Z.CELLS[b].lobe, h = Math.max(p < 0 ? 0 : g.lobes[p].heat, q < 0 ? 0 : g.lobes[q].heat);
      if (h < 0.05 || !g.cells[a].alive || !g.cells[b].alive || g.cells[a].slag || g.cells[b].slag) continue;
      const e = h * h * 2.6 * (0.85 + 0.15 * Math.sin(t * 7 + x0)); R.color(LAVA[0] * e, LAVA[1] * e, LAVA[2] * e, 1); R.line(...Z.put(x0, y0), ...Z.put(x1, y1), 3);
    }
    for (const b of g.falls) {
      const c = Math.cos(b.a), s = Math.sin(b.a), e = 0.7 * b.hot;
      R.color(e, e * 0.34, e * 0.06, 1);
      for (const q of b.cells) { const o = []; for (let j = 0; j < q.poly.length; j += 2) { const x = q.poly[j] - b.x0, y = q.poly[j + 1] - b.y0; o.push(b.x + x * c - y * s, b.y + x * s + y * c); } R.poly(o); }
    }
  };
  // Своё свечение куска в расчёте света
  D.glow = (G, k, t) => {
    const g = G.geode, f = k.flash * 0.6;
    if (k.slag) return [f, f, f];
    if (k.ice) { const e = (0.05 + 0.1 * g.pulse) * k.ice + (g.tricks.now?.seed === k.pz.geo && !g.tricks.now.stopped ? 0.12 : 0); return [e + f, e * 0.8 + f, e * 0.95 + f]; }
    if (k.kind === 'quartz') { const e = (0.1 + 0.16 * g.pulse + 0.2 * (1 - k.hp / k.maxHp)); return [e * 1.1 + f, e * 0.6 + f, e * 0.75 + f]; }
    if (k.kind === 'explosive') { const e = 0.3 + 0.08 * Math.sin(t * 2.3 + k.pz.geo); return [e + f, e * 0.32 + f, e * 0.05 + f]; }
    return [f * 0.8, f * 0.8, f * 0.8];
  };

  // ---------- Без картинок ----------
  function plain(G, t) {
    const g = G.geode;
    R.lit(0);
    const e = 0.7 + 0.3 * g.pulse;
    if (!g.wake) for (const k of g.parts) { R.color(e, e * 0.66, e * 0.26); R.disc(k.x, k.y, k.circle); }
    for (const b of g.falls) if (b.hang || b.cords) cords(G, b, t);
    for (const k of g.cells) {
      if (!k.alive) continue;
      const c = k.slag ? [0.08, 0.09, 0.12] : k.color, q = Z.CELLS[k.pz.geo], a = k.ice ? 0.5 * k.ice : q.layer === 2 ? 0.86 : 1, m = g.skin[q.i] > 0.5 ? 0.45 : 0.85, hot = k.kind === 'explosive' ? 0.3 : 0;
      R.lit(R.gi ? 0.6 : 0, 0, 0, R.gi ? 1 : 0);
      R.color(0.03, 0.03, 0.05, a); R.poly(k.world);
      R.color(c[0] * m + hot, c[1] * m + hot * 0.4, c[2] * m, a); R.poly(k.worldIn);
      if (k.flash > 0) { R.lit(0); R.color(1, 1, 1, k.flash * 0.3, 1); R.poly(k.world); }
    }
    R.lit(0);
    AK.GeodeTricksDraw.under(G, t);
    cracks(G);
    if (g.cells[Z.STAR].alive) pearl(g.cells[Z.STAR].x, g.cells[Z.STAR].y, t);
  }
})(window.AK);
