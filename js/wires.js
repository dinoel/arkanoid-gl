'use strict';
// Провода головоломок: от лампы к тому, чем она управляет, — чтобы связь было видно, а не приходилось угадывать.
// Тонкий провод идёт по стене на скобах и поворачивает только под прямым углом. Удар по лампе пускает сигнал: он бежит
// по проводу, и механизм срабатывает, только когда сигнал дошёл (k.pz.due в puzzle.js). Навёл луч на лампу — её провод
// и второе положение механизма светятся. Включается на уровне: wires: true.
(function (AK) {
  const { R } = AK;
  const RUN = 0.36, STEP = 9, BEND = 5, BELOW = 66, CLIP = 74; // с — столько бежит сигнал; px: шаг точек, скругление угла, на сколько ниже механизма идёт провод, между скобами
  const MAX = 256, A = new Float32Array(MAX), ONE = new Float32Array(MAX).fill(1), W = new Float32Array(MAX), GX = new Float32Array(12), GY = new Float32Array(12);
  const Wires = AK.Wires = { RUN };

  // Углы провода: вниз от лампы, вбок — и снизу к оси механизма
  const corners = (k, to) => { const y = Math.max(k.y, to.y) + BELOW; return [[k.x, k.y + 14], [k.x, y], [to.x, y], [to.x, to.y]]; };
  // Провод точками: X, Y — ось, L — какая часть пути пройдена, clips — скобы [x, y, вдоль чего идёт провод]
  Wires.route = (k, to) => {
    const c = corners(k, to), X = [], Y = [], clips = [];
    const put = (x, y) => { X.push(x); Y.push(y); };
    for (let i = 0; i + 1 < c.length; i++) {
      const [x0, y0] = c[i], [x1, y1] = c[i + 1], l = Math.hypot(x1 - x0, y1 - y0);
      if (l < 1) continue;
      const ux = (x1 - x0) / l, uy = (y1 - y0) / l, from = i ? BEND : 0, till = i + 2 < c.length ? l - BEND : l, n = Math.max(1, Math.round((till - from) / STEP));
      for (let j = 0; j <= n; j++) { const d = from + (till - from) * j / n; put(x0 + ux * d, y0 + uy * d); }
      const m = Math.max(1, Math.round(l / CLIP));
      for (let j = 0; j < m; j++) clips.push([x0 + ux * l * (j + 0.5) / m, y0 + uy * l * (j + 0.5) / m, ux, uy]);
      if (i + 2 < c.length) { // угол
        const [x2, y2] = c[i + 2], q = Math.hypot(x2 - x1, y2 - y1) || 1, vx = (x2 - x1) / q, vy = (y2 - y1) / q;
        for (const a of [Math.PI / 6, Math.PI / 3]) put(x1 - ux * BEND * (1 - Math.sin(a)) + vx * BEND * (1 - Math.cos(a)), y1 - uy * BEND * (1 - Math.sin(a)) + vy * BEND * (1 - Math.cos(a)));
      }
    }
    const n = X.length, L = new Float32Array(n);
    for (let i = 1; i < n; i++) L[i] = L[i - 1] + Math.hypot(X[i] - X[i - 1], Y[i] - Y[i - 1]);
    for (let i = 1; i < n; i++) L[i] /= L[n - 1];
    return { n, X: Float32Array.from(X), Y: Float32Array.from(Y), SX: Float32Array.from(X, x => x + 1.5), SY: Float32Array.from(Y, y => y + 3), L, clips };
  };
  Wires.lay = G => {
    const out = [];
    for (const k of G.bricks) if (k.kind === 'switch' && k.pz?.fires) for (const to of G.bricks) if (to.pz?.group === k.pz.fires) out.push({ k, to, g: k.pz.fires, run: 9, on: 0, way: Wires.route(k, to) });
    return out;
  };
  Wires.fire = (G, g) => { for (const w of G.puzzle.wires) if (w.g === g) w.run = 0; };
  Wires.step = (G, dt) => {
    for (const w of G.puzzle.wires) {
      w.run += dt / RUN;
      if (w.run >= 1) w.on += ((AK.Puzzle.flipped(G, w.g) ? 1 : 0) - w.on) * (1 - Math.exp(-dt * 9));
    }
  };

  // Огонёк на доле u пути
  function spark(r, u, col, size, a) {
    if (u <= 0 || u >= 1) return;
    let i = 0; while (r.L[i + 1] < u) i++;
    const e = (u - r.L[i]) / (r.L[i + 1] - r.L[i] || 1), x = r.X[i] + (r.X[i + 1] - r.X[i]) * e, y = r.Y[i] + (r.Y[i + 1] - r.Y[i]) * e;
    R.color(...col, 0.6 * a, 1); R.soft(x, y, size);
    R.color(1, 1, 1, 0.9 * a, 1); R.soft(x, y, size * 0.45);
  }
  Wires.draw = (G, wires, t) => {
    const aim = G.focus?.aim;
    R.lit(0);
    for (const w of wires) {
      if (!w.k.alive || !w.to.alive) continue;
      const r = w.way, n = r.n, col = AK.Puzzle.GROUP[w.g], hot = aim && aim.target === w.k ? 0.75 + 0.25 * Math.sin(t * 9) : 0, run = w.run, lit = Math.max(w.on, hot);
      W.fill(3.6, 0, n); R.color(0, 0, 0.02, 0.55); R.ribbon(r.SX, r.SY, W, ONE, n); // тень: провод лежит на самой стене
      R.color(0.02, 0.03, 0.06, 1); R.thread(r.X, r.Y, ONE, 0, 1, n, 4.8);
      R.color(col[0] * 0.42 + 0.05, col[1] * 0.42 + 0.06, col[2] * 0.42 + 0.08, 1); R.thread(r.X, r.Y, ONE, 0, 1, n, 3);
      // жила: тусклая, пока лампа не горит; за сигналом светится
      for (let i = 0; i < n; i++) A[i] = Math.max(0.35 + 0.65 * w.on, hot, run < 1 && r.L[i] < run ? 1 : 0);
      R.color(...col, 0.95, 0.6); R.thread(r.X, r.Y, A, 0, 1, n, 1.7);
      if (lit > 0.02) { W.fill(8, 0, n); R.color(...col, 0.4 * lit, 1); R.ribbon(r.X, r.Y, W, ONE, n); }
      for (const [x, y, ux, uy] of r.clips) { // скобы
        R.color(0.02, 0.02, 0.03, 0.8); R.line(x - uy * 5.4 + 0.6, y + ux * 5.4 + 1, x + uy * 5.4 + 0.6, y - ux * 5.4 + 1, 4.4);
        R.color(0.62, 0.47, 0.27, 1); R.line(x - uy * 5, y + ux * 5, x + uy * 5, y - ux * 5, 2.8);
        R.color(0.95, 0.8, 0.52, 1); R.disc(x - uy * 5, y + ux * 5, 1.5); R.disc(x + uy * 5, y - ux * 5, 1.5);
      }
      R.color(0.05, 0.07, 0.12, 1); R.disc(r.X[0], r.Y[0], 6); R.color(...col, 0.5 + 0.5 * w.on, 1); R.disc(r.X[0], r.Y[0], 2.8);
      if (run < 1) { spark(r, run, col, 30, 1); for (let j = 1; j < 5; j++) spark(r, run - j * 0.03, col, 16 - 2 * j, 0.7 - 0.13 * j); }
      else if (w.on > 0.5 || hot) for (let j = 0; j < 4; j++) spark(r, (t * (hot ? 1.1 : 0.55) + j / 4) % 1, col, 11, 0.8);
      else spark(r, (t * 0.42 + w.k.x * 0.003) % 1.5, col, 10, 0.7);
      if (hot) ghost(w.to, col, hot, t);
    }
  };
  // Куда механизм встанет: призрак на втором положении
  function ghost(k, col, hot, t) {
    if (!k.pz.turn) { R.color(...col, 0.4 * hot, 1); R.soft(k.x, k.y, 70); return; }
    const a = AK.Puzzle.angleOf(k, !(Math.abs(k.ang - k.bang) > 0.01)), h = -k.local[0], c = Math.cos(a), s = Math.sin(a), n = 12;
    for (let i = 0; i < n; i++) { const u = (i / (n - 1) - 0.5) * 2 * h; GX[i] = k.x + u * c; GY[i] = k.y + u * s; W[i] = 13; A[i] = 1; }
    R.color(...col, 0.5 * hot, 1); R.ribbon(GX, GY, W, A, n);
    R.color(1, 1, 1, 0.55 * hot, 1); R.thread(GX, GY, ONE, 0, 1, n, 2.4);
    R.color(...col, 0.3 * hot, 1); R.soft(k.x, k.y, h * 1.5);
  }
})(window.AK);
