'use strict';
// Как выглядят раны живого корабля. Правила — gore.js, сама рана — шейдер gore в flesh-gl.js; здесь — что из неё торчит, свисает и течёт:
// лохмотья, жилы, обломки кости, струи крови и кислоты, облака в воде под кораблём и красный отсвет на море.
(function (AK) {
  const { R, U } = AK, { clamp, lerp } = U, M = AK.FleshGL.M, K = AK.FleshDraw.kit, { on, flat, off, own, fract } = K, strand = (...a) => K.strand(...a), glob = (...a) => K.glob(...a);
  const Z = AK.GoreDraw = {}, BLOOD = [0.60, 0.018, 0.024], GOO = [0.34, 0.90, 0.13], RAW = [0.86, 0.20, 0.19], SINEW = [0.80, 0.42, 0.36];
  const pts = new Float32Array(64), V = new Float32Array(32);
  // Изменилось поле или карта потёков — на видеокарту, до первого рисунка кадра
  Z.upload = g => {
    if (!R.fleshReady) return; const S = g.mine.flesh.gore, G = AK.Gore, T = G.T, gen = G.gen;
    for (const q of g.mine.pods.concat(G.scars(g.mine))) { const s = q.sore; if (s && (s.dirty || s.gen !== gen)) { s.dirty = false; s.gen = gen; R.gorePaint('sore', (s.slot % 4) * T, (s.slot >> 2) * T, T, T, s.px); } }
    if (S.holes.length && Z.pit !== gen) { Z.pit = gen; R.gorePaint('sore', 3 * T, 3 * T, T, T, G.pit()); }
    if (S.used && (S.dirty || S.gen !== gen)) { S.dirty = false; S.gen = gen; R.gorePaint('stain', 0, 0, G.W, G.H, S.wall); }
  };
  // Дыры в стене там, откуда вырвали пуповины
  Z.holes = g => {
    const S = g.mine.flesh.gore, sy = g.mine.scroll, h = AK.Gore.HOLE / 2, P = AK.Flesh.pulse; if (!S.holes.length || !R.fleshReady) return; on();
    for (const o of S.holes) { const y = o.y + sy, c = Math.cos(o.h * 6.3), n = Math.sin(o.h * 6.3), k = h * (0.3 + 0.7 * Math.min(1, o.t * 4)); if (y > 1000) continue; [[-1, -1], [1, -1], [1, 1], [-1, 1]].forEach(([i, j], e) => { V[e * 2] = o.x + (i * c - j * n) * k; V[e * 2 + 1] = y + (i * n + j * c) * k; }); R.gore(15, V, o.h * 900 - h, o.h * 500 - h, o.h * 900 + h, o.h * 500 + h, 2 * h / AK.Gore.T, 2 * h / AK.Gore.T, Math.exp(-P.since * 4.5), 1, 1 - Math.exp(-o.t / 11)); }
    off();
  };
  // Раны на стене — там, откуда вырвало целый орган: сама рана, обрывки пуповины над ней, порванные сосуды
  Z.scars = (g, t) => {
    const sy = g.mine.scroll; if (!R.fleshReady) return;
    for (const o of AK.Gore.scars(g.mine)) {
      Z.wound(o, t, 1, sy); const late = Math.exp(-o.t / 9), P = AK.Flesh.pulse, kick = Math.exp(-P.since * 7) * late; on();
      for (const v of o.veins) { const [x, y] = at(o, v.x, v.y, sy), k = clamp(o.t * 3, 0, 1); if (k <= 0) continue; const s = Math.sin(v.a), c = Math.cos(v.a), tone = 0.5 + 0.5 * late; // вена и артерия рядом: артерия толще и вздрагивает
        K.stub(x + s * v.w * 1.5, y - c * v.w * 1.5, v.a + o.a + 0.35, v.l * 0.72 * k, 1, v.w * 0.78 * k, 1, t, v.p * 0.7 + 0.1, 1, late * 0.6, tone); K.stub(x, y, v.a + o.a, v.l * k, v.c, v.w * k * (1 + 0.24 * kick), 1, t, v.p, 1, late, tone); }
    }
    off();
  };
  // Корни вырванной пуповины и обрывки, что остались висеть, — поверх дыр
  Z.roots = (g, t) => { const sy = g.mine.scroll, u = AK.G.big ? 1.45 : 1; for (const o of AK.Gore.scars(g.mine)) if (o.off && R.fleshReady) for (const h of o.hooks) { K.root(h.x, h.y + sy, u, 1); K.stumps(o, h, h.x, h.y + sy, 0, 0, u, t, 1, Math.exp(-o.t / 9)); } off(); };
  const at = (q, x, y, sy) => { const p = AK.Gore.at(q, x, y); p[1] += sy; return p; };

  // ---------- Рана, обломки, лохмотья ----------
  function peel(q, f, t, sy) { // кожа, которую вывернуло наружу
    const [x, y] = at(q, f.x, f.y, sy), l = f.l * clamp(f.t * 4, 0.3, 1), n = 6; let b = f.a + q.a, px = x, py = y; const bend = 0.34 * (own(f.p * 999 | 0, 5) - 0.5) * 2;
    for (let i = 0; i < n; i++) { const u = i / (n - 1); pts[i * 3] = px; pts[i * 3 + 1] = py; pts[i * 3 + 2] = f.w * (1 - u) ** 0.8 * (1 + 0.2 * Math.sin(i * 2.1 + f.p * 50)) + 0.3; b += bend + 0.05 * Math.sin(t * 1.3 + f.p * 20); px += Math.cos(b) * l / (n - 1); py += Math.sin(b) * l / (n - 1); }
    const d = 0.7 + 0.4 * Math.exp(-f.t / 10); R.tint(0.66 * d, 0.26 * d, 0.31 * d, 0); R.meatStrip(M.FLESH, pts, n, f.p * 300, 0, true);
  }
  // Вырванный кусок падает — по его краю висят клочья
  Z.shred = (q, t, sy) => { const o = q.torn; if (!o || !o.shred || q.mode !== 'fall' || !R.fleshReady) return; on(); for (const f of o.shred.flaps) if (f.k.alive) { f.t = 1; peel(q, f, t, sy); } off(); };
  Z.wound = (q, t, a, sy) => {
    const s = q.sore, P = AK.Flesh.pulse; if (!s || !R.fleshReady) return; on();
    [[0, 0], [1, 0], [1, 1], [0, 1]].forEach(([i, j], n) => { const [x, y] = at(q, s.x0 + i * s.w, s.y0 + j * s.h, sy); V[n * 2] = x; V[n * 2 + 1] = y; });
    R.gore(s.slot, V, s.x0 + s.seed * 137, s.y0 + s.seed * 71, s.x0 + s.w + s.seed * 137, s.y0 + s.h + s.seed * 71, s.sx, s.sy, Math.exp(-P.since * 4.5), a, s.wall ? 2 : 0);
    for (const f of s.flaps) peel(q, f, t, sy);
    for (const b of s.shards) { // кость переломана: торчат осколки
      const [x, y] = at(q, b.x, b.y, sy), c = Math.cos(b.a + q.a), n = Math.sin(b.a + q.a); [[-0.1, -0.52], [0.34, -0.46], [0.62, -0.20], [1, -0.07], [0.90, 0.10], [0.58, 0.24], [0.30, 0.50], [-0.1, 0.46]].forEach(([u, v], i) => { const e = u * b.l, o = v * b.w * 1.7; V[i * 2] = x + c * e - n * o; V[i * 2 + 1] = y + n * e + c * o; });
      const k = b.k.color; R.tint(k[0] * 0.95, k[1] * 0.86, k[2] * 0.76, 0); R.meatPoly(M.BONE, V, 8, null, x + c * b.l * 0.35, y + n * b.l * 0.35, b.x * 7, b.y * 5, 0);
    }
    for (const r of s.strings) { const [x, y] = at(q, r.x0, r.y0, sy), [u, v] = at(q, r.x1, r.y1, sy); strand(x, y, u, v, 1.5 + 1.3 * r.p, { c: SINEW, thin: 0.5, sag: 5 * Math.sin(t * 0.9 + r.p * 30), seed: r.p, a: 0.95 }); }
    for (const r of s.rags) {
      const [x, y] = at(q, r.x, r.y, sy), l = r.l * clamp(r.t * 3, 0.2, 1), n = 7; let b = Math.PI / 2 + r.lean + 0.55 * (r.p - 0.5), px = x, py = y;
      for (let i = 0; i < n; i++) { const u = i / (n - 1); pts[i * 3] = px; pts[i * 3 + 1] = py; pts[i * 3 + 2] = r.w * (1 - 0.72 * u) * (1 + 0.24 * Math.sin(i * 2.3 + r.p * 40)) + 0.4; b += (0.10 * Math.sin(t * 1.7 + r.p * 20 + u * 3) + 0.24 * (own(i, r.p * 999 | 0) - 0.5)) * u; px += Math.cos(b) * l / (n - 1); py += Math.sin(b) * l / (n - 1); }
      const d = Math.exp(-r.t / 12); R.tint(RAW[0] * (0.62 + 0.5 * d), RAW[1] * (0.7 + 0.4 * d), RAW[2] * (0.7 + 0.4 * d), 0); R.meatStrip(M.FLESH, pts, n, r.p * 400, 0, true); if (d > 0.2) glob(px, py, 1.8 + 1.4 * d, 0, 1, 1.5, BLOOD);
    }
  };

  // ---------- Струи ----------
  // Из нижнего края раны: рядом несколько нитей разной длины, по ним сбегают утолщения, с кончиков капает
  // Струя от (x, y) вниз на l: у раны широкая — соседние там сливаются, — дальше тонкая, извивается, на конце капля
  function run(x, y, l, w, h, c, wind, t, a = 1) {
    const n = Math.max(6, Math.min(20, Math.round(l / 11))), go = fract(t * (0.30 + 0.25 * h) + h * 7), go2 = fract(go + 0.47);
    for (let i = 0; i < n; i++) { const u = i / (n - 1), d = u * l, b = (u - go) / 0.07, b2 = (u - go2) / 0.05; pts[i * 3] = x + wind * u * u + (2.4 * Math.sin(d * 0.045 + h * 40) + 1.2 * Math.sin(d * 0.11 + h * 90 + t * 0.6)) * Math.min(1, d / 26); pts[i * 3 + 1] = y + d; pts[i * 3 + 2] = (w * (0.62 + 0.30 * Math.exp(-b * b) + 0.22 * Math.exp(-b2 * b2)) + (3.6 + w) * Math.exp(-d / 12)) * (1 - 0.25 * u) * (i > 1 ? 1 : i ? 0.72 : 0.06); }
    R.tint(c[0], c[1], c[2], a); R.meatStrip(M.SLIME, pts, n, h * 50, 0.25); const e = (n - 1) * 3; glob(pts[e], pts[e + 1] + w * 0.4, w * (1.05 + 0.5 * h), 0, 1, 1.5, c, a);
  }
  // Жила: волокно мяса, у концов толстое, посередине вытянуто; tight — насколько натянута (0…1), −1 — уже лопнула и сужается к свободному концу
  function sinew(x0, y0, x1, y1, w, tight, t, p) {
    const n = 10, dx = x1 - x0, dy = y1 - y0, l = Math.hypot(dx, dy) || 1, nx = -dy / l, ny = dx / l, slack = tight < 0 ? 12 : 3 + 15 * (1 - tight), bow = slack * (p > 0.5 ? 1 : -1);
    for (let i = 0; i < n; i++) { const u = i / (n - 1), m = Math.sin(Math.PI * u), o = bow * m + 2.6 * Math.sin(u * 8 + p * 40) * m + (tight > 0.7 ? 1.3 * Math.sin(t * 70 + u * 6 + p * 9) * m : 0); pts[i * 3] = x0 + dx * u + nx * o; pts[i * 3 + 1] = y0 + dy * u + ny * o; pts[i * 3 + 2] = Math.max(0.9, tight < 0 ? w * (1.3 - u) : w * (1.5 - 1.1 * m * (0.35 + 0.65 * tight)) * (1 + 0.2 * Math.sin(u * 17 + p * 20))); }
    R.tint(0.84, 0.25, 0.22, 0); R.meatStrip(M.FLESH, pts, n, p * 500, 0, true);
  }
  Z.flows = (g, t) => {
    const m = g.mine, sy = m.scroll; if (!R.fleshReady) return; on();
    const walls = AK.Gore.scars(m);
    for (const o of walls) { const q = o.chunk; for (const e of o.ties) { // жилы от стены к падающему куску; лопнула — обе половины отдёргиваются
      const [x0, y0] = at(o, e.x, e.y, sy), [x1, y1] = q ? at(q, e.x, e.y, sy) : [x0, y0], l = Math.hypot(x1 - x0, y1 - y0), w = e.w * (1 - 0.35 * clamp(l / 200, 0, 1)); if (l < 6) continue;
      if (!e.snap) { sinew(x0, y0, x1, y1, w, clamp(l / e.max, 0, 1), t, e.p); continue; }
      const k = 0.5 * (1 - e.snap / 0.3) ** 2; if (k > 0.04) { sinew(x0, y0, lerp(x0, x1, k), lerp(y0, y1, k), w, -1, t, e.p); sinew(x1, y1, lerp(x1, x0, k), lerp(y1, y0, k), w, -1, t, e.p + 0.3); }
    } }
    for (const q of walls.length ? m.pods.concat(walls) : m.pods) if (q.sore && q.mode !== 'over') for (const e of q.sore.taps) {
      if (e.len[0] + e.len[1] < 3) continue; const [x0, y0] = at(q, e.x, e.y, sy), wind = clamp(-q.vx * 0.05, -14, 14);
      for (let i = e.n - 1; i >= 0; i--) { const l = e.len[i], h = own(e.h * 1e4 | 0, 40 + i), green = own(e.h * 1e4 | 0, 60 + i) < e.acid; if (l > 3) run(x0 + (i - (e.n - 1) / 2) * (4.2 + 3 * h), y0 - 13 + 4 * h, l * (1 + 0.02 * Math.sin(t * 2.3 + h * 20)), (1.9 + 4.2 * e.f * (0.30 + h) + 1.0 * h) * clamp(l / 24, 0.4, 1), h, green ? GOO : BLOOD, wind * l / 120, t, green ? 0.93 : 1); }
    }
    for (const e of m.flesh.gore.roots) if (e.f > 0.05) run(e.x, e.y + sy, Math.min(4 + e.t * 130, (20 + 90 * e.h) * Math.sqrt(e.f)), 1.6 + 2 * e.f, e.h, BLOOD, 0, t);
    off();
  };

  // ---------- Море ----------
  const DYE = { 2: [0.27, 0.006, 0.013], 0: [0.075, 0.27, 0.025] };
  Z.sea = (g, t) => {
    const m = g.mine, S = m.flesh.gore; flat();
    // отсвет раны на волнах
    const bow = m.bow + m.scroll; for (const q of m.pods.concat(S.scars)) if (q.sore && (q.mode === 'hang' || q.wall)) for (const e of q.sore.taps) { if (e.f < 0.10 || e.h > 0.72) continue; const [x] = AK.Gore.at(q, e.x, e.y), from = Math.max(618, bow + 8), green = own(e.h * 1e4 | 0, 60) < e.acid, c = green ? [0.10, 0.42, 0.08] : [0.55, 0.03, 0.04]; if (from > 860) continue; for (let i = 0; i < 9; i++) { const u = (i + 0.5) / 9, h = own(i, e.h * 999 | 0), k = own(i, e.h * 777 | 0), y = lerp(from, 872, u) + 3 * Math.sin(t * 1.3 + i * 2.1); R.color(c[0], c[1], c[2], 0.115 * e.f * (0.55 + 0.45 * Math.sin(t * 1.9 + i * 1.7 + e.h * 20)), 1); R.soft(x + (90 * (h - 0.5) + 30 * (k - 0.5)) * (0.5 + u) + 6 * Math.sin(t * 0.9 + i * 2), y, 15 + 22 * k + 12 * u); } }
    // в воде расплываются облака
    for (const p of S.sea) { // дым: клубы разной величины, нижние тонут и тают первыми
      const c = DYE[p.c] || DYE[0], a = p.m * Math.min(1, p.t * 2) * (1 - p.t / p.life) ** 1.2, r = 12 + 9 * p.t ** 0.8; for (let i = 0; i < 7; i++) { const h = own(i, p.h * 999 | 0), e = own(i, p.h * 777 | 0), b = h * 6.28 + (0.3 - 0.6 * e) * p.t, d = r * (0.3 + 0.9 * e); R.color(c[0], c[1], c[2], 0.62 * a * (0.45 + 0.55 * h)); R.soft(p.x + Math.cos(b) * d * 1.25 + 4 * Math.sin(t * 0.7 + i + p.h * 9), p.y + 6 + Math.sin(b) * d * 0.5 + p.t * (1 + 4.5 * e), r * (0.45 + 0.65 * h)); }
    }
  };
})(window.AK);
