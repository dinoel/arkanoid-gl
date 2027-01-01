'use strict';
// Боевой катер «Морской кавалерии» — он там вместо обычной ракетки: ладья с задранными носом и кормой, а на палубе во
// всю её ширину лежит лук-баллиста. С тетивы слетают световые серпы — широкие, как сам лук, без единого ствола.
// Отбивает и ловит удары он так же, как ракетка: палуба ровная и лежит на верхней грани её капсулы (cavalry.js, foes).
(function (AK) {
  const { U, R } = AK, C = AK.Cavalry, { clamp, lerp } = U, { CYAN } = C;
  const N = 22, NR = 26, xs = new Float32Array(NR), ys = new Float32Array(NR), ws = new Float32Array(NR), as = new Float32Array(NR);
  const INK = [0.02, 0.05, 0.11], GILT = [1, 0.74, 0.3], DARK = [0.5, 0.29, 0.08];
  // Борт в радиусах ракетки: u — вдоль, −1…1; палуба ровная, концы задраны, днище скруглено
  const deck = u => -1 - 1.05 * clamp((Math.abs(u) - 0.74) / 0.26, 0, 1) ** 1.8;
  const keel = u => lerp(1, -1.35, clamp((Math.abs(u) - 0.5) / 0.5, 0, 1) ** 2.4);
  const side = (u, k) => lerp(deck(u), keel(u), k); // k: 0 — палуба, 1 — днище
  C.keel = (p, x) => p.r * Math.max(-1, keel(clamp((x - p.x) / (p.hw + p.r), -1, 1))); // от неё отсчитывает воду draw.js
  // Полоса борта между высотами a(u) и b(u): сверху цвета c1, снизу — c2; к концам темнеет
  function strip(p, a, b, c1, c2, add = 0) {
    const w = p.hw + p.r;
    for (let i = 0; i < N; i++) {
      const u = -1 + 2 * i / N, v = u + 2 / N, k = 1 - 0.35 * (u + 1 / N) ** 4;
      R.color(c1[0] * k, c1[1] * k, c1[2] * k, 1, add); R.color2(c2[0] * k, c2[1] * k, c2[2] * k, 1, add);
      R.quadG(p.x + u * w, p.y + a(u) * p.r, p.x + v * w, p.y + a(v) * p.r, p.x + v * w, p.y + b(v) * p.r, p.x + u * w, p.y + b(u) * p.r);
    }
  }
  function ribbon(n, fn) { for (let i = 0; i < n; i++) { const [x, y, w, a = 1] = fn(i / (n - 1)); xs[i] = x; ys[i] = y; ws[i] = w; as[i] = a; } R.ribbon(xs, ys, ws, as, n); }
  // Серп света шириной 2l: спинка вверх, летит по (dx, dy)
  const crescent = (x, y, dx, dy, l, w, bow = 0.5, n = 14) => ribbon(n, z => { const u = z * 2 - 1, a = u * l, b = -bow * l * u * u; return [x + dx * b - dy * a, y + dy * b + dx * a, w * Math.sqrt(1 - u * u) + 0.2]; });

  C.boat = (G, t) => {
    const p = G.paddle, c = G.cav, q = p.r / 11, shot = c.recoil, pull = 1 - shot, glow = 0.5 + 0.12 * Math.sin(t * 5) + p.flash * 0.5;
    const top = p.y - p.r + 1.6 * shot * q, lean = 3 * clamp(p.vx / 900, -1, 1);
    const X = x => p.x + x * q, Y = (y, x = 0) => top + (y + lean * x / 46) * q;
    R.color(0.04, 0.66, 1, 0.16 + p.flash * 0.18, 1); R.soft(p.x, p.y, 56 * q);
    R.lit(R.gi ? 0.5 : 0);
    // завитки на носу и корме — как хвост морского конька
    for (const s of [-1, 1]) for (const [col, g] of [[INK, 1.3], [GILT, 0]]) {
      R.color(...col, 1);
      const ex = p.x + s * (p.hw + p.r), ey = p.y - 2.05 * p.r;
      ribbon(15, z => { const a = 0.35 + z * 5.4, r = 6.2 * (1 - 0.72 * z); return [ex - s * (5.4 - r * Math.cos(a)) * q, ey + (1.5 - r * Math.sin(a)) * q, (1.9 * (1 - 0.5 * z) + g) * q]; });
    }
    // борт: обводка, сталь с тёмным днищем, золочёный планширь, светящийся пояс
    const o = 0.15;
    strip(p, u => deck(u) - o, u => keel(u) + o, INK, INK);
    strip(p, deck, u => side(u, 0.45), [0.62, 0.78, 0.9], [0.2, 0.4, 0.58]); strip(p, u => side(u, 0.45), keel, [0.2, 0.4, 0.58], [0.04, 0.11, 0.22]);
    strip(p, u => deck(u) - 0.03, u => side(u, 0.15), GILT, DARK);
    R.lit(0);
    strip(p, u => side(u, 0.55 - 0.055 * (1 - u * u)), u => side(u, 0.55 + 0.055 * (1 - u * u)), [0.03, 0.55 + 0.4 * glow, 0.95], [0.02, 0.4, 0.8]);
    // лук: плечи выгнуты вперёд, кончики загнуты; натянут — гнётся сильнее. Стоит на низкой дуге-опоре
    R.lit(R.gi ? 0.45 : 0);
    const arm = u => { const a = Math.abs(u); return -17.5 + 15.5 * a ** 1.9 * (0.62 + 0.38 * pull) - 5.5 * a ** 7; };
    for (const [col, g] of [[INK, 1.4], [[0.3, 0.52, 0.7], 0]]) { R.color(...col, 1); for (const s of [-1, 1]) ribbon(8, z => [X(s * (25 - 17 * z)), Y(1.5 - 16 * z ** 0.7, s * 16), (3.4 - 1.2 * z + g) * q]); }
    for (const [col, g, up] of [[INK, 1.5, 0], [DARK, 0, 0], [GILT, -0.7, -0.8]]) { R.color(...col, 1); ribbon(NR, z => { const u = z * 2 - 1; return [X(u * 47), Y(arm(u) + up, u * 47), Math.max(0.3, 1.5 + 2.7 * (1 - u * u) + g) * q]; }); }
    R.lit(0);
    // тетива и серп на ней: светлеет, пока лук натягивается
    const nock = u => arm(0.93) + 6.5 * pull * (1 - Math.abs(u) ** 1.7) - 3 * shot * (1 - u * u) + 0.9 * shot * Math.sin(u * 11 + t * 46) * (1 - u * u);
    R.color(...CYAN, 0.9, 0.7); ribbon(20, z => { const u = z * 2 - 1; return [X(u * 43.7), Y(nock(u), u * 44), 0.85 * q]; });
    if (pull > 0.15) { const y = nock(0) - 3.5; R.color(...CYAN, 0.4 * pull, 1); crescent(X(0), Y(y), 0, -1, 22 * q, 5 * q, 0.34); R.color(0.8, 1, 1, pull, 0.6); crescent(X(0), Y(y), 0, -1, 19 * q, 2 * q, 0.34); }
    if (shot > 0) { R.color(...CYAN, 0.55 * shot, 1); crescent(X(0), Y(-19), 0, -1, 40 * q, 7 * shot * q, 0.2); }
  };
  // Защита после удара: мерцающий купол из дуг, a — яркость
  C.shield = (p, a) => {
    const w = p.hw + p.r, y = p.y + p.r;
    R.color(...CYAN, 0.24 * a, 1); R.soft(p.x, p.y, 118);
    for (const [k, c, q] of [[1, 0.22, 9], [1, 0.8, 2.4], [0.88, 0.3, 1.6]]) {
      R.color(...CYAN, c * a, 1);
      ribbon(26, z => { const b = Math.PI * (1.06 - 1.12 * z); return [p.x + (w + 20) * k * Math.cos(b), y - 74 * k * Math.sin(b), q * (0.35 + 0.65 * Math.sin(Math.PI * z))]; });
    }
  };
  // Куда спрятаться от первого залпа: светлая вода и дуги, которые опускаются к ней
  C.haven = ({ x, t }, p) => {
    const k = Math.min(1, t * 3, (C.MARK - t) * 1.6), y = p.y + 8;
    for (let i = 0; i < 6; i++) { const l = C.GAP * (0.98 - 0.13 * i); R.color(...CYAN, 0.075 * k * (0.8 + 0.2 * Math.sin(t * 9)), 1); R.oval(x, y, l, 0, 0, 0.17 * l); }
    for (let i = 0; i < 5; i++) {
      const z = (t * 0.5 + i / 5) % 1, a = k * Math.sin(Math.PI * z), h = y - 24 - 230 * (1 - z), l = C.GAP * (0.36 + 0.3 * z);
      R.color(...CYAN, 0.28 * a, 1); crescent(x, h, 0, 1, l, 8, 0.32); R.color(0.7, 1, 1, 0.75 * a, 1); crescent(x, h, 0, 1, l, 2.2, 0.32);
    }
  };
  // Выстрелы: серп и тающие за ним отголоски
  C.crescents = (list, t) => {
    for (const b of list) {
      const v = Math.hypot(b.vx, C.BOLT), dx = b.vx / v, dy = -C.BOLT / v, big = b.r > 6 ? 1.5 : 0.9, l = 15 * big * Math.min(1, 0.55 + b.t * 5); // на параде серпы мелкие и частые
      R.color(...CYAN, big > 1 ? 0.42 : 0.24, 1); R.soft(b.x, b.y, 26 * big);
      for (let i = 3; i > 0; i--) { const s = Math.min(b.t * C.BOLT, i * 11 * big), k = 1 - i * 0.2; R.color(...CYAN, 0.42 * k * k, 1); crescent(b.x - dx * s, b.y - dy * s, dx, dy, l * k, 3.4 * big * k, 0.5, 8); }
      R.color(...CYAN, 0.75, 1); crescent(b.x, b.y, dx, dy, l + 2, 5.4 * big);
      R.color(0.92, 1, 1, 1, 0.3); crescent(b.x, b.y, dx, dy, l, (2.7 + 0.3 * Math.sin(t * 40 + b.x)) * big);
    }
  };
})(window.AK);
