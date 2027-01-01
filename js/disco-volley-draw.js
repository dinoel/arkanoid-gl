'use strict';
// Как шар бросает зеркала (правила — disco-volley.js): луч от зеркала на воду, зайчик, летящий осколок, зеркальная середина ракетки.
// Зайчик говорит, что будет, останься ракетка на месте: голубой — отобьёт, красный — надколет, бледный — мимо.
(function (AK) {
  const { U } = AK, { clamp, TAU, lerp, smooth } = U;
  const D = AK.Disco, V = D.Volley, W = AK.DiscoDraw, R = AK.R;
  const Z = AK.VolleyDraw = {};
  const TONE = { back: [0.35, 0.95, 1], chip: [1, 0.30, 0.20], miss: [0.62, 0.66, 0.70] }, GLASS = [0.72, 0.90, 1], HOT = [1, 0.52, 0.20], EMBER = [1, 0.74, 0.44], SUN = [1, 0.93, 0.80];
  const ease = u => smooth(clamp(u, 0, 1)), own = (i, k) => U.hash(i, k, 29);
  Z.TONE = TONE;
  const now = [1, 1, 1];
  // Цвет зайчика перетекает, а не скачет
  const hue = Z.hue = (G, s) => {
    const want = TONE[V.fate(G, s.x)], c = s.hue || (s.hue = [...want]);
    for (let i = 0; i < 3; i++) now[i] = c[i] += (want[i] - c[i]) * 0.25;
    return now;
  };
  const each = (G, fn) => { const g = G.disco, e = g.volley; if (e) for (const s of e.shots) if (s.on && !s.over) fn(g, e, s, e.t - s.at); };
  const waterline = Z.waterline = (G, x) => Math.min(G.surfAt(clamp(x, G.L, G.R)), G.paddle.y + 4);

  // ---------- За ракеткой ----------
  Z.over = (G, t) => each(G, (g, e, s, u) => {
    const tint = s.gear ? HOT : GLASS;
    if (s.hit) { shard(g, s, t, k => V.home(g, s, k), s.back, tint, 1); return; }
    const y = waterline(G, s.x), c = hue(G, s), flown = clamp((u - s.aim - V.LOCK) / V.FLY, 0, 1);
    if (!s.gone) { // луч: пока зайчик ползёт — широкий и бледный, замер — сошёлся
      const [x0, y0] = V.source(g, s), on = ease(u / 0.8), k = ease(u - s.aim), ray = s.gear ? EMBER : SUN, much = s.gear ? 1.7 : 1;
      R.discoRay(t + s.at, x0, y0, s.x, y, 9, lerp(44, 25, k), much * on * lerp(0.30, 0.52, k), much * on * lerp(0.10, 0.28, k), ray);
      R.lit(0); R.color(ray[0], ray[1], ray[2], on * (0.35 + 0.45 * k), 1); R.soft(x0, y0, 22 + 10 * k);
    }
    spot(s.x, s.at, y, c, ease(u / 0.8), s.gone ? 1 : ease(u - s.aim), flown, t);
    if (s.gone) shard(g, s, t, k => V.path(s, k), flown, tint, 0);
  });
  // Зайчик лежит на воде: свет дробится на ряби на плоские блики, гуще к середине. Замер — вокруг смыкается кольцо: сомкнулось — прилетел
  const spot = Z.spot = (sx, at, y, c, on, lock, flown, t) => { // at — чем этот зайчик отличается от соседнего
    const r = lerp(54, 38, lock) * (1 - 0.25 * flown), k = on * (0.6 + 0.4 * lock); y += 3;
    R.lit(0);
    R.color(c[0], c[1], c[2], 0.75 * k, 1); R.soft(sx, y, 1.15 * r);
    for (let i = 0; i < 26; i++) {
      const h = own(i, at + 1), v = 2 * own(i, 40 + at) - 1, w = t * (1.6 + 1.6 * h) + h * 40, u = (2 * own(i, 60 + at) - 1) * Math.sqrt(1 - v * v), near = 1 - 0.75 * Math.hypot(u, v), long = r * (0.12 + 0.26 * near) * (0.7 + 0.5 * Math.sin(w));
      R.color(lerp(c[0], 1, 0.45 * near), lerp(c[1], 1, 0.45 * near), lerp(c[2], 1, 0.45 * near), k * near * (0.75 + 0.45 * Math.sin(w * 1.3 + i)), 1);
      R.oval(sx + u * r + 3 * Math.sin(w * 0.8), y + v * 0.36 * r, long, 0, 0, 1.1 + 0.9 * near);
    }
    if (lock > 0) {
      const q = lerp(3.0, 0.75, flown) * r, n = 44;
      for (let i = 0; i < n; i++) { const a = i / n * TAU, l = 0.35 + 0.65 * Math.sin(a * 3 + t * 2.4 + at) ** 2; R.color(c[0], c[1], c[2], 0.95 * lock * on * l, 1); R.oval(sx + q * Math.cos(a), y + 0.27 * q * Math.sin(a), -0.08 * q * Math.sin(a), 0.08 * 0.27 * q * Math.cos(a), 0, 1.7); }
    }
  };
  // Осколок со следом: крупный, горит светом, что поймал, и сверкает гранями; зуб — раскалён
  function shard(g, s, t, at, u, tint, back) {
    R.lit(0); u = clamp(u, 0, 1);
    for (let i = 10; i > 0; i--) {
      const q = u - i * 0.028; if (q <= 0) continue;
      const [x, y] = at(q), k = (1 - i / 11) ** 1.3; R.color(tint[0], tint[1], tint[2], 0.50 * k, 1); R.soft(x, y, 8 + 15 * k);
      if (i % 2) { const h = own(i, Math.floor(t * 24)) - 0.5; R.color(lerp(tint[0], 1, 0.6), lerp(tint[1], 1, 0.6), lerp(tint[2], 1, 0.6), 0.9 * k, 1); R.disc(x + 16 * h, y + 10 * (own(i, 7 + Math.floor(t * 24)) - 0.5), 0.8 + 1.4 * k); }
    }
    const [x, y, z] = at(u), big = (s.gear ? 11 : 14) * (1 + 0.40 * Math.sin(Math.PI * u)), turn = 8.5 * u;
    R.color(tint[0], tint[1], tint[2], 1, 1); R.soft(x, y, 36);
    if (R.discoReady) W.tiles(tile => { tile(x, y, z / 100, big, s.at + (back ? -1 : 1) * turn * s.side, turn, s.gear ? 0.62 : 0.0, s.gear ? 1 : 0.55, s.gear ? 0.55 : 0, 1); });
    else { R.color(tint[0], tint[1], tint[2], 1); R.disc(x, y, big * 0.8); }
    const shine = 0.35 + 0.65 * Math.abs(Math.sin(turn * 1.5 + 1)) ** 5; // поймал свет гранью
    R.lit(0); R.color(1, 1, 1, 0.75 * shine, 1); R.soft(x, y, 20); R.color(1, 1, 1, shine, 1); R.disc(x - big * 0.3, y - big * 0.3, 2.6);
  }

  // ---------- Поверх ракетки ----------
  // Низкая стеклянная дуга над серединой ракетки: видно, где отобьёт. k — насколько выросла, 0…1
  Z.shield = (p, k, t) => {
    const n = 24, q = V.MIDDLE * (p.hw + p.r) * smooth(k), live = 0.75 + 0.25 * Math.sin(t * 5);
    R.lit(0);
    for (let i = 0; i <= n; i++) {
      const u = 2 * i / n - 1, x = p.x + q * u, y = p.y - p.r - 2 - 5.5 * (1 - u * u), end = 0.55 + 0.45 * Math.abs(u) ** 6;
      if (i % 2) { R.color(0.35, 0.95, 1, 0.34 * k * live, 1); R.soft(x, y, 7); } R.color(0.70, 1, 1, 0.95 * k * end, 1); R.oval(x, y, q / n * 1.3, 5.5 * 2 * u / n * 1.3, 0, 1.3);
    }
    for (const side of [-1, 1]) { R.color(0.5, 1, 1, 0.55 * k, 1); R.soft(p.x + side * q, p.y - p.r - 1, 9); R.color(0.9, 1, 1, k, 1); R.disc(p.x + side * q, p.y - p.r - 1.5, 2.4); }
  };
  // Свет зайчика, что лёг на саму ракетку
  Z.mark = (p, x, c, v) => {
    if (Math.abs(x - p.x) > p.hw + p.r + 6) return;
    R.color(c[0], c[1], c[2], v, 1); R.soft(x, p.y - p.r * 0.6, 27); R.color(lerp(c[0], 1, 0.5), lerp(c[1], 1, 0.5), lerp(c[2], 1, 0.5), 0.9 * v, 1); R.oval(clamp(x, p.x - p.hw, p.x + p.hw), p.y - p.r + 1.5, 9, 0, 0, 2);
  };
  // Середина обрастает зеркальцами; над замершим зайчиком на ней лежит его свет
  Z.top = (G, t) => {
    const g = G.disco, p = G.paddle, k = g.plate;
    if (k < 0.02 || g.wake || G.state === 'over') return;
    AK.GuestsDraw.plating(p, V.MIDDLE * (p.hw + p.r), k, 0.22, t);
    Z.shield(p, k, t);
    each(G, (g, e, s, u) => { if (!s.hit) Z.mark(p, s.x, hue(G, s), ease(u / 0.8) * (0.35 + 0.65 * ease(u - s.aim))); });
  };
  // Замерший зайчик светит и на стены
  Z.gi = G => each(G, (g, e, s, u) => { if (s.hit) return; const c = TONE[V.fate(G, s.x)], v = 0.8 * ease(u - s.aim); if (v > 0.02) { R.color(c[0] * v, c[1] * v, c[2] * v, 1); R.disc(s.x, waterline(G, s.x) - 4, 9); } });
})(window.AK);
