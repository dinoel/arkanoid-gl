'use strict';
// Тени в лучах прожекторов, когда общий свет погашен (lamps.js — house). У каждого прожектора своя полоска теней: ось луча —
// середина, края — ±SPAN (тангенс угла), и в каждой из COLS точек записано, как далеко вдоль оси луч упёрся в первый кирпич и
// насколько он там перекрыт. По ней шейдер (renderer.js) темнит всё, что за кирпичом: дымку луча, самого босса и его свиту.
// Перекрытие размыто на одинаковый угол, поэтому у самого босса тень резче, а дальше края расплываются — как у настоящей лампы.
(function (AK) {
  const { U } = AK;
  const COLS = 160, ROWS = 12, SPAN = 0.8, NEAR = 6, SOFT = 4;
  const data = new Float32Array(COLS * ROWS * 2), hit = new Float32Array(COLS);
  const KERN = Array.from({ length: SOFT * 2 + 1 }, (_, i) => 1 - Math.abs(i - SOFT) / (SOFT + 1));
  const Shadows = AK.Shadows = { COLS, ROWS, SPAN, data, n: 0 };

  // Ребро (x — вдоль оси луча, y — поперёк) закрывает лучи между своими концами. 1/x вдоль ребра меняется равномерно
  // по тангенсу угла, поэтому деления в цикле нет; ближайшее — наибольшее 1/x
  function edge(ax, ay, bx, by) {
    if (ax < NEAR && bx < NEAR) return;
    if (ax < NEAR) { ay += (by - ay) * (NEAR - ax) / (bx - ax); ax = NEAR; }
    if (bx < NEAR) { by += (ay - by) * (NEAR - bx) / (ax - bx); bx = NEAR; }
    let p = (ay / ax / SPAN * 0.5 + 0.5) * COLS - 0.5, q = (by / bx / SPAN * 0.5 + 0.5) * COLS - 0.5, u = 1 / ax, v = 1 / bx;
    if (p > q) { let z = p; p = q; q = z; z = u; u = v; v = z; }
    if (q < 0 || p > COLS - 1) return;
    const i0 = Math.max(0, Math.ceil(p)), i1 = Math.min(COLS - 1, Math.floor(q)), k = (v - u) / Math.max(q - p, 1e-6);
    for (let i = i0, z = u + (i0 - p) * k; i <= i1; i++, z += k) if (z > hit[i]) hit[i] = z;
  }
  const solid = k => k.alive && !k.ghost && k.kind !== 'glass' && k.kind !== 'gate' && k.world && (k.show === undefined || k.show > 0.6) && !(k.alpha < 0.5) && !(k.vis < 0.5);

  // lamps — прожекторы (bx, by — где стекло, a — куда светит); у каждого запоминает номер полоски
  Shadows.cast = (lamps, bricks) => {
    const n = Shadows.n = Math.min(lamps.length, ROWS);
    for (let r = 0; r < n; r++) {
      const q = lamps[r], c = Math.cos(q.a), s = Math.sin(q.a);
      q.sha = r;
      hit.fill(0);
      for (const k of bricks) {
        const dx = k.x - q.bx, dy = k.y - q.by, x = dx * c + dy * s, y = dy * c - dx * s, w = k.rad;
        if (x < -w || Math.abs(y) - w * 1.3 > (x + w) * SPAN || !solid(k)) continue;
        const o = k.world, m = k.n;
        let px = (o[m * 2 - 2] - q.bx) * c + (o[m * 2 - 1] - q.by) * s, py = (o[m * 2 - 1] - q.by) * c - (o[m * 2 - 2] - q.bx) * s;
        for (let i = 0; i < m; i++) {
          const ex = o[i * 2] - q.bx, ey = o[i * 2 + 1] - q.by, nx = ex * c + ey * s, ny = ey * c - ex * s;
          edge(px, py, nx, ny);
          px = nx; py = ny;
        }
      }
      // размытие: перекрытие — среднее по соседям, расстояние — среднее только по тем, кто во что-то упёрся
      for (let i = 0, at = r * COLS * 2; i < COLS; i++, at += 2) {
        let sum = 0, far = 0, all = 0;
        for (let j = -SOFT; j <= SOFT; j++) {
          const w = KERN[j + SOFT], z = hit[U.clamp(i + j, 0, COLS - 1)];
          all += w;
          if (z > 0) { sum += w; far += w / z; }
        }
        data[at] = sum > 0 ? far / sum : 0; data[at + 1] = sum / all;
      }
    }
    for (let r = n; r < lamps.length; r++) lamps[r].sha = -1;
    return n;
  };
  // Насколько закрыта точка (x, y) от прожектора q, 0…1 — то же, что считает шейдер
  Shadows.at = (q, x, y) => {
    const c = Math.cos(q.a), s = Math.sin(q.a), dx = x - q.bx, dy = y - q.by, l = dx * c + dy * s, i = Math.round(((dy * c - dx * s) / l / SPAN * 0.5 + 0.5) * COLS - 0.5);
    if (l < NEAR || i < 0 || i >= COLS || !(q.sha >= 0)) return 0;
    const at = (q.sha * COLS + i) * 2;
    return l > data[at] + 2 ? data[at + 1] : 0;
  };
})(window.AK);
